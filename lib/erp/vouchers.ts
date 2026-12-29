import type { ErpData } from "../types";
import type { Rec, Row } from "./types";
import { getRec, recs } from "./ledger";

// Documents shown as a Tally-style voucher on screen and printed as a proper document with the logo.

export interface VoucherKind {
  /** the voucher-type badge on screen */
  type: string;
  /** who the document is with */
  party: "customer" | "supplier";
  /** heading on the printed copy */
  print: string;
  /** caption of the party box on the printed copy */
  partyCap: string;
}

export const VOUCHERS: Record<string, VoucherKind> = {
  "sales-invoice": { type: "Sales", party: "customer", print: "TAX INVOICE", partyCap: "Bill to" },
  "pos-invoice": { type: "POS Sales", party: "customer", print: "TAX INVOICE", partyCap: "Bill to" },
  quotation: { type: "Quotation", party: "customer", print: "QUOTATION", partyCap: "Quotation for" },
  "delivery-note": {
    type: "Delivery Note",
    party: "customer",
    print: "DELIVERY NOTE",
    partyCap: "Deliver to",
  },
  "supplier-quotation": {
    type: "Supplier Quotation",
    party: "supplier",
    print: "SUPPLIER QUOTATION",
    partyCap: "Supplier",
  },
  "purchase-receipt": {
    type: "Receipt Note",
    party: "supplier",
    print: "GOODS RECEIPT NOTE",
    partyCap: "Received from",
  },
};

/** Tally's names for a few header fields; anything else keeps its own label */
export const VOUCHER_LABELS: Record<string, string> = {
  customer: "Party A/c name",
  supplier: "Party A/c name",
  priceList: "Sales ledger",
  taxTemplate: "Tax ledger",
};

/** the free-text box at the foot of the voucher */
export const NARRATION_KEYS = ["remarks", "terms"];

/**
 * Where a document happens: the store (name, city, address, phone) for store counters and
 * store stock locations, otherwise the warehouse the goods leave from or arrive in.
 */
export function docLocation(d: ErpData, r: Rec): { name: string; address?: string; phone?: string } | null {
  const store = (s: Rec | undefined) =>
    s
      ? {
          name: `${s.storeName ?? s.name}${s.city ? `, ${s.city}` : ""}`,
          address: (s.address as string) || undefined,
          phone: (s.phone as string) || undefined,
        }
      : null;
  const prof = r.posProfile ? recs(d, "pos-profile").find((p) => p.name === r.posProfile) : undefined;
  if (prof?.storeId) return store(getRec(d, "store", prof.storeId));
  const wh = (prof?.warehouse as string) || (r.rows ?? []).find((x: Row) => x.warehouse)?.warehouse;
  if (!wh) return null;
  const byWh = recs(d, "store").find((s) => s.warehouse === wh);
  if (byWh) return store(byWh);
  const w = getRec(d, "warehouse", wh);
  return {
    name: (w?.warehouseName as string) ?? wh,
    address: d.settings.firmAddress?.split("\n").join(", "),
  };
}
