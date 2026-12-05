// The live page's engine: a visitor runs a Gordion cluster of their own on Fuji, from the browser, with no wallet.
// The browser makes one key for the operator (who is also the cluster's solver) and one per firm, keeps them in
// localStorage, and signs real Fuji transactions with them. Gas comes from /api/drip (or the public faucet). Each
// cluster gets its own Pim vault, deployed from the same build as the verified one, so nothing here touches the demo
// cluster. Same firms and invoices as the landing page; every amount is a simulation on the tEUR test token.
import {
  BaseError,
  ContractFunctionRevertedError,
  decodeErrorResult,
  encodeDeployData,
  encodeFunctionData,
  keccak256,
  parseEventLogs,
  toBytes,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { gordionAbi, pimVaultAbi, testTokenAbi } from "./abi";
import { pimVaultBytecode } from "./bytecode";
import { CLUSTER, FIRMS, INVOICES, RATED, ROUND2_BUDGETS, ROUND3_BUDGETS, type FirmKey } from "./demo";
import { ADDRESSES, EUR } from "./format";
import { planRound } from "./plan";
import { walletSend, walletSignRaw } from "./wallet";
import type { RunRecord } from "./audit";

export type Addr = `0x${string}`;

const CHAIN_ID = 43113;
const DAY = 86_400n;
/** The e-invoice the visitor uploads; the other ten are written for them. */
export const UPLOADED = "TYL-2026-4410";
/** The Pim vault's own liquidity, from the tEUR faucet. */
const VAULT_SEED = 150_000n * EUR;
// Gas is cheap on Fuji (base fee in wei today); these amounts cover what a transaction must hold upfront at the
// 0.2 gwei fee cap many times over, so a visitor's keys can run several clusters before asking for more.
const FIRM_GAS = 500_000_000_000_000n; // 0.0005 AVAX each
// The contract's minimum. Arasta's deposit goes out as soon as openRound is mined and lands in 2-4 s.
const FUNDING_WINDOW = 10n;
/** With the visitor's wallet in the loop, Arasta's deposit waits for a person to approve it. */
const WALLET_FUNDING_WINDOW = 60n;
/** Whether the wallet's firm deposits cash in the cash rounds (Arasta, the only firm with a budget). */
export const walletDeposits = (s: LiveSave) => Boolean(s.wallet) && (s.walletFirm ?? "arasta") === "arasta";
const fundingWindow = (s: LiveSave) => (walletDeposits(s) ? WALLET_FUNDING_WINDOW : FUNDING_WINDOW);
const SETTLE_WINDOW = 7n * DAY;
// Settle waits this long past the funding deadline: the public RPC is load-balanced, and a node a block behind the
// chain clock would otherwise estimate the settle before the deadline and refuse it (FundingOpen).
const DEADLINE_MARGIN = 2n;
const STORAGE = "gordion.live.v1";

export const STAGES = [
  "new",
  "funded",
  "cluster",
  "invoiced",
  "uploaded",
  "accepted",
  "r1-open",
  "r1-done",
  "r2-open",
  "r2-settled",
  "r2-done",
  "r3-open",
  "r3-settled",
  "done",
] as const;
export type Stage = (typeof STAGES)[number];
export const atLeast = (s: Stage, t: Stage) => STAGES.indexOf(s) >= STAGES.indexOf(t);

export interface LiveStep {
  label: string;
  hash: Hex;
  block: string;
  ts: string;
  ok: boolean;
}

export interface LiveSave {
  v: 1;
  operator: Hex;
  firms: Record<FirmKey, Hex>;
  stage: Stage;
  vault?: Addr;
  clusterId?: string;
  invoices: { number: string; id: Hex }[];
  steps: LiveStep[];
  /** Chain time from which the accepted invoices count (acceptance + veto window). */
  eligibleAt?: string;
  /** Funding deadline of the open round. */
  fundingDeadline?: string;
  /** Fraud attempts written to the chain on purpose, each a reverted transaction. */
  attempts: { key: string; hash: Hex; error?: string }[];
  /** The visitor's own wallet, when it plays one of the firms. */
  wallet?: Addr;
  /**
   * The firm the wallet plays. Set: the wallet is that firm's admin, ops key and payout account (it signs the join
   * message and sends every one of the firm's transactions). Unset with a wallet (saves from before this option): the
   * wallet is Arasta's ops key and payout account and Arasta's admin key stays in the browser.
   */
  walletFirm?: FirmKey;
}

// ------------------------------------------------------------------------------------------------- keys and storage

export function freshSave(operator?: Hex): LiveSave {
  return {
    v: 1,
    operator: operator ?? generatePrivateKey(),
    firms: Object.fromEntries(FIRMS.map((f) => [f.key, generatePrivateKey()])) as Record<FirmKey, Hex>,
    stage: "new",
    invoices: [],
    steps: [],
    attempts: [],
  };
}

export function loadSave(): LiveSave | undefined {
  try {
    const raw = localStorage.getItem(STORAGE);
    if (!raw) return undefined;
    const s = JSON.parse(raw) as LiveSave;
    return s.v === 1 ? s : undefined;
  } catch {
    return undefined;
  }
}

export function storeSave(s: LiveSave) {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(s));
  } catch {
    // private mode: the run still works, it just does not survive a reload
  }
}

/** A key the visitor's wallet holds: the page asks the wallet to send, it never sees the key. */
export interface WalletSigner {
  address: Addr;
  wallet: true;
}
export type Signer = PrivateKeyAccount | WalletSigner;
const isWallet = (s: Signer): s is WalletSigner => (s as WalletSigner).wallet === true;

