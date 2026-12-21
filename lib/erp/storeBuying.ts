// Central buying for the supermarkets.
//
//  1. Head office sets the range: which products each category carries (approved). Products nobody
//     has decided on yet are left out of store orders.
//  2. A product can come from several suppliers, each with a negotiated price and case size under that
//     supplier's terms (lead time, payment days, minimum order, volume discount). Head office can block
//     a supplier for a product (say, quality complaints): stores then buy it from the cheapest supplier
//     that isn't blocked.
//  3. Each store gets a suggested order worked out from its own sales and stock. The store manager
//     only checks it (stock on the system is not always right), changes what's needed and sends it.
//  4. Everything stores send waits at head office, grouped by supplier.
//  5. The purchasing team approves one combined order per supplier at the negotiated terms. That makes
//     one purchase order per store (so each store receives its own delivery), all under one number.

import { isoDate } from "@/lib/utils";
import { can } from "../perms";
import { logAudit } from "../audit";
import type { ErpData, PurchaseOrder, Section, User } from "../types";
import type { Rec } from "./types";
import { getRec, isoAdd, recs, round2 } from "./ledger";
import { DEMAND_DAYS, categoryOf, categoryRule, demandByItem, dynamicLevels } from "./categories";
import { lastPrice, usualSupplier } from "./reorder";
import { storeStock, stores } from "./stores";

const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => isoDate();

/* ---------------- types ---------------- */

export type RangeStatus = "approved" | "undecided";

export interface RangeEntry {
  status: "approved";
  by: string;
  on: string;
  reason?: string;
}

/** a supplier head office doesn't want a product bought from */
export interface SupplierBlock {
  by: string;
  on: string;
  reason: string;
}

export interface ItemDeal {
  /** negotiated price for one unit */
  price: number;
  /** units in a case: stores order in whole cases */
  pack: number;
}

export interface SupplierTerms {
  /** days from order to delivery */
  leadDays: number;
  /** days to pay */
  payDays: number;
  /** the supplier won't deliver an order under this value */
  minOrder: number;
  /** % off the whole order once it reaches `discountOver` */
  discountPct: number;
  discountOver: number;
  /** last day these terms hold */
  validUntil: string;
  notes: string;
  /** negotiated price and case size per product (item code) */
  items: Record<string, ItemDeal>;
}

export interface StoreOrderLine {
  code: string;
  name: string;
  supplierId: string;
  /** what the system suggested, and what the store asked for */
  suggested: number;
  qty: number;
  price: number;
  pack: number;
  /** stock on the system when the order was made, and what the manager counted if it was wrong */
  systemStock: number;
  counted?: number;
  status: "waiting" | "ordered" | "dropped";
  /** what head office ordered (it can change the quantity) */
  orderedQty?: number;
  poNo?: string;
  groupNo?: string;
  reason?: string;
}

export interface StoreOrder {
  id: string;
  no: string;
  storeId: string;
  createdOn: string;
  createdBy: string;
  note: string;
  status: "waiting" | "ordered" | "part ordered" | "dropped" | "cancelled";
  lines: StoreOrderLine[];
}

export interface SupplierOrder {
  id: string;
  no: string;
  supplierId: string;
  createdOn: string;
  approvedBy: string;
  expectedOn: string;
  payDays: number;
  gross: number;
  discountPct: number;
  discount: number;
  net: number;
  /** per-store purchase orders made from it */
  poNos: string[];
  lines: {
    code: string;
    name: string;
    qty: number;
    price: number;
    stores: { storeId: string; qty: number }[];
  }[];
}

/* ---------------- range ---------------- */

export const rangeOf = (d: ErpData, code: string): RangeStatus =>
  d.range?.[code]?.status === "approved" ? "approved" : "undecided";

export function setRange(
  d: ErpData,
  u: User,
  codes: string[],
  status: RangeStatus,
  reason?: string,
): string | null {
  if (!can(u, "buy")) return "Only head office buying can change the range";
  d.range ??= {};
  for (const c of codes) {
    if (status === "undecided") delete d.range[c];
    else
      d.range[c] = { status, by: u.name, on: today(), ...(reason?.trim() ? { reason: reason.trim() } : {}) };
  }
  const names = codes.map((c) => getRec(d, "item", c)?.itemName ?? c);
  logAudit(
    d,
    u,
    "Buying",
    status === "approved" ? "Approved for the range" : "Range cleared",
    names.length > 2 ? `${names.length} products` : names.join(", "),
    reason?.trim() || "",
  );
  return null;
}

