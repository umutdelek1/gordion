"use client";

import Link from "next/link";
import { Hero } from "@/components/Hero";
import { Cheque } from "@/components/Cheque";
import { Linchpin } from "@/components/Linchpin";
import { CarryChart, CreditLineChart, TermsChart } from "@/components/Charts";
import { StepIcon } from "@/components/Mosaic";
import { useLang, useT } from "@/lib/i18n";
import { formatEur } from "@/lib/format";
import { CLUSTER, INVOICES } from "@/lib/demo";
import { STORY } from "@/lib/story";

const STEPS = [
  {
    title: { tr: "Fatura onaylanır", en: "Invoices are accepted" },
    text: {
      tr: "Satıcı faturayı kaydeder, borçlu zincirde onaylar. Ardından 15 saniyelik itiraz süresi işler.",
      en: "The seller registers the invoice and the debtor accepts it on chain. A 15-second veto window follows.",
    },
  },
  {
    title: { tr: "Solver planlar", en: "The solver plans" },
    text: {
      tr: "En çok borcu en az nakitle kapatan mahsubu bulur. Eski faturalar önce, firmanın kendi nakdi Pim’den önce gelir.",
      en: "It finds the set-off that closes the most debt with the least cash. Older invoices first, own cash before Pim.",
    },
  },
  {
    title: { tr: "Tek işlemde kapanır", en: "One transaction settles" },
    text: {
      tr: "Kapanış işlemi her faturayı ve her firmanın bakiyesini kontrol eder. Biri bile tutmazsa hiçbir token hareket etmez.",
      en: "The settling transaction checks every invoice and every firm’s position. If one check fails, no token moves.",
    },
  },
  {
    title: { tr: "Pim eksik halkayı tamamlar", en: "Pim lends the missing link" },
    text: {
      tr: "Nakdi yetmeyen firma onaylı alacaklarına karşılık Pim Kasası’ndan çeker. Sonraki ödemesi önce kasaya döner.",
      en: "A firm short of cash draws from the Pim vault against its accepted receivables. Its next payout repays the vault first.",
    },
  },
];

