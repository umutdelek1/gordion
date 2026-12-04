"use client";

import { FIRMS, type FirmKey } from "@/lib/demo";
import { EUR, formatEur } from "@/lib/format";
import { useEffect, useState } from "react";
import { useLang, useT } from "@/lib/i18n";

/*
  The visitor's cluster as it stands on chain, in the landing page's visual language: six firms as pills around the
  Pim vault, each with its net position under it. Invoices between the same two firms in the same direction are drawn
  as one line from the debtor to the seller, as thick as what is still open, with an arrow for the direction; the faint
  track behind it is the full amount, so what has closed shows as the gap. Lines in the solver's current plan turn gold,
  move, and carry the amount they will close; the vault's loans are dashed gold from the centre.
*/

export interface GraphInvoice {
  id: string;
  number: string;
  seller: FirmKey;
  debtor: FirmKey;
  amount: bigint;
  outstanding: bigint;
}

const short: Record<FirmKey, string> = { oreke: "Öreke", cozgu: "Çözgü", kokboya: "Kökboya", teyel: "Teyel", bohca: "Bohça", arasta: "Arasta" };

/** Wide layout for the side panel; a taller one for phones, so labels stay readable when the drawing shrinks. */
function layout(compact: boolean) {
  const W = compact ? 400 : 640;
  const H = compact ? 480 : 400;
  const rx = compact ? 140 : 236;
  const ry = compact ? 180 : 138;
  // Wide: two firms on the middle row, left and right. Phone: one at the top and one at the bottom, so the middle row
  // holds only the vault.
  const turn = compact ? 0 : Math.PI / 6;
  const C = { x: W / 2, y: H / 2 };
  // Supply-chain order around the ring: yarn, weaving, dyeing, garments, packaging, retail.
  const POS = Object.fromEntries(
    FIRMS.map((f, i) => {
      const th = (i / FIRMS.length) * Math.PI * 2 - Math.PI / 2 - turn;
      return [f.key, { x: C.x + rx * Math.cos(th), y: C.y + ry * Math.sin(th) }];
    }),
  ) as Record<FirmKey, { x: number; y: number }>;
  return { W, H, rx, ry, C, POS };
}
type Layout = ReturnType<typeof layout>;
const WIDE = layout(false);
const COMPACT = layout(true);

function useCompact() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 600px)");
    const on = () => setCompact(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return compact;
}

const MAX = 74_000n * EUR;
const width = (v: bigint) => (v <= 0n ? 0 : 1.4 + 5.2 * Math.sqrt(Math.min(1, Number(v) / Number(MAX))));
const pillW = (label: string) => 34 + label.length * 8.1;
const PILL_H = 32;

type Pt = { x: number; y: number };
const quad = (p: Pt, c: Pt, q: Pt, t: number): Pt => ({
  x: (1 - t) ** 2 * p.x + 2 * (1 - t) * t * c.x + t ** 2 * q.x,
  y: (1 - t) ** 2 * p.y + 2 * (1 - t) * t * c.y + t ** 2 * q.y,
});
const tangent = (p: Pt, c: Pt, q: Pt, t: number): Pt => ({
  x: 2 * (1 - t) * (c.x - p.x) + 2 * t * (q.x - c.x),
  y: 2 * (1 - t) * (c.y - p.y) + 2 * t * (q.y - c.y),
});

/**
 * A line from debtor to seller. The bow is measured from the debtor's side, so when two firms owe each other the
 * two lines bow to opposite sides and never overlap.
 */
function curve(L: Layout, a: FirmKey, b: FirmKey, both: boolean) {
  const p = L.POS[a];
  const q = L.POS[b];
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const bow = both ? 30 : 14;
  const c = { x: (p.x + q.x) / 2 + (-dy / len) * bow, y: (p.y + q.y) / 2 + (dx / len) * bow };
  // When two firms owe each other, each chip sits nearer its own debtor, so the pair's two chips land apart.
  const mid = quad(p, c, q, both ? 0.3 : 0.5);
  const at = quad(p, c, q, 0.62);
  const tg = tangent(p, c, q, 0.62);
  return { d: `M ${p.x} ${p.y} Q ${c.x} ${c.y} ${q.x} ${q.y}`, mid, at, angle: (Math.atan2(tg.y, tg.x) * 180) / Math.PI };
}

