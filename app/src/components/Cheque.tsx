"use client";

import { useT } from "@/lib/i18n";

/*
  The back of an endorsed cheque, the object every Turkish finance manager knows. The demo retailer's cheque passes
  down the same chain the frieze draws (Marmara → Bursa → Anka → Lale) and comes back from the bank unpaid.
*/

const STAMPS = [
  { firm: "Marmara Konfeksiyon", to: { tr: "Bursa Dokuma’ya ciro", en: "endorsed to Bursa Dokuma" }, x: 32, y: 70, r: -2.5 },
  { firm: "Bursa Dokuma", to: { tr: "Anka İplik’e ciro", en: "endorsed to Anka İplik" }, x: 300, y: 72, r: 3 },
  { firm: "Anka İplik", to: { tr: "Lale Ambalaj’a ciro", en: "endorsed to Lale Ambalaj" }, x: 40, y: 200, r: 2 },
  { firm: "Lale Ambalaj", to: { tr: "tahsil için bankaya", en: "presented to the bank" }, x: 296, y: 202, r: -3 },
];

export function Cheque() {
  const t = useT();
  const waves = Array.from({ length: 7 }, (_, i) => {
    const y = 26 + i * 4;
    let d = `M18 ${y}`;
    for (let x = 18; x <= 542; x += 12) d += ` Q${x + 3} ${y - 3} ${x + 6} ${y} T${x + 12} ${y}`;
    return d;
  });
  return (
    <figure className="cheque">
      <svg
        viewBox="0 0 560 300"
        role="img"
        aria-label={t({
          tr: "Çekin arkasında dört ciro damgası: Marmara Konfeksiyon, Bursa Dokuma, Anka İplik, Lale Ambalaj. Üstünde bankanın karşılıksızdır damgası.",
          en: "The back of a cheque with four endorsement stamps: Marmara Konfeksiyon, Bursa Dokuma, Anka İplik, Lale Ambalaj, and the bank’s unpaid stamp across them.",
        })}
      >
        <g transform="rotate(-1.5 280 150)">
          <rect className="cheque-paper" x="10" y="12" width="540" height="276" />
          <g className="cheque-guilloche">
            {waves.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
          <line className="cheque-rule" x1="18" y1="58" x2="542" y2="58" />
          {STAMPS.map((s) => (
            <g key={s.firm} className="stamp" transform={`rotate(${s.r} ${s.x + 110} ${s.y + 34})`}>
              <rect x={s.x} y={s.y} width="220" height="68" />
              <rect className="stamp-inner" x={s.x + 4} y={s.y + 4} width="212" height="60" />
              <text className="stamp-firm" x={s.x + 110} y={s.y + 30} textAnchor="middle">
                {s.firm}
              </text>
              <text className="stamp-note" x={s.x + 110} y={s.y + 49} textAnchor="middle">
                {t(s.to)}
              </text>
            </g>
          ))}
          <g className="stamp stamp-bounce" transform="rotate(-6 280 168)">
            <rect x="130" y="138" width="300" height="60" />
            <rect className="stamp-inner" x="135" y="143" width="290" height="50" />
            <text className="stamp-bounce-word" x="280" y="174" textAnchor="middle" textLength={262} lengthAdjust="spacingAndGlyphs">
              {t({ tr: "KARŞILIKSIZDIR", en: "NOT SUFFICIENT FUNDS" })}
            </text>
            <text className="stamp-note" x="280" y="189" textAnchor="middle">
              {t({ tr: "Banka, 14.11.2026", en: "Bank, 14.11.2026" })}
            </text>
          </g>
        </g>
      </svg>
      <figcaption>
        {t({
          tr: "Kervan Mağazaları’nın Marmara’ya verdiği çekin arkası. Dört firma aynı kâğıdı birbirine devretti; banka karşılıksız deyince zincirdeki hiçbiri alacağını tahsil edemedi. (Temsili.)",
          en: "The back of the cheque Kervan Mağazaları gave Marmara. Four firms passed the same paper down the chain; when the bank refused it, none of them could collect. (Illustration.)",
        })}
      </figcaption>
    </figure>
  );
}
