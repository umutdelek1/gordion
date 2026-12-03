"use client";

import { useId } from "react";

/*
  Mosaic pieces drawn from the Megaron 2 pebble floor at Gordion: rows of triangles in red, blue-black and white,
  framed by narrow parallel bands. Used as the border of a course (hero frieze, closing band, footer), never as fill
  behind text.
*/

export function MosaicBorder({ tone = "light", flip = false, tall = false }: { tone?: "light" | "dark"; flip?: boolean; tall?: boolean }) {
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const ground = tone === "light" ? "var(--slab)" : "var(--basalt)";
  const ink = tone === "light" ? "var(--basalt)" : "var(--slab)";
  const tri = tall ? 20 : 12;
  const rule = tall ? 3 : 2;
  const pad = tall ? 5 : 4;
  const h = rule * 2 + pad * 2 + tri;
  const w = tri * 2;
  const y = rule + pad;
  return (
    <svg className="mosaic-border" width="100%" height={h} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={id} x="0" y={y} width={w * 2} height={tri} patternUnits="userSpaceOnUse">
          <rect width={w * 2} height={tri} fill={ground} />
          {flip ? (
            <>
              <path d={`M0 0H${w}L${w / 2} ${tri}Z`} fill="var(--brick)" />
              <path d={`M${w} 0H${w * 2}L${w * 1.5} ${tri}Z`} fill={ink} />
            </>
          ) : (
            <>
              <path d={`M0 ${tri}L${w / 2} 0L${w} ${tri}Z`} fill="var(--brick)" />
              <path d={`M${w} ${tri}L${w * 1.5} 0L${w * 2} ${tri}Z`} fill={ink} />
            </>
          )}
        </pattern>
      </defs>
      <rect width="100%" height={h} fill={ground} />
      <rect y="0" width="100%" height={rule} fill={ink} />
      <rect y={y} width="100%" height={tri} fill={`url(#${id})`} />
      <rect y={h - rule} width="100%" height={rule} fill={ink} />
    </svg>
  );
}

/** Step pictograms in the frieze's language: right angles, miter joins, red for debt, bronze for Pim. */
export function StepIcon({ step }: { step: 1 | 2 | 3 | 4 }) {
  const common = { fill: "none", strokeWidth: 2.5, strokeLinejoin: "miter" as const, strokeLinecap: "square" as const };
  return (
    <svg className="step-icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {step === 1 && (
        <>
          <rect x="9" y="5" width="26" height="36" stroke="var(--basalt)" {...common} />
          <path d="M15 14H29M15 20H29M15 26H23" stroke="var(--rule)" {...common} />
          <path d="M26 33L31 38L42 25" stroke="var(--basalt)" {...common} strokeWidth={3.2} />
        </>
      )}
      {step === 2 && (
        <>
          <path d="M12 12H36V36H12Z" stroke="var(--brick)" {...common} />
          <path d="M12 12L36 36" stroke="var(--rule)" {...common} strokeDasharray="3 3" />
          {[
            [12, 12],
            [36, 12],
            [36, 36],
            [12, 36],
          ].map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x! - 5} y={y! - 5} width="10" height="10" fill="var(--slab)" stroke="var(--basalt)" strokeWidth="2.5" />
          ))}
        </>
      )}
      {step === 3 && (
        <>
          <path d="M3 12H19M3 24H19M3 36H19" stroke="var(--brick)" {...common} />
          <rect x="19" y="6" width="9" height="36" fill="var(--basalt)" />
          <path d="M28 24H38" stroke="var(--basalt)" {...common} strokeWidth={3} />
          <path d="M37 17L46 24L37 31Z" fill="var(--basalt)" />
        </>
      )}
      {step === 4 && (
        <>
          <rect x="22.5" y="4" width="3" height="40" fill="var(--bronze)" />
          <circle cx="24" cy="6" r="4.5" fill="var(--bronze)" />
          <rect x="8" y="15" width="32" height="22" stroke="var(--basalt)" {...common} strokeWidth={4} />
          <rect x="22.5" y="12" width="3" height="6" fill="var(--bronze)" />
        </>
      )}
    </svg>
  );
}
