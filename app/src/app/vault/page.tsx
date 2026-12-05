"use client";

import { PageRail } from "@/components/PageRail";
import { RpcError } from "@/components/RpcError";
import { useCallback, useEffect, useState } from "react";
import { parseEventLogs, type Hex } from "viem";
import { gordionAbi, pimVaultAbi } from "@/lib/abi";
import { RUN, firmOf } from "@/lib/audit";
import { publicClient } from "@/lib/chain";
import { CLUSTER, FIRMS, type FirmKey } from "@/lib/demo";
import { ADDRESSES, addressUrl, formatEur, txUrl } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import deployment from "../../../../contracts/deployments/43113.json";

const NAME = Object.fromEntries(FIRMS.map((f) => [f.key, f.name])) as Record<FirmKey, string>;
const ONE_SHARE = 10n ** 12n; // pimEUR has 12 decimals: the asset's 6 plus the vault's offset of 6
const shortHash = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

interface VaultState {
  totalAssets: bigint;
  totalLent: bigint;
  idle: bigint;
  reserve: bigint;
  totalSupply: bigint;
  shareValue: bigint;
  clusterId: bigint;
  borrower: `0x${string}`;
  history: { kind: "seed" | "draw" | "repay"; firm?: FirmKey; principal: bigint; fee: bigint; tx: Hex }[];
}

async function loadVault(): Promise<VaultState> {
  const v = { address: ADDRESSES.pimVault, abi: pimVaultAbi } as const;
  const [totalAssets, totalLent, totalSupply, shareValue, clusterId, borrower, idle, reserve] = await Promise.all([
    publicClient.readContract({ ...v, functionName: "totalAssets" }),
    publicClient.readContract({ ...v, functionName: "totalLent" }),
    publicClient.readContract({ ...v, functionName: "totalSupply" }),
    publicClient.readContract({ ...v, functionName: "convertToAssets", args: [ONE_SHARE] }),
    publicClient.readContract({ ...v, functionName: "clusterId" }),
    publicClient.readContract({ ...v, functionName: "borrower" }),
    publicClient.readContract({ ...v, functionName: "idle" }),
    publicClient.readContract({ ...v, functionName: "lossReserve" }),
  ]);

  const history: VaultState["history"] = [
    { kind: "seed", principal: BigInt(deployment.pimSeed), fee: 0n, tx: deployment.setupTx["PimVault.deposit"] as Hex },
  ];
  const labels = RUN.steps.filter((s) => s.label.startsWith("settle round ") || s.label.startsWith("claim round "));
  const receipts = await Promise.all(labels.map((s) => publicClient.getTransactionReceipt({ hash: s.hash as Hex })));
  receipts.forEach((r, i) => {
    const logs = r.logs.filter((l) => l.address.toLowerCase() === ADDRESSES.gordion.toLowerCase());
    for (const e of parseEventLogs({ abi: gordionAbi, logs })) {
      if (e.eventName === "MemberSettled" && e.args.draw > 0n) {
        history.push({ kind: "draw", firm: firmOf(e.args.member), principal: e.args.draw, fee: e.args.fee, tx: labels[i]!.hash as Hex });
      }
      if (e.eventName === "LoanRepaid") {
        history.push({ kind: "repay", firm: firmOf(e.args.member), principal: e.args.principal, fee: e.args.fee, tx: labels[i]!.hash as Hex });
      }
    }
  });
  return { totalAssets, totalLent, idle, reserve, totalSupply, shareValue, clusterId, borrower, history };
}

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; vault: VaultState };