/* ---------------- supplier terms ---------------- */

export function termsOf(d: ErpData, supplierId: string): SupplierTerms {
  const s = d.suppliers.find((x) => x.id === supplierId);
  return (
    d.supplierTerms?.[supplierId] ?? {
      leadDays: 3,
      payDays: s?.paymentTermsDays ?? 30,
      minOrder: 0,
      discountPct: 0,
      discountOver: 0,
      validUntil: "",
      notes: "",
      items: {},
    }
  );
}

export function setTerms(
  d: ErpData,
  u: User,
  supplierId: string,
  patch: Partial<SupplierTerms>,
): string | null {
  if (!can(u, "buy")) return "Only head office buying can change supplier terms";
  const t = { ...termsOf(d, supplierId), ...patch };
  if (!(t.leadDays >= 0) || !(t.payDays >= 0) || !(t.minOrder >= 0)) return "Numbers can't be negative";
  if (t.discountPct < 0 || t.discountPct > 50) return "Discount should be between 0 and 50%";
  for (const [code, x] of Object.entries(t.items))
    if (!(x.price > 0) || !(x.pack >= 1))
      return `${getRec(d, "item", code)?.itemName ?? code}: enter a price and a case size of 1 or more`;
  d.supplierTerms ??= {};
  d.supplierTerms[supplierId] = t;
  const sup = d.suppliers.find((s) => s.id === supplierId);
  logAudit(d, u, "Buying", "Changed supplier terms", sup?.name ?? supplierId, "");
  return null;
}

/* ---------------- blocking a supplier for a product ---------------- */

export const blockOf = (d: ErpData, code: string, supplierId: string): SupplierBlock | undefined =>
  d.supplierBlocks?.[code]?.[supplierId];

/** block (with a reason) or allow again (reason null) one supplier for one product */
export function setSupplierBlock(
  d: ErpData,
  u: User,
  code: string,
  supplierId: string,
  reason: string | null,
): string | null {
  if (!can(u, "buy")) return "Only head office buying can block suppliers";
  if (reason !== null && !reason.trim()) return "Say why this supplier is blocked";
  const it = getRec(d, "item", code);
  const sup = d.suppliers.find((s) => s.id === supplierId);
  if (!it || !sup) return "Product or supplier not found";
  d.supplierBlocks ??= {};
  if (reason === null) {
    delete d.supplierBlocks[code]?.[supplierId];
    if (d.supplierBlocks[code] && !Object.keys(d.supplierBlocks[code]).length) delete d.supplierBlocks[code];
  } else (d.supplierBlocks[code] ??= {})[supplierId] = { by: u.name, on: today(), reason: reason.trim() };
  logAudit(
    d,
    u,
    "Buying",
    reason === null ? "Allowed a supplier again" : "Blocked a supplier for a product",
    `${it.itemName} from ${sup.name}`,
    reason?.trim() ?? "",
  );
  return null;
}

/**
 * Every supplier a product can come from: those with an agreed price, and the one it's usually bought
 * from. Agreed prices first, cheapest first; `blocked` holds the reason where head office blocked one.
 */
export function suppliersFor(d: ErpData, code: string) {
  const out = new Map<string, { supplierId: string; price: number; pack: number; negotiated: boolean }>();
  for (const [sid, t] of Object.entries(d.supplierTerms ?? {})) {
    const x = t.items[code];
    if (x) out.set(sid, { supplierId: sid, price: x.price, pack: x.pack, negotiated: true });
  }
  const usual = usualSupplier(d, code);
  if (usual && !out.has(usual))
    out.set(usual, { supplierId: usual, price: lastPrice(d, code, usual), pack: 1, negotiated: false });
  return [...out.values()]
    .map((x) => ({
      ...x,
      name: d.suppliers.find((s) => s.id === x.supplierId)?.name ?? "Supplier",
      blocked: blockOf(d, code, x.supplierId)?.reason ?? "",
    }))
    .sort((a, b) => Number(b.negotiated) - Number(a.negotiated) || a.price - b.price);
}

