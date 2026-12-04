"use client";

/*
  The ringed body behind the story. It tilts and its dust travels along the rings as the reader scrolls; p (0 → 1) is
  how far the story has scrolled. Purely decorative, so it is hidden from assistive technology.
*/

// [rx, ry, stroke width, colour class, opacity, dash pattern, dash group]
type Ring = [number, number, number, string, number, string?, number?];
const RINGS: Ring[] = [
  [204, 45, 1, "ring-b", 0.28],
  [218, 48, 6, "ring-a", 0.42],
  [225, 49, 2.2, "ring-k", 0.8, "0.5 6", 1],
  [234, 51, 1.4, "ring-a", 0.8],
  [246, 54, 1.5, "ring-b", 0.62, "0.5 8", 2],
  [259, 57, 3.6, "ring-a", 0.38],
  [266, 58, 1.8, "ring-k", 0.7, "0.5 7", 3],
  [276, 60, 1, "ring-a", 0.85],
  [292, 64, 1.6, "ring-a", 0.6, "0.5 10", 2],
  [304, 66, 1.6, "ring-k", 0.66, "0.5 9", 1],
  [318, 69, 0.8, "ring-b", 0.25],
  [342, 74, 1.4, "ring-a", 0.42, "0.5 14", 3],
];

const ease = (p: number) => p * p * (3 - 2 * p);

// Cloud bands across the disc: [y, height, light?, opacity]
const BANDS: [number, number, boolean, number][] = [
  [268, 22, true, 0.35],
  [300, 10, false, 0.3],
  [326, 26, true, 0.28],
  [362, 8, false, 0.35],
  [384, 30, true, 0.22],
  [424, 12, false, 0.4],
  [446, 20, true, 0.3],
  [480, 9, false, 0.3],
  [500, 24, true, 0.25],
];

function Rings({ p }: { p: number }) {
  const offsets: Record<number, number> = { 1: -p * 900, 2: p * 700, 3: -p * 1200 };
  return (
    <>
      {RINGS.map(([rx, ry, w, cls, o, dash, group], i) => (
        <ellipse
          key={i}
          cx={400}
          cy={400}
          rx={rx}
          ry={ry}
          strokeWidth={w}
          strokeOpacity={o}
          className={cls}
          strokeDasharray={dash}
          strokeDashoffset={group ? offsets[group]!.toFixed(1) : undefined}
        />
      ))}
    </>
  );
}

export function Planet({ p }: { p: number }) {
  const tilt = -28 + 56 * ease(p);
  return (
    <div className="planet-layer" aria-hidden="true">
      <div className="planet-sticky">
        <div className="planet">
          <svg viewBox="0 0 800 800">
            <defs>
              <radialGradient id="pl-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" style={{ stopColor: "var(--glow)", stopOpacity: "var(--glow-o)" }} />
                <stop offset="60%" style={{ stopColor: "var(--glow)", stopOpacity: "var(--glow-mid)" }} />
                <stop offset="100%" style={{ stopColor: "var(--glow)", stopOpacity: 0 }} />
              </radialGradient>
              <radialGradient id="pl-body" cx="36%" cy="28%" r="80%">
                <stop offset="0%" style={{ stopColor: "var(--body-1)" }} />
                <stop offset="55%" style={{ stopColor: "var(--body-2)" }} />
                <stop offset="100%" style={{ stopColor: "var(--body-3)" }} />
              </radialGradient>
              <radialGradient id="pl-shade" cx="34%" cy="26%" r="85%">
                <stop offset="55%" style={{ stopColor: "#000", stopOpacity: 0 }} />
                <stop offset="100%" style={{ stopColor: "#000", stopOpacity: 0.55 }} />
              </radialGradient>
              <linearGradient id="pl-rim" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" style={{ stopColor: "var(--rim)", stopOpacity: 0.95 }} />
                <stop offset="40%" style={{ stopColor: "var(--rim)", stopOpacity: 0.18 }} />
                <stop offset="100%" style={{ stopColor: "var(--rim)", stopOpacity: 0 }} />
              </linearGradient>
              <clipPath id="pl-disc">
                <circle cx="400" cy="400" r="150" />
              </clipPath>
              <clipPath id="pl-front">
                <rect x="0" y="400" width="800" height="400" />
              </clipPath>
            </defs>
            <circle cx="400" cy="400" r="400" fill="url(#pl-glow)" />
            <g style={{ opacity: "var(--planet-fade)" }} transform={`rotate(${tilt.toFixed(2)} 400 400)`}>
              <g fill="none" strokeLinecap="round">
                <Rings p={p} />
              </g>
              <circle cx="400" cy="400" r="150" fill="url(#pl-body)" />
              {/* Cloud bands, parallel to the rings */}
              <g clipPath="url(#pl-disc)">
                {BANDS.map(([y, h, light, o], i) => (
                  <rect
                    key={i}
                    x={240}
                    y={y}
                    width={320}
                    height={h}
                    style={{ fill: light ? "var(--band)" : "var(--band-dark)" }}
                    opacity={o}
                  />
                ))}
                <circle cx="400" cy="400" r="150" fill="url(#pl-shade)" />
              </g>
              <circle cx="400" cy="400" r="149" fill="none" stroke="url(#pl-rim)" strokeWidth="2.2" />
              <g fill="none" strokeLinecap="round" clipPath="url(#pl-front)">
                <Rings p={p} />
              </g>
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
