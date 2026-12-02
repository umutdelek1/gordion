"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FIRMS, INVOICES } from "@/lib/demo";
import { STORY } from "@/lib/story";
import { EUR, formatEur } from "@/lib/chain";
import { useLang, useT } from "@/lib/i18n";
import { MosaicBorder } from "@/components/Mosaic";

/*
  The hero frieze: the demo chain's debts as a right-angled arc diagram. Firms sit on one axis in supply-chain order;
  a band runs from debtor to seller, above the axis when the seller is upstream and below when it is downstream.
  Bands nest by span, so the drawing reads as a meander. Each round folds the bands it closes into the slabs.
*/

type Orientation = "h" | "v";

interface Geometry {
  /** Which side the pin enters from (-1 above or left, 1 below or right) and its offset from Marmara's centre. */
  pinSide: -1 | 1;
  pinOffset: number;
  /** Distance between slab centres along the axis. */
  spacing: number;
  /** Slab size along the axis and across it. */
  along: number;
  across: number;
  /** Centre of the first slab along the axis. */
  u0: number;
  /** Position of the axis across (y for horizontal, x for vertical). */
  axis: number;
  width: number;
  height: number;
}

const GEO: Record<Orientation, Geometry> = {
  h: { spacing: 208.4, along: 158, across: 56, u0: 79, axis: 164, width: 1200, height: 284, pinSide: -1, pinOffset: 0 },
  v: { spacing: 104, along: 76, across: 120, u0: 46, axis: 146, width: 350, height: 612, pinSide: 1, pinOffset: -24 },
};

const LEVEL_GAP = 22;
const LEVEL_STEP = 26;
const TRI = 8;
const PORT_PAD = 12;
const MAX_PITCH = 30;

const index = (key: string) => FIRMS.findIndex((f) => f.key === key);
const maxEur = Math.max(...INVOICES.map((i) => i.eur));
const width = (units: bigint) => 2 + 12 * Math.sqrt(Number(units / EUR) / maxEur);

interface Arc {
  i: number;
  debtor: number;
  seller: number;
  side: -1 | 1;
  lo: number;
  hi: number;
  level: number;
  uDebtor: number;
  uSeller: number;
}

/** Levels: wider arcs sit above every arc they overlap on the same side. Ports: ordered so verticals never cross. */
function layout(g: Geometry): Arc[] {
  const arcs: Arc[] = INVOICES.map((inv, i) => {
    const debtor = index(inv.debtor);
    const seller = index(inv.seller);
    return {
      i,
      debtor,
      seller,
      side: seller < debtor ? -1 : 1,
      lo: Math.min(debtor, seller),
      hi: Math.max(debtor, seller),
      level: 0,
      uDebtor: 0,
      uSeller: 0,
    };
  });
  const placed: Arc[] = [];
  for (const a of [...arcs].sort((x, y) => x.hi - x.lo - (y.hi - y.lo) || x.lo - y.lo)) {
    const under = placed.filter((b) => b.side === a.side && a.lo < b.hi && b.lo < a.hi);
    a.level = under.length === 0 ? 0 : 1 + Math.max(...under.map((b) => b.level));
    placed.push(a);
  }
  for (let t = 0; t < FIRMS.length; t++) {
    for (const side of [-1, 1] as const) {
      const here = arcs.filter((a) => a.side === side && (a.lo === t || a.hi === t));
      const left = here.filter((a) => a.lo < t).sort((x, y) => x.level - y.level);
      const right = here.filter((a) => a.hi > t).sort((x, y) => y.level - x.level);
      const ordered = [...left, ...right];
      const n = ordered.length;
      const pitch = n > 1 ? Math.min(MAX_PITCH, (g.along - 2 * PORT_PAD) / (n - 1)) : 0;
      ordered.forEach((a, k) => {
        const u = g.u0 + t * g.spacing + (k - (n - 1) / 2) * pitch;
        if (a.debtor === t) a.uDebtor = u;
        else a.uSeller = u;
      });
    }
  }
  return arcs;
}

const offset = (level: number) => LEVEL_GAP + level * LEVEL_STEP;

