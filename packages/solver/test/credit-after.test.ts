import { test } from "node:test";
import assert from "node:assert/strict";
import { solveRound, CENT } from "../src/index.ts";

const EUR = 1_000_000n;
const A = "0x00000000000000000000000000000000000000aa";
const B = "0x00000000000000000000000000000000000000bb";
const C = "0x00000000000000000000000000000000000000cc";
const id = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

// A is owed 100 by B and owes C 150. At 50% LTV A's line is 50 before the round, but if B's 100 is collected in
// the same settle, nothing backs a loan any more: the contract allows 50% × (100 − collected).
test("a draw is backed by receivables that stay open after the round", () => {
  const ltv = (rec: bigint) => (sold: bigint) => ((rec > sold ? rec - sold : 0n) * 5_000n) / 10_000n;
  const input = {
    members: [A, B, C],
    invoices: [
      { id: id(1), debtor: B, seller: A, outstanding: 100n * EUR, daysOverdue: 3 },
      { id: id(2), debtor: A, seller: C, outstanding: 150n * EUR, daysOverdue: 3 },
    ],
    budgets: { [B]: 100n * EUR },
    credit: { [A]: 50n * EUR },
  };
  // The old rule would let A draw 50 against a receivable this very round collects.
  const naive = solveRound(input);
  assert.equal(naive.draw[A as `0x${string}`], 50n * EUR);

  const strict = solveRound({
    ...input,
    creditAfterSold: (m, sold) => (m.toLowerCase() === A ? ltv(100n * EUR)(sold) : 0n),
  });
  const sold = strict.legs.filter((l) => l.invoiceId === id(1)).reduce((s, l) => s + l.x, 0n);
  const drawA = strict.draw[A as `0x${string}`] ?? 0n;
  assert.ok(drawA <= ((100n * EUR - sold) * 5_000n) / 10_000n, "the draw fits the line after collections");
  assert.equal(drawA % CENT, 0n);
  // Something still closes: A can pay C with what B pays it, and a smaller draw that the rest still backs.
  assert.ok(strict.closed > 0n);
});