/** the deal stores buy a product on: the cheapest agreed price from a supplier that isn't blocked */
export function dealFor(d: ErpData, code: string) {
  const pick = suppliersFor(d, code).find((x) => !x.blocked);
  return pick
    ? { supplierId: pick.supplierId, price: pick.price, pack: pick.pack, negotiated: pick.negotiated }
    : { supplierId: "", price: 0, pack: 1, negotiated: false };
}

/* ---------------- range page rows ---------------- */

export function rangeRows(d: ErpData) {
  const sold = new Map<string, number>();
  const stocking = new Map<string, number>();
  for (const st of stores(d)) {
    for (const [k, v] of demandByItem(d, DEMAND_DAYS, st.id)) sold.set(k, (sold.get(k) ?? 0) + v);
    for (const x of storeStock(d, st)) if (x.qty > 0) stocking.set(x.code, (stocking.get(x.code) ?? 0) + 1);
  }
  return recs(d, "item")
    .filter((it) => !it.disabled)
    .map((it) => {
      const deal = dealFor(d, it.name);
      return {
        code: it.name as string,
        name: it.itemName as string,
        category: categoryOf(it),
        section: it.section as Section,
        uom: it.uom as string,
        status: rangeOf(d, it.name),
        entry: d.range?.[it.name],
        soldInStores: Math.round(sold.get(it.name) ?? 0),
        stores: stocking.get(it.name) ?? 0,
        supplier: d.suppliers.find((s) => s.id === deal.supplierId)?.name ?? "",
        suppliers: suppliersFor(d, it.name),
        ...deal,
      };
    });
}
export type RangeRow = ReturnType<typeof rangeRows>[number];

/* ---------------- a store's suggested order ---------------- */

const toPack = (n: number, pack: number) => Math.ceil(n / pack) * pack;

/** what's already on the way to a store, or asked for and not yet ordered */
function onTheWay(d: ErpData, st: Rec) {
  const m = new Map<string, number>();
  const add = (code: string, n: number) => n > 0 && m.set(code, (m.get(code) ?? 0) + n);
  for (const p of d.purchaseOrders) {
    if (p.storeId !== st.id || !["pending", "sent", "partial"].includes(p.status)) continue;
    for (const l of p.lines) {
      const it = recs(d, "item").find((x) => x.refId === l.refId);
      if (it) add(it.name, l.qty - l.receivedQty);
    }
  }
  for (const o of d.storeOrders ?? [])
    if (o.storeId === st.id) for (const l of o.lines) if (l.status === "waiting") add(l.code, l.qty);
  return m;
}

/**
 * One row per approved product the store sells or stocks: stock, what's coming, the suggested
 * quantity in whole cases, and the deal it's bought on. `counted` replaces the system stock where the
 * manager says the system is wrong.
 */
export function storeSuggestion(d: ErpData, st: Rec, counted: Record<string, number> = {}) {
  const sold = demandByItem(d, DEMAND_DAYS, st.id);
  const stock = new Map(storeStock(d, st).map((x) => [x.code, x]));
  const coming = onTheWay(d, st);
  return (
    recs(d, "item")
      .filter((it) => !it.disabled && rangeOf(d, it.name) === "approved")
      .map((it) => {
        const code = it.name as string;
        const rule = categoryRule(d, categoryOf(it));
        const perDay = Math.max(0, (sold.get(code) ?? 0) / DEMAND_DAYS);
        const s = stock.get(code);
        const systemStock = round2(s?.qty ?? 0);
        const have = counted[code] ?? systemStock;
        const incoming = round2((s?.incoming ?? 0) + (coming.get(code) ?? 0));
        const lv = dynamicLevels(perDay, rule, s?.low ?? 0);
        const deal = dealFor(d, code);
        const need = Math.max(0, lv.target - have - incoming);
        const suggest = need > 0 && have + incoming <= lv.reorderPoint ? toPack(need, deal.pack) : 0;
        const daysLeft = perDay > 0 ? Math.floor(have / perDay) : null;
        return {
          code,
          name: it.itemName as string,
          category: categoryOf(it),
          uom: it.uom as string,
          perDay: Math.round(perDay * 10) / 10,
          systemStock,
          have,
          incoming,
          daysLeft,
          reorderPoint: lv.reorderPoint,
          suggest,
          ...deal,
        };
      })
      // a product whose suppliers are all blocked can't be ordered
      .filter((r) => r.supplierId && (r.perDay > 0 || r.systemStock > 0 || r.incoming > 0 || r.suggest > 0))
      .sort((a, b) => b.suggest - a.suggest || (a.daysLeft ?? 999) - (b.daysLeft ?? 999))
  );
}
export type SuggestRow = ReturnType<typeof storeSuggestion>[number];

