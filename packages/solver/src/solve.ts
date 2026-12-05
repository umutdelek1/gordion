// Gordion round solver.
//
// Question: for each eligible invoice, how much (x, in whole cents, 0 ≤ x ≤ outstanding) to set off this round, so
// that every member can cover what it pays in: max(0, paid − received) ≤ own budget + Pim credit line, the members
// together draw no more than the Pim vault holds, and
//   1. the most debt closes,
//   2. among equal closings, older invoices close first,
//   3. among those, members use their own cash before Pim credit.
//
// Model: a min-cost circulation.
//   member nodes, a round-vault node K and a Pim node P
//   invoice      debtor -> seller   capacity outstanding   cost −(W + daysOverdue) per cent
//   own cash     K -> member        capacity budget        cost 0
//   Pim credit   P -> member        capacity credit line   cost +1
//   liquidity    K -> P             capacity vault idle    cost 0
//   payout       member -> K        unbounded              cost 0
// Every circulation is a valid set-off (flow conservation at a member is exactly "paid − received = cash in − cash
// out"). W = 10,000 is larger than any age difference or credit cost, so the cheapest circulation is the one the three
// goals above describe.
//
// Algorithm: saturate-then-reroute. Every invoice edge has negative cost, so we first push it to full capacity. That
// leaves an imbalance at each member (received ≠ paid) and a residual graph with no negative edge. We then send the
// imbalance from surplus nodes to deficit nodes along successive shortest paths (Bellman-Ford). Pushing flow back
// over an invoice edge means "close less of this invoice". Successive shortest paths keep the residual graph free of
// negative cycles, so the final circulation has minimum cost. All capacities are whole cents, so x is integral.
//
// Determinism: members and invoices are sorted by their bytes before the graph is built, and Bellman-Ford scans
// edges in a fixed order, so the same round always yields the same plan, whatever order the caller passes.

import { byBytes, toHex, type Hex } from "./hex.ts";

/** Token units per cent (6-decimal tokens such as USDC and EURC). */
export const CENT = 10_000n;
/** Weight of one closed cent; larger than any age difference or credit cost. */
export const W = 10_000;
/** Cost of one cent of Pim credit: the tie-breaker that makes members use their own cash first. */
export const CREDIT_COST = 1;
/** Default largest number of legs in one settle transaction. */
export const DEFAULT_MAX_LEGS = 40;

export interface Invoice {
  /** bytes32 invoice id. */
  id: string;
  /** Member that owes (admin address). */
  debtor: string;
  /** Member that is owed (admin address). */
  seller: string;
  /** Outstanding amount in token units; a whole number of cents. */
  outstanding: bigint;
  /** Whole days past due at the round's cutoff, ≥ 0. */
  daysOverdue: number;
  /**
   * Whether the invoice backs Pim credit (the contract counts receivables from rated debtors only). Collecting it
   * takes it out of the seller's collateral; collecting one that is not collateral does not. Default true.
   */
  collateral?: boolean;
}

export interface RoundInput {
  /** Members taking part (admin addresses). */
  members: string[];
  /** Invoices eligible this round (accepted, past the eligibility delay, due, both parties members). */
  invoices: Invoice[];
  /** Own cash each member deposited for the round, token units. Missing = 0. */
  budgets?: Record<string, bigint>;
  /** Remaining Pim credit line per member, token units. Missing = 0. */
  credit?: Record<string, bigint>;
  /**
   * The contract's `creditLineAfter`: credit a member may draw if this round collects `sold` of its receivables
   * (collected receivables stop backing a loan). When given, a member whose draw exceeds it gets a lower line and
   * the round is planned again, until every draw fits. Without it, `credit` is taken as final.
   */
  creditAfterSold?: (member: Hex, sold: bigint) => bigint;
  /**
   * Open Pim loan principal per member (not the fee), token units. Missing = 0. Used with `limitAfterSold` for the
   * contract's collateral rule: a member with an open loan that sells or draws in this settle must satisfy
   * principal after this draw <= creditLimit(member, sold) + payout, where payout = budget + net + draw.
   */
  loans?: Record<string, bigint>;
  /**
   * The contract's `creditLimit(member, sold)`: most the member may owe the vault if this round collects `sold` of its
   * receivables. With `loans`, a plan that breaks the rule above is planned again after lowering how much the member
   * may sell (fewest days overdue first) by the excess, rounded up to a whole cent. Without both, no such check.
   */
  limitAfterSold?: (member: Hex, sold: bigint) => bigint;
  /** Assets the Pim vault can lend right now, token units. Missing = no limit beyond the credit lines. */
  pimLiquidity?: bigint;
  /** Largest number of legs allowed (default DEFAULT_MAX_LEGS). */
  maxLegs?: number;
  /** When the best plan has too many legs: "throw" (default) or keep the most overdue invoices and solve again. */
  overLimit?: "throw" | "oldest-first";
}

