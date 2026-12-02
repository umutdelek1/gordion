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

## Deploy to Fuji

Needs [Foundry](https://getfoundry.sh) and a **fresh** key that only ever holds Fuji test AVAX
(faucet: https://build.avax.network/console/primary-network/faucet).

```sh
cp ../.env.example ../.env          # put the Fuji-only key in PRIVATE_KEY; never commit .env
set -a; source ../.env; set +a
forge script script/Deploy.s.sol --rpc-url fuji --broadcast --verify \
  --verifier-url https://api.routescan.io/v2/network/testnet/evm/43113/etherscan --etherscan-api-key verifyContract
```

The script deploys `GordionTestToken` (tEUR), `PimVault` and `Gordion`, wires the vault to Gordion, deposits
`PIM_SEED` test liquidity into the vault, and writes the addresses to `deployments/43113.json`. The deploy
transactions are in `broadcast/Deploy.s.sol/43113/run-latest.json` (README section 3 and `hackathon.json` need them).
