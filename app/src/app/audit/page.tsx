"use client";

import { useT } from "@/lib/i18n";

export default function Page() {
  const t = useT();
  return (
    <section className="page wrap">
      <h2>{t({ tr: "Denetim", en: "Audit" })}</h2>
      <p className="lead">
        {t({
          tr: "Her fatura, tur ve kredi işleminin Snowtrace bağlantılarıyla listesi burada olacak.",
          en: "Every invoice, round and loan transaction, with Snowtrace links, will be listed here.",
        })}
      </p>
    </section>
  );
}