export interface Leg {
  invoiceId: Hex;
  /** Amount set off, token units, > 0, whole cents. */
  x: bigint;
}

export interface RoundPlan {
  /** One leg per invoice that closes (fully or partly), strictly ascending by invoice id: the settle call's input. */
  legs: Leg[];
  /** Per member: received − paid, token units (lowercase addresses, every member present). */
  net: Record<Hex, bigint>;
  /** Per member that draws: Pim credit used = max(0, −net − own budget). The contract applies the same rule. */
  draw: Record<Hex, bigint>;
  /** Σ x: debt closed. */
  closed: bigint;
  /** Σ max(0, −net): cash paid into the round (own budgets + Pim). Equals cash paid out. */
  cashIn: bigint;
  /** Σ draw. */
  pimUsed: bigint;
}

export class SolverInputError extends Error {
  override name = "SolverInputError";
}

export class TooManyLegsError extends Error {
  override name = "TooManyLegsError";
  readonly legsNeeded: number;
  readonly maxLegs: number;
  constructor(legsNeeded: number, maxLegs: number) {
    super(`the best plan needs ${legsNeeded} legs; at most ${maxLegs} fit in one settle call`);
    this.legsNeeded = legsNeeded;
    this.maxLegs = maxLegs;
  }
}

// ----------------------------------------------------------------------------------------------- input checks

interface CleanInvoice {
  id: Hex;
  debtor: Hex;
  seller: Hex;
  outstanding: bigint;
  daysOverdue: number;
}

interface Clean {
  members: Hex[];
  invoices: CleanInvoice[];
  budgets: Map<Hex, bigint>;
  credit: Map<Hex, bigint>;
  pimLiquidity: bigint | undefined;
}

function clean(input: RoundInput): Clean {
  const members = input.members.map(toHex).sort(byBytes);
  for (let i = 1; i < members.length; i++) {
    if (members[i] === members[i - 1]) throw new SolverInputError(`member ${members[i]} is listed twice`);
  }
  const isMember = new Set<string>(members);

  const ids = new Set<string>();
  const invoices = input.invoices
    .map((inv) => {
      const c: CleanInvoice = {
        id: toHex(inv.id),
        debtor: toHex(inv.debtor),
        seller: toHex(inv.seller),
        outstanding: inv.outstanding,
        daysOverdue: inv.daysOverdue,
      };
      if (ids.has(c.id)) throw new SolverInputError(`invoice ${c.id} is listed twice`);
      ids.add(c.id);
      if (!isMember.has(c.debtor)) throw new SolverInputError(`invoice ${c.id}: debtor ${c.debtor} is not a member`);
      if (!isMember.has(c.seller)) throw new SolverInputError(`invoice ${c.id}: seller ${c.seller} is not a member`);
      if (c.debtor === c.seller) throw new SolverInputError(`invoice ${c.id}: debtor and seller are the same`);
      if (c.outstanding < 0n || c.outstanding % CENT !== 0n) {
        throw new SolverInputError(`invoice ${c.id}: outstanding must be a non-negative whole number of cents`);
      }
      if (!Number.isInteger(c.daysOverdue) || c.daysOverdue < 0 || c.daysOverdue > 1_000_000) {
        throw new SolverInputError(`invoice ${c.id}: daysOverdue must be a whole number of days >= 0`);
      }
      return c;
    })
    .filter((c) => c.outstanding > 0n)
    .sort((a, b) => byBytes(a.id, b.id));

  const amounts = (raw: Record<string, bigint> | undefined, label: string) => {
    const out = new Map<Hex, bigint>();
    for (const [key, value] of Object.entries(raw ?? {})) {
      const m = toHex(key);
      if (!isMember.has(m)) throw new SolverInputError(`${label} given for ${m}, which is not a member`);
      if (value < 0n) throw new SolverInputError(`${label} of ${m} is negative`);
      out.set(m, (out.get(m) ?? 0n) + value);
    }
    return out;
  };

  if (input.pimLiquidity !== undefined && input.pimLiquidity < 0n) throw new SolverInputError("pimLiquidity is negative");
  return {
    members,
    invoices,
    budgets: amounts(input.budgets, "budget"),
    credit: amounts(input.credit, "credit"),
    pimLiquidity: input.pimLiquidity,
  };
}

