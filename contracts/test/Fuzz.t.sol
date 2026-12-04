// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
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

    function _claimed(uint256 c, uint64 r, string memory name) internal returns (uint256 got) {
        uint256 before = token.balanceOf(payout(name));
        claim(c, r, name);
        got = token.balanceOf(payout(name)) - before;
    }
}
