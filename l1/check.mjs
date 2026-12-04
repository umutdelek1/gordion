// Checks the consortium L1 configuration in this folder for the mistakes that are easy to make by hand: the block
// gas limit out of step with the fee config, an allow list without an admin, an admin that is not the operator the
// rest of the repo uses, a chain id that collides with Avalanche's own chains, or a subnet config that would serve
// the chain's contents to non-validators. No dependencies:  node l1/check.mjs
import { readFileSync } from "node:fs";

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const genesis = read("./genesis.json");
const subnet = read("./subnet-config.json");
const fuji = read("../contracts/deployments/43113.json");

let failed = 0;
const check = (what, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${what}${detail ? `: ${detail}` : ""}`);
  if (!ok) failed++;
};
const isAddress = (a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
const c = genesis.config;
const operator = (fuji.deployer ?? fuji.operator ?? "").toLowerCase();

check("chain id is not an Avalanche C-Chain id", ![43113, 43114].includes(c.chainId), String(c.chainId));
check("block gas limit matches feeConfig.gasLimit", BigInt(genesis.gasLimit) === BigInt(c.feeConfig.gasLimit), `${BigInt(genesis.gasLimit)} / ${c.feeConfig.gasLimit}`);
check("fees are burned, not paid to a validator", c.allowFeeRecipients === false);
check("Warp is on (ICM for the bridged euro token and for validator changes)", c.warpConfig?.blockTimestamp === 0);
for (const key of ["txAllowListConfig", "contractDeployerAllowListConfig", "contractNativeMinterConfig"]) {
  const admins = c[key]?.adminAddresses ?? [];
  check(`${key} is on from genesis`, c[key]?.blockTimestamp === 0);
  check(`${key} has an admin`, admins.length > 0 && admins.every(isAddress));
  check(`${key} admin is the Gordion operator`, !operator || admins.some((a) => a.toLowerCase() === operator), admins.join(","));
}
const funded = Object.keys(genesis.alloc ?? {}).map((a) => `0x${a.replace(/^0x/, "")}`.toLowerCase());
check("the operator holds gas at genesis (it mints more for members)", !operator || funded.includes(operator));
check("subnet config keeps the chain to validators", subnet.validatorOnly === true);

if (failed) {
  console.log(`\n${failed} problem(s)`);
  process.exit(1);
}
console.log("\nL1 configuration is consistent.");
