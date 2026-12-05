// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Gordion} from "../src/Gordion.sol";
import {Base} from "./Base.t.sol";

/// The landing page's demo story (fixtures/demo-story.json, generated from app/src/lib/story.ts) settles on the
/// contract unchanged: same amounts per invoice, same closed totals, same Pim draw, and the loan is repaid in round 3.
/// If the solver or the credit rule drifts from the contract, this fails.
contract DemoParityTest is Base {
    string internal json;
    string[] internal firms;
    uint256 internal c;
    bytes32[] internal ids;

    function setUp() public override {
        super.setUp();
        json = vm.readFile(string.concat(vm.projectRoot(), "/test/fixtures/demo-story.json"));
        firms = vm.parseJsonStringArray(json, ".firms");
    }

    function test_demo_story_settles_on_chain_as_the_landing_shows() public {
        _setupCluster();
        _round1();
        _round2();
        _round3();
    }

    function _setupCluster() internal {
        vm.prank(operator);
        c = g.createCluster(
            IERC20(address(token)),
            pim,
            solver,
            uint64(vm.parseJsonUint(json, ".cluster.eligibilityDelay")),
            uint16(vm.parseJsonUint(json, ".cluster.ltvBps")),
            uint16(vm.parseJsonUint(json, ".cluster.feeBps")),
            uint128(vm.parseJsonUint(json, ".cluster.creditCapEur") * EUR),
            AGREEMENT
        );
        // As on the live page and in the demo run: only the anchor retailer's debts back Pim credit.
        for (uint256 i = 0; i < firms.length; i++) {
            member(c, firms[i], keccak256(bytes(firms[i])) == keccak256("arasta"));
        }
        token.mint(lp, 1_000_000 * EUR);
        vm.startPrank(lp);
        token.approve(address(pim), type(uint256).max);
        pim.deposit(1_000_000 * EUR, lp);
        vm.stopPrank();

        uint256 n = vm.parseJsonUintArray(json, ".round1.x").length;
        for (uint256 i = 0; i < n; i++) {
            string memory at = string.concat(".invoices[", vm.toString(i), "]");
            ids.push(
                invoice(
                    c,
                    vm.parseJsonString(json, string.concat(at, ".seller")),
                    vm.parseJsonString(json, string.concat(at, ".debtor")),
                    vm.parseJsonString(json, string.concat(at, ".number")),
                    vm.parseJsonUint(json, string.concat(at, ".amount")),
                    vm.parseJsonUint(json, string.concat(at, ".daysOverdue"))
                )
            );
        }
        for (uint256 i = 0; i < n; i++) {
            accept(ids[i], vm.parseJsonString(json, string.concat(".invoices[", vm.toString(i), "].debtor")));
        }
    }

    /// Round 1: no cash, no credit.
    function _round1() internal {
        uint64 r = openAfterDelay(c);
        closeFunding();
        settleAs(solver, c, r, _legs(vm.parseJsonUintArray(json, ".round1.x")));
        (,,,, uint128 closed, uint128 cash, uint128 pimUsed) = g.rounds(c, r);
        assertEq(closed, vm.parseJsonUint(json, ".round1.closed"));
        assertEq(cash, 0);
        assertEq(pimUsed, 0);
    }

    /// Round 2: the budgets from the story, plus Pim credit under the contract's rule.
    function _round2() internal {
        uint64 r = _fundedRound(".round2");
        (,,,, uint128 closed, uint128 cash, uint128 pimUsed) = g.rounds(c, r);
        assertEq(closed, vm.parseJsonUint(json, ".round2.closed"));
        assertEq(pimUsed, vm.parseJsonUint(json, ".round2.pim"));
        // cashUsed counts every euro that moved: the members' own cash and what they borrowed.
        assertEq(cash, vm.parseJsonUint(json, ".round2.ownCash") + pimUsed);

        // Everyone claims; Gordion keeps nothing, and the outstanding total matches the landing's "remaining".
        _claimAll(r);
        assertEq(token.balanceOf(address(g)), 0);
        assertEq(_left(), vm.parseJsonUint(json, ".remaining"));
        uint256[] memory owed = vm.parseJsonUintArray(json, ".owedAfterR2");
        for (uint256 i = 0; i < firms.length; i++) {
            (uint128 principal, uint128 fee) = loan(c, firms[i]);
            assertEq(uint256(principal) + fee, owed[i], "loan as the story books it");
        }
    }

    /// Round 3: the rest is paid; settled payouts repay the Pim loans first, and the fee raises the share price.
    function _round3() internal {
        uint256 priceBefore = pim.convertToAssets(1e18);
        uint64 r = _fundedRound(".round3");
        (,,,, uint128 closed,, uint128 pimUsed) = g.rounds(c, r);
        assertEq(closed, vm.parseJsonUint(json, ".round3.closed"));
        assertEq(pimUsed, vm.parseJsonUint(json, ".round3.pim"));
        _claimAll(r);
        for (uint256 i = 0; i < firms.length; i++) {
            (uint128 principal, uint128 fee) = loan(c, firms[i]);
            assertEq(uint256(principal) + fee, 0, "every loan is repaid");
        }
        assertEq(token.balanceOf(address(g)), 0);
        assertEq(pim.totalLent(), 0);
        assertGt(pim.convertToAssets(1e18), priceBefore, "the fee went to the LPs");
        assertEq(_left(), vm.parseJsonUint(json, ".remainingAfterR3"));
    }

    function _fundedRound(string memory key) internal returns (uint64 r) {
        r = openAfterDelay(c);
        uint256[] memory budgets = vm.parseJsonUintArray(json, string.concat(key, ".budgets"));
        for (uint256 i = 0; i < firms.length; i++) {
            if (budgets[i] > 0) deposit(c, firms[i], budgets[i]);
        }
        closeFunding();
        settleAs(solver, c, r, _legs(vm.parseJsonUintArray(json, string.concat(key, ".x"))));
    }

    function _claimAll(uint64 r) internal {
        for (uint256 i = 0; i < firms.length; i++) {
            claim(c, r, firms[i]);
        }
    }

    function _left() internal view returns (uint256 left) {
        for (uint256 i = 0; i < ids.length; i++) {
            left += outstanding(ids[i]);
        }
    }

    /// Non-zero amounts as legs, sorted by invoice id as the contract requires.
    function _legs(uint256[] memory x) internal view returns (Gordion.Leg[] memory legs) {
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
