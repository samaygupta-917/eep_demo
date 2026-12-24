// Basket & bill: the three numbers that make up an average counter bill, and suggestions to grow them.
//
//   Average bill (ATV)        = sales ÷ bills
//   Basket size (ABS)         = items ÷ bills
//   Average item price (AIP)  = sales ÷ items
//   so ATV = ABS × AIP: a bigger bill comes from more items, pricier items, or both.
//
// Counter (POS) bills only, before tax; returns are left out. Suggestions come from past bills:
//   - "often bought together": items that turn up in the same bill as the one just added
//   - "upgrade": a popular, pricier item in the same group (raises the average item price)
//   - "spend $X more": the next "% off the bill above" offer the bill is close to (raises the average bill)

import type { ErpData } from "../types";
import { getRec, recs, round2 } from "./ledger";
import type { Row } from "./types";
import { liveSchemes } from "./schemes";

export interface CounterBill {
  id: string;
  name: string;
  date: string;
  hour: number;
  storeId?: string;
  staff: string;
  lines: { code: string; name: string; group: string; qty: number; amount: number }[];
  units: number;
  amount: number;
}

/** every submitted counter sale (no returns) */
export function counterBills(d: ErpData): CounterBill[] {
  const out: CounterBill[] = [];
  for (const b of recs(d, "pos-invoice")) {
    if (b.docstatus !== 1 || b.isReturn) continue;
    const lines = (b.rows ?? [])
      .filter((r: Row) => Number(r.qty) > 0)
      .map((r: Row) => {
        const it = getRec(d, "item", r.itemCode);
        return {
          code: r.itemCode,
          name: r.itemName ?? (it?.itemName as string) ?? r.itemCode,
          group: (it?.itemGroup as string) || "",
          qty: Number(r.qty),
          amount: Number(r.netAmount ?? r.amount ?? 0),
        };
      });
    if (!lines.length) continue;
    const amount = round2(lines.reduce((s, l) => s + l.amount, 0));
    out.push({
      id: b.id,
      name: b.name,
      date: b.postingDate,
      hour: Number(String(b.postingTime ?? "12").slice(0, 2)) || 12,
      storeId: getRec(d, "pos-profile", b.posProfile)?.storeId,
      staff: ((b.submittedBy ?? b.createdBy) as string) || "",
      lines,
      units: lines.reduce((s, l) => s + l.qty, 0),
      amount,
    });
  }
  return out;
}

export interface BasketNumbers {
  bills: number;
  /** the biggest single bill */
  topBill: number;
  units: number;
  sales: number;
  /** average bill */
  atv: number;
  /** items per bill */
  abs: number;
  /** average item price */
  aip: number;
  /** % of bills with a single item */
  single: number;
}

export function basketNumbers(bills: CounterBill[]): BasketNumbers {
  const n = bills.length;
  const units = bills.reduce((s, b) => s + b.units, 0);
  const sales = round2(bills.reduce((s, b) => s + b.amount, 0));
  return {
    bills: n,
    topBill: round2(bills.reduce((m, b) => Math.max(m, b.amount), 0)),
    units,
    sales,
    atv: n ? round2(sales / n) : 0,
    abs: n ? Math.round((units / n) * 100) / 100 : 0,
    aip: units ? round2(sales / units) : 0,
    single: n ? Math.round((bills.filter((b) => b.units === 1).length / n) * 100) : 0,
  };
}

