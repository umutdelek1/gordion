// Reads the Fuji demo run back from the chain and checks it: every round's plan is recomputed by the solver from
// on-chain data alone (invoices, budgets, cluster rules, loans) and compared leg by leg with what was settled.
// Receipts are read by transaction hash, because the public Fuji RPC limits log queries to 100 blocks.
import { parseEventLogs, type Hex, type PublicClient, type TransactionReceipt } from "viem";
import { gordionAbi } from "./abi";
import { FIRMS, type FirmKey } from "./demo";
import { ADDRESSES } from "./format";
import { planRound } from "./plan";
import RUN from "./run.json";

export { RUN };

export type Address = `0x${string}`;

const PHASES = ["None", "Funding", "Settled", "Aborted"] as const;
export type Phase = (typeof PHASES)[number];

export interface AuditInvoice {
  id: Hex;
  number: string;
  seller: FirmKey;
  debtor: FirmKey;
  amount: bigint;
  dueTs: bigint;
  createTx: Hex;
  acceptTx?: Hex;
  acceptedAt?: bigint;
}

export interface AuditLeg {
  invoiceId: Hex;
  number: string;
  debtor: FirmKey;
  seller: FirmKey;
  x: bigint;
}

export interface AuditRound {
  id: number;
  phase: Phase;
  cutoff: bigint;
  fundingDeadline: bigint;
  settleDeadline: bigint;
  closed: bigint;
  cashUsed: bigint;
  pimUsed: bigint;
  openTx?: Hex;
  settleTx?: Hex;
  settleBlock?: bigint;
  budgets: Partial<Record<FirmKey, bigint>>;
  legs: AuditLeg[];
  members: { firm: FirmKey; net: bigint; draw: bigint; fee: bigint }[];
  /** Whether the operator let the solver use Pim credit in this round (round 1 nets invoices only). */
  credit: boolean;
  /** The solver run again from on-chain inputs; undefined for rounds that are not settled. */
  check?: { legs: AuditLeg[]; closed: bigint; pimUsed: bigint; match: boolean };
}

export interface AuditLoanEvent {
  firm: FirmKey;
  kind: "draw" | "repay";
  round: number;
  principal: bigint;
  fee: bigint;
  tx: Hex;
}

export interface Audit {
  clusterId: bigint;
  rules: { eligibilityDelay: bigint; ltvBps: number; feeBps: number; creditCap: bigint };
  invoices: AuditInvoice[];
  rounds: AuditRound[];
  loans: AuditLoanEvent[];
  clusterTx: Hex;
}

/** What the audit needs to know about a run: the cluster, who is who, and the transactions by label. */
export interface RunRecord {
  clusterId: string;
  firms: Record<string, { admin: string }>;
  invoices: { number: string; id: string }[];
  roundPolicy: Record<string, { credit: boolean }>;
  steps: { label: string; hash: string }[];
}

function indexRun(run: RunRecord) {
  const byAdmin = new Map<string, FirmKey>(Object.entries(run.firms).map(([k, v]) => [v.admin.toLowerCase(), k as FirmKey]));
  const firmOf = (admin: string): FirmKey => {
    const f = byAdmin.get(admin.toLowerCase());
    if (!f) throw new Error(`unknown member ${admin}`);
    return f;
  };
  const adminOf = (firm: FirmKey) => run.firms[firm]!.admin as Address;
  const stepsBy = (pred: (label: string) => boolean) => run.steps.filter((s) => pred(s.label));
  const step = (label: string) => run.steps.find((s) => s.label === label);
  return { firmOf, adminOf, stepsBy, step };
}

const demo = indexRun(RUN as unknown as RunRecord);
export const firmOf = demo.firmOf;
export const adminOf = demo.adminOf;

const EUR = 1_000_000n;

