"use client";

// Warehouse / wholesale dashboard: buying trends, purchase order tracking, and seasonal buying and pricing.

import { useMemo, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react";
import { useStore } from "@/lib/store";
import { buyingTrend, poTracking, seasonality } from "@/lib/erp/buying";
import { storeById } from "@/lib/erp/stores";
import { poValue } from "@/lib/perf";
import { fmtDate, fmtMoney } from "@/lib/utils";
import { Card } from "@/components/ui";
import { BarChartBox, LineChartBox } from "@/components/charts";
import { FullReportButton } from "@/components/FullView";

export default function BuyingPanel({ base, readOnly }: { base: string; readOnly?: boolean }) {
  const { data } = useStore();
  // all 12 months, busiest first or quietest first
  const [busyFirst, setBusyFirst] = useState(true);
  const [monthsOpen, setMonthsOpen] = useState(false);
  const trend = useMemo(() => buyingTrend(data), [data]);
  const season = useMemo(() => seasonality(data), [data]);
  const po = useMemo(() => poTracking(data), [data]);
  const sup = (id: string) => data.suppliers.find((s) => s.id === id)?.name ?? "-";
  const last = trend[10],
    prev = trend[9];
  const ch = prev?.buying ? Math.round(((last.buying - prev.buying) / prev.buying) * 1000) / 10 : null;

  return (
    <div className="space-y-6">
      <div
        className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"
        data-nav="Buying trend & PO tracking"
      >
        <Card
          title="Buying trend"
          subtitle="Stock bought each month (at cost) and purchase orders raised"
          action={
            ch !== null ? (
              <div className="text-right">
                <p className="text-xs text-slate-500">Last full month</p>
                <p className="text-sm font-semibold text-slate-900">{fmtMoney(last.buying)}</p>
              </div>
            ) : undefined
          }
        >
          <BarChartBox
            data={trend}
            xKey="month"
            money
            height={240}
            series={[
              { key: "buying", label: "Stock bought", color: "#9b8cf5" },
              { key: "poValue", label: "Purchase orders", color: "#4fd1c5" },
            ]}
          />
          <div className="table-foot no-print mt-3">
            <span>
              {ch !== null && (
                <>
                  {ch >= 0 ? "Up" : "Down"} {Math.abs(ch)}% on the month before
                </>
              )}
            </span>
            {!readOnly && (
              <FullReportButton href={`${base}/report/purchase-register?full=1`} label="Full report" />
            )}
          </div>
        </Card>

        <Card
          title="Purchase order tracking"
          subtitle={`${fmtMoney(po.openValue)} on order · ${po.dueThisWeek.length} due this week`}
        >
          <ul className="divide-y divide-slate-100 text-sm">
            {po.next.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">
                    {p.poNo} · {sup(p.supplierId)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {p.status === "pending"
                      ? `From ${storeById(data, p.storeId)?.storeName ?? "a store"}`
                      : `Expected ${fmtDate(p.expectedOn)}`}{" "}
                    · {fmtMoney(poValue(p))}
                  </p>
                </div>
              </li>
            ))}
            {!po.next.length && <li className="py-4 text-center text-slate-500">No open orders.</li>}
          </ul>
          <div className="table-foot no-print mt-3">
            <span>
              {po.pending.length} awaiting approval · {po.overdue.length} overdue
            </span>
            <FullReportButton
              href={`${base}/${readOnly ? "report/po-tracking" : "purchase-orders"}?full=1`}
              label="Full report"
            />
          </div>
        </Card>
      </div>

      <div data-nav="Seasonal buying & busiest months">
        <Card
          title="Seasonal buying and pricing"
          subtitle={`Average of ${season.years[2]}-${season.years[0]}. 100 = an average month. Buying index = stock bought; price level = average bill value.`}
        >
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <LineChartBox
              data={season.rows}
              xKey="month"
              height={240}
              series={[
                { key: "buyingIndex", label: "Buying index", color: "#9b8cf5" },
                { key: "priceIndex", label: "Price level index", color: "#f9b384" },
              ]}
            />
            <div className="self-start text-sm">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {busyFirst ? "Busiest buying months" : "Quietest buying months"}
                  </p>
                  <button
                    type="button"
                    onClick={() => setBusyFirst((x) => !x)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    title={busyFirst ? "Show the quietest first" : "Show the busiest first"}
                  >
                    {busyFirst ? <ArrowDownWideNarrow size={14} /> : <ArrowUpNarrowWide size={14} />}
                    {busyFirst ? "Busiest first" : "Quietest first"}
                  </button>
                </div>
                {/* same height as the chart; hover (or tap) to see all 12 months */}
                <div
                  className={`group relative mt-2 overflow-hidden transition-[max-height] duration-300 ease-out hover:max-h-[460px] ${monthsOpen ? "max-h-[460px]" : "max-h-[196px]"}`}
                  onClick={() => setMonthsOpen((x) => !x)}
                >
                  <ul className="space-y-0.5">
                    {[...season.rows]
                      .sort((a, b) =>
                        busyFirst ? b.buyingIndex - a.buyingIndex : a.buyingIndex - b.buyingIndex,
                      )
                      .map((p) => {
                        const top = Math.max(...season.rows.map((r) => r.buyingIndex)) || 1;
                        return (
                          <li key={p.month} className="flex items-center gap-3 py-[3px]">
                            <span className="w-9 font-medium text-slate-900">{p.month}</span>
                            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <span
                                className="block h-full rounded-full bg-violet-300"
                                style={{ width: `${(p.buyingIndex / top) * 100}%` }}
                              />
                            </span>
                            <span className="w-28 text-right tabular-nums text-slate-600">
                              {p.buyingIndex} · {fmtMoney(p.avgBuying)}
                            </span>
                          </li>
                        );
                      })}
                  </ul>
                  {!monthsOpen && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-10 items-end justify-center bg-gradient-to-t from-white to-transparent text-[11px] text-slate-400 transition-opacity group-hover:opacity-0">
                      hover to see all 12 months
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
          {!readOnly && (
            <div className="table-foot no-print mt-3">
              <span>Buying index and price level for every month, and the best time to buy each item</span>
              <FullReportButton href={`${base}/buy-timing?full=1`} label="Full report" />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
