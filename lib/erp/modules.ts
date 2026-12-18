import type { Role } from "../types";
import { DOCTYPES } from "./doctypes";
import { REPORTS } from "./reports";

export interface ModLink {
  label: string;
  href: string; // relative to the portal
  roles: Role[];
  kind: "doc" | "report" | "page" | "hub";
  /** a hub: one menu entry that opens a page with these as tabs across the top */
  tabs?: ModLink[];
}
export interface ModGroup {
  title: string;
  links: ModLink[];
}
export interface ModuleDef {
  key: string;
  label: string;
  color: string;
  blurb: string;
  groups: ModGroup[];
}

export const doc = (key: string, label?: string): ModLink => ({
  label: label ?? DOCTYPES[key].plural,
  href: `app/${key}`,
  roles: DOCTYPES[key].view,
  kind: "doc",
});
export const rep = (key: string, label?: string): ModLink => ({
  label: label ?? REPORTS[key].label,
  href: `report/${key}`,
  roles: REPORTS[key].roles,
  kind: "report",
});
export const page = (label: string, href: string, roles: Role[]): ModLink => ({
  label,
  href,
  roles,
  kind: "page",
});
/** several related screens behind one menu entry; switch between them with tabs */
export const hub = (label: string, tabs: ModLink[]): ModLink => ({
  label,
  href: tabs[0].href,
  roles: [...new Set(tabs.flatMap((t) => t.roles))],
  kind: "hub",
  tabs,
});

// Each module lists its screens directly (no menus inside menus): hover a module and click the screen.
export const MODULES: ModuleDef[] = [
  {
    key: "selling",
    label: "Selling",
    color: "#2563eb",
    blurb: "Customers, quotations, invoices, deliveries and the shop counter (POS)",
    groups: [
      {
        title: "Sell",
        links: [
          page("Point of Sale", "pos", ["admin", "sales"]),
          doc("sales-invoice"),
          doc("customer"),
          doc("quotation"),
          doc("delivery-note"),
          page("Loyalty & rewards", "loyalty", ["admin", "sales", "store", "executive"]),
        ],
      },
      {
        title: "Prices & counter",
        links: [
          doc("price-list"),
          doc("scheme", "Offers"),
          doc("pos-invoice", "Counter bills"),
          doc("pos-closing-entry", "Shift closings"),
          doc("pos-profile", "Counter setup"),
        ],
      },
      {
        title: "Reports",
        links: [
          page("Sales trends", "trends", ["admin", "executive"]),
          page("Basket & bill", "basket", ["admin", "executive"]),
          rep("sales-register"),
          rep("accounts-receivable", "Who owes us"),
          page("Credit control", "credit", ["admin", "executive"]),
        ],
      },
    ],
  },
  {
    key: "buying",
    label: "Buying",
    color: "#0891b2",
    blurb: "Requests, supplier quotes, purchase orders and goods received",
    groups: [
      {
        title: "Buy",
        links: [
          page("Buy stock", "reorder", ["admin"]),
          page("Best time to buy", "buy-timing", ["admin"]),
          page("Purchase orders", "purchase-orders", ["admin"]),
          page("PO approvals", "po-approvals", ["admin"]),
          doc("purchase-receipt", "Goods received"),
          doc("supplier-quotation", "Supplier quotes"),
        ],
      },
      {
        title: "Suppliers & items",
        links: [
          page("Suppliers", "suppliers", ["admin"]),
          doc("item"),
          page("Categories", "categories", ["admin"]),
        ],
      },
      {
        title: "Reports",
        links: [rep("purchase-register"), rep("accounts-payable", "What we owe"), rep("po-tracking")],
      },
    ],
  },
  {
    key: "stock",
    label: "Stock",
    color: "#0d9488",
    blurb: "Stock entries, deliveries, picking, packing, serials, batches and stock reports",
    groups: [
      {
        title: "Move stock",
        links: [
          page("Stores & dispatch", "stores", ["admin"]),
          doc("stock-entry", "Stock moves"),
          doc("pick-list", "Picking lists"),
          doc("delivery-note"),
          doc("stock-reconciliation", "Stock corrections"),
        ],
      },
      {
        title: "Setup",
        links: [doc("warehouse"), doc("batch"), doc("serial-no")],
      },
      {
        title: "Reports",
        links: [
          rep("stock-balance", "Stock on hand"),
          rep("stock-ledger", "Stock movements"),
          page("Ageing & dead stock", "stock-ageing", ["admin", "executive"]),
        ],
      },
    ],
  },
  {
    key: "accounting",
    label: "Accounting",
    color: "#1e40af",
    blurb: "Invoices, payments, journal entries, banking, tax and budgets",
    groups: [
      {
        title: "Money in & out",
        links: [
          doc("payment-entry", "Payments"),
          doc("journal-entry", "Journal entries"),
          page("Bank reconciliation", "banking", ["admin"]),
          doc("budget"),
        ],
      },
      {
        title: "Statements",
        links: [
          rep("profit-and-loss"),
          rep("balance-sheet"),
          rep("cash-flow"),
          rep("general-ledger"),
          rep("tax-summary"),
        ],
      },
      {
        title: "Setup",
        links: [
          page("Chart of accounts", "accounting/chart", ["admin"]),
          doc("bank-account"),
          doc("tax-template"),
        ],
      },
    ],
  },
];

