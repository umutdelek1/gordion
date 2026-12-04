"use client";

import { PageRail } from "@/components/PageRail";
import { RpcError } from "@/components/RpcError";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { honestPlan, runScenario, SCENARIOS, type Outcome } from "@/lib/attacks";
import { publicClient } from "@/lib/chain";
import { CLUSTER, FIRMS, ROUND2_BUDGETS, type FirmKey } from "@/lib/demo";
import { formatEur } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { STORY, whatIfRound2 } from "@/lib/story";
import { importToGordion, parseUblTr, SAMPLES, type Mapped } from "@/lib/ubl";

const NAME = Object.fromEntries(FIRMS.map((f) => [f.key, f.name])) as Record<string, string>;

type Result = { kind: "running" } | { kind: "done"; outcome: Outcome } | { kind: "error"; message: string };

export default function SandboxPage() {
  const t = useT();
  const [tally, setTally] = useState({ tried: 0, stopped: 0 });
  return (
    <section className="page wrap audit has-rail">
      <h2>Sandbox</h2>
      <p className="lead">
        {t({
          tr: "Burada hiçbir şey imzalanmaz, zincirde hiçbir şey değişmez. Her deneme Fuji’deki canlı duruma karşı simüle edilir (eth_call) ve kontratın cevabı olduğu gibi gösterilir.",
          en: "Nothing is signed here and nothing changes on chain. Every attempt is simulated against live Fuji state (eth_call), and the contract’s answer is shown as it is.",
        })}
      </p>
      <nav className="page-index" aria-label={t({ tr: "Bu sayfada", en: "On this page" })}>
        <a href="#saldiri">{t({ tr: "Saldırı masası", en: "Attack desk" })}</a>
        <a href="#ya-soyle">{t({ tr: "Ya şöyle olsaydı?", en: "What if?" })}</a>
        <a href="#e-fatura">{t({ tr: "E-fatura", en: "E-invoice" })}</a>
      </nav>
      <OpenRound />
      <AttackDesk onTally={setTally} />
      <WhatIf />
      <EInvoiceImport />
      <PageRail
        links={[
          { id: "acik-tur", label: t({ tr: "Açık tur, canlı", en: "The open round, live" }) },
          { id: "saldiri", label: t({ tr: "Saldırı masası", en: "Attack desk" }) },
          { id: "ya-soyle", label: t({ tr: "Ya şöyle olsaydı?", en: "What if?" }) },
          { id: "e-fatura", label: t({ tr: "E-faturadan Gordion faturasına", en: "From e-invoice to Gordion invoice" }) },
        ]}
      >
        <div className="rail-fact">
          {tally.tried === 0 ? (
            <>
              <span className="rail-big">{SCENARIOS.length}</span>
              <span>
                {t({
                  tr: "saldırı denemesi; her biri kontratın kendi hatasıyla reddedilmeli. Hiçbir şey imzalanmaz.",
                  en: "attack attempts; each must be refused with the contract’s own error. Nothing is signed.",
                })}
              </span>
              <a className="rail-cta" href="#saldiri">
                {t({ tr: "Saldırı masasına git →", en: "Go to the attack desk →" })}
              </a>
            </>
          ) : (
            <>
              <span className="rail-big">
                {tally.stopped}/{SCENARIOS.length}
              </span>
              <span>
                {t({
                  tr: `saldırı beklendiği gibi durduruldu (${tally.tried} denendi), canlı Fuji durumuna karşı.`,
                  en: `attacks stopped as expected (${tally.tried} tried), against live Fuji state.`,
                })}
              </span>
            </>
          )}
        </div>
      </PageRail>
    </section>
  );
}