function Diagram({
  o,
  stage,
  pinIn,
  amounts,
  focus,
  setFocus,
}: {
  o: Orientation;
  stage: 0 | 1 | 2;
  pinIn: boolean;
  amounts: bigint[][];
  focus: number | null;
  setFocus: (f: number | null) => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const g = GEO[o];
  const arcs = layout(g);
  const edge = g.across / 2;
  /** (u along the axis, w across it, negative = above or left) to SVG x/y. */
  const pt = (u: number, w: number) => (o === "h" ? `${u},${g.axis + w}` : `${g.axis + w},${u}`);
  const pim = index("marmara");
  const kervan = index("kervan");
  const maxOffset = offset(Math.max(...arcs.map((a) => a.level)));
  /** The pin runs from outside the bands to the axis; the slab drawn over it hides the end, so it reads as driven in. */
  const pinOuter = g.pinSide * (edge + maxOffset + 44);
  const uPim = g.u0 + pim * g.spacing + g.pinOffset;
  const uKervan = g.u0 + kervan * g.spacing;
  const pinShift = `${o === "h" ? 0 : g.pinSide * 80}px, ${o === "h" ? g.pinSide * 80 : 0}px`;

  return (
    <svg
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="img"
      aria-label={t({
        tr: "Altı firma arasındaki on bir onaylı fatura. Birinci tur nakitsiz mahsupla, ikinci tur perakendecinin nakdi ve Pim kredisiyle kapanır.",
        en: "Eleven accepted invoices between six firms. Round one closes by set-off with no cash; round two with the retailer's cash and Pim credit.",
      })}
    >
      {/* The knot as it was: a hairline that stays when the bands fold away. */}
      <g className="trace" aria-hidden="true">
        {arcs.map((a) => {
          const w = a.side * (edge + offset(a.level));
          return (
            <path
              key={a.i}
              d={`M${pt(a.uDebtor, a.side * edge)} L${pt(a.uDebtor, w)} L${pt(a.uSeller, w)} L${pt(a.uSeller, a.side * edge)}`}
            />
          );
        })}
      </g>

      {arcs.map((a) => {
        const now = amounts[stage]![a.i]!;
        // A closed band keeps the width it had before it closed, so it folds at that width.
        const last = [...amounts.slice(0, stage + 1)].reverse().find((row) => row[a.i]! > 0n)?.[a.i] ?? 0n;
        const sw = width(now > 0n ? now : last);
        const w = a.side * (edge + offset(a.level));
        const d = `M${pt(a.uDebtor, a.side * edge)} L${pt(a.uDebtor, w)} L${pt(a.uSeller, w)} L${pt(a.uSeller, a.side * (edge + TRI + 1))}`;
        const half = Math.max(5, sw / 2 + 3);
        const tri = [pt(a.uSeller - half, a.side * (edge + TRI + 1)), pt(a.uSeller + half, a.side * (edge + TRI + 1)), pt(a.uSeller, a.side * (edge + 1))].join(" ");
        const originAcross = g.axis + a.side * edge;
        const gone = now === 0n;
        const dim = focus !== null && a.debtor !== focus && a.seller !== focus;
        const inv = INVOICES[a.i]!;
        const label = formatEur(now > 0n ? now : last, lang);
        const labelW = label.length * 6.6 + 12;
        // Labels sit in the gap between two slabs, where no vertical runs: the gap nearest the band's middle.
        const gap = Math.floor((a.lo + a.hi - 1) / 2);
        const uMid = g.u0 + (gap + 0.5) * g.spacing;
        const from = FIRMS[a.debtor]!.name;
        const to = FIRMS[a.seller]!.name;
        return (
          <g
            key={a.i}
            className={["band", gone ? "gone" : "", dim ? "dim" : ""].join(" ").trim()}
            style={{
              transformOrigin: o === "h" ? `0px ${originAcross}px` : `${originAcross}px 0px`,
              transform: gone ? (o === "h" ? "scale(1, 0)" : "scale(0, 1)") : "none",
            }}
          >
            <title>{`${from} → ${to}, ${formatEur(now > 0n ? now : BigInt(inv.eur) * EUR, lang)} (${inv.number})`}</title>
            <path d={d} style={{ strokeWidth: sw }} />
            <polygon points={tri} />
            {o === "h" && (
              <g className="band-label">
                <rect x={uMid - labelW / 2} y={g.axis + w - 9} width={labelW} height={18} rx={2} />
                <text x={uMid} y={g.axis + w + 4} textAnchor="middle">
                  {label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      <g className={pinIn ? "pin" : "pin off"} style={{ transform: pinIn ? "none" : `translate(${pinShift})` }}>
        {o === "h" ? (
          <>
            <rect x={uPim - 3} y={g.axis + Math.min(pinOuter, 0)} width={6} height={Math.abs(pinOuter)} />
            <circle cx={uPim} cy={g.axis + pinOuter} r={8} />
          </>
        ) : (
          <>
            <rect x={g.axis + Math.min(pinOuter, 0)} y={uPim - 3} width={Math.abs(pinOuter)} height={6} />
            <circle cx={g.axis + pinOuter} cy={uPim} r={8} />
          </>
        )}
      </g>

      {FIRMS.map((f, k) => {
        const u = g.u0 + k * g.spacing;
        const [x, y] = o === "h" ? [u - g.along / 2, g.axis - edge] : [g.axis - edge, u - g.along / 2];
        const [w, h] = o === "h" ? [g.along, g.across] : [g.across, g.along];
        const [cx, cy] = o === "h" ? [u, g.axis] : [g.axis, u];
        const owes = INVOICES.reduce((sum, inv, i) => (inv.debtor === f.key ? sum + amounts[stage]![i]! : sum), 0n);
        const owed = INVOICES.reduce((sum, inv, i) => (inv.seller === f.key ? sum + amounts[stage]![i]! : sum), 0n);
        return (
          <g
            key={f.key}
            className={focus === k ? "slab on" : "slab"}
            tabIndex={0}
            aria-label={t({
              tr: `${f.name}: ${formatEur(owes, "tr")} borçlu, ${formatEur(owed, "tr")} alacaklı`,
              en: `${f.name}: owes ${formatEur(owes, "en")}, is owed ${formatEur(owed, "en")}`,
            })}
            onMouseEnter={() => setFocus(k)}
            onMouseLeave={() => setFocus(null)}
            onFocus={() => setFocus(k)}
            onBlur={() => setFocus(null)}
          >
            <rect x={x} y={y} width={w} height={h} rx={2} />
            <rect className="slab-inset" x={x + 4} y={y + 4} width={w - 8} height={h - 8} rx={1} />
            <text x={cx} y={cy - 2} textAnchor="middle" className="slab-name">
              {f.name.split(" ")[0]}
            </text>
            <text x={cx} y={cy + 16} textAnchor="middle" className="slab-role">
              {t(f.role)}
            </text>
          </g>
        );
      })}

      <text
        className={pinIn ? "pin-label" : "pin-label off"}
        textAnchor={o === "h" ? "start" : "end"}
        {...(o === "h" ? { x: uPim + 16, y: g.axis + pinOuter + 5 } : { x: g.axis + pinOuter + 8, y: uPim - 16 })}
      >
        {`Pim ${formatEur(STORY.round2.pim, lang)}`}
      </text>
      <text
        className={pinIn ? "cash-label" : "cash-label off"}
        textAnchor={o === "h" ? "middle" : "start"}
        {...(o === "h" ? { x: uKervan, y: g.axis + edge + 26 } : { x: g.axis + edge + 10, y: uKervan + 5 })}
      >
        {t({ tr: `+${formatEur(STORY.round2.ownCash, "tr")} nakit`, en: `+${formatEur(STORY.round2.ownCash, "en")} cash` })}
      </text>
    </svg>
  );
}

export function Frieze() {
  const t = useT();
  const { lang } = useLang();
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  const [pinIn, setPinIn] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const timers = useRef<number[]>([]);

  const amounts = [
    STORY.start,
    STORY.start.map((o, i) => o - (STORY.round1.x[i] as bigint)),
    STORY.afterR2,
  ];

  const play = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    setStage(0);
    setPinIn(false);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStage(2);
      setPinIn(true);
      return;
    }
    timers.current.push(window.setTimeout(() => setStage(1), 1500));
    timers.current.push(window.setTimeout(() => setPinIn(true), 3500));
    timers.current.push(window.setTimeout(() => setStage(2), 4300));
  }, []);

  useEffect(() => {
    play();
    const ids = timers;
    return () => ids.current.forEach((id) => window.clearTimeout(id));
  }, [play]);

  const eur = (u: bigint) => formatEur(u, lang);
  const focused = focus === null ? null : FIRMS[focus]!;
  const sumBy = (role: "debtor" | "seller", key: string) =>
    INVOICES.reduce((sum, inv, i) => (inv[role] === key ? sum + amounts[stage]![i]! : sum), 0n);

  return (
    <>
      <MosaicBorder />
      <div className="frieze">
        <figure className="frieze-figure wrap">
          <div className="frieze-h">
            <Diagram o="h" stage={stage} pinIn={pinIn} amounts={amounts} focus={focus} setFocus={setFocus} />
          </div>
          <div className="frieze-v">
            <Diagram o="v" stage={stage} pinIn={pinIn} amounts={amounts} focus={focus} setFocus={setFocus} />
          </div>
          <figcaption className="frieze-caption" aria-live="polite">
            {focused
              ? t({
                  tr: `${focused.name}: ${eur(sumBy("debtor", focused.key))} borçlu, ${eur(sumBy("seller", focused.key))} alacaklı.`,
                  en: `${focused.name} owes ${eur(sumBy("debtor", focused.key))} and is owed ${eur(sumBy("seller", focused.key))}.`,
                })
              : t({
                  tr: "Her bant bir onaylı fatura: borçludan alacaklıya gider, kalınlığı tutarı gösterir. Bir firmanın üzerine gelin, bantları öne çıksın.",
                  en: "Each band is an accepted invoice, running from debtor to seller; its width is the amount. Point at a firm to bring its bands forward.",
                })}
          </figcaption>
        </figure>
      </div>
      <MosaicBorder flip />
      <div className="tally wrap num">
        <dl aria-live="polite">
        <div>
          <dt>{t({ tr: "Başlangıç", en: "Start" })}</dt>
          <dd>
            <span className="figure open">{eur(STORY.totalDebt)}</span>
            <span className="detail">{t({ tr: "11 onaylı fatura, 6 firma", en: "11 accepted invoices, 6 firms" })}</span>
          </dd>
        </div>
        <div className={stage >= 1 ? undefined : "waiting"}>
          <dt>{t({ tr: "1. tur: mahsup", en: "Round 1: set-off" })}</dt>
          <dd>
            <span className="figure">{eur(STORY.round1.closed)}</span>
            <span className="detail">{t({ tr: "kapandı, hiç nakit kullanılmadı", en: "closed, no cash used" })}</span>
          </dd>
        </div>
        <div className={stage >= 2 ? undefined : "waiting"}>
          <dt>{t({ tr: "2. tur: nakit ve Pim", en: "Round 2: cash and Pim" })}</dt>
          <dd>
            <span className="figure">{eur(STORY.round2.closed)}</span>
            <span className="detail">
              {t({ tr: "kapandı: ", en: "closed: " })}
              {eur(STORY.round2.ownCash)}
              {t({ tr: " Kervan'ın nakdi, ", en: " of Kervan's cash, " })}
              <strong>
                {eur(STORY.round2.pim)}
                {t({ tr: " Pim kredisi", en: " of Pim credit" })}
              </strong>
            </span>
          </dd>
        </div>
        <div className={stage >= 2 ? undefined : "waiting"}>
          <dt>{t({ tr: "Kalan", en: "Left" })}</dt>
          <dd>
            <span className="figure open">{eur(STORY.remaining)}</span>
            <span className="detail">{t({ tr: "sonraki tura kalır", en: "waits for the next round" })}</span>
          </dd>
        </div>
        </dl>
        <button type="button" className="link-button replay" onClick={play}>
          {t({ tr: "Tekrar oynat", en: "Replay" })}
        </button>
      </div>
    </>
  );
}
