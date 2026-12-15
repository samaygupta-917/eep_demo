// Roles and permissions. See POWER.md for the plain-English version.
//
// Every login has a role. The role gives a starting set of permissions; the Owner can switch individual
// permissions on or off for a person, and set their limits (how big a purchase order they may approve,
// how many loyalty points they may add by hand, how much discount they may give).
//
// Head-office staff (Owner, Purchasing, Warehouse, Accounts, Marketing) share the head-office workspace;
// what each of them sees and can do there follows their permissions. Reps, store managers and executives
// keep their own portals.

import type { Role, User } from "./types";

export const PERMS = {
  money: {
    label: "Money dashboards",
    hint: "Sales, cash, profit and cost figures on dashboards",
    group: "Dashboards",
  },
  costs: {
    label: "Cost prices & margins",
    hint: "Cost prices, margins and supplier rates",
    group: "Dashboards",
  },
  reports: { label: "Reports", hint: "Open and export reports (read-only)", group: "Dashboards" },
  buy: {
    label: "Buying",
    hint: "Buy stock, purchase orders, suppliers, categories, best time to buy",
    group: "Buying",
  },
  "po.approve": {
    label: "Approve store purchase orders",
    hint: "Up to their purchase-order limit",
    group: "Buying",
  },
  stock: {
    label: "Warehouse & stores",
    hint: "Receive goods, pick, pack, dispatch, stock counts, store requests",
    group: "Stock",
  },
  sell: {
    label: "Selling",
    hint: "Point of Sale, invoices, customers, quotations, client orders",
    group: "Selling",
  },
  accounts: {
    label: "Accounting",
    hint: "Payments, banking, journals, tax, credit control, statements",
    group: "Accounts",
  },
  "loyalty.use": {
    label: "Loyalty: members",
    hint: "Add members, look up and use points, customer being served",
    group: "Loyalty",
  },
  "loyalty.points": {
    label: "Loyalty: points by hand",
    hint: "Add or remove points, up to their points limit",
    group: "Loyalty",
  },
  "loyalty.design": {
    label: "Loyalty: design programme",
    hint: "Edit the programme in the builder and send it for approval",
    group: "Loyalty",
  },
  "loyalty.live": {
    label: "Loyalty: approve & go live",
    hint: "Approve changes, put the programme live, pause it",
    group: "Loyalty",
  },
  team: { label: "Team", hint: "Assign tasks, sales targets and commission", group: "Admin" },
  users: {
    label: "Users & permissions",
    hint: "Create logins, change roles, permissions and limits",
    group: "Admin",
  },
  settings: { label: "Business settings", hint: "Company details, tax, approval rules", group: "Admin" },
  audit: { label: "Activity log", hint: "Who did what, and when", group: "Admin" },
} as const;
export type Perm = keyof typeof PERMS;
export const ALL_PERMS = Object.keys(PERMS) as Perm[];

export interface Limits {
  /** largest store purchase order they may approve ($) */
  poApprove: number;
  /** most loyalty points they may add or remove by hand at once */
  points: number;
  /** largest discount they may give on a till bill (%) */
  discountPct: number;
}
export const NO_LIMIT = 1e12;

export const ROLE_META: Record<
  Role,
  { label: string; short: string; blurb: string; perms: Perm[]; limits: Limits; headOffice: boolean }
