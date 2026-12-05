"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatEther, type Hex } from "viem";
import { LiveGraph } from "@/components/LiveGraph";
import { loadAudit, type Audit } from "@/lib/audit";
import { publicClient } from "@/lib/chain";
import { CLUSTER, FIRMS, INVOICES, ROUND2_BUDGETS, ROUND3_BUDGETS, type FirmKey } from "@/lib/demo";
import { ADDRESSES, addressUrl, EUR, formatEur, txUrl } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import {
  acceptAll,
  askDrip,
  asRun,
  atLeast,
  checkUpload,
  claimAll,
  dripEnabled,
  fraudAttempts,
  freshSave,
  fundFirms,
  loadSave,
  neededFor,
  openRound,
  walletApprovals,
  walletDeposits,
  payoutAttempts,
  planLive,
  readInvoices,
  readLoans,
  readPayouts,
  readRound,
  readVault,
  setUpCluster,
  settle,
  settleAndContinue,
  storeSave,
  TxError,
  tryOnChain,
  trySimulate,
  UPLOADED,
  who,
  writeInvoices,
  writeUpload,
  type Attempt,
  type LiveInvoice,
  type LivePlan,
  type LiveRound,
  type LiveSave,
  type Loan,
  type Stage,
  type Upload,
} from "@/lib/live";
import { parseUblTr, type EInvoice } from "@/lib/ubl";
import { connectWallet, currentAccount, injected, onWalletPrompt } from "@/lib/wallet";

const client = publicClient as never;
const NAME = Object.fromEntries(FIRMS.map((f) => [f.key, f.name])) as Record<FirmKey, string>;
const SHORT: Record<FirmKey, string> = { oreke: "Öreke", cozgu: "Çözgü", kokboya: "Kökboya", teyel: "Teyel", bohca: "Bohça", arasta: "Arasta" };
const FAUCET = "https://core.app/tools/testnet-faucet/?subnet=c&token=c";
const ADDRESSES_TOKEN = ADDRESSES.token;

type Tr = { tr: string; en: string };
interface View {
  invoices: LiveInvoice[];
  loans: Loan[];
  vault?: { assets: bigint; lent: bigint; idle: bigint };
  rounds: Record<number, LiveRound>;
  chainTs: number;
  /** Chain time minus local time, in seconds, so countdowns follow the chain's clock. */
  offset: number;
  gas: bigint;
}
interface LogLine {
  label: string;
  state: "sent" | "done" | "failed";
  hash?: Hex;
}
type Check = { ok: boolean; error?: string; hash?: Hex; busy?: boolean };

/** Firm keys inside transaction labels, shown by name. */
function txLabel(label: string, t: (s: Tr) => string) {
  const firm = (k: string) => SHORT[k as FirmKey] ?? k;
  let m: RegExpMatchArray | null;
  if (label === "AVAX for gas → operator") return t({ tr: "Gas sunucusu → operatör", en: "Gas server → operator" });
  if ((m = label.match(/^AVAX for gas → (\w+)$/))) return t({ tr: `Gas: ${firm(m[1]!)}`, en: `Gas: ${firm(m[1]!)}` });
  if ((m = label.match(/^join (\w+)$/))) return t({ tr: `Katılım imzası: ${firm(m[1]!)}`, en: `Join signature: ${firm(m[1]!)}` });
  if (label === "deploy PimVault") return t({ tr: "Pim Kasası zincire kuruldu", en: "Pim vault deployed" });
  if (label === "setBorrower") return t({ tr: "Kasa, Gordion’a bağlandı", en: "Vault wired to Gordion" });
  if (label === "tEUR faucet → vault seed") return t({ tr: "Kasa için €150.000 tEUR", en: "€150,000 tEUR for the vault" });
  if (label === "approve vault") return t({ tr: "Kasa onayı", en: "Vault approval" });
  if (label === "seed the Pim vault") return t({ tr: "Kasaya likidite yatırıldı", en: "Liquidity into the vault" });
  if (label === "tEUR faucet → Arasta") return t({ tr: "Arasta’ya €74.000 tEUR", en: "€74,000 tEUR for Arasta" });
  if (label === "Arasta approves Gordion") return t({ tr: "Arasta, Gordion’a onay verdi", en: "Arasta approves Gordion" });
  if (label === "createCluster") return t({ tr: "Küme kuruldu", en: "Cluster created" });
  if ((m = label.match(/^addMember (\w+)$/))) return t({ tr: `Üye: ${firm(m[1]!)}`, en: `Member: ${firm(m[1]!)}` });
  if ((m = label.match(/^createInvoice (.+)$/))) return t({ tr: `Fatura ${m[1]}`, en: `Invoice ${m[1]}` });
  if ((m = label.match(/^acceptInvoice (.+)$/))) return t({ tr: `Onay ${m[1]}`, en: `Accepted ${m[1]}` });
  if ((m = label.match(/^openRound (\d)$/))) return t({ tr: `${m[1]}. tur açıldı`, en: `Round ${m[1]} opened` });
  if ((m = label.match(/^deposit (\w+) €(\d+)$/))) return t({ tr: `${firm(m[1]!)} nakit yatırdı`, en: `${firm(m[1]!)} deposited cash` });
  if ((m = label.match(/^settle round (\d)$/))) return t({ tr: `${m[1]}. tur tek işlemde takas`, en: `Round ${m[1]} settled in one transaction` });
  if ((m = label.match(/^claim round (\d) (\w+)$/))) return t({ tr: `${m[1]}. tur ödemesi: ${firm(m[2]!)}`, en: `Round ${m[1]} payout: ${firm(m[2]!)}` });
  if ((m = label.match(/^attempt (.+)$/))) return t({ tr: `Hile denemesi (reddedildi)`, en: `Fraud attempt (refused)` });
  return label;
}

