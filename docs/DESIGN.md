# Gordion design direction: "Night and gold"

The owner chose this direction from his own reference; the earlier "Mosaic and pin" direction is retired (see git
history). The values live in `app/src/app/globals.css`; this file says how to use them.

## The page

- **Ivory** is the default theme (the owner's choice on 5 Dec), **night** the dark one (header button, saved per
  browser). Both come from the same tokens, so every screen supports both. The README screenshots, the pitch deck and
  the demo video use ivory.
- **Type:** Instrument Serif for headlines and large figures, Inter for text, JetBrains Mono for labels, phases and
  addresses.
- **Colour:** near-black ground, warm off-white ink, one gold accent. Gold marks what matters: the open-debt figure's
  label, the invoices that are still open, and Pim.
- **Background:** a ringed body that tilts as the reader scrolls. Decorative only.
- **The story:** the left column tells the demo in four steps (the knot, set-off, the pin, what is left); the right
  column is a sticky network of the six firms that follows the scroll: the tangle of 11 invoices, round 1 removes what
  set-off closes, round 2 brings Arasta's cash and the Pim vault (centre, dashed gold credit to Teyel), and the firms
  settle into a ring with the 2 invoices left. The outstanding figure counts down with it.
- **Numbers come from the solver** (`lib/story.ts`): which invoice closes in which round, the totals, the Pim draw.
  Nothing on the page is typed in by hand.

## Rules

- Copy in Turkish and English for every string.
- Motion follows the scroll or the reader's action; the only autoplay is the load-in of the network.
- `prefers-reduced-motion` turns animation off.
- New pages (sandbox, vault, audit) use the same tokens, the `.page` layout and the pill, edge and stat styles.

**Additions (4 Dec):** the "gordion" wordmark is set in Fraunces Variable at weight 900 with SOFT 100, WONK 1 (a heavy,
soft retro serif, the free stand-in for the Bringbold Nineties reference; swap in a licensed file if the team buys it).
The planet's disc keeps its dark body with a faint warm tint toward the light; a fixed, seeded star field sits behind every
page (fainter in ivory, still with reduced motion).

**Live page (4 Dec, evening):** `/play` is a numbered sequence of steps in the left column (gold-filled number for the
active step, a check for done, locked steps dimmed with only their intro shown) and a sticky panel on the right: the
visitor's cluster drawn from chain state (one line per invoice, debtor to seller, width = open amount over a faint
track of the full amount; legs of the current plan glow with a moving dash; Pim loans dashed from the centre), four
figures, and the visitor's last Fuji transactions. Below 1100 px the panel moves above the steps. The moving dash
stops under reduced motion.

**Design pass (4 Dec, night):** the planet fades toward the story column on wide screens (a horizontal mask, 32% → full
by 60% of the width) and steps back to half opacity below 960 px, and story text carries a halo in the page colour, so
the rings never strike through copy. Outline buttons over the planet get a blurred backing. Below 960 px the headline
comes first, then the network, then the story. Below 600 px the header is two rows (wordmark with language and theme,
then the menu; the verified badge stays in the footer's contract links). Failed Fuji reads show one sentence with the
next step and fold the raw RPC error under "Technical detail". Locked steps on `/play` dim their number and title only; the intro stays
at the soft tone (4.5:1 in both themes); the attack desk's heading lines up with its list.

**Inner pages (4 Dec, night):** audit, vault and sandbox share one content width (1000 px): section rules, tables, the
attack list and header buttons end at the same edge, and running text keeps a 72-character line. The sandbox opens with
"On this page" links and the order follows the judge walkthrough: open round, attack desk, what if, e-invoice. The
audit's "all transactions" disclosure uses a small gold +/− and the section heading size (36 px). Turkish percentages
use a decimal comma (%0,5).

**Live cluster graph (4 Dec, late):** `/play`'s graph now speaks the landing page's language: firms are pills with a
gold dot and their net open position under them (gold when owed, soft when owing), the Pim vault is a named pill at the
centre. Invoices between the same two firms in the same direction merge into one line with an arrow at 62% of its
length; two firms that owe each other get two lines bowed to opposite sides. Planned lines turn gold and move, with a
chip of the amount they close; Pim credit is dotted gold with its own chip. A legend sits under the graph. Below 600 px
the ring turns upright (one firm at the top and one at the bottom) so the middle row holds only the vault.

**Right rail (4 Dec, late):** from 1280 px, audit, vault and sandbox gain a sticky right rail aligned with the header's
right edge: "on this page" links with the current section marked in gold (the sandbox's pills under the intro step
aside), and a card with one key fact (audit: rounds matched; vault: credit ratio and fee; sandbox: eth_call) above the
three verified contracts. Below 1280 px the pages keep their single column.

**The problem on the landing page (5 Dec):** step 01 ("the knot") carries three sourced figures under "In Türkiye today"
(payment terms, the cost of TL commercial credit, bounced cheques), each linked to its source, in the serif-figure and
caption style of the stats block. Step 02 now says what the solver is and how set-off and the settle transaction relate.
The hero hint uses the informal address (sen) like the rest of the site.

**Live page panel (5 Dec):** from the first visit the panel shows the cluster's skeleton (six idle firm pills around the
vault, "lines appear as the invoices go on chain") instead of an empty dashed oval. The panel fits the screen rather
than scrolling inside a hidden-scrollbar box, which cropped the graph; on short screens the graph gives up height first.
The caption under the figures is gone (the graph's legend says the same); the ledger heading uses the mono gold label
and shows the last five transactions. For two firms that owe each other, each plan chip sits at 30% from its own
debtor, so the pair's chips never stack.

**Live page pace (5 Dec):** finished steps fold to one line ("Details" opens them) and the page glides to the next
active step when one finishes, so the left column no longer grows with every step. Steps sit closer (28 px, 30 px
titles). On chain, rounds 2 and 3 use a 12 s funding window (was 25 s; the contract's minimum is 10 s), reads that ran
one after another now go out together, receipts are polled every 350 ms and chain-clock waits tick every 500 ms. The
15 s veto window stays: the contract's minimum, and round 1 can only include invoices past it at the round's cutoff.

**Autoplay (5 Dec):** a bar at the top of `/play`'s steps ("In a hurry?") runs the remaining steps in order with the
same functions as the buttons (the e-invoice step reads the bundled UBL-TR sample the same way the upload does), stops
after a step that fails (its error shows under it) or when the visitor asks it to stop after the current step. The
manual path is unchanged.

**Autoplay pace (5 Dec, measured):** each round end is one operator batch (settle, claims, next openRound) and the
funding window is the contract's 10 s minimum. On Fuji a full autoplay run took under 100 s (79 s between the first and
last transaction, was 115 s), 62 of 62 transactions succeeded and the cluster's audit matched 3/3. The bar shows
"step n/9" and an estimate of the seconds left.

**One grid (5 Dec):** every two-column page shares the same left and right edges, a 64 px column gap, and a right-hand
column that starts at the top of the content. The landing page and `/play` use the same 6:5 split; `/play`'s title and
intro moved into the left column so its live panel sits beside them, as the network sits beside the hero. The inner
pages pair a main column with a 300 px rail. Each right-hand column opens with the same head row: a mono label over a
hairline ("Cluster · 6 firms" with the phase in gold on the landing page and `/play`, "On this page" on the rails).