export default function VaultPage() {
  const t = useT();
  const { lang } = useLang();
  const eur = (v: bigint) => formatEur(v, lang);
  const [state, setState] = useState<State>({ kind: "loading" });
  const load = useCallback(() => {
    setState({ kind: "loading" });
    loadVault()
      .then((vault) => setState({ kind: "ready", vault }))
      .catch((e: unknown) => setState({ kind: "error", message: e instanceof Error ? e.message : String(e) }));
  }, []);
  useEffect(load, [load]);

  const ltv = lang === "tr" ? `%${CLUSTER.ltvBps / 100}` : `${CLUSTER.ltvBps / 100}%`;
  const fee = lang === "tr" ? `%${(CLUSTER.feeBps / 100).toLocaleString("tr-TR")}` : `${CLUSTER.feeBps / 100}%`;
  const shareText = (units: bigint) => {
    const s = (Number(units) / 1e6).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { minimumFractionDigits: 5, maximumFractionDigits: 5 });
    return `${s} tEUR`;
  };

  return (
    <section className="page wrap audit has-rail">
      <h2>{t({ tr: "Pim Kasası", en: "Pim vault" })}</h2>
      <p className="lead">
        {t({
          tr: `Bir ERC-4626 kasası. Likidite sağlayanlar tEUR yatırır, karşılığında pimEUR payı alır. Kasa yalnızca bağlı olduğu kümeye ve yalnızca takas işleminin içinde kredi verir: bir firmaya, kasanın kabul ettiği alıcılardan olan onaylı alacaklarının ${ltv}’sine kadar. Krediler firmanın sonraki tahsilatından önce kasaya döner. ${fee} ücretin beşte dördü pay değerini artırır, beşte biri zarar rezervine gider.`,
          en: `An ERC-4626 vault. Liquidity providers deposit tEUR and receive pimEUR shares. The vault lends only to the cluster it is bound to, and only inside the settle transaction: to a firm, up to ${ltv} of its accepted receivables from buyers the vault rates. Loans are repaid from the firm’s next payout before anything else. Four fifths of the ${fee} fee raise the value of a share; one fifth goes to the loss reserve.`,
        })}
      </p>

      {state.kind === "loading" && (
        <p className="audit-status" role="status">
          {t({ tr: "Kasa Fuji’den okunuyor…", en: "Reading the vault from Fuji…" })}
        </p>
      )}
      {state.kind === "error" && <RpcError message={state.message} onRetry={load} />}
      {state.kind === "ready" && (
        <>
          <dl className="audit-sum" id="ozet">
            <div>
              <dt>{t({ tr: "Kasadaki toplam varlık", en: "Total assets" })}</dt>
              <dd className="num">{eur(state.vault.totalAssets)}</dd>
            </div>
            <div>
              <dt>{t({ tr: "Şu an kredide", en: "Lent out now" })}</dt>
              <dd className="num">{eur(state.vault.totalLent)}</dd>
            </div>
            <div>
              <dt>{t({ tr: "Boşta (kredide değil)", en: "Idle (not lent)" })}</dt>
              <dd className="num">{eur(state.vault.idle)}</dd>
            </div>
            <div>
              <dt>{t({ tr: "Zarar rezervi", en: "Loss reserve" })}</dt>
              <dd className="num">{eur(state.vault.reserve)}</dd>
            </div>
            <div>
              <dt>{t({ tr: "1 pimEUR payının değeri", en: "Value of 1 pimEUR share" })}</dt>
              <dd className="g num share">{shareText(state.vault.shareValue)}</dd>
            </div>
          </dl>

          <article className="round" id="gecmis">
            <header>
              <h3>{t({ tr: "Kasanın geçmişi", en: "The vault’s history" })}</h3>
            </header>
            <table className="legs">
              <thead>
                <tr>
                  <th scope="col">{t({ tr: "Ne oldu", en: "What happened" })}</th>
                  <th scope="col" className="r">
                    {t({ tr: "Tutar", en: "Amount" })}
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
                {state.vault.history.map((h) => (
                  <tr key={`${h.tx}-${h.kind}`}>
                    <td>
                      {h.kind === "seed" && t({ tr: "Çapa likiditesi yatırıldı (demo LP)", en: "Anchor liquidity deposited (demo LP)" })}
                      {h.kind === "draw" &&
                        t({ tr: `${NAME[h.firm!]}, takasın içinde kredi çekti`, en: `${NAME[h.firm!]} drew credit inside the settle` })}
                      {h.kind === "repay" &&
                        t({ tr: `${NAME[h.firm!]}, tahsilatından önce kasaya ödedi`, en: `${NAME[h.firm!]} repaid the vault out of its payout, before receiving anything` })}
                    </td>
                    <td className="r num">{eur(h.principal)}</td>
                    <td className="r num">{h.fee > 0n ? eur(h.fee) : "—"}</td>
                    <td className="r">
                      <a className="mono" href={txUrl(h.tx)}>
                        {shortHash(h.tx)}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>

          <article className="round" id="kurallar">
            <header>
              <h3>{t({ tr: "Kurallar, kontratta", en: "Rules, in the contract" })}</h3>
            </header>
            <ul className="rules">
              <li>
                {t({ tr: "Tek borçlu: ", en: "One borrower: " })}
                <a href={addressUrl(state.vault.borrower)}>Gordion</a>
                {t({
                  tr: `. Kasa yalnızca ${state.vault.clusterId.toString()} numaralı kümeye bağlı; bu kümeyi yalnızca kasayı kuran adres açabilirdi ve bağ değiştirilemez.`,
                  en: `. The vault is bound to cluster ${state.vault.clusterId.toString()} for good; only the address that deployed the vault could create that cluster.`,
                })}
              </li>
              <li>
                {t({
                  tr: "Kredi yalnızca takasın içinde verilir ve Gordion parayı gerçekten aldığını bakiyeden kontrol eder; gelmezse takas tümden geri döner.",
                  en: "Credit is given only inside a settle, and Gordion checks its own balance that the money really arrived; if not, the whole settle reverts.",
                })}
              </li>
              <li>
                {t({
                  tr: "Teminat: yalnızca operatörün kümeye girişte derecelendirdiği borçlulardan olan, itiraz süresi geçmiş ve aynı takasta tahsil edilmeyen onaylı alacaklar. İki üyenin birbirine kestiği faturalar kredi açmaz. Kredi alınmışken teminat fatura küçültülemez.",
                  en: "Collateral: accepted receivables owed by debtors the operator rated at joining, past the debtor’s veto window and not collected in the same settle. Invoices two members write to each other open no credit. A firm with a loan cannot shrink the invoices that back it.",
                })}
              </li>
              <li>
                {t({
                  tr: "Likidite sağlayanlar yalnızca boştaki varlığı ve yatırdıktan 7 gün sonra çekebilir; kredideki para kasaya dönene kadar çekilemez, kilitli pay devredilemez.",
                  en: "Liquidity providers can withdraw idle assets only, and only 7 days after depositing; money on loan stays until it comes back, and locked shares cannot be transferred.",
                })}
              </li>
              <li>
                {t({
                  tr: "Batık kredi: 90 gün içinde ödenmeyen krediyi operatör zarar yazabilir. Zarar önce rezervden, kalanı likidite sağlayanlardan karşılanır; firma kümede bir daha kredi alamaz ve sonraki ödemeleri borç kapanana kadar kasaya gider. Bunun dışındaki tahsilat zincir dışındadır.",
                  en: "Bad debt: the operator can write off a loan unpaid after 90 days. The reserve absorbs the loss before liquidity providers, who carry the rest; the firm gets no more credit in the cluster, and its later payouts go to the vault until the debt is recovered. Any other collection happens off-chain.",
                })}
              </li>
            </ul>
            <p className="round-note">
              {t({ tr: "Kasa adresi: ", en: "Vault address: " })}
              <a className="mono" href={addressUrl(ADDRESSES.pimVault)}>
                {ADDRESSES.pimVault}
              </a>
            </p>
          </article>
        </>
      )}
      <PageRail
        links={
          state.kind === "ready"
            ? [
                { id: "ozet", label: t({ tr: "Özet", en: "Summary" }) },
                { id: "gecmis", label: t({ tr: "Kasanın geçmişi", en: "The vault’s history" }) },
                { id: "kurallar", label: t({ tr: "Kurallar", en: "Rules" }) },
              ]
            : []
        }
      >
        <div className="rail-fact">
          {state.kind === "ready" ? (
            <>
              <span className="rail-big">{eur(state.vault.totalAssets)}</span>
              <span>{t({ tr: "kasadaki toplam varlık, Fuji’den canlı", en: "total assets in the vault, live from Fuji" })}</span>
              <dl className="rail-mini">
                <div>
                  <dt>{t({ tr: "Kredide", en: "Lent out" })}</dt>
                  <dd>{eur(state.vault.totalLent)}</dd>
                </div>
                <div>
                  <dt>1 pimEUR</dt>
                  <dd>{shareText(state.vault.shareValue)}</dd>
                </div>
                <div>
                  <dt>{t({ tr: "Kredi oranı · ücret", en: "Credit ratio · fee" })}</dt>
                  <dd>
                    {ltv} · {fee}
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <>
              <span className="rail-big">{ltv}</span>
              <span>{t({ tr: `kredi oranı, onaylı alacaklara karşı; ücret ${fee}`, en: `credit ratio against accepted receivables; fee ${fee}` })}</span>
            </>
          )}
        </div>
      </PageRail>
    </section>
  );
}
