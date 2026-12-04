"use client";

import { PageRail, type RailLink } from "@/components/PageRail";
import { RpcError } from "@/components/RpcError";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { loadAudit, RUN, type Audit, type AuditLeg, type AuditRound } from "@/lib/audit";
import { publicClient } from "@/lib/chain";
import { FIRMS, type FirmKey } from "@/lib/demo";
import { addressUrl, formatEur, txUrl, ADDRESSES } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";

const NAME = Object.fromEntries(FIRMS.map((f) => [f.key, f.name])) as Record<FirmKey, string>;
const shortHash = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; audit: Audit };

export default function AuditPage() {
  const t = useT();
  const { lang } = useLang();
  const eur = (v: bigint) => formatEur(v, lang);
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(() => {
    setState({ kind: "loading" });
    loadAudit(publicClient as never)
      .then((audit) => setState({ kind: "ready", audit }))
      .catch((e: unknown) => setState({ kind: "error", message: e instanceof Error ? e.message : String(e) }));
  }, []);
  useEffect(load, [load]);

  return (
    <section className="page wrap audit has-rail">
      <h2>{t({ tr: "Denetim", en: "Audit" })}</h2>
      <p className="lead">
        {t({
          tr: "Bu sayfa demo kümesini doğrudan Fuji’den okur. Her turun planını solver’a tarayıcında, yalnızca zincirdeki verilerle yeniden hesaplatır ve uygulananla karşılaştırır.",
          en: "This page reads the demo cluster straight from Fuji. It has the solver plan every round again in your browser, from on-chain data alone, and compares the result with what was settled.",
        })}
      </p>

      {state.kind === "loading" && (
        <p className="audit-status" role="status">
          {t({ tr: "Fuji’den okunuyor…", en: "Reading from Fuji…" })}
        </p>
      )}
      {state.kind === "error" && <RpcError message={state.message} onRetry={load} />}
      {state.kind === "ready" && <Report audit={state.audit} eur={eur} />}

      <AllTransactions />
      <AuditRail state={state} />
    </section>
  );
}

