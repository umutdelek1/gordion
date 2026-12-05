// One round's plan from on-chain inputs alone: the audit page uses it to check a settled round, the live page to plan
// the visitor's own round before settling it. Same rules as the contract: an invoice joins a round once it is due and
// its debtor's veto window has passed before the cutoff; a draw is backed by the receivables still open after the
// round (LTV, capped), less what the firm already owes the vault; only invoices owed by rated debtors are collateral;
// a borrower that sells collateral keeps its loan covered by what stays open plus its payout.
import { solveRound } from "@gordion/solver";

type Addr = `0x${string}`;
const DAY = 86_400n;

export interface PlanInvoice {
  id: `0x${string}`;
  seller: Addr;
  debtor: Addr;
  outstanding: bigint;
  dueTs: bigint;
  /** Undefined while the debtor has not accepted it. */
  acceptedAt?: bigint;
  /** Whether its debtor is rated, so it backs Pim credit (default true). */
  collateral?: boolean;
}

export interface PlanInput {
  members: Addr[];
  invoices: PlanInvoice[];
  cutoff: bigint;
  rules: { eligibilityDelay: bigint; ltvBps: number; creditCap: bigint };
  budgets: Partial<Record<Addr, bigint>>;
  /** Principal + fee each member owes the vault before this round. */
  owed?: Partial<Record<Addr, bigint>>;
  /** Principal alone. */
  principal?: Partial<Record<Addr, bigint>>;
  /** Whether the solver may use Pim credit in this round. */
  credit: boolean;
}

const lower = (a: string) => a.toLowerCase() as Addr;

export function planRound(input: PlanInput) {
  const { rules } = input;
  const get = (m: Partial<Record<Addr, bigint>> | undefined, a: string) => {
    if (!m) return 0n;
    for (const [k, v] of Object.entries(m)) if (k.toLowerCase() === a.toLowerCase()) return v as bigint;
    return 0n;
  };
  const receivable = new Map<Addr, bigint>();
  for (const inv of input.invoices) {
    if (inv.acceptedAt === undefined || inv.acceptedAt === 0n || inv.collateral === false) continue;
    receivable.set(lower(inv.seller), (receivable.get(lower(inv.seller)) ?? 0n) + inv.outstanding);
  }
  const limit = (rec: bigint) => {
    const byLtv = (rec * BigInt(rules.ltvBps)) / 10_000n;
    return byLtv < rules.creditCap ? byLtv : rules.creditCap;
  };
  const line = (m: string, sold: bigint) => {
    const rec = receivable.get(lower(m)) ?? 0n;
    const l = limit(rec > sold ? rec - sold : 0n);
    const o = get(input.owed, m);
    return l > o ? l - o : 0n;
  };
  const eligible = input.invoices.filter(
    (i) =>
      i.acceptedAt !== undefined &&
      i.acceptedAt !== 0n &&
      i.acceptedAt + rules.eligibilityDelay <= input.cutoff &&
      i.dueTs <= input.cutoff &&
      i.outstanding > 0n,
  );
  return solveRound({
    members: input.members,
    invoices: eligible.map((i) => ({
      id: i.id,
      debtor: i.debtor,
      seller: i.seller,
      outstanding: i.outstanding,
      daysOverdue: Number((input.cutoff - i.dueTs) / DAY),
      collateral: i.collateral !== false,
    })),
    budgets: Object.fromEntries(input.members.map((m) => [m, get(input.budgets, m)]).filter(([, v]) => (v as bigint) > 0n)),
    ...(input.credit
      ? {
          credit: Object.fromEntries(input.members.map((m) => [m, line(m, 0n)])),
          creditAfterSold: (m: string, sold: bigint) => line(m, sold),
          loans: Object.fromEntries(input.members.map((m) => [m, get(input.principal, m)])),
          limitAfterSold: (m: string, sold: bigint) => {
            const rec = receivable.get(lower(m)) ?? 0n;
            return limit(rec > sold ? rec - sold : 0n);
          },
        }
      : {}),
  });
}
