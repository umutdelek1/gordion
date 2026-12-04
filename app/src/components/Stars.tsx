/*
  A quiet star field behind every page. Positions come from a fixed seed, so server and client render the same
  stars; about one in six twinkles (no motion with reduced-motion). Decorative only.
*/

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const STARS = (() => {
  const r = rng(20261204);
  return Array.from({ length: 150 }, () => {
    const size = r();
    return {
      x: +(r() * 100).toFixed(2),
      y: +(r() * 100).toFixed(2),
      rad: size > 0.93 ? 1.5 : size > 0.7 ? 1 : 0.6,
      o: +(0.25 + r() * 0.6).toFixed(2),
      tw: r() < 0.17,
      delay: +(r() * 3.6).toFixed(2),
    };
  });
})();

// A few four-point sparkles, gold and ink: [left %, top %, size px, gold?, rotation deg, twinkles?]
const SPARKLES: [number, number, number, boolean, number, boolean][] = [
  [6, 14, 18, true, 0, false],
  [31, 8, 11, false, 15, true],
  [47, 22, 14, true, 0, false],
  [88, 11, 20, true, 10, true],
  [72, 38, 10, false, 0, false],
  [2.5, 62, 12, false, 20, false],
  [94, 58, 15, true, 0, false],
  [39, 72, 22, true, 12, true],
  [64, 86, 12, false, 0, true],
  [8, 82, 16, true, 0, false],
  [55, 52, 9, true, 30, false],
  [82, 92, 13, false, 8, false],
];

const SPARKLE = "M12 0C12.9 7.4 16.6 11.1 24 12C16.6 12.9 12.9 16.6 12 24C11.1 16.6 7.4 12.9 0 12C7.4 11.1 11.1 7.4 12 0Z";

export function Stars() {
  return (
    <div className="stars" aria-hidden="true">
      <svg className="dots">
        {STARS.map((s, i) => (
          <circle
            key={i}
            cx={`${s.x}%`}
            cy={`${s.y}%`}
            r={s.rad}
            opacity={s.o}
            className={s.tw ? "tw" : undefined}
            style={s.tw ? { animationDelay: `${s.delay}s` } : undefined}
          />
        ))}
      </svg>
      {SPARKLES.map(([x, y, size, gold, rot, tw], i) => (
        <svg
          key={`s${i}`}
          className={`sparkle${gold ? " gold" : ""}${tw ? " tw" : ""}`}
          viewBox="0 0 24 24"
          width={size}
          height={size}
          style={{ left: `${x}%`, top: `${y}%`, transform: `rotate(${rot}deg)`, animationDelay: `${(i % 4) * 0.9}s` }}
        >
          <path d={SPARKLE} />
        </svg>
      ))}
    </div>
  );
}
