# Gordion

**Gordion lets supply-chain firms settle the invoices they owe each other in one Avalanche transaction, netting the debt that runs in loops and paying only the rest in cash; where a debt chain cannot close without money, the Pim vault lends just enough against the borrower's accepted receivables.**

![Gordion landing page](docs/assets/landing.png)

---

## 1. At a glance

<!-- The jury reads this table first. Every row is required unless it says optional. Use full URLs. -->

| | |
|---|---|
| **Event** | DeFi Hackathon · 4Vision × Team1 Türkiye · 2–5 Dec 2026 · Arkhaus İstanbul |
| **Challenge / track** | Payments & Stablecoins (main); Lending & Yield and Real-World Assets (Pim vault: credit against accepted invoices) |
| **Short description** | Firms in a supply chain owe each other at the same time, and each invoice waits for its own cash although much of that debt runs in loops and chains. Gordion finds the set-off that closes the most debt, using cash only where loops do not close, and settles it atomically on Avalanche: every leg closes or none does. The Pim vault (ERC-4626) supplies the missing link of a chain, backed by the borrower's accepted receivables, and is repaid from the borrower's next payouts. |
| **Repository** | https://github.com/umutdelek1/gordion |
| **Live demo** | https://gordion-avalanche.vercel.app: [try it live](https://gordion-avalanche.vercel.app/play) (run your own cluster on Fuji, no wallet), [audit](https://gordion-avalanche.vercel.app/audit), [Pim vault](https://gordion-avalanche.vercel.app/vault), [sandbox](https://gordion-avalanche.vercel.app/sandbox) |
| **Demo video** | TODO: 2.5 minutes at most (YouTube, Loom, Drive with public access) |
| **Pitch deck** | https://claude.ai/artifact/CWHwmvZy3mbi5Lpe9dLLWW |
| **Network** | Avalanche Fuji (43113) |
| **L1 bonus claimed** | No |
| **Tech stack** | Solidity 0.8.28, Foundry, OpenZeppelin Contracts 5.4 (ERC-4626), TypeScript solver, Next.js 15 + viem |
| **Team** | [Umut Delek](#14-team) (solo) |
| **Status** | Working on Fuji (contracts v5, 5 Dec): three contracts deployed and source-verified; a scripted demo run (54 transactions) and a live-page run (63 transactions) each settled three rounds; anyone can run a cluster of their own from the [live page](https://gordion-avalanche.vercel.app/play). 67 contract tests and 16 solver tests run in CI; three rounds of security review by independent AI agents (no external audit yet). Mocked, and declared in section 13: the fictional firms, the tEUR test token, the browser-held test keys and the gas server, and the scripted demo run's firms |

## 2. Event partner technologies

<!--
Avalanche is the partner of this event, and Avalanche Integration is 20% of
the score. Describe the feature that relies on it, not just "we deployed on
Avalanche". A project that would work the same on any EVM chain scores in the
middle; that is fine if it is true. DT Cloud and Boundless support the event;
list them if you used them.
-->

**Partner(s) of this event:** Avalanche (main). DT Cloud and Boundless (supporters).

**Did you use the partner's products?** Yes: Avalanche C-Chain (Fuji). DT Cloud and Boundless: not used.

**What Avalanche does in this product:** the whole set-off of a round is one C-Chain transaction. `settle` checks every
invoice, every member's budget and credit line, takes the Pim loan from the vault and books it, or reverts as a whole;
nobody, the operator included, can move a member's money any other way (the operator's one lever is writing off a Pim loan still open 90 days after it was drawn). Fast finality means firms see their round
closed seconds after the solver submits it, and fees are negligible (the 54 transactions of the demo run cost a
fraction of a cent of test AVAX), so a round per day for small firms is affordable.

**What you would lose on another EVM chain:** the contracts are plain Solidity and would run on any EVM chain; we chose
Avalanche for three reasons. Circle issues EURC (MiCA-regulated) and USDC natively on Avalanche C-Chain, the settlement
tokens a European pilot would use. Finality is fast and fees are low, which matters when many firms wait on one settle.
And Avalanche L1s give a path to a permissioned consortium chain that only members can use and only its validators
can sync: designed in [`docs/L1.md`](docs/L1.md) with a checked genesis in [`l1/`](l1); the subnet and chain are
created on Fuji's P-Chain, but no node runs it yet (section 13).

| Partner | Product | What it does in your project | How central is it? |
|---|---|---|---|
| Avalanche | C-Chain (Fuji testnet) | Hosts `Gordion` and `PimVault`; every round is one atomic `settle` transaction | Core |
| Avalanche | Circle EURC / USDC on C-Chain | The settlement token is a contract parameter (any plain 6-decimal ERC-20); the demo uses the tEUR test token, a pilot would use EURC | Supporting |
| Avalanche | Snowtrace / Routescan verification, Builder Console faucet | Verified sources; test AVAX for the demo accounts | Minor |
| Avalanche | Avalanche L1 (Subnet-EVM allow lists, native minter, Warp; ICTT for EURC) | Consortium chain: only enabled member keys transact, only validators sync it, gas minted by the operator | Designed; subnet and chain created on Fuji's P-Chain, no node yet ([`docs/L1.md`](docs/L1.md)) |

**Bonus tasks attempted:** Own Avalanche L1, started and not completed: the subnet and the `gordion` chain were created on
Fuji's P-Chain on 5 Dec (twice), but the managed node service failed both times, so no chain was converted to an L1 (section 3.3);
we do not claim the bonus.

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
| Avalanche Fuji | `Gordion`: clusters, invoices, rounds, atomic settle with Pim draws, claims | `0xd28D069730a12A253312e9b6C347328A657c7216` | [Snowtrace](https://testnet.snowtrace.io/address/0xd28D069730a12A253312e9b6C347328A657c7216) · [deploy tx](https://testnet.snowtrace.io/tx/0x4ed9012823ed63443ef75fd10128e97cb8c6283c3b20fcf33a956d74e4a11b69) | Yes |
| Avalanche Fuji | `PimVault`: ERC-4626 liquidity vault, Gordion is its only borrower | `0x80bcC824A2557D9895ea4766b79e6FD6B778CB58` | [Snowtrace](https://testnet.snowtrace.io/address/0x80bcC824A2557D9895ea4766b79e6FD6B778CB58) · [deploy tx](https://testnet.snowtrace.io/tx/0xe0a119e0af3f9df6d098bc493c1bab933e179061724a3cd1de1cd6e619beffcd) | Yes |
| Avalanche Fuji | `GordionTestToken` (tEUR): 6-decimal test settlement token | `0xda0e4723e31679daAA8d15569Cab31c78114fa42` | [Snowtrace](https://testnet.snowtrace.io/address/0xda0e4723e31679daAA8d15569Cab31c78114fa42) · [deploy tx](https://testnet.snowtrace.io/tx/0x1921c041d0e5c5168df905d8713a9a547824aeb1502810023bf0673d804fdbfb) | Yes |

### 3.2 Transactions the demo shows

Simulation on the tEUR test token: the six companies and their invoices are fictional; the transactions are real.
The firms are named after the craft word of their own step, so the names tell the chain: Öreke İplik (yarn; öreke is
the distaff), Çözgü Dokuma (weaving; çözgü is the warp), Kökboya Boyahanesi (dyeing; madder), Teyel Konfeksiyon
(garments; the basting stitch), Bohça Ambalaj (packaging; the wrapping cloth) and Arasta Mağazaları (retail; a row of
bazaar shops). Each name was checked against Turkish company listings to avoid real firms in the same trade.
All 54 transactions of the v5 demo run (5 Dec), with blocks, are in [`contracts/demo/fuji-run.json`](contracts/demo/fuji-run.json)
and on the [audit page](https://gordion-avalanche.vercel.app/audit).

| What happens | Network | Explorer link |
|---|---|---|
| Pim vault wired to Gordion as its only borrower | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0x56d0354a0a3a99bd4823263252874388eeee4eb5b2b8e64cb72a42106456da7d) |
| Anchor liquidity: 1,000,000 tEUR deposited into the Pim vault | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0xceea9716ca0d9be1f592462ab71c38dd47fc5334adc7107ae245207431a8b7a7) |
| Demo cluster created (six textile firms); the Pim vault is bound to it for good | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0x3293b64cb6566134f6e0d02d8b07ef225b95fb5ebeddb864b80972157bb5aebd) |
| Round 1: €33,800 of invoices set off, no cash moved | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0xa8321bb6a6419db7efa9799335ddb762a9c9b4b4f0164c0d8824d77c6f03379f) |
| Round 2: €133,900 closed with €30,000 of a retailer's cash and a €22,000 Pim draw inside the same settle | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0x8dc21977d072251019371d5bc5ad9506f6919e1e9485d9c1e869ea6ff4c5c2e8) |
| Round 3: the remaining €62,300 closed with €44,000 of cash; every demo invoice is paid | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0x087336a18ad6080f67b13247a6575972b46ed49447a5c4adc54f98cfbd7f875e) |
| The borrower's round-3 payout repays the Pim loan (€22,000 + €110 fee: €88 to the vault's providers, €22 to its loss reserve) before it receives anything | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0x59e1034e4ab1a6edb40ec78613de5548b7ae98bc4f0e0f258e42dce9db22138e) |
| Round 4 opened and left open, so the sandbox can simulate settles against live state | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0x5a5c376035d24677fb8849a78f0f895517cc8b3e4a3d808196c2349dd0c68db9) |

