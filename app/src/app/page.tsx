"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Planet } from "@/components/Planet";
import { Stars } from "@/components/Stars";
import { Network } from "@/components/Network";
import { useLang, useT } from "@/lib/i18n";
import { ADDRESSES, addressUrl, formatEur } from "@/lib/format";
import { CLUSTER } from "@/lib/demo";
import { STORY } from "@/lib/story";

/** How far the story has scrolled, 0 → 1. One value drives the planet and the network. */
function useStoryProgress() {
  const ref = useRef<HTMLDivElement>(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    let last = -1;
    const measure = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const next = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - vh)));
      if (Math.abs(next - last) < 0.001) return;
      last = next;
      setP(next);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    measure();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  return { ref, p };
}

export default function Home() {
  const t = useT();
  const { lang } = useLang();
  const eur = (u: bigint) => formatEur(u, lang);
  const { ref, p } = useStoryProgress();
  const closed = STORY.round1.closed + STORY.round2.closed;
  const cash = STORY.round2.ownCash + STORY.round2.pim;
  const ltv = lang === "tr" ? `%${CLUSTER.ltvBps / 100}` : `${CLUSTER.ltvBps / 100}%`;

  return (
    <div style={{ position: "relative" }}>
      <Stars />
      <Planet p={p} />

      <div className="story wrap" ref={ref}>
        <div className="story-col">
          <section className="hero">
            <div className="eyebrow fade-in" style={{ animationDelay: ".1s" }}>
              {t({ tr: "Tedarik zinciri mahsubu · Avalanche", en: "Supply-chain set-off · Avalanche" })}
            </div>
            <h1 className="fade-in" style={{ animationDelay: ".25s" }}>
              <span className="h-night">
                {t({ tr: "Borç düğümünü ", en: "Untie the debt knot in " })}
                <em>{t({ tr: "tek işlemde", en: "one transaction." })}</em>
                {t({ tr: " çöz.", en: "" })}
              </span>
              <span className="h-ivory">
                {t({ tr: "Düğümü ", en: "The " })}
                <em>{t({ tr: "pim çözer.", en: "pin unties it." })}</em>
              </span>
            </h1>
            <p className="lead fade-in" style={{ animationDelay: ".4s" }}>
              {t({
                tr: "Gordion, ödenmemiş faturaların içindeki halkaları bulur, birbirini götüreni tek işlemde mahsup eder; nakdi yetmeyen halkayı Pim Kasası tamamlar. Her tur Avalanche’ta kayıtlı.",
                en: "Gordion finds the loops inside a web of unpaid invoices, sets off what cancels in one transaction, and lets the Pim vault lend to the link that falls short. Every round is on record on Avalanche.",
              })}
            </p>
            <div className="btns fade-in" style={{ animationDelay: ".55s" }}>
              <Link className="btn" href="/play">
                {t({ tr: "Canlı dene", en: "Try it live" })}
              </Link>
              <Link className="btn ghost" href="/sandbox">
                {t({ tr: "Sandbox", en: "Sandbox" })}
              </Link>
              <Link className="btn ghost" href="/audit">
                {t({ tr: "Denetimi oku", en: "Read the audit" })}
              </Link>
            </div>
            <div className="hint fade-in" style={{ animationDelay: ".7s" }}>
              {t({ tr: "Aşağı kaydır ↓ demo küme çözülsün", en: "Scroll ↓ to untie the demo cluster" })}
            </div>
          </section>

          <section className="step">
            <div className="k">{t({ tr: "01 — DÜĞÜM", en: "01 — THE KNOT" })}</div>
            <h2>{t({ tr: "Herkes herkese borçlu.", en: "Everyone owes everyone." })}</h2>
            <p>
              {t({
                tr: `Aynı tedarik zincirindeki altı firma, ${eur(STORY.totalDebt)} tutarında onaylı faturanın üzerinde oturuyor. Her biri önce ötekinin ödemesini bekliyor.`,
                en: `Six firms in one supply chain sit on ${eur(STORY.totalDebt)} of accepted invoices. Each one waits for another to pay.`,
              })}
            </p>
            <div className="why">
              <div className="why-k">{t({ tr: "TÜRKİYE’DE BUGÜN", en: "IN TÜRKİYE TODAY" })}</div>
              <dl>
                <div>
                  <dt>{t({ tr: "60–95 gün", en: "60–95 days" })}</dt>
                  <dd>
                    {t({ tr: "hızlı tüketimde ödeme vadesi; 2021’de 45–⁠60 gündü. ", en: "payment terms in consumer goods, up from 45–⁠60 in 2021. " })}
                    <a href="https://www.capital.com.tr/is-dunyasi/arastirmalar/satis-var-tahsilat-yok">Capital</a>
                  </dd>
                </div>
                <div>
                  <dt>{t({ tr: "%40", en: "40%" })}</dt>
                  <dd>
                    {t({ tr: "TL ticari kredinin yıllık faizi, beklemeyi krediyle kapatmanın bedeli. ", en: "a year on TL commercial loans: the price of bridging the wait. " })}
                    <a href="https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/PPK/PPK+Toplanti+Ozetleri/DUY2026-05">TCMB</a>
                  </dd>
                </div>
                <div>
                  <dt>{t({ tr: "308 milyar TL", en: "TL 308 billion" })}</dt>
                  <dd>
                    {t({ tr: "Ocak–⁠Ekim 2026’da karşılıksız çıkan çek, bir yılda %49 artış. ", en: "of cheques bounced in January–⁠October 2026, up 49% on the year. " })}
                    <a href="https://www.alomaliye.com/?p=194409">TBB Risk Merkezi</a>
                  </dd>
                </div>
              </dl>
            </div>
          </section>
          <section className="step">
            <div className="k">{t({ tr: "02 — MAHSUP", en: "02 — SET-OFF" })}</div>
            <h2>{t({ tr: "Sadece dönen para.", en: "Money that only goes in circles." })}</h2>
            <p>
              {t({
                tr: `Solver, yani turun planını hesaplayan program, fatura ağındaki halkaları bulur: A B’ye, B C’ye, C A’ya borçlu. Gordion kontratı bu borçları tek bir takas işleminde birbirinden düşer; buna mahsup denir. 1. tur ${eur(STORY.round1.closed)} borcu hiç nakit kullanmadan kapatır.`,
                en: `The solver, the program that plans each round, finds the loops in the invoice network: A owes B, B owes C, C owes A. The Gordion contract cancels those debts against each other in one settle transaction; that is set-off. Round 1 closes ${eur(STORY.round1.closed)} without any cash.`,
              })}
            </p>
          </section>
          <section className="step">
            <div className="k">{t({ tr: "03 — PİM", en: "03 — THE PIN" })}</div>
            <h2>{t({ tr: "Eksik halkaya pim.", en: "A pin for the missing link." })}</h2>
            <p>
              {t({
                tr: `2. turda Arasta ${eur(STORY.round2.ownCash)} nakit getirir. Teyel’in eksiğini Pim Kasası, onaylı alacaklarının ${ltv}’sine kadar, aynı işlemin içinde ${eur(STORY.round2.pim)} krediyle tamamlar. Bu turda ${eur(STORY.round2.closed)} kapanır.`,
                en: `In round 2 Arasta brings ${eur(STORY.round2.ownCash)} of cash. The Pim vault lends Teyel the ${eur(STORY.round2.pim)} it is short, up to ${ltv} of its accepted receivables, inside the same transaction. The round closes ${eur(STORY.round2.closed)}.`,
              })}
            </p>
          </section>
          <section className="step">
            <div className="k">{t({ tr: "04 — KALAN", en: "04 — WHAT IS LEFT" })}</div>
            <h2>{t({ tr: "Sadece kalan bekler.", en: "Only the rest waits." })}</h2>
            <p>
              {t({
                tr: `İki turda ${eur(closed)} borç kapandı; yalnızca ${eur(cash)} nakit hareket etti. Kalan ${eur(STORY.remaining)} sonraki tura kalır; Teyel’in sonraki tahsilatı her şeyden önce krediyi kasaya öder. Fuji’deki demo koşusunda 3. tur bunu yaptı ve bütün faturalar kapandı.`,
                en: `Two rounds closed ${eur(closed)} of debt while only ${eur(cash)} of cash moved. The remaining ${eur(STORY.remaining)} waits for the next round; Teyel’s next payout repays the vault before anything else. In the Fuji demo run, round 3 did exactly that and every invoice closed.`,
              })}
            </p>
          </section>

          <section className="stats" aria-label={t({ tr: "Demo kümenin sonuçları", en: "Demo cluster results" })}>
            <div className="top">
              <span>{t({ tr: "DEMO KÜME · SİMÜLASYON", en: "DEMO CLUSTER · SIMULATION" })}</span>
              <span>{t({ tr: "AVALANCHE FUJI TEST AĞI", en: "AVALANCHE FUJI TESTNET" })}</span>
            </div>
            <dl className="grid">
              <div>
                <dt>{t({ tr: "Kümedeki onaylı faturalar", en: "Accepted invoices in the cluster" })}</dt>
                <dd className="num">{eur(STORY.totalDebt)}</dd>
              </div>
              <div>
                <dt>{t({ tr: "İki turda kapandı", en: "Closed in two rounds" })}</dt>
                <dd className="g num">{eur(closed)}</dd>
              </div>
              <div>
                <dt>
                  {t({
                    tr: `Hareket eden nakit (${eur(STORY.round2.ownCash)} nakit, ${eur(STORY.round2.pim)} Pim)`,
                    en: `Cash that moved (${eur(STORY.round2.ownCash)} cash, ${eur(STORY.round2.pim)} Pim)`,
                  })}
                </dt>
                <dd className="num">{eur(cash)}</dd>
              </div>
              <div>
                <dt>{t({ tr: "Hâlâ açık", en: "Still outstanding" })}</dt>
                <dd className="num">{eur(STORY.remaining)}</dd>
              </div>
            </dl>
          </section>

          <section className="built">
            <h2>
              {t({ tr: "", en: "Built for " })}
              <em>Avalanche</em>
              {t({ tr: " için yapıldı.", en: "." })}
            </h2>
            <div className="row">
              <div className="k">C-CHAIN</div>
              <div>
                <h3>{t({ tr: "Tek işlem: ya hepsi ya hiçbiri", en: "One transaction: all or nothing" })}</h3>
                <p>
                  {t({
                    tr: "Gordion kontratı solver’ın planını tek bir C-Chain işleminde uygular. Her fatura ve her firmanın bakiyesi kontrol edilir; biri bile tutmazsa hiçbir token hareket etmez.",
                    en: "The Gordion contract applies the solver’s plan in one C-Chain transaction. Every invoice and every firm’s balance is checked; if one check fails, no token moves.",
                  })}
                </p>
              </div>
            </div>
            <div className="row">
              <div className="k">PİM · ERC-4626</div>
              <div>
                <h3>{t({ tr: "Eksik halkayı kasa tamamlar", en: "The vault lends the missing link" })}</h3>
                <p>
                  {t({
                    tr: `Pim Kasası, nakdi yetmeyen firmaya, kasanın kabul ettiği alıcılardan olan onaylı alacaklarının ${ltv}’sine kadar aynı işlemin içinde kredi verir. Firmanın sonraki tahsilatı önce kasaya döner; ücretler kasa payının değerini artırır ve zarar rezervini besler.`,
                    en: `The Pim vault lends a firm that is short up to ${ltv} of its accepted receivables from buyers the vault rates, inside the same transaction. The firm’s next payout repays the vault before anything else; fees raise the value of a vault share and fill a loss reserve.`,
                  })}
                </p>
              </div>
            </div>
            <div className="row">
              <div className="k">{t({ tr: "DENETİM", en: "AUDIT" })}</div>
              <div>
                <h3>{t({ tr: "Her adım kayıtta", en: "Every step on the record" })}</h3>
                <p>
                  {t({ tr: "Kontratlar Fuji’de yayında ve Snowtrace’te doğrulanmış: ", en: "The contracts are live on Fuji and verified on Snowtrace: " })}
                  <a href={addressUrl(ADDRESSES.gordion)}>Gordion</a>, <a href={addressUrl(ADDRESSES.pimVault)}>{t({ tr: "Pim Kasası", en: "Pim vault" })}</a>,{" "}
                  <a href={addressUrl(ADDRESSES.token)}>tEUR</a>.{" "}
                  {t({
                    tr: "Her fatura, tur ve kredi herkesin kontrol edebileceği bir iz bırakır.",
                    en: "Every invoice, round and loan leaves a trail anyone can check.",
                  })}
                </p>
              </div>
            </div>
            <div className="btns" style={{ paddingTop: 16 }}>
              <Link className="btn" href="/play">
                {t({ tr: "Canlı dene", en: "Try it live" })}
              </Link>
              <Link className="btn ghost" href="/sandbox">
                {t({ tr: "Sandbox", en: "Sandbox" })}
              </Link>
            </div>
          </section>
        </div>

        <Network p={p} />
      </div>
    </div>
  );
}
