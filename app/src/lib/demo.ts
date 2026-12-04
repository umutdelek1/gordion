// The sandbox's demo cluster: a fictional textile supply chain in Türkiye. Every company, amount and date is a
// simulation on a test token (tEUR); the chain records are real Fuji transactions.

export type FirmKey = "anka" | "bursa" | "ege" | "marmara" | "lale" | "kervan";

export interface DemoFirm {
  key: FirmKey;
  name: string;
  city: string;
  /** What the firm does, in Turkish and English. */
  role: { tr: string; en: string };
}

export const FIRMS: DemoFirm[] = [
  { key: "anka", name: "Anka İplik", city: "Bursa", role: { tr: "İplik", en: "Yarn" } },
  { key: "bursa", name: "Bursa Dokuma", city: "Bursa", role: { tr: "Dokuma", en: "Weaving" } },
  { key: "ege", name: "Ege Boya", city: "Denizli", role: { tr: "Boyahane", en: "Dye house" } },
  { key: "marmara", name: "Marmara Konfeksiyon", city: "İstanbul", role: { tr: "Konfeksiyon", en: "Garments" } },
  { key: "lale", name: "Lale Ambalaj", city: "Kocaeli", role: { tr: "Ambalaj", en: "Packaging" } },
  { key: "kervan", name: "Kervan Mağazaları", city: "İstanbul", role: { tr: "Perakende", en: "Retail" } },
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
  { number: "ANK-2026-1184", debtor: "bursa", seller: "anka", eur: 42_000, daysOverdue: 35, item: { tr: "Pamuk ipliği", en: "Cotton yarn" } },
  { number: "EGE-2026-0731", debtor: "bursa", seller: "ege", eur: 18_000, daysOverdue: 20, item: { tr: "Kumaş boyama", en: "Fabric dyeing" } },
  { number: "BRS-2026-2207", debtor: "marmara", seller: "bursa", eur: 56_000, daysOverdue: 28, item: { tr: "Ham kumaş", en: "Greige fabric" } },
  { number: "EGE-2026-0758", debtor: "marmara", seller: "ege", eur: 9_500, daysOverdue: 15, item: { tr: "Parça boya", en: "Garment dyeing" } },
  { number: "MRM-2026-4410", debtor: "kervan", seller: "marmara", eur: 74_000, daysOverdue: 10, item: { tr: "Sezon siparişi", en: "Season order" } },
  { number: "LAL-2026-0392", debtor: "anka", seller: "lale", eur: 6_500, daysOverdue: 22, item: { tr: "Bobin ambalajı", en: "Cone packaging" } },
  { number: "LAL-2026-0405", debtor: "marmara", seller: "lale", eur: 8_000, daysOverdue: 12, item: { tr: "Koli ve etiket", en: "Boxes and labels" } },
  { number: "MRM-2026-4388", debtor: "lale", seller: "marmara", eur: 3_200, daysOverdue: 30, item: { tr: "İş kıyafeti", en: "Workwear" } },
  { number: "BRS-2026-2190", debtor: "ege", seller: "bursa", eur: 5_400, daysOverdue: 25, item: { tr: "Numune kumaş", en: "Fabric samples" } },
  { number: "ANK-2026-1201", debtor: "lale", seller: "anka", eur: 2_800, daysOverdue: 18, item: { tr: "Kayış ipliği", en: "Strap yarn" } },
  { number: "EGE-2026-0766", debtor: "anka", seller: "ege", eur: 4_600, daysOverdue: 16, item: { tr: "İplik boyama", en: "Yarn dyeing" } },
];

/** Cluster settings the sandbox creates (same rules as the contract). */
export const CLUSTER = {
  eligibilityDelay: 15,
  ltvBps: 5_000,
  feeBps: 50,
  creditCapEur: 100_000,
  agreement: "Gordion çerçeve mahsup sözleşmesi v1 / Gordion framework set-off agreement v1",
};

/** Round 2: the retailer brings part of what it owes; the rest of the chain closes on Pim credit. */
export const ROUND2_BUDGETS: Partial<Record<FirmKey, number>> = { kervan: 30_000 };

/** Round 3: the retailer pays the rest; Marmara's payout repays its Pim loan first. */
export const ROUND3_BUDGETS: Partial<Record<FirmKey, number>> = { kervan: 44_000 };
