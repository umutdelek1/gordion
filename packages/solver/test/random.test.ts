// Random rounds: every plan obeys the contract's rules and is optimal, checked two independent ways.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CENT, solveRound, type RoundInput } from "../src/index.ts";
import { addr, assertValidPlan, costOf, hasImprovingCycle, id32, int, prng } from "./helpers.ts";

function randomRound(seed: number, opts: { maxMembers: number; maxInvoices: number; maxCents: number }): RoundInput {
  const r = prng(seed);
  const members = Array.from({ length: int(r, 2, opts.maxMembers) }, () => addr(r));
  const invoices = Array.from({ length: int(r, 1, opts.maxInvoices) }, () => {
    const d = int(r, 0, members.length - 1);
    let s = int(r, 0, members.length - 2);
    if (s >= d) s++;
    return { id: id32(r), debtor: members[d]!, seller: members[s]!, outstanding: BigInt(int(r, 0, opts.maxCents)) * CENT, daysOverdue: int(r, 0, 60) };
  });
  const amounts = (p: number) => {
    const out: Record<string, bigint> = {};
    for (const m of members) if (r() < p) out[m] = BigInt(int(r, 0, opts.maxCents)) * CENT + (r() < 0.2 ? BigInt(int(r, 1, 9_999)) : 0n);
    return out;
  };
  const input: RoundInput = { members, invoices, budgets: amounts(0.5), credit: amounts(0.4), maxLegs: Infinity };
  if (r() < 0.5) input.pimLiquidity = BigInt(int(r, 0, opts.maxCents)) * CENT;
  return input;
}

test("600 random rounds: contract rules, optimality certificate, order independence", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const input = randomRound(seed, { maxMembers: 7, maxInvoices: 14, maxCents: 50_000 });
    const plan = solveRound(input);
    assertValidPlan(input, plan, `seed ${seed}:`);
    assert.equal(hasImprovingCycle(input, plan), false, `seed ${seed}: optimal`);
    const reversed = solveRound({ ...input, members: [...input.members].reverse(), invoices: [...input.invoices].reverse() });
    assert.deepEqual(reversed, plan, `seed ${seed}: order independent`);
    // More credit can only help.
    const without = solveRound({ ...input, credit: {} });
    assert.ok(plan.closed >= without.closed, `seed ${seed}: credit never closes less`);
  }
});

/** Every integer plan of a tiny round, by brute force: the best objective a plan can reach. */
function bruteBest(input: RoundInput): bigint {
  const members = input.members;
  const invs = input.invoices;
  const floorCent = (v: bigint) => (v / CENT) * CENT;
  let best: bigint | null = null;
  const x = new Array<bigint>(invs.length).fill(0n);
  const visit = (k: number) => {
    if (k === invs.length) {
      const net = new Map<string, bigint>(members.map((m) => [m, 0n]));
      let score = 0n;
      invs.forEach((inv, i) => {
        net.set(inv.seller, net.get(inv.seller)! + x[i]!);
        net.set(inv.debtor, net.get(inv.debtor)! - x[i]!);
        score -= BigInt(10_000 + inv.daysOverdue) * (x[i]! / CENT);
      });
      let draws = 0n;
      for (const m of members) {
        const payIn = -net.get(m)! > 0n ? -net.get(m)! : 0n;
        const own = floorCent(input.budgets?.[m] ?? 0n);
        const draw = payIn > own ? payIn - own : 0n;
        if (draw > floorCent(input.credit?.[m] ?? 0n)) return;
        draws += draw;
      }
      if (input.pimLiquidity !== undefined && draws > floorCent(input.pimLiquidity)) return;
      score += draws / CENT;
      if (best === null || score < best) best = score;
      return;
    }
    for (let v = 0n; v <= invs[k]!.outstanding; v += CENT) {
      x[k] = v;
      visit(k + 1);
    }
  };
  visit(0);
  return best!;
}

test("400 tiny rounds: the solver reaches the brute-force optimum", () => {
  for (let seed = 1; seed <= 400; seed++) {
    const input = randomRound(10_000 + seed, { maxMembers: 4, maxInvoices: 4, maxCents: 3 });
    const plan = solveRound(input);
    assertValidPlan(input, plan, `tiny ${seed}:`);
    assert.equal(costOf(input, plan), bruteBest(input), `tiny ${seed}: matches brute force`);
  }
});
