"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang, useT } from "@/lib/i18n";
import { ADDRESSES, addressUrl } from "@/lib/chain";

/** The mark: a loop of rope held by a pin. */
export function Mark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6 20c0-7 5-12 10-12s10 5 10 12-5 6-10 0-10 7-10 0Z" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
      <rect x="14.6" y="3" width="2.8" height="26" rx="1.4" fill="var(--weld)" />
    </svg>
  );
}

const NAV = [
  { href: "/sandbox", label: { tr: "Sandbox", en: "Sandbox" } },
  { href: "/vault", label: { tr: "Pim Kasası", en: "Pim vault" } },
  { href: "/audit", label: { tr: "Denetim", en: "Audit" } },
];

export function SiteHeader() {
  const t = useT();
  const { lang, setLang } = useLang();
  const path = usePathname();
  return (
    <header className="site-header">
      <Link href="/" className="wordmark">
        <Mark />
        Gordion
      </Link>
      <nav className="site-nav" aria-label={t({ tr: "Ana menü", en: "Main" })}>
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>
            {t(n.label)}
          </Link>
        ))}
        <a href="https://github.com/umutdelek1/gordion">GitHub</a>
      </nav>
      <div className="lang-switch" role="group" aria-label={t({ tr: "Dil", en: "Language" })}>
        <button type="button" aria-pressed={lang === "tr"} onClick={() => setLang("tr")}>
          TR
        </button>
        <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>
          EN
        </button>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const t = useT();
  return (
    <footer className="site-footer">
      <div>
        <p>
          {t({
            tr: "Gordion, Avalanche Fuji test ağında çalışır. Firmalar ve tutarlar simülasyondur; tEUR test token'ıdır ve değeri yoktur.",
            en: "Gordion runs on the Avalanche Fuji testnet. Firms and amounts are a simulation; tEUR is a test token with no value.",
          })}
        </p>
        <p className="small">
          {t({
            tr: "Türkiye'de kripto varlıklar ödemede kullanılamaz. Gordion Türkiye'de mahsup modunda çalışacak şekilde tasarlandı; nakit bacağı tokenize TL ya da Dijital TL ile açılır.",
            en: "In Türkiye crypto assets cannot be used for payments. Gordion is designed to run in set-off-only mode there; the cash leg opens with tokenized TL or the digital lira.",
          })}
        </p>
      </div>
      <dl>
        <dt>Gordion</dt>
        <dd>
          <a href={addressUrl(ADDRESSES.gordion)}>{ADDRESSES.gordion}</a>
        </dd>
        <dt>{t({ tr: "Pim Kasası", en: "Pim vault" })}</dt>
        <dd>
          <a href={addressUrl(ADDRESSES.pimVault)}>{ADDRESSES.pimVault}</a>
        </dd>
        <dt>tEUR</dt>
        <dd>
          <a href={addressUrl(ADDRESSES.token)}>{ADDRESSES.token}</a>
        </dd>
        <dt>{t({ tr: "Kaynak kod", en: "Source" })}</dt>
        <dd>
          <a href="https://github.com/umutdelek1/gordion">github.com/umutdelek1/gordion</a>
        </dd>
      </dl>
    </footer>
  );
}
