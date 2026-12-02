// Small rounds whose answer can be checked by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { solveRound, SolverInputError, TooManyLegsError, type RoundInput } from "../src/index.ts";
import { assertValidPlan, cast, eur, hasImprovingCycle, inv } from "./helpers.ts";

const { A, B, C, D } = cast("A", "B", "C", "D") as Record<"A" | "B" | "C" | "D", string>;

function run(input: RoundInput) {
  const plan = solveRound(input);
  assertValidPlan(input, plan);
  assert.equal(hasImprovingCycle(input, plan), false, "plan is optimal");
  return plan;
}

test("two firms owing each other: the smaller debt cancels on both sides, no cash", () => {
  const plan = run({ members: [A, B], invoices: [inv(A, B, eur(100)), inv(B, A, eur(60))] });
  assert.equal(plan.closed, eur(120));
  assert.equal(plan.cashIn, 0n);
});

test("a loop of three closes by its smallest link", () => {
  const plan = run({ members: [A, B, C], invoices: [inv(A, B, eur(100)), inv(B, C, eur(80)), inv(C, A, eur(50))] });
  assert.equal(plan.closed, eur(150));
  assert.equal(plan.cashIn, 0n);
});

test("an open chain needs cash at its start; one euro closes one euro per link", () => {
  const chain = [inv(A, B, eur(100)), inv(B, C, eur(100)), inv(C, D, eur(100))];
  assert.equal(run({ members: [A, B, C, D], invoices: chain }).closed, 0n);
  const withCash = run({ members: [A, B, C, D], invoices: chain, budgets: { [A]: eur(100) } });
  assert.equal(withCash.closed, eur(300), "€100 at the start closes three invoices");
  assert.equal(withCash.cashIn, eur(100));
  assert.equal(withCash.pimUsed, 0n);
});

test("Pim credit pulls the pin: the chain closes on credit, own cash is used first", () => {
  const chain = [inv(A, B, eur(100)), inv(B, C, eur(100))];
  const onCredit = run({ members: [A, B, C], invoices: chain, credit: { [A]: eur(150) } });
  assert.equal(onCredit.closed, eur(200));
  assert.equal(onCredit.draw[A.toLowerCase() as `0x${string}`], eur(100));

  const mixed = run({ members: [A, B, C], invoices: chain, budgets: { [A]: eur(60) }, credit: { [A]: eur(150) } });
  assert.equal(mixed.closed, eur(200));
  assert.equal(mixed.pimUsed, eur(40), "€60 own cash, €40 from the vault");
});

test("the vault's liquidity caps the draws of all members together", () => {
  const input: RoundInput = {
    members: [A, B, C, D],
    invoices: [inv(A, B, eur(100)), inv(C, D, eur(100))],
    credit: { [A]: eur(100), [C]: eur(100) },
    pimLiquidity: eur(130),
  };
  const plan = run(input);
  assert.equal(plan.pimUsed, eur(130));
  assert.equal(plan.closed, eur(130));
});

test("with too little cash, the older invoice closes", () => {
  const young = inv(A, B, eur(100), 10);
  const old = inv(A, C, eur(100), 30);
  const plan = run({ members: [A, B, C], invoices: [young, old], budgets: { [A]: eur(100) } });
  assert.deepEqual(
    plan.legs.map((l) => l.invoiceId),
    [old.id],
  );
});

test("sub-cent budgets and lines count in whole cents", () => {
  const plan = run({ members: [A, B], invoices: [inv(A, B, eur(1))], budgets: { [A]: eur(0.5) + 9_999n } });
  assert.equal(plan.closed, eur(0.5));
});

test("input order and address case do not change the plan", () => {
  const invoices = [inv(A, B, eur(70), 3), inv(B, C, eur(40), 9), inv(C, A, eur(55), 1), inv(B, D, eur(20), 4)];
  const input: RoundInput = { members: [A, B, C, D], invoices, budgets: { [B]: eur(20) } };
  const base = run(input);
  const up = (s: string) => "0x" + s.slice(2).toUpperCase();
  const shuffled = solveRound({
    members: [D, C, B, A].map(up),
    invoices: [...invoices].reverse().map((i) => ({ ...i, id: up(i.id), debtor: up(i.debtor), seller: up(i.seller) })),
    budgets: { [up(B)]: eur(20) },
  });
  assert.deepEqual(shuffled, base);
});

test("leg limit: throw by default, or keep the most overdue invoices", () => {
  const ring = [A, B, C, D];
  const invoices = ring.map((m, i) => inv(m, ring[(i + 1) % 4]!, eur(10), i + 1));
  assert.throws(
    () => solveRound({ members: ring, invoices, maxLegs: 3 }),
    (e: unknown) => e instanceof TooManyLegsError && e.legsNeeded === 4 && e.maxLegs === 3,
  );
  const kept = solveRound({ members: ring, invoices, maxLegs: 3, overLimit: "oldest-first" });
  assert.equal(kept.closed, 0n, "without the newest invoice the ring is an open chain");
  const withCash = solveRound({ members: ring, invoices, maxLegs: 3, overLimit: "oldest-first", budgets: { [B]: eur(10) } });
  assert.equal(withCash.legs.length, 3);
  assert.equal(withCash.closed, eur(30));
});

test("bad input is rejected", () => {
  const ok = inv(A, B, eur(1));
  const bad: RoundInput[] = [
    { members: [A, A], invoices: [] },
    { members: [A, A.toUpperCase().replace("0X", "0x")], invoices: [] },
    { members: [A, B], invoices: [ok, ok] },
    { members: [A, B], invoices: [{ ...ok, outstanding: eur(1) + 1n }] },
    { members: [A, B], invoices: [{ ...ok, seller: A }] },
    { members: [A, B], invoices: [{ ...ok, seller: C }] },
    { members: [A, B], invoices: [{ ...ok, daysOverdue: -1 }] },
    { members: [A, B], invoices: [{ ...ok, daysOverdue: 0.5 }] },
    { members: [A, B], invoices: [ok], budgets: { [A]: -1n } },
    { members: [A, B], invoices: [ok], credit: { [C]: 1n } },
    { members: [A, B], invoices: [ok], pimLiquidity: -1n },
  ];
  for (const input of bad) assert.throws(() => solveRound(input), SolverInputError);
  assert.throws(() => solveRound({ members: ["0x123"], invoices: [] }));
});
