"use client";

import { useLang, useT } from "@/lib/i18n";

/*
  Small single-series charts beside the facts and in the Pim section. One hue per chart (brick for debt and its cost,
  bronze for Pim), values in text inks, a <title> on every mark for hover, recessive axes.
*/

const W = 360;
const X0 = 112;
const X1 = 332;

function Axis({ max, step, unit, y }: { max: number; step: number; unit: string; y: number }) {
  const ticks: number[] = [];
  for (let v = 0; v <= max; v += step) ticks.push(v);
  const x = (v: number) => X0 + ((X1 - X0) * v) / max;
  return (
    <g className="chart-axis">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={8} y2={y - 14} />
          <text x={x(v)} y={y} textAnchor="middle">
            {v}
          </text>
        </g>
      ))}
      <text x={X0 - 10} y={y} textAnchor="end">
        {unit}
      </text>
    </g>
  );
}

interface Row {
  label: string;
  from: number;
  to: number;
  value: string;
  title: string;
}

function RangeRows({ rows, max }: { rows: Row[]; max: number }) {
  const x = (v: number) => X0 + ((X1 - X0) * v) / max;
  return (
    <>
      {rows.map((r, i) => {
        const y = 22 + i * 26;
        const right = x(r.to) + 6;
        const fits = right + r.value.length * 6.4 < W;
        return (
          <g key={r.label}>
            <text className="chart-label" x={X0 - 10} y={y + 4} textAnchor="end">
              {r.label}
            </text>
            <rect className="chart-bar" x={x(r.from)} y={y - 4} width={Math.max(8, x(r.to) - x(r.from))} height={8} rx={4}>
              <title>{r.title}</title>
            </rect>
            <text className="chart-value" x={fits ? right : x(r.from) - 6} y={y + 4} textAnchor={fits ? "start" : "end"}>
              {r.value}
            </text>
          </g>
        );
      })}
    </>
  );
}

export function TermsChart() {
  const t = useT();
  const rows: Row[] = [
    { label: "2021", from: 45, to: 60, value: "45–60", title: t({ tr: "2021: 45–60 gün", en: "2021: 45–60 days" }) },
    { label: "2025", from: 60, to: 95, value: "60–95", title: t({ tr: "2025: 60–95 gün", en: "2025: 60–95 days" }) },
    {
      label: t({ tr: "Dayanıklı, 2025", en: "Durables, 2025" }),
      from: 110,
      to: 120,
      value: "110–120",
      title: t({ tr: "Dayanıklı tüketim, 2025: 110–120 gün", en: "Durable goods, 2025: 110–120 days" }),
    },
  ];
  return (
    <figure className="chart">
      <figcaption>{t({ tr: "Ortalama ödeme vadesi", en: "Average payment terms" })}</figcaption>
      <svg viewBox={`0 0 ${W} 112`} role="img" aria-label={rows.map((r) => r.title).join("; ")}>
        <Axis max={120} step={30} unit={t({ tr: "gün", en: "days" })} y={106} />
        <RangeRows rows={rows} max={120} />
      </svg>
    </figure>
  );
}

export function ChequesChart() {
  const t = useT();
  // The source gives TRY 308 bn and +49% on a year earlier; the earlier figure is 308 / 1.49.
  const before = Math.round(308 / 1.49);
  const rows: Row[] = [
    { label: t({ tr: "Oca–Eki 2025", en: "Jan–Oct 2025" }), from: 0, to: before, value: `≈${before}`, title: t({ tr: `Ocak–Ekim 2025: yaklaşık ${before} milyar TL`, en: `Jan–Oct 2025: about TRY ${before} bn` }) },
    { label: t({ tr: "Oca–Eki 2026", en: "Jan–Oct 2026" }), from: 0, to: 308, value: "308", title: t({ tr: "Ocak–Ekim 2026: 308 milyar TL", en: "Jan–Oct 2026: TRY 308 bn" }) },
  ];
  return (
    <figure className="chart">
      <figcaption>{t({ tr: "Karşılıksız çek tutarı", en: "Bounced cheques" })}</figcaption>
      <svg viewBox={`0 0 ${W} 86`} role="img" aria-label={rows.map((r) => r.title).join("; ")}>
        <Axis max={400} step={100} unit={t({ tr: "milyar TL", en: "TRY bn" })} y={80} />
        <RangeRows rows={rows} max={400} />
      </svg>
    </figure>
  );
}