export default function Home() {
  const t = useT();
  const { lang } = useLang();
  const eur = (u: bigint) => formatEur(u, lang);
  const pct = (bps: number) => (lang === "tr" ? `%${(bps / 100).toLocaleString("tr-TR")}` : `${bps / 100}%`);
  // Marmara's accepted receivables when round 2 opens, and the credit line the contract gives against them.
  const marmaraReceivable = INVOICES.reduce(
    (sum, inv, i) => (inv.seller === "marmara" ? sum + (STORY.start[i] as bigint) - (STORY.round1.x[i] as bigint) : sum),
    0n,
  );
  const capUnits = BigInt(CLUSTER.creditCapEur) * 1_000_000n;
  const byLtv = (marmaraReceivable * BigInt(CLUSTER.ltvBps)) / 10_000n;
  const marmaraLine = byLtv < capUnits ? byLtv : capUnits;

  return (
    <>
      <Hero />

      <section className="section problem">
        <div className="wrap">
          <div className="problem-lead">
            <div>
              <h2>{t({ tr: "Bir halka kopunca bütün zincir kopuyor", en: "When one link fails, the whole chain fails" })}</h2>
              <p className="lede">
                {t({
                  tr: "Türk iş dünyası çok taraflı ödemeyi zaten yapıyor: aldığı çeki ciro edip tedarikçisine veriyor. Ama kâğıt, zincirin her halkasına bağlı.",
                  en: "Turkish firms already settle across many parties: they endorse the cheque they received to their supplier. But the paper hangs on every link.",
                })}
              </p>
              <p className="big-figure num">
                {lang === "tr" ? (
                  <>
                    308
                    <br />
                    milyar&nbsp;TL
                  </>
                ) : (
                  "₺308\u00a0bn"
                )}
              </p>
              <p>
                {t({
                  tr: "Ocak–Ekim 2026 arasında karşılıksız çıkan çek tutarı; bir yıl öncesinden %49 fazla.",
                  en: "Bounced cheques from January to October 2026, up 49% on a year earlier.",
                })}{" "}
                <a className="source" href="https://www.alomaliye.com/?p=194409">
                  {t({ tr: "Kaynak: TBB Risk Merkezi", en: "Source: TBB Risk Merkezi" })}
                </a>
              </p>
            </div>
            <Cheque />
          </div>

          <div className="facts">
            <div className="fact">
              <p className="fact-figure num">{t({ tr: "60–95\u00a0gün", en: "60–95\u00a0days" })}</p>
              <p>
                {t({
                  tr: "Hızlı tüketimde ortalama ödeme vadesi, 2025. 2021’de 45–60 gündü; dayanıklı tüketimde 110–120 güne çıktı.",
                  en: "Average payment terms in fast-moving consumer goods, 2025, up from 45–60 days in 2021; 110–120 days in durables.",
                })}{" "}
                <a className="source" href="https://www.capital.com.tr/is-dunyasi/arastirmalar/satis-var-tahsilat-yok">
                  {t({ tr: "Kaynak: Capital", en: "Source: Capital" })}
                </a>
              </p>
              <TermsChart />
            </div>
            <div className="fact">
              <p className="fact-figure num">{t({ tr: "%40,1", en: "40.1%" })}</p>
              <p>
                {t({
                  tr: "TL ticari kredi faizi. Alacağını bekleyen firma ya bu faizle borçlanıyor ya da kendi tedarikçisini bekletiyor.",
                  en: "Commercial lira loan rate. A firm waiting for its receivables borrows at this rate or makes its own suppliers wait.",
                })}{" "}
                <a className="source" href="https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/PPK/PPK+Toplanti+Ozetleri/DUY2026-05">
                  {t({ tr: "Kaynak: TCMB", en: "Source: TCMB" })}
                </a>
              </p>
              <CarryChart />
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <h2>{t({ tr: "Bir tur nasıl kapanır", en: "How a round closes" })}</h2>
          <p className="lede">
            {t({
              tr: "Kümedeki firmalar faturalarını zincire kaydeder. Bir tur açıldığında hepsi tek bir hesapta buluşur.",
              en: "Firms in a cluster record their invoices on chain. When a round opens, all of them meet in one calculation.",
            })}
          </p>
          <ol className="stations">
            {STEPS.map((s, i) => (
              <li key={s.title.en}>
                <span className="station-mark num" aria-hidden="true">
                  {i + 1}
                </span>
                <StepIcon step={(i + 1) as 1 | 2 | 3 | 4} />
                <h3>{t(s.title)}</h3>
                <p>{t(s.text)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section pim">
        <div className="wrap pim-grid">
          <div>
            <h2>{t({ tr: "Düğümü çözen pim", en: "The pin that frees the knot" })}</h2>
            <blockquote className="legend">
              {t({
                tr: "Bir anlatıma göre İskender düğümü kesmedi. Arabanın okundaki pimi çekti; ipin uçları ortaya çıktı ve düğüm çözüldü.",
                en: "In one account Alexander did not cut the knot. He drew the linchpin from the wagon’s pole; the ends of the cord came free and the knot came undone.",
              })}
            </blockquote>
            <p className="small">
              {t({
                tr: "Aristobulos’un anlatımı, Plutarkhos ve Arrianos’ta aktarılır. Gordion, Ankara’nın güneybatısındaki Frig başkentidir. ",
                en: "Aristobulus’s account, as told by Plutarch and Arrian. Gordion is the Phrygian capital south-west of Ankara. ",
              })}
              <a href="https://en.wikipedia.org/wiki/Gordian_Knot">{t({ tr: "Kaynak", en: "Source" })}</a>
            </p>
            <Linchpin />
          </div>
          <div>
            <p className="lede">
              {t({
                tr: "Gordion’da o pim, Pim Kasası. Bir zincir kendi nakdiyle kapanamadığında kasa, sıkışan firmaya onaylı alacaklarına karşılık, kapanış işleminin içinde kredi verir. Firmanın bir sonraki ödemesi önce kasaya döner.",
                en: "In Gordion that pin is the Pim vault. When a chain cannot close on its own cash, the vault lends to the firm that is short, against its accepted receivables, inside the settling transaction. The firm’s next payout repays the vault first.",
              })}
            </p>
            <CreditLineChart receivable={marmaraReceivable} line={marmaraLine} drawn={STORY.round2.pim} />
            <dl className="terms">
              <dt>{t({ tr: "Kredi sınırı", en: "Credit line" })}</dt>
              <dd>
                {t({ tr: "Onaylı alacakların ", en: "" })}
                <span className="figure num">{pct(CLUSTER.ltvBps)}</span>
                {t({ tr: "’si, en çok ", en: " of accepted receivables, at most " })}
                <span className="figure num">{eur(capUnits)}</span>
              </dd>
              <dt>{t({ tr: "Ücret", en: "Fee" })}</dt>
              <dd>
                {t({ tr: "Çekilen tutarın ", en: "" })}
                <span className="figure num">{pct(CLUSTER.feeBps)}</span>
                {t({ tr: "’i, geri ödemeyle kasaya kalır", en: " of the amount drawn, paid to the vault with the repayment" })}
              </dd>
              <dt>{t({ tr: "Kasa payı", en: "Vault share" })}</dt>
              <dd>
                {t({
                  tr: "ERC-4626. Ücretler payın değerini artırır; çekim yalnızca kasada boşta duran tutar kadar yapılır.",
                  en: "ERC-4626. Fees raise the share price; withdrawals are limited to what sits idle in the vault.",
                })}
              </dd>
            </dl>
            <div className="hero-actions">
              <Link href="/sandbox" className="button button-primary">
                {t({ tr: "Zinciri sandbox’ta çöz", en: "Untie the chain in the sandbox" })}
              </Link>
              <Link href="/vault" className="text-link">
                {t({ tr: "Pim Kasası’nı aç", en: "Open the Pim vault" })}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
