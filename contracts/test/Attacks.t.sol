// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {Base} from "./Base.t.sol";
import {Gordion} from "../src/Gordion.sol";
import {PimVault} from "../src/PimVault.sol";

/// 6-decimal token that burns 1% of every transfer.
contract FeeToken is ERC20 {
    constructor() ERC20("Fee", "FEE") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 burnt = value / 100;
            super._update(from, address(0), burnt);
            value -= burnt;
        }
        super._update(from, to, value);
    }
}

contract Token18 is ERC20 {
    constructor() ERC20("Eighteen", "E18") {}
}

/// One directed test per row of the attack matrix in docs/SPEC.md. Each rejected call is checked by error selector;
/// where it matters, state is compared before and after.
contract AttacksTest is Base {
    uint256 internal c;
    bytes32 internal aOwesB; // A owes B €100
    bytes32 internal bOwesA; // B owes A €100
    bytes32 internal bOwesC; // B owes C €50

    function setUp() public override {
        super.setUp();
        c = newCluster(true);
        member(c, "A");
        member(c, "B");
        member(c, "C");
        aOwesB = invoice(c, "B", "A", "B-1", 100 * EUR, 5);
        bOwesA = invoice(c, "A", "B", "A-1", 100 * EUR, 5);
        bOwesC = invoice(c, "C", "B", "C-1", 50 * EUR, 5);
        accept(aOwesB, "A");
        accept(bOwesA, "B");
        accept(bOwesC, "B");
        token.mint(lp, 1_000 * EUR);
        vm.startPrank(lp);
        token.approve(address(pim), type(uint256).max);
        pim.deposit(1_000 * EUR, lp);
        vm.stopPrank();
    }

    function _cycle() internal view returns (Gordion.Leg[] memory) {
        return two(aOwesB, 100 * EUR, bOwesA, 100 * EUR);
    }

    /// Round in which A brought €10 and the A<->B cycle closed: A can claim €10.
    function _settledRoundWithPayout() internal returns (uint64 r) {
        r = openAfterDelay(c);
        deposit(c, "A", 10 * EUR);
        closeFunding();
        settleAs(solver, c, r, _cycle());
    }

    // 1
    function test_01_claim_to_another_account_rejected() public {
        uint64 r = _settledRoundWithPayout();
        vm.prank(ops("B"));
        vm.expectRevert(Gordion.WrongPayoutAccount.selector);
        g.claim(c, r, admin("A"), payout("B"));
        claim(c, r, "A");
        assertEq(token.balanceOf(payout("A")), 10 * EUR);
        assertEq(token.balanceOf(payout("B")), 0);
    }

    // 2
    function test_02_double_claim_rejected() public {
        uint64 r = _settledRoundWithPayout();
        claim(c, r, "A");
        vm.expectRevert(Gordion.AlreadyClaimed.selector);
        claim(c, r, "A");
        assertEq(token.balanceOf(payout("A")), 10 * EUR);
    }

    // 3
    function test_03_settle_over_budget_rejected() public {
        uint256 c2 = newCluster(false);
        member(c2, "A");
        member(c2, "B");
        bytes32 id = invoice(c2, "B", "A", "B-1", 100 * EUR, 5);
        accept(id, "A");
        uint64 r = openAfterDelay(c2);
        deposit(c2, "A", 99 * EUR);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.BudgetDeficit.selector, admin("A")));
        g.settle(c2, r, one(id, 100 * EUR));
        assertEq(outstanding(id), 100 * EUR);
        assertEq(uint8(phase(c2, r)), uint8(Gordion.Phase.Funding));
    }

    // 4
    function test_04_same_invoice_twice_rejected() public {
        uint64 r = openAfterDelay(c);
        closeFunding();
        Gordion.Leg[] memory legs = new Gordion.Leg[](2);
        legs[0] = Gordion.Leg(aOwesB, uint128(50 * EUR));
        legs[1] = Gordion.Leg(aOwesB, uint128(50 * EUR));
        vm.prank(solver);
        vm.expectRevert(Gordion.LegsNotSorted.selector);
        g.settle(c, r, legs);
        assertEq(outstanding(aOwesB), 100 * EUR);
    }

    // 5
    function test_05_settle_twice_rejected() public {
        uint64 r = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r, two(aOwesB, 50 * EUR, bOwesA, 50 * EUR));
        vm.prank(solver);
        vm.expectRevert(Gordion.WrongPhase.selector);
        g.settle(c, r, two(aOwesB, 50 * EUR, bOwesA, 50 * EUR));
        assertEq(outstanding(aOwesB), 50 * EUR);
    }

    // 6
    function test_06_invoice_of_another_cluster_rejected() public {
        uint256 c2 = newCluster(false);
        member(c2, "A");
        member(c2, "B");
        bytes32 foreign = invoice(c2, "A", "B", "X-1", 100 * EUR, 5);
        accept(foreign, "B");
        uint64 r = openAfterDelay(c);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(Gordion.WrongCluster.selector);
        g.settle(c, r, two(aOwesB, 100 * EUR, foreign, 100 * EUR));
        assertEq(outstanding(foreign), 100 * EUR);
    }

    // 7
    function test_07_abort_settled_round_rejected() public {
        uint64 r = _settledRoundWithPayout();
        claim(c, r, "A");
        vm.prank(operator);
        vm.expectRevert(Gordion.WrongPhase.selector);
        g.abortRound(c, r);
        assertEq(uint8(phase(c, r)), uint8(Gordion.Phase.Settled));
    }

    // 8
    function test_08_x_above_outstanding_rejected() public {
        uint64 r = openAfterDelay(c);
        deposit(c, "A", 1 * EUR);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(Gordion.ExceedsOutstanding.selector);
        g.settle(c, r, two(aOwesB, 101 * EUR, bOwesA, 100 * EUR));
    }

    // 9
    function test_09_draw_above_credit_line_rejected() public {
        // A's line: 50% of the €100 B owes it = €50 (once the veto window is over). Closing A's €100 debt needs €100.
        vm.warp(block.timestamp + DELAY);
        assertEq(g.creditLine(c, admin("A")), 50 * EUR);
        uint64 r = openAfterDelay(c);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.CreditExceeded.selector, admin("A")));
        g.settle(c, r, one(aOwesB, 100 * EUR));
        // Within the line it goes through: €50 drawn.
        settleAs(solver, c, r, one(aOwesB, 50 * EUR));
        (uint128 principal,) = loan(c, "A");
        assertEq(principal, 50 * EUR);
    }

    // 10
    function test_10_fake_debt_from_stolen_ops_key() public {
        // The thief accepts a fake invoice with A's ops key right before a round opens: not eligible yet.
        bytes32 fake = invoice(c, "C", "A", "FAKE", 90 * EUR, 1);
        vm.warp(block.timestamp + DELAY);
        accept(fake, "A");
        vm.prank(operator);
        uint64 r = g.openRound(c, 10, 100);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.NotYetEligible.selector, fake));
        g.settle(c, r, one(fake, 90 * EUR));

        // A's admin vetoes inside the delay... (fresh invoice, since the first one is past its delay by now)
        bytes32 fake2 = invoice(c, "C", "A", "FAKE-2", 90 * EUR, 1);
        accept(fake2, "A");
        vm.prank(admin("A"));
        g.vetoInvoice(fake2);
        // ...but not after it.
        vm.warp(block.timestamp + DELAY);
        vm.expectRevert(Gordion.DeadlinePassed.selector);
        vm.prank(admin("A"));
        g.vetoInvoice(fake);

        // The admin rotates the ops key; the stolen key is dead.
        address freshOps = makeAddr("A.ops2");
        vm.prank(admin("A"));
        g.setOpsKey(c, freshOps);
        bytes32 fake3 = invoice(c, "C", "A", "FAKE-3", 90 * EUR, 1);
        vm.prank(ops("A"));
        vm.expectRevert(Gordion.Unauthorized.selector);
        g.acceptInvoice(fake3);
    }

    // 11
    function test_11_invoice_not_due_rejected() public {
        vm.prank(ops("C"));
        bytes32 future = g.createInvoice(
            c, admin("C"), admin("A"), keccak256("C-2"), uint128(10 * EUR), uint64(block.timestamp + 7 days)
        );
        accept(future, "A");
        uint64 r = openAfterDelay(c);
        deposit(c, "A", 10 * EUR);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.NotDue.selector, future));
        g.settle(c, r, one(future, 10 * EUR));
    }

    // 12
    function test_12_same_invoice_number_twice_rejected() public {
        vm.prank(ops("B"));
        vm.expectRevert(Gordion.DuplicateInvoice.selector);
        g.createInvoice(c, admin("B"), admin("A"), keccak256("B-1"), uint128(100 * EUR), uint64(block.timestamp));
    }

    // 13
    function test_13_invoice_as_another_seller_rejected() public {
        vm.prank(ops("C"));
        vm.expectRevert(Gordion.Unauthorized.selector);
        g.createInvoice(c, admin("B"), admin("A"), keccak256("B-99"), uint128(100 * EUR), uint64(block.timestamp));
    }

    // 14
    function test_14_self_invoice_rejected() public {
        vm.prank(ops("A"));
        vm.expectRevert(Gordion.SelfInvoice.selector);
        g.createInvoice(c, admin("A"), admin("A"), keccak256("A-9"), uint128(100 * EUR), uint64(block.timestamp));
    }

    // 15
    function test_15_settle_by_non_solver_rejected() public {
        uint64 r = openAfterDelay(c);
        closeFunding();
        vm.prank(operator);
        vm.expectRevert(Gordion.NotSolver.selector);
        g.settle(c, r, _cycle());
        vm.prank(ops("A"));
        vm.expectRevert(Gordion.NotSolver.selector);
        g.settle(c, r, _cycle());
    }

    // 16
    function test_16_token_checks() public {
        // Fee-on-transfer token: the budget is what actually arrived.
        FeeToken fee = new FeeToken();
        vm.prank(operator);
        uint256 c2 = g.createCluster(IERC20(address(fee)), PimVault(address(0)), solver, DELAY, 0, 0, 0, AGREEMENT);
        member(c2, "A");
        vm.prank(operator);
        uint64 r = g.openRound(c2, 10, 100);
        fee.mint(ops("A"), 100 * EUR);
        vm.startPrank(ops("A"));
        fee.approve(address(g), type(uint256).max);
        g.deposit(c2, admin("A"), uint128(100 * EUR));
        vm.stopPrank();
        (uint128 budget,,,) = g.memberRounds(c2, r, admin("A"));
        assertEq(budget, 99 * EUR);

        // Not a 6-decimal token.
        Token18 t18 = new Token18();
        vm.prank(operator);
        vm.expectRevert(Gordion.UnsupportedToken.selector);
        g.createCluster(IERC20(address(t18)), PimVault(address(0)), solver, DELAY, 0, 0, 0, AGREEMENT);

        // A Pim vault over another token.
        vm.prank(operator);
        vm.expectRevert(Gordion.UnsupportedToken.selector);
        g.createCluster(IERC20(address(fee)), pim, solver, DELAY, 5_000, 50, 0, AGREEMENT);

        // A Pim vault not wired to this Gordion.
        PimVault loose = new PimVault(IERC20(address(token)), "loose", "L");
        vm.prank(operator);
        vm.expectRevert(Gordion.UnsupportedToken.selector);
        g.createCluster(IERC20(address(token)), loose, solver, DELAY, 5_000, 50, 0, AGREEMENT);
    }

    // 17
    function test_17_sub_cent_amounts_rejected() public {
        uint64 r = openAfterDelay(c);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(Gordion.NotCentMultiple.selector);
        g.settle(c, r, two(aOwesB, 50 * EUR + 1, bOwesA, 50 * EUR + 1));
        vm.prank(ops("B"));
        vm.expectRevert(Gordion.NotCentMultiple.selector);
        g.createInvoice(c, admin("B"), admin("A"), keccak256("B-2"), uint128(EUR + 1), uint64(block.timestamp));
    }

    // 18
    function test_18_reduce_during_round_rejected() public {
        openAfterDelay(c);
        vm.prank(ops("B"));
        vm.expectRevert(Gordion.RoundAlreadyActive.selector);
        g.reduceInvoice(aOwesB, uint128(10 * EUR));
        assertEq(outstanding(aOwesB), 100 * EUR);
    }

    // 19
    function test_19_borrower_payout_repays_vault_first() public {
        // Round 1: A draws €50 (half its debt to B).
        uint64 r1 = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r1, one(aOwesB, 50 * EUR));
        // Round 2: B pays A €100 from its own budget; A's payout goes to the vault first.
        uint64 r2 = openAfterDelay(c);
        deposit(c, "B", 100 * EUR);
        closeFunding();
        settleAs(solver, c, r2, one(bOwesA, 100 * EUR));
        uint256 owed = 50 * EUR + 50 * EUR * 50 / 10_000;
        uint256 vaultBefore = token.balanceOf(address(pim));
        claim(c, r2, "A");
        assertEq(token.balanceOf(payout("A")), 100 * EUR - owed);
        assertEq(token.balanceOf(address(pim)) - vaultBefore, owed);
        (uint128 principal, uint128 fee) = loan(c, "A");
        assertEq(principal + fee, 0);
    }

    // 20
    function test_20_lp_cannot_withdraw_lent_liquidity() public {
        uint64 r = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r, one(aOwesB, 50 * EUR));
        assertEq(pim.maxWithdraw(lp), 0, "a fresh deposit is locked");
        vm.warp(block.timestamp + pim.LP_LOCK());
        assertEq(pim.maxWithdraw(lp), 950 * EUR);
        vm.prank(lp);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxWithdraw.selector, lp, 1_000 * EUR, 950 * EUR));
        pim.withdraw(1_000 * EUR, lp, lp);
        vm.prank(lp);
        pim.withdraw(950 * EUR, lp, lp);
        assertEq(pim.totalLent(), 50 * EUR);
    }

    // ---------------------------------------------------------------- lifecycle and membership

    function test_settle_timing_windows() public {
        uint64 r = openAfterDelay(c);
        vm.prank(solver);
        vm.expectRevert(Gordion.FundingOpen.selector);
        g.settle(c, r, _cycle());
        vm.warp(block.timestamp + 10 + 100);
        vm.prank(solver);
        vm.expectRevert(Gordion.DeadlinePassed.selector);
        g.settle(c, r, _cycle());
    }

    function test_abort_rules_and_refund() public {
        uint64 r = openAfterDelay(c);
        deposit(c, "A", 10 * EUR);
        vm.prank(ops("B"));
        vm.expectRevert(Gordion.Unauthorized.selector);
        g.abortRound(c, r);
        vm.warp(block.timestamp + 10 + 100);
        vm.prank(ops("B"));
        g.abortRound(c, r); // anyone, after the settle deadline
        claim(c, r, "A");
        assertEq(token.balanceOf(payout("A")), 10 * EUR);
        // A new round can open.
        vm.prank(operator);
        g.openRound(c, 10, 100);
    }

    function test_membership_checks() public {
        // Signature from the wrong key.
        (address d, uint256 dPk) = makeAddrAndKey("D.admin");
        (, uint256 otherPk) = makeAddrAndKey("other");
        bytes32 vat = keccak256("VAT D");
        bytes memory badSig = signJoin(otherPk, c, d, d, d, vat);
        vm.prank(operator);
        vm.expectRevert(Gordion.BadSignature.selector);
        g.addMember(c, d, d, d, vat, true, badSig);
        // Only the operator adds members.
        bytes memory sig = signJoin(dPk, c, d, d, d, vat);
        vm.prank(d);
        vm.expectRevert(Gordion.Unauthorized.selector);
        g.addMember(c, d, d, d, vat, true, sig);
        // Same VAT number twice.
        vm.prank(operator);
        g.addMember(c, d, d, d, vat, true, sig);
        (address e, uint256 ePk) = makeAddrAndKey("E.admin");
        bytes memory sigE = signJoin(ePk, c, e, e, e, vat);
        vm.prank(operator);
        vm.expectRevert(Gordion.VatTaken.selector);
        g.addMember(c, e, e, e, vat, true, sigE);
        assertEq(g.memberList(c).length, 4);
    }
}