function WhatIf() {
  const t = useT();
  const { lang } = useLang();
  const eur = (v: bigint) => formatEur(v, lang);
  const [cash, setCash] = useState<number>(ROUND2_BUDGETS.arasta ?? 30_000);
  const [ltv, setLtv] = useState<number>(CLUSTER.ltvBps);
  const r = useMemo(() => whatIfRound2(cash, ltv), [cash, ltv]);
  const startOfRound = STORY.totalDebt - STORY.round1.closed;
  const pct = (bps: number) => (lang === "tr" ? `%${bps / 100}` : `${bps / 100}%`);
  const borrowers = Object.entries(r.draws) as [FirmKey, bigint][];
  return (
    <article className="round" id="ya-soyle">
      <header>
        <h3>{t({ tr: "Ya şöyle olsaydı?", en: "What if?" })}</h3>
        <span className="tag">{t({ tr: "solver tarayıcında çalışır", en: "the solver runs in your browser" })}</span>
      </header>
      <p className="round-note">
        {t({
          tr: `2. turun başında ${eur(startOfRound)} fatura açık. Arasta’nın getirdiği nakdi ve kasanın kredi oranını değiştir; solver her değişiklikte turu baştan planlar.`,
          en: `At the start of round 2, ${eur(startOfRound)} of invoices are open. Change Arasta’s cash and the vault’s credit ratio; the solver plans the round again on every change.`,
        })}
      </p>
      <div className="whatif">
        <label>
          <span>
            {t({ tr: "Arasta’nın nakdi", en: "Arasta’s cash" })} <b className="num">{eur(BigInt(cash) * 1_000_000n)}</b>
          </span>
          <input type="range" min={0} max={74_000} step={1_000} value={cash} onChange={(e) => setCash(Number(e.target.value))} />
        </label>
        <label>
          <span>
            {t({ tr: "Kredi oranı (alacakların)", en: "Credit ratio (of receivables)" })} <b className="num">{pct(ltv)}</b>
          </span>
          <input type="range" min={0} max={9_000} step={500} value={ltv} onChange={(e) => setLtv(Number(e.target.value))} />
        </label>
      </div>
      <dl className="round-facts" aria-live="polite">
        <div>
          <dt>{t({ tr: "Kapanır", en: "Closes" })}</dt>
          <dd className="num">{eur(r.closed)}</dd>
        </div>
        <div>
          <dt>{t({ tr: "Pim kredisi", en: "Pim credit" })}</dt>
          <dd className="num">{eur(r.pim)}</dd>
        </div>
        <div>
          <dt>{t({ tr: "Açık kalır", en: "Stays open" })}</dt>
          <dd className="num">{eur(r.left)}</dd>
        </div>
      </dl>
      <p className="round-note">
        {borrowers.length === 0
          ? t({ tr: "Bu ayarlarla kimse kredi çekmez.", en: "With these settings nobody borrows." })
          : borrowers.map(([f, d]) => t({ tr: `${NAME[f]} ${eur(d)} kredi çeker. `, en: `${NAME[f]} borrows ${eur(d)}. ` }))}
        {t({
          tr: "Kredi, yalnızca bu turda tahsil edilmeyecek alacaklara dayanır; kontrat da aynı kuralı uygular.",
          en: "Credit rests only on receivables this round does not collect; the contract applies the same rule.",
        })}
      </p>
    </article>
  );
}

