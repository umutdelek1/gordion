"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { honestPlan, runScenario, SCENARIOS, type Outcome } from "@/lib/attacks";
import { publicClient } from "@/lib/chain";
import { CLUSTER, FIRMS, ROUND2_BUDGETS, type FirmKey } from "@/lib/demo";
import { formatEur } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { STORY, whatIfRound2 } from "@/lib/story";

const NAME = Object.fromEntries(FIRMS.map((f) => [f.key, f.name])) as Record<string, string>;

type Result = { kind: "running" } | { kind: "done"; outcome: Outcome } | { kind: "error"; message: string };

export default function SandboxPage() {
  const t = useT();
  return (
    <section className="page wrap audit">
      <h2>Sandbox</h2>
      <p className="lead">
        {t({
          tr: "Burada hiçbir şey imzalanmaz, hiçbir şey değişmez. Denemeler Fuji’deki canlı duruma karşı eth_call ile simüle edilir ve kontratın cevabı olduğu gibi gösterilir.",
          en: "Nothing is signed here and nothing changes. Every attempt is simulated against live Fuji state with eth_call, and the contract’s answer is shown as it is.",
        })}
      </p>
      <WhatIf />
      <OpenRound />
      <AttackDesk />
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
    <article className="round">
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
    <article className="round">
      <header>
        <h3>{t({ tr: "Açık tur, canlı", en: "The open round, live" })}</h3>
        <span className="tag">{t({ tr: "4. tur, Fuji", en: "round 4, Fuji" })}</span>
      </header>
      {state.kind === "loading" && <p className="round-note">{t({ tr: "Fuji’den okunuyor…", en: "Reading from Fuji…" })}</p>}
      {state.kind === "error" && (
        <div className="round-note" role="alert">
          <p>
            {t({ tr: "Fuji’ye ulaşılamadı. ", en: "Could not reach Fuji. " })}
            <button className="btn ghost" type="button" onClick={load}>
              {t({ tr: "Tekrar oku", en: "Read again" })}
            </button>
          </p>
        </div>
      )}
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

function AttackDesk() {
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

  return (
    <article className="round">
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
                  {r?.kind === "error" && <span>{t({ tr: "Fuji’ye ulaşılamadı: ", en: "Could not reach Fuji: " }) + r.message}</span>}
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
