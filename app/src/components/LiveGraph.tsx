"use client";

import { FIRMS, type FirmKey } from "@/lib/demo";
import { EUR, formatEur } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";

/*
  The visitor's cluster as it stands on chain: six firms around the Pim vault, one line per invoice from the debtor to
  the seller, as thick as what is still open. The faint track behind each line is the invoice's full amount, so what
  has closed shows as the gap. Lines in the solver's current plan glow; the vault's loans are dashed.
*/

export interface GraphInvoice {
  id: string;
  number: string;
  seller: FirmKey;
  debtor: FirmKey;
  amount: bigint;
  outstanding: bigint;
}

const W = 600;
const H = 430;
const C = { x: W / 2, y: H / 2 + 6 };
const short: Record<FirmKey, string> = { oreke: "Öreke", cozgu: "Çözgü", kokboya: "Kökboya", teyel: "Teyel", bohca: "Bohça", arasta: "Arasta" };

const POS: Record<FirmKey, { x: number; y: number }> = Object.fromEntries(
  FIRMS.map((f, i) => {
    const th = (i / FIRMS.length) * Math.PI * 2 - Math.PI / 2 - Math.PI / 6;
    return [f.key, { x: C.x + 228 * Math.cos(th), y: C.y + 160 * Math.sin(th) }];
  }),
) as Record<FirmKey, { x: number; y: number }>;

const MAX = 74_000n * EUR;
const width = (v: bigint) => (v <= 0n ? 0 : 1.6 + 9 * Math.sqrt(Number(v) / Number(MAX)));

function curve(a: FirmKey, b: FirmKey, k: number) {
  const p = POS[a];
  const q = POS[b];
  const mx = (p.x + q.x) / 2;
  const my = (p.y + q.y) / 2;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  // Lines between the same two firms bow to opposite sides, one per direction, a little more for each extra invoice.
  const side = a < b ? 1 : -1;
  const bow = (26 + 16 * k) * side;
  const cx = mx + (-dy / len) * bow;
  const cy = my + (dx / len) * bow;
  return { d: `M ${p.x} ${p.y} Q ${cx} ${cy} ${q.x} ${q.y}`, lx: (p.x + 2 * cx + q.x) / 4, ly: (p.y + 2 * cy + q.y) / 4 };
}

export function LiveGraph({
  invoices,
  plan,
  loans,
  draws,
}: {
  invoices: GraphInvoice[];
  /** x per invoice id in the solver's current plan. */
  plan?: Record<string, bigint>;
  /** What each firm owes the vault now. */
  loans: Partial<Record<FirmKey, bigint>>;
  /** Pim draws in the current plan. */
  draws?: Partial<Record<FirmKey, bigint>>;
}) {
  const t = useT();
  const { lang } = useLang();
  const eur = (v: bigint) => formatEur(v, lang);
  const seen = new Map<string, number>();
  const edges = invoices.map((inv) => {
    const pair = `${inv.debtor}>${inv.seller}`;
    const k = seen.get(pair) ?? 0;
    seen.set(pair, k + 1);
    return { inv, ...curve(inv.debtor, inv.seller, k), x: plan?.[inv.id.toLowerCase()] ?? 0n };
  });
  const credit = FIRMS.map((f) => ({ firm: f.key, owed: loans[f.key] ?? 0n, draw: draws?.[f.key] ?? 0n })).filter((c) => c.owed > 0n || c.draw > 0n);

  return (
    <svg
      className="live-graph"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={t({
        tr: `Kümen: ${invoices.length} fatura, açık tutar ${eur(invoices.reduce((a, i) => a + i.outstanding, 0n))}`,
        en: `Your cluster: ${invoices.length} invoices, ${eur(invoices.reduce((a, i) => a + i.outstanding, 0n))} open`,
      })}
    >

      {edges.map((e) => (
        <path key={`t-${e.inv.id}`} d={e.d} className="lg-track" strokeWidth={width(e.inv.amount)} />
      ))}
      {edges.map((e) => (
        <path
          key={`o-${e.inv.id}`}
          d={e.d}
          className={`lg-edge${e.x > 0n ? " planned" : ""}`}
          strokeWidth={width(e.inv.outstanding)}
          style={{ opacity: e.inv.outstanding > 0n ? 1 : 0 }}
        >
          <title>
            {`${e.inv.number}: ${short[e.inv.debtor]} → ${short[e.inv.seller]}, ${t({ tr: "açık", en: "open" })} ${eur(e.inv.outstanding)} / ${eur(e.inv.amount)}`}
          </title>
        </path>
      ))}
      {edges
        .filter((e) => e.x > 0n)
        .map((e) => (
          <g key={`x-${e.inv.id}`} className="lg-x">
            <rect x={e.lx - 34} y={e.ly - 10} width={68} height={20} rx={10} />
            <text x={e.lx} y={e.ly + 4} textAnchor="middle">
              −{eur(e.x).replace(/,00$|\.00$/, "")}
            </text>
          </g>
        ))}

      {credit.map((c) => {
        const p = POS[c.firm];
        const mx = (C.x + p.x) / 2;
        const my = (C.y + p.y) / 2;
        return (
          <g key={`c-${c.firm}`} className={`lg-loan${c.draw > 0n ? " planned" : ""}`}>
            <line x1={C.x} y1={C.y} x2={p.x} y2={p.y} />
            <rect x={mx - 42} y={my - 10} width={84} height={20} rx={10} />
            <text x={mx} y={my + 4} textAnchor="middle">
              {c.draw > 0n ? `+${eur(c.draw)}` : eur(c.owed)}
            </text>
          </g>
        );
      })}

      <g className="lg-vault">
        <circle cx={C.x} cy={C.y} r={26} />
        <text x={C.x} y={C.y + 5} textAnchor="middle">
          Pim
        </text>
        {invoices.length > 0 && invoices.every((i) => i.outstanding === 0n) && (
          <text className="lg-done" x={C.x} y={C.y + 54} textAnchor="middle">
            {t({ tr: "bütün faturalar kapandı", en: "every invoice closed" })}
          </text>
        )}
      </g>

      {FIRMS.map((f) => {
        const p = POS[f.key];
        const below = p.y > C.y;
        return (
          <g key={f.key} className="lg-firm">
            <circle cx={p.x} cy={p.y} r={8} />
            <text x={p.x} y={below ? p.y + 26 : p.y - 16} textAnchor="middle">
              {short[f.key]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
