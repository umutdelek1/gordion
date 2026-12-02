# contracts/

Foundry project for Gordion.

| Contract | Role |
|---|---|
| `src/Gordion.sol` | Clusters, members (each admin signs the framework agreement when joining), invoices, rounds, atomic `settle` with Pim draws, claims that repay open loans first |
| `src/PimVault.sol` | ERC-4626 vault of the settlement token; Gordion is the only borrower; withdrawals limited to idle assets; fees raise the share price |
| `src/GordionTestToken.sol` | 6-decimal test token for the Fuji sandbox (Gordion accepts any plain 6-decimal ERC-20) |

```sh
git submodule update --init --recursive   # forge-std v1.17.0, OpenZeppelin Contracts v5.4.0
forge build
forge test -vvv
```

Tests: `test/Pim.t.sol` (a chain that cannot close without cash closes with one Pim draw; the borrower's later payout
repays the vault with the fee) and `test/Attacks.t.sol` (one directed test per row of the attack matrix in
[`docs/SPEC.md`](../docs/SPEC.md)). EVM target is `shanghai`.
