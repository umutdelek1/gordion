"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { ADDRESSES, addressUrl } from "@/lib/format";

/*
  The right-hand rail of the inner pages on wide screens (1280 px and up): "on this page" links that follow the
  reader, and a card with live facts and the verified contracts. Below 1280 px it is hidden and the pages keep their
  single column (the sandbox shows its links as pills under the intro instead).
*/

export interface RailLink {
  id: string;
  label: string;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function PageRail({ links, children }: { links: RailLink[]; children?: ReactNode }) {
  const t = useT();
  const [active, setActive] = useState<string | undefined>(links[0]?.id);
  const key = links.map((l) => l.id).join(",");

  useEffect(() => {
    const els = links.map((l) => document.getElementById(l.id)).filter((e): e is HTMLElement => !!e);
    if (els.length === 0) return;
    // The active section is the last one whose top has passed a line a third of the way down the screen.
    const pick = () => {
      const line = window.innerHeight / 3;
      let current = els[0]!.id;
      for (const el of els) if (el.getBoundingClientRect().top <= line) current = el.id;
      // At the very bottom a short last section can never reach the line; it is the one being read.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = els[els.length - 1]!.id;
      setActive(current);
    };
    let raf = 0;
    const onScroll = () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          pick();
        });
    };
    pick();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
    // Re-run when the set of sections changes (for example once the audit has loaded its rounds).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const contracts = [
    { label: "Gordion", address: ADDRESSES.gordion },
    { label: t({ tr: "Pim Kasası", en: "Pim vault" }), address: ADDRESSES.pimVault },
    { label: "tEUR", address: ADDRESSES.token },
  ];

  return (
    <aside className="page-rail" aria-label={t({ tr: "Sayfa gezintisi ve kontratlar", en: "Page navigation and contracts" })}>
      {links.length > 0 && (
        <nav className="rail-nav" aria-label={t({ tr: "Bu sayfada", en: "On this page" })}>
          <div className="rail-k">{t({ tr: "BU SAYFADA", en: "ON THIS PAGE" })}</div>
          <ol>
            {links.map((l) => (
              <li key={l.id}>
                <a href={`#${l.id}`} aria-current={active === l.id ? "location" : undefined}>
                  {l.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="rail-card">
        {children}
        <div className="rail-k">{t({ tr: "AVALANCHE FUJI · 43113", en: "AVALANCHE FUJI · 43113" })}</div>
        <dl>
          {contracts.map((c) => (
            <div key={c.address}>
              <dt>{c.label}</dt>
              <dd>
                <a href={addressUrl(c.address)} translate="no" title={c.address}>
                  {short(c.address)}
                </a>
              </dd>
            </div>
          ))}
        </dl>
        <p className="rail-note">{t({ tr: "Kaynak kodları Snowtrace’te doğrulanmış.", en: "Source verified on Snowtrace." })}</p>
      </div>
    </aside>
  );
}
