// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {Gordion} from "../src/Gordion.sol";
import {PimVault} from "../src/PimVault.sol";

/// v5: rated debtors (collusion), write-off with a loss reserve, the LP lock, round and membership bounds, and the
/// member's own payout change. Each test names the known limit of v4 it closes.
contract V5Test is Base {
    uint256 internal c;
    address internal eve = makeAddr("eve");

    function setUp() public override {
        super.setUp();
        c = newCluster(true);
        token.mint(lp, 1_000 * EUR);
        vm.startPrank(lp);
        token.approve(address(pim), type(uint256).max);
        pim.deposit(1_000 * EUR, lp);
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ collusion: only rated debtors back credit

    /// Two unrated members invoice each other: the invoices close in rounds, but neither can borrow against them.
    function test_colluding_members_get_no_credit() public {
        member(c, "X", false);
        member(c, "Y", false);
        bytes32 xy = invoice(c, "X", "Y", "XY-1", 500 * EUR, 1);
        bytes32 yx = invoice(c, "Y", "X", "YX-1", 500 * EUR, 1);
        accept(xy, "Y");
        accept(yx, "X");
        vm.warp(block.timestamp + DELAY);
        assertEq(g.receivables(c, admin("X")), 0, "no collateral from an unrated debtor");
        assertEq(g.creditLine(c, admin("X")), 0);
        assertEq(g.creditLine(c, admin("Y")), 0);
        // The pair still sets off against each other with no cash: netting is untouched.
        uint64 r = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r, two(xy, 500 * EUR, yx, 500 * EUR));
        assertEq(outstanding(xy), 0);
        assertEq(outstanding(yx), 0);
    }

    /// A draw backed only by an unrated debtor's invoice is refused.
    function test_draw_against_unrated_debtor_refused() public {
        member(c, "A", true);
        member(c, "B", true);
        member(c, "D", false);
        bytes32 aOwesB = invoice(c, "B", "A", "B-1", 100 * EUR, 5);
        vm.prank(ops("A"));
        bytes32 dOwesA = g.createInvoice(
            c, admin("A"), admin("D"), keccak256("A-1"), uint128(300 * EUR), uint64(block.timestamp + 30 days)
        );
        accept(aOwesB, "A");
        accept(dOwesA, "D");
        uint64 r = openAfterDelay(c);
        closeFunding();
        assertEq(g.creditLine(c, admin("A")), 0, "D is not rated, so A has no collateral");
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.BudgetDeficit.selector, admin("A")));
        g.settle(c, r, one(aOwesB, 100 * EUR));
    }

    /// Collecting an unrated debtor's invoice does not eat into the seller's collateral from rated debtors.
    function test_unrated_sales_leave_collateral_alone() public {
        member(c, "S", true);
        member(c, "R", true);
        member(c, "U", false);
        bytes32 rOwesS = invoice(c, "S", "R", "S-1", 200 * EUR, 1);
        bytes32 uOwesS = invoice(c, "S", "U", "S-2", 100 * EUR, 1);
        accept(rOwesS, "R");
        accept(uOwesS, "U");
        assertEq(g.receivables(c, admin("S")), 200 * EUR);
        uint64 r = openAfterDelay(c);
        deposit(c, "U", 100 * EUR);
        closeFunding();
        settleAs(solver, c, r, one(uOwesS, 100 * EUR));
        assertEq(g.receivables(c, admin("S")), 200 * EUR, "rated collateral untouched");
        assertEq(g.creditLine(c, admin("S")), 100 * EUR);
    }

    /// The rating is fixed at joining and visible.
    function test_rating_is_set_at_joining() public {
        member(c, "A", true);
        member(c, "B", false);
        (,,,, bool ratedA,) = g.members(c, admin("A"));
        (,,,, bool ratedB,) = g.members(c, admin("B"));
        assertTrue(ratedA);
        assertFalse(ratedB);
    }

    // ------------------------------------------------------------------ write-off and the loss reserve

    /// A borrows €100 against D's receivable; nothing repays it. Before the term: no write-off. After: the operator
    /// writes it off, the reserve absorbs what it holds, LPs the rest, and A gets no more credit.
    function test_write_off_after_term_uses_reserve_then_lps() public {
        (address a, bytes32 aOwesB) = _borrowerWithLoan();
        (uint128 principal,,,) = g.loans(c, a);
        assertEq(principal, 100 * EUR);

        vm.prank(operator);
        vm.expectRevert(Gordion.LoanNotDue.selector);
        g.writeOff(c, a);

        vm.warp(block.timestamp + g.LOAN_TERM());
        vm.prank(eve);
        vm.expectRevert(Gordion.Unauthorized.selector);
        g.writeOff(c, a);

        uint256 lentBefore = pim.totalLent();
        uint256 assetsBefore = pim.totalAssets();
        uint256 reserveBefore = pim.lossReserve();
        vm.prank(operator);
        g.writeOff(c, a);

        (uint128 p, uint128 f,, uint128 owedStill) = g.loans(c, a);
        assertEq(p, 0);
        assertEq(f, 0);
        assertEq(owedStill, 100 * EUR + 100 * EUR * 50 / 10_000, "the debt stays, for recovery");
        assertEq(pim.totalLent(), lentBefore - 100 * EUR);
        uint256 fromReserve = reserveBefore < 100 * EUR ? reserveBefore : 100 * EUR;
        assertEq(pim.lossReserve(), reserveBefore - fromReserve);
        assertEq(pim.totalAssets(), assetsBefore - (100 * EUR - fromReserve), "LPs carry what the reserve cannot");
        assertEq(g.creditLine(c, a), 0, "a defaulted member gets no more credit");
        (,,,,, bool defaulted) = g.members(c, a);
        assertTrue(defaulted);
        assertEq(outstanding(aOwesB), 0, "B was paid in full: the loss is the vault's, not the supplier's");

        vm.prank(operator);
        vm.expectRevert(Gordion.NoLoan.selector);
        g.writeOff(c, a);
    }

    /// Fees fill the reserve: a fifth of each fee, which then softens a write-off for the LPs.
    function test_fee_fills_reserve_and_reserve_absorbs_loss() public {
        member(c, "A", true);
        member(c, "B", true);
        member(c, "D", true);
        // Round 1: A borrows €100 and repays it from a later payout, paying a €0.50 fee: €0.10 goes to the reserve.
        bytes32 aOwesB = invoice(c, "B", "A", "B-1", 100 * EUR, 5);
        bytes32 dOwesA = invoice(c, "A", "D", "A-1", 300 * EUR, 0);
        accept(aOwesB, "A");
        accept(dOwesA, "D");
        uint64 r = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r, one(aOwesB, 100 * EUR));
        uint64 r2 = openAfterDelay(c);
        deposit(c, "D", 300 * EUR);
        closeFunding();
        settleAs(solver, c, r2, one(dOwesA, 300 * EUR));
        claim(c, r2, "A");
        uint256 fee = 100 * EUR * 50 / 10_000;
        assertEq(pim.lossReserve(), fee * pim.RESERVE_BPS() / 10_000);
        uint256 reserve = pim.lossReserve();
        // The reserve is not the LPs' and cannot be lent or withdrawn.
        assertEq(token.balanceOf(address(pim)), pim.idle() + reserve);

        // Round 3: A borrows €100 again against a second receivable and never repays.
        bytes32 aOwesB2 = invoice(c, "B", "A", "B-2", 100 * EUR, 1);
        vm.prank(ops("A"));
        bytes32 dOwesA2 = g.createInvoice(
            c, admin("A"), admin("D"), keccak256("A-2"), uint128(300 * EUR), uint64(block.timestamp + 365 days)
        );
        accept(aOwesB2, "A");
        accept(dOwesA2, "D");
        uint64 r3 = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r3, one(aOwesB2, 100 * EUR));
        vm.warp(block.timestamp + g.LOAN_TERM());
        uint256 assetsBefore = pim.totalAssets();
        vm.prank(operator);
        g.writeOff(c, admin("A"));
        assertEq(pim.lossReserve(), 0, "the reserve is spent first");
        assertEq(pim.totalAssets(), assetsBefore - (100 * EUR - reserve), "LPs carry only the remainder");
    }

    function _borrowerWithLoan() internal returns (address a, bytes32 aOwesB) {
        a = member(c, "A", true);
        member(c, "B", true);
        member(c, "D", true);
        aOwesB = invoice(c, "B", "A", "B-1", 100 * EUR, 5);
        vm.prank(ops("A"));
        bytes32 dOwesA = g.createInvoice(
            c, admin("A"), admin("D"), keccak256("A-1"), uint128(300 * EUR), uint64(block.timestamp + 365 days)
        );
        accept(aOwesB, "A");
        accept(dOwesA, "D");
        uint64 r = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r, one(aOwesB, 100 * EUR));
    }

    // ------------------------------------------------------------------ the LP lock

    function test_lp_lock_blocks_quick_exit_and_share_transfer() public {
        assertEq(pim.maxWithdraw(lp), 0, "a fresh deposit is locked");
        vm.prank(lp);
        vm.expectRevert();
        pim.withdraw(1 * EUR, lp, lp);
        uint256 shares = pim.balanceOf(lp);
        uint64 until = uint64(pim.lockedUntil(lp));
        vm.prank(lp);
        vm.expectRevert(abi.encodeWithSelector(PimVault.SharesLocked.selector, until));
        pim.transfer(eve, shares);
        vm.warp(block.timestamp + pim.LP_LOCK());
        assertEq(pim.maxWithdraw(lp), 1_000 * EUR);
        vm.prank(lp);
        pim.withdraw(1_000 * EUR, lp, lp);
    }

    function test_deposit_for_someone_else_refused() public {
        token.mint(eve, 10 * EUR);
        vm.startPrank(eve);
        token.approve(address(pim), 10 * EUR);
        vm.expectRevert(PimVault.DepositForOther.selector);
        pim.deposit(10 * EUR, lp);
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ bounds

    function test_round_windows_are_bounded() public {
        uint64 max = g.MAX_WINDOW();
        vm.startPrank(operator);
        vm.expectRevert(Gordion.InvalidParam.selector);
        g.openRound(c, max + 1, 100);
        vm.expectRevert(Gordion.InvalidParam.selector);
        g.openRound(c, 10, max + 1);
        g.openRound(c, max, max);
        vm.stopPrank();
    }

    function test_cluster_member_cap() public {
        uint256 cap = g.MAX_MEMBERS();
        for (uint256 i = 0; i < cap; i++) {
            member(c, string.concat("m", vm.toString(i)), false);
        }
        (address extra, uint256 pk) = makeAddrAndKey("extra");
        bytes32 vat = keccak256("extra");
        bytes memory sig = signJoin(pk, c, extra, extra, extra, vat);
        vm.prank(operator);
        vm.expectRevert(Gordion.ClusterFull.selector);
        g.addMember(c, extra, extra, extra, vat, false, sig);
    }

    // ------------------------------------------------------------------ the member's own payout account

    function test_payout_change_needs_operator_and_admin_signature() public {
        member(c, "A", true);
        member(c, "B", true);
        bytes32 aOwesB = invoice(c, "B", "A", "B-1", 100 * EUR, 1);
        accept(aOwesB, "A");
        uint64 r = openAfterDelay(c);
        deposit(c, "A", 100 * EUR);
        closeFunding();
        settleAs(solver, c, r, one(aOwesB, 100 * EUR));

        address fresh = makeAddr("B.newPayout");
        uint64 dl = uint64(block.timestamp + 1 days);
        bytes memory sig = signPayout("B", c, fresh, dl);
        // The admin key alone cannot redirect payouts.
        vm.prank(admin("B"));
        vm.expectRevert(Gordion.Unauthorized.selector);
        g.setPayout(c, admin("B"), fresh, dl, sig);
        // The operator cannot without the admin's signature (here: signed for another account).
        bytes memory wrong = signPayout("B", c, eve, dl);
        vm.prank(operator);
        vm.expectRevert(Gordion.BadSignature.selector);
        g.setPayout(c, admin("B"), fresh, dl, wrong);
        // A signature the admin cancelled is dead.
        vm.prank(admin("B"));
        g.cancelPayoutSignatures(c);
        vm.prank(operator);
        vm.expectRevert(Gordion.BadSignature.selector);
        g.setPayout(c, admin("B"), fresh, dl, sig);
        sig = signPayout("B", c, fresh, dl);
        // Past its deadline a signature is dead too.
        vm.warp(dl + 1);
        vm.prank(operator);
        vm.expectRevert(Gordion.DeadlinePassed.selector);
        g.setPayout(c, admin("B"), fresh, dl, sig);
        dl = uint64(block.timestamp + 1 days);
        sig = signPayout("B", c, fresh, dl);
        vm.prank(operator);
        g.setPayout(c, admin("B"), fresh, dl, sig);
        // Each signature is good once.
        vm.prank(operator);
        vm.expectRevert(Gordion.BadSignature.selector);
        g.setPayout(c, admin("B"), fresh, dl, sig);

        vm.prank(operator);
        vm.expectRevert(Gordion.WrongPayoutAccount.selector);
        g.claim(c, r, admin("B"), payout("B"));
        claimAs(operator, r, "B", fresh);
        assertEq(token.balanceOf(fresh), 100 * EUR);
    }

    /// Only the member's keys or the operator claim, so nobody can push a claim to the old account ahead of a change.
    function test_strangers_cannot_trigger_claims() public {
        member(c, "A", true);
        member(c, "B", true);
        bytes32 aOwesB = invoice(c, "B", "A", "B-1", 100 * EUR, 1);
        accept(aOwesB, "A");
        uint64 r = openAfterDelay(c);
        deposit(c, "A", 100 * EUR);
        closeFunding();
        settleAs(solver, c, r, one(aOwesB, 100 * EUR));
        address oldPayout = payout("B");
        vm.prank(oldPayout);
        vm.expectRevert(Gordion.Unauthorized.selector);
        g.claim(c, r, admin("B"), oldPayout);
        vm.prank(eve);
        vm.expectRevert(Gordion.Unauthorized.selector);
        g.claim(c, r, admin("B"), oldPayout);
        claimAs(ops("B"), r, "B", oldPayout);
        assertEq(token.balanceOf(oldPayout), 100 * EUR);
    }

    function claimAs(address caller, uint64 r, string memory name, address to) internal {
        vm.prank(caller);
        g.claim(c, r, admin(name), to);
    }

    // ------------------------------------------------------------------ after a write-off

    /// The collateral arrives after the write-off: A's payout goes to the vault first, until principal and fee are back.
    function test_written_off_debt_is_recovered_from_later_payouts() public {
        (address a,) = _borrowerWithLoan();
        // D owes A €300, due in a year; make it due and let D pay it after the write-off.
        vm.warp(block.timestamp + g.LOAN_TERM());
        vm.prank(operator);
        g.writeOff(c, a);
        uint256 assetsAfterLoss = pim.totalAssets();
        _dPaysA();
        uint256 owed = 100 * EUR + 100 * EUR * 50 / 10_000;
        assertEq(token.balanceOf(payout("A")), 300 * EUR - owed, "A gets only what is left after the recovery");
        (,,, uint128 still) = g.loans(c, a);
        assertEq(still, 0);
        assertEq(pim.totalAssets(), assetsAfterLoss + owed, "the vault gets principal and fee back");
        assertEq(g.creditLine(c, a), 0, "still no credit after a default");
    }

    /// A payout settled before the write-off but claimed after it still goes to the vault first.
    function test_unclaimed_payout_cannot_dodge_recovery() public {
        (address a,) = _borrowerWithLoan();
        uint64 r = _dPaysAUnclaimed();
        vm.warp(block.timestamp + g.LOAN_TERM());
        (uint128 p,,,) = g.loans(c, a);
        assertGt(p, 0, "the loan looks open: A has not claimed");
        vm.prank(operator);
        g.writeOff(c, a);
        claim(c, r, "A");
        uint256 owed = 100 * EUR + 100 * EUR * 50 / 10_000;
        assertEq(token.balanceOf(payout("A")), 300 * EUR - owed);
    }

    /// A defaulted member's new acceptances back nobody's credit, so it cannot lend its rating to a sock puppet.
    function test_defaulted_debtor_backs_no_new_credit() public {
        (address a,) = _borrowerWithLoan();
        vm.warp(block.timestamp + g.LOAN_TERM());
        vm.prank(operator);
        g.writeOff(c, a);
        member(c, "E", false);
        bytes32 aOwesE = invoice(c, "E", "A", "E-1", 400 * EUR, 0);
        accept(aOwesE, "A");
        vm.warp(block.timestamp + DELAY);
        assertEq(g.receivables(c, admin("E")), 0);
        assertEq(g.creditLine(c, admin("E")), 0);
        (,,,,,,,, bool collateral) = g.invoices(aOwesE);
        assertFalse(collateral);
    }

    /// After a write-off, A cannot net D's payment against a new payable to an accomplice and leave the vault nothing.
    function test_defaulted_member_cannot_net_its_collateral_away() public {
        (address a,) = _borrowerWithLoan();
        vm.warp(block.timestamp + g.LOAN_TERM());
        vm.prank(operator);
        g.writeOff(c, a);
        member(c, "C", false);
        bytes32 aOwesC = invoice(c, "C", "A", "C-9", 300 * EUR, 0);
        accept(aOwesC, "A");
        bytes32 dOwesA = g.invoiceId(c, admin("A"), keccak256("A-1"));
        (,,,,, uint64 due,,,) = g.invoices(dOwesA);
        if (block.timestamp < due) vm.warp(due);
        uint64 r = openAfterDelay(c);
        deposit(c, "D", 300 * EUR);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.CreditExceeded.selector, a));
        g.settle(c, r, two(dOwesA, 300 * EUR, aOwesC, 300 * EUR));
        // Taking D's payment as payout is fine: the claim recovers the debt first.
        settleAs(solver, c, r, one(dOwesA, 300 * EUR));
    }

    /// After a write-off, A cannot write its collateral down with a credit note.
    function test_defaulted_member_cannot_reduce_its_collateral() public {
        (address a,) = _borrowerWithLoan();
        vm.warp(block.timestamp + g.LOAN_TERM());
        vm.prank(operator);
        g.writeOff(c, a);
        bytes32 dOwesA = g.invoiceId(c, admin("A"), keccak256("A-1"));
        vm.prank(ops("A"));
        vm.expectRevert(abi.encodeWithSelector(Gordion.CreditExceeded.selector, a));
        g.reduceInvoice(dOwesA, uint128(300 * EUR));
    }

    /// The same holds for a receivable from an unrated debtor: whatever A collects goes to the vault first.
    function test_defaulted_member_cannot_net_unrated_receivable_away() public {
        (address a,) = _borrowerWithLoan();
        vm.warp(block.timestamp + g.LOAN_TERM());
        vm.prank(operator);
        g.writeOff(c, a);
        member(c, "U", false);
        member(c, "C", false);
        bytes32 uOwesA = invoice(c, "A", "U", "A-7", 300 * EUR, 0);
        bytes32 aOwesC = invoice(c, "C", "A", "C-9", 300 * EUR, 0);
        accept(uOwesA, "U");
        accept(aOwesC, "A");
        vm.prank(ops("A"));
        vm.expectRevert(abi.encodeWithSelector(Gordion.CreditExceeded.selector, a));
        g.reduceInvoice(uOwesA, uint128(300 * EUR));
        uint64 r = openAfterDelay(c);
        deposit(c, "U", 300 * EUR);
        closeFunding();
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(Gordion.CreditExceeded.selector, a));
        g.settle(c, r, two(uOwesA, 300 * EUR, aOwesC, 300 * EUR));
    }

    function _dPaysA() internal {
        uint64 r = _dPaysAUnclaimed();
        claim(c, r, "A");
    }

    function _dPaysAUnclaimed() internal returns (uint64 r) {
        bytes32 dOwesA = g.invoiceId(c, admin("A"), keccak256("A-1"));
        (,,,,, uint64 due,,,) = g.invoices(dOwesA);
        if (block.timestamp < due) vm.warp(due);
        r = openAfterDelay(c);
        deposit(c, "D", 300 * EUR);
        closeFunding();
        settleAs(solver, c, r, one(dOwesA, 300 * EUR));
    }
}
