"use client";

import { useT } from "@/lib/i18n";

export default function Page() {
  const t = useT();
  return (
    <section className="page wrap">
      <h2>{t({ tr: "Sandbox hazırlanıyor", en: "The sandbox is being built" })}</h2>
      <p className="lead">
        {t({
          tr: "Küme kurma, fatura onayı, turlar ve Pim akışı burada olacak; her adım Fuji’de gerçek bir işlem.",
          en: "Cluster setup, invoice acceptance, rounds and the Pim flow will live here; every step a real Fuji transaction.",
        })}
      </p>
    </section>
  );
}
