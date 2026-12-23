"use client";

// Admin dashboard: cash flow and sales trends side by side, each with a Week / Month switch and a
// "Full report" button (hover for a preview, click to open the full report in a new tab).

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { cashForecast } from "@/lib/erp/cashflow";
import { salesTrends } from "@/lib/erp/trends";
import { AreaChartBox, BarChartBox } from "@/components/charts";
import { Card } from "@/components/ui";
import { ChangeChip } from "@/components/TrendBits";
import { FullReportButton } from "@/components/FullView";
import { fmtMoney, fmtNum } from "@/lib/utils";

const Figure = ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
  <div className="min-w-0">
    <p className="text-[11px] text-slate-500">{label}</p>
    <p className={`truncate text-base font-semibold tabular-nums ${tone ?? "text-slate-900"}`}>{value}</p>
  </div>
);

type Span = "week" | "month";

/** a small Week | Month switch */
function SpanSwitch({ value, onChange, label }: { value: Span; onChange: (s: Span) => void; label: string }) {
  return (
    <div
      className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium"
      role="group"
      aria-label={label}
    >
      {(["week", "month"] as Span[]).map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={value === s}
          onClick={() => onChange(s)}
          className={`rounded-md px-3 py-1 ${value === s ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
        >
          {s === "week" ? "Week" : "Month"}
        </button>
      ))}
    </div>
  );
}

export default function AdminCashTrends({ base }: { base: string }) {
  const { data } = useStore();
  const [cashSpan, setCashSpan] = useState<Span>("week");
  const [salesSpan, setSalesSpan] = useState<Span>("week");
  const f = useMemo(() => cashForecast(data), [data]);
  const t = useMemo(() => salesTrends(data, salesSpan === "week" ? "7d" : "30d"), [data, salesSpan]);

  const h = cashSpan === "week" ? f.horizons.week : f.horizons.month;
  // the 13 weeks ahead, or the same grouped into months
  const bars = useMemo(() => {
    if (cashSpan === "week") return f.weeks;
    const m = new Map<string, { week: string; cashIn: number; cashOut: number }>();
    for (const w of f.weeks) {
      const k = w.from.slice(0, 7);
      const label = new Date(w.from + "T00:00:00").toLocaleDateString("en-CA", { month: "short" });
      const x = m.get(k) ?? { week: label, cashIn: 0, cashOut: 0 };
      x.cashIn += w.cashIn;
      x.cashOut += w.cashOut;
      m.set(k, x);
    }
    return [...m.values()];
  }, [f, cashSpan]);
  const lowWeek = f.lowest;
  const span = salesSpan === "week" ? "7 days" : "30 days";

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card
        title="Cash flow"
        subtitle="Cash inflows and outflows, by due date"
        action={<SpanSwitch value={cashSpan} onChange={setCashSpan} label="Cash flow: week or month" />}
      >
        <div className="rounded-2xl bg-gradient-to-br from-violet-50/80 via-white to-teal-50/60 p-3 ring-1 ring-violet-100">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-500">
            {cashSpan === "week" ? "This week" : "This month"}
          </p>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            <Figure label="Inflows" value={fmtMoney(h.cashIn)} tone="text-teal-700" />
            <Figure label="Outflows" value={fmtMoney(h.cashOut)} tone="text-rose-600" />
            <Figure label="Closing" value={fmtMoney(f.cashNow + h.net)} />
          </div>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Cash and bank now <span className="font-semibold text-slate-800">{fmtMoney(f.cashNow)}</span> ·
          lowest in the next 13 weeks{" "}
          <span className={`font-semibold ${lowWeek.balance < 0 ? "text-rose-600" : "text-slate-800"}`}>
            {fmtMoney(lowWeek.balance)}
          </span>{" "}
          ({lowWeek.week.toLowerCase() === "this week" ? "this week" : `week of ${lowWeek.week}`})
        </p>
        <div className="mt-2">
          <BarChartBox
            data={bars}
            xKey="week"
            money
            height={200}
            series={[
              { key: "cashIn", label: "Cash inflows", color: "#1baf7a" },
              { key: "cashOut", label: "Cash outflows", color: "#eb6834" },
            ]}
          />
        </div>
        <div className="table-foot no-print mt-3">
          <span>
            {f.lines.length} invoices, bills and orders
            {f.overdueIn > 0 && <> · {fmtMoney(f.overdueIn)} overdue receivables</>}
          </span>
          {/* the whole forecast: chart, totals and the money-in / money-out lists */}
          <FullReportButton
            href={`${base}/cash-forecast?full=1`}
            state={{ h: cashSpan }}
            label="Full report"
          />
        </div>
      </Card>

      <Card
        title="Sales trends"
        subtitle={`Last ${span} vs ${t.range.vs}`}
        action={<SpanSwitch value={salesSpan} onChange={setSalesSpan} label="Sales trends: week or month" />}
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Sales", value: fmtMoney(t.sales.cur), ch: t.sales.change },
            { label: "Bills", value: fmtNum(t.orders.cur), ch: t.orders.change },
            { label: "Average bill", value: fmtMoney(t.avg.cur), ch: t.avg.change },
            { label: "Basket size", value: `${t.basket.cur.toFixed(1)} items`, ch: t.basket.change },
          ].map((k) => (
            <div key={k.label} className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-100">
              <p className="text-[11px] text-slate-500">{k.label}</p>
              <p className="truncate text-base font-semibold tabular-nums text-slate-900">{k.value}</p>
              <div className="mt-1">
                <ChangeChip value={k.ch} />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4">
          <AreaChartBox
            data={t.daily}
            xKey="day"
            money
            height={228}
            series={[
              { key: "current", label: `Last ${span}`, color: "#2a78d6" },
              { key: "previous", label: `${span} before`, color: "#a3aebf" },
            ]}
          />
        </div>
        <div className="table-foot no-print mt-3">
          <span>Sales, bills, sections, stores and customers</span>
          <FullReportButton
            href={`${base}/trends?full=1`}
            state={{ period: salesSpan === "week" ? "7d" : "30d" }}
            label="Full report"
          />
        </div>
        {/* best sellers in the same period, with their own full report (the list only) */}
        <div className="mt-4 border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Top selling items</p>
          {t.top.length ? (
            <ol className="mt-2 divide-y divide-slate-100 text-sm">
              {t.top.slice(0, 5).map((m, i) => (
                <li key={m.key} className="flex items-center gap-3 py-1.5">
                  <span className="w-4 text-xs text-slate-400">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{m.label}</span>
                  <span className="text-xs tabular-nums text-slate-500">{fmtNum(m.qty)} sold</span>
                  <span className="w-24 text-right tabular-nums text-slate-900">{fmtMoney(m.cur)}</span>
                  <span className="w-16 text-right">
                    <ChangeChip value={m.change} />
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-sm text-slate-500">No sales in this period.</p>
          )}
          <div className="table-foot no-print mt-3">
            <span>
              Top {Math.min(5, t.top.length)} of {t.top.length} items
            </span>
            <FullReportButton
              href={`${base}/trends?full=1&only=${encodeURIComponent("nav:0:Top-Selling Items")}`}
              state={{ period: salesSpan === "week" ? "7d" : "30d" }}
              label="Full report"
            />
          </div>
        </div>
      </Card>
    </div>
  );
}
