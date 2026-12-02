# @gordion/solver

Plans one Gordion round: which invoices to set off and by how much. No dependencies; the same code runs in Node and
in the browser (the audit page re-runs it).

**Goal.** Close the most debt; among equal closings, close older invoices first; among those, use members' own cash
before Pim credit. Every member must cover what it pays in (own budget + Pim credit line), and all draws together
must fit in the Pim vault's liquidity.

**Model.** A min-cost circulation over members, a round-vault node and a Pim node: invoice edges debtor → seller
(cost −(10,000 + days overdue) per cent), own cash vault → member (cost 0), Pim credit Pim → member (cost +1), vault
liquidity vault → Pim, payouts member → vault.

**Algorithm.** Saturate every invoice, then route the resulting imbalance from surplus to deficit members along
successive shortest paths (Bellman-Ford). Pushing flow back over an invoice means closing less of it. All amounts
are whole cents, so the plan is integral and Σ net = 0 holds exactly.

```ts
import { solveRound } from "@gordion/solver";

const plan = solveRound({ members, invoices, budgets, credit, pimLiquidity });
// plan.legs   -> Gordion.settle(clusterId, roundId, legs): strictly ascending invoice ids
// plan.draw   -> Pim credit each member uses (the contract derives the same numbers)
// plan.closed, plan.cashIn, plan.pimUsed
```

## Tests

```bash
node --test "test/**/*.test.ts"   # Node >= 22.18
```

- Hand-checkable rounds: two-way debts, a loop of three, an open chain closed by cash or by Pim credit, the vault
  liquidity cap, age preference, sub-cent budgets, input order and address case, the leg limit, bad input.
- 600 random rounds: every rule the contract enforces, order independence, credit never closes less, and an
  independent optimality certificate (Floyd-Warshall finds no improving cycle in the plan's residual graph).
- 400 tiny rounds against brute force over every integer plan.
