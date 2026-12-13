// Purchase history analysis.
//
// Past purchases (3 years, imported from the old system in the demo) plus every purchase order raised
// in this app tell us, per item:
//  - how often it is ordered and how much at a time, and how much in each month of the year, which the
//    Buy stock list uses alongside recent sales;
//  - what it cost in each month of the year, so we know the cheapest month to buy (tomatoes in summer,
//    grain after harvest) and remind the buyer before that month comes round.

import type { ErpData } from "../types";
import { isoDate } from "../utils";
import { recs, round2 } from "./ledger";
import { categoryOf } from "./categories";
import { usualSupplier } from "./reorder";

export interface PastPurchase {
  code: string;
  date: string;
  qty: number;
  unitPrice: number;
  supplierId: string;
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
/** remind this many days before an item's cheapest month starts */
export const REMIND_DAYS = 21;
/** savings smaller than this aren't worth a reminder */
export const MIN_SAVING = 8;

/* ---------- demo history: 3 years of past purchases with seasonal prices ---------- */

// price through the year (× the item's usual cost), Jan..Dec
const PRICE_CURVES: { test: (name: string, group: string) => boolean; curve: number[] }[] = [
  {
    test: (n) => /tomato/i.test(n) && !/ketchup/i.test(n),
    curve: [1.26, 1.3, 1.24, 1.1, 0.9, 0.74, 0.78, 0.84, 0.96, 1.06, 1.16, 1.24],
  },
  {
    test: (n) => /potato|onion/i.test(n) && !/chips/i.test(n),
    curve: [1.04, 1.08, 1.12, 1.16, 1.16, 1.12, 1.02, 0.92, 0.84, 0.82, 0.88, 0.97],
  },
  {
    test: (_n, g) => /grain|pulse/i.test(g),
    curve: [1.04, 1.06, 1.08, 1.1, 1.1, 1.08, 1.03, 0.96, 0.88, 0.86, 0.9, 0.98],
  },
  {
    test: (n) => /orange juice/i.test(n),
    curve: [0.9, 0.88, 0.92, 0.98, 1.02, 1.06, 1.08, 1.08, 1.04, 1.0, 0.98, 0.94],
  },
  {
    test: (n) => /string lights|decorative/i.test(n),
    curve: [0.78, 0.8, 0.9, 0.96, 1.0, 1.02, 1.02, 1.04, 1.06, 1.14, 1.2, 1.18],
  },
  {
    test: (n) => /ceiling fan/i.test(n),
    curve: [0.88, 0.88, 0.94, 1.02, 1.1, 1.16, 1.14, 1.06, 0.98, 0.94, 0.92, 0.9],
  },
  {
    test: (n) => /solar garden/i.test(n),
    curve: [0.86, 0.86, 0.94, 1.06, 1.14, 1.14, 1.08, 1.02, 0.94, 0.9, 0.88, 0.88],
  },
  {
    test: (_n, g) => /lighting|electrical/i.test(g),
    curve: [0.92, 0.93, 0.98, 1.0, 1.02, 1.02, 1.02, 1.03, 1.02, 1.01, 1.0, 1.04],
  },
  {
    test: (_n, g) => /meat/i.test(g),
    curve: [0.95, 0.94, 0.96, 1.0, 1.05, 1.09, 1.09, 1.06, 1.0, 0.97, 0.96, 0.98],
  },
  {
    test: (_n, g) => /seafood/i.test(g),
    curve: [1.0, 0.98, 0.95, 0.93, 0.94, 0.96, 1.0, 1.02, 1.0, 1.0, 1.06, 1.14],
  },
  {
    test: (n) => /maple syrup/i.test(n),
    curve: [1.06, 1.04, 0.92, 0.86, 0.9, 0.96, 1.0, 1.02, 1.04, 1.06, 1.08, 1.08],
  },
  {
    test: (_n, g) => /dairy/i.test(g),
    curve: [0.98, 0.98, 0.99, 1.0, 1.0, 1.01, 1.02, 1.02, 1.01, 1.0, 1.0, 1.0],
  },
  { test: () => true, curve: [0.97, 0.97, 0.98, 1.0, 1.0, 1.01, 1.01, 1.01, 1.0, 1.0, 1.02, 1.03] },
];
// how much is bought through the year (× normal), Jan..Dec
const QTY_CURVES: { test: (name: string, group: string) => boolean; curve: number[] }[] = [
  {
    test: (n) => /string lights|decorative/i.test(n),
    curve: [0.4, 0.4, 0.5, 0.6, 0.6, 0.6, 0.6, 0.7, 0.9, 1.6, 2.4, 2.2],
  },
  {
    test: (n) => /fan|solar garden/i.test(n),
    curve: [0.5, 0.5, 0.7, 1.0, 1.4, 1.7, 1.7, 1.4, 1.0, 0.7, 0.5, 0.5],
  },
  {
    test: (_n, g) => /meat|vegetable/i.test(g),
    curve: [0.85, 0.85, 0.9, 0.95, 1.05, 1.15, 1.2, 1.15, 1.0, 0.95, 0.95, 1.05],
  },
  { test: () => true, curve: [0.9, 0.88, 0.95, 0.98, 1.0, 1.0, 1.0, 1.02, 1.0, 1.02, 1.08, 1.18] },
];
const EVERY: [RegExp, number][] = [
  [/vegetable/i, 7],
  [/meat|seafood|dairy|bakery/i, 10],
  [/staples|oils|snacks|beverages|sauces/i, 21],
  [/grain|pulse/i, 28],
  [/spices|household/i, 35],
  [/lighting|electrical/i, 42],
];

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export function ensureBuyHistory(d: ErpData, now = new Date()) {
  if (d.buyHistory?.length) return;
  const out: PastPurchase[] = [];
  const end = new Date(now);
  end.setDate(end.getDate() - 1);
  const start = new Date(now.getFullYear() - 3, now.getMonth(), 1);
  // keep clear of orders already in the app
  const live = new Map<string, string[]>();
  for (const p of d.purchaseOrders)
    for (const l of p.lines) {
      const it = recs(d, "item").find((i) => i.refId === l.refId);
      if (it) live.set(it.name, [...(live.get(it.name) ?? []), p.createdOn]);
    }
  for (const it of recs(d, "item")) {
    if (it.disabled) continue;
    const name = String(it.itemName),
      group = categoryOf(it);
    const r = rng(it.name);
    const pc = PRICE_CURVES.find((c) => c.test(name, group))!.curve;
    const qc = QTY_CURVES.find((c) => c.test(name, group))!.curve;
    const every = EVERY.find(([re]) => re.test(group))?.[1] ?? 21;
    const base = Number(it.valuationRate) || 5;
    const baseQty = Math.max(5, Math.round((Number(it.reorderLevel) || 10) * 1.6));
    const sup = usualSupplier(d, it.name);
    const mine = live.get(it.name) ?? [];
    const t = new Date(start.getTime() + Math.floor(r() * every) * 864e5);
    while (t < end) {
      const date = isoDate(t);
      const clash = mine.some((x) => Math.abs(new Date(x).getTime() - t.getTime()) < 4 * 864e5);
      if (!clash) {
        const m = t.getMonth();
        const qty = Math.max(1, Math.round(baseQty * qc[m] * (0.85 + r() * 0.3)));
        const unitPrice = round2(base * pc[m] * (0.97 + r() * 0.06));
        out.push({ code: it.name, date, qty, unitPrice, supplierId: sup });
      }
      t.setDate(t.getDate() + Math.max(3, Math.round(every * (0.8 + r() * 0.4))));
    }
  }
  d.buyHistory = out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- analysis ---------- */

/** every purchase of an item: past history plus purchase orders raised here */
export function purchasesOf(d: ErpData) {
  const byRef = new Map(recs(d, "item").map((i) => [i.refId as string, i.name as string]));
  const m = new Map<string, PastPurchase[]>();
  const add = (p: PastPurchase) => {
    const a = m.get(p.code);
    if (a) a.push(p);
    else m.set(p.code, [p]);
  };
  for (const p of d.buyHistory ?? []) add(p);
  for (const po of d.purchaseOrders) {
    if (["cancelled", "rejected", "draft", "pending"].includes(po.status)) continue;
    for (const l of po.lines) {
      const code = byRef.get(l.refId);
      if (code && l.qty > 0)
        add({ code, date: po.createdOn, qty: l.qty, unitPrice: l.unitPrice, supplierId: po.supplierId });
    }
  }
  for (const a of m.values()) a.sort((x, y) => x.date.localeCompare(y.date));
  return m;
}

const days = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 864e5);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** how an item is usually ordered: how often, how much, and how much in each month of the year */
export function orderPattern(list: PastPurchase[] | undefined, now = new Date()) {
  if (!list?.length) return null;
  const today = isoDate(now);
  const yearAgo = isoDate(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()));
  const recent = list.filter((p) => p.date >= yearAgo && p.date <= today);
  const gaps = recent
    .slice(1)
    .map((p, i) => days(recent[i].date, p.date))
    .filter((g) => g > 0);
  const interval = median(gaps) || 30;
  const last = list.filter((p) => p.date <= today).at(-1);
  const since = last ? days(last.date, today) : 999;
  // average bought in each calendar month, across the years we have
  const perMonth = Array.from({ length: 12 }, () => ({ qty: 0, years: new Set<number>() }));
  for (const p of list) {
    const dt = new Date(p.date + "T00:00:00");
    perMonth[dt.getMonth()].qty += p.qty;
    perMonth[dt.getMonth()].years.add(dt.getFullYear());
  }
  const monthQty = perMonth.map((x) => (x.years.size ? x.qty / x.years.size : 0));
  const avgQty = recent.length ? recent.reduce((s, p) => s + p.qty, 0) / recent.length : list.at(-1)!.qty;
  const m = now.getMonth();
  const avgMonth = monthQty.reduce((a, b) => a + b, 0) / 12 || 1;
  // this time of year vs a normal month, e.g. 1.3 = 30% more than usual
  const season = monthQty[m] ? monthQty[m] / avgMonth : 1;
  return {
    orders12: recent.length,
    interval,
    lastDate: last?.date ?? "",
    lastQty: last?.qty ?? 0,
    since,
    dueIn: interval - since,
    avgQty: Math.round(avgQty),
    /** one usual order, sized for this time of year */
    typicalNow: Math.max(1, Math.round(avgQty * season)),
    season: Math.round(season * 100) / 100,
    monthQty: monthQty.map((q) => Math.round(q)),
  };
}
export type OrderPattern = NonNullable<ReturnType<typeof orderPattern>>;