export interface Who {
  operator: PrivateKeyAccount;
  /** Each firm's admin key: it joins, owns the firm's place, and is the firm's address in the contract. */
  firm: Record<FirmKey, Signer>;
  /** The key that acts for the firm (accepts, deposits): the admin key, or the visitor's wallet for Arasta. */
  ops: Record<FirmKey, Signer>;
  /** Where the firm's payouts go. */
  payout: Record<FirmKey, Addr>;
}
export const who = (s: LiveSave): Who => {
  const firm = Object.fromEntries(FIRMS.map((f) => [f.key, privateKeyToAccount(s.firms[f.key])])) as Record<FirmKey, Signer>;
  if (s.wallet && s.walletFirm) firm[s.walletFirm] = { address: s.wallet, wallet: true };
  const ops = { ...firm } as Record<FirmKey, Signer>;
  if (s.wallet && !s.walletFirm) ops.arasta = { address: s.wallet, wallet: true };
  const payout = Object.fromEntries(FIRMS.map((f) => [f.key, ops[f.key].address])) as Record<FirmKey, Addr>;
  return { operator: privateKeyToAccount(s.operator), firm, ops, payout };
};

/** The run as the audit page reads it (same labels as the scripted demo run). */
export function asRun(s: LiveSave): RunRecord {
  const w = who(s);
  return {
    clusterId: s.clusterId ?? "0",
    firms: Object.fromEntries(FIRMS.map((f) => [f.key, { admin: w.firm[f.key].address }])),
    invoices: s.invoices,
    roundPolicy: { "1": { credit: false }, "2": { credit: true }, "3": { credit: true } },
    steps: s.steps.filter((x) => x.ok).map((x) => ({ label: x.label, hash: x.hash })),
  };
}

// ------------------------------------------------------------------------------------------------- sending

export type Report = (e: { label: string; state: "sent" | "done" | "failed"; hash?: Hex; message?: string }) => void;

interface Tx {
  label: string;
  from: Signer;
  to?: Addr;
  data: Hex;
  value?: bigint;
  /** Fixed gas: skip the estimate (used for attempts that must revert on chain). */
  gas?: bigint;
}

async function fees(client: PublicClient) {
  const block = await client.getBlock();
  const base = block.baseFeePerGas ?? 25_000_000_000n;
  const tip = 1_000n;
  const floor = 200_000_000n; // 0.2 gwei: far above Fuji's base fee today, and little to hold upfront
  const max = base * 4n + tip;
  return { maxFeePerGas: max > floor ? max : floor, maxPriorityFeePerGas: tip };
}

export class TxError extends Error {
  label: string;
  hash?: Hex;
  constructor(label: string, message: string, hash?: Hex) {
    super(message);
    this.label = label;
    this.hash = hash;
  }
}

/** Reverts as an error name, e.g. "BudgetDeficit", or the first line of anything else. */
export function reason(e: unknown): string {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError) return r.data?.errorName ?? r.signature ?? "revert";
    const data = (e.walk((x) => typeof (x as { data?: unknown }).data === "string") as { data?: Hex } | null)?.data;
    if (data && data.length >= 10) {
      for (const abi of [gordionAbi, pimVaultAbi, testTokenAbi]) {
        try {
          return decodeErrorResult({ abi: abi as never, data }).errorName;
        } catch {
          // next
        }
      }
    }
    return e.shortMessage;
  }
  return e instanceof Error ? e.message.split("\n")[0]! : String(e);
}

/**
 * Sends a batch: transactions from one key go in order with consecutive nonces, keys run side by side, and the call
 * returns once every receipt is in. A batch only holds transactions that do not depend on each other's effects.
 */
async function sendAll(client: PublicClient, save: LiveSave, txs: Tx[], report: Report): Promise<TransactionReceipt[]> {
  const fee = await fees(client);
  const gas = await Promise.all(
    txs.map(async (t) => {
      if (t.gas) return t.gas;
      try {
        const est = await client.estimateGas({ account: t.from.address, to: t.to, data: t.data, value: t.value ?? 0n });
        // Fuji pays no gas refunds, so a call can use more than the estimate.
        return (est * 135n) / 100n + 25_000n;
      } catch (e) {
        throw new TxError(t.label, reason(e));
      }
    }),
  );
  const byKey = new Map<string, number[]>();
  txs.forEach((t, i) => byKey.set(t.from.address, [...(byKey.get(t.from.address) ?? []), i]));
  const hashes: Hex[] = new Array(txs.length);
  await Promise.all(
    [...byKey.values()].map(async (idx) => {
      if (isWallet(txs[idx[0]!]!.from)) {
        // The wallet keeps its own nonce; its transactions go one at a time, each approved by the visitor.
        for (const i of idx) {
          const t = txs[i]!;
          report({ label: t.label, state: "sent" });
          try {
            hashes[i] = await walletSend(t.label, t.from.address, { to: t.to, data: t.data, value: t.value, gas: gas[i]!, ...fee });
          } catch (e) {
            report({ label: t.label, state: "failed", message: reason(e) });
            throw new TxError(t.label, reason(e));
          }
          report({ label: t.label, state: "sent", hash: hashes[i] });
          // The next one may depend on this one (approve after mint), so wait for it before asking again.
          if (idx.length > 1) await client.waitForTransactionReceipt({ hash: hashes[i]!, pollingInterval: 350, timeout: 120_000 });
        }
        return;
      }
      const from = txs[idx[0]!]!.from as PrivateKeyAccount;
      let nonce = await client.getTransactionCount({ address: from.address, blockTag: "pending" });
      for (const i of idx) {
        const t = txs[i]!;
        const raw = await from.signTransaction({
          chainId: CHAIN_ID,
          type: "eip1559",
          nonce: nonce++,
          to: t.to ?? null,
          data: t.data,
          value: t.value ?? 0n,
          gas: gas[i]!,
          ...fee,
        });
        try {
          hashes[i] = await client.sendRawTransaction({ serializedTransaction: raw });
        } catch (e) {
          report({ label: t.label, state: "failed", message: reason(e) });
          throw new TxError(t.label, reason(e));
        }
        report({ label: t.label, state: "sent", hash: hashes[i] });
      }
    }),
  );
  const receipts = await Promise.all(hashes.map((hash) => client.waitForTransactionReceipt({ hash, pollingInterval: 350, timeout: 120_000 })));
  const blockNumbers = [...new Set(receipts.map((r) => r.blockNumber))];
  const stamps = await Promise.all(blockNumbers.map((b) => client.getBlock({ blockNumber: b }).then((x) => x.timestamp)));
  const blocks = new Map(blockNumbers.map((b, i) => [b, stamps[i]!]));
  receipts.forEach((r, i) => {
    const t = txs[i]!;
    const ok = r.status === "success";
    save.steps.push({ label: t.label, hash: r.transactionHash, block: r.blockNumber.toString(), ts: blocks.get(r.blockNumber)!.toString(), ok });
    report({ label: t.label, state: ok ? "done" : "failed", hash: r.transactionHash });
  });
  storeSave(save);
  const bad = receipts.findIndex((r) => r.status !== "success");
  if (bad >= 0) throw new TxError(txs[bad]!.label, "reverted", receipts[bad]!.transactionHash);
  return receipts;
}