export function LiveGraph({
  invoices,
  plan,
  loans,
  draws,
  hint,
}: {
  invoices: GraphInvoice[];
  /** Shown under the vault while the cluster has no invoices yet. */
  hint?: string;
  /** x per invoice id in the solver's current plan. */
  plan?: Record<string, bigint>;
  /** What each firm owes the vault now. */
  loans: Partial<Record<FirmKey, bigint>>;
  /** Pim draws in the current plan. */
  draws?: Partial<Record<FirmKey, bigint>>;
}) {
  const t = useT();
  const { lang } = useLang();
  const L = useCompact() ? COMPACT : WIDE;
  const { W, H, C, POS } = L;
  const eur = (v: bigint) => formatEur(v, lang);
  const signed = (v: bigint) => (v > 0n ? "+" : v < 0n ? "−" : "") + eur(v < 0n ? -v : v);

  // One edge per debtor → seller pair.
  const groups = new Map<string, { debtor: FirmKey; seller: FirmKey; amount: bigint; open: bigint; x: bigint; list: GraphInvoice[] }>();
  for (const inv of invoices) {
    const key = `${inv.debtor}>${inv.seller}`;
    const g = groups.get(key) ?? { debtor: inv.debtor, seller: inv.seller, amount: 0n, open: 0n, x: 0n, list: [] };
    g.amount += inv.amount;
    g.open += inv.outstanding;
    g.x += plan?.[inv.id.toLowerCase()] ?? 0n;
    g.list.push(inv);
    groups.set(key, g);
  }
  const edges = [...groups.values()].map((g) => ({ ...g, ...curve(L, g.debtor, g.seller, groups.has(`${g.seller}>${g.debtor}`)) }));

  // Net position per firm on what is still open: receivable minus payable.
  const net = Object.fromEntries(FIRMS.map((f) => [f.key, 0n])) as Record<FirmKey, bigint>;
  for (const inv of invoices) {
    net[inv.seller] += inv.outstanding;
    net[inv.debtor] -= inv.outstanding;
  }
  const active = new Set(invoices.flatMap((i) => [i.debtor, i.seller]));

  const credit = FIRMS.map((f) => ({ firm: f.key, owed: loans[f.key] ?? 0n, draw: draws?.[f.key] ?? 0n })).filter((c) => c.owed > 0n || c.draw > 0n);
  const allClosed = invoices.length > 0 && invoices.every((i) => i.outstanding === 0n);
  const openTotal = invoices.reduce((a, i) => a + i.outstanding, 0n);
  const vaultLabel = t({ tr: "Pim Kasası", en: "Pim vault" });
  const vw = pillW(vaultLabel) + 6;

  return (
    <figure className="lg">
      <svg
        className="live-graph"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={t({
          tr: `Kümen: ${invoices.length} fatura, açık tutar ${eur(openTotal)}`,
          en: `Your cluster: ${invoices.length} invoices, ${eur(openTotal)} open`,
        })}
      >
        <ellipse className="lg-orbit" cx={C.x} cy={C.y} rx={L.rx} ry={L.ry} />

        {edges.map((e) => (
          <path key={`t-${e.debtor}${e.seller}`} d={e.d} className="lg-track" strokeWidth={width(e.amount) + 2} />
        ))}

        {credit.map((c) => {
          const p = POS[c.firm];
          return <line key={`cl-${c.firm}`} className={`lg-loan${c.draw > 0n ? " planned" : ""}`} x1={C.x} y1={C.y} x2={p.x} y2={p.y} />;
        })}

        {edges.map((e) => {
          const planned = e.x > 0n;
          const closed = e.open === 0n;
          return (
            <g key={`e-${e.debtor}${e.seller}`} className={`lg-e${planned ? " planned" : ""}${closed ? " closed" : ""}`}>
              {!closed && <path d={e.d} className="lg-edge" strokeWidth={planned ? Math.min(4, width(e.open)) : width(e.open)} />}
              {!closed && (
                <path
                  className="lg-arrow"
                  d="M -5 -4.5 L 5 0 L -5 4.5 Z"
                  transform={`translate(${e.at.x.toFixed(1)} ${e.at.y.toFixed(1)}) rotate(${e.angle.toFixed(1)})`}
                />
              )}
              <title>
                {`${short[e.debtor]} → ${short[e.seller]}: ${t({ tr: "açık", en: "open" })} ${eur(e.open)} / ${eur(e.amount)}\n` +
                  e.list.map((i) => `${i.number}  ${eur(i.outstanding)} / ${eur(i.amount)}`).join("\n")}
              </title>
            </g>
          );
        })}

        {edges
          .filter((e) => e.x > 0n)
          .map((e) => {
            const label = `−${eur(e.x)}`;
            const w = 18 + label.length * 6.9;
            return (
              <g key={`x-${e.debtor}${e.seller}`} className="lg-chip">
                <rect x={e.mid.x - w / 2} y={e.mid.y - 11} width={w} height={22} rx={11} />
                <text x={e.mid.x} y={e.mid.y + 4} textAnchor="middle">
                  {label}
                </text>
              </g>
            );
          })}

        {credit.map((c) => {
          const p = POS[c.firm];
          const m = { x: (C.x + p.x) / 2, y: (C.y + p.y) / 2 };
          const label = c.draw > 0n ? `+${eur(c.draw)}` : eur(c.owed);
          const w = 18 + label.length * 6.9;
          return (
            <g key={`cc-${c.firm}`} className="lg-chip pim">
              <rect x={m.x - w / 2} y={m.y - 11} width={w} height={22} rx={11} />
              <text x={m.x} y={m.y + 4} textAnchor="middle">
                {label}
              </text>
            </g>
          );
        })}

        <g className={`lg-vault${credit.length > 0 ? " lending" : ""}`}>
          <rect x={C.x - vw / 2} y={C.y - PILL_H / 2} width={vw} height={PILL_H} rx={PILL_H / 2} />
          <rect className="lg-vault-mark" x={C.x - vw / 2 + 14} y={C.y - 4} width={8} height={8} rx={1.5} />
          <text x={C.x + 7} y={C.y + 5} textAnchor="middle">
            {vaultLabel}
          </text>
          {invoices.length === 0 && hint && (
            <text className="lg-done" x={C.x} y={C.y + 40} textAnchor="middle">
              {hint}
            </text>
          )}
          {allClosed && (
            <text className="lg-done" x={C.x} y={C.y + 40} textAnchor="middle">
              {t({ tr: "bütün faturalar kapandı", en: "every invoice closed" })}
            </text>
          )}
        </g>

        {FIRMS.map((f) => {
          const p = POS[f.key];
          const label = short[f.key];
          const w = pillW(label);
          const n = net[f.key];
          // Firms on the left and right edges carry their figure below, clear of the lines leaving them sideways.
          const below = p.y >= C.y - 1 && !(L === COMPACT && Math.abs(p.x - C.x) < 1 && p.y < C.y);
          return (
            <g key={f.key} className={`lg-firm${active.has(f.key) ? "" : " idle"}`}>
              <rect x={p.x - w / 2} y={p.y - PILL_H / 2} width={w} height={PILL_H} rx={PILL_H / 2} />
              <circle cx={p.x - w / 2 + 16} cy={p.y} r={4.5} />
              <text className="lg-name" x={p.x + 7} y={p.y + 5} textAnchor="middle">
                {label}
              </text>
              {active.has(f.key) && n !== 0n && (
                <text className={`lg-net ${n > 0n ? "pos" : "neg"}`} x={p.x} y={below ? p.y + 34 : p.y - 24} textAnchor="middle">
                  {t({ tr: "net ", en: "net " })}
                  {signed(n)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="lg-legend">
        <span>
          <i className="k-open" aria-hidden="true" />
          {t({ tr: "açık fatura, borçludan alacaklıya", en: "open invoice, debtor to seller" })}
        </span>
        <span>
          <i className="k-plan" aria-hidden="true" />
          {t({ tr: "solver’ın planı", en: "the solver’s plan" })}
        </span>
        <span>
          <i className="k-pim" aria-hidden="true" />
          {t({ tr: "Pim kredisi", en: "Pim credit" })}
        </span>
      </figcaption>
    </figure>
  );
}
