// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {Gordion} from "../src/Gordion.sol";
import {PimVault} from "../src/PimVault.sol";
import {GordionTestToken} from "../src/GordionTestToken.sol";

/// Shared setup: a token, a Pim vault wired to Gordion, an operator and a solver, and helpers that act as members.
abstract contract Base is Test {
    uint256 internal constant EUR = 1e6;
    uint64 internal constant DELAY = 15;
    bytes32 internal constant AGREEMENT = keccak256("Gordion framework set-off agreement v1");

    GordionTestToken internal token;
    PimVault internal pim;
    Gordion internal g;

    address internal operator = makeAddr("operator");
    address internal solver = makeAddr("solver");
    address internal lp = makeAddr("lp");

    struct Who {
        address admin;
        uint256 adminPk;
        address ops;
        address payout;
    }

    mapping(string => Who) internal who;

    function setUp() public virtual {
        vm.warp(1_000 days);
        token = new GordionTestToken("Test Euro", "tEUR");
        g = new Gordion();
        // The operator deploys the vault: only a vault's deployer can create the one cluster that borrows from it.
        vm.startPrank(operator);
        pim = new PimVault(IERC20(address(token)), "Gordion Pim tEUR", "pimEUR");
        pim.setBorrower(address(g));
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- helpers

    function newCluster(bool withPim) internal returns (uint256 id) {
        vm.prank(operator);
        id = g.createCluster(
            IERC20(address(token)),
            withPim ? pim : PimVault(address(0)),
            solver,
            DELAY,
            5_000,
            50,
            uint128(1_000_000 * EUR),
            AGREEMENT
        );
    }

    function member(uint256 clusterId, string memory name) internal returns (address memberAdmin) {
        return member(clusterId, name, true);
    }

    /// @param rated whether the member's debts back Pim credit (most tests rate every member, as before v5).
    function member(uint256 clusterId, string memory name, bool rated) internal returns (address memberAdmin) {
        Who memory w = who[name];
        if (w.admin == address(0)) {
            (w.admin, w.adminPk) = makeAddrAndKey(string.concat(name, ".admin"));
            w.ops = makeAddr(string.concat(name, ".ops"));
            w.payout = makeAddr(string.concat(name, ".payout"));
            who[name] = w;
        }
        bytes32 vat = keccak256(abi.encode("VAT", name));
        bytes memory sig = signJoin(w.adminPk, clusterId, w.admin, w.ops, w.payout, vat);
        vm.prank(operator);
        g.addMember(clusterId, w.admin, w.ops, w.payout, vat, rated, sig);
        return w.admin;
    }

    function signPayout(string memory name, uint256 clusterId, address newPayout, uint64 deadline)
        internal
        view
        returns (bytes memory)
    {
        bytes32 digest =
            MessageHashUtils.toEthSignedMessageHash(g.payoutMessage(clusterId, admin(name), newPayout, deadline));
        (uint8 v, bytes32 r, bytes32 s_) = vm.sign(who[name].adminPk, digest);
        return abi.encodePacked(r, s_, v);
    }

    function signJoin(
        uint256 pk,
        uint256 clusterId,
        address adminAddr,
        address opsAddr,
        address payoutAddr,
        bytes32 vat
    ) internal view returns (bytes memory) {
        bytes32 digest = MessageHashUtils.toEthSignedMessageHash(
            g.joinMessage(clusterId, adminAddr, opsAddr, payoutAddr, vat)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function ops(string memory name) internal view returns (address) {
        return who[name].ops;
    }

    function admin(string memory name) internal view returns (address) {
        return who[name].admin;
    }

    function payout(string memory name) internal view returns (address) {
        return who[name].payout;
    }

    /// Creates an invoice seller -> debtor (debtor owes seller), due `daysOverdue` days ago.
    function invoice(
        uint256 clusterId,
        string memory seller,
        string memory debtor,
        string memory number,
        uint256 amount,
        uint256 daysOverdue
    ) internal returns (bytes32 id) {
        vm.prank(ops(seller));
        id = g.createInvoice(
            clusterId,
            admin(seller),
            admin(debtor),
            keccak256(bytes(number)),
            uint128(amount),
            uint64(block.timestamp - daysOverdue * 1 days)
        );
    }

    function accept(bytes32 id, string memory debtor) internal {
        vm.prank(ops(debtor));
        g.acceptInvoice(id);
    }

    /// Opens a round after the eligibility delay has passed for everything accepted so far, and returns its id.
    function openAfterDelay(uint256 clusterId) internal returns (uint64 roundId) {
        vm.warp(block.timestamp + DELAY);
        vm.prank(operator);
        roundId = g.openRound(clusterId, 10, 100);
    }

    function deposit(uint256 clusterId, string memory name, uint256 amount) internal {
        token.mint(ops(name), amount);
        vm.startPrank(ops(name));
        token.approve(address(g), amount);
        g.deposit(clusterId, admin(name), uint128(amount));
        vm.stopPrank();
    }

    function closeFunding() internal {
        vm.warp(block.timestamp + 10);
    }

    function settleAs(address caller, uint256 clusterId, uint64 roundId, Gordion.Leg[] memory legs) internal {
        vm.prank(caller);
        g.settle(clusterId, roundId, legs);
    }

    /// Sorts legs ascending by invoice id (insertion sort; small arrays).
    function sorted(Gordion.Leg[] memory legs) internal pure returns (Gordion.Leg[] memory) {
        for (uint256 i = 1; i < legs.length; i++) {
            Gordion.Leg memory k = legs[i];
            uint256 j = i;
            while (j > 0 && uint256(legs[j - 1].invoiceId) > uint256(k.invoiceId)) {
                legs[j] = legs[j - 1];
                j--;
            }
            legs[j] = k;
        }
        return legs;
    }

    function one(bytes32 id, uint256 x) internal pure returns (Gordion.Leg[] memory legs) {
        legs = new Gordion.Leg[](1);
        legs[0] = Gordion.Leg(id, uint128(x));
    }

    function two(bytes32 a, uint256 xa, bytes32 b, uint256 xb) internal pure returns (Gordion.Leg[] memory legs) {
        legs = new Gordion.Leg[](2);
        legs[0] = Gordion.Leg(a, uint128(xa));
        legs[1] = Gordion.Leg(b, uint128(xb));
        return sorted(legs);
    }

    function outstanding(bytes32 id) internal view returns (uint128 o) {
        (,,,, o,,,,) = g.invoices(id);
    }

    function phase(uint256 clusterId, uint64 roundId) internal view returns (Gordion.Phase p) {
        (,,, p,,,) = g.rounds(clusterId, roundId);
    }

    function loan(uint256 clusterId, string memory name) internal view returns (uint128 principal, uint128 fee) {
        (principal, fee,,) = g.loans(clusterId, admin(name));
    }

    /// Claims as the operator, like the demo and the live page do.
    function claim(uint256 clusterId, uint64 roundId, string memory name) internal {
        vm.prank(operator);
        g.claim(clusterId, roundId, admin(name), payout(name));
    }
}