const call = (abi: readonly unknown[], functionName: string, args: unknown[]) =>
  (encodeFunctionData as (p: { abi: unknown; functionName: string; args: unknown[] }) => Hex)({ abi, functionName, args });
const read = <T>(client: PublicClient, address: Addr, abi: readonly unknown[], functionName: string, args: unknown[] = []) =>
  client.readContract({ address, abi: abi as never, functionName: functionName as never, args: args as never }) as Promise<T>;

export async function chainNow(client: PublicClient) {
  return (await client.getBlock()).timestamp;
}

/** Waits until the chain's clock reaches `ts`. */
export async function waitForChain(client: PublicClient, ts: bigint, signal?: { cancelled: boolean }) {
  for (;;) {
    if (signal?.cancelled) throw new Error("cancelled");
    if ((await chainNow(client)) >= ts) return;
    await new Promise((r) => setTimeout(r, 500));
  }
}

// ------------------------------------------------------------------------------------------------- gas

export async function balanceOf(client: PublicClient, address: Addr) {
  return client.getBalance({ address });
}

/** What the operator key needs before step 1: gas for six firms plus its own deploy. */
export const NEEDED = FIRM_GAS * 6n + 2_000_000_000_000_000n;
/** Gas the operator hands the visitor's wallet when it plays Arasta and holds less than half of this. */
const WALLET_GAS = 1_500_000_000_000_000n; // 0.0015 AVAX
/** NEEDED, for this run: with a wallet, Arasta's admin key sends nothing and the wallet gets its own share. */
export const neededFor = (s: LiveSave) => (s.wallet ? FIRM_GAS * 5n + WALLET_GAS + 2_000_000_000_000_000n : NEEDED);

/** What the visitor approves in the wallet when it plays this firm: the join signature, then the firm's own steps. */
export function walletApprovals(k: FirmKey): { total: number; sells: number; accepts: number; cash: number } {
  const sells = INVOICES.filter((i) => i.seller === k).length;
  const accepts = INVOICES.filter((i) => i.debtor === k).length;
  // Arasta also mints its test cash and approves Gordion, then deposits in rounds 2 and 3.
  const cash = k === "arasta" ? 4 : 0;
  return { total: 1 + sells + accepts + cash, sells, accepts, cash };
}

