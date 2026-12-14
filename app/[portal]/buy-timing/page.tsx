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

/** twelve little bars: the usual price each month, cheapest in green, this month outlined */
function PriceBars({ r }: { r: BuyTimingRow }) {
  const max = Math.max(...r.byMonth),
    min = Math.min(...r.byMonth.filter((x) => x > 0));
  const now = new Date().getMonth();
  return (
    <div
      className="flex h-8 items-end gap-[3px]"
      aria-label={`Price by month, cheapest in ${MONTHS[r.cheapMonth]}`}
    >
      {r.byMonth.map((p, i) => (
        <span
          key={i}
          title={`${MONTHS[i]}: ${fmtMoney(p)}`}
          className={`w-2 rounded-sm ${i === r.cheapMonth ? "bg-emerald-500" : i === r.dearMonth ? "bg-rose-400" : "bg-slate-300"} ${i === now ? "outline outline-2 outline-offset-1 outline-violet-500" : ""}`}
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
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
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

  const ReminderList = ({ list, empty }: { list: BuyTimingRow[]; empty: string }) =>
    list.length ? (
      <ul className="divide-y divide-slate-100">
        {list.map((r) => (
          <li key={r.code} className="flex flex-wrap items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-slate-900">{r.name}</p>
              <p className="text-xs text-slate-500">
                {r.saving}% below the usual price in {MONTHS_LONG[r.cheapMonth]} · {fmtMoney(r.cheapPrice)} vs{" "}
                {fmtMoney(r.avg)}
                {r.status === "Coming up" ? ` · starts in ${r.daysTo} days` : ""}
              </p>
            </div>
            {!r.muted && (
              <Link href={plan(r)} className="btn-primary h-8 px-3 text-xs">
                <ShoppingCart size={14} /> Plan order
              </Link>
            )}
          </li>
        ))}
      </ul>
    ) : (
      <p className="py-4 text-sm text-slate-500">{empty}</p>
    );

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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Buy now" subtitle="Usually cheaper this month">
          <ReminderList list={now.filter((r) => !r.muted)} empty="Nothing is in its cheap month right now." />
        </Card>
        <Card title="Coming up" subtitle={`Cheap month starts within ${REMIND_DAYS} days: plan the order`}>
          <ReminderList
            list={soon.filter((r) => !r.muted)}
            empty="No cheap months in the next three weeks."
          />
        </Card>
      </div>

      <div className="card p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <p className="text-sm text-slate-600">
            Green bar = cheapest month, red = dearest, outlined = this month. Click an item for its full year.
          </p>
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
                <th className="th">Price through the year</th>
                <th className="th">Cheapest</th>
                <th className="th">Dearest</th>
                <th className="th">Next cheap month</th>
                <th className="th">Reminder</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((r) => {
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
                        <p className="pl-5 text-xs text-slate-500">
                          {r.category} · {r.purchases} past purchases
                        </p>
                      </td>
                      <td className="td">
                        <PriceBars r={r} />
                      </td>
                      <td className="td">
                        <p className="font-medium text-emerald-700">{MONTHS_LONG[r.cheapMonth]}</p>
                        <p className="text-xs text-slate-500">
                          {fmtMoney(r.cheapPrice)} · {r.saving}% below usual
                        </p>
                      </td>
                      <td className="td">
                        <p className="font-medium text-rose-700">{MONTHS_LONG[r.dearMonth]}</p>
                        <p className="text-xs text-slate-500">{fmtMoney(r.dearPrice)}</p>
                      </td>
                      <td className="td">
                        {r.status === "Cheap now" ? (
                          <Badge tone="good">Now</Badge>
                        ) : r.status === "Coming up" ? (
                          <Badge tone="warn">In {r.daysTo} days</Badge>
                        ) : (
                          <span className="text-slate-700">{fmtDate(r.start)}</span>
                        )}
                      </td>
                      <td className="td" onClick={(e) => e.stopPropagation()}>
                        {r.worth ? (
                          <button
                            type="button"
                            onClick={() => toggleMute(r.code)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${r.muted ? "bg-white text-slate-500 ring-slate-200" : "bg-violet-50 text-violet-800 ring-violet-200"}`}
                          >
                            {r.muted ? <BellOff size={12} /> : <Bell size={12} />}
                            {r.muted ? "Off" : `On ${fmtDate(r.remindOn)}`}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Price steady</span>
                        )}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={6} className="bg-slate-50/60 px-4 py-4">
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
                  <td colSpan={6} className="td py-8 text-center text-slate-500">
                    No item matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
