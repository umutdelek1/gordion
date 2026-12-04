// UBL-TR e-invoice import: reads a Turkish e-invoice (UBL 2.1, TR1.2 customisation) in the browser and turns it into
// the arguments of Gordion's createInvoice, then asks the live contract (eth_call, nothing signed) whether it would
// accept it. Parsing uses the browser's DOMParser and matches elements by local name, so namespace prefixes do not
// matter.
import { keccak256, toBytes, type Hex, type PublicClient } from "viem";
import { gordionAbi } from "./abi";
import { runScenario, type Outcome } from "./attacks";
import { RUN } from "./audit";
import { FIRMS, type FirmKey } from "./demo";
import { ADDRESSES } from "./format";

export interface EInvoice {
  number: string;
  uuid?: string;
  profile?: string;
  type?: string;
  issueDate?: string;
  dueDate?: string;
  currency: string;
  amount: string;
  seller: { name: string; vkn?: string };
  buyer: { name: string; vkn?: string };
}

export interface Mapped {
  invoice: EInvoice;
  problems: { tr: string; en: string }[];
  seller?: FirmKey;
  debtor?: FirmKey;
  /** Token units (6 decimals). */
  units?: bigint;
  dueTs?: bigint;
  numberHash?: Hex;
  invoiceId?: Hex;
  outcome?: Outcome;
}

const kids = (el: Element, name: string) => Array.from(el.children).filter((c) => c.localName === name);
const kid = (el: Element | undefined, name: string) => (el ? kids(el, name)[0] : undefined);
const path = (el: Element | undefined, ...names: string[]) => names.reduce<Element | undefined>((e, n) => kid(e, n), el);
const text = (el: Element | undefined) => el?.textContent?.trim() || undefined;

function party(root: Element, role: string) {
  const p = path(root, role, "Party");
  const ids = p ? kids(p, "PartyIdentification").map((pi) => kid(pi, "ID")).filter(Boolean) as Element[] : [];
  const vkn = ids.find((i) => /^(VKN|TCKN)$/.test(i.getAttribute("schemeID") ?? ""));
  const name = text(path(p, "PartyName", "Name")) ?? [text(path(p, "Person", "FirstName")), text(path(p, "Person", "FamilyName"))].filter(Boolean).join(" ");
  return { name: name ?? "", vkn: text(vkn) };
}

/** Parses a UBL-TR invoice. Throws with a readable message when the file is not one. */
export function parseUblTr(xml: string): EInvoice {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) throw new Error("not well-formed XML");
  const root = doc.documentElement;
  if (root.localName !== "Invoice") throw new Error(`root element is <${root.localName}>, not a UBL <Invoice>`);
  const number = text(kid(root, "ID"));
  if (!number) throw new Error("no invoice number (cbc:ID)");
  const total = path(root, "LegalMonetaryTotal", "PayableAmount");
  const amount = text(total);
  if (!amount) throw new Error("no payable amount (cac:LegalMonetaryTotal/cbc:PayableAmount)");
  return {
    number,
    uuid: text(kid(root, "UUID")),
    profile: text(kid(root, "ProfileID")),
    type: text(kid(root, "InvoiceTypeCode")),
    issueDate: text(kid(root, "IssueDate")),
    dueDate: text(path(root, "PaymentMeans", "PaymentDueDate")) ?? text(path(root, "PaymentTerms", "PaymentDueDate")),
    currency: total?.getAttribute("currencyID") ?? text(kid(root, "DocumentCurrencyCode")) ?? "",
    amount,
    seller: party(root, "AccountingSupplierParty"),
    buyer: party(root, "AccountingCustomerParty"),
  };
}

const norm = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
const firmByName = (name: string) => FIRMS.find((f) => norm(f.name) === norm(name))?.key;

/** "12000.00" → token units, only for whole cents. */
function toUnits(amount: string): bigint | undefined {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
  if (!m) return undefined;
  return BigInt(m[1]!) * 1_000_000n + BigInt((m[2] ?? "").padEnd(2, "0")) * 10_000n;
}

/** Maps an e-invoice onto the demo cluster and simulates its registration by the seller's ops key. */
export async function importToGordion(client: PublicClient, invoice: EInvoice): Promise<Mapped> {
  const out: Mapped = { invoice, problems: [] };
  if (invoice.currency !== "EUR")
    out.problems.push({
      tr: `para birimi ${invoice.currency || "yok"}: demo küme euro (tEUR) ile takas eder`,
      en: `currency ${invoice.currency || "missing"}: the demo cluster settles in euros (tEUR)`,
    });
  out.units = toUnits(invoice.amount);
  if (out.units === undefined) out.problems.push({ tr: `${invoice.amount} tutarı tam kuruş değil`, en: `amount ${invoice.amount} is not a whole number of cents` });
  out.seller = firmByName(invoice.seller.name);
  out.debtor = firmByName(invoice.buyer.name);
  if (!out.seller) out.problems.push({ tr: `satıcı "${invoice.seller.name}" demo kümenin üyesi değil`, en: `seller "${invoice.seller.name}" is not a member of the demo cluster` });
  if (!out.debtor) out.problems.push({ tr: `alıcı "${invoice.buyer.name}" demo kümenin üyesi değil`, en: `buyer "${invoice.buyer.name}" is not a member of the demo cluster` });
  if (invoice.dueDate) {
    const t = Date.parse(`${invoice.dueDate}T00:00:00Z`);
    if (Number.isNaN(t)) out.problems.push({ tr: `vade ${invoice.dueDate} bir tarih değil`, en: `due date ${invoice.dueDate} is not a date` });
    else out.dueTs = BigInt(Math.floor(t / 1000));
  } else out.problems.push({ tr: "vade tarihi yok (cac:PaymentMeans/cbc:PaymentDueDate)", en: "no payment due date (cac:PaymentMeans/cbc:PaymentDueDate)" });
  out.numberHash = keccak256(toBytes(invoice.number.trim().toUpperCase()));
  if (out.problems.length > 0 || !out.seller || !out.debtor || out.units === undefined || out.dueTs === undefined) return out;

  const firms = RUN.firms as unknown as Record<FirmKey, { admin: Hex; ops: Hex }>;
  const clusterId = BigInt(RUN.clusterId);
  out.invoiceId = (await client.readContract({
    address: ADDRESSES.gordion,
    abi: gordionAbi,
    functionName: "invoiceId",
    args: [clusterId, firms[out.seller].admin, out.numberHash],
  })) as Hex;
  out.outcome = await runScenario(client, {
    key: "ubl",
    title: { tr: "", en: "" },
    attempt: { tr: "", en: "" },
    call: {
      from: firms[out.seller].ops,
      address: ADDRESSES.gordion,
      abi: gordionAbi,
      functionName: "createInvoice",
      args: [clusterId, firms[out.seller].admin, firms[out.debtor].admin, out.numberHash, out.units, out.dueTs],
    },
  });
  return out;
}

export const SAMPLES = [
  { file: "/samples/e-fatura-yeni.xml", label: { tr: "Örnek 1: yeni fatura", en: "Sample 1: a new invoice" } },
  { file: "/samples/e-fatura-mukerrer.xml", label: { tr: "Örnek 2: zincirde zaten kayıtlı numara", en: "Sample 2: a number already on chain" } },
  { file: "/samples/e-fatura-tl.xml", label: { tr: "Örnek 3: TL faturası", en: "Sample 3: an invoice in lira" } },
];
