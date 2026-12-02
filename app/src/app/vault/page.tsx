"use client";
import { useT } from "@/lib/i18n";
export default function Vault() {
  const t = useT();
  return (
    <section className="section">
      <div className="wrap">
      <h2>{t({ tr: "Pim Kasası sayfası hazırlanıyor", en: "The Pim vault page is being built" })}</h2>
      <p className="lede">{t({ tr: "Kasadaki likidite, borçtaki tutar ve pay değeri burada olacak.", en: "Vault liquidity, amount lent and share value will live here." })}</p>
      </div>
    </section>
  );
}