/** the store manager sends the checked order to head office */
export function submitStoreOrder(
  d: ErpData,
  u: User,
  st: Rec,
  lines: { code: string; qty: number; counted?: number }[],
  note = "",
): { no: string } | { error: string } {
  if (!(u.role === "store" && u.storeId === st.id) && !can(u, "buy"))
    return { error: "You can't order for this store" };
  const rows = new Map(storeSuggestion(d, st).map((r) => [r.code, r]));
  const good = lines.filter((l) => l.qty > 0);
  if (!good.length) return { error: "Nothing to order: every quantity is 0" };
  const out: StoreOrderLine[] = [];
  for (const l of good) {
    const it = getRec(d, "item", l.code);
    if (!it) return { error: `Product ${l.code} not found` };
    if (rangeOf(d, l.code) !== "approved") return { error: `${it.itemName} isn't in the approved range` };
    const deal = dealFor(d, l.code);
    if (!deal.supplierId)
      return { error: `${it.itemName} has no supplier you're allowed to buy from. Ask head office.` };
    const r = rows.get(l.code);
    out.push({
      code: l.code,
      name: it.itemName,
      supplierId: deal.supplierId,
      suggested: r?.suggest ?? 0,
      qty: l.qty,
      price: deal.price,
      pack: deal.pack,
      systemStock: r?.systemStock ?? 0,
      ...(l.counted !== undefined && l.counted !== r?.systemStock ? { counted: l.counted } : {}),
      status: "waiting",
    });
  }
  const n = Math.max(7000, ...(d.storeOrders ?? []).map((o) => Number(o.no.split("-")[1]) || 0)) + 1;
  d.storeOrders ??= [];
  d.storeOrders.unshift({
    id: uid(),
    no: `SR-${n}`,
    storeId: st.id,
    createdOn: today(),
    createdBy: u.name,
    note: note.trim(),
    status: "waiting",
    lines: out,
  });
  logAudit(d, u, "Buying", "Sent store order", `SR-${n}`, `${st.storeName} · ${out.length} products`);
  return { no: `SR-${n}` };
}

/** the store takes back an order head office hasn't ordered yet */
export function cancelStoreOrder(d: ErpData, u: User, id: string): string | null {
  const o = d.storeOrders?.find((x) => x.id === id);
  if (!o) return "Order not found";
  if (!(u.role === "store" && u.storeId === o.storeId) && !can(u, "buy"))
    return "You can't change this order";
  if (o.lines.some((l) => l.status !== "waiting"))
    return "Head office has started ordering it, so it can't be taken back";
  o.status = "cancelled";
  for (const l of o.lines) {
    l.status = "dropped";
    l.reason = "Taken back by the store";
  }
  logAudit(d, u, "Buying", "Took back store order", o.no, "");
  return null;
}

/* ---------------- head office: combined by supplier ---------------- */

const orderStatus = (o: StoreOrder): StoreOrder["status"] => {
  if (o.status === "cancelled") return o.status;
  if (o.lines.some((l) => l.status === "waiting")) return "waiting";
  if (o.lines.every((l) => l.status === "dropped")) return "dropped";
  return o.lines.some((l) => l.status === "dropped") ? "part ordered" : "ordered";
};

