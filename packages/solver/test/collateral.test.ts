import { test } from "node:test";
import assert from "node:assert/strict";
import { solveRound, CENT, type Hex } from "../src/index.ts";

const EUR = 1_000_000n;
const A = "0x00000000000000000000000000000000000000aa";
const B = "0x00000000000000000000000000000000000000bb";
const D = "0x00000000000000000000000000000000000000dd";
const id = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

// The N1 scenario. A already owes the vault 50 against B's 100 (50% LTV). This round B owes A 100 (B deposits 100)
// and A owes D 100. Settling both legs nets A's collateral away: A ends with no receivable and no payout.
const ltvLimit = (receivables: bigint) => (sold: bigint) => ((receivables > sold ? receivables - sold : 0n) * 5_000n) / 10_000n;

const base = {
  members: [A, B, D],
  invoices: [
    { id: id(1), debtor: B, seller: A, outstanding: 100n * EUR, daysOverdue: 3 },
    { id: id(2), debtor: A, seller: D, outstanding: 100n * EUR, daysOverdue: 3 },
  ],
  budgets: { [B]: 100n * EUR },
  loans: { [A]: 50n * EUR },
};

/** The contract's collateral check on a plan, for every member. */
function violations(
  plan: ReturnType<typeof solveRound>,
  invoices: typeof base.invoices,
  budgets: Record<string, bigint>,
  loans: Record<string, bigint>,
  limit: (m: Hex, sold: bigint) => bigint,
): string[] {
  const out: string[] = [];
  for (const m of Object.keys(plan.net) as Hex[]) {
    const sold = plan.legs
      .filter((l) => invoices.find((i) => i.id === l.invoiceId)!.seller === m)
      .reduce((s, l) => s + l.x, 0n);
    const draw = plan.draw[m] ?? 0n;
    const principalAfter = (loans[m] ?? 0n) + draw;
    if (principalAfter === 0n || (sold === 0n && draw === 0n)) continue;
    const payout = (budgets[m] ?? 0n) + plan.net[m]! + draw;
    if (principalAfter > limit(m, sold) + payout) out.push(m);
  }
  return out;
}

test("the N1 cash plan is rejected by the collateral rule and replaced by one that satisfies it", () => {
  const limit = (m: Hex, sold: bigint) => (m === A ? ltvLimit(100n * EUR)(sold) : 0n);

  // Without the new inputs, the old plan closes both legs and A keeps a loan with no collateral and no payout.
  const old = solveRound({ ...base, credit: { [A]: 0n } });
  assert.equal(old.closed, 200n * EUR);
  assert.deepEqual(violations(old, base.invoices, base.budgets, base.loans, limit), [A]);

  // With them, the plan satisfies the rule and is still a valid set-off.
  const plan = solveRound({ ...base, credit: { [A]: 0n }, limitAfterSold: limit });
  assert.deepEqual(violations(plan, base.invoices, base.budgets, base.loans, limit), []);
  assert.equal(plan.draw[A as Hex] ?? 0n, 0n);
  for (const leg of plan.legs) assert.equal(leg.x % CENT, 0n);
  assert.ok(plan.closed < old.closed);
});

test("without loans or limitAfterSold the plan is exactly as before", () => {
  const limit = (m: Hex, sold: bigint) => (m === A ? ltvLimit(100n * EUR)(sold) : 0n);
  const old = solveRound({ ...base, credit: { [A]: 0n } });
  // only one of the two inputs: ignored
  assert.deepEqual(solveRound({ ...base, credit: { [A]: 0n }, loans: undefined }), old);
  assert.deepEqual(solveRound({ ...base, credit: { [A]: 0n }, loans: undefined, limitAfterSold: limit }), old);
});

test("a payout that covers the principal keeps the full plan", () => {
  // A also pays D only 40: A collects 100, pays out 60 >= principal 50.
  const input = {
    ...base,
    invoices: [base.invoices[0]!, { ...base.invoices[1]!, outstanding: 40n * EUR }],
    credit: { [A]: 0n },
  };
  const limit = (m: Hex, sold: bigint) => (m === A ? ltvLimit(100n * EUR)(sold) : 0n);
  const plan = solveRound({ ...input, limitAfterSold: limit });
  assert.deepEqual(plan, solveRound(input));
  assert.equal(plan.closed, 140n * EUR);
});
