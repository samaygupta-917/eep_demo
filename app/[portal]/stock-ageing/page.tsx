"use client";

import { isHeadOffice } from "@/lib/perms";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { AGE_BUCKETS, stockAgeing } from "@/lib/erp/ageing";
import { Badge, Card, NoAccess, PageHeader, StatCard, TabButtons, Table } from "@/components/ui";
import { SECTION_META, fmtDate, fmtMoney, fmtNum } from "@/lib/utils";
import { readFullViewState } from "@/components/FullView";

type Tab = "all" | "dead" | "old" | "slow";

export default function StockAgeingPage() {
  const { data, user } = useStore();
  const carried = useMemo(() => readFullViewState<{ tab: Tab; q: string }>(), []);
  const [tab, setTab] = useState<Tab>(carried.tab ?? "dead");
  const [q, setQ] = useState(carried.q ?? "");
  const rows = useMemo(
    () => stockAgeing(data).sort((a, b) => b.buckets.a90p - a.buckets.a90p || b.value - a.value),
    [data],
  );
  if (!isHeadOffice(user) && user!.role !== "executive") return <NoAccess />;

  const total = rows.reduce((s, r) => s + r.value, 0);
  const sumB = (k: (typeof AGE_BUCKETS)[number]["key"]) => rows.reduce((s, r) => s + r.buckets[k], 0);
  const dead = rows.filter((r) => r.status === "Dead");
  const sections = [...new Set(rows.map((r) => r.section))]
    .map((key) => {
      const rs = rows.filter((r) => r.section === key);
      const b = Object.fromEntries(
        AGE_BUCKETS.map((x) => [x.key, rs.reduce((s, r) => s + r.buckets[x.key], 0)]),
      ) as Record<(typeof AGE_BUCKETS)[number]["key"], number>;
      return { key, value: rs.reduce((s, r) => s + r.value, 0), old: b.a90p, b };
    })
    .sort((a, b) => b.value - a.value);
  const old = rows.filter((r) => r.buckets.a90p > 0);
  const list = (
    tab === "dead"
      ? dead
      : tab === "old"
        ? old
        : tab === "slow"
          ? rows.filter((r) => r.status === "Slow")
          : rows
  ).filter((r) => (r.name + r.code).toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Stock ageing"
        subtitle="How long our stock has been sitting (oldest receipts used up first), and what hasn't sold. Old and dead stock is cash stuck on the shelf: discount it, run a scheme, or send it to the store that sells it."
      />

      <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
        <StatCard label="Stock value" value={fmtMoney(total)} hint={`${rows.length} items in stock`} />
        <StatCard
          label="Older than 90 days"
          value={fmtMoney(sumB("a90p"))}
          tone="danger"
          hint={`${total ? Math.round((sumB("a90p") / total) * 100) : 0}% of all stock`}
        />
        <StatCard
          label="Dead stock"
          value={fmtMoney(dead.reduce((s, r) => s + r.value, 0))}
          tone="warn"
          hint={`${dead.length} items not sold in 60+ days`}
        />
        <StatCard
          label="Slow movers"
          value={rows.filter((r) => r.status === "Slow").length}
          hint="Last sold 31-60 days ago"
        />
      </div>

      {/* the whole stock on one bar, then the age bands and where the old stock sits */}
      <Card title="Stock value by age" subtitle="Value at cost, oldest receipts used up first">
        <div className="flex h-4 overflow-hidden rounded-full bg-slate-100">
          {AGE_BUCKETS.map((b) =>
            sumB(b.key) > 0 ? (
              <span
                key={b.key}
                title={`${b.label}: ${fmtMoney(sumB(b.key))}`}
                style={{ width: `${(sumB(b.key) / (total || 1)) * 100}%`, background: b.color }}
              />
            ) : null,
          )}
        </div>
        <div className="mt-5 grid gap-8 lg:grid-cols-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="pb-2 font-semibold">Age band</th>
                <th className="pb-2 text-right font-semibold">Items</th>
                <th className="pb-2 text-right font-semibold">Value ($)</th>
                <th className="pb-2 text-right font-semibold">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {AGE_BUCKETS.map((b) => (
                <tr key={b.key}>
                  <td className="py-2.5">
                    <span className="inline-flex items-center gap-2 font-medium text-slate-900">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} />
                      {b.label}
                    </span>
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-slate-600">
                    {rows.filter((r) => r.buckets[b.key] > 0).length}
                  </td>
                  <td className="py-2.5 text-right font-medium tabular-nums">{fmtMoney(sumB(b.key))}</td>
                  <td className="py-2.5 text-right tabular-nums text-slate-600">
                    {total ? Math.round((sumB(b.key) / total) * 100) : 0}%
                  </td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="pt-2.5">Total</td>
                <td className="pt-2.5 text-right tabular-nums">{rows.length}</td>
                <td className="pt-2.5 text-right tabular-nums">{fmtMoney(total)}</td>
                <td className="pt-2.5 text-right tabular-nums">100%</td>
              </tr>
            </tbody>
          </table>
          <div>
            <p className="pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">By section</p>
            <ul className="space-y-3">
              {sections.map((sec) => (
                <li key={sec.key}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="inline-flex items-center gap-2 font-medium text-slate-900">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ background: SECTION_META[sec.key]?.color }}
                      />
                      {SECTION_META[sec.key]?.label ?? sec.key}
                    </span>
                    <span className="tabular-nums text-slate-600">
                      {fmtMoney(sec.value)}
                      {sec.old > 0 && (
                        <span className="ml-2 text-xs text-red-600">{fmtMoney(sec.old)} 90+</span>
                      )}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <div data-nav="Item ageing">
        <div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <TabButtons
              tabs={[
                { id: "dead", label: "Dead stock", count: dead.length },
                { id: "old", label: "90+ days", count: old.length },
                { id: "slow", label: "Slow", count: rows.filter((r) => r.status === "Slow").length },
                { id: "all", label: "All", count: rows.length },
              ]}
              active={tab}
              onChange={setTab}
            />
            <input
              className="input max-w-[220px]"
              placeholder="Search item…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="card mt-5 overflow-hidden p-0">
            <Table
              basic={false}
              fullState={{ tab, q }}
              empty={!list.length}
              head={
                <tr>
                  <th className="th">SKU / Item</th>
                  <th className="th text-right">On-hand Qty</th>
                  <th className="th text-right">Value ($)</th>
                  <th className="th">Ageing</th>
                  <th className="th">Last Sale Date</th>
                  <th className="th">Status</th>
                </tr>
              }
            >
              {list.map((r) => (
                <tr key={r.code}>
                  <td className="td">
                    <p className="font-medium text-slate-900">{r.name}</p>
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: SECTION_META[r.section]?.color }}
                      />
                      {SECTION_META[r.section]?.label} · {r.code}
                    </p>
                  </td>
                  <td className="td text-right tabular-nums">
                    {fmtNum(r.qty)} {r.uom}
                  </td>
                  <td className="td text-right font-medium tabular-nums">{fmtMoney(r.value)}</td>
                  <td className="td min-w-[150px]">
                    {/* how the value splits across the age buckets */}
                    <div
                      className="flex h-2 overflow-hidden rounded-full bg-slate-900/[0.05]"
                      title={`Oldest: ${r.oldestDays} days`}
                    >
                      {AGE_BUCKETS.map((b) =>
                        r.buckets[b.key] > 0 ? (
                          <span
                            key={b.key}
                            style={{
                              width: `${(r.buckets[b.key] / r.value) * 100}%`,
                              background: b.color,
                            }}
                          />
                        ) : null,
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">oldest {r.oldestDays} days</p>
                  </td>
                  <td className="td text-sm">
                    {r.lastSold ? (
                      <>
                        {fmtDate(r.lastSold)}
                        <span className="block text-xs text-slate-500">{r.daysSinceSale} days ago</span>
                      </>
                    ) : (
                      <span className="text-slate-400">Never</span>
                    )}
                  </td>
                  <td className="td">
                    <Badge tone={r.status === "Dead" ? "danger" : r.status === "Slow" ? "warn" : "good"}>
                      {r.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </Table>
          </div>
        </div>
      </div>
    </div>
  );
}
