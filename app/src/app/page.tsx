"use client";

import Link from "next/link";
import { Loom } from "@/components/Loom";
import { useLang, useT } from "@/lib/i18n";
import { ADDRESSES, addressUrl, formatEur } from "@/lib/chain";
import { STORY } from "@/lib/story";

const FACTS = [
  {
    figure: { tr: "60–95 gün", en: "60–95 days" },
    text: {
      tr: "Hızlı tüketimde ortalama ödeme vadesi, 2025. 2021'de 45–60 gündü; dayanıklı tüketimde 110–120 güne çıktı.",
      en: "Average payment terms in fast-moving consumer goods, 2025, up from 45–60 days in 2021; 110–120 days in durables.",
    },
    source: { label: "Capital", href: "https://www.capital.com.tr/is-dunyasi/arastirmalar/satis-var-tahsilat-yok" },
  },
  {
    figure: { tr: "308 milyar TL", en: "TRY 308 bn" },
    text: {
      tr: "2026'nın ilk on ayında karşılıksız çıkan çek tutarı, bir yıl öncesine göre %49 fazla. Ciro zincirindeki tek halka koptuğunda bütün zincir kopuyor.",
      en: "Bounced cheques in the first ten months of 2026, up 49% on a year earlier. When one link of an endorsement chain fails, the whole chain fails.",
    },
    source: { label: "TBB Risk Merkezi", href: "https://www.alomaliye.com/?p=194409" },
  },
  {
    figure: { tr: "%40,1", en: "40.1%" },
    text: {
      tr: "TL ticari kredi faizi. Alacağını bekleyen firma ya bu faizle borçlanıyor ya da kendi tedarikçisini bekletiyor.",
      en: "Commercial lira loan rate. A firm waiting for its receivables borrows at this rate or makes its own suppliers wait.",
    },
    source: { label: "TCMB", href: "https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/PPK/PPK+Toplanti+Ozetleri/DUY2026-05" },
  },
];

const STEPS = [
  {
    title: { tr: "Fatura onaylanır", en: "Invoices are accepted" },
    text: {
      tr: "Satıcı faturayı kaydeder, borçlu zincirde onaylar. Onaydan sonra 15 saniyelik itiraz süresi işler.",
      en: "The seller registers the invoice and the debtor accepts it on chain. A 15-second veto window follows.",
    },
  },
  {
    title: { tr: "Solver planlar", en: "The solver plans" },
    text: {
      tr: "En çok borcu en az nakitle kapatan mahsubu bulur. Eski faturalar önce, firmanın kendi nakdi Pim'den önce gelir.",
      en: "It finds the set-off that closes the most debt with the least cash. Older invoices first, own cash before Pim.",
    },
  },
  {
    title: { tr: "Tek işlemde kapanır", en: "One transaction settles" },
    text: {
      tr: "Kapanış işlemi her faturayı ve her firmanın bakiyesini kontrol eder. Biri bile tutmazsa hiçbir token hareket etmez.",
      en: "settle checks every invoice and every firm's position. If one check fails, no token moves.",
    },
  },
  {
    title: { tr: "Pim eksik halkayı tamamlar", en: "Pim lends the missing link" },
    text: {
      tr: "Nakdi yetmeyen firma, onaylı alacaklarına karşılık Pim Kasası'ndan çeker. Sonraki ödemesi önce kasaya döner.",
      en: "A firm short of cash draws from the Pim vault against its accepted receivables. Its next payout repays the vault first.",
    },
  },
];