export function CarryChart() {
  const t = useT();
  const { lang } = useLang();
  const principal = 100_000;
  const days = 90;
  // Simple interest at the commercial loan rate the fact cites.
  const cost = Math.round((principal * 0.401 * days) / 365 / 100) * 100;
  const fmt = (n: number) => n.toLocaleString(lang === "tr" ? "tr-TR" : "en-GB");
  const share = cost / principal;
  const x = (f: number) => X0 + (X1 - X0) * f;
  return (
    <figure className="chart">
      <figcaption>
        {t({
          tr: `${fmt(principal)} TL alacağı ${days} gün beklemenin faiz maliyeti`,
          en: `What waiting ${days} days for a TRY ${fmt(principal)} receivable costs in interest`,
        })}
      </figcaption>
      <svg viewBox={`0 0 ${W} 60`} role="img" aria-label={t({ tr: `Yaklaşık ${fmt(cost)} TL`, en: `About TRY ${fmt(cost)}` })}>
        <text className="chart-label" x={X0 - 10} y={26} textAnchor="end">
          {t({ tr: "Alacak", en: "Receivable" })}
        </text>
        <rect className="chart-track" x={X0} y={18} width={X1 - X0} height={12} rx={4}>
          <title>{t({ tr: `Alacak: ${fmt(principal)} TL`, en: `Receivable: TRY ${fmt(principal)}` })}</title>
        </rect>
        <rect className="chart-bar" x={X0} y={18} width={x(share) - X0} height={12} rx={4}>
          <title>{t({ tr: `Faiz: yaklaşık ${fmt(cost)} TL`, en: `Interest: about TRY ${fmt(cost)}` })}</title>
        </rect>
        <text className="chart-value" x={x(share) + 8} y={27}>
          {t({ tr: `≈${fmt(cost)} TL faiz, basit faizle`, en: `≈TRY ${fmt(cost)} interest, simple rate` })}
        </text>
        <text className="chart-note" x={X0} y={50}>
          {t({ tr: `%40,1 yıllık faizle ${days} gün`, en: `${days} days at 40.1% a year` })}
        </text>
      </svg>
    </figure>
  );
}

/** Marmara's round-2 credit line: half its accepted receivables, and the part it drew from Pim. */
export function CreditLineChart({ receivable, line, drawn }: { receivable: bigint; line: bigint; drawn: bigint }) {
  const t = useT();
  const { lang } = useLang();
  const eur = (u: bigint) => `€${(Number(u) / 1e6).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB")}`;
  const f = (u: bigint) => X0 + ((X1 - X0) * Number(u)) / Number(receivable);
  return (
    <figure className="chart chart-pim">
      <figcaption>
        {t({ tr: "Marmara Konfeksiyon, 2. tur", en: "Marmara Konfeksiyon, round 2" })}
      </figcaption>
      <svg viewBox={`0 0 ${W} 72`} role="img" aria-label={t({ tr: `Onaylı alacak ${eur(receivable)}, kredi sınırı ${eur(line)}, çekilen ${eur(drawn)}`, en: `Accepted receivable ${eur(receivable)}, credit line ${eur(line)}, drawn ${eur(drawn)}` })}>
        <text className="chart-label" x={X0 - 10} y={30} textAnchor="end">
          {t({ tr: "Onaylı alacak", en: "Receivable" })}
        </text>
        <rect className="chart-track" x={X0} y={20} width={X1 - X0} height={14} rx={4}>
          <title>{t({ tr: `Onaylı alacak: ${eur(receivable)}`, en: `Accepted receivable: ${eur(receivable)}` })}</title>
        </rect>
        <rect className="chart-bar pim" x={X0} y={20} width={f(drawn) - X0} height={14} rx={4}>
          <title>{t({ tr: `Pim'den çekilen: ${eur(drawn)}`, en: `Drawn from Pim: ${eur(drawn)}` })}</title>
        </rect>
        <line className="chart-limit" x1={f(line)} x2={f(line)} y1={12} y2={42} />
        <text className="chart-value" x={X1} y={30} textAnchor="end">
          {eur(receivable)}
        </text>
        <text className="chart-value pim" x={X0} y={62}>
          {t({ tr: `Çekilen ${eur(drawn)}`, en: `Drawn ${eur(drawn)}` })}
        </text>
        <text className="chart-note" x={f(line) + 8} y={62}>
          {t({ tr: `Sınır: alacağın %50'si, ${eur(line)}`, en: `Line: 50% of the receivable, ${eur(line)}` })}
        </text>
      </svg>
      <p className="chart-foot">
        {t({
          tr: "Kredi, kapanış işleminin içinde verilir ve zinciri aynı işlemde kapatır.",
          en: "The credit is drawn inside the settling transaction and closes the chain in it.",
        })}
      </p>
    </figure>
  );
}
