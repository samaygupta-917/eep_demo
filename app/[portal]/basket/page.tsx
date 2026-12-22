"use client";

// Basket & bill: average bill, items per bill and average item price at the counters,
// compared with the period before, broken down by store, staff, hour and item group, with tips.

import { useMemo, useState } from "react";
import { Lightbulb } from "lucide-react";
import { isHeadOffice } from "@/lib/perms";
import { useStore } from "@/lib/store";
import { recs } from "@/lib/erp/ledger";
import { basketReport, basketTips, change } from "@/lib/erp/basket";
import { BarChartBox, LineChartBox } from "@/components/charts";
import { Card, NoAccess, PageHeader, StatCard, Table, TabButtons } from "@/components/ui";
import { ChangeChip } from "@/components/TrendBits";
import ExportMenu from "@/components/ExportMenu";
import { fmtMoney } from "@/lib/utils";

const PERIODS = [
  { id: "1", label: "Today" },
  { id: "7", label: "Last 7 days" },
  { id: "30", label: "Last 30 days" },
] as const;
type P = (typeof PERIODS)[number]["id"];

export default function BasketPage() {
  const { data, user } = useStore();
  const [period, setPeriod] = useState<P>("7");
  const [storeId, setStoreId] = useState("");
  const r = useMemo(() => basketReport(data, Number(period), storeId || undefined), [data, period, storeId]);
  const tips = useMemo(() => basketTips(r), [r]);
  if (!isHeadOffice(user) && user!.role !== "executive") return <NoAccess />;

  const stores = recs(data, "store");
  const c = r.cur;
  const p = r.prev;
  const vs = period === "1" ? "vs yesterday" : `vs the ${period} days before`;
  const chip = (now: number, before: number) => (
    <span className="flex items-center gap-1.5">
      <ChangeChip value={p.bills ? change(now, before) : null} />
      <span>{p.bills ? vs : "nothing to compare yet"}</span>
    </span>
  );
  const rowsOf = (list: typeof r.byStore) =>
    list.map((x) => (
      <tr key={String(x.key)}>
        <td className="td font-medium text-slate-900">{x.label}</td>
        <td className="td text-right">{x.bills}</td>
        <td className="td text-right">{fmtMoney(x.atv)}</td>
        <td className="td text-right">{x.abs.toFixed(2)}</td>
        <td className="td text-right">{fmtMoney(x.aip)}</td>
        <td className="td text-right">{x.single}%</td>
      </tr>
    ));
  const head = (first: string) => (
    <tr>
      <th className="th">{first}</th>
      <th className="th text-right">Bills</th>
      <th className="th text-right">Average bill</th>
      <th className="th text-right">Items a bill</th>
      <th className="th text-right">Avg item price</th>
      <th className="th text-right">One-item bills</th>
    </tr>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Basket & bill"
        subtitle="Average bill = items a bill × average item price. Counter bills only, before tax, returns left out."
        actions={
          <ExportMenu
            filename={`basket-${period}d-${storeId || "all"}`}
            sheet="Basket & bill"
            rows={() => [
              ...r.byStore.map((x) => ({ View: "Store", Name: x.label, ...nums(x) })),
              ...r.byStaff.map((x) => ({ View: "Staff", Name: x.label, ...nums(x) })),
              ...r.byHour.map((x) => ({ View: "Hour", Name: x.label, ...nums(x) })),
            ]}
          />
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <TabButtons tabs={[...PERIODS]} active={period} onChange={setPeriod} />
        <select
          className="input w-auto"
          aria-label="Store"
          value={storeId}
          onChange={(e) => setStoreId(e.target.value)}
        >
          <option value="">All counters</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {String(s.storeName ?? s.name)}
            </option>
          ))}
        </select>
        <span className="text-sm text-slate-500">
          {c.bills} bills · {fmtMoney(c.sales)} · {c.units} items
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Average bill (ATV)" value={fmtMoney(c.atv)} hint={chip(c.atv, p.atv)} />
        <StatCard label="Basket size (items a bill)" value={c.abs.toFixed(2)} hint={chip(c.abs, p.abs)} />
        <StatCard label="Average item price" value={fmtMoney(c.aip)} hint={chip(c.aip, p.aip)} />
        <StatCard
          label="One-item bills"
          value={`${c.single}%`}
          tone={c.single >= 20 ? "warn" : "default"}
          hint={p.bills ? `${p.single}% ${vs}` : "Bills with a single item"}
        />
      </div>

      {period !== "1" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Daily ATV & Average Item Price">
            <LineChartBox
              data={r.byDay}
              xKey="label"
              money
              height={240}
              series={[
                { key: "atv", label: "Average bill", color: "#7c3aed" },
                { key: "aip", label: "Avg item price", color: "#14b8a6" },
              ]}
            />
          </Card>
          <Card title="Daily Basket Size (ABS)">
            <BarChartBox
              data={r.byDay}
              xKey="label"
              height={240}
              series={[{ key: "abs", label: "Items a bill", color: "#f59e0b" }]}
            />
          </Card>
        </div>
      )}

      {tips.length > 0 && (
        <Card title="Basket Growth Opportunities" subtitle="Picked out of the numbers on this page">
          <ul className="grid gap-3 md:grid-cols-2">
            {tips.map((t) => (
              <li key={t.title} className="flex gap-3 rounded-xl bg-amber-50/60 p-3 ring-1 ring-amber-100">
                <Lightbulb size={18} className="mt-0.5 shrink-0 text-amber-500" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">{t.title}</p>
                  <p className="text-sm text-slate-600">{t.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="space-y-6">
        <Card title="Basket Metrics by Store">
          <Table empty={!r.byStore.length} head={head("Store")}>
            {rowsOf(r.byStore)}
          </Table>
        </Card>
        <Card title="Basket Metrics by Staff">
          <Table empty={!r.byStaff.length} head={head("Staff")}>
            {rowsOf(r.byStaff)}
          </Table>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Hourly Average Transaction Value">
          <BarChartBox
            data={r.byHour}
            xKey="label"
            money
            height={240}
            series={[{ key: "atv", label: "Average bill", color: "#7c3aed" }]}
          />
        </Card>
        <Card title="Item Group Contribution" subtitle="Which groups lift the average item price">
          <Table
            empty={!r.byGroup.length}
            head={
              <tr>
                <th className="th">Group</th>
                <th className="th text-right">Items sold</th>
                <th className="th text-right">Sales</th>
                <th className="th text-right">Avg item price</th>
              </tr>
            }
          >
            {r.byGroup.map((g) => (
              <tr key={g.group}>
                <td className="td font-medium text-slate-900">{g.group}</td>
                <td className="td text-right">{g.units}</td>
                <td className="td text-right">{fmtMoney(g.sales)}</td>
                <td className="td text-right">{fmtMoney(g.aip)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>

      <Card
        title="Frequently Bought Together"
        subtitle="Item pairs that turn up in the same bill: ideas for combos and shelf spots"
      >
        <Table
          empty={!r.pairs.length}
          head={
            <tr>
              <th className="th">Item</th>
              <th className="th">Goes with</th>
              <th className="th text-right">Bills with both</th>
            </tr>
          }
        >
          {r.pairs.map((x) => (
            <tr key={x.a + x.b}>
              <td className="td">{x.aName}</td>
              <td className="td">{x.bName}</td>
              <td className="td text-right">{x.bills}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

const nums = (x: {
  bills: number;
  atv: number;
  abs: number;
  aip: number;
  single: number;
  sales: number;
}) => ({
  Bills: x.bills,
  Sales: x.sales,
  "Average bill": x.atv,
  "Items a bill": x.abs,
  "Avg item price": x.aip,
  "One-item bills %": x.single,
});