function EInvoiceImport() {
  const t = useT();
  const { lang } = useLang();
  const eur = (v: bigint) => formatEur(v, lang);
  const [state, setState] = useState<
    { kind: "idle" } | { kind: "working"; source: string } | { kind: "error"; message: string } | { kind: "done"; source: string; mapped: Mapped }
  >({ kind: "idle" });

  const run = useCallback(async (xml: string, source: string) => {
    setState({ kind: "working", source });
    try {
      const invoice = parseUblTr(xml);
      const mapped = await importToGordion(publicClient as never, invoice);
      setState({ kind: "done", source, mapped });
    } catch (e) {
      setState({ kind: "error", message: (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 200) });
    }
  }, []);
  const loadSample = async (file: string) => run(await (await fetch(file)).text(), file.split("/").pop()!);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2_000_000) return setState({ kind: "error", message: "file larger than 2 MB" });
    run(await f.text(), f.name);
  };

  return (
    <article className="round" id="e-fatura">
      <header>
        <h3>{t({ tr: "E-faturadan Gordion faturasına", en: "From e-invoice to Gordion invoice" })}</h3>
        <span className="tag">UBL-TR 1.2</span>
      </header>
      <p className="round-note">
        {t({
          tr: "Bir e-fatura (UBL-TR XML) seç ya da yükle. Tarayıcı faturayı okur, Gordion faturasına çevirir ve satıcının anahtarıyla kaydedilseydi kontratın ne diyeceğini canlı Fuji’ye sorar. Dosya hiçbir yere gönderilmez.",
          en: "Pick or upload an e-invoice (UBL-TR XML). Your browser reads it, turns it into a Gordion invoice, and asks live Fuji what the contract would say if the seller’s key registered it. The file goes nowhere.",
        })}
      </p>
      <div className="btns" style={{ marginTop: 20 }}>
        {SAMPLES.map((s) => (
          <button key={s.file} className="btn ghost" type="button" onClick={() => loadSample(s.file)} disabled={state.kind === "working"}>
            {t(s.label)}
          </button>
        ))}
        <label className="btn ghost file-btn">
          {t({ tr: "Kendi dosyanı yükle", en: "Upload your own" })}
          <input type="file" accept=".xml,application/xml,text/xml" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
      </div>
      <div aria-live="polite">
        {state.kind === "working" && <p className="round-note">{t({ tr: "Okunuyor ve Fuji’ye soruluyor…", en: "Reading, and asking Fuji…" })}</p>}
        {state.kind === "error" && (
          <p className="check bad">
            {t({ tr: "Bu dosya okunamadı: ", en: "Could not read this file: " })}
            <span className="mono">{state.message}</span>
          </p>
        )}
        {state.kind === "done" && <MappedView m={state.mapped} source={state.source} eur={eur} />}
      </div>
      <p className="round-note small-note">
        {t({
          tr: "Örnekler kurgusaldır (VKN 0000000000). Gerçek bir kümede faturayı satıcı kendi cüzdanıyla kaydeder ve borçlu onaylar; bu bölüm yalnızca simülasyon yapar.",
          en: "The samples are fictional (tax id 0000000000). In a real cluster the seller registers the invoice from its own wallet and the debtor accepts it; this section only simulates.",
        })}
        {" "}
        {SAMPLES.map((s, i) => (
          <span key={s.file}>
            {i > 0 ? " · " : ""}
            <a href={s.file} download>
              {s.file.split("/").pop()}
            </a>
          </span>
        ))}
      </p>
    </article>
  );
}

