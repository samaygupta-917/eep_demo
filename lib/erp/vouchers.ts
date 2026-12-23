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
