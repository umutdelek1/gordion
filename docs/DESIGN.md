# Gordion design direction: "Mosaic and pin"

One direction for every screen. The values live in `app/src/app/globals.css`; this file says why.

## Who looks at it, and what it must do

- **The jury**, in a 2.5-minute video and a live demo. In ten seconds they must see: firms owe each other in a
  loop, Gordion closes the loop in one transaction, and Pim lends the missing link.
- **A finance manager at a Turkish SME** (yarn, weaving, dye, garments, packaging, retail). The page must look like a
  serious money tool, not a token launch.
- **A Pim liquidity provider**, who wants the rule for lending and what the vault earns.

## The idea in one sentence

**Gordion is a floor mosaic from Gordion's palace: the debts of a supply chain are laid out as red bands between six
stone slabs, and when the round settles the bands are released, the way the Gordian knot came loose when the linchpin
was drawn.**

Two facts carry the idea, and both are on the page with their sources:

- Gordion, the Phrygian capital about 60 miles south-west of Ankara, gave the knot its name. In one ancient account
  (Aristobulus, as told by Plutarch and Arrian) Alexander did not cut the knot: he pulled the linchpin from the pole,
  and the knot came loose. **Pim** is that linchpin.
- The palace hall Megaron 2 had a pebble floor laid in red, white and blue-black geometric patterns. That is where the
  palette comes from.

## What it is not

- Not cream paper, ink and serif. Not a rope graph on a circle. Not a dark crypto theme with one neon accent.
- Not a museum page. The Phrygian source gives the palette and the geometry; there are no columns, no ornaments, no
  ancient-looking type.
- Not a card grid. Sections are bands across the page, like the courses of a mosaic floor.

## Colour

Four materials and one hairline. Red is data, never decoration.

| Token | Hex | Role |
| --- | --- | --- |
| `--stone` | `#E7E5DF` | Page ground: limestone, slightly grey, never cream |
| `--slab` | `#F6F5F1` | Raised surfaces: firm slabs, the frieze floor, inputs |
| `--rule` | `#CBC7BD` | Hairlines and slab edges |
| `--basalt` | `#172030` | Text, the primary button, settled amounts (the blue-black pebbles) |
| `--basalt-soft` | `#4A5163` | Secondary text |
| `--brick` | `#A3302A` | Open debt: the bands, unpaid amounts (the red pebbles) |
| `--bronze` | `#93601D` | Pim: the pin, credit drawn, vault figures (Phrygian bronze) |
| `--bronze-ink` | `#7A4E13` | Bronze used for small text, AA on stone |

Settled debt is shown by the band leaving, not by a new colour. Rejections in the sandbox use brick with a struck
pattern, so red keeps one meaning: money that has not moved.

## Type

One family: **Geologica** (variable: weight and sharpness).

- Display: weight 700, sharpness 100. At 60 px and above the sharp joins read as cut stone. Letter spacing −0.03 em.
- Text: weight 400, sharpness 0, 17 px, line height 1.55, measure 62 ch.
- Figures: tabular lining figures everywhere money is shown.
- Addresses and transaction hashes only: the system monospace. Labels are sentence case, never tracked capitals.

## Layout

12 columns, 1200 px content, left aligned. Sections are full-width bands separated by one hairline.

```
 Gordion ■          Sandbox   Pim Kasası   Denetim   GitHub                         TR  EN
 ───────────────────────────────────────────────────────────────────────────────────────────
 Borç düğümünü                                  Lede, four lines, 46 ch
 tek işlemde çöz.  (72 px, cols 1–7)            [ Sandbox'ı aç ]   Kontratları gör
 ┌ frieze floor (slab, full width) ──────────────────────────────────────────────────────────┐
 │        ┌──────────────────────────────────────────────┐                                   │
 │   ┌────┼──────┐      ┌─────────┐   ┌──────────┐      │        red bands above: debts that │
 │   │    │      │      │         │ ▼ │          │      │        run up the chain            │
 │ [Anka İplik] [Bursa Dokuma] [Ege Boya] [Marmara Konf.] [Lale Ambalaj] [Kervan Mağ.]       │
 │   │                   │   └─────────────────────┘                                         │
 │   └───────────────────┘          bands below: debts that run back down                    │
 └───────────────────────────────────────────────────────────────────────────────────────────┘
  Başlangıç €230.000 │ 1. tur €33.800 nakitsiz │ 2. tur €148.900, Pim €37.000 │ Kalan €47.300   Tekrar oynat
```

The frieze is an arc diagram drawn with right angles, so nested debts form a meander. Firms sit in supply-chain
order (yarn on the left, retail on the right). A band runs from the debtor to the seller; its width follows the
amount; a small triangle marks the seller's end. On phones the same diagram turns vertical.

## Mosaic, charts and pictograms

- **Mosaic border:** a row of triangles in brick, basalt and white between two basalt bands, after the Megaron 2
  floor. It frames a course (the hero frieze, the dark closing band); it is never a background behind text.
- **Charts:** small, one hue each (brick for debt and its cost, bronze for Pim), values in text inks, a tooltip on every
  mark. Each fact in the problem section has one; the Pim section shows Marmara's credit line.
- **Pictograms:** drawn in the frieze's language (right angles, miter joins), one per step of a round.
- **Hover:** pointing at a firm (or tabbing to it) brings its bands forward and states what it owes and is owed.

## Motion

One orchestrated moment, on the frieze only, once per load and on "Replay":

1. Round 1 (0.9 s): bands the set-off closes fold down into their slabs; partly paid bands get thinner.
2. Round 2: the bronze pin drops through Marmara's slab (0.6 s), Kervan's cash appears, then the bands fold (0.9 s).
3. A dashed hairline of the original knot stays behind, so the last frame shows before and after.
4. The ledger strip under the frieze lights each step as it happens.

Only `transform`, `opacity` and `stroke-width` animate. With `prefers-reduced-motion` the end state shows at once.
Nothing else on the page moves by itself.
