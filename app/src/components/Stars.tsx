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
    </div>
  );
}