export async function loadAudit(client: PublicClient, run: RunRecord = RUN as unknown as RunRecord): Promise<Audit> {
  const { firmOf, adminOf, stepsBy, step } = indexRun(run);
  const clusterId = BigInt(run.clusterId);
  const wanted = [
    "createCluster",
    ...stepsBy((l) => l.startsWith("addMember ")).map((s) => s.label),
    ...stepsBy((l) => l.startsWith("createInvoice ") || l.startsWith("acceptInvoice ")).map((s) => s.label),
    ...stepsBy((l) => l.startsWith("openRound ") || l.startsWith("deposit ") || l.startsWith("settle round ")).map((s) => s.label),
    ...stepsBy((l) => l.startsWith("claim round ")).map((s) => s.label),
  ];
  const receipts = new Map<string, TransactionReceipt>();
  await Promise.all(
    wanted.map(async (label) => {
      const s = step(label);
      if (!s) return;
      receipts.set(label, await client.getTransactionReceipt({ hash: s.hash as Hex }));
    }),
  );
  const events = (label: string) => {
    const r = receipts.get(label);
    if (!r) return [];
    return parseEventLogs({ abi: gordionAbi, logs: r.logs.filter((l) => l.address.toLowerCase() === ADDRESSES.gordion.toLowerCase()) });
  };

  // Rated debtors, as the chain recorded them at joining: only invoices they owe back Pim credit.
  const rated = new Set<string>();
  for (const s of stepsBy((l) => l.startsWith("addMember "))) {
    for (const e of events(s.label)) if (e.eventName === "DebtorRated") rated.add(e.args.member.toLowerCase());
  }

  // Cluster rules, as created.
  const created = events("createCluster").find((e) => e.eventName === "ClusterCreated");
  if (!created || created.eventName !== "ClusterCreated") throw new Error("createCluster receipt has no ClusterCreated event");
  const rules = {
    eligibilityDelay: created.args.eligibilityDelay,
    ltvBps: Number(created.args.ltvBps),
    feeBps: Number(created.args.feeBps),
    creditCap: created.args.creditCap,
  };

  // Invoices, as created and accepted.
  const numberOf = new Map<string, string>(run.invoices.map((i) => [i.id.toLowerCase(), i.number]));
  const invoices: AuditInvoice[] = [];
  for (const s of stepsBy((l) => l.startsWith("createInvoice "))) {
    const e = events(s.label).find((x) => x.eventName === "InvoiceCreated");
    if (!e || e.eventName !== "InvoiceCreated") continue;
    const number = numberOf.get(e.args.invoiceId.toLowerCase()) ?? s.label.slice("createInvoice ".length);
    const accept = step(`acceptInvoice ${number}`);
    const acc = accept ? events(accept.label).find((x) => x.eventName === "InvoiceAccepted") : undefined;
    invoices.push({
      id: e.args.invoiceId,
      number,
      seller: firmOf(e.args.seller),
      debtor: firmOf(e.args.debtor),
      amount: e.args.amount,
      dueTs: e.args.dueTs,
      createTx: s.hash as Hex,
      acceptTx: accept?.hash as Hex | undefined,
      acceptedAt: acc && acc.eventName === "InvoiceAccepted" ? acc.args.acceptedAt : undefined,
    });
  }
  const invoiceById = new Map(invoices.map((i) => [i.id.toLowerCase(), i]));

  // Rounds: live state plus what the receipts say.
  const roundCount = stepsBy((l) => l.startsWith("openRound ")).length;
  const live = await Promise.all(
    Array.from({ length: roundCount }, (_, i) =>
      client.readContract({ address: ADDRESSES.gordion, abi: gordionAbi, functionName: "rounds", args: [clusterId, BigInt(i + 1)] }),
    ),
  );

  const loans: AuditLoanEvent[] = [];
  const owed = new Map<FirmKey, bigint>();
  const principal = new Map<FirmKey, bigint>();
  const outstanding = new Map<string, bigint>(invoices.map((i) => [i.id.toLowerCase(), i.amount]));
  const rounds: AuditRound[] = [];

  for (let r = 1; r <= roundCount; r++) {
    const [cutoff, fundingDeadline, settleDeadline, phaseIdx, closed, cashUsed, pimUsed] = live[r - 1]!;
    const budgets: Partial<Record<FirmKey, bigint>> = {};
    for (const s of stepsBy((l) => l.startsWith("deposit "))) {
      for (const e of events(s.label)) {
        if (e.eventName === "BudgetDeposited" && Number(e.args.roundId) === r) budgets[firmOf(e.args.member)] = e.args.budget;
      }
    }
    const round: AuditRound = {
      id: r,
      phase: PHASES[phaseIdx] ?? "None",
      cutoff,
      fundingDeadline,
      settleDeadline,
      closed,
      cashUsed,
      pimUsed,
      openTx: step(`openRound ${r}`)?.hash as Hex | undefined,
      credit: run.roundPolicy[String(r)]?.credit ?? true,
      budgets,
      legs: [],
      members: [],
    };

    const settleStep = step(`settle round ${r}`);
    if (settleStep && receipts.get(settleStep.label)) {
      round.settleTx = settleStep.hash as Hex;
      round.settleBlock = receipts.get(settleStep.label)!.blockNumber;
      for (const e of events(settleStep.label)) {
        if (e.eventName === "RoundSettled") {
          round.legs = e.args.legs.map((l) => {
            const inv = invoiceById.get(l.invoiceId.toLowerCase())!;
            return { invoiceId: l.invoiceId, number: inv.number, debtor: inv.debtor, seller: inv.seller, x: l.x };
          });
        }
        if (e.eventName === "MemberSettled") {
          const firm = firmOf(e.args.member);
          round.members.push({ firm, net: e.args.net, draw: e.args.draw, fee: e.args.fee });
          if (e.args.draw > 0n) loans.push({ firm, kind: "draw", round: r, principal: e.args.draw, fee: e.args.fee, tx: settleStep.hash as Hex });
        }
      }

      // The independent check: the solver, fed only with what the chain recorded before this settle.
      const plan = planRound({
        members: FIRMS.map((f) => adminOf(f.key)),
        invoices: invoices.map((i) => ({
          id: i.id,
          seller: adminOf(i.seller),
          debtor: adminOf(i.debtor),
          outstanding: outstanding.get(i.id.toLowerCase()) ?? 0n,
          dueTs: i.dueTs,
          acceptedAt: i.acceptedAt,
          collateral: rated.has(adminOf(i.debtor).toLowerCase()),
        })),
        cutoff,
        rules,
        budgets: Object.fromEntries(Object.entries(budgets).map(([k, v]) => [adminOf(k as FirmKey), v as bigint])),
        owed: Object.fromEntries([...owed].map(([k, v]) => [adminOf(k), v])),
        principal: Object.fromEntries([...principal].map(([k, v]) => [adminOf(k), v])),
        credit: round.credit,
      });
      const checkLegs = plan.legs.map((l) => {
        const inv = invoiceById.get(l.invoiceId.toLowerCase())!;
        return { invoiceId: inv.id, number: inv.number, debtor: inv.debtor, seller: inv.seller, x: l.x };
      });
      const same =
        checkLegs.length === round.legs.length &&
        checkLegs.every((l, i) => l.invoiceId.toLowerCase() === round.legs[i]!.invoiceId.toLowerCase() && l.x === round.legs[i]!.x);
      round.check = { legs: checkLegs, closed: plan.closed, pimUsed: plan.pimUsed, match: same && plan.closed === closed && plan.pimUsed === pimUsed };

      // Book this round so the next one starts from the right place.
      for (const l of round.legs) outstanding.set(l.invoiceId.toLowerCase(), (outstanding.get(l.invoiceId.toLowerCase()) ?? 0n) - l.x);
      for (const m of round.members) {
        if (m.draw === 0n) continue;
        owed.set(m.firm, (owed.get(m.firm) ?? 0n) + m.draw + m.fee);
        principal.set(m.firm, (principal.get(m.firm) ?? 0n) + m.draw);
      }
    }

    // Claims of this round: settled payouts repay loans first.
    for (const s of stepsBy((l) => l.startsWith(`claim round ${r} `))) {
      for (const e of events(s.label)) {
        if (e.eventName === "LoanRepaid") {
          const firm = firmOf(e.args.member);
          loans.push({ firm, kind: "repay", round: r, principal: e.args.principal, fee: e.args.fee, tx: s.hash as Hex });
          owed.set(firm, (owed.get(firm) ?? 0n) - e.args.principal - e.args.fee);
          principal.set(firm, (principal.get(firm) ?? 0n) - e.args.principal);
        }
      }
    }
    rounds.push(round);
  }

  return { clusterId, rules, invoices, rounds, loans, clusterTx: step("createCluster")!.hash as Hex };
}

export const euros = (units: bigint) => Number(units / EUR);
