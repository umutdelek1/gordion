// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {Base} from "./Base.t.sol";
import {Gordion} from "../src/Gordion.sol";
import {PimVault} from "../src/PimVault.sol";

/// A "vault" that claims to lend but sends nothing.
contract FakeVault {
    address public asset;
    address public borrower;
    address public deployer;

    constructor(address asset_, address borrower_) {
        asset = asset_;
        borrower = borrower_;
        deployer = msg.sender;
    }

    function bindCluster(uint256) external {}
    function lend(uint256) external {}
    function onRepay(uint256, uint256) external {}
}

/// Regression tests for the findings of the independent review (README §8.1). Each test is the attack; it must fail.
contract SecurityTest is Base {
    uint256 internal c;
    address internal eve = makeAddr("eve");

    function setUp() public override {
        super.setUp();
        c = newCluster(true);
        member(c, "A");
        member(c, "B");
        member(c, "C");
        member(c, "D");
        token.mint(lp, 1_000 * EUR);
        vm.startPrank(lp);
        token.approve(address(pim), type(uint256).max);
        pim.deposit(1_000 * EUR, lp);
        vm.stopPrank();
    }

    // ------------------------------------------------------------ F1: one vault, one cluster, real money only

    function test_F1_stranger_cannot_open_a_cluster_on_the_vault() public {
        vm.prank(eve);
        vm.expectRevert(Gordion.UnsupportedToken.selector);
        g.createCluster(IERC20(address(token)), pim, eve, DELAY, 10_000, 0, type(uint128).max, bytes32(0));
    }

    function test_F1_vault_serves_one_cluster() public {
        assertEq(pim.clusterId(), c);
        vm.prank(operator);
        vm.expectRevert(PimVault.AlreadyBound.selector);
        g.createCluster(IERC20(address(token)), pim, solver, DELAY, 5_000, 50, uint128(1_000 * EUR), bytes32(0));
    }

    function test_F1_fake_vault_draw_reverts() public {
        // Honest cluster: A deposits €300 for a round that is still funding.
        vm.prank(operator);
        g.openRound(c, 1_000, 1_000);
        deposit(c, "A", 300 * EUR);
        uint256 shared = token.balanceOf(address(g));

        // Eve's cluster with a vault that lends nothing.
        vm.startPrank(eve);
        FakeVault fake = new FakeVault(address(token), address(g));
        uint256 ec =
            g.createCluster(IERC20(address(token)), PimVault(address(fake)), eve, 15, 9_000, 0, type(uint128).max, 0);
        vm.stopPrank();
        (address x, address y) = _twoMembers(ec);
        vm.prank(x);
        bytes32 xSells = g.createInvoice(ec, x, y, keccak256("1"), uint128(300 * EUR), 0);
        vm.prank(y);
        bytes32 ySells = g.createInvoice(ec, y, x, keccak256("2"), uint128(300 * EUR), 0);
        vm.prank(y);
        g.acceptInvoice(xSells);
        vm.prank(x);
        g.acceptInvoice(ySells);
        vm.warp(block.timestamp + 16);
        vm.prank(eve);
        uint64 er = g.openRound(ec, 10, 1_000);
        vm.warp(block.timestamp + 11);

        // x "draws" €270 (90% LTV on y's €300) that never arrives: the settle must revert instead of paying y from shared money.
        Gordion.Leg[] memory legs = new Gordion.Leg[](1);
        legs[0] = Gordion.Leg(ySells, uint128(270 * EUR)); // x owes y
        vm.prank(eve);
        vm.expectRevert(abi.encodeWithSelector(Gordion.PimShortfall.selector, 270 * EUR, 0));
        g.settle(ec, er, legs);
        assertEq(token.balanceOf(address(g)), shared, "the honest budget is untouched");
    }

    // ------------------------------------------------------------ F2: collateral collected in the same settle

    function test_F2_draw_cannot_lean_on_receivables_the_settle_collects() public {
        // A is owed €100 by B and owes C €150. 50% LTV: A's line is €50 today, but €0 once B's €100 is collected.
        bytes32 bOwesA = invoice(c, "A", "B", "S-1", 100 * EUR, 1);
        bytes32 aOwesC = invoice(c, "C", "A", "S-2", 150 * EUR, 1);
        accept(bOwesA, "B");
        accept(aOwesC, "A");
        vm.warp(block.timestamp + DELAY);
        assertEq(g.creditLine(c, admin("A")), 50 * EUR);
        uint64 r = openAfterDelay(c);
        deposit(c, "B", 100 * EUR);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.BudgetDeficit.selector, admin("A")));
        g.settle(c, r, two(bOwesA, 100 * EUR, aOwesC, 150 * EUR));
        // Without collecting B's invoice, the €50 line is still there.
        settleAs(solver, c, r, one(aOwesC, 50 * EUR));
        (uint128 principal,) = loan(c, "A");
        assertEq(principal, 50 * EUR);
    }

    // ------------------------------------------------------------ F3: receivables the debtor can still veto

    function test_F3_fresh_acceptance_backs_no_credit_until_the_veto_window_ends() public {
        bytes32 aOwesC = invoice(c, "C", "A", "V-1", 50 * EUR, 1);
        accept(aOwesC, "A");
        vm.warp(block.timestamp + DELAY);
        vm.prank(operator);
        uint64 r = g.openRound(c, 10, 100);
        // During funding, B (or a thief with B's ops key) accepts an invoice that makes A look creditworthy.
        bytes32 fake = invoice(c, "A", "B", "V-2", 100 * EUR, 1);
        accept(fake, "B");
        assertEq(g.creditLine(c, admin("A")), 0, "a vetoable receivable is not collateral");
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.BudgetDeficit.selector, admin("A")));
        g.settle(c, r, one(aOwesC, 50 * EUR));
        // B's admin vetoes in time: A never got a loan against it.
        vm.prank(admin("B"));
        g.vetoInvoice(fake);
        (uint128 principal,) = loan(c, "A");
        assertEq(principal, 0);
    }

    // ------------------------------------------------------------ F4: pulling collateral from under a loan

    function test_F4_borrower_cannot_reduce_the_invoice_that_backs_its_loan() public {
        bytes32 bOwesA = invoice(c, "A", "B", "R-1", 100 * EUR, 1);
        bytes32 aOwesC = invoice(c, "C", "A", "R-2", 50 * EUR, 1);
        accept(bOwesA, "B");
        accept(aOwesC, "A");
        uint64 r = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r, one(aOwesC, 50 * EUR)); // A draws €50 against B's €100
        vm.prank(ops("A"));
        vm.expectRevert(abi.encodeWithSelector(Gordion.CreditExceeded.selector, admin("A")));
        g.reduceInvoice(bOwesA, uint128(100 * EUR));
        assertEq(outstanding(bOwesA), 100 * EUR);
    }

    // ------------------------------------------------------------ F6: refunds of aborted rounds

    function test_F6_refund_of_an_aborted_round_reaches_the_member() public {
        bytes32 bOwesA = invoice(c, "A", "B", "A-1", 100 * EUR, 1);
        bytes32 aOwesC = invoice(c, "C", "A", "A-2", 50 * EUR, 1);
        accept(bOwesA, "B");
        accept(aOwesC, "A");
        uint64 r1 = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r1, one(aOwesC, 50 * EUR)); // A owes the vault €50 + fee
        vm.prank(operator);
        uint64 r2 = g.openRound(c, 100, 100);
        deposit(c, "A", 20 * EUR);
        vm.prank(operator);
        g.abortRound(c, r2);
        uint256 before = token.balanceOf(payout("A"));
        claim(c, r2, "A");
        assertEq(token.balanceOf(payout("A")) - before, 20 * EUR, "own cash comes back in full");
        (uint128 principal,) = loan(c, "A");
        assertEq(principal, 50 * EUR, "the loan is repaid from settled payouts only");
    }

    // ------------------------------------------------------------ N1: settle cannot net collateral away from a loan

    /// A draws 50 against B's 100 (50% LTV). Returns B's invoice to A.
    function _borrow50() internal returns (bytes32 bOwesA) {
        bOwesA = invoice(c, "A", "B", "N-1", 100 * EUR, 1);
        bytes32 aOwesC = invoice(c, "C", "A", "N-2", 50 * EUR, 1);
        accept(bOwesA, "B");
        accept(aOwesC, "A");
        uint64 r1 = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r1, one(aOwesC, 50 * EUR));
        claim(c, r1, "C");
        (uint128 p,) = loan(c, "A");
        assertEq(p, 50 * EUR);
    }

    function test_N1_settle_cannot_net_collateral_under_loan() public {
        bytes32 bOwesA = _borrow50();
        bytes32 aOwesD = invoice(c, "D", "A", "N-3", 100 * EUR, 1);
        accept(aOwesD, "A");
        uint64 r2 = openAfterDelay(c);
        deposit(c, "B", 100 * EUR);
        closeFunding();
        Gordion.Leg[] memory legs = two(bOwesA, 100 * EUR, aOwesD, 100 * EUR);

        // B's cash would pass through A to D and the loan would stay open with no collateral and no payout.
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.CreditExceeded.selector, admin("A")));
        g.settle(c, r2, legs);
        assertEq(g.receivables(c, admin("A")), 100 * EUR, "nothing was applied");
        assertEq(outstanding(bOwesA), 100 * EUR);
    }

    function test_N1_honest_alternative_with_own_payout_settles() public {
        bytes32 bOwesA = _borrow50();
        bytes32 aOwesD = invoice(c, "D", "A", "N-3", 100 * EUR, 1);
        accept(aOwesD, "A");
        uint64 r2 = openAfterDelay(c);
        deposit(c, "B", 100 * EUR);
        deposit(c, "A", 50 * EUR); // A keeps a payout that covers the loan principal
        closeFunding();
        settleAs(solver, c, r2, two(bOwesA, 100 * EUR, aOwesD, 100 * EUR));
        claim(c, r2, "D");
        claim(c, r2, "A");
        (uint128 principal,) = loan(c, "A");
        assertEq(principal, 0, "A's payout repaid the principal");
        assertEq(pim.totalLent(), 0);
    }

    function test_N1_cashless_cycle_cannot_strip_collateral() public {
        bytes32 bOwesA = _borrow50();
        bytes32 aOwesD = invoice(c, "D", "A", "N-4", 100 * EUR, 1);
        bytes32 dOwesB = invoice(c, "B", "D", "N-5", 100 * EUR, 1);
        accept(aOwesD, "A");
        accept(dOwesB, "D");
        uint64 r2 = openAfterDelay(c);
        closeFunding();
        Gordion.Leg[] memory legs = new Gordion.Leg[](3);
        legs[0] = Gordion.Leg(bOwesA, uint128(100 * EUR));
        legs[1] = Gordion.Leg(aOwesD, uint128(100 * EUR));
        legs[2] = Gordion.Leg(dOwesB, uint128(100 * EUR));
        legs = sorted(legs);

        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.CreditExceeded.selector, admin("A")));
        g.settle(c, r2, legs);
        (uint128 principal,) = loan(c, "A");
        assertEq(principal, 50 * EUR);
        assertEq(g.receivables(c, admin("A")), 100 * EUR);

        // Leaving A's receivable open settles fine: the D -> B -> ... part that does not touch A's collateral.
        // (Here the cycle cannot close without A, so the round settles nothing and A's loan stays covered.)
        settleAs(solver, c, r2, new Gordion.Leg[](0));
        assertEq(g.receivables(c, admin("A")), 100 * EUR);
    }

    function test_N1_cashless_cycle_with_own_payout_settles() public {
        bytes32 bOwesA = _borrow50();
        bytes32 aOwesD = invoice(c, "D", "A", "N-4", 100 * EUR, 1);
        bytes32 dOwesB = invoice(c, "B", "D", "N-5", 100 * EUR, 1);
        accept(aOwesD, "A");
        accept(dOwesB, "D");
        uint64 r2 = openAfterDelay(c);
        deposit(c, "A", 50 * EUR);
        closeFunding();
        Gordion.Leg[] memory legs = new Gordion.Leg[](3);
        legs[0] = Gordion.Leg(bOwesA, uint128(100 * EUR));
        legs[1] = Gordion.Leg(aOwesD, uint128(100 * EUR));
        legs[2] = Gordion.Leg(dOwesB, uint128(100 * EUR));
        settleAs(solver, c, r2, sorted(legs));
        claim(c, r2, "A");
        (uint128 principal,) = loan(c, "A");
        assertEq(principal, 0);
    }

    function test_N1_payout_can_cover_the_loan() public {
        bytes32 bOwesA = _borrow50();
        bytes32 aOwesD = invoice(c, "D", "A", "N-6", 40 * EUR, 1);
        accept(aOwesD, "A");
        uint64 r2 = openAfterDelay(c);
        deposit(c, "B", 100 * EUR);
        closeFunding();
        // A collects 100, pays D 40: payout 60 >= principal 50, although all of A's collateral is sold.
        settleAs(solver, c, r2, two(bOwesA, 100 * EUR, aOwesD, 40 * EUR));
        assertEq(g.receivables(c, admin("A")), 0);
        uint256 a0 = token.balanceOf(payout("A"));
        claim(c, r2, "A");
        claim(c, r2, "D");
        claim(c, r2, "B");
        (uint128 principal, uint128 fee) = loan(c, "A");
        assertEq(principal, 0);
        assertEq(fee, 0);
        assertEq(pim.totalLent(), 0);
        assertEq(token.balanceOf(payout("A")) - a0, 60 * EUR - 50 * EUR - 25 * EUR / 100, "the rest after the loan");
        assertEq(token.balanceOf(address(g)), 0);
    }

    // ------------------------------------------------------------ N2: LTV cap

    function test_N2_ltv_above_90_rejected() public {
        assertEq(g.MAX_LTV_BPS(), 9_000);
        vm.startPrank(operator);
        PimVault v = new PimVault(IERC20(address(token)), "v", "v");
        v.setBorrower(address(g));
        vm.expectRevert(Gordion.InvalidParam.selector);
        g.createCluster(IERC20(address(token)), v, solver, DELAY, 9_001, 500, type(uint128).max, AGREEMENT);
        vm.expectRevert(Gordion.InvalidParam.selector);
        g.createCluster(IERC20(address(token)), v, solver, DELAY, 10_000, 0, type(uint128).max, AGREEMENT);
        g.createCluster(IERC20(address(token)), v, solver, DELAY, 9_000, 500, type(uint128).max, AGREEMENT);
        vm.stopPrank();
    }

    // ------------------------------------------------------------ N4: reducing a young invoice

    function test_N4_reduce_young_invoice_keeps_credit_right() public {
        bytes32 bOwesA = invoice(c, "A", "B", "R-1", 100 * EUR, 1);
        bytes32 aOwesC = invoice(c, "C", "A", "R-2", 40 * EUR, 1);
        accept(bOwesA, "B");
        accept(aOwesC, "A");
        uint64 r1 = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r1, one(aOwesC, 40 * EUR)); // owes 40 (+0.2 fee), limit 50
        bytes32 young = invoice(c, "A", "B", "R-3", 100 * EUR, 1);
        accept(young, "B");
        // The young invoice backs nothing; lowering it must not touch the mature collateral's credit right.
        vm.prank(ops("A"));
        g.reduceInvoice(young, uint128(100 * EUR));
        assertEq(g.youngReceivables(c, admin("A")), 0);
        assertEq(g.receivables(c, admin("A")), 100 * EUR);
        assertEq(g.creditLimit(c, admin("A"), 0), 50 * EUR);
        // The mature invoice is still protected.
        vm.prank(ops("A"));
        vm.expectRevert(abi.encodeWithSelector(Gordion.CreditExceeded.selector, admin("A")));
        g.reduceInvoice(bOwesA, uint128(100 * EUR));
    }

    // ------------------------------------------------------------ N5: no deposits before the borrower is set

    function test_N5_vault_rejects_deposits_before_borrower() public {
        vm.prank(operator);
        PimVault v = new PimVault(IERC20(address(token)), "v", "v");
        token.mint(lp, 10 * EUR);
        vm.startPrank(lp);
        token.approve(address(v), type(uint256).max);
        // maxDeposit/maxMint report 0 before the borrower is set, so ERC-4626 refuses first.
        assertEq(v.maxDeposit(lp), 0);
        assertEq(v.maxMint(lp), 0);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxDeposit.selector, lp, 10 * EUR, 0));
        v.deposit(10 * EUR, lp);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxMint.selector, lp, 1, 0));
        v.mint(1, lp);
        vm.stopPrank();
        vm.prank(operator);
        v.setBorrower(address(g));
        vm.prank(lp);
        v.deposit(10 * EUR, lp);
        assertEq(v.totalAssets(), 10 * EUR);
    }

    // ------------------------------------------------------------ N7: eligibility delay bound

    function test_N7_huge_eligibility_delay_rejected() public {
        assertEq(g.MAX_ELIGIBILITY_DELAY(), 30 days);
        vm.startPrank(operator);
        vm.expectRevert(Gordion.InvalidParam.selector);
        g.createCluster(
            IERC20(address(token)), PimVault(address(0)), solver, 30 days + 1, 5_000, 50, uint128(EUR), AGREEMENT
        );
        g.createCluster(
            IERC20(address(token)), PimVault(address(0)), solver, 30 days, 5_000, 50, uint128(EUR), AGREEMENT
        );
        vm.stopPrank();
    }

    // ------------------------------------------------------------ access control around money

    function test_vault_lends_and_books_only_for_gordion() public {
        vm.expectRevert(PimVault.NotBorrower.selector);
        pim.lend(1);
        vm.expectRevert(PimVault.NotBorrower.selector);
        pim.onRepay(0, 0);
        vm.expectRevert(PimVault.NotBorrower.selector);
        pim.bindCluster(99);
        vm.prank(eve);
        vm.expectRevert(PimVault.NotDeployer.selector);
        pim.setBorrower(eve);
        vm.prank(operator);
        vm.expectRevert(PimVault.BorrowerAlreadySet.selector);
        pim.setBorrower(eve);
        vm.prank(address(g));
        vm.expectRevert(abi.encodeWithSelector(PimVault.RepayExceedsLent.selector, 0, 1));
        pim.onRepay(1, 0);
    }

    function test_deposit_only_by_the_members_ops_key_while_funding() public {
        token.mint(ops("A"), 100 * EUR);
        vm.prank(ops("A"));
        token.approve(address(g), type(uint256).max);
        vm.prank(ops("A"));
        vm.expectRevert(Gordion.WrongPhase.selector);
        g.deposit(c, admin("A"), uint128(10 * EUR));
        vm.prank(operator);
        g.openRound(c, 10, 100);
        vm.prank(eve);
        vm.expectRevert(Gordion.Unauthorized.selector);
        g.deposit(c, admin("A"), uint128(10 * EUR));
        vm.warp(block.timestamp + 10);
        vm.prank(ops("A"));
        vm.expectRevert(Gordion.DeadlinePassed.selector);
        g.deposit(c, admin("A"), uint128(10 * EUR));
    }

    function test_repay_loan_needs_a_member() public {
        vm.expectRevert(abi.encodeWithSelector(Gordion.NotMember.selector, eve));
        g.repayLoan(c, eve, 1);
    }

    // ------------------------------------------------------------ helpers

    function _twoMembers(uint256 ec) internal returns (address x, address y) {
        uint256 xPk;
        uint256 yPk;
        (x, xPk) = makeAddrAndKey("x");
        (y, yPk) = makeAddrAndKey("y");
        bytes memory sx = _sig(xPk, ec, x, "x");
        bytes memory sy = _sig(yPk, ec, y, "y");
        vm.startPrank(eve);
        g.addMember(ec, x, x, x, keccak256("x"), true, sx);
        g.addMember(ec, y, y, y, keccak256("y"), true, sy);
        vm.stopPrank();
    }

    function _sig(uint256 pk, uint256 ec, address a, string memory tag) internal view returns (bytes memory) {
        bytes32 d = MessageHashUtils.toEthSignedMessageHash(g.joinMessage(ec, a, a, a, keccak256(bytes(tag))));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, d);
        return abi.encodePacked(r, s, v);
    }
}
