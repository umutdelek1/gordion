// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Gordion} from "../src/Gordion.sol";
import {PimVault} from "../src/PimVault.sol";
import {GordionTestToken} from "../src/GordionTestToken.sol";

/// Deploys the test token, the Pim vault and Gordion, wires the vault to Gordion and seeds the vault with test
/// liquidity (the "anchor" deposit of the demo). Writes the addresses to deployments/<chainId>.json.
/// The deploying key becomes the vault's deployer: only it can create the one cluster that borrows from this vault,
/// so the demo cluster must be created with the same key.
///
///   cp ../.env.example ../.env   # set PRIVATE_KEY to a fresh Fuji-only key with test AVAX
///   source ../.env
///   forge script script/Deploy.s.sol --rpc-url fuji --broadcast --verify
contract Deploy is Script {
    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        uint256 seed = vm.envOr("PIM_SEED", uint256(1_000_000e6));

        vm.startBroadcast(pk);
        GordionTestToken token = new GordionTestToken("Gordion Test Euro", "tEUR");
        PimVault pim = new PimVault(IERC20(address(token)), "Gordion Pim tEUR", "pimEUR");
        Gordion gordion = new Gordion();
        pim.setBorrower(address(gordion));
        if (seed > 0) {
            token.mint(deployer, seed);
            token.approve(address(pim), seed);
            pim.deposit(seed, deployer);
        }
        vm.stopBroadcast();

        console.log("chainId          ", block.chainid);
        console.log("deployer         ", deployer);
        console.log("GordionTestToken ", address(token));
        console.log("PimVault         ", address(pim));
        console.log("Gordion          ", address(gordion));
        console.log("Pim seed (units) ", seed);

        string memory json = "deployment";
        vm.serializeUint(json, "chainId", block.chainid);
        vm.serializeAddress(json, "deployer", deployer);
        vm.serializeAddress(json, "GordionTestToken", address(token));
        vm.serializeAddress(json, "PimVault", address(pim));
        string memory out = vm.serializeAddress(json, "Gordion", address(gordion));
        vm.writeJson(out, string.concat("deployments/", vm.toString(block.chainid), ".json"));
    }
}
