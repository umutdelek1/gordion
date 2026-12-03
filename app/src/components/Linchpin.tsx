"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n";

/*
  Aristobulus's account of the Gordian knot, drawn in the frieze's language: the wagon pole, the yoke, the knot of
  cord around their joint and the linchpin through the pole. Pulling the pin releases the cord, which straightens.
*/

// A square spiral around the joint: the knot.
const KNOT =
  "M318 168H482V262H334V184H466V246H350V200H450V230H366V216H434";
// The same cord, straightened and laid off to the right.
const CORD = "M318 168H560";

export function Linchpin() {
  const t = useT();
  const [pulled, setPulled] = useState(false);
  return (
    <figure className={pulled ? "linchpin pulled" : "linchpin"}>
      <svg viewBox="0 0 560 330" role="img" aria-label={t({ tr: "Araba oku, boyunduruk, düğüm ve pim", en: "Wagon pole, yoke, knot and linchpin" })}>
        <rect className="lp-pole" x="12" y="204" width="536" height="20" />
        <rect className="lp-yoke" x="389" y="70" width="22" height="236" />
        <path className="lp-knot" d={KNOT} pathLength={1} />
        <path className="lp-cord" d={CORD} pathLength={1} />
        <g className="lp-pin">
          <polygon points="272,118 284,118 281,246 275,246" />
          <circle cx="278" cy="114" r="13" />
          <circle className="lp-eye" cx="278" cy="114" r="5" />
        </g>
      </svg>
      <div className="linchpin-controls">
        <button type="button" className="button button-bronze" aria-pressed={pulled} onClick={() => setPulled((p) => !p)}>
          {pulled ? t({ tr: "Pimi geri tak", en: "Put the pin back" }) : t({ tr: "Pimi çek", en: "Pull the pin" })}
        </button>
        <p aria-live="polite">
          {pulled
            ? t({ tr: "Pim çekildi; ipin uçları açıldı, düğüm çözüldü.", en: "The pin is out; the cord’s ends are free and the knot is undone." })
            : t({ tr: "Pim yerindeyken düğüm çözülmez.", en: "With the pin in place, the knot holds." })}
        </p>
      </div>
    </figure>
  );
}