/** everything the old menus reached, for search (Ctrl+K) and the module pages: nothing is lost */
export const MORE_LINKS: Record<string, ModLink[]> = {
  selling: [
    doc("item"),
    doc("item-group"),
    doc("pos-opening-entry", "Shift openings"),
    page("Cash flow forecast", "cash-forecast", ["admin", "executive"]),
    rep("sales-analytics"),
    rep("pos-register", "Counter (POS) sales"),
    rep("profitability"),
  ],
  buying: [
    doc("material-request", "Purchase requests"),
    rep("supplier-quotation-comparison"),
    doc("item-group"),
    doc("price-list"),
    rep("purchase-analytics"),
  ],
  stock: [
    doc("store-transfer"),
    doc("store"),
    rep("store-transfers"),
    doc("landed-cost-voucher"),
    doc("packing-slip"),
    rep("stock-projected-qty"),
    rep("stock-analytics"),
    rep("stock-ageing", "Ageing by warehouse"),
  ],
  accounting: [
    doc("sales-invoice"),
    doc("bank-transaction"),
    page("Accounts overview", "accounts", ["admin"]),
    doc("cost-center"),
    rep("budget-variance"),
    page("Cash flow forecast", "cash-forecast", ["admin", "executive"]),
    rep("consolidated", "Consolidated Statement"),
    rep("profitability"),
    rep("trial-balance"),
    rep("trial-balance-party"),
    rep("accounts-receivable"),
    rep("accounts-payable"),
  ],
};

/** the hub a link belongs to, and its tabs the role may see */
export function visibleLink(l: ModLink, role: Role): ModLink | null {
  if (!l.tabs) return l.roles.includes(role) ? l : null;
  const tabs = l.tabs.filter((t) => t.roles.includes(role));
  if (!tabs.length) return null;
  if (tabs.length === 1) return tabs[0];
  return { ...l, href: tabs[0].href, tabs };
}

export const visibleGroups = (m: ModuleDef, role: Role) =>
  m.groups
    .map((g) => ({ ...g, links: g.links.map((l) => visibleLink(l, role)).filter(Boolean) as ModLink[] }))
    .filter((g) => g.links.length);

/** the executive portal: headline reports only */
export const EXECUTIVE_LINKS: ModGroup[] = [
  {
    title: "Financial statements",
    links: [
      rep("profit-and-loss"),
      rep("balance-sheet"),
      rep("cash-flow"),
      rep("consolidated", "Consolidated Statement"),
      rep("profitability"),
      rep("budget-variance"),
    ],
  },
  {
    title: "Management reports",
    links: [
      rep("store-performance"),
      rep("category-performance"),
      rep("sales-team", "Sales team & commission"),
      rep("customer-behaviour"),
      rep("po-tracking", "Purchase order tracking"),
    ],
  },
  {
    title: "Sales & purchasing",
    links: [
      rep("sales-analytics"),
      rep("sales-register"),
      rep("pos-register", "Counter (POS) sales"),
      rep("purchase-analytics"),
      rep("purchase-register"),
      rep("accounts-receivable"),
      rep("accounts-payable"),
    ],
  },
  {
    title: "Stock & tax",
    links: [
      rep("stock-balance"),
      rep("stock-ageing"),
      rep("stock-analytics"),
      rep("store-transfers"),
      rep("tax-summary"),
    ],
  },
];

export function executiveAllowed(path: string) {
  // path is everything after /executive
  if (
    ["", "/", "/trends", "/basket", "/credit", "/stock-ageing", "/cash-forecast", "/loyalty"].includes(path)
  )
    return true;
  if (/^\/loyalty\/[\w-]+$/.test(path)) return true;
  if (path === "/stores" || /^\/stores\/(transfer\/)?[\w-]+$/.test(path)) return !path.endsWith("/new");
  if (/^\/stores\/[\w-]+\/(sales|stock|count|accounts)$/.test(path)) return true;
  const m = path.match(/^\/report\/([\w-]+)/);
  if (m)
    return EXECUTIVE_LINKS.some((g) =>
      g.links.some((l) => (l.tabs ?? [l]).some((t) => t.href === `report/${m[1]}`)),
    );
  return false;
}

/** store managers: their dashboard, the POS, and their own store's pages */
/** documents a sales person may open (selling only; no counter, stock, buying or accounts) */
export const SALES_DOCS = [
  "sales-invoice",
  "customer",
  "quotation",
  "delivery-note",
  "price-list",
  "scheme",
  "pos-invoice",
];
/** reports a sales person may open */
export const SALES_REPORTS = ["sales-register", "accounts-receivable"];

/** the pages a sales person may open (path is everything after /sales) */
export function salesAllowed(path: string) {
  if (
    [
      "",
      "/",
      "/order",
      "/pos",
      "/my-orders",
      "/customers",
      "/products",
      "/loyalty",
      "/performance",
      "/tasks",
      "/m/selling",
    ].includes(path)
  )
    return true;
  // a member's page (not the head-office loyalty pages)
  if (/^\/loyalty\/[\w-]+$/.test(path))
    return !/^\/loyalty\/(insights|campaigns|auto|referrals|program)$/.test(path);
  const doc = path.match(/^\/app\/([\w-]+)/);
  if (doc) return SALES_DOCS.includes(doc[1]);
  const rep = path.match(/^\/report\/([\w-]+)/);
  if (rep) return SALES_REPORTS.includes(rep[1]);
  return false;
}

export function storeAllowed(path: string, storeId?: string) {
  if (
    path === "" ||
    path === "/" ||
    path === "/pos" ||
    path === "/loyalty" ||
    /^\/loyalty\/[\w-]+$/.test(path)
  )
    return true;
  if (path === "/stores/new" || path === "/stores/transfers" || path.startsWith("/stores/transfer/"))
    return true;
  return !!storeId && (path === `/stores/${storeId}` || path.startsWith(`/stores/${storeId}/`));
}
