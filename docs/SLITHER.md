# Slither: results and triage

Run on 5 Dec 2026 on the v5 contracts (the ones deployed on Fuji) with Slither 0.11.6, solc 0.8.28 (optimizer 200
runs, EVM shanghai, as in `foundry.toml`), on `contracts/src` with `lib/`, `test/` and `script/` filtered out,
informational and optimization detectors excluded:

```bash
cd contracts
slither . --filter-paths "lib/|test/|script/" --exclude-informational --exclude-optimization
```

Result: 23 contracts, 76 detectors, **19 results, none of them a vulnerability we could reproduce**. The same session ran
`forge test`: 67 of 67 tests passed.

| # | Detector | Where | What Slither says | Triage |
|---|---|---|---|---|
| 1 | reentrancy (balance) | `Gordion.settle`, the Pim loan | The token balance is read before `pim.lend` and compared after it | Intended: the loan must actually arrive, so the contract trusts its own balance rather than the vault. `settle` is `nonReentrant`, and every function that moves tokens shares that lock, so a vault cannot re-enter to move funds; it could only send tokens to Gordion, which is the same as lending them. |
| 2 | reentrancy (state after call) | `Gordion.settle` | `activeRound`, `phase` and the round totals are written after `pim.lend` | The vault is the one bound to the cluster at creation. The functions Slither lists as cross-function paths do not move tokens; `openRound` needs the operator, `abortRound` needs the operator before the settle deadline, and `settle` only runs before that deadline. Known limit: an operator that deployed a malicious vault could abort its own round from inside `lend`; `settle` then marks the round settled with the legs it applied, so balances stay consistent. |
| 3 | reentrancy (state after call) | `Gordion._repay` | `l.writtenOff` is lowered after `pim.onRepay` | New in v5. Both callers (`claim` and `repayLoan`) are `nonReentrant`. `onRepay` in `PimVault` only updates its books (`totalLent`, `lossReserve`) and makes no call. The cross-function paths Slither lists are a view (`creditLineAfter`) and `reduceInvoice`, which only the seller's ops key can call, not the vault. A vault re-entering here could at most read the written-off amount before it is lowered. |
| 4 | reentrancy (event after call) | `Gordion.createCluster` | `ClusterCreated` is emitted after `pim.bindCluster` | Event order only; state is written before the call. |
| 5–6 | uninitialized local | `_settleMember` (`fee`), `_applyLegs` (`prev`) | Locals declared without a value | Intended zero start values (no fee unless the member draws; the opening leg has no previous id). |
| 7 | missing zero check | `PimVault.setBorrower` | The borrower address is not checked against zero | Deployer-only, set once. A zero value would leave the vault without a borrower and the call could simply be repeated, since the once-only check tests for a non-zero borrower. Not changed on the deployed contract. |
| 8–16 | block timestamp | `Gordion`: `setPayout`, `acceptInvoice`, `vetoInvoice`, `reduceInvoice`, `deposit`, `creditLimit`, `settle`, `abortRound`, `writeOff` | Comparisons use `block.timestamp` | By design: the veto window, funding window, settle deadline, the 90-day loan term and the payout signature's expiry are measured in seconds; a validator's few seconds of drift cannot move money, only shift a window's edge. |
| 17–19 | block timestamp | `PimVault`: `maxWithdraw`, `maxRedeem`, `_update` | Comparisons use `block.timestamp` | The 7-day LP lock. A few seconds of drift only moves the moment a deposit unlocks. |

Earlier, three independent agent reviews (README section 8.1) found and fixed the money-moving issues listed there;
Slither found nothing new on top of them.
