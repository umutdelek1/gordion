# Gordion contract spec (hackathon build)

Short reference for the Solidity contracts and their tests. Amounts are 6-decimal token units; every invoice amount
and leg is a whole cent (10,000 units).

## Roles and objects

- **Cluster:** one settlement token (plain ERC-20, fixed at creation), an operator, a solver address, an eligibility
  delay (≥ 15 s), and the hash of the framework agreement members sign when they join.
- **Member:** admin key (rotates the ops key), ops key (creates/accepts invoices, deposits), fixed payout address.
- **Invoice:** id = keccak256(seller, normalized invoice number), so a seller cannot squat another seller's id.
  States: Created → Accepted (→ Vetoed inside the eligibility delay). Outstanding decreases with each settled leg.
- **Round:** Funding → Settled or Aborted. Budgets are deposited during Funding; `settle` runs after the funding
  deadline and before the settle deadline; `claim` pays each member once.
- **Pim vault:** ERC-4626 over the cluster token, bound to exactly one cluster (`bindCluster`), which only the vault's
  deployer can create. Credit limit per member = min(LTV × collateral, cap), where collateral = accepted receivables
  outstanding, minus those still inside the debtor's veto window, minus what this settle collects from them (`sold`);
  credit line = limit − owed (`creditLineAfter`); LTV ≤ 90%. A member with a loan that sells receivables or draws in
  a settle must keep principal ≤ creditLimit(sold) + payout. Draws happen inside `settle`, and Gordion checks its own balance
  that the loan arrived. Repayment is taken from the member's later *settled* payouts before anything else; refunds
  of aborted rounds are the member's own cash. There is no write-off path for bad debt (prototype limit).

## Settle invariants

For legs (invoiceId, x), strictly ascending by invoiceId:

- each invoice belongs to the cluster, is Accepted, past the eligibility delay at the round cutoff, and due;
- 0 < x ≤ outstanding, x a whole cent; debtor and seller come from storage;
- per member: net = Σ received − Σ paid; payIn = max(−net, 0) ≤ budget + creditLine;
- draw = max(0, −net − budget); payout = budget + net + draw ≥ 0;
- Σ net = 0; the round vault ends at 0 after all claims;
- Σ draw = pimUsed, and Gordion's token balance rises by exactly pimUsed when the vault lends (`PimShortfall`).

The off-chain solver (`packages/solver`) applies the same draw rule, so draws are never passed in.

## Attack → test → error

One directed Foundry test per row: `contracts/test/Attacks.t.sol`, `test_NN_*` (NN = row number). Every rejected call is
checked by error selector, and the relevant state is compared before and after.

| # | Attack | Error |
|---|---|---|
| 1 | Claim another member's payout | `WrongPayoutAccount` |
| 2 | Claim twice | `AlreadyClaimed` |
| 3 | Settle over budget (no credit) | `BudgetDeficit` |
| 4 | Same invoice twice in one settle | `LegsNotSorted` |
| 5 | Settle a round twice | `WrongPhase` |
| 6 | Invoice of another cluster | `WrongCluster` |
| 7 | Abort a settled round | `WrongPhase` |
| 8 | x above the outstanding amount | `ExceedsOutstanding` |
| 9 | Draw more than the credit line | `CreditExceeded` |
| 10 | Fake debt from a stolen ops key | `NotYetEligible`; veto after delay → `DeadlinePassed`; rotated key → `Unauthorized` |
| 11 | Invoice not yet due | `NotDue` |
| 12 | Same invoice number registered twice | `DuplicateInvoice` |
| 13 | Create an invoice as another seller | `Unauthorized` |
| 14 | Invoice to oneself | `SelfInvoice` |
| 15 | Settle by anyone but the solver | `NotSolver` |
| 16 | Deposit a token other than the cluster's / fee-on-transfer | budget = actual balance increase; wrong token → `UnsupportedToken` |
| 17 | x that is not a whole cent | `NotCentMultiple` |
| 18 | Reduce an invoice during a round | `RoundAlreadyActive` |
| 19 | Borrower takes its payout while a Pim loan is open | payout goes to the vault first (repayment), remainder to the member |
| 20 | LP withdraws liquidity that is lent out | limited by ERC-4626 `maxWithdraw` (idle assets only) |

## Review findings → test → error

From the independent review after the first deployment; `contracts/test/Security.t.sol`, `test_F*`.

| # | Attack | Error |
|---|---|---|
| F1 | Open a cluster on someone else's vault, or a second cluster on a vault | `UnsupportedToken`, `AlreadyBound` |
| F1 | Cluster with a fake vault that "lends" nothing, paid from other clusters' money | `PimShortfall` |
| F2 | Draw credit against receivables the same settle collects | `BudgetDeficit` / `CreditExceeded` |
| F3 | Accept a fake invoice during funding to inflate a member's credit | no credit until the veto window ends |
| F4 | Reduce the invoice that backs an open loan | `CreditExceeded` |
| F6 | Refund of an aborted round used to repay a loan | refund paid in full to the member |
| — | Call the vault's `lend`, `onRepay`, `bindCluster` from anywhere but Gordion | `NotBorrower` |
| N1 | A later settle nets away a borrower's collateral (with cash, or in a cash-free cycle) | `CreditExceeded` unless receivables left + payout cover the principal |
| N2 | LTV high enough that the fee pushes a loan over its collateral | LTV above 90% → `InvalidParam` |
| N4 | Reducing a young invoice understates collateral | young bucket reduced too |
| N5 | LPs deposit before the vault's borrower is set | `BorrowerNotSet` |
| N7 | Eligibility delay so large that accepts overflow | above 30 days → `InvalidParam` |

Also: `test/Fuzz.t.sol` (any three-firm loop and budgets: a settle either reverts and changes nothing, or pays out
every euro deposited and leaves Gordion empty) and `test/DemoParity.t.sol` (the landing page's story, from
`test/fixtures/demo-story.json`, settles on the contract with the same amounts, and round 3 repays the Pim loan).
