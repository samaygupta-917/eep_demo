"use client";

import { isHeadOffice } from "@/lib/perms";

// Best time to buy: from past purchase prices, the cheapest month of the year for each item, and a
// reminder three weeks before it comes round (e.g. tomatoes are cheapest in June).

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { Bell, BellOff, CalendarClock, ChevronDown, Search, ShoppingCart, TrendingDown } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  MIN_SAVING,
  MONTHS,
  MONTHS_LONG,
  REMIND_DAYS,
  buyTimingRows,
  orderPattern,
  purchasesOf,
  type BuyTimingRow,
} from "@/lib/erp/buyHistory";
import { fmtDate, fmtMoney } from "@/lib/utils";
import { Badge, Card, NoAccess, PageHeader, StatCard } from "@/components/ui";
import { BarChartBox } from "@/components/charts";
import ExportMenu from "@/components/ExportMenu";
import { FullReportButton, readFullViewState, useFullView } from "@/components/FullView";

/** twelve little bars: the usual price each month, cheapest in green, this month outlined */
function PriceBars({ r }: { r: BuyTimingRow }) {
  const max = Math.max(...r.byMonth),
    min = Math.min(...r.byMonth.filter((x) => x > 0));
  const now = new Date().getMonth();
  return (
    <div
      className="flex h-6 items-end gap-[2px]"
      aria-label={`Price by month, cheapest in ${MONTHS[r.cheapMonth]}`}
    >
      {r.byMonth.map((p, i) => (
        <span
          key={i}
          title={`${MONTHS[i]}: ${fmtMoney(p)}`}
          className={`w-1.5 rounded-sm ${i === r.cheapMonth ? "bg-emerald-500" : i === r.dearMonth ? "bg-rose-300" : i === now ? "bg-violet-400" : "bg-slate-200"}`}
          style={{ height: `${max === min ? 50 : 25 + ((p - min) / (max - min)) * 75}%` }}
        />
      ))}
    </div>
  );
}

const units = (u: string, n: number) => (n === 1 || /s$|kg|^l$|ml/i.test(u) ? u : `${u}s`);

