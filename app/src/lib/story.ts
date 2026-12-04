// The demo chain worked through with the real solver and the contract's credit rule, so the landing page shows the
// same numbers the sandbox produces on chain. Simulation figures on a test token.
import { solveRound } from "@gordion/solver";
import { CLUSTER, FIRMS, INVOICES, ROUND2_BUDGETS, type FirmKey } from "./demo";
import { EUR } from "./format";

const memberAddress = (k: FirmKey) => `0x${(FIRMS.findIndex((f) => f.key === k) + 1).toString(16).padStart(40, "0")}`;
const invoiceId = (i: number) => `0x${(i + 1).toString(16).padStart(64, "0")}`;

export interface StoryRound {
  closed: bigint;
  ownCash: bigint;
  pim: bigint;
  /** x per invoice, same order as INVOICES. */
  x: bigint[];
}

function plan(outstanding: bigint[], budgets: Partial<Record<FirmKey, number>>, withCredit: boolean): StoryRound {
  const receivable = new Map<FirmKey, bigint>();
  INVOICES.forEach((inv, i) => receivable.set(inv.seller, (receivable.get(inv.seller) ?? 0n) + (outstanding[i] as bigint)));
  // The contract's rule: a draw is backed by receivables still open after the round (creditLineAfter).
  const cap = BigInt(CLUSTER.creditCapEur) * EUR;
  const limit = (rec: bigint) => {
    const byLtv = (rec * BigInt(CLUSTER.ltvBps)) / 10_000n;
    return byLtv < cap ? byLtv : cap;
  };
  const recOf = new Map<string, bigint>(FIRMS.map((f) => [memberAddress(f.key), receivable.get(f.key) ?? 0n]));
  const credit: Record<string, bigint> = {};
  if (withCredit) for (const f of FIRMS) credit[memberAddress(f.key)] = limit(receivable.get(f.key) ?? 0n);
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
    })),
    budgets: budgetUnits,
    credit,
    ...(withCredit
      ? {
          creditAfterSold: (m: string, sold: bigint) => {
            const rec = recOf.get(m.toLowerCase()) ?? 0n;
            return limit(rec > sold ? rec - sold : 0n);
          },
        }
      : {}),
  });
  const x = INVOICES.map(() => 0n);
  for (const leg of result.legs) x[Number(BigInt(leg.invoiceId)) - 1] = leg.x;
  return { closed: result.closed, ownCash: result.cashIn - result.pimUsed, pim: result.pimUsed, x };
}

const start = INVOICES.map((inv) => BigInt(inv.eur) * EUR);
const round1 = plan(start, {}, false);
const afterR1 = start.map((o, i) => o - (round1.x[i] as bigint));
const round2 = plan(afterR1, ROUND2_BUDGETS, true);
const afterR2 = afterR1.map((o, i) => o - (round2.x[i] as bigint));

export const STORY = {
  totalDebt: start.reduce((a, b) => a + b, 0n),
  start,
  round1,
  round2,
  remaining: afterR2.reduce((a, b) => a + b, 0n),
  afterR2,
};