function MappedView({ m, source, eur }: { m: Mapped; source: string; eur: (v: bigint) => string }) {
  const t = useT();
  const inv = m.invoice;
  const name = (k?: FirmKey) => (k ? NAME[k] : "—");
  return (
    <>
      <table className="legs">
        <thead>
          <tr>
            <th scope="col">{t({ tr: `E-fatura (${source})`, en: `E-invoice (${source})` })}</th>
            <th scope="col">{t({ tr: "Gordion’da", en: "In Gordion" })}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              {t({ tr: "Numara", en: "Number" })} <span className="mono">{inv.number}</span>
            </td>
            <td className="mono">{m.numberHash ? `numberHash ${m.numberHash.slice(0, 12)}…` : "—"}</td>
          </tr>
          <tr>
            <td>
              {t({ tr: "Satıcı", en: "Seller" })}: {inv.seller.name}
            </td>
            <td>{name(m.seller)}</td>
          </tr>
          <tr>
            <td>
              {t({ tr: "Alıcı", en: "Buyer" })}: {inv.buyer.name}
            </td>
            <td>{t({ tr: `Borçlu: ${name(m.debtor)}`, en: `Debtor: ${name(m.debtor)}` })}</td>
          </tr>
          <tr>
            <td>
              {t({ tr: "Ödenecek tutar", en: "Payable" })}: <span className="num">{inv.amount} {inv.currency}</span>
            </td>
            <td className="num">{m.units !== undefined && inv.currency === "EUR" ? eur(m.units) : "—"}</td>
          </tr>
          <tr>
            <td>
              {t({ tr: "Vade", en: "Due" })}: <span className="num">{inv.dueDate ?? "—"}</span>
            </td>
            <td className="num">{m.dueTs !== undefined ? `dueTs ${m.dueTs.toString()}` : "—"}</td>
          </tr>
        </tbody>
      </table>
      {m.problems.length > 0 && (
        <p className="check bad">
          {t({ tr: "Gordion’a çevrilemedi: ", en: "Cannot become a Gordion invoice: " })}
          {m.problems.map((x) => t(x)).join("; ")}.
        </p>
      )}
      {m.outcome && (
        <p className={`check ${m.outcome.ok ? "ok" : "bad"}`}>
          {m.outcome.ok
            ? t({
                tr: `Kontrat kabul ederdi: ${name(m.seller)} bu faturayı kaydedebilir; ${name(m.debtor)} onaylayınca bir sonraki turda mahsuba girer.`,
                en: `The contract would accept it: ${name(m.seller)} can register this invoice; once ${name(m.debtor)} accepts it, it joins the next round.`,
              })
            : t({ tr: "Kontrat reddederdi: ", en: "The contract would refuse it: " })}
          {!m.outcome.ok && <span className="mono">{m.outcome.error}</span>}
          {!m.outcome.ok && m.outcome.error === "DuplicateInvoice" &&
            t({ tr: " (bu numara zincirde zaten kayıtlı; aynı fatura iki kez kaydedilemez)", en: " (this number is already on chain; an invoice cannot be registered twice)" })}
        </p>
      )}
    </>
  );
}

function OpenRound() {
  const t = useT();
  const { lang } = useLang();
  const eur = (v: bigint) => formatEur(v, lang);
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; data: Awaited<ReturnType<typeof honestPlan>> }
  >({ kind: "loading" });
  const load = useCallback(() => {
    setState({ kind: "loading" });
    honestPlan(publicClient as never)
      .then((data) => setState({ kind: "ready", data }))
      .catch((e: unknown) => setState({ kind: "error", message: e instanceof Error ? e.message : String(e) }));
  }, []);
  useEffect(load, [load]);
  return (
    <article className="round" id="acik-tur">
      <header>
        <h3>{t({ tr: "Açık tur, canlı", en: "The open round, live" })}</h3>
        <span className="tag">{t({ tr: "4. tur, Fuji", en: "round 4, Fuji" })}</span>
      </header>
      {state.kind === "loading" && <p className="round-note">{t({ tr: "Fuji’den okunuyor…", en: "Reading from Fuji…" })}</p>}
      {state.kind === "error" && <RpcError className="round-note" message={state.message} onRetry={load} />}
      {state.kind === "ready" && (
        <p className="round-note">
          {t({
            tr: `Arasta, Bohça’ya ${eur(state.data.outstanding)} borçlu. Bu tura yatırdığı nakit ${eur(state.data.arastaBudget)}, kredi hakkı ${eur(state.data.credit)} (Arasta’nın teminat olacak alacağı yok). Solver zincirden okuyup planlar: `,
            en: `Arasta owes Bohça ${eur(state.data.outstanding)}. Its cash in this round is ${eur(state.data.arastaBudget)} and its credit line ${eur(state.data.credit)} (Arasta has no receivables to back a loan). The solver reads the chain and plans: `,
          })}
          <b>
            {state.data.plan.legs.length === 0
              ? t({ tr: "kapatılacak bir şey yok.", en: "nothing can close." })
              : t({ tr: `${eur(state.data.plan.closed)} kapanır.`, en: `${eur(state.data.plan.closed)} closes.` })}
          </b>{" "}
          {state.data.outcome.ok
            ? t({ tr: "Kontrat bu planı kabul ediyor (simülasyon). Zorlamak isteyen aşağıda deneyebilir.", en: "The contract accepts this plan (simulated). Anyone who wants to force it can try below." })
            : t({ tr: `Kontrat reddetti: ${state.data.outcome.error}.`, en: `The contract rejected it: ${state.data.outcome.error}.` })}
        </p>
      )}
    </article>
  );
}

