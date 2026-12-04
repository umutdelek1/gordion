"use client";

import { FIRMS, INVOICES } from "@/lib/demo";
import { STORY } from "@/lib/story";
import { EUR, formatEur } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";

/*
  The demo cluster as a network that the scroll unties. Everything follows p (0 → 1), how far the story has scrolled:
  the tangle of 11 invoices; round 1 sets off the loops it can close with no cash; round 2 brings Kervan's cash and
  the Pim vault, which sits at the centre and lends to Marmara; the firms settle into a ring with what is left.
  Which invoice closes in which round comes from the solver (lib/story.ts), not from constants here.
*/

const ss = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
type Pt = [number, number];
const lerp = (u: Pt, v: Pt, k: number): Pt => [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k];

const N = FIRMS.length;
const CENTRE: Pt = [50, 52];
const TILT = (-12 * Math.PI) / 180;
const ellipse = (th: number, rx: number, ry: number): Pt => {
  const ex = rx * Math.cos(th);
  const ey = ry * Math.sin(th);
  return [CENTRE[0] + ex * Math.cos(TILT) - ey * Math.sin(TILT), CENTRE[1] + ex * Math.sin(TILT) + ey * Math.cos(TILT)];
};

// Tangle: the firms where the story starts. Circle: round 1 and 2. Ring: what is left.
const TANGLE: Pt[] = [
  [22, 18],
  [76, 16],
  [46, 44],
  [14, 66],
  [84, 58],
  [58, 86],
];
const CIRCLE: Pt[] = FIRMS.map((_, i) => {
  const th = (i / N) * Math.PI * 2 - Math.PI / 2;
  return [CENTRE[0] + 34 * Math.cos(th), CENTRE[1] + 34 * Math.sin(th)];
});
const RING: Pt[] = FIRMS.map((_, i) => ellipse((i / N) * Math.PI * 2 - Math.PI / 2, 40, 24));

const index = (key: string) => FIRMS.findIndex((f) => f.key === key);
const afterR1 = STORY.start.map((o, i) => o - (STORY.round1.x[i] as bigint));
/** 0: closed in round 1, 1: closed in round 2, 2: still open. */
const LEVEL = INVOICES.map((_, i) => (afterR1[i] === 0n ? 0 : STORY.afterR2[i] === 0n ? 1 : 2));
const maxEur = Math.max(...INVOICES.map((i) => i.eur));
const MARMARA = index("marmara");

let seed = 11;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const DUST = Array.from({ length: 44 }, (_, j) => ({
  a: [6 + rnd() * 88, 6 + rnd() * 88] as Pt,
  c: ellipse((j / 44) * Math.PI * 2, 40, 24),
  s: rnd() < 0.3 ? 3 : 2,
}));

function Edge({ from, to, h, opacity, colour, dashed, delay }: { from: Pt; to: Pt; h: number; opacity: number; colour: string; dashed?: boolean; delay: number }) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return (
    <div
      className="edge"
      style={{
        left: `${from[0]}%`,
        top: `${from[1]}%`,
        width: `${Math.hypot(dx, dy)}%`,
        height: `${h}px`,
        marginTop: `${-h / 2}px`,
        transform: `rotate(${(Math.atan2(dy, dx) * 180) / Math.PI}deg)`,
        opacity,
      }}
    >
      <i
        style={{
          animationDelay: `${delay}ms`,
          background: dashed ? `repeating-linear-gradient(90deg, ${colour} 0 6px, transparent 6px 10px)` : colour,
        }}
      />
    </div>
  );
}

