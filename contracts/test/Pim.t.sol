// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {Gordion} from "../src/Gordion.sol";
import {PimVault} from "../src/PimVault.sol";

/// Pim: a chain A -> B -> C that cannot close without cash. A draws from the vault against a receivable from D,
/// the whole chain closes in one settle, and A's later payout repays the vault with the fee.
contract PimTest is Base {
    uint256 internal c;
    bytes32 internal aOwesB;
    bytes32 internal bOwesC;
    bytes32 internal dOwesA;

    function setUp() public override {
        super.setUp();
        c = newCluster(true);
        member(c, "A");
        member(c, "B");
        member(c, "C");
        member(c, "D");
        aOwesB = invoice(c, "B", "A", "B-1", 100 * EUR, 5);
        bOwesC = invoice(c, "C", "B", "C-1", 100 * EUR, 5);
        // D owes A €300, due in 30 days: not settleable yet, but accepted, so it backs A's credit line.
        vm.prank(ops("A"));
        dOwesA = g.createInvoice(
            c, admin("A"), admin("D"), keccak256("A-1"), uint128(300 * EUR), uint64(block.timestamp + 30 days)
        );
        accept(aOwesB, "A");
        accept(bOwesC, "B");
        accept(dOwesA, "D");

        token.mint(lp, 1_000 * EUR);
        vm.startPrank(lp);
        token.approve(address(pim), type(uint256).max);
        pim.deposit(1_000 * EUR, lp);
        vm.stopPrank();
    }

    function test_credit_line_is_ltv_of_accepted_receivables() public {
        assertEq(g.receivables(c, admin("A")), 300 * EUR);
        // Freshly accepted receivables back no credit while the debtor can still veto them.
        assertEq(g.creditLine(c, admin("A")), 0);
        vm.warp(block.timestamp + DELAY);
        assertEq(g.creditLine(c, admin("A")), 150 * EUR); // 50% LTV
        assertEq(g.creditLine(c, admin("C")), 50 * EUR); // B owes C €100
        assertEq(g.creditLine(c, admin("D")), 0); // nobody owes D
    }

    function test_pim_pulls_the_pin_and_the_chain_closes() public {
        uint64 r = openAfterDelay(c);
        closeFunding();
        uint256 lpAssetsBefore = pim.totalAssets();

        settleAs(solver, c, r, two(aOwesB, 100 * EUR, bOwesC, 100 * EUR));

        assertEq(outstanding(aOwesB), 0);
        assertEq(outstanding(bOwesC), 0);
        (,,,, uint128 closed, uint128 cash, uint128 drawn) = g.rounds(c, r);
        assertEq(closed, 200 * EUR, "two invoices close with one draw");
        assertEq(cash, 100 * EUR);
        assertEq(drawn, 100 * EUR);
        (uint128 principal, uint128 fee) = loan(c, "A");
        assertEq(principal, 100 * EUR);
        assertEq(fee, 100 * EUR * 50 / 10_000); // 0.5%
        assertEq(pim.totalLent(), 100 * EUR);
        assertEq(pim.totalAssets(), lpAssetsBefore, "lending does not change LP assets");

        claim(c, r, "C");
        claim(c, r, "A");
        claim(c, r, "B");
        assertEq(token.balanceOf(payout("C")), 100 * EUR);
        assertEq(token.balanceOf(payout("A")), 0);
        assertEq(token.balanceOf(address(g)), 0);

        // Later: D's invoice falls due and D pays it with its own budget. A's payout repays the vault first.
        vm.warp(block.timestamp + 31 days);
        uint64 r2 = openAfterDelay(c);
        deposit(c, "D", 300 * EUR);
        closeFunding();
        settleAs(solver, c, r2, one(dOwesA, 300 * EUR));
        claim(c, r2, "A");
        uint256 owed = 100 * EUR + 100 * EUR * 50 / 10_000;
        assertEq(token.balanceOf(payout("A")), 300 * EUR - owed);
        (principal, fee) = loan(c, "A");
        assertEq(principal, 0);
        assertEq(fee, 0);
        assertEq(pim.totalLent(), 0);
        uint256 fee_ = 100 * EUR * 50 / 10_000;
        uint256 toReserve = fee_ * pim.RESERVE_BPS() / 10_000;
        assertEq(pim.lossReserve(), toReserve, "a fifth of the fee goes to the loss reserve");
        assertEq(pim.totalAssets(), lpAssetsBefore + fee_ - toReserve, "LPs earn the rest of the fee");
        assertApproxEqAbs(
            pim.convertToAssets(pim.balanceOf(lp)),
            1_000 * EUR + fee_ - toReserve,
            1,
            "LP share value includes the LPs' part of the fee"
        );
    }

    function test_repay_loan_directly() public {
        uint64 r = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r, two(aOwesB, 100 * EUR, bOwesC, 100 * EUR));
        address payer = makeAddr("anchor");
        token.mint(payer, 200 * EUR);
        vm.startPrank(payer);
        token.approve(address(g), type(uint256).max);
        g.repayLoan(c, admin("A"), uint128(200 * EUR)); // more than owed: only the debt is taken
        vm.stopPrank();
        (uint128 principal, uint128 fee) = loan(c, "A");
        assertEq(principal + fee, 0);
        assertEq(token.balanceOf(payer), 200 * EUR - (100 * EUR + 100 * EUR * 50 / 10_000));
        assertEq(pim.totalLent(), 0);
    }

    function test_vault_without_liquidity_blocks_settle() public {
        vm.warp(block.timestamp + pim.LP_LOCK());
        vm.startPrank(lp);
        pim.redeem(pim.balanceOf(lp), lp, lp);
        vm.stopPrank();
        uint64 r = openAfterDelay(c);
        closeFunding();
        Gordion.Leg[] memory legs = two(aOwesB, 100 * EUR, bOwesC, 100 * EUR);
        vm.prank(solver);
        vm.expectRevert(abi.encodeWithSelector(PimVault.InsufficientLiquidity.selector, 0, 100 * EUR));
        g.settle(c, r, legs);
        assertEq(outstanding(aOwesB), 100 * EUR, "nothing moved");
    }
}