/** what an item usually costs in each month of the year, and the cheapest month to buy */
export function priceSeasons(list: PastPurchase[] | undefined) {
  if (!list || list.length < 8) return null;
  const sum = Array.from({ length: 12 }, () => ({ v: 0, q: 0 }));
  for (const p of list) {
    const m = new Date(p.date + "T00:00:00").getMonth();
    sum[m].v += p.unitPrice * p.qty;
    sum[m].q += p.qty;
  }
  const byMonth = sum.map((s) => (s.q ? s.v / s.q : 0));
  const have = byMonth.filter((x) => x > 0);
  if (have.length < 9) return null;
  const avg = have.reduce((a, b) => a + b, 0) / have.length;
  let cheap = 0,
    dear = 0;
  byMonth.forEach((p, i) => {
    if (p && (!byMonth[cheap] || p < byMonth[cheap])) cheap = i;
    if (p > byMonth[dear]) dear = i;
  });
  return {
    byMonth: byMonth.map((p) => round2(p)),
    avg: round2(avg),
    cheapMonth: cheap,
    cheapPrice: round2(byMonth[cheap]),
    dearMonth: dear,
    dearPrice: round2(byMonth[dear]),
    /** % below the average price in the cheapest month */
    saving: Math.round(((avg - byMonth[cheap]) / avg) * 1000) / 10,
    /** % between the dearest and cheapest month */
    spread: Math.round(((byMonth[dear] - byMonth[cheap]) / byMonth[dear]) * 1000) / 10,
  };
}
export type PriceSeasons = NonNullable<ReturnType<typeof priceSeasons>>;

