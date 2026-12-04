// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Gordion} from "../src/Gordion.sol";

/// Money is never created or lost: for any three-firm loop and any budgets, a settle either reverts or every euro
/// deposited is paid back out, and Gordion ends the round holding nothing.
contract FuzzTest is Base {
    function testFuzz_loop_settles_or_reverts_and_conserves_money(
        uint32 aCents,
        uint32 bCents,
        uint32 cCents,
        uint32 budgetA,
        uint32 budgetB,
        uint32 budgetC,
        uint32 xa,
        uint32 xb,
        uint32 xc
    ) public {
        uint256 c = newCluster(false);
        member(c, "A");
        member(c, "B");
        member(c, "C");
        uint256[3] memory amount = [_cents(aCents), _cents(bCents), _cents(cCents)];
        // B owes A, C owes B, A owes C.
        bytes32 bOwesA = invoice(c, "A", "B", "F-1", amount[0], 1);
        bytes32 cOwesB = invoice(c, "B", "C", "F-2", amount[1], 1);
        bytes32 aOwesC = invoice(c, "C", "A", "F-3", amount[2], 1);
        accept(bOwesA, "B");
        accept(cOwesB, "C");
        accept(aOwesC, "A");
        uint64 r = openAfterDelay(c);
        uint256 budgets;
        budgets += _fund(c, "A", budgetA);
        budgets += _fund(c, "B", budgetB);
        budgets += _fund(c, "C", budgetC);
        closeFunding();

        Gordion.Leg[] memory legs = new Gordion.Leg[](3);
        legs[0] = Gordion.Leg(bOwesA, uint128(_part(amount[0], xa)));
        legs[1] = Gordion.Leg(cOwesB, uint128(_part(amount[1], xb)));
        legs[2] = Gordion.Leg(aOwesC, uint128(_part(amount[2], xc)));
        legs = sorted(legs);

        vm.prank(solver);
        try g.settle(c, r, legs) {
            uint256 paid;
            paid += _claimed(c, r, "A");
            paid += _claimed(c, r, "B");
            paid += _claimed(c, r, "C");
            assertEq(paid, budgets, "everything deposited is paid back out");
            assertEq(token.balanceOf(address(g)), 0, "Gordion keeps nothing");
        } catch {
            // A rejected settle changes nothing.
            assertEq(outstanding(bOwesA), amount[0]);
            assertEq(outstanding(cOwesB), amount[1]);
            assertEq(outstanding(aOwesC), amount[2]);
            assertEq(token.balanceOf(address(g)), budgets);
        }
    }

    // ---------------------------------------------------------------- Pim ON

    struct PimLoop {
        uint256 c;
        uint64 r;
        uint256 budgets;
        uint256[3] amount;
        bytes32[3] ids; // bOwesA, cOwesB, aOwesC
        uint128[4] principalBefore; // A, B, C, D
        uint256 lentBefore;
    }

    /// With Pim credit on, and one firm possibly already in debt to the vault from an earlier round: a settle either
    /// reverts and changes nothing, or leaves every member's loan covered by its credit limit on the receivables still
    /// open plus its unclaimed payout (the contract's collateral rule), and money is conserved through the claims.
    function testFuzz_pim_loop_keeps_every_loan_covered(
        uint32[3] memory amountSeed,
        uint32[3] memory budgetSeed,
        uint32[3] memory legSeed,
        uint32 preSeed
    ) public {
        PimLoop memory s;
        s.c = newCluster(true);
        member(s.c, "A");
        member(s.c, "B");
        member(s.c, "C");
        member(s.c, "D");
        token.mint(lp, 1_000_000 * EUR);
        vm.startPrank(lp);
        token.approve(address(pim), type(uint256).max);
        pim.deposit(1_000_000 * EUR, lp);
        vm.stopPrank();

        // Up to 10,000 euros per invoice, so that draws are common.
        for (uint256 i = 0; i < 3; i++) {
            s.amount[i] = (uint256(amountSeed[i]) % 1_000_000 + 1) * 10_000;
        }
        // B owes A, C owes B, A owes C.
        s.ids[0] = invoice(s.c, "A", "B", "P-1", s.amount[0], 1);
        s.ids[1] = invoice(s.c, "B", "C", "P-2", s.amount[1], 1);
        s.ids[2] = invoice(s.c, "C", "A", "P-3", s.amount[2], 1);
        accept(s.ids[0], "B");
        accept(s.ids[1], "C");
        accept(s.ids[2], "A");

        // Earlier round: A borrows up to its limit (half of B's invoice) to pay D.
        uint256 limitCents = s.amount[0] / 10_000 / 2;
        if (limitCents > 0) {
            uint256 pre = (uint256(preSeed) % limitCents + 1) * 10_000;
            bytes32 aOwesD = invoice(s.c, "D", "A", "P-0", pre, 1);
            accept(aOwesD, "A");
            uint64 r0 = openAfterDelay(s.c);
            closeFunding();
            settleAs(solver, s.c, r0, one(aOwesD, pre));
            claim(s.c, r0, "A");
            claim(s.c, r0, "D");
        }

        s.r = openAfterDelay(s.c);
        // Up to ~8,600 euros, any unit; a third of the time no budget at all.
        s.budgets += _fundUnits(s.c, "A", budgetSeed[0] % 3 == 0 ? 0 : uint256(budgetSeed[0]) * 2);
        s.budgets += _fundUnits(s.c, "B", budgetSeed[1] % 3 == 0 ? 0 : uint256(budgetSeed[1]) * 2);
        s.budgets += _fundUnits(s.c, "C", budgetSeed[2] % 3 == 0 ? 0 : uint256(budgetSeed[2]) * 2);
        closeFunding();
        (s.principalBefore[0],) = loan(s.c, "A");
        (s.principalBefore[1],) = loan(s.c, "B");
        (s.principalBefore[2],) = loan(s.c, "C");
        (s.principalBefore[3],) = loan(s.c, "D");
        s.lentBefore = pim.totalLent();

        Gordion.Leg[] memory legs = new Gordion.Leg[](3);
        for (uint256 i = 0; i < 3; i++) {
            legs[i] = Gordion.Leg(s.ids[i], uint128(_part(s.amount[i], legSeed[i])));
        }
        // Often close the loop evenly (same size on every leg): the cashless cycle that nets a borrower's collateral.
        if (legSeed[0] % 2 == 0) {
            uint256 m = s.amount[0] < s.amount[1] ? s.amount[0] : s.amount[1];
            m = m < s.amount[2] ? m : s.amount[2];
            for (uint256 i = 0; i < 3; i++) {
                legs[i].x = uint128(m);
            }
        }
        legs = sorted(legs);

        vm.prank(solver);
        try g.settle(s.c, s.r, legs) {
            _assertCovered(s.c, s.r, "A");
            _assertCovered(s.c, s.r, "B");
            _assertCovered(s.c, s.r, "C");
            _claimed(s.c, s.r, "A");
            _claimed(s.c, s.r, "B");
            _claimed(s.c, s.r, "C");
            assertEq(token.balanceOf(address(g)), 0, "Gordion keeps nothing");
            (uint128 pa,) = loan(s.c, "A");
            (uint128 pb,) = loan(s.c, "B");
            (uint128 pc,) = loan(s.c, "C");
            (uint128 pd,) = loan(s.c, "D");
            assertEq(pim.totalLent(), uint256(pa) + pb + pc + pd, "the vault books exactly the open principals");
        } catch {
            // A rejected settle changes nothing.
            for (uint256 i = 0; i < 3; i++) {
                assertEq(outstanding(s.ids[i]), s.amount[i]);
            }
            assertEq(token.balanceOf(address(g)), s.budgets);
            assertEq(pim.totalLent(), s.lentBefore);
            (uint128 pa,) = loan(s.c, "A");
            (uint128 pb,) = loan(s.c, "B");
            (uint128 pc,) = loan(s.c, "C");
            (uint128 pd,) = loan(s.c, "D");
            assertEq(pa, s.principalBefore[0]);
            assertEq(pb, s.principalBefore[1]);
            assertEq(pc, s.principalBefore[2]);
            assertEq(pd, s.principalBefore[3]);
        }
    }

    /// loan principal <= creditLimit on what is still open + the member's unclaimed payout.
    function _assertCovered(uint256 c, uint64 r, string memory name) internal view {
        (uint128 principal,) = loan(c, name);
        (uint128 budget, int128 net, uint128 draw,) = g.memberRounds(c, r, admin(name));
        int256 payoutAmount = int256(uint256(budget)) + net + int256(uint256(draw));
        assertGe(payoutAmount, 0);
        assertLe(uint256(principal), g.creditLimit(c, admin(name), 0) + uint256(payoutAmount), name);
    }

    /// 1 cent to 1,000,000 euros, whole cents.
    function _cents(uint32 seed) internal pure returns (uint256) {
        return (uint256(seed) % 100_000_000 + 1) * 10_000;
    }

    /// A whole-cent part of `amount`, at least one cent.
    function _part(uint256 amount, uint32 seed) internal pure returns (uint256) {
        uint256 cents = amount / 10_000;
        return (uint256(seed) % cents + 1) * 10_000;
    }

    function _fund(uint256 c, string memory name, uint32 seed) internal returns (uint256 amount) {
        amount = uint256(seed) % 1_000_000_000_000; // up to 1,000,000 euros, any unit
        if (amount > 0) deposit(c, name, amount);
    }

    function _fundUnits(uint256 c, string memory name, uint256 amount) internal returns (uint256) {
        if (amount > 0) deposit(c, name, amount);
        return amount;
    }

    function _claimed(uint256 c, uint64 r, string memory name) internal returns (uint256 got) {
        uint256 before = token.balanceOf(payout(name));
        claim(c, r, name);
        got = token.balanceOf(payout(name)) - before;
    }
}
