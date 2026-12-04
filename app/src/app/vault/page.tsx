"use client";

import { useT } from "@/lib/i18n";

export default function Page() {
  const t = useT();
  return (
    <section className="page wrap">
      <h2>{t({ tr: "Pim Kasası", en: "Pim vault" })}</h2>
      <p className="lead">
        {t({
          tr: "Kasaya yatırılan tEUR, kümedeki firmalara tur içinde kredi olarak verilir. Kasa sayfası hazırlanıyor.",
          en: "tEUR deposited in the vault is lent to cluster firms inside a round. The vault page is being built.",
        })}
      </p>
    </section>
  );
}
