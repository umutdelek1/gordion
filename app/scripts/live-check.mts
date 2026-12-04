// Runs the live page's whole flow headless against a local replica of Fuji, with the same engine the page uses
// (src/lib/live.ts), then audits the visitor's cluster with the audit page's loader and checks the fraud desk.
//
//   anvil --chain-id 43113 --block-base-fee-per-gas 10   # with the Fuji deployment replayed on it
//   node --import ../scripts/ts-register.mjs scripts/live-check.mts http://127.0.0.1:8545
//
// The replica only mines when asked, so this script mines a block every second to let chain time pass.
import { createPublicClient, http, parseEther, type PublicClient } from "viem";
import { avalancheFuji } from "viem/chains";
import { loadAudit } from "../src/lib/audit.ts";
import {
  acceptAll,
  asRun,
  claimAll,
  fraudAttempts,
  freshSave,
  fundFirms,
  openRound,
  payoutAttempts,
  planLive,
  readInvoices,
  readLoans,
  readPayouts,
  readRound,
  readVault,
  setUpCluster,
  settle,
  tryOnChain,
  trySimulate,
  UPLOADED,
  who,
  writeInvoices,
  checkUpload,
  writeUpload,
  type Report,
} from "../src/lib/live.ts";
import { STORY } from "../src/lib/story.ts";

const rpc = process.argv[2] ?? "http://127.0.0.1:8545";
const client = createPublicClient({ chain: avalancheFuji, transport: http(rpc) }) as unknown as PublicClient;
const raw = (method: string, params: unknown[] = []) => client.request({ method: method as never, params: params as never });
const miner = setInterval(() => void raw("evm_mine").catch(() => {}), 1_000);

let sent = 0;
const report: Report = (e) => {
  if (e.state === "done") sent++;
  if (e.state === "failed" && !e.label.startsWith("attempt ")) console.log(`  ✗ ${e.label} ${e.message ?? ""}`);
};
const eur = (u: bigint) => `€${(Number(u) / 1e6).toLocaleString("en-GB")}`;
function check(what: string, ok: boolean, detail = "") {
  console.log(`  ${ok ? "✓" : "✗"} ${what}${detail ? `: ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

const t0 = Date.now();
const save = freshSave();
// --wallet: Arasta's ops key is an "injected wallet" (an EIP-1193 stand-in that forwards to the replica, which
// impersonates the address), so the page's wallet path runs end to end without a browser extension.
if (process.argv.includes("--wallet")) {
  const wallet = "0x00000000000000000000000000000000a5a57a00" as const;
  await raw("anvil_impersonateAccount", [wallet]);
  let prompts = 0;
  (globalThis as unknown as { window: unknown }).window = {
    ethereum: {
      request: async ({ method, params }: { method: string; params?: unknown[] }) => {
        if (method === "eth_chainId") return "0xa869";
        if (method === "eth_accounts" || method === "eth_requestAccounts") return [wallet];
        if (method === "eth_sendTransaction") {
          prompts++;
          return raw("eth_sendTransaction", params as unknown[]);
        }
        return raw(method, (params as unknown[]) ?? []);
      },
    },
  };
  save.wallet = wallet;
  process.on("exit", () => console.log(`wallet approvals: ${prompts}`));
}
const w = who(save);
await raw("anvil_setBalance", [w.operator.address, `0x${parseEther("0.006").toString(16)}`]);
if (save.wallet) check("the wallet plays Arasta's ops key", w.ops.arasta.address === save.wallet);

await fundFirms(client, save, report);
await setUpCluster(client, save, report);
console.log(`cluster ${save.clusterId}, vault ${save.vault}`);
await writeInvoices(client, save, report);

const now = (await client.getBlock()).timestamp;
const due = now - 10n * 86_400n;
const upload = { number: UPLOADED, seller: "teyel" as const, debtor: "arasta" as const, units: 74_000n * 1_000_000n, dueTs: due - (due % 86_400n) };
const pre = await checkUpload(client, save, upload);
check("e-invoice would be accepted", pre.ok, pre.error);
await writeUpload(client, save, upload, report);
const again = await checkUpload(client, save, upload);
check("same e-invoice again is refused", !again.ok && again.error === "DuplicateInvoice", again.error);
await acceptAll(client, save, report);

const expect = [STORY.round1, STORY.round2, STORY.round3];
for (const n of [1, 2, 3] as const) {
  await openRound(client, save, n, report);
  const plan = await planLive(client, save, n);
  console.log(`round ${n}: plan closes ${eur(plan.closed)}, cash ${eur(plan.cashIn - plan.pimUsed)}, Pim ${eur(plan.pimUsed)} (${plan.ms.toFixed(1)} ms)`);
  check(`round ${n} plan matches the landing page`, plan.closed === expect[n - 1]!.closed && plan.pimUsed === expect[n - 1]!.pim);
  if (n === 2) check("Pim lends to Teyel", plan.draw.teyel === STORY.round2.draws.teyel, String(plan.draw.teyel));
  if (n === 2) {
    const r = await readRound(client, save, 2);
    while ((await client.getBlock()).timestamp < r.fundingDeadline) await new Promise((x) => setTimeout(x, 500));
    for (const a of await fraudAttempts(client, save, plan)) {
      const sim = await trySimulate(client, a);
      check(`fraud ${a.key} refused with ${a.expect}`, !sim.ok && sim.error === a.expect, sim.error ?? "accepted!");
    }
    const first = (await fraudAttempts(client, save, plan))[0]!;
    const hash = await tryOnChain(client, save, first, report);
    const rc = hash ? await client.getTransactionReceipt({ hash }) : undefined;
    check("a fraud attempt written to the chain reverts there", rc?.status === "reverted", hash);
  }
  await settle(client, save, n, plan, report);
  const r = await readRound(client, save, n);
  check(`round ${n} settled as planned`, r.closed === plan.closed && r.pimUsed === plan.pimUsed, `${eur(r.closed)} closed`);
  if (n !== 1) {
    await claimAll(client, save, n, report);
    const paid = await readPayouts(client, save, n);
    console.log(`  payouts: ${paid.map((p) => `${p.firm} ${eur(p.paid)}${p.repaid ? ` (repaid ${eur(p.repaid)})` : ""}`).join(", ")}`);
  }
  if (n === 2) {
    for (const a of payoutAttempts(save)) {
      const sim = await trySimulate(client, a);
      check(`fraud ${a.key} refused with ${a.expect}`, !sim.ok && sim.error === a.expect, sim.error ?? "accepted!");
    }
  }
}

const inv = await readInvoices(client, save);
const open = inv.reduce((a, i) => a + i.outstanding, 0n);
const loans = await readLoans(client, save);
const vault = await readVault(client, save);
check("all €230,000 closed", open === 0n, `${eur(open)} open`);
check("no loan left", loans.length === 0);
check("vault earned the fee", vault.assets > 150_000n * 1_000_000n, eur(vault.assets));

const audit = await loadAudit(client, asRun(save));
check("audit re-plans every round to the same result", audit.rounds.every((r) => r.check?.match), audit.rounds.map((r) => r.check?.match).join(","));

const gasUsed = await Promise.all(save.steps.map((s) => client.getTransactionReceipt({ hash: s.hash })));
const total = gasUsed.reduce((a, r) => a + r.gasUsed, 0n);
console.log(`\n${save.steps.length} transactions (${sent} reported), ${total} gas, ${((Date.now() - t0) / 1000).toFixed(0)} s on the replica`);
clearInterval(miner);