// ----------------------------------------------------------------------------------------------- flow network

/** Residual graph with paired edges: edge e and its reverse e ^ 1. Capacities in cents. */
class Network {
  readonly from: number[] = [];
  readonly to: number[] = [];
  readonly cap: bigint[] = [];
  readonly cost: number[] = [];

  readonly size: number;

  constructor(size: number) {
    this.size = size;
  }

  /** Adds u -> v and its reverse; returns the index of u -> v. */
  add(u: number, v: number, capacity: bigint, cost: number): number {
    const e = this.to.length;
    this.from.push(u, v);
    this.to.push(v, u);
    this.cap.push(capacity, 0n);
    this.cost.push(cost, -cost);
    return e;
  }

  push(e: number, amount: bigint): void {
    this.cap[e] = (this.cap[e] as bigint) - amount;
    this.cap[e ^ 1] = (this.cap[e ^ 1] as bigint) + amount;
  }

  /** Cheapest residual path s -> t as a list of edges, or null. No negative cycles may exist. */
  shortestPath(s: number, t: number): number[] | null {
    const dist: (number | null)[] = new Array(this.size).fill(null);
    const via: number[] = new Array(this.size).fill(-1);
    dist[s] = 0;
    for (let round = 0; round < this.size; round++) {
      let changed = false;
      for (let e = 0; e < this.to.length; e++) {
        if ((this.cap[e] as bigint) === 0n) continue;
        const du = dist[this.from[e] as number];
        if (du === null || du === undefined) continue;
        const v = this.to[e] as number;
        const candidate = du + (this.cost[e] as number);
        const dv = dist[v];
        if (dv === null || dv === undefined || candidate < dv) {
          dist[v] = candidate;
          via[v] = e;
          changed = true;
        }
      }
      if (!changed) break;
    }
    if (dist[t] === null) return null;
    const path: number[] = [];
    for (let v = t; v !== s; ) {
      const e = via[v] as number;
      path.push(e);
      v = this.from[e] as number;
      if (path.length > this.size) throw new Error("solver internal error: path does not lead back to the source");
    }
    return path.reverse();
  }
}

