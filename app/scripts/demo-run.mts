// The Fuji demo run: the landing page's story played out with real transactions.
//
// It runs every step on a local replica of Fuji (anvil with chain id 43113 and the same deployment at the same
// nonces), checks the results against app/src/lib/story.ts, and writes every signed transaction to a bundle. The
// replica proves the bundle before anything reaches Fuji; any client can then relay the bundle to Fuji unchanged
// (same raw bytes, same hashes), waiting where a step says so.
//
//   anvil --chain-id 43113 --block-base-fee-per-gas 10    # then replay the Fuji deployment on it (see README)
//   DEMO_KEYS=/path/to/demo-keys.json \
//     node --import ../scripts/ts-register.mjs scripts/demo-run.mts http://127.0.0.1:8545 ../contracts/demo/fuji-run.json
//
// DEMO_KEYS is a JSON file kept outside the repo: { operator, solver, firms: { <firm>: { admin, ops, payout } } },
// each a private key of a fresh Fuji-only account. The operator must be the key that deployed the Pim vault (only
// that key can create the cluster that borrows from it). Every company, amount and date is a simulation on tEUR.
import { readFileSync, writeFileSync } from "node:fs";
import {
  createPublicClient,
  decodeEventLog,
  encodeFunctionData,
  http,
  keccak256,
  parseEther,
  toBytes,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { gordionAbi, pimVaultAbi, testTokenAbi } from "../src/lib/abi.ts";
import { CLUSTER, FIRMS, INVOICES, RATED, ROUND2_BUDGETS, ROUND3_BUDGETS, type FirmKey } from "../src/lib/demo.ts";
import { STORY } from "../src/lib/story.ts";

const [rpcUrl, outFile] = process.argv.slice(2);
if (!rpcUrl || !outFile || !process.env.DEMO_KEYS) {
  console.error("usage: DEMO_KEYS=<keys.json> node --import ../scripts/ts-register.mjs scripts/demo-run.mts <replica rpc> <out.json>");
  process.exit(2);
}

const EUR = 1_000_000n;
const CHAIN_ID = 43113;
const MAX_FEE = 1_000_000_000n; // 1 gwei: far above Fuji's base fee, so the bundle stays valid for a long time
const TIP = 1_000n;
const FUNDING_WINDOW = 90n; // seconds the relay has to land the deposits of a round
const SETTLE_WINDOW = 3_600n;
const LONG_SETTLE_WINDOW = 30n * 86_400n; // the last round stays open for eth_call simulations (the contract caps windows at 30 days)

const deployment = JSON.parse(readFileSync(new URL("../../contracts/deployments/43113.json", import.meta.url), "utf8"));
const GORDION = deployment.Gordion as Address;
const PIM = deployment.PimVault as Address;
const TOKEN = deployment.GordionTestToken as Address;

const keys = JSON.parse(readFileSync(process.env.DEMO_KEYS, "utf8"));
const operator = privateKeyToAccount(keys.operator);
const solver = privateKeyToAccount(keys.solver);
const firm = Object.fromEntries(
  FIRMS.map((f) => [
    f.key,
    {
      admin: privateKeyToAccount(keys.firms[f.key].admin),
      ops: privateKeyToAccount(keys.firms[f.key].ops),
      payout: privateKeyToAccount(keys.firms[f.key].payout).address,
    },
  ]),
) as Record<FirmKey, { admin: PrivateKeyAccount; ops: PrivateKeyAccount; payout: Address }>;
if (operator.address.toLowerCase() !== String(deployment.deployer).toLowerCase()) {
  throw new Error("the operator key must be the deployer of the Pim vault");
}

const client = createPublicClient({ transport: http(rpcUrl) });
const rpc = (method: string, params: unknown[] = []) => client.request({ method: method as never, params: params as never });

interface Recorded {
  phase: string;
  label: string;
  from: Address;
  to: Address;
  gas: string;
  hash: Hex;
  raw: Hex;
  /** Relay waits until `seconds` after the receipt of step `after` (by label) before sending. */
  wait?: { after: string; seconds: number };
  /** Relay simulates the call first (eth_call) and retries while it reverts, e.g. while funding is still open. */
  simulate?: boolean;
}
const steps: Recorded[] = [];
let phase = "";

async function send(
  label: string,
  from: PrivateKeyAccount,
  to: Address,
  data: Hex,
  opts: { value?: bigint; wait?: { after: string; seconds: number }; simulate?: boolean } = {},
) {
  if (opts.wait) {
    // On the replica, time is moved forward instead of waited for.
    await rpc("evm_increaseTime", [opts.wait.seconds]);
    await rpc("evm_mine");
  }
  const value = opts.value ?? 0n;
  const estimate = await client.estimateGas({ account: from.address, to, data, value });
  // Fuji pays no gas refunds, so a call can use up to a quarter more than the replica measures.
  const gas = (estimate * 135n) / 100n + 25_000n;
  const nonce = await client.getTransactionCount({ address: from.address, blockTag: "pending" });
  const raw = await from.signTransaction({
    chainId: CHAIN_ID,
    type: "eip1559",
    nonce,
    to,
    data,
    value,
    gas,
    maxFeePerGas: MAX_FEE,
    maxPriorityFeePerGas: TIP,
  });
  const hash = (await rpc("eth_sendRawTransaction", [raw])) as Hex;
  await rpc("evm_mine");
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted on the replica`);
  steps.push({ phase, label, from: from.address, to, gas: gas.toString(), hash, raw, wait: opts.wait, simulate: opts.simulate });
  return receipt;
}

const read = <T>(address: Address, abi: readonly unknown[], functionName: string, args: unknown[] = []) =>
  client.readContract({ address, abi: abi as never, functionName: functionName as never, args: args as never }) as Promise<T>;
const call = (abi: readonly unknown[], functionName: string, args: unknown[]) =>
  encodeFunctionData({ abi: abi as never, functionName: functionName as never, args: args as never });

function check(what: string, got: bigint, want: bigint) {
  if (got !== want) throw new Error(`${what}: chain ${got}, story ${want}`);
  console.log(`  ✓ ${what}: ${Number(got) / 1e6}`);
}

// ---------------------------------------------------------------------------------------------- the run

const nowSec = BigInt(Math.floor(Date.now() / 1000));
const numberHash = (n: string) => keccak256(toBytes(n));
const vatHash = (k: FirmKey) => keccak256(toBytes(`GORDION-DEMO-VKN-${k}`)); // fictional tax ids

// DEMO_FUND_AVAX=0 skips this when the accounts already hold gas from an earlier run (same keys, new contracts).
phase = "fund";
const FUND = process.env.DEMO_FUND_AVAX ?? "0.01";
for (const acct of [solver, ...FIRMS.map((f) => firm[f.key].ops)]) {
  if (FUND === "0") break;
  await send(`AVAX for gas → ${acct.address}`, operator, acct.address, "0x", { value: parseEther(FUND) });
}

phase = "cluster";
const created = await send(
  "createCluster",
  operator,
  GORDION,
  call(gordionAbi, "createCluster", [
    TOKEN,
    PIM,
    solver.address,
    BigInt(CLUSTER.eligibilityDelay),
    CLUSTER.ltvBps,
    CLUSTER.feeBps,
    BigInt(CLUSTER.creditCapEur) * EUR,
    keccak256(toBytes(CLUSTER.agreement)),
  ]),
);
const clusterId = await read<bigint>(GORDION, gordionAbi, "clusterCount");
console.log(`cluster ${clusterId} (tx ${created.transactionHash})`);
for (const f of FIRMS) {
  const m = firm[f.key];
  const message = await read<Hex>(GORDION, gordionAbi, "joinMessage", [clusterId, m.admin.address, m.ops.address, m.payout, vatHash(f.key)]);
  const sig = await m.admin.signMessage({ message: { raw: message } });
  await send(
    `addMember ${f.key}`,
    operator,
    GORDION,
    call(gordionAbi, "addMember", [clusterId, m.admin.address, m.ops.address, m.payout, vatHash(f.key), RATED.includes(f.key), sig]),
  );
}

phase = "invoices";
const ids: Hex[] = [];
for (const inv of INVOICES) {
  const seller = firm[inv.seller];
  const id = await read<Hex>(GORDION, gordionAbi, "invoiceId", [clusterId, seller.admin.address, numberHash(inv.number)]);
  ids.push(id);
  await send(
    `createInvoice ${inv.number}`,
    seller.ops,
    GORDION,
    call(gordionAbi, "createInvoice", [
      clusterId,
      seller.admin.address,
      firm[inv.debtor].admin.address,
      numberHash(inv.number),
      BigInt(inv.eur) * EUR,
      nowSec - BigInt(inv.daysOverdue) * 86_400n,
    ]),
  );
}
for (const [i, inv] of INVOICES.entries()) {
  await send(`acceptInvoice ${inv.number}`, firm[inv.debtor].ops, GORDION, call(gordionAbi, "acceptInvoice", [ids[i]]));
}
const lastAccept = `acceptInvoice ${INVOICES[INVOICES.length - 1]!.number}`;

/** Legs of a story round: non-zero amounts per invoice, ascending by invoice id as the contract requires. */
const legsOf = (x: bigint[]) =>
  x
    .map((v, i) => ({ invoiceId: ids[i] as Hex, x: v }))
    .filter((l) => l.x > 0n)
    .sort((a, b) => (BigInt(a.invoiceId) < BigInt(b.invoiceId) ? -1 : 1));

async function round(
  n: number,
  story: { x: bigint[]; closed: bigint; ownCash: bigint; pim: bigint },
  budgets: Partial<Record<FirmKey, number>>,
  fundingWindow: bigint,
  eligibleAfter?: string,
) {
  phase = `round${n}`;
  const open = `openRound ${n}`;
  await send(open, operator, GORDION, call(gordionAbi, "openRound", [clusterId, fundingWindow, SETTLE_WINDOW]), {
    // Invoices count once the debtor's veto window has passed.
    ...(eligibleAfter ? { wait: { after: eligibleAfter, seconds: CLUSTER.eligibilityDelay + 3 } } : {}),
  });
  for (const [k, eur] of Object.entries(budgets) as [FirmKey, number][]) {
    await send(`deposit ${k} €${eur}`, firm[k].ops, GORDION, call(gordionAbi, "deposit", [clusterId, firm[k].admin.address, BigInt(eur) * EUR]));
  }
  await send(`settle round ${n}`, solver, GORDION, call(gordionAbi, "settle", [clusterId, BigInt(n), legsOf(story.x)]), {
    wait: { after: open, seconds: Number(fundingWindow) + 3 },
    simulate: true,
  });
  const r = await read<readonly [bigint, bigint, bigint, number, bigint, bigint, bigint]>(GORDION, gordionAbi, "rounds", [clusterId, BigInt(n)]);
  console.log(`round ${n}`);
  check("closed", r[4], story.closed);
  check("cash moved", r[5], story.ownCash + story.pim);
  check("Pim", r[6], story.pim);
}

// Arasta's cash for rounds 2 and 3, from the test-token faucet.
phase = "cash";
const arastaCash = BigInt((ROUND2_BUDGETS.arasta ?? 0) + (ROUND3_BUDGETS.arasta ?? 0)) * EUR;
await send("tEUR faucet → Arasta", firm.arasta.ops, TOKEN, call(testTokenAbi, "mint", [firm.arasta.ops.address, arastaCash]));
await send("Arasta approves Gordion", firm.arasta.ops, TOKEN, call(testTokenAbi, "approve", [GORDION, arastaCash]));

await round(1, STORY.round1, {}, 10n, lastAccept);

await round(2, STORY.round2, ROUND2_BUDGETS, FUNDING_WINDOW);
for (const f of FIRMS) {
  await send(`claim round 2 ${f.key}`, operator, GORDION, call(gordionAbi, "claim", [clusterId, 2n, firm[f.key].admin.address, firm[f.key].payout]));
}
const [principal, fee] = await read<readonly [bigint, bigint, bigint]>(GORDION, gordionAbi, "loans", [clusterId, firm.teyel.admin.address]);
check("Teyel owes the vault", principal + fee, STORY.owedAfterR2.teyel ?? 0n);

const priceBefore = await read<bigint>(PIM, pimVaultAbi, "convertToAssets", [10n ** 18n]);
await round(3, STORY.round3, ROUND3_BUDGETS, FUNDING_WINDOW);
const claimed: Hex[] = [];
for (const f of FIRMS) {
  const rc = await send(`claim round 3 ${f.key}`, operator, GORDION, call(gordionAbi, "claim", [clusterId, 3n, firm[f.key].admin.address, firm[f.key].payout]));
  claimed.push(rc.transactionHash);
  for (const log of rc.logs) {
    if (log.address.toLowerCase() !== GORDION.toLowerCase()) continue;
    try {
      const ev = decodeEventLog({ abi: gordionAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "LoanRepaid") console.log(`  ✓ ${f.key} repaid the vault from its payout:`, ev.args);
    } catch {
      // other events
    }
  }
}
const [p2, f2] = await read<readonly [bigint, bigint, bigint]>(GORDION, gordionAbi, "loans", [clusterId, firm.teyel.admin.address]);
check("Teyel owes the vault after round 3", p2 + f2, 0n);
const priceAfter = await read<bigint>(PIM, pimVaultAbi, "convertToAssets", [10n ** 18n]);
if (priceAfter <= priceBefore) throw new Error("share price did not rise");
console.log(`  ✓ pimEUR share price ${priceBefore} → ${priceAfter} (assets per 1e18 shares)`);
check("left on Gordion", await read<bigint>(TOKEN, testTokenAbi, "balanceOf", [GORDION]), 0n);

// A new invoice and an open round, so the sandbox can simulate settles (and attacks) against live state.
phase = "open-round";
const extra = { number: "BHC-2026-0417", seller: "bohca" as FirmKey, debtor: "arasta" as FirmKey, eur: 5_000, daysOverdue: 5 };
const extraId = await read<Hex>(GORDION, gordionAbi, "invoiceId", [clusterId, firm.bohca.admin.address, numberHash(extra.number)]);
await send(
  `createInvoice ${extra.number}`,
  firm.bohca.ops,
  GORDION,
  call(gordionAbi, "createInvoice", [
    clusterId,
    firm.bohca.admin.address,
    firm.arasta.admin.address,
    numberHash(extra.number),
    BigInt(extra.eur) * EUR,
    nowSec - BigInt(extra.daysOverdue) * 86_400n,
  ]),
);
await send(`acceptInvoice ${extra.number}`, firm.arasta.ops, GORDION, call(gordionAbi, "acceptInvoice", [extraId]));
await send("openRound 4", operator, GORDION, call(gordionAbi, "openRound", [clusterId, 10n, LONG_SETTLE_WINDOW]), {
  wait: { after: `acceptInvoice ${extra.number}`, seconds: CLUSTER.eligibilityDelay + 3 },
});

const bundle = {
  note:
    "Gordion demo run on Avalanche Fuji. Generated by app/scripts/demo-run.mts and proven on a local replica first. " +
    "Every company, amount and date is a simulation on the tEUR test token; the transactions are real.",
  chainId: CHAIN_ID,
  contracts: { Gordion: GORDION, PimVault: PIM, GordionTestToken: TOKEN },
  clusterId: clusterId.toString(),
  operator: operator.address,
  solver: solver.address,
  firms: Object.fromEntries(FIRMS.map((f) => [f.key, { admin: firm[f.key].admin.address, ops: firm[f.key].ops.address, payout: firm[f.key].payout }])),
  invoices: [...INVOICES.map((inv, i) => ({ number: inv.number, id: ids[i] })), { number: extra.number, id: extraId }],
  rounds: {
    "1": { closed: STORY.round1.closed.toString() },
    "2": { closed: STORY.round2.closed.toString(), pim: STORY.round2.pim.toString() },
    "3": { closed: STORY.round3.closed.toString(), loanRepaid: (STORY.owedAfterR2.teyel ?? 0n).toString() },
    "4": { open: true },
  },
  steps,
};
writeFileSync(outFile, JSON.stringify(bundle, null, 2) + "\n");
console.log(`\n${steps.length} transactions proven on the replica → ${outFile}`);
