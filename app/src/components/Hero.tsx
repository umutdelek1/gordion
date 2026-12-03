"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FIRMS, INVOICES } from "@/lib/demo";
import { STORY } from "@/lib/story";
import { ADDRESSES, EUR, addressUrl, formatEur } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { MosaicBorder } from "@/components/Mosaic";

/*
  The hero is one floor: the headline, the open debt as one large running figure, the demo chain's debts as a
  right-angled arc diagram, and the round ledger as one stacked bar. Each firm is a pebble tile that completes when its
  last band clears. The rounds play once on load: the loops a round closes are traced, then fold into the tiles; in
  round 2 the bronze linchpin drops into Marmara's tile.
*/

type Orientation = "h" | "v";
type Stage = 0 | 1 | 2;

interface Geometry {
  spacing: number;
  /** Tile size along the axis and across it. */
  along: number;
  across: number;
  u0: number;
  axis: number;
  width: number;
  height: number;
  pinSide: -1 | 1;
  pinOffset: number;
  cell: number;
  /** How far the linchpin reaches beyond the outermost band. */
  pinReach: number;
}

const GEO: Record<Orientation, Geometry> = {
  h: { spacing: 198.4, along: 96, across: 80, u0: 48, axis: 206, width: 1200, height: 350, pinSide: -1, pinOffset: -26, cell: 8, pinReach: 50 },
  v: { spacing: 120, along: 72, across: 72, u0: 52, axis: 160, width: 340, height: 740, pinSide: 1, pinOffset: -22, cell: 8, pinReach: 30 },
};

const LEVEL_GAP = 24;
const LEVEL_STEP = 30;
const TRI = 8;
const PORT_PAD = 10;
const MAX_PITCH = 30;

const index = (key: string) => FIRMS.findIndex((f) => f.key === key);
const maxEur = Math.max(...INVOICES.map((i) => i.eur));
const bandWidth = (units: bigint) => 2.5 + 13.5 * Math.sqrt(Number(units / EUR) / maxEur);
const offset = (level: number) => LEVEL_GAP + level * LEVEL_STEP;

/** Each firm's pebble pattern, after the geometric fields of the Megaron 2 floor. 1 = an inked pebble. */
const PATTERNS: Record<string, (c: number, r: number, C: number, R: number) => boolean> = {
  anka: (c, r) => (c + r) % 2 === 0,
  bursa: (c, r) => (r + Math.abs((c % 6) - 3)) % 4 === 0,
  ege: (c, r) => (c + r) % 4 === 0 || (c - r + 400) % 4 === 0,
  marmara: (c, r, C, R) => Math.min(c, r, C - 1 - c, R - 1 - r) % 2 === 0,
  lale: (c, r) => (c + Math.abs((r % 6) - 3)) % 4 === 0,
  kervan: (c, r) => c % 4 <= r % 4,
};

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
    return { i, debtor, seller, side: seller < debtor ? -1 : 1, lo: Math.min(debtor, seller), hi: Math.max(debtor, seller), level: 0, uDebtor: 0, uSeller: 0 };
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
      const ordered = [...here.filter((a) => a.lo < t).sort((x, y) => x.level - y.level), ...here.filter((a) => a.hi > t).sort((x, y) => y.level - x.level)];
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

const AMOUNTS: bigint[][] = [STORY.start, STORY.start.map((o, i) => o - (STORY.round1.x[i] as bigint)), STORY.afterR2];

interface DiagramState {
  stage: Stage;
  tracing: 0 | 1 | 2;
  pinIn: boolean;
  impact: boolean;
  focus: number | null;
  setFocus: (f: number | null) => void;
}