function AttackDesk({ onTally }: { onTally?: (t: { tried: number; stopped: number }) => void }) {
  const t = useT();
  const [results, setResults] = useState<Record<string, Result>>({});
  const run = useCallback(async (key: string) => {
    const s = SCENARIOS.find((x) => x.key === key)!;
    setResults((r) => ({ ...r, [key]: { kind: "running" } }));
    try {
      const outcome = await runScenario(publicClient as never, s);
      setResults((r) => ({ ...r, [key]: { kind: "done", outcome } }));
    } catch (e) {
      setResults((r) => ({ ...r, [key]: { kind: "error", message: e instanceof Error ? e.message.split("\n")[0]! : String(e) } }));
    }
  }, []);
  const runAll = async () => {
    for (const s of SCENARIOS) await run(s.key);
  };
  const done = Object.values(results).filter((r) => r.kind === "done" && r.outcome.asExpected).length;
  const tried = Object.values(results).filter((r) => r.kind === "done").length;
  useEffect(() => onTally?.({ tried, stopped: done }), [tried, done, onTally]);

  return (
    <article className="round attack-desk" id="saldiri">
      <header>
        <h3>{t({ tr: "Saldırı masası", en: "Attack desk" })}</h3>
        <span className="tag">
          {t({ tr: `${SCENARIOS.length} deneme`, en: `${SCENARIOS.length} attempts` })}
          {done > 0 && t({ tr: `, ${done} tanesi beklendiği gibi durduruldu`, en: `, ${done} stopped as expected` })}
        </span>
        <button className="btn" type="button" onClick={runAll} style={{ marginLeft: "auto" }}>
          {t({ tr: "Hepsini dene", en: "Try them all" })}
        </button>
      </header>
      <ol className="attacks">
        {SCENARIOS.map((s) => {
          const r = results[s.key];
          return (
            <li key={s.key}>
              <div className="what">
                <h4>{t(s.title)}</h4>
                <p>{t(s.attempt)}</p>
              </div>
              <div className="act">
                <button className="btn ghost" type="button" onClick={() => run(s.key)} disabled={r?.kind === "running"}>
                  {r?.kind === "running" ? t({ tr: "Deneniyor…", en: "Trying…" }) : t({ tr: "Dene", en: "Try" })}
                </button>
                <p className={`verdict ${r?.kind === "done" ? (r.outcome.asExpected ? "ok" : "bad") : ""}`} aria-live="polite">
                  {!r && <span className="mono">{t({ tr: "beklenen: ", en: "expected: " }) + s.expect}</span>}
                  {r?.kind === "done" &&
                    (r.outcome.ok
                      ? t({ tr: "Kontrat kabul etti", en: "The contract accepted it" })
                      : (
                          <>
                            {t({ tr: "Kontrat reddetti: ", en: "The contract refused: " })}
                            <span className="mono">
                              {r.outcome.error}
                              {r.outcome.args && r.outcome.args.length > 0 ? `(${r.outcome.args.map((a) => NAME[a] ?? a).join(", ")})` : ""}
                            </span>
                          </>
                        ))}
                  {r?.kind === "error" && <span>{t({ tr: "Fuji’ye şu an ulaşılamıyor; birazdan tekrar dene.", en: "Fuji cannot be reached right now; try again shortly." })}</span>}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="round-note">
        {t({
          tr: "Bu kuralların her biri için kontrat testlerinde ayrıca bir saldırı testi var. Gerçekleşmiş turların kaydı için ",
          en: "Each of these rules also has an attack test in the contract suite. For the record of the settled rounds, see the ",
        })}
        <Link href="/audit">{t({ tr: "Denetim sayfasına bak", en: "audit page" })}</Link>.
      </p>
    </article>
  );
}
