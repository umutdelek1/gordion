"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang, useT } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { ADDRESSES, addressUrl } from "@/lib/format";

const NAV = [
  { href: "/play", label: { tr: "Canlı dene", en: "Try it live" } },
  { href: "/sandbox", label: { tr: "Sandbox", en: "Sandbox" } },
  { href: "/vault", label: { tr: "Pim Kasası", en: "Pim vault" } },
  { href: "/audit", label: { tr: "Denetim", en: "Audit" } },
];

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-5)}`;

export function SiteHeader() {
  const t = useT();
  const { lang, setLang } = useLang();
  const { theme, toggle } = useTheme();
  const path = usePathname();
  return (
    <>
      <a className="skip-link" href="#main">
        {t({ tr: "İçeriğe geç", en: "Skip to content" })}
      </a>
      <header className="site-header wrap">
        <div className="left">
          <Link href="/" className="brand" translate="no">
            gordion
          </Link>
          <nav className="site-nav" aria-label={t({ tr: "Ana menü", en: "Main" })}>
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>
                {t(n.label)}
              </Link>
            ))}
          </nav>
        </div>
        <div className="meta">
          <span className="status">
            <span className="live" aria-hidden="true" />
            {t({ tr: "Demo küme · Fuji test ağı", en: "Demo cluster · Fuji testnet" })}
          </span>
          <a className="badge" href={addressUrl(ADDRESSES.gordion)}>
            {t({ tr: "Avalanche’ta doğrulandı", en: "Verified on Avalanche" })}
          </a>
          <span className="lang-switch" role="group" aria-label={t({ tr: "Dil", en: "Language" })}>
            <button type="button" aria-pressed={lang === "tr"} onClick={() => setLang("tr")}>
              TR
            </button>
            <span className="sep" aria-hidden="true">
              |
            </span>
            <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>
              EN
            </button>
          </span>
          <button className="theme-btn" type="button" onClick={toggle}>
            {theme === "night" ? t({ tr: "Tema: gece", en: "Theme: night" }) : t({ tr: "Tema: fildişi", en: "Theme: ivory" })}
          </button>
        </div>
      </header>
    </>
  );
}

export function SiteFooter() {
  const t = useT();
  const contracts = [
    { label: "Gordion", address: ADDRESSES.gordion },
    { label: t({ tr: "Pim Kasası", en: "Pim vault" }), address: ADDRESSES.pimVault },
    { label: "tEUR", address: ADDRESSES.token },
  ];
  return (
    <footer className="site-footer wrap">
      <div>
        <div>
          <span className="brand" translate="no">
            gordion
          </span>{" "}
          — {t({ tr: "borç düğümünü çöz.", en: "untie the debt knot." })}
        </div>
        <p className="footer-note">
          {t({
            tr: "4Vision × Team1 Türkiye DeFi Hackathon için Avalanche’ta yapıldı. Firmalar ve tutarlar simülasyondur; tEUR değeri olmayan bir test token’ıdır. Türkiye’de kripto varlıklar ödemede kullanılamaz; Gordion orada yalnızca mahsup modunda çalışacak şekilde tasarlandı.",
            en: "Built on Avalanche for the 4Vision × Team1 Türkiye DeFi Hackathon. Firms and amounts are a simulation; tEUR is a test token with no value. Crypto assets cannot be used for payments in Türkiye, so Gordion is designed to run there in set-off-only mode.",
          })}
        </p>
      </div>
      <dl>
        {contracts.map((c) => (
          <div key={c.address} style={{ display: "contents" }}>
            <dt>{c.label}</dt>
            <dd>
              <a href={addressUrl(c.address)} translate="no" title={c.address}>
                <span className="addr-full">{c.address}</span>
                <span className="addr-short">{short(c.address)}</span>
              </a>
            </dd>
          </div>
        ))}
        <dt>{t({ tr: "Kaynak kod", en: "Source" })}</dt>
        <dd>
          <a href="https://github.com/umutdelek1/gordion" translate="no">
            github.com/umutdelek1/gordion
          </a>
        </dd>
      </dl>
    </footer>
  );
}
