// The admin dashboard's buying cards: what each section spent this month against its budget,
// suppliers blocked for products, and buying alerts (busy months coming, terms running out, …).

import type { ErpData, Section } from "../types";
import { isoDate, SECTION_META } from "@/lib/utils";
import { poOverdue, poValue } from "../perf";
import { getRec } from "./ledger";
import { seasonality } from "./buying";
import { consolidation, rangeRows } from "./storeBuying";

const SECTIONS: Section[] = ["grocery", "bright-idea", "raw-material"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ymd = (d: Date) => isoDate(d);

/** stock bought per section this month, against a monthly budget */
export function sectionSpend(d: ErpData, now = new Date()) {
  const from = ymd(new Date(now.getFullYear(), now.getMonth(), 1));
  const to = ymd(now);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const buys = d.transactions.filter((t) => !t.archived && t.type === "buying");
  return SECTIONS.map((s) => {
    const spent = buys.filter((t) => t.section === s && t.date >= from && t.date <= to).reduce((a, t) => a + t.amount, 0);
    // the last 3 full months, for a budget when none is set
    let past = 0;
    for (let k = 1; k <= 3; k++) {
      const a = ymd(new Date(now.getFullYear(), now.getMonth() - k, 1));
      const b = ymd(new Date(now.getFullYear(), now.getMonth() - k + 1, 0));
      past += buys.filter((t) => t.section === s && t.date >= a && t.date <= b).reduce((x, t) => x + t.amount, 0);
    }
    const set = d.settings.spendTargets?.[s];
    const budget = set && set > 0 ? set : Math.max(100, Math.round(past / 3 / 100) * 100);
    return {
      section: s,
      label: SECTION_META[s].label,
      spent: Math.round(spent * 100) / 100,
      budget,
      budgetSet: !!(set && set > 0),
      /** budget spread evenly over the month, up to today */
      dueByToday: (budget * now.getDate()) / days,
      projected: now.getDate() ? (spent / now.getDate()) * days : 0,
    };
  });
}

/** every supplier head office blocked for a product */
export function supplierBlockList(d: ErpData) {
  const out: { code: string; product: string; supplierId: string; supplier: string; reason: string; by: string; on: string }[] = [];
  for (const [code, m] of Object.entries(d.supplierBlocks ?? {}))
    for (const [sid, b] of Object.entries(m))
      out.push({
        code,
        product: (getRec(d, "item", code)?.itemName as string) ?? code,
        supplierId: sid,
        supplier: d.suppliers.find((s) => s.id === sid)?.name ?? sid,
        reason: b.reason,
        by: b.by,
        on: b.on,
      });
  return out.sort((a, b) => b.on.localeCompare(a.on) || a.supplier.localeCompare(b.supplier));
}

export interface BuyAlert {
  id: string;
  tone: "danger" | "warn" | "info";
  kind: "Buying month" | "Supplier terms" | "Late delivery" | "Store orders" | "Range";
  title: string;
  text: string;
  /** page under the portal, e.g. "buy-timing" */
  href: string;
}

/** buying alerts, most urgent first */
export function buyingAlerts(d: ErpData, now = new Date()): BuyAlert[] {
  const out: BuyAlert[] = [];
  // const today = ymd(now); // used by the supplier terms alerts (switched off)
  const money = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;

  // busy buying months: next month is a peak, or this month is when to buy ahead
  const season = seasonality(d, now);
  const next = MONTH_NAMES[(now.getMonth() + 1) % 12];
  const thisM = MONTH_NAMES[now.getMonth()];
  const peakNext = season.peaks.find((p) => p.month === next);
  if (peakNext)
    out.push({
      id: "peak-next",
      tone: "warn",
      kind: "Buying month",
      title: `${next} is one of the busiest buying months`,
      text: `Buying runs at ${peakNext.buyingIndex}% of an average month (about ${money(peakNext.avgBuying)}). Order this month, while suppliers have stock and prices are steady.`,
      href: "buy-timing",
    });
  const peakNow = season.peaks.find((p) => p.month === thisM);
  if (peakNow)
    out.push({
      id: "peak-now",
      tone: "info",
      kind: "Buying month",
      title: `${thisM} is a peak buying month`,
      text: `Expect about ${money(peakNow.avgBuying)} of buying (${peakNow.buyingIndex}% of an average month). Watch stock on fast sellers.`,
      href: "buy-timing",
    });
  if (season.buyAhead.includes(thisM) && !peakNext)
    out.push({
      id: "buy-ahead",
      tone: "info",
      kind: "Buying month",
      title: `${thisM} is a buy-ahead month`,
      text: "The month after is busy: order early while prices are steady.",
      href: "buy-timing",
    });
  const quiet = season.quiet.find((q) => q.month === next);
  if (quiet)
    out.push({
      id: "quiet-next",
      tone: "info",
      kind: "Buying month",
      title: `${next} is a quiet month`,
      text: `Buying drops to ${quiet.buyingIndex}% of an average month. Keep orders small.`,
      href: "buy-timing",
    });

  // Supplier terms switched off for now: no 'terms ending' alerts.
  /*
  // supplier terms running out
  for (const [sid, t] of Object.entries(d.supplierTerms ?? {})) {
    if (!t.validUntil || !Object.keys(t.items).length) continue;
    const name = d.suppliers.find((s) => s.id === sid)?.name ?? "A supplier";
    const days = Math.round((new Date(t.validUntil + "T00:00:00").getTime() - new Date(today + "T00:00:00").getTime()) / 86_400_000);
    if (days < 0)
      out.push({
        id: `terms-${sid}`,
        tone: "danger",
        kind: "Supplier terms",
        title: `${name}: agreed terms have expired`,
        text: `They ended ${-days} day${days === -1 ? "" : "s"} ago. Agree new prices before the next order.`,
        href: "terms",
      });
    else if (days <= 30)
      out.push({
        id: `terms-${sid}`,
        tone: "warn",
        kind: "Supplier terms",
        title: `${name}: terms end in ${days} day${days === 1 ? "" : "s"}`,
        text: "Time to negotiate the next year's prices.",
        href: "terms",
      });
  }
  */

  // late deliveries
  const late = d.purchaseOrders.filter(poOverdue);
  if (late.length)
    out.push({
      id: "po-late",
      tone: "danger",
      kind: "Late delivery",
      title: `${late.length} purchase order${late.length === 1 ? " is" : "s are"} late`,
      text: `${money(late.reduce((s, p) => s + poValue(p), 0))} not delivered by the expected date. Oldest: ${late[late.length - 1]?.poNo}.`,
      href: "purchase-orders?tab=open",
    });

  // store orders waiting at head office
  const groups = consolidation(d);
  if (groups.length) {
    const under = groups.filter((g) => g.belowMin).length;
    out.push({
      id: "store-orders",
      tone: "warn",
      kind: "Store orders",
      title: `${groups.length} supplier order${groups.length === 1 ? "" : "s"} waiting for approval`,
      text: `${money(groups.reduce((s, g) => s + g.net, 0))} from the stores${under ? `, ${under} under the supplier's minimum` : ""}.`,
      href: "store-orders",
    });
  }

  // approved products that can't be bought: every supplier is blocked
  const stuck = rangeRows(d).filter((r) => r.status === "approved" && !r.supplierId);
  if (stuck.length)
    out.push({
      id: "no-supplier",
      tone: "danger",
      kind: "Range",
      title: `${stuck.length} product${stuck.length === 1 ? " has" : "s have"} no supplier left`,
      text: `${stuck
        .slice(0, 3)
        .map((r) => r.name)
        .join(", ")}: every supplier is blocked, so stores can't order ${stuck.length === 1 ? "it" : "them"}.`,
      href: "range",
    });

  const rank = { danger: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}