A run of the [live page](https://gordion-avalanche.vercel.app/play) on Fuji against these v5 contracts (5 Dec, Autoplay,
browser-held test keys, no wallet): cluster 2 with its own Pim vault
[`0x2df9…66dd`](https://testnet.snowtrace.io/address/0x2df964ac7aebbdd5c2cf8300dfc23e61fa9b66dd), 63 of 63
transactions succeeded, the same €230,000 closed with €74,000 of cash and a €22,000 Pim draw, the visitor's vault
ended at €150,088 (the €110 fee: €88 to its providers, €22 to its reserve), and the page's audit of that cluster
matched 3/3. Autoplay stopped once before the round-1 settle, when the public RPC answered the estimate from a node
behind the chain clock (`FundingOpen`, nothing was sent); pressing it again finished the run.

| What happens | Network | Explorer link |
|---|---|---|
| Live page: the visitor's own Pim vault deployed from the browser | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0xc0821f6661740b30898e15d879fd853e1e95d468a3bf593d35a8d41d00a0d1d8) |
| Live page: the visitor's cluster created (cluster 2) | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0xce01f6dc0041c4b8fb30e1a132695e74c37833b47f665865a730cbf302175b8b) |
| Live page: the eleventh invoice written from the UBL-TR e-invoice (TYL-2026-4410, €74,000) | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0x5edc14a81c6df2a63fbd2c521f55b398b85f3bb380617d6df19b94aa37298fb6) |
| Live page, round 1: €33,800 set off, no cash | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0xa378a98f35bf781ba45a0d434385937166e14666adc7ee855da35a4f6143ba4a) |
| Live page, round 2: €133,900 closed with €30,000 of cash and a €22,000 Pim draw, in one batch with the claims and the next round | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0xee2d7097770b835a4a9619bd2f55fc221c3c185ea4e2ba1ac14255f353b0af33) |
| Live page, round 3: the rest closed with €44,000 of cash | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0x921bc28e96e989f11510d84a2e05220b7dcd3e509e11d16d8bb0ac2b61df0401) |
| Live page: the borrower's round-3 payout repays the visitor's vault before anything reaches the borrower | Avalanche Fuji | [tx](https://testnet.snowtrace.io/tx/0xc58db5b8ddadc81f4ad08b1ff182f6b263e1ba031a23269a4f2372e0f1a13455) |

### 3.3 Own Avalanche L1

<!-- Only if you claim the L1 bonus. Otherwise write "N/A: we run on C-Chain." -->

N/A: we run on C-Chain. A consortium L1 is designed ([`docs/L1.md`](docs/L1.md): genesis with the transaction and
deployer allow lists, native minter and Warp; validator-only subnet config; EURC bridged in with ICTT; launch steps and
cost) and its configuration is checked in CI (`node l1/check.mjs`). On 5 Dec we created its subnet and chain on Fuji's
P-Chain (section 13), but no node runs it and it produces no blocks, so we do not claim the L1 bonus.

## 4. Built at the event

<!--
The project starts at kickoff (2 Dec 2026, 19:00 Istanbul). Code written
before kickoff and existing projects are not accepted; the oldest project
commit and every deployment must be after kickoff, and the judge tool checks.
An idea you had earlier is fine. Open-source libraries, frameworks and
starter kits are fine; list them. AI use is unlimited; say how you used it.
-->

- **Oldest project commit:** 2 Dec 2026, 22:08 (UTC+3), commit `96e6d8f`, after kickoff. The commits before it are the template's.
- **Open-source libraries / starter kits:** [OpenZeppelin Contracts v5.4.0](https://github.com/OpenZeppelin/openzeppelin-contracts) (ERC-20, ERC-4626, SafeERC20, SafeCast, ECDSA, ReentrancyGuard), [forge-std v1.17.0](https://github.com/foundry-rs/forge-std), [Foundry](https://getfoundry.sh), [viem](https://viem.sh), [Next.js](https://nextjs.org) and React, Fontsource fonts (Instrument Serif, Inter, JetBrains Mono), and three agent skills from [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) (MIT). The solver is written from scratch at the event.
- **How you used AI:** Claude (Anthropic) for research (market data, regulation, competitors), product decisions, writing the contracts and tests, the solver and the docs, with the team reviewing and deciding.

---

## 5. Problem

Small and mid-sized manufacturers in Türkiye finance each other through late payment. A yarn mill sells to a weaver
on 90-day terms, the weaver waits for the garment maker, the garment maker waits for the retailer. Payment terms keep
getting longer: in fast-moving consumer goods they went from 45–60 days in 2021 to 60–95 days in 2025, and 110–120 days
in durables ([Capital](https://www.capital.com.tr/is-dunyasi/arastirmalar/satis-var-tahsilat-yok)). Bridging the gap is
expensive: the commercial late-payment interest rate for 2026 is 43%
([TÜRMOB](https://www.turmob.org.tr/ekutuphane/Read/5660f659-6379-40cd-95b8-85db1d7db8ff)) and TL commercial loans cost
about 40% a year ([TCMB](https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/PPK/PPK+Toplanti+Ozetleri/DUY2026-05)).
The post-dated cheque is the usual tool, and it breaks: from January to October 2026, cheques worth 308 billion TL
bounced, up 49% on the year ([Alomaliye / TBB Risk Merkezi](https://www.alomaliye.com/?p=194409)).

Much of this debt runs in loops: A owes B, B owes C, C owes A. Each firm still waits for its own cash, although the
loop could be cleared without any money moving. Where a chain does not close, one missing payment holds everyone
behind it. Slovenia runs a mandatory multilateral set-off (AJPES): in its 2025 rounds, 56–59% of participating debtors
closed at least part of their debt, but pure set-off on a sparse graph closes only a small share of the total
([AJPES](https://www.ajpes.si/Doc/Bonitete/Pobot/Pobot-obvezni-Porocila_2025.pdf)). The missing piece is a little
credit, exactly where a chain breaks.

## 6. Solution

Gordion is a set-off network for one supply-chain cluster, with a liquidity vault for the links that do not close.

1. **Join.** An operator (for example a large buyer or an industrial-zone association) creates a cluster. Each firm's
   admin key signs the cluster's framework agreement (EIP-191); its hash is stored on chain with the membership. The
   firm names an ops key for daily work and a payout address, which changes only with the operator and a fresh,
   expiring signature of the firm's admin.
2. **Invoice.** The seller registers an invoice; the debtor's ops key accepts it. The debtor's admin can veto an
   acceptance during a short window, which defends against a stolen ops key.
3. **Fund.** The operator opens a round. Firms that want to pay deposit a budget in the settlement token.
4. **Solve.** The solver (TypeScript, deterministic) finds the set of partial payments that closes the most invoice
   debt, using each firm's budget and its Pim credit line: a min-cost circulation where invoice
   edges are saturated before anything else and cash or credit only fills what loops cannot.
5. **Settle.** One `settle` transaction applies every leg or none. The contract checks each invoice (cluster,
   acceptance, veto window, due date, outstanding, whole cents), each firm's net position against its budget plus
   credit line, borrows exactly the shortfall from the Pim vault, and books each loan with its fee.
6. **Claim.** Each firm's result goes only to its payout address. If it owes the vault, its settled payout
   repays the loan and fee before anything reaches the firm; four fifths of the fee raise the value of a vault share and
   one fifth goes to the vault's loss reserve.

In the demo, €230,000 of invoices among six firms close in three rounds with €74,000 of the firms' cash and a €22,000 Pim
loan that came briefly from the vault and went back with a €110 fee (€88 to the vault's liquidity providers, €22 to its loss reserve).

**What makes it different:** the credit is tied to the set-off itself. Pim lends only inside `settle`, only to a firm
in the same round, only against accepted receivables that stay open after the round, and is repaid from the borrower's
next payouts before anything else. Factoring finances one invoice at a time; Gordion lends the one missing link that
lets a whole chain close. And everything a firm needs to trust is on chain: the operator and the solver cannot move a
firm's money beyond its accepted invoices and its own budget, and anyone can re-run the solver against the chain (the audit page does it in the browser).

**Business model:** a small fee on debt closed (for example 0.1%, against a 40% cost of commercial credit), the Pim
vault's lending margin, and later set-up and licence fees for consortium deployments. The natural customer is a large
buyer's supplier network or a sector cluster in an organized industrial zone. In Türkiye today, crypto assets may not
be used for payments (see section 15), so the Turkish product starts in netting-only mode; cash and Pim legs start in
the EU with EURC.

## 7. Demo

<!-- Screenshots or GIFs of the real product. Put the files in docs/assets/. -->

| **Try it live: your own cluster, solver plan and fraud desk** | **Try it live: the result, audited** |
|---|---|
| ![Live page during round 2](docs/assets/play-round2.png) | ![Live page result](docs/assets/play-result.png) |
| **Audit: every round re-planned in the browser and compared** | **Sandbox: attack desk against live Fuji state** |
| ![Audit page](docs/assets/audit.png) | ![Sandbox attack desk](docs/assets/sandbox-attacks.png) |
| **Sandbox: what if the retailer brought less cash?** | **Pim vault: live totals and history** |
| ![Sandbox what-if](docs/assets/sandbox-whatif.png) | ![Pim vault page](docs/assets/vault.png) |

<sub>Screenshots (5 Dec): the app against an exact local replica of the Fuji deployment and demo run (the same signed
transactions, so the same hashes and state); the two live-page frames are a run of the page on that replica.</sub>

**Check it in two minutes (no wallet, nothing to install):**

1. Open the [audit page](https://gordion-avalanche.vercel.app/audit): see **"3/3"**: the browser re-plans each of the
   demo's three settled rounds with the solver, from Fuji data alone, and finds the same legs that were settled. Every
   leg and transaction links to Snowtrace. (10 seconds)
2. Open the [sandbox](https://gordion-avalanche.vercel.app/sandbox) and press **Try them all** (Hepsini dene): see eleven
   attacks (closing without cash, a fake solver, redirecting a payout, claiming twice, capturing the vault, …), each
   simulated with `eth_call` against live Fuji state and refused with the contract's own error. (20 seconds)
3. Open the [Pim vault](https://gordion-avalanche.vercel.app/vault): see 1,000,088 tEUR, nothing lent, €22 in the loss
   reserve, and the providers' €88 of the fee in the share value. (5 seconds)
4. Open [Try it live](https://gordion-avalanche.vercel.app/play), press **Start** (Başla), then **Autoplay** (Otomatik
   oynat): see your own vault and cluster set up and three rounds settled with real Fuji transactions in about a minute
   and a half, ending at €230,000 closed with €74,000 of cash; the transaction list on the right links each step to
   Snowtrace. (90 seconds)

**More on the live page.** Your browser makes an operator key and six firm keys (kept in this browser, Fuji only) and
gets a little test AVAX from the site's gas server. Step by step instead of Autoplay: create your own Pim vault and
cluster; write ten invoices; upload the eleventh as a UBL-TR e-invoice (the sample, or your own file); have the
debtors accept them; and play the three rounds. Round 1 closes €33,800 with no cash. In round 2 the solver plans
€133,900 with €30,000 of cash and a €22,000 Pim loan to Teyel; before you settle, the fraud desk tries six attacks on
your round (ask the contract with `eth_call`, or **Put on chain** to leave the reverted transaction on Fuji), and two
more on the payouts after the claims. Round 3 closes the rest, and Teyel's payout repays the loan and its €110 fee.
**Audit my cluster** then re-plans your three rounds from chain data (3/3). Optional: before setting up the cluster,
pick a firm and press **Play … with my wallet** to approve that firm's join signature and transactions in your own
Core or MetaMask on Fuji (5 or 6 approvals; the operator sends the wallet its gas). If the gas server is off, the page
shows the operator address to fund from the public Fuji faucet.

**More in the sandbox.** Move the sliders under **What if?**: the solver re-plans round 2 in your browser. Under
**From e-invoice to Gordion invoice**, pick a sample UBL-TR e-invoice (or upload your own XML): the browser parses it,
maps it onto the cluster and asks live Fuji whether the contract would register it (a new invoice is accepted; a
number already on chain is refused with `DuplicateInvoice`; a lira invoice is rejected before the chain).

The language switch (TR | EN) is in the header.

## 8. Architecture

<!--
Edit the diagram below (GitHub renders Mermaid). Show the real components
and the real data flow: frontend, wallet, contracts, oracles, backend or
indexer, AI model calls, other protocols.
-->

```mermaid
flowchart LR
    Firms([Member firms: admin, ops, payout keys]) -- "join signature, invoices, accept / veto, deposit" --> G
    Operator([Operator]) -- "create cluster, add members, open rounds" --> G
    Solver[Solver - TypeScript] -- "reads invoices, budgets, credit lines" --> G
    Solver -- "settle(legs)" --> G
    subgraph Fuji["Avalanche C-Chain (Fuji)"]
        G[(Gordion)] -- "lend inside settle / repay from payouts" --> V[(PimVault - ERC-4626)]
        G -- "budgets in, payouts out" --> T[(Settlement token: tEUR, later EURC)]
        V --- T
    end
    LPs([Liquidity providers]) -- "deposit / withdraw idle" --> V
    App[Web app - Next.js + viem] -- "reads receipts by hash, eth_call simulations" --> Fuji
    App -- "re-runs the solver in the browser" --> Solver
    Live[Live page - browser-held Fuji test keys] -- "the visitor's own vault, cluster, invoices, rounds" --> Fuji
    Drip[Gas server - /api/drip] -- "a little test AVAX for a new key" --> Live
```

**Components**

| Component | Responsibility | Tech |
|---|---|---|
| `contracts/src/Gordion.sol` | Clusters, members (signed join), invoices, rounds, atomic `settle`, claims, loan book | Solidity 0.8.28, OpenZeppelin |
| `contracts/src/PimVault.sol` | ERC-4626 vault bound to one cluster; lends only to Gordion inside `settle`; LPs withdraw idle assets only | OpenZeppelin ERC-4626 |
| `contracts/src/GordionTestToken.sol` | 6-decimal tEUR with a capped public faucet, for the testnet only | OpenZeppelin ERC-20 |
| `packages/solver` | Plans a round: which invoices to close and by how much, with budgets, credit lines and vault liquidity | TypeScript, no dependencies, runs in Node and the browser |
| `app/` | Landing, live, audit, Pim vault and sandbox pages, reading Fuji directly | Next.js 15, React 19, viem |
| `app/src/lib/live.ts`, `app/src/app/play/` | The live page: browser-held Fuji test keys run a cluster of the visitor's own (own Pim vault, invoices, three rounds, fraud desk); same planner as the audit page (`app/src/lib/plan.ts`). Autoplay runs the steps with the same functions and sends each round's end (settle, claims, next round) as one batch from the operator key | viem |
| `app/src/app/api/drip/` | Gas server: sends a little test AVAX to a visitor's new key; Fuji only (checks the chain id), rate-limited, off without `RELAYER_KEY` | Next.js route |
| `app/scripts/demo-run.mts` | Plays the demo on a local replica of Fuji, checks it, writes the signed transactions for relaying | viem, anvil |

**Key flows:** in round 2 of the demo, Arasta (the retailer) deposits €30,000. After the funding deadline the solver
reads the open invoices, budgets and credit lines and submits five legs. `settle` walks the legs in id order, adds up
each firm's net position, and finds Teyel (the garment maker) €22,000 short; Teyel's credit line, 50% of the
receivables that stay open after this round, covers it. Gordion calls `PimVault.lend(22,000)`, checks its own balance
rose by exactly that, records the loan plus a €110 fee, and emits the legs. Teyel's collateral is what Arasta owes it: only the anchor
retailer is a rated debtor, so only its invoices back credit. In round 3, Arasta pays the rest; Teyel's payout goes
to the vault before Teyel receives anything, `totalAssets` rises by €88 and the loss reserve by €22.

**Design decisions:**

- *The chain enforces safety; the solver only proposes.* Every rule that protects money (budgets, credit lines, due
  dates, veto windows, payout addresses) is checked in `settle` and `claim`. A wrong or malicious solver can at worst
  close less than it could; it cannot move money that is not owed.
- *Credit belongs to the set-off.* The vault lends only inside `settle`, to a member of its one cluster, against
  receivables that stay open after the round and are past the debtor's veto window, and is repaid before anything else. This keeps
  loans short and backed by the same invoices the network sees.
- *Prove before sending.* The demo run is replayed on an exact local replica of Fuji (same chain id, same deployment,
  same nonces) and checked against the story before the same signed bytes go to Fuji. The audit page reads receipts
  by transaction hash because the public Fuji RPC limits log queries to 100 blocks.

### 8.1 Security and risks

<!--
Technical Execution & Security is 25% of the score. For each risk: does it
apply, how is it handled, which test covers it. "N/A" plus a reason is a
valid answer; an empty row is not.
-->

| Risk | Applies? | How it is handled | Test |
|---|---|---|---|
| Reentrancy | Yes (token transfers, vault calls) | `nonReentrant` on `deposit`, `settle`, `claim`, `repayLoan`, `writeOff`; claims are marked before paying; the only external calls in `settle` and `_repay` go to the token and the cluster's own vault, which makes no call back (Slither notes triaged in [`docs/SLITHER.md`](docs/SLITHER.md)) | `test_02_double_claim_rejected`, `test_05_settle_twice_rejected`, fuzz test |
| Oracle manipulation / stale prices | No | No prices: invoices, budgets and loans are all in the one settlement token | Not needed: the contracts read no price feed |
| Liquidation / insolvency / bad debt | Yes | Credit ≤ min(LTV × eligible receivables, cap) − owed, LTV at most 90%; receivables collected in the same settle or still vetoable do not count. A borrower that sells receivables or draws in any later settle must keep its loan covered by the receivables left plus its payout, and cannot shrink the invoices behind it; repayment comes from settled payouts before the member receives anything. Only invoices owed by debtors the operator rated at joining (and that had not defaulted at acceptance) are collateral, so two members invoicing each other open no credit. A loan open 90 days can be written off by the operator: a fifth of every fee builds a loss reserve that takes the loss before the LPs do; the debt stays owed and every later payout of the member goes to the vault before the member; a written-off member gets no credit, cannot net what it collects against new payables and cannot issue credit notes | `test_09`, `test_19`, `test_F2`–`test_F4`, `test_F6`, `test_N1_*`, `test_N2_*`, `testFuzz_pim_loop_keeps_every_loan_covered`, `DemoParity`, `V5.t.sol` (18 tests) |
| Access control (admin, upgrade, pause) | Yes | No upgrade, no pause, no admin over funds. Roles: operator (clusters, members, rounds, write-offs after 90 days), solver (settle only), member ops/admin keys, payout addresses that change only with the operator and a fresh, expiring signature of the member's admin; claims only from the member's keys or the operator. A vault is bound to one cluster that only its deployer can create, takes no deposits before its borrower is set, and only Gordion can call `lend`/`onRepay`. Joining needs the admin's signature | `test_13`, `test_15`, `test_F1_*`, `test_vault_lends_and_books_only_for_gordion`, `test_membership_checks`, `test_payout_change_needs_operator_and_admin_signature`, `test_strangers_cannot_trigger_claims` |
| Decimals and rounding | Yes | 6-decimal tokens only; invoice amounts and legs must be whole cents; budgets are floored to cents for the deficit check; draw fee rounds down; budgets count the actual balance increase | `test_16_token_checks`, `test_17_sub_cent_amounts_rejected`, fuzz test |
| Front-running / MEV | Partly | Only the solver can settle and only after the funding deadline; deposits only by the member's ops key; claims only to the member's payout address, triggered only by its own keys or the operator. Deposits are locked for 7 days (no withdraw, redeem or share transfer) and only for the depositor. Known: an LP that deposited over 7 days earlier can still time a withdrawal; an LP withdrawing idle liquidity can make a settle with a draw revert (no loss, round re-run) | `test_settle_timing_windows`, `test_vault_without_liquidity_blocks_settle` |
| Share inflation by a donation to an empty vault (vault's opening deposit) | Yes | OpenZeppelin ERC-4626 with a decimals offset of 6 (virtual shares), plus an anchor deposit at deployment | `test_20_lp_cannot_withdraw_lent_liquidity`, Pim tests, `test_lp_lock_blocks_quick_exit_and_share_transfer` |

Before v5, two independent reviews (a separate agent with no part in writing the code) ran on the contracts. The initial one found
five money-moving issues, including a critical one: anyone could open a cluster on the shared vault, or on a fake vault,
and pay themselves from other clusters' deposits. The re-review of those fixes found that a later settle could still net
a borrower's collateral away and leave its loan unsecured, plus smaller issues (the fee pushing a loan over its
collateral, deposits before the vault's borrower is set, an unbounded delay). All of these are fixed, each with a
regression test (`contracts/test/Security.t.sol`, table in [`docs/SPEC.md`](docs/SPEC.md)), and the contracts were
redeployed, verified, and the demo run repeated on the new deployment.

On 5 Dec we closed four limits the v4 README listed, in a fifth deployment (v5): the collusion loop (rated debtors), bad
debt (write-off with a loss reserve and recovery), quick LP exits (7-day lock) and unbounded round windows (30 days,
50 members per cluster), plus a payout change for a member whose account is blocked. A third independent review of
v5 found that a write-off cancelled the debt for good, that a defaulted member could still net its collateral away,
and that the new payout change could be raced by a claim; each is fixed with a regression test, and the final pass
found nothing high or medium apart from the LP timing noted below.

**Static analysis:** `forge lint`: notes only (style and gas). Slither 0.11.6 on the v5 contracts (5 Dec,
informational and optimization detectors off): 19 results, none a vulnerability we could reproduce: reentrancy notes
around the Pim loan in `settle` and the vault's bookkeeping call in `_repay` (both callers guarded by `nonReentrant`;
the vault makes no call back), event order in `createCluster`, two intended zero-initialized locals, a missing zero
check on the deployer-only `setBorrower`, and timestamp comparisons for the windows, the loan term and the LP lock.
Triage per result: [`docs/SLITHER.md`](docs/SLITHER.md). The same run re-ran `forge test`: 67/67.

## 9. Tech stack

| Layer | Technology | Why this choice |
|---|---|---|
| Contracts | Solidity 0.8.28, Foundry (forge, anvil), OpenZeppelin 5.4 | Audited building blocks (ERC-4626, SafeERC20, ECDSA); fast tests, fuzzing and a local chain for rehearsals |
| Frontend | Next.js 15, React 19, TypeScript, viem | Static pages that read the chain directly; the same solver code runs in the browser |
| Backend / indexing | No indexer; one Next.js route (`/api/drip`) | Pages read receipts by transaction hash and call view functions, so nothing to trust for the data; the route only sends visitors a little test AVAX for gas, Fuji only |
| Oracles / data | None | Single-token accounting needs no prices |
| AI / ML | N/A in the product | The product has no AI component (development tools in section 4) |
| Blockchain | Avalanche C-Chain (Fuji), Routescan verification | See section 2 |

## 10. AI and agents

<!-- If your project has no AI component, write "N/A". -->

N/A: the product has no AI component. The solver is a deterministic algorithm.

## 11. Getting started

<!--
Never put real API keys, private keys, seed phrases or passwords anywhere in
this repo. Name the services someone needs an account for; they bring their own.
-->

**Prerequisites:** Node.js 22.18+ (runs TypeScript directly), [Foundry](https://getfoundry.sh), and, only to deploy,
a fresh key with Fuji test AVAX from https://build.avax.network/console/primary-network/faucet.

```bash
git clone --recurse-submodules https://github.com/umutdelek1/gordion
cd gordion
cp .env.example .env              # then add your own Fuji-only key, only if you deploy
(cd contracts && forge test)      # 67 tests: unit, attack, security regressions, fuzz, demo parity
(cd packages/solver && npm test)  # solver tests
cd app && npm ci && npm run dev   # http://localhost:3000, reads the Fuji deployment
```

To deploy your own copy: `cd contracts && source ../.env && forge script script/Deploy.s.sol --rpc-url fuji --broadcast --verify`.
The deploying key becomes the vault's deployer, the only key that can create the cluster that borrows from it.

**Environment variables:** variable names and what they are for. Values stay in your own `.env`, which is never committed.

| Variable | Required | What it is for |
|---|---|---|
| `FUJI_RPC_URL` | Yes | Fuji RPC endpoint |
| `PRIVATE_KEY` | Only to deploy | Fuji-only deployer key |
| `PIM_SEED` | No | Test liquidity the deploy script puts in the vault (default 1,000,000 tEUR) |
| `NEXT_PUBLIC_FUJI_RPC_URL` | No | RPC the web app reads through (default: public Fuji endpoint) |
| `DEMO_KEYS` | Only for the demo run | Path to a JSON file outside the repo with the demo's Fuji-only keys |
| `DEMO_FUND_AVAX` | No | Test AVAX the demo run sends each demo account for gas (default 0.01; 0 skips it) |
| `RELAYER_KEY` | No (server only) | Key of a Fuji-only account with test AVAX that the live page's gas server sends from; without it the page asks visitors to use the public faucet |
| `DRIP_AVAX` | No | Test AVAX per visitor (default 0.006; a whole run uses far less, the rest stays for the next cluster) |

**Tests:** `forge test` in `contracts/` runs 67 tests: one directed test per attack row in [`docs/SPEC.md`](docs/SPEC.md)
(`Attacks.t.sol`), one regression test per review finding (`Security.t.sol`), two fuzz tests: money is conserved through any settle, and with Pim credit on every loan stays covered (`Fuzz.t.sol`), the Pim flow (`Pim.t.sol`), the v5 protections: rated debtors, write-off and recovery, the LP lock, payout changes and bounds (`V5.t.sol`), and a parity test that settles the landing page's story
from a generated fixture, including the loan repayment (`DemoParity.t.sol`). `npm test` in `packages/solver` runs 16 tests
of the solver, including the credit rule. GitHub Actions runs all of them plus the app's typecheck and build on every push.
`node --import ../scripts/ts-register.mjs scripts/live-check.mts <replica RPC>` in `app/` plays the live page's whole
flow headless against a local replica of Fuji with the page's own engine: 63 transactions, the landing page's numbers
in every round, 8/8 attacks refused, and the audit loader matching all three rounds. With `--wallet=<firm>`, a stand-in
injected wallet that holds its own key plays that firm and the same checks pass (Teyel and Arasta: 6 approvals each).

## 12. Project structure

```text
.
├── contracts/
│   ├── src/                Gordion.sol, PimVault.sol, GordionTestToken.sol
│   ├── test/               Attacks, Security, V5, Fuzz, Pim, DemoParity (+ fixtures/demo-story.json)
│   ├── script/Deploy.s.sol deploy, wire and seed
│   ├── deployments/        43113.json: addresses and transactions on Fuji
│   └── demo/               fuji-deploy.json and fuji-run.json: the signed deployment (7) and the 54 demo
│                           transactions, with their Fuji blocks
├── packages/solver/        the round solver (TypeScript)
├── app/                    web app (Next.js); scripts/demo-run.mts plays the demo on a replica
├── scripts/                submission check, demo fixture generator
├── docs/                   SPEC.md, DESIGN.md, DECISIONS.md, assets/
└── hackathon.json          facts for the jury and the judge tool
```

## 13. What works, what does not

<!-- We want a real, live product. Mock data only for a feature that cannot run live yet, and always declared here and in hackathon.json → mocked. Claiming mocked parts as real costs more than declaring them. -->

| Feature | Status | Notes |
|---|---|---|
| Clusters, signed membership, invoices with acceptance and veto | ✅ Working | On Fuji; demo cluster 1 |
| Atomic round settle with budgets | ✅ Working | Three rounds settled on Fuji |
| Pim vault credit inside settle, repayment from payouts | ✅ Working | €22,000 lent and repaid with a €110 fee on Fuji (€22 of it to the loss reserve) |
| Write-off, loss reserve, LP lock, rated debtors | ✅ Working (tested, not shown on Fuji) | In the v5 contracts on Fuji and in 18 tests (`V5.t.sol`); the demo has no bad debt, so no write-off ran on chain |
| Solver | ✅ Working | Same plans in Node, in the browser and on chain (audit page: 3/3) |
| Audit page | ✅ Working | Reads Fuji, re-plans every round in the browser |
| Sandbox: what-if and attack desk | ✅ Working | `eth_call` simulations against live Fuji state; nothing is signed |
| Live page: run your own cluster, no wallet | ✅ Working | Browser-held Fuji test keys sign real transactions: own Pim vault, 11 invoices (one from a UBL-TR file), three rounds, fraud desk, payouts, audit of the visitor's cluster |
| Live page keys and gas | 🧪 Mocked | The operator and every firm not played with a wallet sign with throwaway test keys held in the browser instead of their own wallets; a server route sends each new key a little test AVAX (Fuji only) |
| Scripted demo run | 🧪 Mocked | In the scripted run (54 transactions) the firms act through a script (`app/scripts/demo-run.mts`) with Fuji-only keys, not through their own wallets |
| Firms' and companies' data | 🧪 Mocked | Six fictional firms, invoices and amounts; tEUR test token with no value |
| E-invoice (UBL-TR 1.2) import | ✅ Working | Sandbox: parses a UBL-TR XML in the browser, maps it to `createInvoice` and simulates it against live Fuji; four fictional sample invoices included (three in the sandbox, one on the live page) |
| Wallet flows for firms | 🟡 Partial (one firm per run; stand-in wallet only) | On the live page a visitor picks any of the six firms and plays it with their own wallet (Core, MetaMask): the wallet becomes the firm's address in the cluster, signs its join message (`personal_sign`), writes its invoices, accepts the ones it owes, deposits its cash (Arasta) and receives its payouts and its Pim loan (Teyel); 5 or 6 approvals. The other firms and the operator use browser-held test keys. Tested with a stand-in EIP-1193 wallet that holds its own key, headless and in a browser; not yet with a real Core or MetaMask |
| Consortium L1 | 🟡 Created on Fuji's P-Chain, no node yet | Designed in [`docs/L1.md`](docs/L1.md) and [`l1/`](l1). On 5 Dec the subnet ([`cRK1rQ…zn9e`](https://subnets-test.avax.network/p-chain/tx/cRK1rQbbrLL5WogPzicYzjZDXxu3bxRfbFT2RqHEVVgRQzn9e)) and the `gordion` chain ([`2JU8c8…7ab7`](https://subnets-test.avax.network/p-chain/tx/2JU8c8p5E8Z1kErmCUvTFcbnkVu5mQW4dg2okaA4wUCKxY7ab7); EVM chain id 202612, GRD gas token, transaction and deployer allow lists and native minter on, our operator an admin) were created with Avalanche's Builder Console. Builder Hub's free managed node service returned 502 on every attempt that night. On 5 Dec at noon we created a second subnet ([`5qeAr8…h6fP`](https://subnets-test.avax.network/p-chain/tx/5qeAr8u17YfWAGnRftNdrpm6m1A61qhPy94Evmk94Ef4Bh6fP)) and chain ([`B8nr9R…oqV`](https://subnets-test.avax.network/p-chain/tx/B8nr9RQVkXZACNP3CtMAFpWXEw64BS5WBK2g86zKAcNQUvoqV); the demo's solver and firm keys on the transaction allow list) and tried again: the service still returned 502, so neither chain is converted to an L1 or producing blocks |

**Known limitations:** credit rests on the operator's rating of debtors: a rated debtor can still accept a fake
invoice for an accomplice, invoices a rated debtor accepted before it defaulted keep backing credit, and there is no
way to unrate a debtor that stops paying without borrowing (a real deployment would cap exposure per debtor). Loans
are carried at full value until written off, so an LP whose lock has ended can withdraw ahead of a write-off that is
already due and leave the loss to the others; collection after a write-off happens off-chain, and recoveries go to the
LPs, not back to the reserve; the reserve has no cap and cannot be released, so after every LP leaves it stays in the
vault; a loan's 90-day term starts at its earliest draw and later draws do not restart it. A seller that accepts invoices
continuously keeps its newest receivables "young" as a block, which can hold back credit longer than the veto window. A
borrower's unused budget in a settled round repays its loan like any other payout. Plain ERC-20 settlement tokens only
(no fee-on-transfer; a blacklisting token can block a payout until the payout account is changed); an LP withdrawing
idle liquidity or a debtor's veto can make a planned settle revert (no loss, the round is re-run); settle cost grows
with the square of the firms in a round; the solver and the operator are trusted for liveness and for how much
closes, not for safety; the demo's veto window is 15 seconds so the demo fits in minutes.

**Next steps:** wallets for every firm and the operator at once (the live page lets a visitor play one firm with a wallet today); connecting the e-invoice
import to an e-invoice integrator so a firm's accepted invoices flow in without uploads; a pilot in netting-only mode
with one supplier network; a EURC pilot with cash and Pim legs in the EU; an external audit before real funds; launching the consortium L1 designed in [`docs/L1.md`](docs/L1.md).

## 14. Team

| Name | Role in this project | GitHub | Contact (X / LinkedIn) |
|---|---|---|---|
| Umut Delek | Founder: product, engineering, pitch | [@umutdelek1](https://github.com/umutdelek1) | [X](https://x.com/1umutdelek) · [LinkedIn](https://www.linkedin.com/in/umut-delek-09a391441) |

**After the hackathon:** yes, full time: the next step is a netting-only pilot with one supplier network, then a EURC pilot in the EU.

## 15. Anything else

<!--
Free space. Anything the jury should know that did not fit above: user
interviews, research, market size, extra demos, lessons learned, answers to
the questions judges usually ask (HACKATHON.md, Procedure step 6). Use
whatever format you like, or delete the section.
-->

**Where each scoring criterion is evidenced**

| Criterion | Where to check |
|---|---|
| Technical Execution & Security | Contracts and tests: [`contracts/`](contracts) (67 tests, CI on every push); risk table: section 8.1; attack → test map: [`docs/SPEC.md`](docs/SPEC.md); Slither triage: [`docs/SLITHER.md`](docs/SLITHER.md); what is mocked: section 13 |
| Market Need & Problem | Section 5 (payment terms, late-payment rate, bounced cheques, Slovenia's mandatory set-off, with sources); more in [`docs/DECISIONS.md`](docs/DECISIONS.md) |
| Avalanche Integration | Section 2; verified contracts and real transactions: section 3; L1 design and the subnet and chain created on Fuji: section 3.3 and [`docs/L1.md`](docs/L1.md) |
| Business Plan | Section 6, *Business model*; regulation below |
| UI/UX | Section 7 (screenshots and a two-minute check); the [live site](https://gordion-avalanche.vercel.app) in Turkish and English, ivory (default) and night themes |
| Innovation | Section 6, *What makes it different*: credit tied to the set-off itself, lent and repaid inside the settle |

**Regulation.** Türkiye's central bank regulation bans the direct or indirect use of crypto assets in payments
([Resmî Gazete](https://www.turmob.org.tr/arsiv/mbs/resmigazete/31456-31456-1.pdf)). Gordion does not claim otherwise:
the settlement token is a contract parameter, the Turkish product starts in netting-only mode (no money moves; this
needs a legal opinion, which we have not obtained), cash and Pim legs start in the EU with EURC
([Circle](https://www.circle.com/eurc)), and the Turkish cash leg would follow the digital Turkish lira, which the
central bank treats as a digital form of the lira and is testing with selected projects
([NTV](https://www.ntv.com.tr/ntvpara/dijital-turk-lirasinda-son-asamaya-gelindi-1699059)).

**Questions judges usually ask**

| Question | Answer |
|---|---|
| Why a blockchain? | No central clearing house: nobody, the operator included, can move a firm's money beyond its accepted invoices and its own budget; a round closes all or nothing; every round can be checked by anyone (the audit page does it). |
| Do loops exist in practice? | Slovenia's mandatory set-off helps more than half of the participating debtors each round; where pure set-off falls short, Pim lends the missing link. |
| What if a Pim loan is not repaid? | Credit is capped by accepted receivables from rated debtors that stay open, one cluster per vault, repaid from the next payouts before anything else. After 90 days the operator can write it off: the loss reserve (a fifth of every fee) pays before the LPs, who carry the rest, and the member's later payouts go to the vault until the debt is recovered. |
| What if the operator is malicious? | It cannot move a firm's money or change invoices; fake firms need the debtor's acceptance, a veto window and a signed agreement on chain. Its one lever over a firm is a write-off, and only of a Pim loan still open 90 days after it was drawn; a payout address changes only with the firm admin's signature. |
| Is the solver optimal? | It is deterministic and closes the most debt it can under the rules (older invoices before newer, a firm's own cash before Pim credit); it does not separately minimise cash; the chain checks validity, and anyone can re-run it against the chain. |
| Which parts of the demo are real, which mocked? | Real and verified on Fuji: the contracts, every transaction, the Pim loan and its repayment. Mocked, and labelled in section 13: the six fictional firms and their amounts, the tEUR test token, and the live page's browser-held test keys and gas server (the site's footer names the fictional firms and tEUR). |
| What is the biggest security risk, and how is it handled? | Unsecured credit. Pim lends only against accepted receivables owed by rated debtors, at most the cluster's loan-to-value (50% in the demo, 90% cap), repaid from the next payout before the firm gets anything; a loan unpaid after 90 days is written off, the loss reserve pays before the LPs, and the debt is recovered from later payouts. Every finding of three review rounds is fixed with a regression test (67 tests). |
| Who would use it, and how do they cope today? | A large buyer's supplier network or a sector cluster in an organized industrial zone. Today they live on payment terms, post-dated cheques, factoring and 40% credit; nobody nets the debt that runs in loops. |
| Why not your own L1? | C-Chain is enough for this version. For production we designed a permissioned L1 where only members' keys transact and only validators see the blocks ([`docs/L1.md`](docs/L1.md)); its subnet and chain were created on Fuji's P-Chain on 5 Dec, but the managed node service failed, so it produces no blocks and we do not claim the bonus. |
| What existed before kickoff? | No code: the oldest commit and every deployment are after kickoff (section 4). The idea and the market research came earlier. |
| Will you continue after the hackathon, and what next? | Yes, full time. In the next three months: a netting-only pilot with one supplier network, a connection to an e-invoice integrator, and an external audit before real funds. What we need: an anchor buyer or an industrial-zone contact for the pilot, and funding for the audit. |
| How is this different from Cycles? | Debtor acceptance of each invoice, credit tied to the set-off, a consortium-chain path, and the Turkish cheque and payment-term market. Cycles raised $6.4M in 2026 ([IBS Intelligence](https://ibsintelligence.com/ibsi-news/cycles-raises-6-4m-to-expand-clearing-network-for-digital-asset-markets/)), which shows the demand. |

More research and sources (in Turkish): [`docs/DECISIONS.md`](docs/DECISIONS.md).

## 16. License

MIT, see [LICENSE](LICENSE).

---

<sub>Built at the DeFi Hackathon by 4Vision × Team1 Türkiye. Started from the DeFi Hackathon template, based on the <a href="https://github.com/Team1-Turkiye/hackathon-template">Team1 Türkiye hackathon template</a>.</sub>
