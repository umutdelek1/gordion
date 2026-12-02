"use client";
import { useT } from "@/lib/i18n";
export default function Audit() {
  const t = useT();
  return (
    <section className="section">
      <div className="wrap">
      <h2>{t({ tr: "Denetim sayfası hazırlanıyor", en: "The audit page is being built" })}</h2>
      <p className="lede">{t({ tr: "Bir round'u cüzdan olmadan zincirden doğrulama burada olacak.", en: "Checking a round from chain data, without a wallet, will live here." })}</p>
      </div>
    </section>
  );
}