const ymd = (t: Date) =>
  `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;

/** the chosen period and the one just before it, of the same length */
export function periods(days: number, now = new Date()) {
  const to = ymd(now);
  const from = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1));
  const pTo = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
  const pFrom = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2 * days + 1));
  return { from, to, pFrom, pTo };
}

/** everything the Basket & bill page shows */
export function basketReport(d: ErpData, days: number, storeId?: string, now = new Date()) {
  const p = periods(days, now);
  const all = counterBills(d).filter((b) => !storeId || b.storeId === storeId);
  const cur = all.filter((b) => b.date >= p.from && b.date <= p.to);
  const prev = all.filter((b) => b.date >= p.pFrom && b.date <= p.pTo);
  const by = <K extends string | number>(key: (b: CounterBill) => K) => {
    const m = new Map<K, CounterBill[]>();
    for (const b of cur) m.set(key(b), [...(m.get(key(b)) ?? []), b]);
    return [...m].map(([k, list]) => ({ key: k, ...basketNumbers(list) }));
  };
  const storeName = (id?: string) =>
    (id && ((getRec(d, "store", id)?.storeName ?? getRec(d, "store", id)?.name) as string)) ||
    "Warehouse counters";
  const byStore = by((b) => b.storeId ?? "")
    .map((x) => ({ ...x, label: storeName(x.key as string) }))
    .sort((a, b) => b.atv - a.atv);
  const byStaff = by((b) => b.staff || "Unknown")
    .map((x) => ({ ...x, label: String(x.key) }))
    .sort((a, b) => b.atv - a.atv);
  const byHour = by((b) => b.hour)
    .map((x) => ({ ...x, label: `${String(x.key).padStart(2, "0")}:00` }))
    .sort((a, b) => Number(a.key) - Number(b.key));
  // bills by size: how many small, medium and big bills, and what share of sales each brings
  const BANDS = [10, 25, 50, 100, 200, Infinity];
  const total = cur.reduce((s, b) => s + b.amount, 0);
  const byBand = BANDS.map((hi, i) => {
    const lo = i ? BANDS[i - 1] : 0;
    const list = cur.filter((b) => b.amount >= lo && b.amount < hi);
    const sales = list.reduce((s, b) => s + b.amount, 0);
    return {
      label: hi === Infinity ? `$${lo}+` : `$${lo}-${hi}`,
      bills: list.length,
      sales: round2(sales),
      billShare: cur.length ? Math.round((list.length / cur.length) * 100) : 0,
      salesShare: total ? Math.round((sales / total) * 100) : 0,
    };
  });
  const byGroup = (() => {
    const m = new Map<string, { units: number; sales: number }>();
    for (const b of cur)
      for (const l of b.lines) {
        const e = m.get(l.group || "Other") ?? { units: 0, sales: 0 };
        e.units += l.qty;
        e.sales += l.amount;
        m.set(l.group || "Other", e);
      }
    return [...m]
      .map(([group, e]) => ({
        group,
        units: e.units,
        sales: round2(e.sales),
        aip: e.units ? round2(e.sales / e.units) : 0,
      }))
      .sort((a, b) => b.sales - a.sales);
  })();
  // one point per day of the period
  const byDay: ({ day: string; label: string } & BasketNumbers)[] = [];
  for (let t = new Date(p.from + "T00:00:00"); ymd(t) <= p.to; t.setDate(t.getDate() + 1)) {
    const day = ymd(t);
    byDay.push({
      day,
      label: t.toLocaleDateString("en-CA", { month: "short", day: "numeric" }),
      ...basketNumbers(cur.filter((b) => b.date === day)),
    });
  }
  return {
    ...p,
    byDay,
    cur: basketNumbers(cur),
    prev: basketNumbers(prev),
    byStore,
    byStaff,
    byHour,
    byBand,
    byGroup,
    pairs: topPairs(cur.length >= 30 ? cur : all, 10),
  };
}

/* ---------------- bought together ---------------- */

/** how often items share a bill: count of bills per item, and per pair */
function pairCounts(bills: CounterBill[]) {
  const one = new Map<string, number>();
  const two = new Map<string, number>();
  const names = new Map<string, string>();
  for (const b of bills) {
    const codes = [...new Set(b.lines.map((l) => l.code))].sort();
    for (const l of b.lines) names.set(l.code, l.name);
    for (const c of codes) one.set(c, (one.get(c) ?? 0) + 1);
    for (let i = 0; i < codes.length; i++)
      for (let j = i + 1; j < codes.length; j++) {
        const k = `${codes[i]}|${codes[j]}`;
        two.set(k, (two.get(k) ?? 0) + 1);
      }
  }
  return { one, two, names, total: bills.length };
}

/** the item pairs that most often end up in the same bill */
export function topPairs(bills: CounterBill[], n = 10) {
  const { one, two, names, total } = pairCounts(bills);
  return [...two]
    .filter(([, c]) => c >= 2)
    .map(([k, c]) => {
      const [a, b] = k.split("|");
      // lift > 1: bought together more often than chance
      const lift = total ? (c * total) / ((one.get(a) ?? 1) * (one.get(b) ?? 1)) : 0;
      return {
        a,
        b,
        aName: names.get(a) ?? a,
        bName: names.get(b) ?? b,
        bills: c,
        lift: Math.round(lift * 10) / 10,
      };
    })
    .sort((x, y) => y.bills - x.bills || y.lift - x.lift)
    .slice(0, n);
}

export interface Suggestion {
  code: string;
  kind: "together" | "upgrade";
  reason: string;
}

/** a ready index of "people who bought X also bought Y" from the last 90 days of counter bills */
export function buildSuggester(d: ErpData, now = new Date()) {
  const since = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 90));
  const bills = counterBills(d).filter((b) => b.date >= since);
  const { one, two, names } = pairCounts(bills);
  const withMap = new Map<string, { code: string; c: number }[]>();
  for (const [k, c] of two) {
    if (c < 2) continue;
    const [a, b] = k.split("|");
    withMap.set(a, [...(withMap.get(a) ?? []), { code: b, c }]);
    withMap.set(b, [...(withMap.get(b) ?? []), { code: a, c }]);
  }
  // how well each item sells, for "popular upgrade"
  const sold = new Map<string, number>();
  for (const b of bills) for (const l of b.lines) sold.set(l.code, (sold.get(l.code) ?? 0) + l.qty);

  return {
    /** up to `n` suggestions for a cart, skipping items already in it or not available */
    forCart(
      cart: { code: string; group: string; price: number }[],
      available: Map<string, { name: string; group: string; price: number; stock: number }>,
      n = 3,
    ): Suggestion[] {
      const inCart = new Set(cart.map((c) => c.code));
      const out: Suggestion[] = [];
      const seen = new Set<string>();
      // newest item in the cart first
      for (const c of [...cart].reverse()) {
        const base = one.get(c.code) ?? 0;
        for (const w of (withMap.get(c.code) ?? []).sort((x, y) => y.c - x.c)) {
          const a = available.get(w.code);
          if (inCart.has(w.code) || seen.has(w.code) || !a || a.stock <= 0 || !a.price) continue;
          const pct = base ? Math.round((w.c / base) * 100) : 0;
          out.push({
            code: w.code,
            kind: "together",
            reason: `${pct}% of bills with ${names.get(c.code) ?? c.code} also had this`,
          });
          seen.add(w.code);
          if (out.length >= n - 1) break;
        }
        if (out.length >= n - 1) break;
      }
      // one "upgrade": a popular item in the same group at a higher price
      const last = cart.at(-1);
      if (last) {
        const up = [...available]
          .filter(
            ([code, a]) =>
              !inCart.has(code) &&
              !seen.has(code) &&
              a.stock > 0 &&
              a.group === last.group &&
              a.price > last.price * 1.15 &&
              a.price < last.price * 3 &&
              (sold.get(code) ?? 0) >= 2,
          )
          .sort((x, y) => (sold.get(y[0]) ?? 0) - (sold.get(x[0]) ?? 0))[0];
        if (up)
          out.push({
            code: up[0],
            kind: "upgrade",
            reason: `Popular in ${up[1].group}: worth offering instead of or as well as ${names.get(last.code) ?? "it"}`,
          });
      }
      // still short: the items that sell best with anything
      if (!out.length)
        for (const [code] of [...sold].sort((a, b) => b[1] - a[1])) {
          const a = available.get(code);
          if (inCart.has(code) || !a || a.stock <= 0 || !a.price) continue;
          out.push({ code, kind: "together", reason: "One of the best sellers this quarter" });
          if (out.length >= n) break;
        }
      return out.slice(0, n);
    },
  };
}

/** the next "% off the bill above $X" offer the bill is close to (within 40% of the line) */
export function spendNudge(d: ErpData, billBeforeDiscount: number, now = new Date()) {
  if (billBeforeDiscount <= 0) return null;
  const next = liveSchemes(d, now)
    .filter((s) => s.kind === "% off the bill above" && Number(s.minBill) > billBeforeDiscount)
    .sort((a, b) => Number(a.minBill) - Number(b.minBill))[0];
  if (!next) return null;
  const gap = round2(Number(next.minBill) - billBeforeDiscount);
  if (gap > Number(next.minBill) * 0.4) return null;
  return { gap, pct: Number(next.value), minBill: Number(next.minBill), name: next.name as string };
}

/** % change, or null when there's nothing to compare with */
export const change = (now: number, before: number) =>
  before ? Math.round(((now - before) / before) * 1000) / 10 : null;

/** plain-language tips from the numbers: where the bill can grow */
export function basketTips(r: ReturnType<typeof basketReport>) {
  const out: { title: string; text: string }[] = [];
  const c = r.cur;
  if (!c.bills) return out;
  const money = (n: number) => `$${n.toFixed(2)}`;
  if (c.single >= 15)
    out.push({
      title: `${c.single}% of bills have just one item`,
      text: 'Offer one add-on at the till on every single-item bill. The till now shows "Goes with" items to make this easy.',
    });
  const p = r.pairs[0];
  if (p)
    out.push({
      title: `${p.aName} and ${p.bName} sell together`,
      text: `They were in the same bill ${p.bills} times. Shelve them side by side or sell them as a combo.`,
    });
  const stores = r.byStore.filter((x) => x.bills >= 5);
  if (stores.length >= 2) {
    const top = stores[0];
    const low = stores[stores.length - 1];
    if (top.atv > low.atv * 1.2)
      out.push({
        title: `${low.label} has the smallest average bill (${money(low.atv)})`,
        text: `${top.label} averages ${money(top.atv)} with ${top.abs} items a bill. Share what works there.`,
      });
  }
  const staff = r.byStaff.filter((x) => x.bills >= 5).sort((a, b) => a.abs - b.abs);
  if (staff.length >= 2 && staff[0].abs < c.abs * 0.85)
    out.push({
      title: `${staff[0].label} rings up ${staff[0].abs} items a bill`,
      text: `The average is ${c.abs}. A quick refresher on suggesting add-ons could lift it.`,
    });
  const hours = r.byHour.filter((x) => x.bills >= 5).sort((a, b) => a.atv - b.atv);
  if (hours.length >= 3)
    out.push({
      title: `Bills are smallest around ${hours[0].label} (${money(hours[0].atv)})`,
      text: "Try a time-limited offer then, such as a % off the bill above a set amount.",
    });
  if (r.prev.bills && c.aip < r.prev.aip * 0.95)
    out.push({
      title: "Customers are picking cheaper items",
      text: `Average item price fell from ${money(r.prev.aip)} to ${money(c.aip)}. Suggest the better-value bigger packs.`,
    });
  return out.slice(0, 5);
}