/** everything stores have sent and head office hasn't ordered yet, one group per supplier */
export function consolidation(d: ErpData) {
  const groups = new Map<
    string,
    {
      supplierId: string;
      lines: Map<
        string,
        {
          code: string;
          name: string;
          uom: string;
          price: number;
          pack: number;
          negotiated: boolean;
          stores: {
            orderId: string;
            orderNo: string;
            storeId: string;
            qty: number;
            suggested: number;
            systemStock: number;
            counted?: number;
          }[];
        }
      >;
      orders: Set<string>;
      since: string;
    }
  >();
  for (const o of d.storeOrders ?? []) {
    for (const l of o.lines) {
      if (l.status !== "waiting") continue;
      const g = groups.get(l.supplierId) ?? {
        supplierId: l.supplierId,
        lines: new Map(),
        orders: new Set<string>(),
        since: o.createdOn,
      };
      const deal = termsOf(d, l.supplierId).items[l.code];
      const line = g.lines.get(l.code) ?? {
        code: l.code,
        name: l.name,
        uom: (getRec(d, "item", l.code)?.uom as string) ?? "",
        // today's negotiated price, if it changed since the store sent the order
        price: deal?.price ?? l.price,
        pack: deal?.pack ?? l.pack,
        negotiated: !!deal,
        stores: [],
      };
      line.stores.push({
        orderId: o.id,
        orderNo: o.no,
        storeId: o.storeId,
        qty: l.qty,
        suggested: l.suggested,
        systemStock: l.systemStock,
        ...(l.counted !== undefined ? { counted: l.counted } : {}),
      });
      g.lines.set(l.code, line);
      g.orders.add(o.id);
      if (o.createdOn < g.since) g.since = o.createdOn;
      groups.set(l.supplierId, g);
    }
  }
  return [...groups.values()]
    .map((g) => {
      const t = termsOf(d, g.supplierId);
      const lines = [...g.lines.values()].map((l) => ({
        ...l,
        qty: l.stores.reduce((s, x) => s + x.qty, 0),
        // this supplier was blocked for the product after the store sent it: left out on approval
        blocked: blockOf(d, l.code, g.supplierId)?.reason ?? "",
      }));
      return {
        supplierId: g.supplierId,
        supplier: d.suppliers.find((s) => s.id === g.supplierId)?.name ?? "Unknown supplier",
        terms: t,
        lines,
        stores: new Set(lines.flatMap((l) => l.stores.map((s) => s.storeId))).size,
        orders: g.orders.size,
        since: g.since,
        ...priceUp(
          t,
          lines.filter((l) => !l.blocked),
        ),
      };
    })
    .sort((a, b) => b.net - a.net);
}
export type SupplierGroup = ReturnType<typeof consolidation>[number];

/**
 * The value of a combined order, the volume discount it earns, and how much of that discount the
 * stores would have missed ordering one by one.
 */
export function priceUp(
  t: SupplierTerms,
  lines: { price: number; stores: { storeId: string; qty: number }[] }[],
) {
  const gross = round2(lines.reduce((s, l) => s + l.price * l.stores.reduce((a, x) => a + x.qty, 0), 0));
  const earns = t.discountPct > 0 && gross >= t.discountOver;
  const discount = earns ? round2((gross * t.discountPct) / 100) : 0;
  // each store on its own
  const perStore = new Map<string, number>();
  for (const l of lines)
    for (const x of l.stores) perStore.set(x.storeId, (perStore.get(x.storeId) ?? 0) + l.price * x.qty);
  let alone = 0;
  for (const v of perStore.values())
    if (t.discountPct > 0 && v >= t.discountOver) alone += (v * t.discountPct) / 100;
  const storesUnderMin = [...perStore.values()].filter((v) => v < t.minOrder).length;
  return {
    gross,
    discount,
    net: round2(gross - discount),
    belowMin: gross < t.minOrder,
    /** discount gained only because the stores' orders were combined */
    extraSaving: round2(discount - alone),
    /** stores whose own order would have been under the supplier's minimum */
    storesUnderMin,
  };
}

/** the purchasing team approves and orders (not the Owner or directors: prices are already agreed) */
export const canApproveBuying = (u: User) => can(u, "po.approve") && u.role !== "executive";

/**
 * Order everything waiting for a supplier at the negotiated terms. `qty` can change a store's
 * quantity (keyed `orderId|code`); `drop` takes lines out with a reason the store will see.
 */
