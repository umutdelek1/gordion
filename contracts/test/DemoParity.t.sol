// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Gordion} from "../src/Gordion.sol";
import {Base} from "./Base.t.sol";

/// The landing page's demo story (fixtures/demo-story.json, generated from app/src/lib/story.ts) settles on the
/// contract unchanged: same amounts per invoice, same closed totals, same Pim draw. If the solver or the credit rule
/// drifts from the contract, this fails.
contract DemoParityTest is Base {
    string internal json;
    string[] internal firms;
    uint256 internal n;

    function setUp() public override {
        super.setUp();
        json = vm.readFile(string.concat(vm.projectRoot(), "/test/fixtures/demo-story.json"));
        firms = vm.parseJsonStringArray(json, ".firms");
        n = vm.parseJsonUintArray(json, ".round1.x").length;
    }

    function test_demo_story_settles_on_chain_as_the_landing_shows() public {
        vm.prank(operator);
        uint256 c = g.createCluster(
            IERC20(address(token)),
            pim,
            solver,
            uint64(vm.parseJsonUint(json, ".cluster.eligibilityDelay")),
            uint16(vm.parseJsonUint(json, ".cluster.ltvBps")),
            uint16(vm.parseJsonUint(json, ".cluster.feeBps")),
            uint128(vm.parseJsonUint(json, ".cluster.creditCapEur") * EUR),
            AGREEMENT
        );
        for (uint256 i = 0; i < firms.length; i++) {
            member(c, firms[i]);
        }
        token.mint(lp, 1_000_000 * EUR);
        vm.startPrank(lp);
        token.approve(address(pim), type(uint256).max);
        pim.deposit(1_000_000 * EUR, lp);
        vm.stopPrank();

        bytes32[] memory ids = new bytes32[](n);
        for (uint256 i = 0; i < n; i++) {
            string memory at = string.concat(".invoices[", vm.toString(i), "]");
            ids[i] = invoice(
                c,
                vm.parseJsonString(json, string.concat(at, ".seller")),
                vm.parseJsonString(json, string.concat(at, ".debtor")),
                vm.parseJsonString(json, string.concat(at, ".number")),
                vm.parseJsonUint(json, string.concat(at, ".amount")),
                vm.parseJsonUint(json, string.concat(at, ".daysOverdue"))
            );
        }
        for (uint256 i = 0; i < n; i++) {
            accept(ids[i], vm.parseJsonString(json, string.concat(".invoices[", vm.toString(i), "].debtor")));
        }

        // Round 1: no cash, no credit.
        uint64 r1 = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r1, _legs(ids, vm.parseJsonUintArray(json, ".round1.x")));
        (,,,, uint128 closed1, uint128 cash1, uint128 pim1) = g.rounds(c, r1);
        assertEq(closed1, vm.parseJsonUint(json, ".round1.closed"));
        assertEq(cash1, 0);
        assertEq(pim1, 0);

        // Round 2: the budgets from the story, plus Pim credit under the contract's rule.
        uint64 r2 = openAfterDelay(c);
        uint256[] memory budgets = vm.parseJsonUintArray(json, ".round2.budgets");
        for (uint256 i = 0; i < firms.length; i++) {
            if (budgets[i] > 0) deposit(c, firms[i], budgets[i]);
        }
        closeFunding();
        settleAs(solver, c, r2, _legs(ids, vm.parseJsonUintArray(json, ".round2.x")));
        (,,,, uint128 closed2, uint128 cash2, uint128 pim2) = g.rounds(c, r2);
        assertEq(closed2, vm.parseJsonUint(json, ".round2.closed"));
        assertEq(pim2, vm.parseJsonUint(json, ".round2.pim"));
        // cashUsed counts every euro that moved: the members' own cash and what they borrowed.
        assertEq(cash2, vm.parseJsonUint(json, ".round2.ownCash") + pim2);

        // Everyone claims; Gordion keeps nothing, and the outstanding total matches the landing's "remaining".
        for (uint256 i = 0; i < firms.length; i++) {
            claim(c, r2, firms[i]);
        }
        assertEq(token.balanceOf(address(g)), 0);
        uint256 left;
        for (uint256 i = 0; i < n; i++) {
            left += outstanding(ids[i]);
        }
        assertEq(left, vm.parseJsonUint(json, ".remaining"));
    }

    /// Non-zero amounts as legs, sorted by invoice id as the contract requires.
    function _legs(bytes32[] memory ids, uint256[] memory x) internal pure returns (Gordion.Leg[] memory legs) {
        uint256 k;
        for (uint256 i = 0; i < x.length; i++) {
            if (x[i] > 0) k++;
        }
        legs = new Gordion.Leg[](k);
        k = 0;
        for (uint256 i = 0; i < x.length; i++) {
            if (x[i] > 0) legs[k++] = Gordion.Leg(ids[i], uint128(x[i]));
        }
        legs = sorted(legs);
    }
}