function Diagram({ o, s }: { o: Orientation; s: DiagramState }) {
  const t = useT();
  const { lang } = useLang();
  const g = GEO[o];
  const arcs = layout(g);
  const edge = g.across / 2;
  const pt = (u: number, w: number) => (o === "h" ? `${u},${g.axis + w}` : `${g.axis + w},${u}`);
  const xy = (u: number, w: number): [number, number] => (o === "h" ? [u, g.axis + w] : [g.axis + w, u]);
  const pim = index("marmara");
  const kervan = index("kervan");
  const maxOffset = offset(Math.max(...arcs.map((a) => a.level)));
  const pinOuter = g.pinSide * (edge + maxOffset + g.pinReach);
  const uPim = g.u0 + pim * g.spacing + g.pinOffset;
  const uKervan = g.u0 + kervan * g.spacing;
  const now = AMOUNTS[s.stage]!;
  const clear = (k: number) => INVOICES.every((inv, i) => (index(inv.debtor) !== k && index(inv.seller) !== k) || now[i] === 0n);

  // The linchpin: a tapered rod from the head (outside the bands) to the axis, where the tile covers its tip.
  const head = xy(uPim, pinOuter);
  const rod = (() => {
    const [a, b] = [pinOuter, 0];
    const wide = 5;
    const thin = 2;
    const pts: [number, number][] = [
      [uPim - wide, a],
      [uPim + wide, a],
      [uPim + thin, b],
      [uPim - thin, b],
    ];
    return pts.map(([u, w]) => pt(u, w)).join(" ");
  })();
  const shift = `${o === "h" ? 0 : g.pinSide * 110}px, ${o === "h" ? g.pinSide * 110 : 0}px`;

  return (
    <svg
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="group"
      aria-label={t({
        tr: "6 firma arasındaki 11 onaylı fatura. 1. tur nakitsiz mahsupla, 2. tur perakendecinin nakdi ve Pim kredisiyle kapanır.",
        en: "11 accepted invoices between 6 firms. Round 1 closes by set-off with no cash; round 2 with the retailer’s cash and Pim credit.",
      })}
    >
      <defs>
        {FIRMS.map((f, k) => {
          const u = g.u0 + k * g.spacing;
          const [x, y] = o === "h" ? [u - g.along / 2, g.axis - edge] : [g.axis - edge, u - g.along / 2];
          const [w, h] = o === "h" ? [g.along, g.across] : [g.across, g.along];
          return (
            <clipPath key={f.key} id={`${o}-clip-${f.key}`}>
              <rect x={x} y={y} width={w} height={h} />
            </clipPath>
          );
        })}
      </defs>

      {/* The knot as it was, so the last frame shows before and after. */}
      <g className="ghost" aria-hidden="true">
        {arcs.map((a) => {
          const w = a.side * (edge + offset(a.level));
          return (
            <path
              key={a.i}
              d={`M${pt(a.uDebtor, a.side * edge)} L${pt(a.uDebtor, w)} L${pt(a.uSeller, w)} L${pt(a.uSeller, a.side * edge)}`}
              style={{ strokeWidth: bandWidth(STORY.start[a.i] as bigint) }}
            />
          );
        })}
      </g>

      {arcs.map((a) => {
        const amount = now[a.i]!;
        const last = [...AMOUNTS.slice(0, s.stage + 1)].reverse().find((row) => row[a.i]! > 0n)?.[a.i] ?? 0n;
        const sw = bandWidth(amount > 0n ? amount : last);
        const w = a.side * (edge + offset(a.level));
        const d = `M${pt(a.uDebtor, a.side * edge)} L${pt(a.uDebtor, w)} L${pt(a.uSeller, w)} L${pt(a.uSeller, a.side * (edge + TRI + 1))}`;
        const half = Math.max(5, sw / 2 + 3);
        const tri = [pt(a.uSeller - half, a.side * (edge + TRI + 1)), pt(a.uSeller + half, a.side * (edge + TRI + 1)), pt(a.uSeller, a.side * (edge + 1))].join(" ");
        const originAcross = g.axis + a.side * edge;
        const gone = amount === 0n;
        const dim = s.focus !== null && a.debtor !== s.focus && a.seller !== s.focus;
        const changing = s.tracing > 0 && AMOUNTS[s.tracing]![a.i]! < AMOUNTS[s.tracing - 1]![a.i]!;
        const inv = INVOICES[a.i]!;
        const label = formatEur(amount > 0n ? amount : last, lang);
        const labelW = label.length * 7.4 + 14;
        const gap = Math.floor((a.lo + a.hi - 1) / 2);
        const uMid = g.u0 + (gap + 0.5) * g.spacing;
        return (
          <g
            key={a.i}
            className={["band", gone ? "gone" : "", dim ? "dim" : "", changing ? "tracing" : ""].join(" ").trim()}
            style={{
              transformOrigin: o === "h" ? `0px ${originAcross}px` : `${originAcross}px 0px`,
              transform: gone ? (o === "h" ? "scale(1, 0)" : "scale(0, 1)") : "none",
            }}
          >
            <title>{`${FIRMS[a.debtor]!.name} → ${FIRMS[a.seller]!.name}, ${label} (${inv.number})`}</title>
            <path d={d} style={{ strokeWidth: sw }} />
            <polygon points={tri} />
            {o === "h" ? (
              <g className="band-label">
                <rect x={uMid - labelW / 2} y={g.axis + w - 11} width={labelW} height={22} />
                <text x={uMid} y={g.axis + w + 4.5} textAnchor="middle">
                  {label}
                </text>
              </g>
            ) : (
              <g className="band-label" transform={`rotate(-90 ${g.axis + w} ${uMid})`}>
                <rect x={g.axis + w - labelW / 2} y={uMid - 11} width={labelW} height={22} />
                <text x={g.axis + w} y={uMid + 4.5} textAnchor="middle">
                  {label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      <g className={s.pinIn ? "pin" : "pin off"} style={{ transform: s.pinIn ? "none" : `translate(${shift})` }}>
        <polygon points={rod} />
        <circle cx={head[0]} cy={head[1]} r={11} />
        <circle className="pin-eye" cx={head[0]} cy={head[1]} r={4.5} />
      </g>

      {FIRMS.map((f, k) => {
        const u = g.u0 + k * g.spacing;
        const [x, y] = o === "h" ? [u - g.along / 2, g.axis - edge] : [g.axis - edge, u - g.along / 2];
        const [w, h] = o === "h" ? [g.along, g.across] : [g.across, g.along];
        const C = Math.floor(w / g.cell);
        const R = Math.floor(h / g.cell);
        const ox = x + (w - C * g.cell) / 2;
        const oy = y + (h - R * g.cell) / 2;
        const pattern = PATTERNS[f.key]!;
        const pebbles: [number, number][] = [];
        for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (pattern(c, r, C, R)) pebbles.push([c, r]);
        const owes = INVOICES.reduce((sum, inv, i) => (inv.debtor === f.key ? sum + now[i]! : sum), 0n);
        const owed = INVOICES.reduce((sum, inv, i) => (inv.seller === f.key ? sum + now[i]! : sum), 0n);
        const done = clear(k);
        const cls = ["tile", done ? "done" : "", s.focus === k ? "on" : "", s.impact && k === pim ? "impact" : ""].join(" ").trim();
        const [lx, ly, anchor] = o === "h" ? [u + g.along / 2 + 12, g.axis - 3, "start"] : [g.axis, u + g.along / 2 + 17, "middle"];
        return (
          <g
            key={f.key}
            className={cls}
            role="img"
            tabIndex={0}
            aria-label={t({
              tr: `${f.name}: ${formatEur(owes, "tr")} borçlu, ${formatEur(owed, "tr")} alacaklı`,
              en: `${f.name}: owes ${formatEur(owes, "en")}, is owed ${formatEur(owed, "en")}`,
            })}
            onMouseEnter={() => s.setFocus(k)}
            onMouseLeave={() => s.setFocus(null)}
            onFocus={() => s.setFocus(k)}
            onBlur={() => s.setFocus(null)}
          >
            <rect className="tile-ground" x={x} y={y} width={w} height={h} />
            <g className="pebbles" clipPath={`url(#${o}-clip-${f.key})`}>
              {pebbles.map(([c, r]) => (
                <rect key={`${c}-${r}`} x={ox + c * g.cell + 1} y={oy + r * g.cell + 1} width={g.cell - 2} height={g.cell - 2} rx={1.5} />
              ))}
            </g>
            <rect className="tile-edge" x={x} y={y} width={w} height={h} />
            <text className="tile-name" x={lx} y={ly} textAnchor={anchor as "start" | "middle"}>
              {f.name.split(" ")[0]}
            </text>
            <text className="tile-role" x={lx} y={ly + 17} textAnchor={anchor as "start" | "middle"}>
              {t(f.role)}
            </text>
          </g>
        );
      })}

      <text
        className={s.pinIn ? "pin-label" : "pin-label off"}
        textAnchor={o === "h" ? "start" : "end"}
        {...(o === "h" ? { x: uPim + 20, y: g.axis + pinOuter + 5 } : { x: head[0] + 12, y: uPim - 20 })}
      >
        {`Pim ${formatEur(STORY.round2.pim, lang)}`}
      </text>
      <text
        className={s.stage === 2 ? "cash-label" : "cash-label off"}
        textAnchor={o === "h" ? "middle" : "start"}
        {...(o === "h" ? { x: uKervan, y: g.axis + edge + 26 } : { x: g.axis + edge + 10, y: uKervan + 5 })}
      >
        {t({ tr: `+${formatEur(STORY.round2.ownCash, "tr")} nakit`, en: `+${formatEur(STORY.round2.ownCash, "en")} cash` })}
      </text>
    </svg>
  );
}

/** The open debt, counted between stages. */
function useCount(target: bigint) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setShown(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 900);
      const eased = 1 - Math.pow(1 - p, 3);
      const value = start + ((target - start) * BigInt(Math.round(eased * 1000))) / 1000n;
      const rounded = (value / (100n * EUR)) * 100n * EUR;
      setShown(p === 1 ? target : rounded);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = target;
    };
  }, [target]);
  return shown;
}

export function Hero() {
  const t = useT();
  const { lang } = useLang();
  const [stage, setStage] = useState<Stage>(0);
  const [tracing, setTracing] = useState<0 | 1 | 2>(0);
  const [pinIn, setPinIn] = useState(false);
  const [impact, setImpact] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const timers = useRef<number[]>([]);

  const play = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    setStage(0);
    setTracing(0);
    setPinIn(false);
    setImpact(false);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStage(2);
      setPinIn(true);
      return;
    }
    const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    at(1000, () => setTracing(1));
    at(1700, () => {
      setTracing(0);
      setStage(1);
    });
    at(3100, () => setPinIn(true));
    at(3750, () => setImpact(true));
    at(4100, () => {
      setImpact(false);
      setTracing(2);
    });
    at(4800, () => {
      setTracing(0);
      setStage(2);
    });
  }, []);

  useEffect(() => {
    play();
    const ids = timers;
    return () => ids.current.forEach((id) => window.clearTimeout(id));
  }, [play]);

  const open = [STORY.totalDebt, STORY.totalDebt - STORY.round1.closed, STORY.remaining][stage]!;
  const shown = useCount(open);
  const eur = (u: bigint) => formatEur(u, lang);
  const s: DiagramState = { stage, tracing, pinIn, impact, focus, setFocus };

  // The ledger as one bar, always in the same order: what set-off closed, the cash that moved, Pim's credit, and
  // what is still open. A segment that has not happened yet has zero width.
  const setOff = [0n, STORY.round1.closed, STORY.round1.closed + STORY.round2.closed - STORY.round2.ownCash - STORY.round2.pim][stage]!;
  const cash = stage === 2 ? STORY.round2.ownCash : 0n;
  const credit = stage === 2 ? STORY.round2.pim : 0n;
  const segments: { kind: string; value: bigint; label: string }[] = [
    { kind: "setoff", value: setOff, label: t({ tr: "Mahsup", en: "Set-off" }) },
    { kind: "cash", value: cash, label: t({ tr: "Nakit", en: "Cash" }) },
    { kind: "pim", value: credit, label: "Pim" },
    { kind: "left", value: open, label: t({ tr: "Açık", en: "Open" }) },
  ];
  const total = Number(STORY.totalDebt);
  let cursor = 0;

  const note = [
    t({ tr: "11 onaylı fatura, 6 firma", en: "11 accepted invoices, 6 firms" }),
    t({ tr: `1. tur: ${eur(STORY.round1.closed)} nakitsiz kapandı`, en: `Round 1: ${eur(STORY.round1.closed)} closed with no cash` }),
    t({
      tr: `2 turda ${eur(STORY.round1.closed + STORY.round2.closed)} kapandı; ${eur(STORY.round2.ownCash + STORY.round2.pim)}’i nakit ve Pim`,
      en: `2 rounds closed ${eur(STORY.round1.closed + STORY.round2.closed)}; ${eur(STORY.round2.ownCash + STORY.round2.pim)} of it cash and Pim`,
    }),
  ][stage];

  return (
    <section className="hero">
      <div className="wrap hero-top">
        <div className="hero-copy">
          <h1 className="display">{t({ tr: "Borç düğümünü tek işlemde çöz.", en: "Untie the debt knot in one transaction." })}</h1>
          <p className="lede">
            {t({
              tr: "Birbirine borçlu firmaların faturalarını tek işlemde mahsup eder, eksiği Pim tamamlar.",
              en: "Nets the invoices of firms that owe each other in one transaction; Pim lends the gap.",
            })}
          </p>
          <div className="hero-actions">
            <Link href="/sandbox" className="button button-primary">
              {t({ tr: "Sandbox’ı aç", en: "Open the sandbox" })}
            </Link>
            <a href={addressUrl(ADDRESSES.gordion)} className="text-link">
              {t({ tr: "Kontrat Fuji’de, doğrulanmış", en: "Verified contract on Fuji" })}
            </a>
          </div>
        </div>
        <div className="open-debt">
          <p className="open-debt-label">{t({ tr: "Açık borç", en: "Open debt" })}</p>
          <p className="open-debt-figure num" aria-hidden="true">
            {eur(shown)}
          </p>
          <p className="open-debt-note" aria-live="polite">
            <span className="visually-hidden">{eur(open)}. </span>
            {note}
          </p>
        </div>
      </div>

      <figure className="wrap knot">
        <div className="knot-h">
          <Diagram o="h" s={s} />
        </div>
        <div className="knot-v">
          <Diagram o="v" s={s} />
        </div>
        <figcaption className="knot-caption">
          {focus !== null ? (
            t({
              tr: `${FIRMS[focus]!.name}: ${eur(INVOICES.reduce((a, inv, i) => (inv.debtor === FIRMS[focus]!.key ? a + AMOUNTS[stage]![i]! : a), 0n))} borçlu, ${eur(INVOICES.reduce((a, inv, i) => (inv.seller === FIRMS[focus]!.key ? a + AMOUNTS[stage]![i]! : a), 0n))} alacaklı.`,
              en: `${FIRMS[focus]!.name} owes ${eur(INVOICES.reduce((a, inv, i) => (inv.debtor === FIRMS[focus]!.key ? a + AMOUNTS[stage]![i]! : a), 0n))} and is owed ${eur(INVOICES.reduce((a, inv, i) => (inv.seller === FIRMS[focus]!.key ? a + AMOUNTS[stage]![i]! : a), 0n))}.`,
            })
          ) : (
            <>
              {t({ tr: "Her bant bir onaylı fatura: borçludan alacaklıya gider, kalınlığı tutarıdır. ", en: "Each band is an accepted invoice from debtor to seller; its width is the amount. " })}
              <span className="if-hover">{t({ tr: "Bir firmanın üzerine gelin.", en: "Point at a firm." })}</span>
              <span className="if-touch">{t({ tr: "Bir firmaya dokunun.", en: "Tap a firm." })}</span>
            </>
          )}
        </figcaption>
      </figure>

      <div className="wrap ledger">
        <div className="ledger-bar" role="img" aria-label={segments.filter((g) => g.value > 0n).map((g) => `${g.label} ${eur(g.value)}`).join(", ")}>
          {segments.map((g) => {
            const left = (cursor / total) * 100;
            const width = Number(g.value) / total;
            cursor += Number(g.value);
            return (
              <span
                key={g.kind}
                className={`seg seg-${g.kind}`}
                style={{ transform: `translateX(${left}%) scaleX(${width})` }}
                title={`${g.label} ${eur(g.value)}`}
              />
            );
          })}
        </div>
        <button type="button" className="replay" onClick={play} aria-label={t({ tr: "Turları tekrar oynat", en: "Replay the rounds" })}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4 12a8 8 0 1 0 2.4-5.7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
            <path d="M3 3v6h6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
          </svg>
        </button>
        <ul className="ledger-labels num">
          {segments
            .filter((g) => g.value > 0n)
            .map((g) => (
              <li key={g.kind} className={`lab-${g.kind}`}>
                <span>{g.label}</span> {eur(g.value)}
              </li>
            ))}
        </ul>
      </div>
      <MosaicBorder tall />
    </section>
  );
}