export default function Home() {
  const t = useT();
  const { lang } = useLang();
  const eur = (u: bigint) => formatEur(u, lang);
  const multiplier = Number((STORY.round2.closed * 10n) / (STORY.round2.ownCash + STORY.round2.pim)) / 10;
  return (
    <>
      <section className="hero">
        <div>
          <h1 className="display">{t({ tr: "Borç düğümünü tek işlemde çöz.", en: "Untie the debt knot in one transaction." })}</h1>
          <p className="lede">
            {t({
              tr: "Tedarik zincirindeki firmalar aynı anda birbirine borçlu. Gordion onaylı faturaları en az nakitle mahsup eder; nakitsiz kapanmayan zincirin eksik halkasını Pim Kasası tamamlar. Hepsi Avalanche'ta tek işlemde: ya her şey kapanır ya hiçbiri.",
              en: "Firms in a supply chain owe each other at the same time. Gordion sets off accepted invoices with the least cash, and the Pim vault lends the missing link of a chain that cannot close on its own. One Avalanche transaction: everything closes, or nothing does.",
            })}
          </p>
          <div className="hero-actions">
            <Link href="/sandbox" className="button button-primary">
              {t({ tr: "Sandbox'ı aç", en: "Open the sandbox" })}
            </Link>
            <a href={addressUrl(ADDRESSES.gordion)} className="button button-quiet">
              {t({ tr: "Kontrat Snowtrace'te", en: "Contract on Snowtrace" })}
            </a>
          </div>
        </div>
        <Loom />
      </section>

      <section className="section">
        <div className="section-intro">
          <h2>{t({ tr: "Vade uzadıkça zincir kopuyor", en: "Longer terms, broken chains" })}</h2>
          <p className="lede">
            {t({
              tr: "Türk iş dünyası çok taraflı ödemeyi zaten elle yapıyor: aldığı çeki ciro edip tedarikçisine veriyor. Sorun, zincirin bir halkasına bağlı kalması.",
              en: "Turkish firms already settle across many parties by hand: they endorse the cheque they received to their own supplier. The problem is that the chain hangs on every link.",
            })}
          </p>
        </div>
        <table className="ledger">
          <tbody>
            {FACTS.map((f) => (
              <tr key={f.source.label}>
                <td className="figure num">{t(f.figure)}</td>
                <td>{t(f.text)}</td>
                <td className="source">
                  <a href={f.source.href}>{f.source.label}</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="section">
        <div className="section-intro">
          <h2>{t({ tr: "Nasıl çalışır", en: "How it works" })}</h2>
        </div>
        <ol className="steps">
          {STEPS.map((s) => (
            <li key={s.title.en}>
              <h3>{t(s.title)}</h3>
              <p>{t(s.text)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="section result">
        <div>
          <h2>{t({ tr: "Sandbox'taki tekstil zinciri", en: "The textile chain in the sandbox" })}</h2>
          <p>
            {t({
              tr: "Bursa'dan İstanbul'a altı firma: iplikçi, dokumacı, boyahane, konfeksiyon, ambalajcı ve bir perakende zinciri. Perakendeci uzun vadeyle ödüyor; konfeksiyon atölyesi sıkışıyor.",
              en: "Six firms from Bursa to Istanbul: a spinner, a weaver, a dye house, a garment maker, a packaging supplier and a retail chain. The retailer pays on long terms; the garment maker is squeezed.",
            })}
          </p>
          <p className="note">
            {t({
              tr: `${eur(STORY.round2.ownCash + STORY.round2.pim)} nakit, ${eur(STORY.round2.closed)} borcu kapatıyor: her 1 € yaklaşık ${multiplier.toLocaleString("tr-TR")} € borç çözüyor.`,
              en: `${eur(STORY.round2.ownCash + STORY.round2.pim)} of cash closes ${eur(STORY.round2.closed)} of debt: each €1 unties about €${multiplier} of debt.`,
            })}
          </p>
          <Link href="/sandbox" className="button button-primary">
            {t({ tr: "Zinciri kendin çöz", en: "Untie it yourself" })}
          </Link>
        </div>
        <dl className="result-lines num">
          <div>
            <dt>{t({ tr: "Toplam borç", en: "Total debt" })}</dt>
            <dd>{eur(STORY.totalDebt)}</dd>
          </div>
          <div>
            <dt>{t({ tr: "1. tur: nakitsiz mahsup", en: "Round 1: set-off with no cash" })}</dt>
            <dd className="closed">{eur(STORY.round1.closed)}</dd>
          </div>
          <div>
            <dt>{t({ tr: "2. tur: perakendecinin nakdi", en: "Round 2: the retailer's cash" })}</dt>
            <dd>{eur(STORY.round2.ownCash)}</dd>
          </div>
          <div>
            <dt>{t({ tr: "2. tur: Pim kredisi (konfeksiyon, onaylı alacağına karşılık)", en: "Round 2: Pim credit (garment maker, against its accepted receivable)" })}</dt>
            <dd className="pim">{eur(STORY.round2.pim)}</dd>
          </div>
          <div>
            <dt>{t({ tr: "2. tur: kapanan borç", en: "Round 2: debt closed" })}</dt>
            <dd className="closed">{eur(STORY.round2.closed)}</dd>
          </div>
          <div>
            <dt>{t({ tr: "Kalan borç", en: "Debt left" })}</dt>
            <dd>{eur(STORY.remaining)}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
