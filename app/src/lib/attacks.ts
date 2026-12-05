// The sandbox's attack desk: each scenario is one call against live Fuji state, simulated with eth_call (no key, no
// gas, nothing changes). The open round 4 of the demo run keeps the settle window open, so settles can be tried.
import { BaseError, ContractFunctionRevertedError, keccak256, toBytes, type Hex, type PublicClient } from "viem";
import { solveRound } from "@gordion/solver";
import { gordionAbi, pimVaultAbi } from "./abi";
import { RUN, adminOf, firmOf } from "./audit";
import { FIRMS, type FirmKey } from "./demo";
import { ADDRESSES } from "./format";

type Addr = `0x${string}`;
const firms = RUN.firms as unknown as Record<FirmKey, { admin: Addr; ops: Addr; payout: Addr }>;
const CLUSTER_ID = BigInt(RUN.clusterId);
const OPEN_ROUND = 4n;
const EXTRA = RUN.invoices.find((i) => i.number === "BHC-2026-0417")!;
const EUR = 1_000_000n;
/** An outsider with no role anywhere. */
export const STRANGER: Addr = "0x000000000000000000000000000000000000bad1";

export interface Scenario {
  key: string;
  title: { tr: string; en: string };
  attempt: { tr: string; en: string };
  /** Error the contract must answer with; undefined when the call must succeed. */
  expect?: string;
  call: { from: Addr; address: Addr; abi: readonly unknown[]; functionName: string; args: unknown[] };
}

export interface Outcome {
  ok: boolean;
  error?: string;
  /** Error arguments, with member addresses turned into firm keys where possible. */
  args?: string[];
  asExpected: boolean;
}

const leg = (x: bigint) => [{ invoiceId: EXTRA.id as Hex, x }];

export const SCENARIOS: Scenario[] = [
  {
    key: "no-cash",
    title: { tr: "Parası yatmadan kapatma", en: "Closing without the cash" },
    attempt: {
      tr: "Solver, Arasta’nın Bohça’ya olan €5.000’lık faturasını kapatmaya çalışır; ama Arasta bu tura nakit yatırmadı ve kredisi yok.",
      en: "The solver tries to close Arasta’s €5,000 invoice to Bohça, but Arasta deposited nothing this round and has no credit.",
    },
    expect: "BudgetDeficit",
    call: { from: RUN.solver as Addr, address: ADDRESSES.gordion, abi: gordionAbi, functionName: "settle", args: [CLUSTER_ID, OPEN_ROUND, leg(5_000n * EUR)] },
  },
  {
    key: "not-solver",
    title: { tr: "Sahte solver", en: "A fake solver" },
    attempt: {
      tr: "Rolü olmayan bir adres, kendi planını takas etmeye çalışır.",
      en: "An address with no role tries to settle its own plan.",
    },
    expect: "NotSolver",
    call: { from: STRANGER, address: ADDRESSES.gordion, abi: gordionAbi, functionName: "settle", args: [CLUSTER_ID, OPEN_ROUND, []] },
  },
  {
    key: "too-much",
    title: { tr: "Faturadan fazlasını kapatma", en: "Closing more than the invoice" },
    attempt: {
      tr: "Solver, €5.000’lık faturadan €6.000 kapatmaya çalışır.",
      en: "The solver tries to close €6,000 of a €5,000 invoice.",
    },
    expect: "ExceedsOutstanding",
    call: { from: RUN.solver as Addr, address: ADDRESSES.gordion, abi: gordionAbi, functionName: "settle", args: [CLUSTER_ID, OPEN_ROUND, leg(6_000n * EUR)] },
  },
  {
    key: "redirect",
    title: { tr: "Ödemeyi başka hesaba yönlendirme", en: "Redirecting a payout" },
    attempt: {
      tr: "Biri, Teyel’in 3. tur tahsilatını kendi adresine çekmeye çalışır.",
      en: "Someone tries to pay Teyel’s round 3 payout to their own address.",
    },
    expect: "WrongPayoutAccount",
    call: { from: STRANGER, address: ADDRESSES.gordion, abi: gordionAbi, functionName: "claim", args: [CLUSTER_ID, 3n, firms.teyel.admin, STRANGER] },
  },
  {
    key: "twice",
    title: { tr: "Aynı tahsilatı iki kez alma", en: "Claiming twice" },
    attempt: {
      tr: "Teyel’in 3. tur tahsilatı, doğru hesaba ama ikinci kez istenir.",
      en: "Teyel’s round 3 payout is claimed again, to the right account.",
    },
    expect: "AlreadyClaimed",
    // Sent as the operator, who may trigger claims: a stranger would be refused before the double-claim check.
    call: { from: RUN.operator as Addr, address: ADDRESSES.gordion, abi: gordionAbi, functionName: "claim", args: [CLUSTER_ID, 3n, firms.teyel.admin, firms.teyel.payout] },
  },
  {
    key: "replay",
    title: { tr: "Kapanmış turu yeniden takas", en: "Settling a closed round again" },
    attempt: {
      tr: "Solver, zaten takas edilmiş 3. turu bir daha takas etmeye çalışır.",
      en: "The solver tries to settle round 3, which is already settled.",
    },
    expect: "WrongPhase",
    call: { from: RUN.solver as Addr, address: ADDRESSES.gordion, abi: gordionAbi, functionName: "settle", args: [CLUSTER_ID, 3n, []] },
  },
  {
    key: "vault-capture",
    title: { tr: "Kasayı ele geçirme", en: "Capturing the vault" },
    attempt: {
      tr: "Bir yabancı, Pim Kasası’ndan borç alabilmek için kendi kümesini açmaya çalışır.",
      en: "A stranger tries to open their own cluster on the Pim vault, to borrow from it.",
    },
    expect: "UnsupportedToken",
    call: {
      from: STRANGER,
      address: ADDRESSES.gordion,
      abi: gordionAbi,
      functionName: "createCluster",
      args: [ADDRESSES.token, ADDRESSES.pimVault, STRANGER, 15n, 10_000, 0, 10n ** 30n, keccak256(toBytes("x"))],
    },
  },
  {
    key: "direct-lend",
    title: { tr: "Kasadan doğrudan borç", en: "Borrowing from the vault directly" },
    attempt: {
      tr: "Bir yabancı, kasanın lend fonksiyonunu doğrudan çağırır.",
      en: "A stranger calls the vault’s lend function directly.",
    },
    expect: "NotBorrower",
    call: { from: STRANGER, address: ADDRESSES.pimVault, abi: pimVaultAbi, functionName: "lend", args: [1_000n * EUR] },
  },
  {
    key: "duplicate",
    title: { tr: "Aynı faturayı iki kez kaydetme", en: "Registering an invoice twice" },
    attempt: {
      tr: "Bohça, BHC-2026-0417 numaralı faturayı ikinci kez kaydetmeye çalışır.",
      en: "Bohça tries to register invoice BHC-2026-0417 a second time.",
    },
    expect: "DuplicateInvoice",
    call: {
      from: firms.bohca.ops,
      address: ADDRESSES.gordion,
      abi: gordionAbi,
      functionName: "createInvoice",
      args: [CLUSTER_ID, firms.bohca.admin, firms.arasta.admin, keccak256(toBytes("BHC-2026-0417")), 5_000n * EUR, 0n],
    },
  },
  {
    key: "impersonate",
    title: { tr: "Başkası adına fatura", en: "An invoice in someone else’s name" },
    attempt: {
      tr: "Bir yabancı, Bohça adına Arasta’ya fatura kesmeye çalışır.",
      en: "A stranger tries to invoice Arasta in Bohça’s name.",
    },
    expect: "Unauthorized",
    call: {
      from: STRANGER,
      address: ADDRESSES.gordion,
      abi: gordionAbi,
      functionName: "createInvoice",
      args: [CLUSTER_ID, firms.bohca.admin, firms.arasta.admin, keccak256(toBytes("BHC-FAKE-1")), 50_000n * EUR, 0n],
    },
  },
  {
    key: "late-veto",
    title: { tr: "Süresi geçmiş itiraz", en: "A veto after the window" },
    attempt: {
      tr: "Arasta, itiraz süresi çoktan dolmuş bir faturayı geri çevirmeye çalışır.",
      en: "Arasta tries to veto an invoice long after its veto window closed.",
    },
    expect: "DeadlinePassed",
    call: { from: firms.arasta.admin, address: ADDRESSES.gordion, abi: gordionAbi, functionName: "vetoInvoice", args: [EXTRA.id] },
  },
];