/** when an item's next cheap month starts, and whether to remind now */
export function cheapWindow(ps: PriceSeasons, now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const startThis = new Date(y, ps.cheapMonth, 1);
  const endThis = new Date(y, ps.cheapMonth + 1, 0);
  const inside = m === ps.cheapMonth;
  const start = inside || startThis > now ? startThis : new Date(y + 1, ps.cheapMonth, 1);
  const end = inside ? endThis : new Date(start.getFullYear(), ps.cheapMonth + 1, 0);
  const daysTo = inside ? 0 : Math.ceil((start.getTime() - now.getTime()) / 864e5);
  const remindOn = new Date(start.getTime() - REMIND_DAYS * 864e5);
  return {
    start: isoDate(start),
    end: isoDate(end),
    daysTo,
    remindOn: isoDate(remindOn),
    status: inside
      ? ("Cheap now" as const)
      : daysTo <= REMIND_DAYS
        ? ("Coming up" as const)
        : ("Later" as const),
  };
}

/** every item's best time to buy, cheapest first-coming */
export function buyTimingRows(d: ErpData, now = new Date()) {
  const all = purchasesOf(d);
  const muted = new Set(d.buyReminderMute ?? []);
  const m = now.getMonth();
  return recs(d, "item")
    .filter((it) => !it.disabled)
    .map((it) => {
      const list = all.get(it.name);
      const ps = priceSeasons(list);
      if (!ps) return null;
      const w = cheapWindow(ps, now);
      const pat = orderPattern(list, now);
      const nowPrice = ps.byMonth[m];
      return {
        code: it.name as string,
        name: it.itemName as string,
        category: categoryOf(it),
        section: it.section as string,
        uom: it.uom as string,
        shelfLifeDays: Number(it.shelfLifeDays) || null,
        ...ps,
        ...w,
        /** this month's usual price against the year's average (+ = dearer) */
        nowVsAvg: Math.round(((nowPrice - ps.avg) / ps.avg) * 1000) / 10,
        worth: ps.saving >= MIN_SAVING,
        muted: muted.has(it.name),
        typicalQty: pat?.avgQty ?? 0,
        /** roughly what buying a usual month's quantity in the cheap month saves */
        yearSaving: pat ? round2((ps.avg - ps.cheapPrice) * (pat.monthQty[ps.cheapMonth] || pat.avgQty)) : 0,
        purchases: list?.length ?? 0,
      };
    })
    .filter(Boolean)
    .map((r) => r!)
    .sort((a, b) => a.daysTo - b.daysTo || b.saving - a.saving);
}
export type BuyTimingRow = ReturnType<typeof buyTimingRows>[number];

/** reminders to show now: the cheap month has started or starts within REMIND_DAYS */
export function buyReminders(d: ErpData, now = new Date()) {
  return buyTimingRows(d, now).filter((r) => r.worth && !r.muted && r.status !== "Later");
}

export const reminderText = (r: BuyTimingRow) =>
  r.status === "Cheap now"
    ? `${r.name} is usually ${r.saving}% cheaper in ${MONTHS_LONG[r.cheapMonth]}: buy now`
    : `${r.name} gets ${r.saving}% cheaper in ${MONTHS_LONG[r.cheapMonth]} (in ${r.daysTo} days): plan the order`;