> = {
  admin: {
    label: "Owner",
    short: "Owner",
    blurb:
      "Everything. Sets users, permissions, limits and prices; approves anything over other people's limits.",
    perms: ALL_PERMS,
    limits: { poApprove: NO_LIMIT, points: NO_LIMIT, discountPct: 100 },
    headOffice: true,
  },
  purchasing: {
    label: "Purchasing manager",
    short: "Purchasing",
    blurb: "Buy stock, purchase orders, suppliers and categories; approves store orders up to a limit.",
    perms: ["buy", "po.approve", "costs", "reports"],
    limits: { poApprove: 5000, points: 0, discountPct: 0 },
    headOffice: true,
  },
  warehouse: {
    label: "Warehouse staff",
    short: "Warehouse",
    blurb: "Receives goods, picks, packs and dispatches, counts stock. Doesn't see costs or create orders.",
    perms: ["stock"],
    limits: { poApprove: 0, points: 0, discountPct: 0 },
    headOffice: true,
  },
  accounts: {
    label: "Accounts",
    short: "Accounts",
    blurb: "Payments, banking, journals, tax and credit control. Can't create orders or receive stock.",
    perms: ["accounts", "money", "costs", "reports"],
    limits: { poApprove: 0, points: 0, discountPct: 0 },
    headOffice: true,
  },
  marketing: {
    label: "Marketing & loyalty",
    short: "Marketing",
    blurb: "Designs the loyalty programme (drafts go to the Owner), runs members and campaigns.",
    perms: ["loyalty.use", "loyalty.points", "loyalty.design", "reports"],
    limits: { poApprove: 0, points: 500, discountPct: 0 },
    headOffice: true,
  },
  sales: {
    label: "Sales person",
    short: "Sales person",
    blurb:
      "Serves and bills customers at the counter, adds new customers, takes client orders, follows up their customers and dues, sees prices and stock (not costs), own target and commission. Can't change prices or credit limits.",
    perms: ["sell", "loyalty.use"],
    limits: { poApprove: 0, points: 0, discountPct: 5 },
    headOffice: false,
  },
  store: {
    label: "Store manager",
    short: "Store manager",
    blurb: "Their own store: Point of Sale, stock requests and store purchase orders, members.",
    perms: ["sell", "loyalty.use", "loyalty.points"],
    limits: { poApprove: 0, points: 100, discountPct: 10 },
    headOffice: false,
  },
  executive: {
    label: "Executive",
    short: "Executive",
    blurb: "Every dashboard and report, read-only. Changes nothing.",
    perms: ["money", "costs", "reports"],
    limits: { poApprove: 0, points: 0, discountPct: 0 },
    headOffice: false,
  },
};

export const STAFF_ROLES: Role[] = [
  "admin",
  "purchasing",
  "warehouse",
  "accounts",
  "marketing",
  "sales",
  "store",
  "executive",
];

export const isHeadOffice = (u: Pick<User, "role"> | null | undefined) =>
  !!u && ROLE_META[u.role]?.headOffice;
export const isOwner = (u: Pick<User, "role"> | null | undefined) => u?.role === "admin";
/** the portal (URL segment) a login works in */
export const portalOf = (u: Pick<User, "role">) => (isHeadOffice(u) ? "admin" : u.role);
/** for lists of allowed roles on screens and documents: head-office staff count as head office */
export const roleFor = (u: Pick<User, "role">): Role => (isHeadOffice(u) ? "admin" : u.role);

/** a person's permissions: their role's, plus any the Owner switched on, minus any switched off */
export function permsOf(u: User): Set<Perm> {
  if (u.role === "admin") return new Set(ALL_PERMS);
  const s = new Set<Perm>(ROLE_META[u.role]?.perms ?? []);
  for (const p of u.permsOn ?? []) s.add(p);
  for (const p of u.permsOff ?? []) s.delete(p);
  return s;
}
export const can = (u: User | null | undefined, p: Perm) => !!u && permsOf(u).has(p);
export const canAny = (u: User | null | undefined, ps: Perm[]) => !!u && ps.some((p) => can(u, p));

export function limitsOf(u: User): Limits {
  return { ...ROLE_META[u.role].limits, ...(u.limits ?? {}) };
}

/** which permission each ERP module needs */
export const MODULE_PERM: Record<string, Perm[]> = {
  Selling: ["sell", "accounts"],
  Buying: ["buy"],
  Stock: ["stock", "buy"],
  Items: ["buy", "stock", "sell"],
  Accounting: ["accounts"],
};
export const MODULE_KEY_PERM: Record<string, Perm[]> = {
  selling: ["sell", "accounts", "loyalty.use"],
  buying: ["buy"],
  stock: ["stock", "buy"],
  accounting: ["accounts"],
};