/** Solves the round on a fixed invoice set and returns x per invoice in cents (same order as `invoices`). */
function minCostSetOff(c: Clean, invoices: CleanInvoice[]): bigint[] {
  const n = c.members.length;
  const K = n;
  const P = n + 1;
  const S = n + 2;
  const T = n + 3;
  const net = new Network(n + 4);
  const index = new Map<string, number>(c.members.map((m, i) => [m, i]));
  const cents = (units: bigint) => units / CENT; // floor: budgets and lines count in whole cents

  // Invoices, saturated: as if every invoice closed in full.
  const excess = new Array<bigint>(n + 2).fill(0n);
  const invoiceEdges = invoices.map((inv) => {
    const d = index.get(inv.debtor) as number;
    const s = index.get(inv.seller) as number;
    const amount = cents(inv.outstanding);
    const e = net.add(d, s, amount, -(W + inv.daysOverdue));
    net.push(e, amount);
    excess[s] = (excess[s] as bigint) + amount;
    excess[d] = (excess[d] as bigint) - amount;
    return e;
  });

  // Cash: own budget and Pim credit in, payout out.
  let unbounded = 1n;
  for (const inv of invoices) unbounded += cents(inv.outstanding);
  for (let i = 0; i < n; i++) {
    const m = c.members[i] as Hex;
    net.add(K, i, cents(c.budgets.get(m) ?? 0n), 0);
    net.add(P, i, cents(c.credit.get(m) ?? 0n), CREDIT_COST);
    net.add(i, K, unbounded, 0);
  }
  net.add(K, P, c.pimLiquidity === undefined ? unbounded : cents(c.pimLiquidity), 0);

  // Route the imbalance: surplus members send to deficit members.
  let supply = 0n;
  for (let v = 0; v < n; v++) {
    const ex = excess[v] as bigint;
    if (ex > 0n) {
      net.add(S, v, ex, 0);
      supply += ex;
    } else if (ex < 0n) {
      net.add(v, T, -ex, 0);
    }
  }
  while (supply > 0n) {
    const path = net.shortestPath(S, T);
    // Always reachable: a surplus member can push back over the invoice that made the surplus.
    if (!path) throw new Error("solver internal error: imbalance cannot be routed");
    let amount = supply;
    for (const e of path) if ((net.cap[e] as bigint) < amount) amount = net.cap[e] as bigint;
    for (const e of path) net.push(e, amount);
    supply -= amount;
  }

  // Flow left on an invoice edge = its reverse residual capacity.
  return invoiceEdges.map((e) => net.cap[e ^ 1] as bigint);
}

function toPlan(c: Clean, invoices: CleanInvoice[], xCents: bigint[]): RoundPlan {
  const net: Record<Hex, bigint> = {};
  for (const m of c.members) net[m] = 0n;
  const legs: Leg[] = [];
  let closed = 0n;
  invoices.forEach((inv, i) => {
    const x = (xCents[i] as bigint) * CENT;
    if (x === 0n) return;
    legs.push({ invoiceId: inv.id, x });
    closed += x;
    net[inv.seller] = (net[inv.seller] as bigint) + x;
    net[inv.debtor] = (net[inv.debtor] as bigint) - x;
  });

  const draw: Record<Hex, bigint> = {};
  let cashIn = 0n;
  let pimUsed = 0n;
  for (const m of c.members) {
    const payIn = -(net[m] as bigint);
    if (payIn <= 0n) continue;
    cashIn += payIn;
    const ownCents = ((c.budgets.get(m) ?? 0n) / CENT) * CENT;
    if (payIn > ownCents) {
      draw[m] = payIn - ownCents;
      pimUsed += payIn - ownCents;
    }
  }
  return { legs, net, draw, closed, cashIn, pimUsed };
}

