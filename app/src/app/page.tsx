"use client";

import Link from "next/link";
import { Frieze } from "@/components/Frieze";
import { CarryChart, ChequesChart, CreditLineChart, TermsChart } from "@/components/Charts";
import { MosaicBorder, StepIcon } from "@/components/Mosaic";
import { useLang, useT } from "@/lib/i18n";
import { ADDRESSES, addressUrl, formatEur } from "@/lib/chain";
import { CLUSTER, INVOICES } from "@/lib/demo";
import { STORY } from "@/lib/story";

const FACTS = [
  {
    figure: { tr: "60–95 gün", en: "60–95 days" },
    text: {
      tr: "Hızlı tüketimde ortalama ödeme vadesi, 2025. 2021'de 45–60 gündü; dayanıklı tüketimde 110–120 güne çıktı.",
      en: "Average payment terms in fast-moving consumer goods, 2025, up from 45–60 days in 2021; 110–120 days in durables.",
    },
    source: { label: "Capital", href: "https://www.capital.com.tr/is-dunyasi/arastirmalar/satis-var-tahsilat-yok" },
    Chart: TermsChart,
  },
  {
    figure: { tr: "308 milyar TL", en: "TRY 308 bn" },
    text: {
      tr: "Ocak–Ekim 2026 arasında karşılıksız çıkan çek tutarı, bir yıl öncesinden %49 fazla. Ciro zincirindeki tek halka koptuğunda bütün zincir kopuyor.",
      en: "Bounced cheques from January to October 2026, up 49% on a year earlier. When one link of an endorsement chain fails, the whole chain fails.",
    },
    source: { label: "TBB Risk Merkezi", href: "https://www.alomaliye.com/?p=194409" },
    Chart: ChequesChart,
  },
  {
    figure: { tr: "%40,1", en: "40.1%" },
    text: {
      tr: "TL ticari kredi faizi. Alacağını bekleyen firma ya bu faizle borçlanıyor ya da kendi tedarikçisini bekletiyor.",
      en: "Commercial lira loan rate. A firm waiting for its receivables borrows at this rate or makes its own suppliers wait.",
    },
    source: { label: "TCMB", href: "https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/PPK/PPK+Toplanti+Ozetleri/DUY2026-05" },
    Chart: CarryChart,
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
      en: "The settling transaction checks every invoice and every firm's position. If one check fails, no token moves.",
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
  const pct = (bps: number) => (lang === "tr" ? `%${(bps / 100).toLocaleString("tr-TR")}` : `${bps / 100}%`);
  const closedTotal = STORY.round1.closed + STORY.round2.closed;
  // Marmara's accepted receivables when round 2 opens, and the credit line the contract gives against them.
  const marmaraReceivable = INVOICES.reduce(
    (sum, inv, i) => (inv.seller === "marmara" ? sum + (STORY.start[i] as bigint) - (STORY.round1.x[i] as bigint) : sum),
    0n,
  );
  const capUnits = BigInt(CLUSTER.creditCapEur) * 1_000_000n;
  const byLtv = (marmaraReceivable * BigInt(CLUSTER.ltvBps)) / 10_000n;
  const marmaraLine = byLtv < capUnits ? byLtv : capUnits;
  const cashTotal = STORY.round2.ownCash + STORY.round2.pim;

  return (
    <>
      <section className="hero">
        <div className="wrap hero-top">
          <h1 className="display">{t({ tr: "Borç düğümünü tek işlemde çöz.", en: "Untie the debt knot in one transaction." })}</h1>
          <div className="hero-copy">
            <p className="lede">
              {t({
                tr: "Tedarik zincirindeki firmalar birbirine aynı anda borçlu. Gordion onaylı faturaları birbirine karşı mahsup eder; kendi nakdiyle kapanamayan halkaya Pim Kasası kredi verir. Hepsi Avalanche'ta tek işlemde: ya her şey kapanır ya hiçbiri.",
                en: "Firms in a supply chain owe each other at the same time. Gordion sets accepted invoices off against each other, and the Pim vault lends to the link that cannot close on its own cash. All in one Avalanche transaction: everything closes, or nothing does.",
              })}
            </p>
            <div className="hero-actions">
              <Link href="/sandbox" className="button button-primary">
                {t({ tr: "Sandbox'ı aç", en: "Open the sandbox" })}
              </Link>
              <a href={addressUrl(ADDRESSES.gordion)} className="button button-quiet">
                {t({ tr: "Kontratı Snowtrace'te gör", en: "View the contract on Snowtrace" })}
              </a>
            </div>
          </div>
        </div>
        <Frieze />
      </section>

      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <h2>{t({ tr: "Vade uzadıkça zincir kopuyor", en: "Longer terms, broken chains" })}</h2>
            <p className="lede">
              {t({
                tr: "Türk iş dünyası çok taraflı ödemeyi zaten elle yapıyor: aldığı çeki ciro edip tedarikçisine veriyor. Sorun, zincirin her halkaya bağlı kalması.",
                en: "Turkish firms already settle across many parties by hand: they endorse the cheque they received to their own supplier. The problem is that the chain hangs on every link.",
              })}
            </p>
          </div>
          <ul className="facts">
            {FACTS.map((f) => (
              <li key={f.source.label}>
                <div>
                  <span className="figure num">{t(f.figure)}</span>
                  <a className="source" href={f.source.href}>
                    {t({ tr: "Kaynak: ", en: "Source: " })}
                    {f.source.label}
                  </a>
                </div>
                <p>{t(f.text)}</p>
                <f.Chart />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <h2>{t({ tr: "Bir tur nasıl kapanır", en: "How a round closes" })}</h2>
            <p className="lede">
              {t({
                tr: "Kümedeki firmalar faturalarını zincire kaydeder. Bir tur açıldığında hepsi tek bir hesapta buluşur.",
                en: "Firms in a cluster record their invoices on chain. When a round opens, all of them meet in one calculation.",
              })}
            </p>
          </div>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s.title.en}>
                <StepIcon step={(i + 1) as 1 | 2 | 3 | 4} />
                <h3>{t(s.title)}</h3>
                <p>{t(s.text)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section">
        <div className="wrap pim-grid">
          <div>
            <h2>{t({ tr: "Düğümü çözen pim", en: "The pin that frees the knot" })}</h2>
            <figure className="legend">
              <StepIcon step={4} />
              <blockquote>
                {t({
                  tr: "Bir anlatıma göre İskender düğümü kesmedi. Arabanın okundaki pimi çekti; ipin uçları ortaya çıktı ve düğüm çözüldü.",
                  en: "In one account Alexander did not cut the knot. He drew the linchpin from the wagon's pole; the ends of the cord came free and the knot came undone.",
                })}
              </blockquote>
              <figcaption>
                {t({
                  tr: "Aristobulos'un anlatımı, Plutarkhos ve Arrianos'ta aktarılır. Gordion, Ankara'nın güneybatısındaki Frig başkentidir. ",
                  en: "Aristobulus's account, as told by Plutarch and Arrian. Gordion is the Phrygian capital south-west of Ankara. ",
                })}
                <a href="https://en.wikipedia.org/wiki/Gordian_Knot">{t({ tr: "Kaynak", en: "Source" })}</a>
              </figcaption>
            </figure>
          </div>
          <div>
            <p className="lede">
              {t({
                tr: "Gordion'da o pim, Pim Kasası. Bir zincir kendi nakdiyle kapanamadığında kasa, sıkışan firmaya onaylı alacaklarına karşılık, kapanış işleminin içinde kredi verir. Firmanın bir sonraki ödemesi önce kasaya döner.",
                en: "In Gordion that pin is the Pim vault. When a chain cannot close on its own cash, the vault lends to the firm that is short, against its accepted receivables, inside the settling transaction. The firm's next payout repays the vault first.",
              })}
            </p>
            <dl className="terms">
              <dt>{t({ tr: "Kredi sınırı", en: "Credit line" })}</dt>
              <dd>
                {t({ tr: "Onaylı alacakların ", en: "" })}
                <span className="figure num">{pct(CLUSTER.ltvBps)}</span>
                {t({ tr: "'si, en çok ", en: " of accepted receivables, at most " })}
                <span className="figure num">{eur(BigInt(CLUSTER.creditCapEur) * 1_000_000n)}</span>
              </dd>
              <dt>{t({ tr: "Ücret", en: "Fee" })}</dt>
              <dd>
                {t({ tr: "Çekilen tutarın ", en: "" })}
                <span className="figure num">{pct(CLUSTER.feeBps)}</span>
                {t({ tr: "'i, geri ödemeyle kasaya kalır", en: " of the amount drawn, paid to the vault with the repayment" })}
              </dd>
              <dt>{t({ tr: "Kasa payı", en: "Vault share" })}</dt>
              <dd>
                {t({
                  tr: "ERC-4626. Ücretler payın değerini artırır; çekim yalnızca kasada boşta duran tutar kadar yapılır.",
                  en: "ERC-4626. Fees raise the share price; withdrawals are limited to what sits idle in the vault.",
                })}
              </dd>
            </dl>
            <CreditLineChart receivable={marmaraReceivable} line={marmaraLine} drawn={STORY.round2.pim} />
            <Link href="/vault" className="button button-quiet">
              {t({ tr: "Pim Kasası'nı aç", en: "Open the Pim vault" })}
            </Link>
          </div>
        </div>
      </section>

      <section className="closing-band">
        <MosaicBorder tone="dark" />
        <div className="wrap closing section">
          <p className="lede">
            {t({
              tr: `Demo zincirinde iki turda ${eur(closedTotal)} borç kapandı ve bunun için yalnızca ${eur(cashTotal)} nakit hareket etti. Aynı zinciri sandbox'ta kendin çöz: her adım Fuji'de gerçek bir işlem.`,
              en: `In the demo chain two rounds closed ${eur(closedTotal)} of debt while only ${eur(cashTotal)} of cash moved. Untie the same chain yourself in the sandbox: every step is a real Fuji transaction.`,
            })}
          </p>
          <div className="hero-actions">
            <Link href="/sandbox" className="button button-light">
              {t({ tr: "Sandbox'ı aç", en: "Open the sandbox" })}
            </Link>
          </div>
        </div>
        <MosaicBorder tone="dark" flip />
      </section>
    </>
  );
}
