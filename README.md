# Gordion

**Gordion lets supply-chain firms settle the invoices they owe each other with the least cash, in one Avalanche transaction; where a debt chain cannot close without money, the Pim vault lends just enough against the borrower's accepted receivables.**

<!-- Optional: a logo or a hero screenshot. Put images in docs/assets/. -->
<!-- ![Screenshot](docs/assets/hero.png) -->

---

## 1. At a glance

<!-- The jury reads this table first. Every row is required unless it says optional. Use full URLs. -->

| | |
|---|---|
| **Event** | DeFi Hackathon · 4Vision × Team1 Türkiye · 2–5 Dec 2026 · Arkhaus İstanbul |
| **Challenge / track** | Payments & Stablecoins (main); Lending & Yield and Real-World Assets (Pim vault: credit against accepted invoices) |
| **Short description** | Firms in a supply chain owe each other at the same time, and each invoice waits for its own cash although much of that debt runs in loops and chains. Gordion finds the set-off that closes the most debt with the least cash and settles it atomically on Avalanche: every leg closes or none does. The Pim vault (ERC-4626) supplies the missing link of a chain, backed by the borrower's accepted receivables, and is repaid from the borrower's next payouts. |
| **Repository** | https://github.com/umutdelek1/gordion |
| **Live demo** | TODO: URL of the deployed frontend that talks to your contracts (required; Vercel or similar, not localhost, not a tunnel) |
| **Demo video** | TODO: 2.5 minutes at most (YouTube, Loom, Drive with public access) |
| **Pitch deck** | TODO: link with public access, or "N/A" (optional) |
| **Network** | Avalanche Fuji (43113) |
| **L1 bonus claimed** | TODO: Yes / No. If yes, fill in section 3.3 |
| **Tech stack** | Solidity 0.8.28, Foundry, OpenZeppelin Contracts 5.4 (ERC-4626), TypeScript solver; frontend in progress |
| **Team** | [Umut Delek](#14-team) (solo) |
| **Status** | In progress: contracts and tests done; solver, Fuji deployment and frontend in progress |

## 2. Event partner technologies

<!--
Avalanche is the partner of this event, and Avalanche Integration is 20% of
the score. Describe the feature that relies on it, not just "we deployed on
Avalanche". A project that would work the same on any EVM chain scores in the
middle; that is fine if it is true. DT Cloud and Boundless support the event;
list them if you used them.
-->

**Partner(s) of this event:** Avalanche (main). DT Cloud and Boundless (supporters).

**Did you use the partner's products?** TODO: Yes / No. If no, one line on why.

**What Avalanche does in this product:** TODO: the feature that relies on it.

**What you would lose on another EVM chain:** TODO: one or two concrete points, or "Nothing specific; we chose it because …".

| Partner | Product | What it does in your project | How central is it? |
|---|---|---|---|
| Avalanche | TODO: e.g. C-Chain, own L1, ICM, ICTT, Builder Console, Avalanche MCP | TODO: the feature that relies on it | TODO: Core (the project does not work without it) / Supporting / Minor |
| TODO | TODO | TODO | TODO |

**Bonus tasks attempted:** TODO: "L1 bonus" (details in section 3.3), or "None".

## 3. Onchain deployments

<!--
Every contract the product uses and every transaction the demo shows, also
listed in hackathon.json. scripts/check-submission.mjs checks each address for
code, each deploy transaction for its date, each demo transaction for success,
and the explorer for verified source. If your project deploys nothing, write
"N/A" and one line on why (expect a low Avalanche Integration score).
-->

### 3.1 Contracts

| Network | Contract / purpose | Address | Explorer link | Verified source |
|---|---|---|---|---|
| Avalanche Fuji | `Gordion`: clusters, invoices, rounds, atomic settle with Pim draws, claims | `0x19B74a906cf7aB7f670F9B7764645d970c47Fd74` | [Snowtrace](https://testnet.snowtrace.io/address/0x19B74a906cf7aB7f670F9B7764645d970c47Fd74) · [deploy tx](https://testnet.snowtrace.io/tx/0x77753b7639394788bbaa45dfb35531aa40b4c22d7cee50b7724714056b35b9d7) | Yes |
| Avalanche Fuji | `PimVault`: ERC-4626 liquidity vault, Gordion is its only borrower | `0x720CD106f729E2499fcceE542249F892cB2F9E47` | [Snowtrace](https://testnet.snowtrace.io/address/0x720CD106f729E2499fcceE542249F892cB2F9E47) · [deploy tx](https://testnet.snowtrace.io/tx/0xc3b0d17f70196deccabc5ab9f0ad41ac1c86aa7d5ce3a120899a8ebfa6d927ec) | Yes |
| Avalanche Fuji | `GordionTestToken` (tEUR): 6-decimal test settlement token | `0xC3040e2909b2f3C64C019281018C4B08c5938a5B` | [Snowtrace](https://testnet.snowtrace.io/address/0xC3040e2909b2f3C64C019281018C4B08c5938a5B) · [deploy tx](https://testnet.snowtrace.io/tx/0x4e8577e96a30ad3254d3400e63a5748565fb99c3180be670595a73f2c7032ddd) | Yes |

### 3.2 Transactions the demo shows

| What happens | Network | Explorer link |
|---|---|---|
| Pim vault wired to Gordion as its only borrower | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0x72207a6eea1132a7ef12992a5fbc6458e65c4d038c9848cf75485663bf6f8d65) |
| Anchor liquidity: 1,000,000 tEUR deposited into the Pim vault | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0xb94fa70151063c05b54237922ccf532308ece8342dba4a0a0f704458bcf5f385) |

### 3.3 Own Avalanche L1

<!-- Only if you claim the L1 bonus. Otherwise write "N/A: we run on C-Chain." -->

| | |
|---|---|
| **Name / chain ID** | TODO |
| **RPC URL** | TODO: must stay reachable through judging |
| **Explorer** | TODO |
| **Gas token, validators, allowlists** | TODO |
| **Why not C-Chain** | TODO: the technical reason (own gas token, permissioned access, compliance, fee model, custom VM) |

## 4. Built at the event

<!--
The project starts at kickoff (2 Dec 2026, 19:00 Istanbul). Code written
before kickoff and existing projects are not accepted; the oldest project
commit and every deployment must be after kickoff, and the judge tool checks.
An idea you had earlier is fine. Open-source libraries, frameworks and
starter kits are fine; list them. AI use is unlimited; say how you used it.
-->

- **First commit of the project:** 2 Dec 2026, 22:08 (UTC+3), commit `96e6d8f`, after kickoff. The commits before it are the template's.
- **Open-source libraries / starter kits:** [OpenZeppelin Contracts v5.4.0](https://github.com/OpenZeppelin/openzeppelin-contracts) (ERC-20, ERC-4626, SafeERC20, SafeCast, ECDSA, ReentrancyGuard), [forge-std v1.17.0](https://github.com/foundry-rs/forge-std), [Foundry](https://getfoundry.sh).
- **How you used AI:** Claude (Anthropic) for research (market data, regulation, competitors), product decisions, writing the contracts and tests, the solver and the docs, with the team reviewing and deciding.

---

## 5. Problem

TODO: Who has this problem, how they deal with it today, and why that is not good enough. Concrete beats general: one real scenario is better than three abstract claims.

## 6. Solution

TODO: What you built and how it solves the problem. Describe the user's path through the product step by step.

1. TODO: The user does …
2. TODO: The contract / system does …
3. TODO: The result is …

**What makes it different:** TODO: one or two points that set this apart from existing protocols.

**Business model:** TODO: who pays, for what, how much.

## 7. Demo

<!-- Screenshots or GIFs of the real product. Put the files in docs/assets/. -->

TODO: Screenshots of the key screens.

<!-- ![Main screen](docs/assets/screenshot-1.png) -->

**How to try it:** TODO: "do X - see Y" steps a judge can finish in under two minutes, plus any test wallet, faucet link or sample input they need. Never put real secrets or private keys here.

## 8. Architecture

<!--
Edit the diagram below (GitHub renders Mermaid). Show the real components
and the real data flow: frontend, wallet, contracts, oracles, backend or
indexer, AI model calls, other protocols.
-->

```mermaid
flowchart LR
    User([User]) --> Frontend[TODO: Frontend]
    Frontend --> Wallet[TODO: Wallet]
    Wallet --> Contracts[(TODO: Contracts on Fuji / L1)]
    Contracts --> Oracle[TODO: Oracle / price feed]
    Frontend --> Backend[TODO: Backend / indexer, if any]
```

**Components**

| Component | Responsibility | Tech |
|---|---|---|
| TODO | TODO | TODO |

**Key flows:** TODO: walk through the most important transaction end to end, e.g. "When the user deposits, the vault reads the price from X, mints shares and …"

**Design decisions:** TODO: the two or three choices that shaped the system and why you made them.

### 8.1 Security and risks

<!--
Technical Execution & Security is 25% of the score. For each risk: does it
apply, how is it handled, which test covers it. "N/A" plus a reason is a
valid answer; an empty row is not.
-->

| Risk | Applies? | How it is handled | Test |
|---|---|---|---|
| Reentrancy | TODO | TODO | TODO |
| Oracle manipulation / stale prices | TODO | TODO | TODO |
| Liquidation / insolvency / bad debt | TODO | TODO | TODO |
| Access control (admin, upgrade, pause) | TODO | TODO | TODO |
| Decimals and rounding | TODO | TODO | TODO |
| Front-running / MEV | TODO | TODO | TODO |
| First-depositor / share inflation (vaults) | TODO | TODO | TODO |

**Static analysis:** TODO: e.g. `slither .` results, or "Not run".

## 9. Tech stack

| Layer | Technology | Why this choice |
|---|---|---|
| Contracts | TODO: e.g. Solidity, Foundry, OpenZeppelin | TODO |
| Frontend | TODO | TODO |
| Backend / indexing | TODO | TODO |
| Oracles / data | TODO | TODO |
| AI / ML | TODO: model, provider, framework, or "N/A" | TODO |
| Blockchain | TODO: network, language, tooling | TODO |

## 10. AI and agents

<!-- If your project has no AI component, write "N/A". -->

- **Model(s) and provider:** TODO
- **What the AI decides on its own:** TODO: which decisions the agent takes without a human, and which still need one.
- **Tools / onchain actions available to the agent:** TODO, with their limits (spending caps, allowlists, session keys).
- **Agent loop:** TODO: how it observes, decides and acts, and how often.
- **Guardrails:** TODO: limits, validations, human approval steps, what happens when the model is wrong.

## 11. Getting started

<!--
Never put real API keys, private keys, seed phrases or passwords anywhere in
this repo. Name the services someone needs an account for; they bring their own.
-->

**Prerequisites:** TODO: runtimes and versions (e.g. Node.js 22+, Foundry), and a wallet with Fuji test AVAX from https://build.avax.network/console/primary-network/faucet.

```bash
git clone TODO: your repo URL
cd TODO: repo folder
cp .env.example .env   # then add your own keys
TODO: install command
TODO: run command
```

**Environment variables:** variable names and what they are for. Values stay in your own `.env`, which is never committed.

| Variable | Required | What it is for |
|---|---|---|
| `FUJI_RPC_URL` | Yes | Fuji RPC endpoint |
| `PRIVATE_KEY` | Only to deploy | Fuji-only deployer key |
| TODO | Yes / No | TODO |

**Tests:** TODO: how to run them and what they cover, e.g. `forge test` → every function that moves funds.

## 12. Project structure

```text
TODO: a short tree of the important folders and files, e.g.
.
├── contracts/      Solidity contracts, tests and deploy scripts
├── app/            frontend
├── hackathon.json  facts for the jury and the judge tool
└── docs/           diagrams and screenshots
```

## 13. What works, what does not

<!-- We want a real, live product. Mock data only for a feature that cannot run live yet, and always declared here and in hackathon.json → mocked. Claiming mocked parts as real costs more than declaring them. -->

| Feature | Status | Notes |
|---|---|---|
| TODO | ✅ Working / 🟡 Partial / 🧪 Mocked / ❌ Not started | TODO |

**Known limitations:** TODO

**Next steps:** TODO: what you would build in the next 3 months, and what you need for it.

## 14. Team

| Name | Role in this project | GitHub | Contact (X / LinkedIn) |
|---|---|---|---|
| Umut Delek | Founder: product, engineering, pitch | [@umutdelek1](https://github.com/umutdelek1) | [X](https://x.com/1umutdelek) · [LinkedIn](https://www.linkedin.com/in/umut-delek-09a391441) |

**After the hackathon:** TODO: will you keep building, and how much time can the team give it?

## 15. Anything else

<!--
Free space. Anything the jury should know that did not fit above: user
interviews, research, market size, extra demos, lessons learned, answers to
the questions judges usually ask (HACKATHON.md, Procedure step 6). Use
whatever format you like, or delete the section.
-->

TODO: or delete this section.

## 16. License

TODO: e.g. MIT, see [LICENSE](LICENSE). The template ships with MIT; change it if you need to.

---

<sub>Built at the DeFi Hackathon by 4Vision × Team1 Türkiye. Started from the DeFi Hackathon template, based on the <a href="https://github.com/Team1-Turkiye/hackathon-template">Team1 Türkiye hackathon template</a>.</sub>
