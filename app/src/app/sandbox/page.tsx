"use client";
import { useT } from "@/lib/i18n";
export default function Sandbox() {
  const t = useT();
  return (
    <section className="section">
      <div className="wrap">
      <h2>{t({ tr: "Sandbox hazırlanıyor", en: "The sandbox is being built" })}</h2>
      <p className="lede">{t({ tr: "Küme kurma, fatura onayı, round ve Pim akışı burada olacak.", en: "Cluster setup, invoice acceptance, rounds and the Pim flow will live here." })}</p>
      </div>
    </section>
  );
}