/** Plans one round. Pure and deterministic; the same code runs in Node and in the browser. */
export function solveRound(input: RoundInput): RoundPlan {
  const rule = input.creditAfterSold;
  const limitAfterSold = input.limitAfterSold;
  const collateral = input.loans !== undefined && limitAfterSold !== undefined;
  if (!rule && !collateral) return solveFixed(input);

  // Lower each over-drawing member's line to what the contract allows after this plan's collections, then plan
  // again. A line only ever goes down, and by at least one cent, so this ends; a line of 0 can never over-draw.
  // A plan that leaves a member's loan uncovered (collateral rule) lowers that member's sellable invoices in a
  // working copy instead; total outstanding falls by at least one cent each time, so this ends too.
  const sellerOf = new Map<Hex, Hex>(input.invoices.map((inv) => [toHex(inv.id), toHex(inv.seller)]));
  const backsCredit = new Map<Hex, boolean>(input.invoices.map((inv) => [toHex(inv.id), inv.collateral !== false]));
  const credit = new Map<Hex, bigint>();
  for (const [k, v] of Object.entries(input.credit ?? {})) credit.set(toHex(k), v);
  const budget = new Map<Hex, bigint>();
  for (const [k, v] of Object.entries(input.budgets ?? {})) budget.set(toHex(k), (budget.get(toHex(k)) ?? 0n) + v);
  const loans = new Map<Hex, bigint>();
  for (const [k, v] of Object.entries(input.loans ?? {})) loans.set(toHex(k), (loans.get(toHex(k)) ?? 0n) + v);
  const working: Invoice[] = input.invoices.map((inv) => ({ ...inv }));
  for (;;) {
    const plan = solveFixed({ ...input, credit: Object.fromEntries(credit), invoices: working });
    const sold = new Map<Hex, bigint>();
    for (const leg of plan.legs) {
      if (!backsCredit.get(toHex(leg.invoiceId))) continue;
      const seller = sellerOf.get(leg.invoiceId) as Hex;
      sold.set(seller, (sold.get(seller) ?? 0n) + leg.x);
    }
    let lowered = false;
    if (rule) {
      for (const [m, d] of Object.entries(plan.draw) as [Hex, bigint][]) {
        const allowed = (rule(m, sold.get(m) ?? 0n) / CENT) * CENT;
        if (d > allowed) {
          const current = credit.get(m) ?? 0n;
          credit.set(m, allowed < current ? allowed : current - CENT > 0n ? current - CENT : 0n);
          lowered = true;
        }
      }
    }
    if (lowered || !collateral) {
      if (!lowered) return plan;
      continue;
    }

    let uncovered = false;
    for (const m of Object.keys(plan.net) as Hex[]) {
      const soldM = sold.get(m) ?? 0n;
      const drawM = plan.draw[m] ?? 0n;
      const principalAfter = (loans.get(m) ?? 0n) + drawM;
      if (principalAfter === 0n || (soldM === 0n && drawM === 0n)) continue;
      const payout = (budget.get(m) ?? 0n) + (plan.net[m] as bigint) + drawM;
      const covered = (limitAfterSold as (member: Hex, sold: bigint) => bigint)(m, soldM) + payout;
      if (principalAfter <= covered) continue;
      uncovered = true;
      let excess = ((principalAfter - covered + CENT - 1n) / CENT) * CENT;
      // Sell less: take the excess off m's invoices as seller, fewest days overdue first.
      const mine = working
        .filter((inv) => toHex(inv.seller) === m && inv.outstanding > 0n)
        .sort((a, b) => a.daysOverdue - b.daysOverdue || byBytes(toHex(a.id), toHex(b.id)));
      const before = excess;
      for (const inv of mine) {
        const cut = inv.outstanding < excess ? inv.outstanding : excess;
        inv.outstanding -= cut;
        excess -= cut;
        if (excess === 0n) break;
      }
      if (excess === before) {
        // Nothing left to sell: lower the line instead, so that the draw shrinks.
        const current = credit.get(m) ?? 0n;
        const base = current < drawM ? current : drawM;
        credit.set(m, base > excess ? base - excess : 0n);
      }
    }
    if (!uncovered) return plan;
  }
}

function solveFixed(input: RoundInput): RoundPlan {
  const c = clean(input);
  const maxLegs = input.maxLegs ?? DEFAULT_MAX_LEGS;
  const plan = toPlan(c, c.invoices, minCostSetOff(c, c.invoices));
  if (plan.legs.length <= maxLegs) return plan;
  if ((input.overLimit ?? "throw") === "throw") throw new TooManyLegsError(plan.legs.length, maxLegs);

  // Keep the most overdue invoices the best plan touched, then plan again on those alone.
  const touched = new Set<string>(plan.legs.map((l) => l.invoiceId));
  const kept = c.invoices
    .filter((inv) => touched.has(inv.id))
    .sort((a, b) => b.daysOverdue - a.daysOverdue || byBytes(a.id, b.id))
    .slice(0, maxLegs)
    .sort((a, b) => byBytes(a.id, b.id));
  return toPlan(c, kept, minCostSetOff(c, kept));
}