export function Network({ p }: { p: number }) {
  const t = useT();
  const { lang } = useLang();
  const kAB = ss(0.18, 0.42, p);
  const kBC = ss(0.58, 0.74, p);
  const pos = TANGLE.map((a, i) => lerp(lerp(a, CIRCLE[i]!, kAB), RING[i]!, kBC));
  const fades: ([number, number] | null)[] = [[0.2, 0.34], [0.4, 0.54], null];
  const pimIn = ss(0.38, 0.48, p);

  let open = 0;
  const edges = INVOICES.map((inv, j) => {
    const lv = LEVEL[j]!;
    const f = fades[lv];
    const opacity = (lv === 2 ? 0.95 : 0.6) * (f ? 1 - ss(f[0], f[1], p) : 1);
    if (opacity > 0.15) open++;
    const h = 1.1 + 1.7 * Math.sqrt(inv.eur / maxEur) + (lv === 2 ? 1.4 * kBC : 0);
    return { j, lv, opacity, h, from: pos[index(inv.debtor)]!, to: pos[index(inv.seller)]! };
  });

  const outstanding = STORY.totalDebt - BigInt(Math.round(Number(STORY.round1.closed / EUR) * ss(0.2, 0.34, p))) * EUR - BigInt(Math.round(Number(STORY.round2.closed / EUR) * ss(0.4, 0.54, p))) * EUR;
  const shown = (outstanding / (100n * EUR)) * 100n * EUR;
  const dustK1 = ss(0.26, 0.6, p);
  const dustO = 0.6 * (1 - 0.7 * ss(0.8, 0.95, p));
  const phase =
    p < 0.2
      ? t({ tr: "0. TUR · DÜĞÜM", en: "ROUND 0 · TANGLED" })
      : p < 0.38
        ? t({ tr: "1. TUR · MAHSUP", en: "ROUND 1 · SET-OFF" })
        : p < 0.58
          ? t({ tr: "2. TUR · NAKİT + PİM", en: "ROUND 2 · CASH + PIM" })
          : t({ tr: "KALAN · 2 FATURA", en: "LEFT · 2 INVOICES" });
  const leftLabels = kBC > 0.6;
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

  return (
    <aside className="net-col" aria-label={t({ tr: "Demo kümenin borç ağı", en: "The demo cluster's debt network" })}>
      <div className="net-head">
        <span>{t({ tr: "KÜME · 6 FİRMA", en: "CLUSTER · 6 FIRMS" })}</span>
        <span className="phase">{phase}</span>
      </div>
      <div
        className="stage"
        role="img"
        aria-label={t({
          tr: "Altı firmanın borç ağı: on bir fatura iki turda ikiye iniyor; Pim Kasası ortada Marmara’ya kredi veriyor.",
          en: "Six firms’ debt network: eleven invoices fall to two over two rounds; the Pim vault in the centre lends to Marmara.",
        })}
      >
        <svg className="orbit" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <ellipse
            cx={CENTRE[0]}
            cy={CENTRE[1]}
            rx="40"
            ry="24"
            transform={`rotate(-12 ${CENTRE[0]} ${CENTRE[1]})`}
            fill="none"
            style={{ stroke: "var(--dot)" }}
            strokeWidth=".35"
            strokeDasharray=".4 1.6"
            strokeLinecap="round"
            opacity={Math.max(0, 0.12 + 0.6 * kBC).toFixed(3)}
          />
        </svg>
        {DUST.map((d, j) => {
          const xy = lerp(d.a, d.c, dustK1);
          return (
            <div key={j} className="dust" style={{ width: d.s, height: d.s, left: `${xy[0]}%`, top: `${xy[1]}%`, opacity: dustO }}>
              <i style={{ animationDelay: `${300 + j * 18}ms` }} />
            </div>
          );
        })}
        {edges.map((e) => (
          <Edge key={e.j} from={e.from} to={e.to} h={e.h} opacity={e.opacity} colour={e.lv === 2 ? "var(--net)" : "var(--edge)"} delay={700 + e.j * 70} />
        ))}
        <Edge from={CENTRE} to={pos[MARMARA]!} h={2.2} opacity={pimIn} colour="var(--pim)" dashed delay={0} />

        {leftLabels &&
          edges
            .filter((e) => e.lv === 2)
            .map((e) => {
              const m = mid(e.from, e.to);
              return (
                <div key={`l${e.j}`} className="node" style={{ left: `${m[0]}%`, top: `${m[1]}%`, opacity: ss(0.66, 0.74, p) }}>
                  <span className="edge-amt num">{formatEur(STORY.afterR2[e.j] as bigint, lang)}</span>
                </div>
              );
            })}

        {FIRMS.map((f, i) => (
          <div key={f.key} className="node" style={{ left: `${pos[i]![0]}%`, top: `${pos[i]![1]}%` }}>
            <div className="pill" style={{ animationDelay: `${i * 110}ms` }}>
              <b />
              <span>{t(f.role)}</span>
            </div>
          </div>
        ))}
        <div
          className="node"
          style={{ left: `${CENTRE[0]}%`, top: `${CENTRE[1]}%`, opacity: pimIn, transform: `translate(-50%, -50%) scale(${0.6 + 0.4 * pimIn})` }}
        >
          <div className="pill pim">
            <b />
            <span>
              Pim <span className="num">{formatEur(STORY.round2.pim, lang)}</span>
            </span>
          </div>
        </div>
      </div>
      <div className="net-foot">
        <div>
          <div className="label">{t({ tr: "AÇIK BORÇ", en: "OUTSTANDING" })}</div>
          <div className="out num">{formatEur(shown, lang)}</div>
        </div>
        <div className="facts">
          <div>
            {t({ tr: "Açık fatura · ", en: "Open invoices · " })}
            <b className="num">{open}</b>
          </div>
          <div>
            {t({ tr: "Kapanış ", en: "Settles on " })}
            <span className="gold">{t({ tr: "Avalanche’ta", en: "Avalanche" })}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