export function approveSupplierOrder(
  d: ErpData,
  u: User,
  supplierId: string,
  opts: { qty?: Record<string, number>; drop?: Record<string, string> } = {},
): { no: string; poNos: string[] } | { error: string } {
  if (!canApproveBuying(u)) return { error: "Only the purchasing team can approve supplier orders" };
  const g = consolidation(d).find((x) => x.supplierId === supplierId);
  if (!g) return { error: "Nothing is waiting for this supplier" };
  for (const [k, why] of Object.entries(opts.drop ?? {}))
    if (!why.trim()) return { error: `Say why ${k.split("|")[1]} is taken out` };
  const sup = d.suppliers.find((s) => s.id === supplierId)!;
  const t = g.terms;

  // final quantities per store and product
  const keep: { line: (typeof g.lines)[number]; storeId: string; orderId: string; qty: number }[] = [];
  for (const l of g.lines)
    for (const s of l.stores) {
      const k = `${s.orderId}|${l.code}`;
      if (opts.drop?.[k] !== undefined || l.blocked) continue;
      const qty = opts.qty?.[k] ?? s.qty;
      if (!(qty >= 0)) return { error: `Check the quantity for ${l.name}` };
      if (qty > 0) keep.push({ line: l, storeId: s.storeId, orderId: s.orderId, qty });
    }
  if (!keep.length) return { error: "Every line was taken out: nothing to order" };

  const priced = priceUp(
    t,
    [...new Set(keep.map((k) => k.line.code))].map((code) => ({
      price: keep.find((k) => k.line.code === code)!.line.price,
      stores: keep.filter((k) => k.line.code === code).map((k) => ({ storeId: k.storeId, qty: k.qty })),
    })),
  );
  const factor = priced.gross ? priced.net / priced.gross : 1;
  const n = Math.max(5000, ...(d.supplierOrders ?? []).map((o) => Number(o.no.split("-")[1]) || 0)) + 1;
  const groupNo = `CO-${n}`;
  const expectedOn = isoAdd(today(), t.leadDays || 3);
  const section = (getRec(d, "item", keep[0].line.code)?.section as Section) ?? sup.sections[0];

  // one purchase order per store, so each store receives its own delivery
  const poNos: string[] = [];
  let next = Math.max(3000, ...d.purchaseOrders.map((p) => Number(p.poNo.split("-")[1]) || 0)) + 1;
  for (const storeId of [...new Set(keep.map((k) => k.storeId))]) {
    const st = recs(d, "store").find((s) => s.id === storeId);
    const mine = keep.filter((k) => k.storeId === storeId);
    const po: PurchaseOrder = {
      id: uid(),
      poNo: `PO-${next}`,
      supplierId,
      section,
      createdOn: today(),
      createdBy: u.name,
      expectedOn,
      status: "sent",
      notes: `${groupNo} for ${st?.storeName ?? "store"} · agreed terms: pay in ${t.payDays} days${t.discountPct && priced.discount ? `, ${t.discountPct}% volume discount` : ""}`,
      storeId,
      groupNo,
      decidedBy: u.name,
      decidedOn: today(),
      lines: mine.map((k) => ({
        refId: getRec(d, "item", k.line.code)!.refId,
        name: k.line.name,
        qty: k.qty,
        unitPrice: round2(k.line.price * factor),
        receivedQty: 0,
      })),
    };
    d.purchaseOrders.unshift(po);
    poNos.push(po.poNo);
    next++;
  }

  // the stores' orders: mark each line ordered or dropped
  for (const o of d.storeOrders ?? []) {
    let touched = false;
    for (const l of o.lines) {
      if (l.status !== "waiting" || l.supplierId !== supplierId) continue;
      const k = `${o.id}|${l.code}`;
      const kept = keep.find((x) => x.orderId === o.id && x.line.code === l.code);
      touched = true;
      if (kept) {
        l.status = "ordered";
        l.orderedQty = kept.qty;
        l.groupNo = groupNo;
        l.poNo = d.purchaseOrders.find((p) => p.groupNo === groupNo && p.storeId === o.storeId)?.poNo;
      } else {
        l.status = "dropped";
        const blocked = g.lines.find((x) => x.code === l.code)?.blocked;
        l.reason =
          opts.drop?.[k]?.trim() ||
          (blocked
            ? `Head office blocked ${sup.name} for it (${blocked}). It'll come in your next order from another supplier.`
            : "Set to 0 by head office");
      }
    }
    if (touched) o.status = orderStatus(o);
  }

  d.supplierOrders ??= [];
  d.supplierOrders.unshift({
    id: uid(),
    no: groupNo,
    supplierId,
    createdOn: today(),
    approvedBy: u.name,
    expectedOn,
    payDays: t.payDays,
    gross: priced.gross,
    discountPct: priced.discount ? t.discountPct : 0,
    discount: priced.discount,
    net: priced.net,
    poNos,
    lines: [...new Set(keep.map((k) => k.line.code))].map((code) => {
      const ks = keep.filter((k) => k.line.code === code);
      return {
        code,
        name: ks[0].line.name,
        qty: ks.reduce((s, k) => s + k.qty, 0),
        price: round2(ks[0].line.price * factor),
        stores: ks.map((k) => ({ storeId: k.storeId, qty: k.qty })),
      };
    }),
  });
  logAudit(
    d,
    u,
    "Buying",
    "Approved supplier order",
    groupNo,
    `${sup.name} · $${Math.round(priced.net)} · ${poNos.length} stores`,
  );
  return { no: groupNo, poNos };
}