function Report({ audit, eur }: { audit: Audit; eur: (v: bigint) => string }) {
  const t = useT();
  const { lang } = useLang();
  const settled = audit.rounds.filter((r) => r.phase === "Settled");
  const matched = settled.filter((r) => r.check?.match).length;
  const total = audit.invoices.reduce((a, i) => a + i.amount, 0n);
  const closed = settled.reduce((a, r) => a + r.closed, 0n);
  const pim = settled.reduce((a, r) => a + r.pimUsed, 0n);
  const own = settled.reduce((a, r) => a + r.cashUsed, 0n) - pim;
  const open = audit.rounds.find((r) => r.phase === "Funding");
  const pct = (bps: number) => {
    const n = (bps / 100).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB");
    return lang === "tr" ? `%${n}` : `${n}%`;
  };

  return (
    <>
      <dl className="audit-sum" id="ozet">
        <div>
          <dt>{t({ tr: "Solver ile birebir aynı", en: "Identical to the solver" })}</dt>
          <dd className={matched === settled.length ? "g" : "bad"}>
            {matched}/{settled.length} {t({ tr: "tur", en: "rounds" })}
          </dd>
        </div>
        <div>
          <dt>{t({ tr: "Kapanan fatura borcu", en: "Invoice debt closed" })}</dt>
          <dd className="num">{eur(closed)}</dd>
        </div>
        <div>
          <dt>{t({ tr: "Hareket eden firma nakdi", en: "Firms’ own cash that moved" })}</dt>
          <dd className="num">{eur(own)}</dd>
        </div>
        <div>
          <dt>{t({ tr: "Pim kredisi (geri ödendi)", en: "Pim credit (repaid)" })}</dt>
          <dd className="num">{eur(pim)}</dd>
        </div>
      </dl>

      <p className="audit-rules">
        {t({ tr: "Küme kuralları, oluşturulduğu işlemden: ", en: "Cluster rules, from the transaction that created it: " })}
        {t({ tr: "kredi, onaylı alacakların ", en: "credit up to " })}
        <b>{pct(audit.rules.ltvBps)}</b>
        {t({ tr: "’sine kadar, en çok ", en: " of accepted receivables, at most " })}
        <b>{eur(audit.rules.creditCap)}</b>
        {t({ tr: "; kredi ücreti ", en: "; credit fee " })}
        <b>{pct(audit.rules.feeBps)}</b>
        {t({ tr: "; borçlunun itiraz süresi ", en: "; the debtor’s veto window " })}
        <b>{audit.rules.eligibilityDelay.toString()} {t({ tr: "saniye", en: "seconds" })}</b>
        {t({ tr: " (demo için kısa). ", en: " (short for the demo). " })}
        <a href={txUrl(audit.clusterTx)}>{t({ tr: "İşlemi gör", en: "See the transaction" })}</a>
        {". "}
        {t({
          tr: `Toplam ${audit.invoices.length} fatura, ${eur(total)}; açık turda bekleyen ${eur(total - closed)}.`,
          en: `${audit.invoices.length} invoices in all, ${eur(total)}; ${eur(total - closed)} waits in the open round.`,
        })}
      </p>

      {settled.map((r) => (
        <RoundCard key={r.id} round={r} eur={eur} />
      ))}

      {open && (
        <article className="round" id={`tur-${open.id}`}>
          <header>
            <h3>{t({ tr: `${open.id}. tur`, en: `Round ${open.id}` })}</h3>
            <span className="tag">{t({ tr: "açık", en: "open" })}</span>
          </header>
          <p className="round-note">
            {t({
              tr: "Fonlama kapandı, takas penceresi açık. Bu tur, sandbox’taki saldırı denemelerinin canlı zincir durumuna karşı simüle edilebilmesi için açık bırakıldı. Son takas zamanı: ",
              en: "Funding is closed and the settle window is open. The round is left open so the sandbox can simulate attacks against live chain state. Settle deadline: ",
            })}
            <span className="num">{new Date(Number(open.settleDeadline) * 1000).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB")}</span>.{" "}
            <Link href="/sandbox">{t({ tr: "Sandbox’ta dene", en: "Try it in the sandbox" })}</Link>
          </p>
        </article>
      )}

      {audit.loans.length > 0 && (
        <article className="round" id="krediler">
          <header>
            <h3>{t({ tr: "Pim kredileri", en: "Pim loans" })}</h3>
          </header>
          <table className="legs">
            <thead>
              <tr>
                <th scope="col">{t({ tr: "Firma", en: "Firm" })}</th>
                <th scope="col">{t({ tr: "Ne oldu", en: "What happened" })}</th>
                <th scope="col" className="r">
                  {t({ tr: "Anapara", en: "Principal" })}
                </th>
                <th scope="col" className="r">
                  {t({ tr: "Ücret", en: "Fee" })}
                </th>
                <th scope="col" className="r">
                  {t({ tr: "İşlem", en: "Transaction" })}
                </th>
              </tr>
            </thead>
            <tbody>
              {audit.loans.map((l) => (
                <tr key={`${l.tx}-${l.kind}`}>
                  <td>{NAME[l.firm]}</td>
                  <td>
                    {l.kind === "draw"
                      ? t({ tr: `${l.round}. turun takasında çekildi`, en: `Drawn inside the round ${l.round} settle` })
                      : t({ tr: `${l.round}. tur tahsilatından önce geri ödendi`, en: `Repaid from its round ${l.round} payout, before anything else` })}
                  </td>
                  <td className="r num">{eur(l.principal)}</td>
                  <td className="r num">{eur(l.fee)}</td>
                  <td className="r">
                    <a className="mono" href={txUrl(l.tx)}>
                      {shortHash(l.tx)}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}
    </>
  );
}

function RoundCard({ round, eur }: { round: AuditRound; eur: (v: bigint) => string }) {
  const t = useT();
  const pim = round.pimUsed;
  const own = round.cashUsed - pim;
  const budgets = Object.entries(round.budgets) as [FirmKey, bigint][];
  return (
    <article className="round" id={`tur-${round.id}`}>
      <header>
        <h3>{t({ tr: `${round.id}. tur`, en: `Round ${round.id}` })}</h3>
        <span className="tag">{round.credit ? t({ tr: "mahsup + kredi", en: "netting + credit" }) : t({ tr: "yalnızca mahsup", en: "netting only" })}</span>
        {round.settleTx && (
          <a className="mono txl" href={txUrl(round.settleTx)}>
            {t({ tr: "takas işlemi", en: "settle transaction" })} {shortHash(round.settleTx)}
          </a>
        )}
      </header>
      <dl className="round-facts">
        <div>
          <dt>{t({ tr: "Kapanan", en: "Closed" })}</dt>
          <dd className="num">{eur(round.closed)}</dd>
        </div>
        <div>
          <dt>{t({ tr: "Firma nakdi", en: "Own cash" })}</dt>
          <dd className="num">{eur(own)}</dd>
        </div>
        <div>
          <dt>{t({ tr: "Pim kredisi", en: "Pim credit" })}</dt>
          <dd className="num">{eur(pim)}</dd>
        </div>
      </dl>
      {budgets.length > 0 && (
        <p className="round-note">
          {t({ tr: "Yatırılan bütçeler: ", en: "Budgets deposited: " })}
          {budgets.map(([f, v], i) => (
            <span key={f}>
              {i > 0 ? ", " : ""}
              {NAME[f]} <span className="num">{eur(v)}</span>
            </span>
          ))}
          .
        </p>
      )}
      {round.check && (
        <p className={`check ${round.check.match ? "ok" : "bad"}`}>
          {round.check.match
            ? t({
                tr: `Solver, zincirdeki girdilerle aynı planı üretti: ${round.legs.length} fatura, aynı tutarlar.`,
                en: `The solver, fed with on-chain inputs, produced the same plan: ${round.legs.length} invoices, same amounts.`,
              })
            : t({
                tr: `Fark var: solver ${eur(round.check.closed)} kapatırdı, zincirde ${eur(round.closed)} kapandı.`,
                en: `Mismatch: the solver would close ${eur(round.check.closed)}, the chain closed ${eur(round.closed)}.`,
              })}
        </p>
      )}
      <LegTable legs={round.legs} eur={eur} />
    </article>
  );
}

function LegTable({ legs, eur }: { legs: AuditLeg[]; eur: (v: bigint) => string }) {
  const t = useT();
  return (
    <table className="legs">
      <thead>
        <tr>
          <th scope="col">{t({ tr: "Fatura", en: "Invoice" })}</th>
          <th scope="col">{t({ tr: "Borçlu → alacaklı", en: "Debtor → seller" })}</th>
          <th scope="col" className="r">
            {t({ tr: "Bu turda kapanan", en: "Closed this round" })}
          </th>
        </tr>
      </thead>
      <tbody>
        {legs.map((l) => (
          <tr key={l.invoiceId}>
            <td className="mono">{l.number}</td>
            <td>
              {NAME[l.debtor]} → {NAME[l.seller]}
            </td>
            <td className="r num">{eur(l.x)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const PHASE_NAMES: Record<string, { tr: string; en: string }> = {
  fund: { tr: "Gaz için AVAX", en: "AVAX for gas" },
  cluster: { tr: "Küme ve üyeler", en: "Cluster and members" },
  invoices: { tr: "Faturalar ve onaylar", en: "Invoices and acceptances" },
  cash: { tr: "Arasta’nın test nakdi", en: "Arasta’s test cash" },
  round1: { tr: "1. tur", en: "Round 1" },
  round2: { tr: "2. tur", en: "Round 2" },
  round3: { tr: "3. tur", en: "Round 3" },
  "open-round": { tr: "Açık 4. tur", en: "Open round 4" },
};

function AllTransactions() {
  const t = useT();
  const phases = [...new Set(RUN.steps.map((s) => s.phase))];
  return (
    <details className="all-tx" id="islemler">
      <summary>
        {t({ tr: `Demo koşusunun ${RUN.steps.length} işleminin tamamı`, en: `All ${RUN.steps.length} transactions of the demo run` })}
      </summary>
      <p className="round-note">
        {t({
          tr: "Hepsi önce Fuji’nin yerel bir kopyasında denendi, sonra aynı imzalı baytlar Fuji’ye gönderildi. Kontratlar: ",
          en: "Each was rehearsed on a local replica of Fuji, then the same signed bytes were sent to Fuji. Contracts: ",
        })}
        <a href={addressUrl(ADDRESSES.gordion)}>Gordion</a>, <a href={addressUrl(ADDRESSES.pimVault)}>PimVault</a>,{" "}
        <a href={addressUrl(ADDRESSES.token)}>tEUR</a>.
      </p>
      {phases.map((p) => (
        <div key={p} className="tx-group">
          <h4>{t(PHASE_NAMES[p] ?? { tr: p, en: p })}</h4>
          <ol>
            {RUN.steps
              .filter((s) => s.phase === p)
              .map((s) => (
                <li key={s.hash}>
                  <span>{s.label}</span>
                  <a className="mono" href={txUrl(s.hash)}>
                    {shortHash(s.hash)}
                  </a>
                </li>
              ))}
          </ol>
        </div>
      ))}
    </details>
  );
}

function AuditRail({ state }: { state: { kind: string; audit?: Audit } }) {
  const t = useT();
  const links: RailLink[] = [];
  let fact = null;
  if (state.kind === "ready" && state.audit) {
    const a = state.audit;
    const settled = a.rounds.filter((r) => r.phase === "Settled");
    const matched = settled.filter((r) => r.check?.match).length;
    links.push({ id: "ozet", label: t({ tr: "Özet", en: "Summary" }) });
    for (const r of a.rounds) links.push({ id: `tur-${r.id}`, label: t({ tr: `${r.id}. tur`, en: `Round ${r.id}` }) + (r.phase === "Funding" ? t({ tr: " (açık)", en: " (open)" }) : "") });
    if (a.loans.length > 0) links.push({ id: "krediler", label: t({ tr: "Pim kredileri", en: "Pim loans" }) });
    fact = (
      <div className="rail-fact">
        <span className="rail-big">
          {matched}/{settled.length}
        </span>
        <span>{t({ tr: "tur solver ile birebir aynı", en: "rounds identical to the solver" })}</span>
      </div>
    );
  }
  if (state.kind === "loading")
    fact = (
      <div className="rail-fact" role="status">
        <span className="rail-big rail-wait">…</span>
        <span>{t({ tr: "Fuji’den okunuyor, turlar yeniden planlanıyor", en: "Reading Fuji and re-planning the rounds" })}</span>
      </div>
    );
  links.push({ id: "islemler", label: t({ tr: "Tüm işlemler", en: "All transactions" }) });
  return <PageRail links={links}>{fact}</PageRail>;
}
