// The sandbox's demo cluster: a fictional textile supply chain in Türkiye. Every company, amount and date is a
// simulation on a test token (tEUR); the chain records are real Fuji transactions.
// Each firm is named after the traditional craft word of its own step (öreke: the distaff for spinning; çözgü: the warp;
// kökboya: madder, the old Anatolian red dye; teyel: the basting stitch; bohça: the wrapping cloth; arasta: a row of
// shops in a bazaar), so the names tell the chain. They were checked against Turkish company listings to avoid real
// firms in the same trade; none carries a legal suffix, an address or a tax number.

export type FirmKey = "oreke" | "cozgu" | "kokboya" | "teyel" | "bohca" | "arasta";

export interface DemoFirm {
  key: FirmKey;
  name: string;
  city: string;
  /** What the firm does, in Turkish and English. */
  role: { tr: string; en: string };
}

export const FIRMS: DemoFirm[] = [
  { key: "oreke", name: "Öreke İplik", city: "Kahramanmaraş", role: { tr: "İplik", en: "Yarn" } },
  { key: "cozgu", name: "Çözgü Dokuma", city: "Bursa", role: { tr: "Dokuma", en: "Weaving" } },
  { key: "kokboya", name: "Kökboya Boyahanesi", city: "Denizli", role: { tr: "Boyahane", en: "Dye house" } },
  { key: "teyel", name: "Teyel Konfeksiyon", city: "İstanbul", role: { tr: "Konfeksiyon", en: "Garments" } },
  { key: "bohca", name: "Bohça Ambalaj", city: "Kocaeli", role: { tr: "Ambalaj", en: "Packaging" } },
  { key: "arasta", name: "Arasta Mağazaları", city: "İstanbul", role: { tr: "Perakende", en: "Retail" } },
];

export interface DemoInvoice {
  /** Invoice number as printed; its hash is part of the on-chain id. */
  number: string;
  /** Who owes. */
  debtor: FirmKey;
  /** Who is owed. */
  seller: FirmKey;
  /** Whole euros. */
  eur: number;
  /** Days past due when the round opens. */
  daysOverdue: number;
  /** What was sold, for the slip. */
  item: { tr: string; en: string };
}

export const INVOICES: DemoInvoice[] = [
  { number: "ORK-2026-1184", debtor: "cozgu", seller: "oreke", eur: 42_000, daysOverdue: 35, item: { tr: "Pamuk ipliği", en: "Cotton yarn" } },
  { number: "KBY-2026-0731", debtor: "cozgu", seller: "kokboya", eur: 18_000, daysOverdue: 20, item: { tr: "Kumaş boyama", en: "Fabric dyeing" } },
  { number: "CZG-2026-2207", debtor: "teyel", seller: "cozgu", eur: 56_000, daysOverdue: 28, item: { tr: "Ham kumaş", en: "Greige fabric" } },
  { number: "KBY-2026-0758", debtor: "teyel", seller: "kokboya", eur: 9_500, daysOverdue: 15, item: { tr: "Parça boya", en: "Garment dyeing" } },
  { number: "TYL-2026-4410", debtor: "arasta", seller: "teyel", eur: 74_000, daysOverdue: 10, item: { tr: "Sezon siparişi", en: "Season order" } },
  { number: "BHC-2026-0392", debtor: "oreke", seller: "bohca", eur: 6_500, daysOverdue: 22, item: { tr: "Bobin ambalajı", en: "Cone packaging" } },
  { number: "BHC-2026-0405", debtor: "teyel", seller: "bohca", eur: 8_000, daysOverdue: 12, item: { tr: "Koli ve etiket", en: "Boxes and labels" } },
  { number: "TYL-2026-4388", debtor: "bohca", seller: "teyel", eur: 3_200, daysOverdue: 30, item: { tr: "İş kıyafeti", en: "Workwear" } },
  { number: "CZG-2026-2190", debtor: "kokboya", seller: "cozgu", eur: 5_400, daysOverdue: 25, item: { tr: "Numune kumaş", en: "Fabric samples" } },
  { number: "ORK-2026-1201", debtor: "bohca", seller: "oreke", eur: 2_800, daysOverdue: 18, item: { tr: "Kayış ipliği", en: "Strap yarn" } },
  { number: "KBY-2026-0766", debtor: "oreke", seller: "kokboya", eur: 4_600, daysOverdue: 16, item: { tr: "İplik boyama", en: "Yarn dyeing" } },
];

/** Cluster settings the sandbox creates (same rules as the contract). */
/**
 * Firms whose debts back Pim credit (the contract's "rated" debtors): the anchor retailer. Invoices owed by the others
 * close in rounds like any other but are not collateral, so two members cannot borrow against invoices they wrote
 * each other.
 */
export const RATED: readonly FirmKey[] = ["arasta"];

export const CLUSTER = {
  eligibilityDelay: 15,
  ltvBps: 5_000,
  feeBps: 50,
  creditCapEur: 100_000,
  agreement: "Gordion çerçeve mahsup sözleşmesi v1 / Gordion framework set-off agreement v1",
};

/** Round 2: the retailer brings part of what it owes; the rest of the chain closes on Pim credit. */
export const ROUND2_BUDGETS: Partial<Record<FirmKey, number>> = { arasta: 30_000 };

/** Round 3: the retailer pays the rest; Teyel's payout repays its Pim loan first. */
export const ROUND3_BUDGETS: Partial<Record<FirmKey, number>> = { arasta: 44_000 };
