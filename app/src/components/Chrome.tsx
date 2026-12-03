"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang, useT } from "@/lib/i18n";
import { ADDRESSES, addressUrl } from "@/lib/format";

/** The mark: a square loop held by the bronze linchpin, which passes over its top edge and under its bottom edge. */
export function Mark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect x="15" y="2.5" width="2.8" height="27" fill="var(--bronze)" />
      <circle cx="16.4" cy="4" r="3.2" fill="var(--bronze)" />
      <rect x="5.5" y="10" width="21" height="15" fill="none" stroke="var(--basalt)" strokeWidth="3.6" />
      <rect x="15" y="8" width="2.8" height="4" fill="var(--bronze)" />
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
    <>
      <a className="skip-link" href="#main">
        {t({ tr: "İçeriğe geç", en: "Skip to content" })}
      </a>
      <header className="site-header">
        <div className="wrap">
          <Link href="/" className="wordmark" translate="no">
            <Mark />
            Gordion
          </Link>
          <nav className="site-nav" aria-label={t({ tr: "Ana menü", en: "Main" })}>
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>
                {t(n.label)}
              </Link>
            ))}
            <a className="nav-github" href="https://github.com/umutdelek1/gordion">
            GitHub
          </a>
          </nav>
          <div className="lang-switch" role="group" aria-label={t({ tr: "Dil", en: "Language" })}>
            <button type="button" aria-pressed={lang === "tr"} onClick={() => setLang("tr")}>
              TR
            </button>
            <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>
              EN
            </button>
          </div>
        </div>
      </header>
    </>
  );
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-5)}`;

export function SiteFooter() {
  const t = useT();
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div>
          <p className="footer-mark">
            <Mark />
            Gordion
          </p>
          <p>
            {t({
              tr: "Gordion, Avalanche Fuji test ağında çalışır. Firmalar ve tutarlar simülasyondur; tEUR test token’ıdır ve değeri yoktur.",
              en: "Gordion runs on the Avalanche Fuji testnet. Firms and amounts are a simulation; tEUR is a test token with no value.",
            })}
          </p>
          <p>
            {t({
              tr: "Türkiye’de kripto varlıklar ödemede kullanılamaz. Gordion Türkiye’de yalnızca mahsup modunda çalışacak şekilde tasarlandı; nakit bacağı tokenize TL ya da Dijital TL ile açılır.",
              en: "In Türkiye crypto assets cannot be used for payments. Gordion is designed to run in set-off-only mode there; the cash leg opens with tokenized lira or the digital lira.",
            })}
          </p>
        </div>
        <dl>
          <dt>Gordion</dt>
          <dd>
            <a className="mono" href={addressUrl(ADDRESSES.gordion)} translate="no" title={ADDRESSES.gordion}>
              <span className="addr-full">{ADDRESSES.gordion}</span>
              <span className="addr-short">{short(ADDRESSES.gordion)}</span>
            </a>
          </dd>
          <dt>{t({ tr: "Pim Kasası", en: "Pim vault" })}</dt>
          <dd>
            <a className="mono" href={addressUrl(ADDRESSES.pimVault)} translate="no" title={ADDRESSES.pimVault}>
              <span className="addr-full">{ADDRESSES.pimVault}</span>
              <span className="addr-short">{short(ADDRESSES.pimVault)}</span>
            </a>
          </dd>
          <dt>tEUR</dt>
          <dd>
            <a className="mono" href={addressUrl(ADDRESSES.token)} translate="no" title={ADDRESSES.token}>
              <span className="addr-full">{ADDRESSES.token}</span>
              <span className="addr-short">{short(ADDRESSES.token)}</span>
            </a>
          </dd>
          <dt>{t({ tr: "Kaynak kod", en: "Source" })}</dt>
          <dd>
            <a className="nowrap" href="https://github.com/umutdelek1/gordion" translate="no">
              github.com/umutdelek1/gordion
            </a>
          </dd>
        </dl>
      </div>
    </footer>
  );
}