export default function BuyTimingPage() {
  const { data, user, update } = useStore();
  const rows = useMemo(() => buyTimingRows(data), [data]);
  const history = useMemo(() => purchasesOf(data), [data]);
  const full = useFullView();
  // the full report (new tab) opens with the same filters
  const [q, setQ] = useState(() => String(readFullViewState<{ q: string }>().q ?? ""));
  const [cat, setCat] = useState(() => String(readFullViewState<{ cat: string }>().cat ?? ""));
  const [open, setOpen] = useState<string | null>(null);
  if (!isHeadOffice(user)) return <NoAccess />;

  const worth = rows.filter((r) => r.worth);
  const now = worth.filter((r) => r.status === "Cheap now");
  const soon = worth.filter((r) => r.status === "Coming up");
  const cats = [...new Set(rows.map((r) => r.category))].sort();
  const term = q.trim().toLowerCase();
  const shown = rows.filter(
    (r) => (!cat || r.category === cat) && (!term || r.name.toLowerCase().includes(term)),
  );
  const toggleMute = (code: string) =>
    update((d) => {
      const s = new Set(d.buyReminderMute ?? []);
      if (s.has(code)) s.delete(code);
      else s.add(code);
      d.buyReminderMute = [...s];
    });
  const plan = (r: BuyTimingRow) => `/admin/reorder?items=${r.code}:${Math.max(1, r.typicalQty)}`;

  // short lists: 4 rows on the page, every row in the full report
  const ReminderList = ({ list, empty, tab }: { list: BuyTimingRow[]; empty: string; tab: string }) => {
    const rowsShown = full ? list : list.slice(0, 4);
    return list.length ? (
      <>
        <ul className="divide-y divide-slate-100">
          {rowsShown.map((r) => (
            <li key={r.code} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{r.name}</p>
                <p className="truncate text-xs text-slate-500">
                  {MONTHS_LONG[r.cheapMonth]} · {fmtMoney(r.cheapPrice)} vs {fmtMoney(r.avg)}
                  {r.status === "Coming up" ? ` · in ${r.daysTo} days` : ""}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-emerald-700">
                −{r.saving}%
              </span>
              {!r.muted && (
                <Link
                  href={plan(r)}
                  className="btn-ghost h-7 shrink-0 px-2 text-xs"
                  title={`Plan an order of ${r.name}`}
                >
                  <ShoppingCart size={13} /> Plan
                </Link>
              )}
            </li>
          ))}
        </ul>
        {!full && list.length > 4 && (
          <div className="table-foot no-print">
            <span>Showing 4 of {list.length} items</span>
            <FullReportButton state={{ q, cat, tab }} />
          </div>
        )}
      </>
    ) : (
      <p className="py-3 text-sm text-slate-500">{empty}</p>
    );
  };
  const tableRows = full ? shown : shown.slice(0, 8);
  const cols = full ? 7 : 5;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Best time to buy"
        subtitle={`From your purchase history: the month each item is cheapest. You're reminded ${REMIND_DAYS} days before, in the Action Centre and the bell.`}
        actions={
          <>
            <ExportMenu
              filename="best-time-to-buy"
              sheet="Best time to buy"
              rows={() =>
                rows.map((r) => ({
                  Item: r.name,
                  Category: r.category,
                  "Cheapest month": MONTHS_LONG[r.cheapMonth],
                  "Price then": r.cheapPrice,
                  "Usual price": r.avg,
                  "Saving %": r.saving,
                  "Dearest month": MONTHS_LONG[r.dearMonth],
                  "Price then (dearest)": r.dearPrice,
                  "Next cheap month starts": r.start,
                  "Reminder on": r.remindOn,
                  Reminder: r.muted ? "Off" : r.worth ? "On" : "Saving too small",
                }))
              }
            />
            <Link href="/admin/reorder" className="btn-primary">
              <ShoppingCart size={16} /> Buy stock
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Cheaper this month"
          value={now.length}
          tone={now.length ? "good" : "default"}
          icon={<TrendingDown size={18} />}
          hint="Good time to buy ahead"
        />
        <StatCard
          label="Cheap month coming"
          value={soon.length}
          tone={soon.length ? "warn" : "default"}
          icon={<CalendarClock size={18} />}
          hint={`Within ${REMIND_DAYS} days`}
        />
        <StatCard
          label="Items with a cheap season"
          value={worth.length}
          hint={`${MIN_SAVING}% or more below the usual price`}
        />
        <StatCard
          label="Possible saving a year"
          value={fmtMoney(worth.reduce((s, r) => s + r.yearSaving, 0))}
          hint="Buying a usual month's quantity in the cheap month"
        />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="Buy now" subtitle="Usually cheaper this month">
          <ReminderList
            tab="now"
            list={now.filter((r) => !r.muted)}
            empty="Nothing is in its cheap month right now."
          />
        </Card>
        <Card title="Coming up" subtitle={`Cheap month starts within ${REMIND_DAYS} days: plan the order`}>
          <ReminderList
            tab="soon"
            list={soon.filter((r) => !r.muted)}
            empty="No cheap months in the next three weeks."
          />
        </Card>
      </div>

      <section className="card p-0" data-nav="Item price calendar">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="font-semibold text-slate-900">Item price calendar</h3>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-emerald-500" /> cheapest
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-rose-300" /> dearest
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-violet-400" /> this month
              </span>
              <span>· click a row for the full year</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              className="input w-44 py-1.5"
              value={cat}
              onChange={(e) => setCat(e.target.value)}
              aria-label="Category"
            >
              <option value="">All categories</option>
              {cats.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                className="input w-56 py-1.5 pl-8"
                placeholder="Search items, e.g. tomato"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Search items"
              />
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                <th className="th">Item</th>
                <th className="th">Price trend</th>
                <th className="th">Best month</th>
                {full && <th className="th">Dearest month</th>}
                <th className="th">Next window</th>
                {full && <th className="th">Past purchases</th>}
                <th className="th w-10 text-center" title="Reminder">
                  <Bell size={13} className="inline" />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tableRows.map((r) => {
                const isOpen = open === r.code;
                const pat = isOpen ? orderPattern(history.get(r.code)) : null;
                return (
                  <Fragment key={r.code}>
                    <tr
                      className="cursor-pointer hover:bg-slate-50"
                      onClick={() => setOpen(isOpen ? null : r.code)}
                    >
                      <td className="td">
                        <p className="flex items-center gap-1.5 font-medium text-slate-900">
                          <ChevronDown
                            size={14}
                            className={`shrink-0 text-slate-400 transition ${isOpen ? "rotate-180" : ""}`}
                          />
                          {r.name}
                        </p>
                        <p className="pl-5 text-xs text-slate-500">{r.category}</p>
                      </td>
                      <td className="td">
                        <PriceBars r={r} />
                      </td>
                      <td className="td whitespace-nowrap">
                        <span className="font-medium text-slate-900">{MONTHS_LONG[r.cheapMonth]}</span>
                        <span className="ml-2 text-xs text-slate-500">{fmtMoney(r.cheapPrice)}</span>
                        {r.saving > 0 && (
                          <span className="ml-2 text-xs font-semibold text-emerald-700">−{r.saving}%</span>
                        )}
                      </td>
                      {full && (
                        <td className="td whitespace-nowrap">
                          <span className="font-medium text-slate-900">{MONTHS_LONG[r.dearMonth]}</span>
                          <span className="ml-2 text-xs text-slate-500">{fmtMoney(r.dearPrice)}</span>
                        </td>
                      )}
                      <td className="td">
                        {r.status === "Cheap now" ? (
                          <Badge tone="good">Now</Badge>
                        ) : r.status === "Coming up" ? (
                          <Badge tone="warn">In {r.daysTo} days</Badge>
                        ) : (
                          <span className="text-slate-600">{fmtDate(r.start)}</span>
                        )}
                      </td>
                      {full && <td className="td tabular-nums text-slate-600">{r.purchases}</td>}
                      <td className="td text-center" onClick={(e) => e.stopPropagation()}>
                        {r.worth ? (
                          <button
                            type="button"
                            onClick={() => toggleMute(r.code)}
                            aria-label={r.muted ? "Turn reminder on" : "Turn reminder off"}
                            title={
                              r.muted
                                ? "Reminder off: click to turn on"
                                : `Reminder on ${fmtDate(r.remindOn)}: click to turn off`
                            }
                            className={`rounded-full p-1.5 ${r.muted ? "text-slate-300 hover:bg-slate-100" : "text-violet-600 hover:bg-violet-50"}`}
                          >
                            {r.muted ? <BellOff size={14} /> : <Bell size={14} />}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-300" title="Price steady all year">
                            –
                          </span>
                        )}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={cols} className="bg-slate-50/60 px-4 py-4">
                          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                            <BarChartBox
                              data={r.byMonth.map((p, i) => ({
                                month: MONTHS[i],
                                price: p,
                                qty: pat?.monthQty[i] ?? 0,
                              }))}
                              xKey="month"
                              money
                              height={220}
                              series={[{ key: "price", label: "Usual price", color: "#9b8cf5" }]}
                            />
                            <div className="space-y-2 text-sm text-slate-700">
                              <p>
                                <b>{r.name}</b> is cheapest in <b>{MONTHS_LONG[r.cheapMonth]}</b> at about{" "}
                                {fmtMoney(r.cheapPrice)} a {r.uom}, against {fmtMoney(r.avg)} on average and{" "}
                                {fmtMoney(r.dearPrice)} in {MONTHS_LONG[r.dearMonth]}.
                              </p>
                              {pat && (
                                <p>
                                  You usually order it every {pat.interval} days, about {pat.avgQty} {r.uom}{" "}
                                  at a time. In {MONTHS_LONG[r.cheapMonth]} you normally buy{" "}
                                  {pat.monthQty[r.cheapMonth]} {units(r.uom, pat.monthQty[r.cheapMonth])}
                                  {r.yearSaving > 0
                                    ? `, which saves about ${fmtMoney(r.yearSaving)} against the usual price`
                                    : ""}
                                  .
                                </p>
                              )}
                              {r.shelfLifeDays && r.shelfLifeDays < 30 ? (
                                <p className="text-amber-800">
                                  Keeps about {r.shelfLifeDays} days: buy for the month, not further ahead.
                                </p>
                              ) : (
                                <p className="text-emerald-800">
                                  Keeps well: worth buying extra in {MONTHS_LONG[r.cheapMonth]}.
                                </p>
                              )}
                              <Link href={plan(r)} className="btn-primary mt-1 h-8 px-3 text-xs">
                                <ShoppingCart size={14} /> Plan an order
                              </Link>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {!shown.length && (
                <tr>
                  <td colSpan={cols} className="td py-8 text-center text-slate-500">
                    No item matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!full && shown.length > tableRows.length && (
          <div className="table-foot no-print mx-3">
            <span>
              Showing {tableRows.length} of {shown.length} items
            </span>
            <FullReportButton state={{ q, cat }} />
          </div>
        )}
      </section>
    </div>
  );
}