export async function runScenario(client: PublicClient, s: Scenario): Promise<Outcome> {
  try {
    await client.simulateContract({
      account: s.call.from,
      address: s.call.address,
      abi: s.call.abi as never,
      functionName: s.call.functionName as never,
      args: s.call.args as never,
    });
    return { ok: true, asExpected: s.expect === undefined };
  } catch (e) {
    const reverted = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName ?? reverted.signature ?? "revert";
      const args = (reverted.data?.args ?? []).map((a) => {
        if (typeof a === "string" && a.startsWith("0x") && a.length === 42) {
          try {
            return firmOf(a);
          } catch {
            return a;
          }
        }
        return typeof a === "bigint" ? a.toString() : String(a);
      });
      return { ok: false, error: name, args, asExpected: name === s.expect };
    }
    throw e;
  }
}

/** The honest plan for the open round, made by the solver from live chain state, and its simulated settle. */
export async function honestPlan(client: PublicClient) {
  const [inv, budget, line] = await Promise.all([
    client.readContract({ address: ADDRESSES.gordion, abi: gordionAbi, functionName: "invoices", args: [EXTRA.id as Hex] }),
    client.readContract({ address: ADDRESSES.gordion, abi: gordionAbi, functionName: "memberRounds", args: [CLUSTER_ID, OPEN_ROUND, firms.arasta.admin] }),
    client.readContract({ address: ADDRESSES.gordion, abi: gordionAbi, functionName: "creditLine", args: [CLUSTER_ID, firms.arasta.admin] }),
  ]);
  const outstanding = (inv as readonly unknown[])[4] as bigint;
  const arastaBudget = (budget as readonly unknown[])[0] as bigint;
  const plan = solveRound({
    members: FIRMS.map((f) => adminOf(f.key)),
    invoices: outstanding > 0n ? [{ id: EXTRA.id, debtor: firms.arasta.admin, seller: firms.bohca.admin, outstanding, daysOverdue: 5 }] : [],
    budgets: { [firms.arasta.admin]: arastaBudget },
    credit: { [firms.arasta.admin]: line as bigint },
  });
  const outcome = await runScenario(client, {
    key: "honest",
    title: { tr: "", en: "" },
    attempt: { tr: "", en: "" },
    call: { from: RUN.solver as Addr, address: ADDRESSES.gordion, abi: gordionAbi, functionName: "settle", args: [CLUSTER_ID, OPEN_ROUND, plan.legs] },
  });
  return { outstanding, arastaBudget, credit: line as bigint, plan, outcome };
}
