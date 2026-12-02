import assert from "node:assert/strict";
import { CENT, CREDIT_COST, W, byBytes, type Invoice, type RoundInput, type RoundPlan } from "../src/index.ts";

/** Small deterministic PRNG (xorshift32). */
export function prng(seed: number): () => number {
  let s = seed >>> 0 || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 0x100000000;
  };
}

export function int(r: () => number, lo: number, hi: number): number {
  return lo + Math.floor(r() * (hi - lo + 1));
}

export function hexOf(r: () => number, bytes: number): string {
  let out = "0x";
  for (let i = 0; i < bytes; i++) out += int(r, 0, 255).toString(16).padStart(2, "0");
  return out;
}

export const addr = (r: () => number) => hexOf(r, 20);
export const id32 = (r: () => number) => hexOf(r, 32);
export const eur = (n: number) => BigInt(Math.round(n * 100)) * CENT;

/** Named members for readable scenarios. */
export function cast(...names: string[]): Record<string, string> {
  const r = prng(names.join("").length * 7919 + 1);
  return Object.fromEntries(names.map((n) => [n, addr(r)]));
}

let counter = 0;
export function inv(debtor: string, seller: string, outstanding: bigint, daysOverdue = 0): Invoice {
  counter++;
  return { id: "0x" + counter.toString(16).padStart(64, "0"), debtor, seller, outstanding, daysOverdue };
}

const floorCent = (v: bigint) => (v / CENT) * CENT;

/** Checks every rule the contract enforces on a plan. */
export function assertValidPlan(input: RoundInput, plan: RoundPlan, label = ""): void {
  const lower = (s: string) => s.toLowerCase();
  const byId = new Map(input.invoices.map((i) => [lower(i.id), i]));
  const net = new Map<string, bigint>(input.members.map((m) => [lower(m), 0n]));
  let closed = 0n;
  for (let k = 0; k < plan.legs.length; k++) {
    const leg = plan.legs[k]!;
    if (k > 0) assert.ok(byBytes(plan.legs[k - 1]!.invoiceId, leg.invoiceId) < 0, `${label} legs strictly ascending`);
    const i = byId.get(leg.invoiceId);
    assert.ok(i, `${label} leg for unknown invoice`);
    assert.ok(leg.x > 0n && leg.x <= i.outstanding, `${label} 0 < x <= outstanding`);
    assert.equal(leg.x % CENT, 0n, `${label} x is whole cents`);
    net.set(lower(i.seller), net.get(lower(i.seller))! + leg.x);
    net.set(lower(i.debtor), net.get(lower(i.debtor))! - leg.x);
    closed += leg.x;
  }
  assert.equal(plan.closed, closed, `${label} closed = Σx`);
  let sum = 0n;
  let pim = 0n;
  let cashIn = 0n;
  for (const m of input.members) {
    const key = lower(m);
    const n = net.get(key)!;
    sum += n;
    assert.equal(plan.net[key as `0x${string}`], n, `${label} net of ${key}`);
    const own = floorCent(input.budgets?.[m] ?? 0n);
    const line = floorCent(input.credit?.[m] ?? 0n);
    const payIn = n < 0n ? -n : 0n;
    cashIn += payIn;
    assert.ok(payIn <= own + line, `${label} payIn <= budget + credit for ${key}`);
    const draw = payIn > own ? payIn - own : 0n;
    assert.equal(plan.draw[key as `0x${string}`] ?? 0n, draw, `${label} draw rule for ${key}`);
    assert.ok(draw <= line, `${label} draw <= credit line`);
    assert.ok((input.budgets?.[m] ?? 0n) + n + draw >= 0n, `${label} payout >= 0`);
    pim += draw;
  }
  assert.equal(sum, 0n, `${label} Σnet = 0`);
  assert.equal(plan.pimUsed, pim, `${label} pimUsed = Σdraw`);
  assert.equal(plan.cashIn, cashIn, `${label} cashIn = Σ payIn`);
  if (input.pimLiquidity !== undefined) assert.ok(pim <= floorCent(input.pimLiquidity), `${label} Σdraw <= vault liquidity`);
}

/** The objective the solver minimizes, per cent: −Σ (W + days)·x + CREDIT_COST·Σ draw. */
export function costOf(input: RoundInput, plan: RoundPlan): bigint {
  const byId = new Map(input.invoices.map((i) => [i.id.toLowerCase(), i]));
  let cost = 0n;
  for (const leg of plan.legs) cost -= BigInt(W + byId.get(leg.invoiceId)!.daysOverdue) * (leg.x / CENT);
  cost += BigInt(CREDIT_COST) * (plan.pimUsed / CENT);
  return cost;
}

/**
 * Independent optimality certificate: rebuilds the residual graph of the plan (members, vault K, Pim node P; own cash
 * used before credit) and looks for a negative cycle with Floyd-Warshall. A plan is optimal iff there is none.
 */
export function hasImprovingCycle(input: RoundInput, plan: RoundPlan): boolean {
  const members = input.members.map((m) => m.toLowerCase());
  const n = members.length;
  const K = n;
  const P = n + 1;
  const V = n + 2;
  const at = new Map(members.map((m, i) => [m, i]));
  const INF = Number.POSITIVE_INFINITY;
  const d = Array.from({ length: V }, (_, i) => Array.from({ length: V }, (_, j) => (i === j ? 0 : INF)));
  const edge = (u: number, v: number, c: number) => {
    if (c < d[u]![v]!) d[u]![v] = c;
  };
  const xOf = new Map(plan.legs.map((l) => [l.invoiceId as string, l.x]));
  for (const i of input.invoices) {
    if (i.outstanding === 0n) continue;
    const x = xOf.get(i.id.toLowerCase()) ?? 0n;
    const u = at.get(i.debtor.toLowerCase())!;
    const v = at.get(i.seller.toLowerCase())!;
    if (x < i.outstanding) edge(u, v, -(W + i.daysOverdue));
    if (x > 0n) edge(v, u, W + i.daysOverdue);
  }
  let creditFlow = 0n;
  for (const m of input.members) {
    const i = at.get(m.toLowerCase())!;
    const n0 = plan.net[m.toLowerCase() as `0x${string}`] ?? 0n;
    const payIn = n0 < 0n ? -n0 : 0n;
    const own = floorCent(input.budgets?.[m] ?? 0n);
    const line = floorCent(input.credit?.[m] ?? 0n);
    const fromOwn = payIn < own ? payIn : own;
    const fromPim = payIn - fromOwn;
    creditFlow += fromPim;
    if (fromOwn < own) edge(K, i, 0);
    if (fromOwn > 0n) edge(i, K, 0);
    if (fromPim < line) edge(P, i, CREDIT_COST);
    if (fromPim > 0n) edge(i, P, -CREDIT_COST);
    edge(i, K, 0); // payout, unbounded
    if (n0 > 0n) edge(K, i, 0);
  }
  const liquidity = input.pimLiquidity === undefined ? undefined : floorCent(input.pimLiquidity);
  if (liquidity === undefined || creditFlow < liquidity) edge(K, P, 0);
  if (creditFlow > 0n) edge(P, K, 0);
  for (let k = 0; k < V; k++)
    for (let i = 0; i < V; i++)
      for (let j = 0; j < V; j++) {
        const via = d[i]![k]! + d[k]![j]!;
        if (via < d[i]![j]!) d[i]![j] = via;
      }
  for (let i = 0; i < V; i++) if (d[i]![i]! < 0) return true;
  return false;
}
