// The demo chain worked through with the real solver and the contract's credit rule, so the landing page shows the
// same numbers the sandbox produces on chain. Simulation figures on a test token.
import { solveRound } from "@gordion/solver";
import { CLUSTER, FIRMS, INVOICES, RATED, ROUND2_BUDGETS, ROUND3_BUDGETS, type FirmKey } from "./demo";
import { EUR } from "./format";

const memberAddress = (k: FirmKey) => `0x${(FIRMS.findIndex((f) => f.key === k) + 1).toString(16).padStart(40, "0")}`;
const invoiceId = (i: number) => `0x${(i + 1).toString(16).padStart(64, "0")}`;

export interface StoryRound {
  closed: bigint;
  ownCash: bigint;
  pim: bigint;
  /** x per invoice, same order as INVOICES. */
  x: bigint[];
  /** Pim draw per firm (only firms that drew). */
  draws: Partial<Record<FirmKey, bigint>>;
}

function plan(
  outstanding: bigint[],
  budgets: Partial<Record<FirmKey, number>>,
  withCredit: boolean,
  owed: Partial<Record<FirmKey, bigint>> = {},
  ltvBps: number = CLUSTER.ltvBps,
  principal: Partial<Record<FirmKey, bigint>> = {},
): StoryRound {
  const receivable = new Map<FirmKey, bigint>();
  // Collateral is what rated debtors still owe the seller (the contract's `receivables`).
  INVOICES.forEach((inv, i) => {
    if (!RATED.includes(inv.debtor)) return;
    receivable.set(inv.seller, (receivable.get(inv.seller) ?? 0n) + (outstanding[i] as bigint));
  });
  // The contract's rule: a draw is backed by receivables still open after the round (creditLineAfter).
  const cap = BigInt(CLUSTER.creditCapEur) * EUR;
  const limit = (rec: bigint) => {
    const byLtv = (rec * BigInt(ltvBps)) / 10_000n;
    return byLtv < cap ? byLtv : cap;
  };
  // The line is the limit minus what the firm already owes the vault.
  const owedOf = new Map<string, bigint>(FIRMS.map((f) => [memberAddress(f.key), owed[f.key] ?? 0n]));
  const line = (m: string, rec: bigint) => {
    const l = limit(rec);
    const o = owedOf.get(m) ?? 0n;
    return l > o ? l - o : 0n;
  };
  const recOf = new Map<string, bigint>(FIRMS.map((f) => [memberAddress(f.key), receivable.get(f.key) ?? 0n]));
  const credit: Record<string, bigint> = {};
  if (withCredit) for (const f of FIRMS) credit[memberAddress(f.key)] = line(memberAddress(f.key), receivable.get(f.key) ?? 0n);
  const budgetUnits: Record<string, bigint> = {};
  for (const [k, v] of Object.entries(budgets)) budgetUnits[memberAddress(k as FirmKey)] = BigInt(v as number) * EUR;
  const result = solveRound({
    members: FIRMS.map((f) => memberAddress(f.key)),
    invoices: INVOICES.map((inv, i) => ({
      id: invoiceId(i),
      debtor: memberAddress(inv.debtor),
      seller: memberAddress(inv.seller),
      outstanding: outstanding[i] as bigint,
      daysOverdue: inv.daysOverdue,
      collateral: RATED.includes(inv.debtor),
    })),
    budgets: budgetUnits,
    credit,
    ...(withCredit
      ? {
          creditAfterSold: (m: string, sold: bigint) => {
            const rec = recOf.get(m.toLowerCase()) ?? 0n;
            return line(m.toLowerCase(), rec > sold ? rec - sold : 0n);
          },
          // A borrower that sells collateral must keep its loan covered by what stays open plus its payout.
          loans: Object.fromEntries(FIRMS.map((f) => [memberAddress(f.key), principal[f.key] ?? 0n])),
          limitAfterSold: (m: string, sold: bigint) => {
            const rec = recOf.get(m.toLowerCase()) ?? 0n;
            return limit(rec > sold ? rec - sold : 0n);
          },
        }
      : {}),
  });
  const x = INVOICES.map(() => 0n);
  for (const leg of result.legs) x[Number(BigInt(leg.invoiceId)) - 1] = leg.x;
  const draws: Partial<Record<FirmKey, bigint>> = {};
  for (const f of FIRMS) {
    const d = result.draw[memberAddress(f.key) as `0x${string}`];
    if (d) draws[f.key] = d;
  }
  return { closed: result.closed, ownCash: result.cashIn - result.pimUsed, pim: result.pimUsed, x, draws };
}

const start = INVOICES.map((inv) => BigInt(inv.eur) * EUR);
const round1 = plan(start, {}, false);
const afterR1 = start.map((o, i) => o - (round1.x[i] as bigint));
const round2 = plan(afterR1, ROUND2_BUDGETS, true);
const afterR2 = afterR1.map((o, i) => o - (round2.x[i] as bigint));
// What each firm owes the vault after round 2: the draw plus the cluster fee, as the contract books it.
const owedAfterR2: Partial<Record<FirmKey, bigint>> = {};
for (const [k, d] of Object.entries(round2.draws) as [FirmKey, bigint][]) {
  owedAfterR2[k] = d + (d * BigInt(CLUSTER.feeBps)) / 10_000n;
}
// Round 3: Arasta pays the rest; Teyel's payout repays its Pim loan before anything reaches Teyel.
const round3 = plan(afterR2, ROUND3_BUDGETS, true, owedAfterR2, CLUSTER.ltvBps, round2.draws);
const afterR3 = afterR2.map((o, i) => o - (round3.x[i] as bigint));

export const STORY = {
  totalDebt: start.reduce((a, b) => a + b, 0n),
  start,
  round1,
  round2,
  remaining: afterR2.reduce((a, b) => a + b, 0n),
  afterR2,
  owedAfterR2,
  round3,
  afterR3,
};

/** The sandbox's what-if: round 2 of the demo with a different cash amount from Arasta and a different LTV. */
export function whatIfRound2(arastaCashEur: number, ltvBps: number) {
  const r = plan(afterR1, { arasta: arastaCashEur }, true, {}, ltvBps);
  const left = afterR1.reduce((a, o, i) => a + o - (r.x[i] as bigint), 0n);
  return { closed: r.closed, ownCash: r.ownCash, pim: r.pim, left, draws: r.draws };
}