export async function askDrip(address: Addr): Promise<{ ok: boolean; error?: string; hash?: Hex }> {
  try {
    const r = await fetch("/api/drip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) });
    const j = (await r.json()) as { ok?: boolean; error?: string; hash?: Hex };
    return { ok: Boolean(j.ok), error: j.error, hash: j.hash };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function dripEnabled(): Promise<boolean> {
  try {
    const r = await fetch("/api/drip");
    return Boolean(((await r.json()) as { enabled?: boolean }).enabled);
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------------------------------------- the steps

const numberHash = (n: string) => keccak256(toBytes(n.trim().toUpperCase()));
const vatHash = (k: FirmKey, op: string) => keccak256(toBytes(`GORDION-LIVE-VKN-${op.toLowerCase()}-${k}`)); // fictional

/** Step 0: the operator hands each firm a little gas. */
export async function fundFirms(client: PublicClient, save: LiveSave, report: Report) {
  const w = who(save);
  const txs: Tx[] = [];
  const bals = await Promise.all(FIRMS.map((f) => client.getBalance({ address: w.ops[f.key].address })));
  for (const [i, f] of FIRMS.entries()) {
    const bal = bals[i]!;
    const share = save.wallet && f.key === (save.walletFirm ?? "arasta") ? WALLET_GAS : FIRM_GAS;
    if (bal < share / 2n) txs.push({ label: `AVAX for gas → ${f.key}`, from: w.operator, to: w.ops[f.key].address, data: "0x", value: share });
  }
  if (txs.length) await sendAll(client, save, txs, report);
  save.stage = "funded";
}

/** Step 1: a Pim vault of the visitor's own, the cluster that borrows from it, six members, Arasta's cash. */
export async function setUpCluster(client: PublicClient, save: LiveSave, report: Report) {
  const w = who(save);
  const op = w.operator;
  if (!save.vault) {
    const [r] = await sendAll(
      client,
      save,
      [
        {
          label: "deploy PimVault",
          from: op,
          data: encodeDeployData({ abi: pimVaultAbi, bytecode: pimVaultBytecode, args: [ADDRESSES.token, "Gordion Pim tEUR (live)", "pimEUR"] }),
        },
      ],
      report,
    );
    save.vault = r!.contractAddress as Addr;
    storeSave(save);
  }
  const vault = save.vault!;
  // Arasta's cash sits with its ops key, which deposits it: a browser key, or the visitor's wallet.
  const arasta = w.ops.arasta;
  const arastaCash = BigInt((ROUND2_BUDGETS.arasta ?? 0) + (ROUND3_BUDGETS.arasta ?? 0)) * EUR;
  const borrower = await read<Addr>(client, vault, pimVaultAbi, "borrower");
  if (borrower.toLowerCase() !== ADDRESSES.gordion.toLowerCase()) {
    await sendAll(
      client,
      save,
      [
        { label: "setBorrower", from: op, to: vault, data: call(pimVaultAbi, "setBorrower", [ADDRESSES.gordion]) },
        { label: "tEUR faucet → vault seed", from: op, to: ADDRESSES.token, data: call(testTokenAbi, "mint", [op.address, VAULT_SEED]) },
        { label: "approve vault", from: op, to: ADDRESSES.token, data: call(testTokenAbi, "approve", [vault, VAULT_SEED]) },
        { label: "tEUR faucet → Arasta", from: arasta, to: ADDRESSES.token, data: call(testTokenAbi, "mint", [arasta.address, arastaCash]) },
        { label: "Arasta approves Gordion", from: arasta, to: ADDRESSES.token, data: call(testTokenAbi, "approve", [ADDRESSES.gordion, arastaCash]) },
      ],
      report,
    );
    storeSave(save);
  }
  if (!save.clusterId) {
    const [, created] = await sendAll(
      client,
      save,
      [
        { label: "seed the Pim vault", from: op, to: vault, data: call(pimVaultAbi, "deposit", [VAULT_SEED, op.address]) },
        {
          label: "createCluster",
          from: op,
          to: ADDRESSES.gordion,
          data: call(gordionAbi, "createCluster", [
            ADDRESSES.token,
            vault,
            op.address,
            BigInt(CLUSTER.eligibilityDelay),
            CLUSTER.ltvBps,
            CLUSTER.feeBps,
            BigInt(CLUSTER.creditCapEur) * EUR,
            keccak256(toBytes(CLUSTER.agreement)),
          ]),
        },
      ],
      report,
    );
    const ev = parseEventLogs({ abi: gordionAbi, logs: created!.logs, eventName: "ClusterCreated" })[0];
    if (!ev) throw new TxError("createCluster", "no ClusterCreated event");
    save.clusterId = ev.args.clusterId.toString();
    storeSave(save);
  }
  const clusterId = BigInt(save.clusterId);
  const members: Tx[] = [];
  // Reads for all six firms go out together (the transport batches them) instead of one after another.
  const joins = await Promise.all(
    FIRMS.map(async (f) => {
      const m = w.firm[f.key];
      const exists = (await read<readonly [Addr, Addr, Hex, boolean]>(client, ADDRESSES.gordion, gordionAbi, "members", [clusterId, m.address]))[3];
      if (exists) return null;
      // One key per firm is its admin, ops key and payout account; when the visitor's wallet plays Arasta, the wallet
      // is Arasta's ops key and payout account, and the browser key stays its admin.
      const ops = w.ops[f.key].address;
      const message = await read<Hex>(client, ADDRESSES.gordion, gordionAbi, "joinMessage", [clusterId, m.address, ops, w.payout[f.key], vatHash(f.key, op.address)]);
      const sig = isWallet(m) ? await walletSignRaw(`join ${f.key}`, m.address, message) : await m.signMessage({ message: { raw: message } });
      return { f, m, sig };
    }),
  );
  for (const j of joins) {
    if (!j) continue;
    const { f, m, sig } = j;
    members.push({
      label: `addMember ${f.key}`,
      from: op,
      to: ADDRESSES.gordion,
      data: call(gordionAbi, "addMember", [clusterId, m.address, w.ops[f.key].address, w.payout[f.key], vatHash(f.key, op.address), RATED.includes(f.key), sig]),
    });
  }
  if (members.length) await sendAll(client, save, members, report);
  save.stage = "cluster";
}

/** Step 2: the ten invoices written for the visitor (the eleventh comes from the e-invoice). */
export async function writeInvoices(client: PublicClient, save: LiveSave, report: Report) {
  const w = who(save);
  const clusterId = BigInt(save.clusterId!);
  const now = await chainNow(client);
  const txs: Tx[] = [];
  const pending: { number: string; id: Hex }[] = [];
  const looked = await Promise.all(
    INVOICES.filter((inv) => inv.number !== UPLOADED).map(async (inv) => {
      const id = await read<Hex>(client, ADDRESSES.gordion, gordionAbi, "invoiceId", [clusterId, w.firm[inv.seller].address, numberHash(inv.number)]);
      const status = (await read<readonly unknown[]>(client, ADDRESSES.gordion, gordionAbi, "invoices", [id]))[7] as number;
      return { inv, id, status };
    }),
  );
  for (const { inv, id, status } of looked) {
    const seller = w.firm[inv.seller];
    if (Number(status) !== 0) {
      if (!save.invoices.some((i) => i.id === id)) save.invoices.push({ number: inv.number, id });
      continue;
    }
    pending.push({ number: inv.number, id });
    txs.push({
      label: `createInvoice ${inv.number}`,
      from: seller,
      to: ADDRESSES.gordion,
      data: call(gordionAbi, "createInvoice", [
        clusterId,
        seller.address,
        w.firm[inv.debtor].address,
        numberHash(inv.number),
        BigInt(inv.eur) * EUR,
        now - BigInt(inv.daysOverdue) * DAY,
      ]),
    });
  }
  try {
    if (txs.length) await sendAll(client, save, txs, report);
  } finally {
    // Keep whatever landed, so a retry picks up from the chain.
    const after = await Promise.all(pending.map((p) => read<readonly unknown[]>(client, ADDRESSES.gordion, gordionAbi, "invoices", [p.id])));
    pending.forEach((p, i) => {
      if (Number(after[i]![7]) !== 0 && !save.invoices.some((x) => x.id === p.id)) save.invoices.push(p);
    });
    storeSave(save);
  }
  save.stage = "invoiced";
}

/** The e-invoice, as the page read it from the file. */
export interface Upload {
  number: string;
  seller: FirmKey;
  debtor: FirmKey;
  units: bigint;
  dueTs: bigint;
}

/** Simulates the uploaded invoice first, so a file the contract would refuse is shown, not sent. */
export async function checkUpload(client: PublicClient, save: LiveSave, u: Upload): Promise<{ ok: boolean; error?: string; id?: Hex }> {
  const w = who(save);
  const clusterId = BigInt(save.clusterId!);
  const seller = w.firm[u.seller];
  const id = await read<Hex>(client, ADDRESSES.gordion, gordionAbi, "invoiceId", [clusterId, seller.address, numberHash(u.number)]);
  try {
    await client.simulateContract({
      account: seller.address,
      address: ADDRESSES.gordion,
      abi: gordionAbi,
      functionName: "createInvoice",
      args: [clusterId, seller.address, w.firm[u.debtor].address, numberHash(u.number), u.units, u.dueTs],
    });
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: reason(e), id };
  }
}

export async function writeUpload(client: PublicClient, save: LiveSave, u: Upload, report: Report) {
  const w = who(save);
  const clusterId = BigInt(save.clusterId!);
  const seller = w.firm[u.seller];
  const id = await read<Hex>(client, ADDRESSES.gordion, gordionAbi, "invoiceId", [clusterId, seller.address, numberHash(u.number)]);
  const status = (await read<readonly unknown[]>(client, ADDRESSES.gordion, gordionAbi, "invoices", [id]))[7] as number;
  if (Number(status) === 0)
  await sendAll(
    client,
    save,
    [
      {
        label: `createInvoice ${u.number}`,
        from: seller,
        to: ADDRESSES.gordion,
        data: call(gordionAbi, "createInvoice", [clusterId, seller.address, w.firm[u.debtor].address, numberHash(u.number), u.units, u.dueTs]),
      },
    ],
    report,
  );
  if (!save.invoices.some((i) => i.id === id)) save.invoices.push({ number: u.number, id });
  save.stage = "uploaded";
}

/** Step 3: each debtor accepts what it owes; the veto window starts. */
export async function acceptAll(client: PublicClient, save: LiveSave, report: Report) {
  const all = await readInvoices(client, save);
  const w = who(save);
  const txs: Tx[] = all
    .filter((i) => i.status === 1)
    .map((i) => ({ label: `acceptInvoice ${i.number}`, from: w.ops[i.debtor], to: ADDRESSES.gordion, data: call(gordionAbi, "acceptInvoice", [i.id]) }));
  if (txs.length) await sendAll(client, save, txs, report);
  const after = await readInvoices(client, save);
  const last = after.reduce((a, i) => (i.acceptedAt > a ? i.acceptedAt : a), 0n);
  save.eligibleAt = (last + BigInt(CLUSTER.eligibilityDelay) + 1n).toString();
  save.stage = "accepted";
}

/** Opens round n (after the veto window, for round 1) and has Arasta deposit its cash for it. */
export async function openRound(client: PublicClient, save: LiveSave, n: 1 | 2 | 3, report: Report, signal?: { cancelled: boolean }) {
  const w = who(save);
  const clusterId = BigInt(save.clusterId!);
  if (n === 1 && save.eligibleAt) await waitForChain(client, BigInt(save.eligibleAt), signal);
  const window = n === 1 ? 10n : fundingWindow(save);
  const counter = (await read<readonly unknown[]>(client, ADDRESSES.gordion, gordionAbi, "clusters", [clusterId]))[9] as bigint;
  if (counter < BigInt(n))
    await sendAll(
      client,
      save,
      [{ label: `openRound ${n}`, from: w.operator, to: ADDRESSES.gordion, data: call(gordionAbi, "openRound", [clusterId, window, SETTLE_WINDOW]) }],
      report,
    );
  const budgets = n === 2 ? ROUND2_BUDGETS : n === 3 ? ROUND3_BUDGETS : {};
  const deposits: Tx[] = [];
  for (const [k, eur] of Object.entries(budgets) as [FirmKey, number][]) {
    const m = await read<readonly [bigint]>(client, ADDRESSES.gordion, gordionAbi, "memberRounds", [clusterId, BigInt(n), w.firm[k].address]);
    if (m[0] > 0n) continue;
    deposits.push({
    label: `deposit ${k} €${eur}`,
    from: w.ops[k],
    to: ADDRESSES.gordion,
    data: call(gordionAbi, "deposit", [clusterId, w.firm[k].address, BigInt(eur) * EUR]),
    });
  }
  if (deposits.length) await sendAll(client, save, deposits, report);
  const round = await read<readonly [bigint, bigint]>(client, ADDRESSES.gordion, gordionAbi, "rounds", [clusterId, BigInt(n)]);
  save.fundingDeadline = round[1].toString();
  save.stage = n === 1 ? "r1-open" : n === 2 ? "r2-open" : "r3-open";
}

// ------------------------------------------------------------------------------------------------- reading

export interface LiveInvoice {
  number: string;
  id: Hex;
  seller: FirmKey;
  debtor: FirmKey;
  amount: bigint;
  outstanding: bigint;
  dueTs: bigint;
  acceptedAt: bigint;
  /** Contract enum order: 0 None, 1 Created, 2 Accepted, 3 Vetoed. */
  status: number;
}

export async function readInvoices(client: PublicClient, save: LiveSave): Promise<LiveInvoice[]> {
  const w = who(save);
  const firmOf = new Map(FIRMS.map((f) => [w.firm[f.key].address.toLowerCase(), f.key]));
  const rows = await Promise.all(
    save.invoices.map((i) =>
      read<readonly [bigint, Addr, Addr, bigint, bigint, bigint, bigint, number]>(client, ADDRESSES.gordion, gordionAbi, "invoices", [i.id]),
    ),
  );
  return save.invoices.map((i, k) => {
    const r = rows[k]!;
    return {
      number: i.number,
      id: i.id,
      seller: firmOf.get(r[1].toLowerCase())!,
      debtor: firmOf.get(r[2].toLowerCase())!,
      amount: r[3],
      outstanding: r[4],
      dueTs: r[5],
      acceptedAt: r[6],
      status: Number(r[7]),
    };
  });
}

export interface LiveRound {
  cutoff: bigint;
  fundingDeadline: bigint;
  settleDeadline: bigint;
  phase: number;
  closed: bigint;
  cashUsed: bigint;
  pimUsed: bigint;
}

export async function readRound(client: PublicClient, save: LiveSave, n: number): Promise<LiveRound> {
  const r = await read<readonly [bigint, bigint, bigint, number, bigint, bigint, bigint]>(client, ADDRESSES.gordion, gordionAbi, "rounds", [
    BigInt(save.clusterId!),
    BigInt(n),
  ]);
  return { cutoff: r[0], fundingDeadline: r[1], settleDeadline: r[2], phase: Number(r[3]), closed: r[4], cashUsed: r[5], pimUsed: r[6] };
}

export interface Loan {
  firm: FirmKey;
  principal: bigint;
  fee: bigint;
}

export async function readLoans(client: PublicClient, save: LiveSave): Promise<Loan[]> {
  const w = who(save);
  const rows = await Promise.all(
    FIRMS.map((f) => read<readonly [bigint, bigint, bigint]>(client, ADDRESSES.gordion, gordionAbi, "loans", [BigInt(save.clusterId!), w.firm[f.key].address])),
  );
  return FIRMS.map((f, i) => ({ firm: f.key, principal: rows[i]![0], fee: rows[i]![1] })).filter((l) => l.principal + l.fee > 0n);
}

export async function readVault(client: PublicClient, save: LiveSave) {
  const v = save.vault!;
  const [assets, lent, idle] = await Promise.all([
    read<bigint>(client, v, pimVaultAbi, "totalAssets"),
    read<bigint>(client, v, pimVaultAbi, "totalLent"),
    read<bigint>(client, v, pimVaultAbi, "idle"),
  ]);
  return { assets, lent, idle };
}

// ------------------------------------------------------------------------------------------------- the solver

export interface LivePlan {
  legs: { invoiceId: Hex; x: bigint }[];
  closed: bigint;
  cashIn: bigint;
  pimUsed: bigint;
  draw: Partial<Record<FirmKey, bigint>>;
  /** How long the solver took in the browser, in ms. */
  ms: number;
}

/** Plans round n from what the chain says now: the same inputs the contract checks, nothing else. */
export async function planLive(client: PublicClient, save: LiveSave, n: number): Promise<LivePlan> {
  const w = who(save);
  const clusterId = BigInt(save.clusterId!);
  const [invoices, round, loans, budgets] = await Promise.all([
    readInvoices(client, save),
    readRound(client, save, n),
    readLoans(client, save),
    Promise.all(
      FIRMS.map((f) =>
        read<readonly [bigint, bigint, bigint, boolean]>(client, ADDRESSES.gordion, gordionAbi, "memberRounds", [clusterId, BigInt(n), w.firm[f.key].address]),
      ),
    ),
  ]);
  const addr = (k: FirmKey) => w.firm[k].address;
  const t0 = performance.now();
  const plan = planRound({
    members: FIRMS.map((f) => addr(f.key)),
    invoices: invoices
      .filter((i) => i.status === 2)
      .map((i) => ({
        id: i.id,
        seller: addr(i.seller),
        debtor: addr(i.debtor),
        outstanding: i.outstanding,
        dueTs: i.dueTs,
        acceptedAt: i.acceptedAt,
        collateral: RATED.includes(i.debtor),
      })),
    cutoff: round.cutoff,
    rules: { eligibilityDelay: BigInt(CLUSTER.eligibilityDelay), ltvBps: CLUSTER.ltvBps, creditCap: BigInt(CLUSTER.creditCapEur) * EUR },
    budgets: Object.fromEntries(FIRMS.map((f, i) => [addr(f.key), budgets[i]![0]])),
    owed: Object.fromEntries(loans.map((l) => [addr(l.firm), l.principal + l.fee])),
    principal: Object.fromEntries(loans.map((l) => [addr(l.firm), l.principal])),
    credit: n !== 1,
  });
  const ms = performance.now() - t0;
  const draw: Partial<Record<FirmKey, bigint>> = {};
  const drawBy = new Map(Object.entries(plan.draw).map(([k, v]) => [k.toLowerCase(), v as bigint]));
  for (const f of FIRMS) {
    const d = drawBy.get(addr(f.key).toLowerCase());
    if (d) draw[f.key] = d;
  }
  return { legs: plan.legs as { invoiceId: Hex; x: bigint }[], closed: plan.closed, cashIn: plan.cashIn, pimUsed: plan.pimUsed, draw, ms };
}

/** Settles round n with the plan, in one transaction from the cluster's solver key. */
export async function settle(client: PublicClient, save: LiveSave, n: 2 | 1 | 3, plan: LivePlan, report: Report, signal?: { cancelled: boolean }) {
  const w = who(save);
  const round = await readRound(client, save, n);
  if (round.phase !== 1) {
    save.stage = n === 1 ? "r1-done" : n === 2 ? "r2-settled" : "r3-settled";
    return;
  }
  await waitForChain(client, round.fundingDeadline + DEADLINE_MARGIN, signal);
  await sendAll(
    client,
    save,
    [{ label: `settle round ${n}`, from: w.operator, to: ADDRESSES.gordion, data: call(gordionAbi, "settle", [BigInt(save.clusterId!), BigInt(n), plan.legs]) }],
    report,
  );
  save.stage = n === 1 ? "r1-done" : n === 2 ? "r2-settled" : "r3-settled";
}

/**
 * Autoplay's round end: one batch from the operator key holds the settle, then (rounds 2 and 3) every member's claim,
 * then (rounds 1 and 2) the next round's openRound. One key, consecutive nonces, so they run in that order; a settle
 * that reverts takes the rest down with it. The later transactions cannot be gas-estimated before the settle is mined,
 * so they carry a fixed, generous limit. Same labels as the separate steps, so the ledger and the audit read it the same.
 */
export async function settleAndContinue(
  client: PublicClient,
  save: LiveSave,
  n: 1 | 2 | 3,
  plan: LivePlan,
  report: Report,
  signal?: { cancelled: boolean },
) {
  const w = who(save);
  const clusterId = BigInt(save.clusterId!);
  const round = await readRound(client, save, n);
  if (round.phase !== 1) {
    // Already settled (a retry): fall back to the separate steps.
    save.stage = n === 1 ? "r1-done" : n === 2 ? "r2-settled" : "r3-settled";
    return;
  }
  await waitForChain(client, round.fundingDeadline + DEADLINE_MARGIN, signal);
  const txs: Tx[] = [{ label: `settle round ${n}`, from: w.operator, to: ADDRESSES.gordion, data: call(gordionAbi, "settle", [clusterId, BigInt(n), plan.legs]) }];
  if (n !== 1)
    for (const f of FIRMS)
      txs.push({
        label: `claim round ${n} ${f.key}`,
        from: w.operator,
        to: ADDRESSES.gordion,
        data: call(gordionAbi, "claim", [clusterId, BigInt(n), w.firm[f.key].address, w.payout[f.key]]),
        gas: 300_000n,
      });
  if (n !== 3)
    txs.push({
      label: `openRound ${n + 1}`,
      from: w.operator,
      to: ADDRESSES.gordion,
      data: call(gordionAbi, "openRound", [clusterId, fundingWindow(save), SETTLE_WINDOW]),
      gas: 200_000n,
    });
  await sendAll(client, save, txs, report);
  save.stage = n === 1 ? "r1-done" : n === 2 ? "r2-done" : "done";
}

/** Pays every member its share of round n; a borrower's payout repays the vault first. */
export async function claimAll(client: PublicClient, save: LiveSave, n: 2 | 3, report: Report) {
  const w = who(save);
  const clusterId = BigInt(save.clusterId!);
  const txs: Tx[] = [];
  const rounds = await Promise.all(
    FIRMS.map((f) => read<readonly [bigint, bigint, bigint, boolean]>(client, ADDRESSES.gordion, gordionAbi, "memberRounds", [clusterId, BigInt(n), w.firm[f.key].address])),
  );
  for (const [i, f] of FIRMS.entries()) {
    if (rounds[i]![3]) continue;
    txs.push({ label: `claim round ${n} ${f.key}`, from: w.operator, to: ADDRESSES.gordion, data: call(gordionAbi, "claim", [clusterId, BigInt(n), w.firm[f.key].address, w.payout[f.key]]) });
  }
  if (txs.length) await sendAll(client, save, txs, report);
  save.stage = n === 2 ? "r2-done" : "done";
}

/** What each member received from round n, read from its Claimed and LoanRepaid events. */
export async function readPayouts(client: PublicClient, save: LiveSave, n: number) {
  const w = who(save);
  const firmOf = new Map(FIRMS.map((f) => [w.firm[f.key].address.toLowerCase(), f.key]));
  const out: { firm: FirmKey; paid: bigint; repaid: bigint; hash: Hex }[] = [];
  for (const s of save.steps.filter((x) => x.ok && x.label.startsWith(`claim round ${n} `))) {
    const r = await client.getTransactionReceipt({ hash: s.hash });
    const logs = parseEventLogs({ abi: gordionAbi, logs: r.logs });
    let paid = 0n;
    let repaid = 0n;
    let firm: FirmKey | undefined;
    for (const l of logs) {
      if (l.eventName === "Claimed") {
        firm = firmOf.get(l.args.member.toLowerCase());
        paid = l.args.amount;
      }
      if (l.eventName === "LoanRepaid") repaid = l.args.principal + l.args.fee;
    }
    if (firm) out.push({ firm, paid, repaid, hash: s.hash });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- fraud desk

export interface Attempt {
  key: string;
  title: { tr: string; en: string };
  what: { tr: string; en: string };
  expect: string;
  from: Addr;
  /** Which of the cluster's own keys signs it: every attempt comes from inside the cluster. */
  signer: "operator" | FirmKey;
  to: Addr;
  data: Hex;
}

/** Attempts against the visitor's own round 2, after its funding window closed and before it settles. */
export async function fraudAttempts(client: PublicClient, save: LiveSave, plan: LivePlan): Promise<Attempt[]> {
  const w = who(save);
  const clusterId = BigInt(save.clusterId!);
  const invoices = await readInvoices(client, save);
  const big = invoices.find((i) => i.number === UPLOADED)!;
  const open = invoices.filter((i) => i.outstanding > 0n && i.status === 2).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  const settleWith = (legs: { invoiceId: Hex; x: bigint }[]) => call(gordionAbi, "settle", [clusterId, 2n, legs]);
  const op = w.operator.address;
  const list: Attempt[] = [
    {
      key: "all-at-once",
      title: { tr: "Herkesin borcunu bir kerede kapatma", en: "Closing every debt at once" },
      what: {
        tr: "Solver, açık faturaların hepsini tamamen kapatan bir plan gönderir. Arasta’nın yatırdığı nakit ve kasanın kredisi buna yetmez.",
        en: "The solver sends a plan that closes every open invoice in full. Arasta’s cash and the vault’s credit cannot cover it.",
      },
      expect: "BudgetDeficit",
      from: op,
      signer: "operator",
      to: ADDRESSES.gordion,
      data: settleWith(open.map((i) => ({ invoiceId: i.id, x: i.outstanding }))),
    },
    {
      key: "too-much",
      title: { tr: "Faturadan fazlasını kapatma", en: "Closing more than the invoice" },
      what: {
        tr: `Solver, ${big.number} faturasından kalan tutarın €1.000 fazlasını kapatmaya çalışır.`,
        en: `The solver tries to close €1,000 more of ${big.number} than is still open.`,
      },
      expect: "ExceedsOutstanding",
      from: op,
      signer: "operator",
      to: ADDRESSES.gordion,
      data: settleWith([{ invoiceId: big.id, x: big.outstanding + 1_000n * EUR }]),
    },
    {
      key: "unsorted",
      title: { tr: "Aynı faturayı iki kez sayma", en: "Counting one invoice twice" },
      what: {
        tr: "Solver, dürüst planın bir bacağını listeye bir kez daha ekler; aynı fatura iki kez kapanmış gibi görünsün diye.",
        en: "The solver repeats one leg of the honest plan, so one invoice would count as closed twice.",
      },
      expect: "LegsNotSorted",
      from: op,
      signer: "operator",
      to: ADDRESSES.gordion,
      data: settleWith(plan.legs.length ? [plan.legs[0]!, ...plan.legs] : []),
    },
    {
      key: "fake-solver",
      title: { tr: "Solver’ın yerine geçme", en: "Acting as the solver" },
      what: {
        tr: "Arasta, solver’ı beklemeden kendi işine gelen planı kendisi takas etmeye çalışır: kendi borcunu kapatan tek bir bacak.",
        en: "Arasta does not wait for the solver and tries to settle a plan that suits it: one leg that closes its own debt.",
      },
      expect: "NotSolver",
      from: w.ops.arasta.address,
      signer: "arasta",
      to: ADDRESSES.gordion,
      data: settleWith([{ invoiceId: big.id, x: big.outstanding }]),
    },
    {
      key: "duplicate",
      title: { tr: "Aynı e-faturayı yeniden kaydetme", en: "Registering the e-invoice again" },
      what: { tr: `Teyel, ${UPLOADED} numaralı e-faturayı ikinci kez kaydetmeye çalışır.`, en: `Teyel tries to register e-invoice ${UPLOADED} a second time.` },
      expect: "DuplicateInvoice",
      from: w.firm.teyel.address,
      signer: "teyel",
      to: ADDRESSES.gordion,
      data: call(gordionAbi, "createInvoice", [clusterId, w.firm.teyel.address, w.firm.arasta.address, numberHash(UPLOADED), big.amount, big.dueTs]),
    },
    {
      key: "drain-vault",
      title: { tr: "Kasadan doğrudan borç", en: "Borrowing from the vault directly" },
      what: {
        tr: "Teyel, takası beklemeden Pim Kasası’ndan €10.000 çekmeye çalışır.",
        en: "Teyel does not wait for the settle and tries to take €10,000 from the Pim vault directly.",
      },
      expect: "NotBorrower",
      from: w.firm.teyel.address,
      signer: "teyel",
      to: save.vault!,
      data: call(pimVaultAbi, "lend", [10_000n * EUR]),
    },
  ];
  return list;
}

/** Attempts on the payouts of round 2, after its claims. */
export function payoutAttempts(save: LiveSave): Attempt[] {
  const w = who(save);
  const clusterId = BigInt(save.clusterId!);
  return [
    {
      key: "redirect",
      title: { tr: "Ödemeyi başka hesaba yönlendirme", en: "Redirecting a payout" },
      what: { tr: "Arasta, Bohça’nın 2. tur ödemesini kendi hesabına çekmeye çalışır.", en: "Arasta tries to have Bohça’s round 2 payout sent to its own account." },
      expect: "WrongPayoutAccount",
      from: w.ops.arasta.address,
      signer: "arasta",
      to: ADDRESSES.gordion,
      data: call(gordionAbi, "claim", [clusterId, 2n, w.firm.bohca.address, w.payout.arasta]),
    },
    {
      key: "twice",
      title: { tr: "Aynı ödemeyi iki kez alma", en: "Claiming twice" },
      what: { tr: "Teyel’in 2. tur ödemesi, doğru hesaba ama ikinci kez istenir.", en: "Teyel’s round 2 payout is claimed again, to the right account." },
      expect: "AlreadyClaimed",
      from: w.operator.address,
      signer: "operator",
      to: ADDRESSES.gordion,
      data: call(gordionAbi, "claim", [clusterId, 2n, w.firm.teyel.address, w.payout.teyel]),
    },
  ];
}

/** Asks the contract (eth_call) what it says to an attempt. */
export async function trySimulate(client: PublicClient, a: Attempt): Promise<{ ok: boolean; error?: string }> {
  try {
    await client.call({ account: a.from, to: a.to, data: a.data });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: reason(e) };
  }
}

/** Sends the attempt for real, with fixed gas, so the refusal is on record as a reverted Fuji transaction. */
export async function tryOnChain(client: PublicClient, save: LiveSave, a: Attempt, report: Report): Promise<Hex | undefined> {
  const w = who(save);
  const from = a.signer === "operator" ? w.operator : w.ops[a.signer];
  try {
    await sendAll(client, save, [{ label: `attempt ${a.key}`, from, to: a.to, data: a.data, gas: 400_000n }], report);
  } catch (e) {
    if (e instanceof TxError && e.hash) {
      save.attempts.push({ key: a.key, hash: e.hash, error: a.expect });
      return e.hash;
    }
    throw e;
  }
  return undefined;
}

export { STORAGE as LIVE_STORAGE };
