# Slither: results and triage

Run on 5 Dec 2026 with Slither 0.11.6, solc 0.8.28 (optimizer 200 runs, EVM shanghai, as in `foundry.toml`), on
`contracts/src` with `lib/`, `test/` and `script/` filtered out, informational and optimization detectors excluded:

```bash
cd contracts
slither . --filter-paths "lib/|test/|script/" --exclude-informational --exclude-optimization
```

Result: 23 contracts, 76 detectors, **13 results, none of them a vulnerability we could reproduce**. The same session ran
`forge test`: 49 of 49 tests passed.

| # | Detector | Where | What Slither says | Triage |
|---|---|---|---|---|
| 1 | reentrancy (balance) | `Gordion.settle`, the Pim loan | The token balance is read before `pim.lend` and compared after it | Intended: the loan must actually arrive, so the contract trusts its own balance rather than the vault. `settle` is `nonReentrant`, and every function that moves tokens shares that lock, so a vault cannot re-enter to move funds; it could only send tokens to Gordion, which is the same as lending them. |
| 2 | reentrancy (state after call) | `Gordion.settle` | `activeRound`, `phase` and the round totals are written after `pim.lend` | The vault is the one bound to the cluster at creation. The functions Slither lists as cross-function paths do not move tokens; `openRound` needs the operator, `abortRound` needs the operator before the settle deadline, and `settle` only runs before that deadline. Known limit: an operator that deployed a malicious vault could abort its own round from inside `lend`; `settle` then marks the round settled with the legs it applied, so balances stay consistent. |
| 3 | reentrancy (event after call) | `Gordion.createCluster` | `ClusterCreated` is emitted after `pim.bindCluster` | Event order only; state is written before the call. |
| 4–5 | uninitialized local | `_settleMember` (`fee`), `_applyLegs` (`prev`) | Locals declared without a value | Intended zero start values (no fee unless the member draws; the first leg has no previous id). |
| 6 | missing zero check | `PimVault.setBorrower` | The borrower address is not checked against zero | Deployer-only, set once. A zero value would leave the vault without a borrower and the call could simply be repeated, since the once-only check tests for a non-zero borrower. Not changed on the deployed contract. |
| 7–13 | block timestamp | `acceptInvoice`, `vetoInvoice`, `reduceInvoice`, `deposit`, `creditLimit`, `settle`, `abortRound` | Comparisons use `block.timestamp` | By design: the veto window, funding window and settle deadline are measured in seconds; a validator's few seconds of drift cannot move money, only shift a window's edge. |

Earlier, two independent agent reviews (README section 8.1) found and fixed five money-moving issues; Slither found
nothing new on top of them.