export default function PlayPage() {
  const t = useT();
  const { lang } = useLang();
  const eur = useCallback((v: bigint) => formatEur(v, lang), [lang]);
  const saveRef = useRef<LiveSave | null>(null);
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ step: string; message: string } | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [plans, setPlans] = useState<Record<number, LivePlan>>({});
  const [drip, setDrip] = useState<boolean | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const cancel = useRef({ cancelled: false });
  const [auto, setAuto] = useState(false);
  const autoStop = useRef(false);

  const save = saveRef.current;
  const stage: Stage = save?.stage ?? "new";

  useEffect(() => {
    const s = loadSave() ?? freshSave();
    storeSave(s);
    saveRef.current = s;
    bump();
    dripEnabled().then(setDrip);
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => {
      clearInterval(id);
      cancel.current.cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    const s = saveRef.current;
    if (!s) return;
    const w = who(s);
    const [block, gas] = await Promise.all([publicClient.getBlock(), publicClient.getBalance({ address: w.operator.address })]);
    const base: View = { invoices: [], loans: [], rounds: {}, chainTs: Number(block.timestamp), offset: Number(block.timestamp) - Date.now() / 1000, gas };
    if (s.clusterId) {
      const roundsOpen = s.steps.filter((x) => x.ok && x.label.startsWith("openRound ")).length;
      const [invoices, loans, vault, ...rounds] = await Promise.all([
        readInvoices(client, s),
        readLoans(client, s),
        readVault(client, s),
        ...Array.from({ length: roundsOpen }, (_, i) => readRound(client, s, i + 1)),
      ]);
      base.invoices = invoices;
      base.loans = loans;
      base.vault = vault;
      rounds.forEach((r, i) => (base.rounds[i + 1] = r));
    }
    setView(base);
  }, []);

  useEffect(() => {
    if (save) refresh().catch(() => {});
  }, [save, refresh]);

  const report = useCallback((e: { label: string; state: "sent" | "done" | "failed"; hash?: Hex }) => {
    setLog((l) => {
      const i = l.findIndex((x) => x.label === e.label && x.state !== "done");
      const next = [...l];
      if (i >= 0) next[i] = { label: e.label, state: e.state, hash: e.hash ?? l[i]!.hash };
      else next.push({ label: e.label, state: e.state, hash: e.hash });
      return next;
    });
  }, []);

  const act = useCallback(
    async (step: string, fn: (s: LiveSave) => Promise<void>) => {
      const s = saveRef.current;
      if (!s || busy) return;
      setBusy(step);
      setError(null);
      try {
        await fn(s);
        storeSave(s);
      } catch (e) {
        const message = e instanceof TxError ? `${txLabel(e.label, t)}: ${e.message}` : e instanceof Error ? e.message.split("\n")[0]! : String(e);
        setError({ step, message });
        storeSave(s);
      } finally {
        setBusy(null);
        bump();
        refresh().catch(() => {});
      }
    },
    [busy, refresh, t],
  );

  const plan = useCallback(
    async (n: 1 | 2 | 3) => {
      const s = saveRef.current!;
      const p = await planLive(client, s, n);
      setPlans((x) => ({ ...x, [n]: p }));
      return p;
    },
    [],
  );

  const chainNow = view ? now / 1000 + view.offset : now / 1000;
  const left = (ts?: string | bigint) => (ts === undefined ? 0 : Math.max(0, Math.ceil(Number(ts) - chainNow)));

  // The plan the graph shows: the newest round that is planned and not settled yet.
  const shownPlan = useMemo(() => {
    for (const n of [3, 2, 1]) {
      const p = plans[n];
      const r = view?.rounds[n];
      if (p && r && r.phase === 1) return p;
    }
    return undefined;
  }, [plans, view]);

  // When a step finishes, bring the next one into view so the visitor does not have to scroll down to it.
  const lastStage = useRef<Stage | null>(null);
  const stageSince = useRef(Date.now());
  useEffect(() => {
    const prev = lastStage.current;
    lastStage.current = stage;
    stageSince.current = Date.now();
    if (prev === null || prev === stage) return;
    const el = document.querySelector<HTMLElement>(".lstep.active");
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top > 80 && top < window.innerHeight * 0.6) return; // already in view
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: window.scrollY + top - 24, behavior: reduce ? "auto" : "smooth" });
  }, [stage]);

  if (!save) return <section className="page wrap audit" />;
  const w = who(save);
  const settledRounds = [1, 2, 3].filter((n) => view?.rounds[n]?.phase === 2);
  const closedTotal = settledRounds.reduce((a, n) => a + (view?.rounds[n]?.closed ?? 0n), 0n);
  const cashTotal = settledRounds.reduce((a, n) => a + ((view?.rounds[n]?.cashUsed ?? 0n) - (view?.rounds[n]?.pimUsed ?? 0n)), 0n);
  const openTotal = view?.invoices.reduce((a, i) => a + i.outstanding, 0n) ?? 0n;
  const owedTotal = view?.loans.reduce((a, l) => a + l.principal + l.fee, 0n) ?? 0n;

  const restart = () => {
    if (busy) return;
    const s = freshSave(save.operator);
    storeSave(s);
    saveRef.current = s;
    setPlans({});
    setLog([]);
    setError(null);
    bump();
  };

  const stepState = (doneAt: Stage, openAt: Stage) => (atLeast(stage, doneAt) ? "done" : atLeast(stage, openAt) ? "active" : "locked");
  const err = (step: string) =>
    error?.step === step ? (
      <p className="check bad" role="alert">
        {error.message}{" "}
        <span className="small-note">{t({ tr: "Aynı düğmeyle tekrar deneyebilirsin; zincirde olan adımlar tekrarlanmaz.", en: "Try the same button again; steps already on chain are not repeated." })}</span>
      </p>
    ) : null;

  /** Step 1: gas from the site's server to the operator, then the operator funds the six firms. */
  const gasStep = async (s: LiveSave) => {
    const needed = neededFor(s);
    let bal = await publicClient.getBalance({ address: who(s).operator.address });
    if (bal < needed) {
      if (!drip) throw new Error(t({ tr: "Gas sunucusu kapalı. Aşağıdaki adrese faucet’ten test AVAX gönder, sonra tekrar bas.", en: "The gas server is off. Send test AVAX to the address above from the faucet, then press again." }));
      const r = await askDrip(who(s).operator.address);
      if (!r.ok) throw new Error(t({ tr: `Gas sunucusu gönderemedi (${r.error}). Faucet’i kullanabilirsin.`, en: `The gas server could not send (${r.error}). You can use the faucet.` }));
      if (r.hash) report({ label: "AVAX for gas → operator", state: "sent", hash: r.hash });
      for (let i = 0; i < 120 && bal < needed; i++) {
        await new Promise((x) => setTimeout(x, 500));
        bal = await publicClient.getBalance({ address: who(s).operator.address });
      }
      if (bal < needed) throw new Error(t({ tr: "Gas henüz gelmedi.", en: "The gas has not arrived yet." }));
      report({ label: "AVAX for gas → operator", state: "done", hash: r.hash });
      if (r.hash) s.steps.push({ label: "AVAX for gas → operator", hash: r.hash, block: "0", ts: "0", ok: true });
    }
    await fundFirms(client, s, report);
  };

  /** Step 2. A wallet connected after step 1 still needs its share of gas, so the operator tops it up first. */
  const clusterStep = async (s: LiveSave) => {
    if (s.wallet) await fundFirms(client, s, report);
    await setUpCluster(client, s, report);
  };

  /** Runs the remaining steps one after another with the same functions as the buttons; stops after a failed step. */
  const autoplay = async () => {
    autoStop.current = false;
    setAuto(true);
    try {
      for (let guard = 0; guard < 20 && !autoStop.current; guard++) {
        const s = saveRef.current;
        if (!s || s.stage === "done") break;
        const before = s.stage;
        switch (before) {
          case "new":
            await act("gas", gasStep);
            break;
          case "funded":
            await act("cluster", clusterStep);
            break;
          case "cluster":
            await act("invoices", (x) => writeInvoices(client, x, report));
            break;
          case "invoiced":
            await act("upload", async (x) => writeUpload(client, x, await sampleUpload(), report));
            break;
          case "uploaded":
            await act("accept", (x) => acceptAll(client, x, report));
            break;
          case "accepted":
          case "r1-done":
          case "r2-done": {
            const n = before === "accepted" ? 1 : before === "r1-done" ? 2 : 3;
            await act(`r${n}`, async (x) => {
              await openRound(client, x, n, report, cancel.current);
              await plan(n);
            });
            break;
          }
          case "r1-open":
          case "r2-open":
          case "r3-open": {
            const n = before === "r1-open" ? 1 : before === "r2-open" ? 2 : 3;
            await act(`r${n}`, async (x) => settleAndContinue(client, x, n, await plan(n), report, cancel.current));
            break;
          }
          case "r2-settled":
          case "r3-settled": {
            const n = before === "r2-settled" ? 2 : 3;
            await act(`claim${n}`, (x) => claimAll(client, x, n, report));
            break;
          }
          default:
            autoStop.current = true;
        }
        // A step that did not move the stage failed; its error is shown under it.
        if (saveRef.current?.stage === before) break;
      }
    } finally {
      setAuto(false);
    }
  };

  return (
    <section className="page wrap audit play">
      <WalletPrompt />
      <div className="play-grid">
        <div className="play-intro">
          <h2>{t({ tr: "Canlı dene", en: "Try it live" })}</h2>
          <p className="lead">
            {t({
              tr: "Burada Gordion’u sen çalıştırırsın: kendi kümen, kendi Pim Kasan, Fuji’de gerçek işlemler. Tarayıcın yedi anahtar üretti (bir operatör, altı firma); hepsi bu tarayıcıda durur ve yalnızca test ağında imza atar. Cüzdan gerekmez.",
              en: "Here you run Gordion: your own cluster, your own Pim vault, real transactions on Fuji. Your browser made seven keys (one operator, six firms); they stay in this browser and only ever sign on the test network. No wallet needed.",
            })}
          </p>
        </div>

        <div className="play-steps">
          {stage !== "done" && (
            <div className="autoplay" role="group" aria-label={t({ tr: "Otomatik oynat", en: "Autoplay" })}>
              <div>
                <div className="autoplay-k">{t({ tr: "ACELEN VARSA", en: "IN A HURRY?" })}</div>
                <p>
                  {auto
                    ? t({ tr: "Adımlar sırayla çalışıyor; her işlem Fuji’de gerçek. Sayfa ilerleyen adımı takip eder.", en: "The steps are running in order; every transaction is real on Fuji. The page follows the step in progress." })
                    : t({ tr: "Kalan adımları sırayla kendisi çalıştırır, bir buçuk dakika kadar. İstediğin an durdurabilirsin.", en: "Runs the remaining steps in order by itself, in about a minute and a half. Stop it whenever you like." })}
                </p>
              </div>
              {auto && (() => {
                // With a wallet the two cash rounds hold a 60 s funding window instead of 10 s.
                const walletExtra = (st: Stage) => (!walletDeposits(save) ? 0 : !atLeast(st, "r2-open") ? 100 : !atLeast(st, "r3-open") ? 50 : st === "r3-open" ? 50 : 0);
                const total = AUTO_LEFT.new + walletExtra("new");
                const left = Math.max(2, AUTO_LEFT[stage] + walletExtra(stage) - Math.round((now - stageSince.current) / 1000));
                const stepNo = Math.min(9, AUTO_STEP[stage]);
                return (
                  <div className="autoplay-progress" role="status">
                    <div className="autoplay-bar" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, Math.round(((total - left) / total) * 100))}%` }} />
                    </div>
                    <span className="num">
                      {t({ tr: `Adım ${stepNo}/9 · yaklaşık ${left} sn kaldı`, en: `Step ${stepNo}/9 · about ${left} s left` })}
                    </span>
                  </div>
                );
              })()}
              {auto ? (
                <button className="btn ghost" type="button" onClick={() => (autoStop.current = true)}>
                  {t({ tr: "Bu adımdan sonra dur", en: "Stop after this step" })}
                </button>
              ) : (
                <button className="btn" type="button" disabled={!!busy} onClick={() => void autoplay()}>
                  {t({ tr: "Otomatik oynat", en: "Autoplay" })}
                </button>
              )}
            </div>
          )}
          {/* 1 ------------------------------------------------------------------------------------------- gas */}
          <Step
            n={1}
            title={t({ tr: "Gas al", en: "Get gas" })}
            state={stepState("funded", "new")}
            summary={t({ tr: "Operatör ve altı firma test AVAX’ı aldı.", en: "The operator and the six firms have test AVAX." })}
          >
            <p className="round-note">
              {t({
                tr: "Fuji’deki her işlem biraz test AVAX’ı ister. Gordion’un sunucusu operatör anahtarına küçük bir miktar gönderir, operatör de altı firmaya dağıtır.",
                en: "Every Fuji transaction needs a little test AVAX. Gordion’s server sends a small amount to the operator key, and the operator hands it on to the six firms.",
              })}
            </p>
            <p className="round-note small-note">
              {t({ tr: "Operatör: ", en: "Operator: " })}
              <a className="mono" href={addressUrl(w.operator.address)}>
                {w.operator.address}
              </a>
              {view && ` · ${Number(formatEther(view.gas)).toFixed(4)} AVAX`}
            </p>
            <WalletOption
              save={save}
              locked={!!save.clusterId}
              busy={!!busy}
              onChange={(addr, firm) => {
                const s = saveRef.current!;
                s.wallet = addr;
                s.walletFirm = addr ? firm : undefined;
                storeSave(s);
                bump();
              }}
            />
            {stage === "new" && (
              <>
                <div className="btns">
                  <button
                    className="btn"
                    type="button"
                    disabled={!!busy}
                    onClick={() =>
                      act("gas", gasStep)
                    }
                  >
                    {busy === "gas" ? t({ tr: "Gas geliyor…", en: "Getting gas…" }) : t({ tr: "Başla", en: "Start" })}
                  </button>
                  {drip === false && (
                    <a className="btn ghost" href={FAUCET} target="_blank" rel="noreferrer">
                      {t({ tr: "Fuji faucet’i aç", en: "Open the Fuji faucet" })}
                    </a>
                  )}
                </div>
                {drip === false && (
                  <p className="round-note small-note">
                    {t({
                      tr: "Gas sunucusu şu an kapalı. Faucet’ten yukarıdaki operatör adresine test AVAX (0,01 fazlasıyla yeter) gönderip “Başla”ya basabilirsin.",
                      en: "The gas server is off right now. Send test AVAX (0.01 is enough) from the faucet to the operator address above, then press Start.",
                    })}
                  </p>
                )}
              </>
            )}
            {err("gas")}
          </Step>

          {/* 2 ------------------------------------------------------------------------------------------- cluster */}
          <Step
            n={2}
            title={t({ tr: "Kümeni kur", en: "Set up your cluster" })}
            state={stepState("cluster", "funded")}
            summary={t({ tr: `Küme #${save.clusterId ?? ""} kuruldu; Pim Kasan €150.000 likiditeyle hazır.`, en: `Cluster #${save.clusterId ?? ""} is set up; your Pim vault holds €150,000.` })}
          >
            <p className="round-note">
              {t({
                tr: `Operatör kendi Pim Kasası’nı zincire kurar ve içine €150.000 test likiditesi koyar. Sonra kümeyi kurar: itiraz süresi ${CLUSTER.eligibilityDelay} sn, kredi oranı %${CLUSTER.ltvBps / 100}, kredi ücreti %${(CLUSTER.feeBps / 100).toLocaleString("tr-TR")}. Altı firma imzalı katılım mesajıyla üye olur.`,
                en: `The operator deploys a Pim vault of its own and puts €150,000 of test liquidity in it. Then it creates the cluster: veto window ${CLUSTER.eligibilityDelay} s, credit ratio ${CLUSTER.ltvBps / 100}%, credit fee ${CLUSTER.feeBps / 100}%. Six firms join with a signed message.`,
              })}
            </p>
            {stage === "funded" && (
              <div className="btns">
                <button className="btn" type="button" disabled={!!busy} onClick={() => act("cluster", clusterStep)}>
                  {busy === "cluster" ? t({ tr: "Kuruluyor…", en: "Setting up…" }) : t({ tr: "Kasayı ve kümeyi kur", en: "Create the vault and the cluster" })}
                </button>
              </div>
            )}
            {save.clusterId && (
              <p className="check ok">
                {t({ tr: `Küme #${save.clusterId} kuruldu. `, en: `Cluster #${save.clusterId} is live. ` })}
                {save.vault && (
                  <a href={addressUrl(save.vault)}>{t({ tr: "Kasan Snowtrace’te", en: "Your vault on Snowtrace" })}</a>
                )}
              </p>
            )}
            {err("cluster")}
          </Step>

          {/* 3 ------------------------------------------------------------------------------------------- invoices */}
          <Step
            n={3}
            title={t({ tr: "Faturaları kes", en: "Write the invoices" })}
            state={stepState("invoiced", "cluster")}
            summary={t({ tr: "On fatura zincirde, her biri satıcısının anahtarıyla yazıldı.", en: "Ten invoices are on chain, each written with its seller’s key." })}
          >
            <p className="round-note">
              {t({
                tr: "On fatura, satıcı firmanın kendi anahtarıyla zincire yazılır. Hepsi kurgusal bir tekstil zincirinin vadesi geçmiş faturaları.",
                en: "Ten invoices go on chain, each from the seller’s own key. They are the overdue invoices of a fictional textile chain.",
              })}
            </p>
            {stage === "cluster" && (
              <div className="btns">
                <button className="btn" type="button" disabled={!!busy} onClick={() => act("invoices", (s) => writeInvoices(client, s, report))}>
                  {busy === "invoices" ? t({ tr: "Yazılıyor…", en: "Writing…" }) : t({ tr: "10 faturayı kes", en: "Write 10 invoices" })}
                </button>
              </div>
            )}
            {atLeast(stage, "invoiced") && (
              <InvoiceTable invoices={(view?.invoices ?? []).filter((i) => i.number !== UPLOADED)} eur={eur} />
            )}
            {err("invoices")}
          </Step>

          {/* 4 ------------------------------------------------------------------------------------------- e-invoice */}
          <Step
            n={4}
            title={t({ tr: "E-faturayı yükle", en: "Upload the e-invoice" })}
            state={stepState("uploaded", "invoiced")}
            summary={t({ tr: "On birinci fatura e-faturadan zincire yazıldı (TYL-2026-4410, €74.000).", en: "The eleventh invoice went on chain from the e-invoice (TYL-2026-4410, €74,000)." })}
          >
            <EInvoiceStep save={save} active={stage === "invoiced"} busy={busy} act={act} report={report} eur={eur} />
            {err("upload")}
          </Step>

          {/* 5 ------------------------------------------------------------------------------------------- accept */}
          <Step
            n={5}
            title={t({ tr: "Borçlu masası", en: "The debtor’s desk" })}
            state={stepState("accepted", "uploaded")}
            summary={t({ tr: "11 fatura borçlularınca onaylandı.", en: "All 11 invoices accepted by their debtors." })}
          >
            <p className="round-note">
              {t({
                tr: "Bir fatura ancak borçlusu onaylarsa mahsuba girer. Borçlular faturaları zincirden okur ve kendi anahtarlarıyla onaylar; onaydan sonra itiraz süresi başlar.",
                en: "An invoice joins a set-off only once its debtor accepts it. The debtors read the invoices from the chain and accept them with their own keys; the veto window starts then.",
              })}
            </p>
            {stage === "uploaded" && view && (
              <>
                <InvoiceTable invoices={view.invoices.filter((i) => i.status === 1)} eur={eur} debtorFirst />
                <div className="btns">
                  <button className="btn" type="button" disabled={!!busy} onClick={() => act("accept", (s) => acceptAll(client, s, report))}>
                    {busy === "accept"
                      ? t({ tr: "Onaylanıyor…", en: "Accepting…" })
                      : t({ tr: `Borçlular onaylasın (${view.invoices.filter((i) => i.status === 1).length})`, en: `Debtors accept (${view.invoices.filter((i) => i.status === 1).length})` })}
                  </button>
                </div>
              </>
            )}
            {atLeast(stage, "accepted") && (
              <p className="check ok">
                {left(save.eligibleAt) > 0
                  ? t({ tr: `11 fatura onaylandı. İtiraz süresi: ${left(save.eligibleAt)} sn`, en: `11 invoices accepted. Veto window: ${left(save.eligibleAt)} s` })
                  : t({ tr: "11 fatura onaylandı ve itiraz süresi doldu: hepsi mahsuba hazır.", en: "11 invoices accepted and the veto window has passed: all ready to set off." })}
              </p>
            )}
            {err("accept")}
          </Step>

          {/* 6-8 ----------------------------------------------------------------------------------------- rounds */}
          <RoundStep
            n={1}
            title={t({ tr: "1. tur: nakitsiz mahsup", en: "Round 1: set-off with no cash" })}
            intro={t({
              tr: "Kimse nakit getirmez. Solver, tarayıcında faturaların içindeki halkaları bulur; kontrat onları tek işlemde birbirinden düşer.",
              en: "Nobody brings cash. The solver finds the loops in the invoices, in your browser; the contract sets them off against each other in one transaction.",
            })}
            openLabel={t({ tr: "Turu aç ve çöz", en: "Open the round and solve" })}
            state={stepState("r1-done", "accepted")}
            canOpen={stage === "accepted" && left(save.eligibleAt) === 0}
            waitNote={stage === "accepted" && left(save.eligibleAt) > 0 ? t({ tr: `İtiraz süresinin bitmesi bekleniyor: ${left(save.eligibleAt)} sn`, en: `Waiting for the veto window: ${left(save.eligibleAt)} s` }) : undefined}
            open={stage === "r1-open"}
            settled={atLeast(stage, "r1-done")}
            round={view?.rounds[1]}
            plan={plans[1]}
            fundingLeft={stage === "r1-open" ? left(save.fundingDeadline) : 0}
            busy={busy}
            onOpen={() =>
              act("r1", async (s) => {
                await openRound(client, s, 1, report, cancel.current);
                await plan(1);
              })
            }
            onPlan={() => act("r1", async () => void (await plan(1)))}
            onSettle={() =>
              act("r1", async (s) => {
                const p = plans[1] ?? (await plan(1));
                await settle(client, s, 1, p, report, cancel.current);
              })
            }
            eur={eur}
            invoices={view?.invoices ?? []}
          >
            {err("r1")}
          </RoundStep>

          <RoundStep
            n={2}
            title={t({ tr: "2. tur: nakit ve Pim", en: "Round 2: cash and Pim" })}
            intro={t({
              tr: `Arasta borcunun bir kısmı için ${eur(BigInt(ROUND2_BUDGETS.arasta ?? 0) * EUR)} yatırır. Zincirde nakdi yetmeyen halkayı Pim Kasası, onaylı alacaklarına karşı aynı işlemin içinde kredilendirir.`,
              en: `Arasta deposits ${eur(BigInt(ROUND2_BUDGETS.arasta ?? 0) * EUR)} towards what it owes. Where a link in the chain is short of cash, the Pim vault lends against its accepted receivables, inside the same transaction.`,
            })}
            openLabel={t({ tr: "Turu aç, Arasta nakdini yatırsın", en: "Open the round, Arasta deposits" })}
            state={stepState("r2-done", "r1-done")}
            canOpen={stage === "r1-done"}
            open={stage === "r2-open"}
            settled={atLeast(stage, "r2-settled")}
            round={view?.rounds[2]}
            plan={plans[2]}
            fundingLeft={stage === "r2-open" ? left(save.fundingDeadline) : 0}
            busy={busy}
            onOpen={() =>
              act("r2", async (s) => {
                await openRound(client, s, 2, report);
                await plan(2);
              })
            }
            onPlan={() => act("r2", async () => void (await plan(2)))}
            onSettle={() =>
              act("r2", async (s) => {
                const p = plans[2] ?? (await plan(2));
                await settle(client, s, 2, p, report, cancel.current);
              })
            }
            eur={eur}
            invoices={view?.invoices ?? []}
            between={
              stage === "r2-open" && plans[2] ? (
                <FraudDesk
                  key="before"
                  title={t({ tr: "Takastan önce: hile dene", en: "Before the settle: try to cheat" })}
                  note={t({
                    tr: "Fonlama penceresi kapandı, tur takas edilmeyi bekliyor. Bu denemelerin her biri kümenin kendi anahtarlarından gelir. “Sor” kontrata eth_call ile sorar; “Zincire yaz” denemeyi gerçek bir işlem olarak gönderir ve reddin Fuji’de kaydı kalır.",
                    en: "The funding window has closed and the round waits to be settled. Each attempt comes from the cluster’s own keys. “Ask” asks the contract with eth_call; “Put on chain” sends the attempt as a real transaction, so the refusal stays on record on Fuji.",
                  })}
                  ready={left(save.fundingDeadline) === 0}
                  waitNote={t({ tr: `Fonlama penceresi: ${left(save.fundingDeadline)} sn`, en: `Funding window: ${left(save.fundingDeadline)} s` })}
                  load={() => fraudAttempts(client, save, plans[2]!)}
                  save={save}
                  report={report}
                  busy={!!busy}
                />
              ) : null
            }
            after={
              atLeast(stage, "r2-settled") ? (
                <Payouts n={2} stage={stage} save={save} busy={busy} act={act} report={report} eur={eur} errNode={err("claim2")} />
              ) : null
            }
          >
            {err("r2")}
          </RoundStep>

          <RoundStep
            n={3}
            title={t({ tr: "3. tur: borç kapanır", en: "Round 3: the debt closes" })}
            intro={t({
              tr: `Arasta kalan ${eur(BigInt(ROUND3_BUDGETS.arasta ?? 0) * EUR)} borcunu getirir. Teyel’in bu turdaki tahsilatı, ona ulaşmadan önce Pim kredisini ve ücretini kasaya geri öder.`,
              en: `Arasta brings the remaining ${eur(BigInt(ROUND3_BUDGETS.arasta ?? 0) * EUR)}. Teyel’s payout this round repays its Pim loan and fee to the vault before anything reaches Teyel.`,
            })}
            openLabel={t({ tr: "Turu aç, Arasta nakdini yatırsın", en: "Open the round, Arasta deposits" })}
            state={stepState("done", "r2-done")}
            canOpen={stage === "r2-done"}
            open={stage === "r3-open"}
            settled={atLeast(stage, "r3-settled")}
            round={view?.rounds[3]}
            plan={plans[3]}
            fundingLeft={stage === "r3-open" ? left(save.fundingDeadline) : 0}
            busy={busy}
            onOpen={() =>
              act("r3", async (s) => {
                await openRound(client, s, 3, report);
                await plan(3);
              })
            }
            onPlan={() => act("r3", async () => void (await plan(3)))}
            onSettle={() =>
              act("r3", async (s) => {
                const p = plans[3] ?? (await plan(3));
                await settle(client, s, 3, p, report, cancel.current);
              })
            }
            eur={eur}
            invoices={view?.invoices ?? []}
            after={
              atLeast(stage, "r3-settled") ? (
                <Payouts n={3} stage={stage} save={save} busy={busy} act={act} report={report} eur={eur} errNode={err("claim3")} />
              ) : null
            }
          >
            {err("r3")}
          </RoundStep>

          {/* 9 ------------------------------------------------------------------------------------------- audit */}
          <Step n={9} title={t({ tr: "Sonuç ve denetim", en: "Result and audit" })} state={stage === "done" ? "active" : "locked"}>
            {stage === "done" && view ? (
              <Result save={save} view={view} eur={eur} />
            ) : (
              <p className="round-note">
                {t({
                  tr: "Üç tur bitince, denetim sayfasının yaptığını kendi kümene yaparsın: her tur zincirdeki verilerden yeniden planlanır ve takas edilenle karşılaştırılır.",
                  en: "Once the three rounds are done, you run what the audit page does on your own cluster: every round is planned again from chain data and compared with what was settled.",
                })}
              </p>
            )}
          </Step>

          <p className="round-note small-note play-reset">
            {t({
              tr: "Anahtarlar yalnızca bu tarayıcıda durur; sayfayı yenilersen kaldığın yerden devam edersin. ",
              en: "The keys stay in this browser only; reload and you continue where you were. ",
            })}
            <button className="link-btn" type="button" onClick={restart} disabled={!!busy || stage === "new"}>
              {t({ tr: "Yeni bir kümeyle baştan başla", en: "Start over with a new cluster" })}
            </button>
          </p>
        </div>

        {/* ------------------------------------------------------------------------------------------------ side */}
        <aside className="play-side" aria-label={t({ tr: "Kümenin canlı durumu", en: "Your cluster, live" })}>
          <div className="play-sticky">
            <div className="net-head">
              <span>{t({ tr: "KÜMEN · 6 FİRMA", en: "YOUR CLUSTER · 6 FIRMS" })}</span>
              <span className="phase">
              {(() => {
                const ph: Record<Stage, { tr: string; en: string }> = {
                  new: { tr: "HAZIRLIK", en: "SETTING UP" },
                  funded: { tr: "HAZIRLIK", en: "SETTING UP" },
                  cluster: { tr: "FATURALAR", en: "INVOICES" },
                  invoiced: { tr: "E-FATURA", en: "E-INVOICE" },
                  uploaded: { tr: "ONAY", en: "ACCEPTANCE" },
                  accepted: { tr: "0. TUR · DÜĞÜM", en: "ROUND 0 · THE KNOT" },
                  "r1-open": { tr: "1. TUR · MAHSUP", en: "ROUND 1 · SET-OFF" },
                  "r1-done": { tr: "1. TUR · MAHSUP", en: "ROUND 1 · SET-OFF" },
                  "r2-open": { tr: "2. TUR · NAKİT + PİM", en: "ROUND 2 · CASH + PIM" },
                  "r2-settled": { tr: "2. TUR · NAKİT + PİM", en: "ROUND 2 · CASH + PIM" },
                  "r2-done": { tr: "2. TUR · NAKİT + PİM", en: "ROUND 2 · CASH + PIM" },
                  "r3-open": { tr: "3. TUR · KAPANIŞ", en: "ROUND 3 · CLOSING" },
                  "r3-settled": { tr: "3. TUR · KAPANIŞ", en: "ROUND 3 · CLOSING" },
                  done: { tr: "KAPANDI", en: "CLOSED" },
                };
                return t(ph[stage]);
              })()}
              </span>
            </div>
            <LiveGraph
              invoices={(view?.invoices ?? []).filter((i) => i.status !== 0)}
              plan={shownPlan ? Object.fromEntries(shownPlan.legs.map((l) => [l.invoiceId.toLowerCase(), l.x])) : undefined}
              loans={Object.fromEntries((view?.loans ?? []).map((l) => [l.firm, l.principal + l.fee]))}
              draws={shownPlan?.draw}
              hint={t({ tr: "faturalar zincire yazıldıkça çizgiler belirir", en: "lines appear as the invoices go on chain" })}
            />
            <dl className="play-figs">
              <div>
                <dt>{t({ tr: "Açık borç", en: "Open debt" })}</dt>
                <dd>{eur(openTotal)}</dd>
              </div>
              <div>
                <dt>{t({ tr: "Kapanan", en: "Closed" })}</dt>
                <dd className="g">{eur(closedTotal)}</dd>
              </div>
              <div>
                <dt>{t({ tr: "Kullanılan nakit", en: "Cash used" })}</dt>
                <dd>{eur(cashTotal)}</dd>
              </div>
              <div>
                <dt>{t({ tr: "Pim’e borç", en: "Owed to Pim" })}</dt>
                <dd>{eur(owedTotal)}</dd>
              </div>
            </dl>
            <Ledger log={log} save={save} />
          </div>
        </aside>
      </div>
    </section>
  );
}

/** Autoplay's estimate of the seconds left from the start of each stage, measured on Fuji (5 Dec run). */
const AUTO_LEFT: Record<Stage, number> = {
  new: 95,
  funded: 85,
  cluster: 72,
  invoiced: 66,
  uploaded: 62,
  accepted: 55,
  "r1-open": 40,
  "r1-done": 34,
  "r2-open": 28,
  "r2-settled": 20,
  "r2-done": 18,
  "r3-open": 10,
  "r3-settled": 3,
  done: 0,
};
const AUTO_STEP: Record<Stage, number> = {
  new: 1,
  funded: 2,
  cluster: 3,
  invoiced: 4,
  uploaded: 5,
  accepted: 6,
  "r1-open": 6,
  "r1-done": 7,
  "r2-open": 7,
  "r2-settled": 7,
  "r2-done": 8,
  "r3-open": 8,
  "r3-settled": 8,
  done: 9,
};

/**
 * The sample e-invoice, read the same way the upload step reads it: dates moved to today (10 days overdue), parsed as
 * UBL-TR, mapped onto the cluster's firms. Used by autoplay; it throws if the file does not map cleanly.
 */
async function sampleUpload(): Promise<Upload> {
  const xml = await (await fetch("/samples/e-fatura-sezon.xml")).text();
  const day = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
  const dated = xml
    .replace(/<cbc:IssueDate>[^<]*<\/cbc:IssueDate>/, `<cbc:IssueDate>${day(19)}</cbc:IssueDate>`)
    .replace(/<cbc:PaymentDueDate>[^<]*<\/cbc:PaymentDueDate>/, `<cbc:PaymentDueDate>${day(10)}</cbc:PaymentDueDate>`);
  const inv = parseUblTr(dated);
  const firmOf = (name: string) => FIRMS.find((f) => f.name.toLocaleLowerCase("tr-TR") === name.trim().toLocaleLowerCase("tr-TR"))?.key;
  const seller = firmOf(inv.seller.name);
  const debtor = firmOf(inv.buyer.name);
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(inv.amount);
  if (!seller || !debtor || !m || !inv.dueDate || inv.currency !== "EUR") throw new Error("sample e-invoice does not map onto the cluster");
  const units = BigInt(m[1]!) * EUR + BigInt((m[2] ?? "").padEnd(2, "0")) * 10_000n;
  return { number: inv.number.trim().toUpperCase(), seller, debtor, units, dueTs: BigInt(Math.floor(Date.parse(`${inv.dueDate}T00:00:00Z`) / 1000)) };
}

// ---------------------------------------------------------------------------------------------------- pieces

function Step({
  n,
  title,
  state,
  summary,
  children,
}: {
  n: number;
  title: string;
  state: "done" | "active" | "locked";
  /** One line shown in place of the body once the step is done; the body opens with "Details". */
  summary?: string;
  children: ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const folded = state === "done" && !!summary && !open;
  const bodyId = `lstep-body-${n}`;
  return (
    <article className={`round lstep ${state}${folded ? " folded" : ""}`} aria-current={state === "active" ? "step" : undefined} data-step={n}>
      <header>
        <span className="lstep-n" aria-hidden="true">
          {state === "done" ? "✓" : n}
        </span>
        <h3>{title}</h3>
        {state === "done" && summary && (
          <button type="button" className="lstep-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((o) => !o)}>
            {open ? t({ tr: "Gizle", en: "Hide" }) : t({ tr: "Ayrıntılar", en: "Details" })}
          </button>
        )}
      </header>
      {folded && <p className="lstep-summary">{summary}</p>}
      <div className="lstep-body" id={bodyId} hidden={folded}>
        {children}
      </div>
    </article>
  );
}

function InvoiceTable({ invoices, eur, debtorFirst }: { invoices: LiveInvoice[]; eur: (v: bigint) => string; debtorFirst?: boolean }) {
  const t = useT();
  if (invoices.length === 0) return null;
  const item = (n: string) => INVOICES.find((i) => i.number === n)?.item;
  return (
    <table className="legs">
      <thead>
        <tr>
          <th scope="col">{t({ tr: "Fatura", en: "Invoice" })}</th>
          <th scope="col">{debtorFirst ? t({ tr: "Borçlu ← satıcı", en: "Debtor ← seller" }) : t({ tr: "Satıcı → borçlu", en: "Seller → debtor" })}</th>
          <th scope="col" className="r">
            {t({ tr: "Tutar", en: "Amount" })}
          </th>
        </tr>
      </thead>
      <tbody>
        {invoices.map((i) => (
          <tr key={i.id}>
            <td>
              <span className="mono">{i.number}</span>
              {item(i.number) && <span className="soft"> · {t(item(i.number)!)}</span>}
            </td>
            <td>{debtorFirst ? `${SHORT[i.debtor]} ← ${SHORT[i.seller]}` : `${SHORT[i.seller]} → ${SHORT[i.debtor]}`}</td>
            <td className="r num">{eur(i.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function EInvoiceStep({
  save,
  active,
  busy,
  act,
  report,
  eur,
}: {
  save: LiveSave;
  active: boolean;
  busy: string | null;
  act: (step: string, fn: (s: LiveSave) => Promise<void>) => Promise<void>;
  report: (e: { label: string; state: "sent" | "done" | "failed"; hash?: Hex }) => void;
  eur: (v: bigint) => string;
}) {
  const t = useT();
  const [slip, setSlip] = useState<
    | { kind: "idle" }
    | { kind: "error"; message: string }
    | { kind: "read"; source: string; inv: EInvoice; upload?: Upload; problems: Tr[]; check?: { ok: boolean; error?: string } }
  >({ kind: "idle" });

  const read = async (xml: string, source: string) => {
    try {
      const inv = parseUblTr(xml);
      const problems: Tr[] = [];
      const firm = (name: string) => FIRMS.find((f) => f.name.toLocaleLowerCase("tr-TR") === name.trim().toLocaleLowerCase("tr-TR"))?.key;
      const seller = firm(inv.seller.name);
      const debtor = firm(inv.buyer.name);
      if (inv.currency !== "EUR") problems.push({ tr: `para birimi ${inv.currency}: küme euro ile takas eder`, en: `currency ${inv.currency}: the cluster settles in euros` });
      if (!seller) problems.push({ tr: `satıcı “${inv.seller.name}” kümenin üyesi değil`, en: `seller “${inv.seller.name}” is not a member` });
      if (!debtor) problems.push({ tr: `alıcı “${inv.buyer.name}” kümenin üyesi değil`, en: `buyer “${inv.buyer.name}” is not a member` });
      const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(inv.amount);
      const units = m ? BigInt(m[1]!) * EUR + BigInt((m[2] ?? "").padEnd(2, "0")) * 10_000n : undefined;
      if (units === undefined) problems.push({ tr: `${inv.amount} tam kuruş değil`, en: `${inv.amount} is not whole cents` });
      const due = inv.dueDate ? Date.parse(`${inv.dueDate}T00:00:00Z`) : NaN;
      if (Number.isNaN(due)) problems.push({ tr: "vade tarihi yok", en: "no due date" });
      if (problems.length || !seller || !debtor || units === undefined) return setSlip({ kind: "read", source, inv, problems });
      const upload: Upload = { number: inv.number.trim().toUpperCase(), seller, debtor, units, dueTs: BigInt(Math.floor(due / 1000)) };
      setSlip({ kind: "read", source, inv, upload, problems });
      const check = await checkUpload(client, save, upload);
      setSlip({ kind: "read", source, inv, upload, problems, check });
    } catch (e) {
      setSlip({ kind: "error", message: (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 200) });
    }
  };

  const sample = async () => {
    // The sample's dates are moved to today, so its invoice is 10 days overdue whenever you try it, like the others.
    const xml = await (await fetch("/samples/e-fatura-sezon.xml")).text();
    const day = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
    const dated = xml.replace(/<cbc:IssueDate>[^<]*<\/cbc:IssueDate>/, `<cbc:IssueDate>${day(19)}</cbc:IssueDate>`).replace(
      /<cbc:PaymentDueDate>[^<]*<\/cbc:PaymentDueDate>/,
      `<cbc:PaymentDueDate>${day(10)}</cbc:PaymentDueDate>`,
    );
    read(dated, "e-fatura-sezon.xml");
  };

  const done = atLeast(save.stage, "uploaded");
  return (
    <>
      <p className="round-note">
        {t({
          tr: "On birinci fatura bir e-faturadan gelir: Teyel’in Arasta’ya kestiği €74.000’lık sezon siparişi (UBL-TR 1.2 XML). Tarayıcın dosyayı okur, kontrata kabul edip etmeyeceğini sorar, sonra Teyel’in anahtarıyla zincire yazar.",
          en: "The eleventh invoice comes from an e-invoice: Teyel’s €74,000 season order to Arasta (UBL-TR 1.2 XML). Your browser reads the file, asks the contract whether it would accept it, then writes it on chain with Teyel’s key.",
        })}
      </p>
      {active && (
        <div className="btns">
          <button className="btn ghost" type="button" onClick={sample} disabled={!!busy}>
            {t({ tr: "Örnek e-faturayı kullan", en: "Use the sample e-invoice" })}
          </button>
          <label className="btn ghost file-btn">
            {t({ tr: "Kendi dosyanı yükle", en: "Upload your own" })}
            <input
              type="file"
              accept=".xml,application/xml,text/xml"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 2_000_000) return setSlip({ kind: "error", message: "file larger than 2 MB" });
                read(await f.text(), f.name);
              }}
            />
          </label>
        </div>
      )}
      <div aria-live="polite">
        {slip.kind === "error" && (
          <p className="check bad">
            {t({ tr: "Bu dosya okunamadı: ", en: "Could not read this file: " })}
            <span className="mono">{slip.message}</span>
          </p>
        )}
        {slip.kind === "read" && (
          <>
            <table className="legs slip">
              <tbody>
                <tr>
                  <th scope="row">{t({ tr: "Dosya", en: "File" })}</th>
                  <td className="mono">{slip.source}</td>
                </tr>
                <tr>
                  <th scope="row">{t({ tr: "Numara", en: "Number" })}</th>
                  <td className="mono">{slip.inv.number}</td>
                </tr>
                <tr>
                  <th scope="row">{t({ tr: "Satıcı → alıcı", en: "Seller → buyer" })}</th>
                  <td>
                    {slip.inv.seller.name} → {slip.inv.buyer.name}
                  </td>
                </tr>
                <tr>
                  <th scope="row">{t({ tr: "Tutar", en: "Amount" })}</th>
                  <td className="num">
                    {slip.upload ? eur(slip.upload.units) : `${slip.inv.amount} ${slip.inv.currency}`}
                  </td>
                </tr>
                <tr>
                  <th scope="row">{t({ tr: "Vade", en: "Due" })}</th>
                  <td className="num">{slip.inv.dueDate ?? "—"}</td>
                </tr>
              </tbody>
            </table>
            {slip.problems.length > 0 && <p className="check bad">{slip.problems.map((p) => t(p)).join("; ")}.</p>}
            {slip.check && !slip.check.ok && (
              <p className="check bad">
                {t({ tr: "Kontrat bu faturayı kabul etmez: ", en: "The contract would refuse this invoice: " })}
                <span className="mono">{slip.check.error}</span>
              </p>
            )}
            {slip.check?.ok && slip.upload && !done && (
              <>
                <p className="check ok">
                  {t({
                    tr: `Kontrat kabul ediyor (simülasyon): ${NAME[slip.upload.seller]} bu faturayı kaydedebilir.`,
                    en: `The contract accepts it (simulated): ${NAME[slip.upload.seller]} can register this invoice.`,
                  })}
                </p>
                <div className="btns">
                  <button className="btn" type="button" disabled={!!busy} onClick={() => act("upload", (s) => writeUpload(client, s, slip.upload!, report))}>
                    {busy === "upload" ? t({ tr: "Yazılıyor…", en: "Writing…" }) : t({ tr: "Faturayı zincire yaz", en: "Write the invoice on chain" })}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
      {done && (
        <p className="check ok">
          {t({ tr: "E-fatura zincirde; şimdi borçlusunun onayını bekliyor.", en: "The e-invoice is on chain and waits for its debtor’s acceptance." })}
        </p>
      )}
    </>
  );
}

function RoundStep(props: {
  n: 1 | 2 | 3;
  title: string;
  intro: string;
  openLabel: string;
  state: "done" | "active" | "locked";
  canOpen: boolean;
  waitNote?: string;
  open: boolean;
  settled: boolean;
  round?: LiveRound;
  plan?: LivePlan;
  fundingLeft: number;
  busy: string | null;
  onOpen: () => void;
  onPlan: () => void;
  onSettle: () => void;
  eur: (v: bigint) => string;
  invoices: LiveInvoice[];
  between?: ReactNode;
  after?: ReactNode;
  children?: ReactNode;
}) {
  const t = useT();
  const { n, plan, round, eur } = props;
  const key = `r${n}`;
  const byId = new Map(props.invoices.map((i) => [i.id.toLowerCase(), i]));
  const draws = plan ? (Object.entries(plan.draw) as [FirmKey, bigint][]) : [];
  return (
    <Step
      n={n + 5}
      title={props.title}
      state={props.state}
      summary={
        round && props.settled
          ? t({
              tr: `${eur(round.closed)} borç kapandı; ${eur(round.cashUsed - round.pimUsed)} nakit${round.pimUsed > 0n ? ` ve ${eur(round.pimUsed)} Pim kredisi` : ""} kullanıldı.`,
              en: `${eur(round.closed)} of debt closed with ${eur(round.cashUsed - round.pimUsed)} of cash${round.pimUsed > 0n ? ` and ${eur(round.pimUsed)} of Pim credit` : ""}.`,
            })
          : props.settled
            ? t({ tr: "Tur takas edildi.", en: "The round is settled." })
            : undefined
      }
    >
      <p className="round-note">{props.intro}</p>
      {props.canOpen && (
        <div className="btns">
          <button className="btn" type="button" disabled={!!props.busy} onClick={props.onOpen}>
            {props.busy === key ? t({ tr: "Açılıyor…", en: "Opening…" }) : props.openLabel}
          </button>
        </div>
      )}
      {props.waitNote && <p className="round-note small-note">{props.waitNote}</p>}
      {plan && (props.open || props.settled) && (
        <>
          <p className="round-note">
            {t({
              tr: `Solver tarayıcında ${plan.ms < 1 ? "1 ms’den kısa" : `${plan.ms.toFixed(0)} ms`} sürede, zincirdeki verilerle planladı: ${plan.legs.length} bacak, ${eur(plan.closed)} kapanır, ${eur(plan.cashIn - plan.pimUsed)} nakit${plan.pimUsed > 0n ? ` ve ${eur(plan.pimUsed)} Pim kredisi` : ""} kullanılır.`,
              en: `The solver planned it in your browser in ${plan.ms < 1 ? "under 1 ms" : `${plan.ms.toFixed(0)} ms`}, from chain data: ${plan.legs.length} legs, ${eur(plan.closed)} closes, using ${eur(plan.cashIn - plan.pimUsed)} of cash${plan.pimUsed > 0n ? ` and ${eur(plan.pimUsed)} of Pim credit` : ""}.`,
            })}
          </p>
          <table className="legs">
            <thead>
              <tr>
                <th scope="col">{t({ tr: "Fatura", en: "Invoice" })}</th>
                <th scope="col">{t({ tr: "Borçlu → alacaklı", en: "Debtor → seller" })}</th>
                <th scope="col" className="r">
                  {t({ tr: "Kapanan", en: "Closes" })}
                </th>
              </tr>
            </thead>
            <tbody>
              {plan.legs.map((l) => {
                const inv = byId.get(l.invoiceId.toLowerCase());
                return (
                  <tr key={l.invoiceId}>
                    <td className="mono">{inv?.number ?? l.invoiceId.slice(0, 10)}</td>
                    <td>{inv ? `${SHORT[inv.debtor]} → ${SHORT[inv.seller]}` : ""}</td>
                    <td className="r num">{eur(l.x)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {draws.length > 0 && (
            <p className="round-note">
              {draws.map(([k, v]) =>
                t({
                  tr: `Pim Kasası, ${NAME[k]} için ${eur(v)} kredi açar; ücreti %${(CLUSTER.feeBps / 100).toLocaleString("tr-TR")}. `,
                  en: `The Pim vault lends ${NAME[k]} ${eur(v)} at a ${CLUSTER.feeBps / 100}% fee. `,
                }),
              )}
            </p>
          )}
        </>
      )}
      {props.between}
      {props.open && (
        <div className="btns">
          <button className="btn" type="button" disabled={!!props.busy || !plan} onClick={props.onSettle}>
            {props.busy === key
              ? t({ tr: "Takas ediliyor…", en: "Settling…" })
              : props.fundingLeft > 0
                ? t({ tr: `Tek işlemde takas et (${props.fundingLeft} sn)`, en: `Settle in one transaction (${props.fundingLeft} s)` })
                : t({ tr: "Tek işlemde takas et", en: "Settle in one transaction" })}
          </button>
          {!plan && (
            <button className="btn ghost" type="button" disabled={!!props.busy} onClick={props.onPlan}>
              {t({ tr: "Çöz", en: "Solve" })}
            </button>
          )}
        </div>
      )}
      {props.open && props.fundingLeft > 0 && (
        <p className="round-note small-note">
          {t({
            tr: "Fonlama penceresi kapanmadan takas yapılamaz; düğme beklemeyi kendisi yapar.",
            en: "A round cannot settle before its funding window closes; the button does the waiting for you.",
          })}
        </p>
      )}
      {props.settled && round && (
        <p className="check ok">
          {t({
            tr: `Takas edildi: ${eur(round.closed)} borç kapandı, ${eur(round.cashUsed - round.pimUsed)} nakit${round.pimUsed > 0n ? ` ve ${eur(round.pimUsed)} Pim kredisi` : ""} kullanıldı.`,
            en: `Settled: ${eur(round.closed)} of debt closed, using ${eur(round.cashUsed - round.pimUsed)} of cash${round.pimUsed > 0n ? ` and ${eur(round.pimUsed)} of Pim credit` : ""}.`,
          })}
        </p>
      )}
      {props.children}
      {props.after}
    </Step>
  );
}

function FraudDesk({
  title,
  note,
  ready,
  waitNote,
  load,
  save,
  report,
  busy,
}: {
  title: string;
  note: string;
  ready: boolean;
  waitNote: string;
  load: () => Promise<Attempt[]> | Attempt[];
  save: LiveSave;
  report: (e: { label: string; state: "sent" | "done" | "failed"; hash?: Hex }) => void;
  busy: boolean;
}) {
  const t = useT();
  const [list, setList] = useState<Attempt[] | null>(null);
  const [res, setRes] = useState<Record<string, Check>>({});
  useEffect(() => {
    if (!ready) return;
    Promise.resolve(load())
      .then(setList)
      .catch(() => setList([]));
    // load once the window has closed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  const ask = async (a: Attempt) => {
    setRes((r) => ({ ...r, [a.key]: { ok: false, busy: true } }));
    const out = await trySimulate(client, a);
    setRes((r) => ({ ...r, [a.key]: { ok: out.ok, error: out.error } }));
  };
  const onChain = async (a: Attempt) => {
    setRes((r) => ({ ...r, [a.key]: { ...(r[a.key] ?? { ok: false }), busy: true } }));
    try {
      const hash = await tryOnChain(client, save, a, report);
      storeSave(save);
      setRes((r) => ({ ...r, [a.key]: { ok: false, error: r[a.key]?.error ?? a.expect, hash } }));
    } catch (e) {
      setRes((r) => ({ ...r, [a.key]: { ok: false, error: e instanceof Error ? e.message.split("\n")[0] : String(e) } }));
    }
  };
  const stopped = list?.filter((a) => res[a.key] && !res[a.key]!.ok && res[a.key]!.error === a.expect).length ?? 0;
  return (
    <div className="fraud">
      <h4>
        {title}
        {list && stopped > 0 && <span className="tag">{t({ tr: ` · ${stopped}/${list.length} durduruldu`, en: ` · ${stopped}/${list.length} stopped` })}</span>}
      </h4>
      <p className="round-note small-note">{note}</p>
      {!ready && <p className="round-note small-note">{waitNote}</p>}
      {list && (
        <>
          <div className="btns">
            <button className="btn ghost" type="button" onClick={async () => { for (const a of list) await ask(a); }}>
              {t({ tr: "Hepsini sor", en: "Ask them all" })}
            </button>
          </div>
          <ol className="attacks">
            {list.map((a) => {
              const r = res[a.key];
              return (
                <li key={a.key}>
                  <div className="what">
                    <h4>{t(a.title)}</h4>
                    <p>{t(a.what)}</p>
                  </div>
                  <div className="act">
                    <div className="btns tight">
                      <button className="btn ghost" type="button" onClick={() => ask(a)} disabled={r?.busy}>
                        {t({ tr: "Sor", en: "Ask" })}
                      </button>
                      <button className="btn ghost" type="button" onClick={() => onChain(a)} disabled={r?.busy || busy || !!r?.hash}>
                        {t({ tr: "Zincire yaz", en: "Put on chain" })}
                      </button>
                    </div>
                    <p className={`verdict ${r && !r.busy ? (!r.ok && r.error === a.expect ? "ok" : "bad") : ""}`} aria-live="polite">
                      {!r && <span className="mono">{t({ tr: "beklenen: ", en: "expected: " }) + a.expect}</span>}
                      {r?.busy && t({ tr: "Soruluyor…", en: "Asking…" })}
                      {r && !r.busy && (r.ok ? t({ tr: "Kontrat kabul etti", en: "The contract accepted it" }) : (
                        <>
                          {t({ tr: "Kontrat reddetti: ", en: "The contract refused: " })}
                          <span className="mono">{r.error}</span>
                        </>
                      ))}
                      {r?.hash && (
                        <>
                          {" "}
                          <a href={txUrl(r.hash)}>{t({ tr: "Fuji’de reddedilen işlem", en: "The reverted Fuji transaction" })}</a>
                        </>
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}

function Payouts({
  n,
  stage,
  save,
  busy,
  act,
  report,
  eur,
  errNode,
}: {
  n: 2 | 3;
  stage: Stage;
  save: LiveSave;
  busy: string | null;
  act: (step: string, fn: (s: LiveSave) => Promise<void>) => Promise<void>;
  report: (e: { label: string; state: "sent" | "done" | "failed"; hash?: Hex }) => void;
  eur: (v: bigint) => string;
  errNode: ReactNode;
}) {
  const t = useT();
  const claimed = n === 2 ? atLeast(stage, "r2-done") : stage === "done";
  const [paid, setPaid] = useState<Awaited<ReturnType<typeof readPayouts>> | null>(null);
  useEffect(() => {
    if (claimed) readPayouts(client, save, n).then(setPaid).catch(() => {});
  }, [claimed, n, save]);
  return (
    <div className="payouts">
      <h4>{t({ tr: "Ödemeler", en: "Payouts" })}</h4>
      <p className="round-note small-note">
        {t({
          tr: "Her firmanın payı kontratta bekler ve yalnızca firmanın kayıtlı ödeme hesabına gider. Bir firmanın Pim borcu varsa ödemesi önce kasayı öder.",
          en: "Each firm’s share waits in the contract and can only go to the firm’s registered payout account. A firm that owes Pim repays the vault from its payout before the rest reaches it.",
        })}
      </p>
      {!claimed && (
        <div className="btns">
          <button className="btn" type="button" disabled={!!busy} onClick={() => act(`claim${n}`, (s) => claimAll(client, s, n, report))}>
            {busy === `claim${n}` ? t({ tr: "Dağıtılıyor…", en: "Paying out…" }) : t({ tr: "Ödemeleri dağıt", en: "Pay everyone out" })}
          </button>
        </div>
      )}
      {errNode}
      {paid && (
        <table className="legs">
          <thead>
            <tr>
              <th scope="col">{t({ tr: "Firma", en: "Firm" })}</th>
              <th scope="col" className="r">
                {t({ tr: "Aldığı", en: "Received" })}
              </th>
              <th scope="col" className="r">
                {t({ tr: "Kasaya geri ödenen", en: "Repaid to the vault" })}
              </th>
              <th scope="col" className="r">
                Snowtrace
              </th>
            </tr>
          </thead>
          <tbody>
            {paid.map((p) => (
              <tr key={p.firm}>
                <td>{NAME[p.firm]}</td>
                <td className="r num">{eur(p.paid)}</td>
                <td className="r num">{p.repaid > 0n ? eur(p.repaid) : "—"}</td>
                <td className="r">
                  <a href={txUrl(p.hash)}>tx</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {claimed && n === 2 && (
        <FraudDesk
          title={t({ tr: "Ödemelerden sonra: hile dene", en: "After the payouts: try to cheat" })}
          note={t({ tr: "Ödeme hesapları üyelikle sabitlenir ve her pay bir kez alınır.", en: "Payout accounts are fixed at joining, and each share can be taken once." })}
          ready
          waitNote=""
          load={() => payoutAttempts(save)}
          save={save}
          report={report}
          busy={!!busy}
        />
      )}
    </div>
  );
}

function Result({ save, view, eur }: { save: LiveSave; view: View; eur: (v: bigint) => string }) {
  const t = useT();
  const [audit, setAudit] = useState<{ kind: "idle" } | { kind: "busy" } | { kind: "done"; a: Audit } | { kind: "error"; m: string }>({ kind: "idle" });
  const rounds = [1, 2, 3].map((n) => view.rounds[n]).filter(Boolean) as LiveRound[];
  const closed = rounds.reduce((a, r) => a + r.closed, 0n);
  const cash = rounds.reduce((a, r) => a + r.cashUsed - r.pimUsed, 0n);
  const pim = rounds.reduce((a, r) => a + r.pimUsed, 0n);
  const total = view.invoices.reduce((a, i) => a + i.amount, 0n);
  const runAudit = async () => {
    setAudit({ kind: "busy" });
    try {
      setAudit({ kind: "done", a: await loadAudit(client, asRun(save)) });
    } catch (e) {
      setAudit({ kind: "error", m: e instanceof Error ? e.message.split("\n")[0]! : String(e) });
    }
  };
  const matched = audit.kind === "done" ? audit.a.rounds.filter((r) => r.check?.match).length : 0;
  return (
    <>
      <dl className="audit-sum">
        <div>
          <dt>{t({ tr: `Kapanan borç (${eur(total)} fatura)`, en: `Debt closed (of ${eur(total)})` })}</dt>
          <dd className="g">{eur(closed)}</dd>
        </div>
        <div>
          <dt>{t({ tr: "Kullanılan nakit", en: "Cash used" })}</dt>
          <dd>{eur(cash)}</dd>
        </div>
        <div>
          <dt>{t({ tr: "Pim kredisi, verildi ve döndü", en: "Pim credit, lent and repaid" })}</dt>
          <dd>{eur(pim)}</dd>
        </div>
        <div>
          <dt>{t({ tr: "Kasanın değeri", en: "Your vault holds" })}</dt>
          <dd>{view.vault ? eur(view.vault.assets) : "—"}</dd>
        </div>
      </dl>
      <p className="round-note">
        {t({
          tr: `Tek tek ödenseydi ${eur(total)} nakit el değiştirecekti; kümen aynı borcu ${eur(cash)} nakitle kapattı. Kasa, likidite sağlayanlar için ücreti kazandı.`,
          en: `Paid one by one, ${eur(total)} of cash would have changed hands; your cluster closed the same debt with ${eur(cash)}. The vault earned the fee for its liquidity providers.`,
        })}
      </p>
      <div className="btns">
        <button className="btn" type="button" onClick={runAudit} disabled={audit.kind === "busy"}>
          {audit.kind === "busy" ? t({ tr: "Denetleniyor…", en: "Auditing…" }) : t({ tr: "Kümemi denetle", en: "Audit my cluster" })}
        </button>
        <Link className="btn ghost" href="/audit">
          {t({ tr: "Demo kümenin denetimi", en: "The demo cluster’s audit" })}
        </Link>
      </div>
      {audit.kind === "done" && (
        <p className={`check ${matched === audit.a.rounds.length ? "ok" : "bad"}`}>
          {t({
            tr: `${matched}/${audit.a.rounds.length} tur eşleşti: solver her turu yalnızca zincirdeki verilerle yeniden planladı ve sonuç, takas edilenle bacak bacak aynı çıktı.`,
            en: `${matched}/${audit.a.rounds.length} rounds match: the solver planned every round again from chain data alone, and the result is the settled one, leg for leg.`,
          })}
        </p>
      )}
      {audit.kind === "error" && <p className="check bad">{audit.m}</p>}
    </>
  );
}

function Ledger({ log, save }: { log: LogLine[]; save: LiveSave }) {
  const t = useT();
  // Steps from earlier visits come from the save; this visit's from the log (which also shows pending ones).
  const fromSave = save.steps.map((s) => ({ label: s.label, state: (s.ok ? "done" : "failed") as LogLine["state"], hash: s.hash }));
  const seen = new Set(fromSave.map((s) => s.hash));
  const rows = [...fromSave, ...log.filter((l) => !l.hash || !seen.has(l.hash))];
  const shown = rows.slice(-5).reverse();
  return (
    <div className="ledger">
      <h4>
        {t({ tr: "Fuji işlemlerin", en: "Your Fuji transactions" })}
        <span className="tag"> · {rows.filter((r) => r.hash && r.state !== "sent").length}</span>
      </h4>
      {shown.length === 0 ? (
        <p className="small-note">{t({ tr: "Henüz işlem yok.", en: "No transactions yet." })}</p>
      ) : (
        <ol>
          {shown.map((r, i) => (
            <li key={`${r.hash ?? r.label}-${i}`} className={r.state}>
              <span>{txLabel(r.label, t)}</span>
              {r.hash ? (
                <a href={txUrl(r.hash)} className="mono">
                  {r.state === "sent" ? t({ tr: "bekliyor…", en: "pending…" }) : `${r.hash.slice(0, 8)}…`}
                </a>
              ) : (
                <span className="mono">{t({ tr: "gönderiliyor…", en: "sending…" })}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------- your wallet

/** Optional: the visitor's own wallet plays Arasta, the retailer that pays in cash. Chosen before the cluster exists. */
function WalletOption({
  save,
  locked,
  busy,
  onChange,
}: {
  save: LiveSave;
  locked: boolean;
  busy: boolean;
  onChange: (addr: `0x${string}` | undefined, firm?: FirmKey) => void;
}) {
  const t = useT();
  const [state, setState] = useState<{ kind: "idle" } | { kind: "busy" } | { kind: "error"; message: string }>({ kind: "idle" });
  const [has, setHas] = useState<boolean | null>(null);
  const [linked, setLinked] = useState<boolean | null>(null);
  const [pick, setPick] = useState<FirmKey>("teyel");
  useEffect(() => {
    setHas(Boolean(injected()));
    if (save.wallet)
      currentAccount().then((a) => setLinked(Boolean(a && a.toLowerCase() === save.wallet!.toLowerCase())));
  }, [save.wallet]);
  const connect = async (firm: FirmKey) => {
    setState({ kind: "busy" });
    try {
      const a = await connectWallet();
      onChange(a, firm);
      setLinked(true);
      setState({ kind: "idle" });
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };
  const showToken = async () => {
    try {
      await injected()?.request({
        method: "wallet_watchAsset",
        params: { type: "ERC20", options: { address: ADDRESSES_TOKEN, symbol: "tEUR", decimals: 6 } },
      });
    } catch {
      // the visitor said no, or the wallet does not support it
    }
  };
  const what = (k: FirmKey): Tr => {
    const a = walletApprovals(k);
    const parts: Tr[] = [{ tr: "kümeye katılım imzası", en: "the signature that joins the cluster" }];
    if (a.sells) parts.push({ tr: `${a.sells} fatura kesmek`, en: `writing ${a.sells} invoice${a.sells > 1 ? "s" : ""}` });
    if (a.accepts) parts.push({ tr: `borçlu olduğu ${a.accepts} faturayı onaylamak`, en: `accepting the ${a.accepts} invoice${a.accepts > 1 ? "s" : ""} it owes` });
    if (a.cash) parts.push({ tr: "test nakdini basıp 2. ve 3. turda yatırmak", en: "minting its test cash and depositing it in rounds 2 and 3" });
    return { tr: parts.map((p) => p.tr).join(", "), en: parts.map((p) => p.en).join(", ") };
  };
  const role: Record<FirmKey, Tr> = {
    oreke: { tr: "iplikçi, zincirin başı", en: "the spinner, start of the chain" },
    cozgu: { tr: "dokumacı", en: "the weaver" },
    kokboya: { tr: "boyahane", en: "the dye house" },
    teyel: { tr: "konfeksiyon; Pim kredisini alan firma", en: "the garment maker; the firm that borrows from Pim" },
    bohca: { tr: "ambalajcı", en: "the packaging firm" },
    arasta: { tr: "perakendeci; nakdi getiren firma", en: "the retailer; the firm that brings cash" },
  };
  if (save.wallet) {
    const firm = save.walletFirm ?? "arasta";
    const legacy = !save.walletFirm;
    const firmName = NAME[firm];
    return (
      <div className="wallet-opt on">
        <p className="round-note">
          {legacy
            ? t({
                tr: "Arasta’yı kendi cüzdanın oynuyor: Arasta’nın test nakdini basmak, borçlu olduğu faturayı onaylamak ve her turdaki nakit yatırımı senin cüzdanından gider. Arasta’nın ödemeleri de cüzdanına gelir.",
                en: "Your own wallet plays Arasta: minting Arasta’s test cash, accepting the invoice it owes and its cash deposit in each round go from your wallet. Arasta’s payouts come to your wallet too.",
              })
            : t({
                tr: `Kendi cüzdanın bu firmayı oynuyor: ${firmName}. Cüzdanın firmanın kümedeki adresi oldu; şunlar senin onayınla gider: ${t(what(firm))} (${walletApprovals(firm).total} onay). Firmanın ödemeleri ${firm === "teyel" ? "ve Pim kredisi " : ""}de cüzdanına gelir.`,
                en: `Your own wallet plays ${firmName}. It is now the firm’s address in the cluster, and these go out with your approval: ${t(what(firm))} (${walletApprovals(firm).total} approvals). The firm’s payouts ${firm === "teyel" ? "and its Pim loan " : ""}come to your wallet too.`,
              })}
          {walletDeposits(save) &&
            t({ tr: " Nakit turlarında fonlama penceresi, onaylaman için 60 saniye.", en: " In the cash rounds the funding window is 60 seconds, so you have time to approve." })}
        </p>
        <p className="round-note small-note">
          {t({ tr: `Cüzdan (${SHORT[firm]}): `, en: `Wallet (${SHORT[firm]}): ` })}
          <a className="mono" href={addressUrl(save.wallet)}>
            {save.wallet}
          </a>
          {linked === false && <span className="soft">{t({ tr: " (cüzdan şu an bağlı değil: firmanın adımlarından önce yeniden bağla)", en: " (wallet not connected right now: connect it again before the firm’s steps)" })}</span>}
        </p>
        <div className="btns tight">
          {linked === false && (
            <button className="btn ghost" type="button" disabled={busy || state.kind === "busy"} onClick={() => connect(firm)}>
              {t({ tr: "Cüzdanı yeniden bağla", en: "Connect the wallet again" })}
            </button>
          )}
          <button className="btn ghost" type="button" onClick={showToken}>
            {t({ tr: "tEUR’u cüzdanımda göster", en: "Show tEUR in my wallet" })}
          </button>
          {!locked && (
            <button className="link-btn" type="button" disabled={busy} onClick={() => onChange(undefined)}>
              {t({ tr: "Cüzdansız devam et", en: "Go on without the wallet" })}
            </button>
          )}
        </div>
        {state.kind === "error" && <p className="check bad">{state.message}</p>}
      </div>
    );
  }
  if (locked) return null;
  return (
    <div className="wallet-opt">
      <p className="round-note">
        {t({
          tr: "İsteğe bağlı: firmalardan birini kendi cüzdanınla (Core, MetaMask) oyna. Cüzdanın o firmanın kümedeki adresi olur; katılım imzası ve firmanın bütün işlemleri senin onayınla gider. Cüzdana Fuji test ağı eklenir, gas’ı operatör verir. Kümeyi kurmadan önce seçilir.",
          en: "Optional: play one of the firms with your own wallet (Core, MetaMask). The wallet becomes that firm’s address in the cluster; its join signature and every one of its transactions go out with your approval. The wallet gets the Fuji test network and the operator gives it gas. Chosen before the cluster is set up.",
        })}
      </p>
      <div className="wallet-pick" role="radiogroup" aria-label={t({ tr: "Cüzdanınla oynayacağın firma", en: "The firm your wallet plays" })}>
        {FIRMS.map((f) => (
          <label key={f.key} className={pick === f.key ? "on" : ""}>
            <input type="radio" name="wallet-firm" value={f.key} checked={pick === f.key} onChange={() => setPick(f.key)} />
            <span className="wp-name">{SHORT[f.key]}</span>
            <span className="wp-role">
              {t(role[f.key])} · {t({ tr: `${walletApprovals(f.key).total} onay`, en: `${walletApprovals(f.key).total} approvals` })}
            </span>
          </label>
        ))}
      </div>
      <p className="round-note small-note">{t({ tr: "Onaylayacakların: ", en: "You approve: " })}{t(what(pick))}.</p>
      <div className="btns tight">
        <button className="btn ghost" type="button" disabled={busy || state.kind === "busy" || has === false} onClick={() => connect(pick)}>
          {state.kind === "busy"
            ? t({ tr: "Cüzdan bekleniyor…", en: "Waiting for the wallet…" })
            : t({ tr: `Bu firmayı cüzdanımla oyna (${SHORT[pick]})`, en: `Play ${SHORT[pick]} with my wallet` })}
        </button>
      </div>
      {has === false && <p className="round-note small-note">{t({ tr: "Bu tarayıcıda cüzdan bulunamadı; adımlar cüzdansız da çalışır.", en: "No wallet found in this browser; the steps work without one." })}</p>}
      {state.kind === "error" && <p className="check bad">{state.message}</p>}
    </div>
  );
}

/** While the wallet waits for the visitor, says so where they will see it. */
function WalletPrompt() {
  const t = useT();
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => onWalletPrompt(setLabel), []);
  if (!label) return null;
  return (
    <div className="wallet-prompt" role="status" aria-live="polite">
      {t({ tr: "Cüzdanında onay bekleniyor: ", en: "Waiting for you to approve in your wallet: " })}
      <strong>{txLabel(label, t)}</strong>
    </div>
  );
}
