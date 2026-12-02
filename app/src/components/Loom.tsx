"use client";

import { useState } from "react";
import { FIRMS, INVOICES } from "@/lib/demo";
import { STORY } from "@/lib/story";
import { useT } from "@/lib/i18n";

const SIZE = 640;
const C = SIZE / 2;
const R = 196;

/** Firm positions on a ring, Anka at the top, clockwise in supply-chain order. */
const POS = FIRMS.map((_, i) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / FIRMS.length;
  return { x: C + R * Math.cos(a), y: C + R * Math.sin(a), a };
});
const at = (key: string) => POS[FIRMS.findIndex((f) => f.key === key)]!;

const maxEur = Math.max(...INVOICES.map((i) => i.eur));

/** A thread between two firms, pulled toward the centre (tight) or bowed outward (slack, once it is closed). */
function threadPath(i: number, slack: boolean) {
  const inv = INVOICES[i]!;
  const a = at(inv.debtor);
  const b = at(inv.seller);
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  // Each thread gets its own bend so parallel debts do not overlap.
  const twist = ((i % 3) - 1) * 26;
  const pull = slack ? -0.35 : 0.72;
  const cx = mx + (C - mx) * pull + twist;
  const cy = my + (C - my) * pull - twist;
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}

type Fate = "round1" | "round2" | "open";

function fate(i: number): Fate {
  const start = STORY.start[i] as bigint;
  if ((STORY.round1.x[i] as bigint) === start) return "round1";
  if ((STORY.round1.x[i] as bigint) + (STORY.round2.x[i] as bigint) === start) return "round2";
  return "open";
}

export function Loom() {
  const t = useT();
  const [run, setRun] = useState(0);
  return (
    <figure className="loom">
      <svg
        key={run}
        viewBox={`-40 0 ${SIZE + 80} ${SIZE}`}
        role="img"
        aria-label={t({
          tr: "Altı tekstil firması arasındaki borç ipleri. Önce döngüler nakitsiz kapanır, sonra pim çekilir ve zincirin geri kalanı çözülür.",
          en: "Debt threads between six textile firms. Loops close first without cash, then the pin is pulled and the rest of the chain comes loose.",
        })}
      >
        <g className="threads">
          {INVOICES.map((inv, i) => {
            const f = fate(i);
            const width = 2 + 9 * Math.sqrt(inv.eur / maxEur);
            return (
              <path
                key={inv.number}
                className={`thread thread-${f}`}
                d={threadPath(i, false)}
                style={
                  {
                    "--w": `${width.toFixed(2)}px`,
                    "--i": i,
                    "--slack": `path("${threadPath(i, true)}")`,
                  } as React.CSSProperties
                }
              />
            );
          })}
        </g>
        <g className="pin" aria-hidden="true">
          <rect x={C - 5} y={C - 46} width={10} height={92} rx={5} />
          <circle cx={C} cy={C - 46} r={11} />
        </g>
        {FIRMS.map((f, i) => {
          const p = POS[i]!;
          const lx = C + (R + 44) * Math.cos(p.a);
          const ly = C + (R + 44) * Math.sin(p.a);
          const anchor = Math.abs(Math.cos(p.a)) < 0.2 ? "middle" : Math.cos(p.a) > 0 ? "start" : "end";
          return (
            <g key={f.key} className="firm">
              <circle cx={p.x} cy={p.y} r={13} />
              <text x={lx} y={ly - 4} textAnchor={anchor} className="firm-name">
                {f.name}
              </text>
              <text x={lx} y={ly + 16} textAnchor={anchor} className="firm-role">
                {t(f.role)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        <span>
          {t({
            tr: "Simülasyon: altı firma arasında on bir fatura. Önce döngüler nakitsiz kapanır, sonra Pim zinciri çözer.",
            en: "Simulation: eleven invoices between six firms. Loops close first with no cash, then Pim unties the chain.",
          })}
        </span>
        <button type="button" className="link-button" onClick={() => setRun((r) => r + 1)}>
          {t({ tr: "Tekrar oynat", en: "Play again" })}
        </button>
      </figcaption>
    </figure>
  );
}