/**
 * Head-office pages and the permissions that open them (any one is enough). Checked for every head-office
 * login by the portal layout, so a page can't be reached by typing its address either.
 */
const ROUTES: [RegExp, Perm[]][] = [
  [/^\/(users|settings)(\/|$)/, ["users"]],
  [/^\/activity(\/|$)/, ["audit"]],
  [/^\/performance(\/|$)/, ["team"]],
  [/^\/(reorder|purchase-orders|suppliers|categories|buy-timing)(\/|$)/, ["buy"]],
  [/^\/po-approvals(\/|$)/, ["po.approve"]],
  [/^\/(warehouse|w|count|scan|stores|stock-ageing|handover)(\/|$)/, ["stock", "buy"]],
  [/^\/(pos|order)(\/|$)/, ["sell"]],
  [/^\/serving(\/|$)/, ["loyalty.use", "sell"]],
  [/^\/loyalty\/program(\/|$)/, ["loyalty.design", "loyalty.live"]],
  // campaigns, insights, auto campaigns, feedback, referrals: marketing and the Owner (accounts can look)
  [
    /^\/loyalty\/(campaigns|insights|auto|feedback|referrals)(\/|$)/,
    ["loyalty.design", "loyalty.live", "money"],
  ],
  [/^\/loyalty(\/|$)/, ["loyalty.use", "loyalty.design", "money"]],
  [/^\/(credit|banking|accounts|accounting)(\/|$)/, ["accounts"]],
  [/^\/(executive|trends|cash-forecast)(\/|$)/, ["money"]],
  [/^\/todo(\/|$)/, ["buy", "stock", "accounts", "po.approve"]],
  [/^\/approvals(\/|$)/, ["stock", "buy"]],
  [/^\/tasks(\/|$)/, ["team", "stock", "buy", "accounts", "loyalty.design"]],
  [/^\/report\//, ["reports", "accounts", "buy", "stock", "sell"]],
  [/^\/reports(\/|$)/, ["reports", "stock", "buy"]],
  // documents and module pages check their own module below
];

/** which permissions open a report, by the module it belongs to (financial statements need money or accounts) */
const REPORT_MODULE_PERM: Record<string, Perm[]> = {
  Accounting: ["accounts", "money"],
  Stock: ["stock", "buy", "reports"],
  Buying: ["buy", "reports"],
  Selling: ["sell", "accounts", "money", "reports"],
};
// filled in by lib/erp/reports.ts (kept as a hook so this file doesn't import the report engine)
let reportModule: (key: string) => string | undefined = () => undefined;
export const registerReportModules = (fn: (key: string) => string | undefined) => {
  reportModule = fn;
};

/** the permissions that open this page (any one is enough); empty = open to every head-office login */
export function routeNeeds(rest: string): Perm[] {
  const mod = rest.match(/^\/m\/([^/?#]+)/);
  if (mod) return MODULE_KEY_PERM[mod[1]] ?? [];
  const rep = rest.match(/^\/report\/([^/?#]+)/);
  if (rep) {
    const m = reportModule(rep[1]);
    if (m && REPORT_MODULE_PERM[m]) return REPORT_MODULE_PERM[m];
  }
  return ROUTES.find(([re]) => re.test(rest))?.[1] ?? [];
}

/** may this head-office login open this page? (path after /admin) */
export function routeAllowed(u: User, rest: string): boolean {
  if (u.role === "admin") return true;
  const needs = routeNeeds(rest);
  return !needs.length || canAny(u, needs);
}

/** may this login open a document type of this module? */
export const canModule = (u: User, module: string) =>
  !isHeadOffice(u) || u.role === "admin" || canAny(u, MODULE_PERM[module] ?? []);