/** head office takes one store's line out of the order, with a reason the store sees */
export function dropStoreLine(
  d: ErpData,
  u: User,
  orderId: string,
  code: string,
  reason: string,
): string | null {
  if (!canApproveBuying(u)) return "Only the purchasing team can change store orders";
  if (!reason.trim()) return "Say why, so the store knows";
  const o = d.storeOrders?.find((x) => x.id === orderId);
  const l = o?.lines.find((x) => x.code === code && x.status === "waiting");
  if (!o || !l) return "That line isn't waiting any more";
  l.status = "dropped";
  l.reason = reason.trim();
  o.status = orderStatus(o);
  logAudit(d, u, "Buying", "Took a line out of a store order", o.no, `${l.name}: ${reason.trim()}`);
  return null;
}

/** store lines waiting at head office (for badges and to-dos) */
export const waitingStoreLines = (d: ErpData) =>
  (d.storeOrders ?? []).flatMap((o) => o.lines.filter((l) => l.status === "waiting"));

/* ---------------- demo data ---------------- */

/**
 * Demo: give some products a second and third supplier with their own agreed price, and block one
 * supplier on a few of them. Also clears product-level blocks from data saved before suppliers could
 * be blocked instead.
 */
function addSupplierChoice(d: ErpData, by: string) {
  for (const [code, e] of Object.entries(d.range ?? {}))
    if ((e.status as string) !== "approved") delete d.range![code];
  d.supplierBlocks = {};
  d.supplierTerms ??= {};
  const valid = isoAdd(today(), 180);
  const termsFor = (sid: string, k: number): SupplierTerms =>
    (d.supplierTerms![sid] ??= {
      leadDays: [3, 4, 2][k % 3],
      payDays: d.suppliers.find((x) => x.id === sid)?.paymentTermsDays || 30,
      minOrder: [150, 100, 200][k % 3],
      discountPct: [3, 2.5, 4][k % 3],
      discountOver: [400, 300, 500][k % 3],
      validUntil: valid,
      notes: "Agreed at the yearly review",
      items: {},
    });
  // products sold in the stores, with the supplier they're bought from now
  const approved = recs(d, "item").filter((it) => rangeOf(d, it.name) === "approved");
  const blocks: { code: string; why: string }[] = [
    { code: "GR-1028", why: "Quality complaints from stores" },
    { code: "GR-1007", why: "Late deliveries three weeks running" },
    { code: "GR-1016", why: "Not an approved brand" },
  ];
  approved.forEach((it, k) => {
    const code = it.name as string;
    const main = suppliersFor(d, code)[0];
    if (!main) return;
    const others = d.suppliers.filter((x) => x.id !== main.supplierId && x.sections.includes(it.section));
    const extra = blocks.some((b) => b.code === code) ? 2 : k % 3 === 0 ? 1 : 0;
    for (let j = 0; j < Math.min(extra, others.length); j++) {
      const o = others[(k + j) % others.length];
      // the first alternative is a little cheaper (that's the one blocked in the demo), the next dearer
      const price = round2(main.price * (j === 0 ? 0.95 : 1.06)) || 1;
      termsFor(o.id, k + j).items[code] = { price, pack: main.pack };
    }
  });
  // block the cheapest supplier of a few products: stores then buy from the next one
  for (const b of blocks) {
    const cheapest = suppliersFor(d, b.code)
      .filter((x) => x.negotiated)
      .sort((x, y) => x.price - y.price)[0];
    if (cheapest && suppliersFor(d, b.code).length > 1)
      (d.supplierBlocks[b.code] ??= {})[cheapest.supplierId] = { by, on: today(), reason: b.why };
  }
}

/** demo: a range, negotiated terms, and five stores' orders waiting at head office (once) */
export function ensureStoreBuying(d: ErpData) {
  if (!recs(d, "store").length) return;
  if (d.range) {
    // saved before suppliers could be blocked per product
    if (!d.supplierBlocks) {
      const buyer = d.users.find((x) => x.role === "purchasing" && x.active) ?? d.users[0];
      addSupplierChoice(d, buyer?.name ?? "Head office");
    }
    return;
  }
  const buyer =
    d.users.find((x) => x.role === "purchasing" && x.active) ?? d.users.find((x) => x.role === "admin")!;
  const by = buyer?.name ?? "Head office";
  d.range = {};
  d.supplierTerms = {};
  const valid = isoAdd(today(), 180);
  const sold = new Set<string>();
  for (const st of stores(d)) for (const k of demandByItem(d, DEMAND_DAYS, st.id).keys()) sold.add(k);
  let i = 0;
  for (const it of recs(d, "item")) {
    const code = it.name as string;
    // wholesale-only lines and products no store sells are left for head office to decide
    if (!sold.has(code) || ["RM-PADDYRIC", "RM-MAIZEYEL", "RM-WHEATCWR"].includes(code)) continue;
    d.range[code] = { status: "approved", by, on: today() };
    const sid = usualSupplier(d, code);
    if (!sid) continue;
    const s = d.suppliers.find((x) => x.id === sid)!;
    const t = (d.supplierTerms[sid] ??= {
      leadDays: [2, 3, 4, 5][i % 4],
      payDays: s.paymentTermsDays || 30,
      minOrder: [100, 150, 200, 120][i % 4],
      discountPct: [3, 4, 5, 2.5][i % 4],
      discountOver: [300, 400, 500, 250][i % 4],
      validUntil: valid,
      notes: "Agreed at the yearly review",
      items: {},
    });
    i++;
    const price = round2(lastPrice(d, code, sid) * 0.96) || 1;
    const pack = /kg$/i.test(String(it.uom)) ? 25 : price > 15 ? 4 : price > 6 ? 6 : 12;
    t.items[code] = { price, pack };
  }
  addSupplierChoice(d, by);
  // five stores have checked and sent their suggested orders
  const managers = new Map(d.users.filter((x) => x.role === "store" && x.storeId).map((x) => [x.storeId, x]));
  stores(d)
    .slice(0, 5)
    .forEach((st, k) => {
      const u = managers.get(st.id) ?? buyer;
      const rows = storeSuggestion(d, st).filter((r) => r.suggest > 0 && r.supplierId);
      const pickd = (
        rows.length
          ? rows
          : storeSuggestion(d, st)
              .filter((r) => r.supplierId)
              .slice(0, 6)
      ).slice(0, 9);
      const lines = pickd.map((r, j) => ({
        code: r.code,
        qty: r.suggest || r.pack * 2,
        // one manager found the shelf emptier than the system said
        ...(k === 1 && j === 0 ? { counted: Math.max(0, Math.floor(r.systemStock / 3)) } : {}),
      }));
      if (!lines.length) return;
      const r = submitStoreOrder(d, u, st, lines, k === 0 ? "Long weekend coming up" : "");
      if ("no" in r) {
        const o = d.storeOrders!.find((x) => x.no === r.no)!;
        o.createdOn = isoAdd(today(), -(k % 2));
      }
    });
}
