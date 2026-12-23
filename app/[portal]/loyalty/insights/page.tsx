"use client";

// Customer insights: who your members are, how often they come, and which ones need attention.

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Megaphone,
  Repeat2,
  Search,
  SlidersHorizontal,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { canAny, isHeadOffice } from "@/lib/perms";
import {
  EMPTY_FILTER,
  SEGMENTS,
  SEGMENT_COLOR,
  SEGMENT_ORDER,
  applyFilter,
  canCampaign,
  customerRows,
  filterChips,
  tagList,
  type CustomerFilter,
  newVsRepeat,
  segmentTrend,
  visitsByWeekday,
  type CustomerRow,
  type Segment,
} from "@/lib/erp/engage";
import { pointsLabel } from "@/lib/erp/loyalty";
import LoyaltyNav from "@/components/loyalty/LoyaltyNav";
import ExportMenu from "@/components/ExportMenu";
import CustomerFilters from "@/components/loyalty/CustomerFilters";
import { recs } from "@/lib/erp/ledger";
import { BarChartBox, DonutChart } from "@/components/charts";
import { Card, NoAccess, PageHeader, StatCard, Table } from "@/components/ui";
import { fmtDate, fmtMoney } from "@/lib/utils";

export default function InsightsPage() {
  const router = useRouter();
  const { data, user } = useStore();
  const rows = useMemo(() => customerRows(data), [data]);
  const segTrend = useMemo(() => segmentTrend(data), [data]);
  const [f, setF] = useState<CustomerFilter>(EMPTY_FILTER);
  const [panel, setPanel] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const shown = useMemo(() => applyFilter(rows, f).sort((a, b) => b.spend - a.spend), [rows, f]);
  // the charts follow the filter: pick "New" and they show only new members
  const filtered = JSON.stringify(f) !== JSON.stringify(EMPTY_FILTER);
  const only = useMemo(() => (filtered ? new Set(shown.map((r) => r.m.id)) : undefined), [filtered, shown]);
  const trend = useMemo(() => newVsRepeat(data, 12, new Date(), only), [data, only]);
  const week = useMemo(() => visitsByWeekday(data, new Date(), only), [data, only]);
  const segKeys = f.segments.length ? SEGMENT_ORDER.filter((k) => f.segments.includes(k)) : SEGMENT_ORDER;
  if (!isHeadOffice(user) || !canAny(user, ["loyalty.design", "loyalty.live", "money"])) return <NoAccess />;
  const P = pointsLabel(data);

  const bought = rows.filter((r) => r.visits);
  const recent = rows.filter((r) => r.daysSince !== null && r.daysSince <= 30).length;
  const repeaters = bought.filter((r) => r.visits >= 2);
  const avg = (list: CustomerRow[]) =>
    list.length ? list.reduce((s, r) => s + r.avgBill, 0) / list.length : 0;
  const count = (s: Segment) => rows.filter((r) => r.segment === s).length;

  const stores = recs(data, "store").map((x) => ({
    id: x.id as string,
    name: (x.storeName ?? x.name) as string,
  }));
  const storeName = (id: string) => stores.find((x) => x.id === id)?.name ?? id;
  const chips = filterChips(f, storeName);
  const onlySeg = chips.length === 1 && f.segments.length === 1 && !f.q.trim() ? f.segments[0] : null;
  const sendTo = (ids: string[]) => router.push(`/admin/loyalty/campaigns?ids=${ids.join(",")}`);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer insights"
        subtitle="Who your members are, how often they come back, and which ones need a nudge."
        actions={
          <ExportMenu
            filename="customer-insights"
            sheet="Customers"
            rows={() =>
              shown.map((r) => ({
                Name: r.m.name,
                Phone: r.m.phone,
                Email: r.m.email,
                Segment: SEGMENTS[r.segment].label,
                Tags: r.tags.join(", "),
                Gender: r.gender,
                Visits: r.visits,
                "Total spend": r.spend,
                "Avg bill": r.avgBill,
                "First visit": r.firstVisit,
                "Last visit": r.lastVisit,
                "Spend level": r.spendLevel,
                "Shops on": r.dayPref,
                "Time of day": r.timePref,
                [P]: r.points,
                "Agreed to messages": r.m.optIn ? "Yes" : "No",
              }))
            }
          />
        }
      />
      <LoyaltyNav />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Members"
          value={rows.length}
          hint={`${bought.length} have shopped`}
          icon={<Users size={16} />}
        />
        <StatCard
          label="Shopped in the last 30 days"
          value={recent}
          hint={`${Math.round((recent / Math.max(1, rows.length)) * 100)}% of members`}
          icon={<CalendarClock size={16} />}
          tone="good"
        />
        <StatCard
          label="Came back more than once"
          value={`${Math.round((repeaters.length / Math.max(1, bought.length)) * 100)}%`}
          hint={`${repeaters.length} of ${bought.length} members who shopped`}
          icon={<Repeat2 size={16} />}
        />
        <StatCard
          label="Average bill"
          value={fmtMoney(avg(repeaters))}
          hint={`Repeat customers · first-timers ${fmtMoney(avg(bought.filter((r) => r.visits === 1)))}`}
          icon={<UserCheck size={16} />}
        />
      </div>

      <section>
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Segments</h2>
            <p className="text-sm text-slate-500">
              Worked out from every member&apos;s visits. Click one to see who&apos;s in it.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {SEGMENT_ORDER.map((k) => {
            const meta = SEGMENTS[k];
            const n = count(k);
            const on = f.segments.length === 1 && f.segments[0] === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setF({ ...f, segments: on ? [] : [k] })}
                className={`group rounded-2xl p-4 text-left ring-1 transition ${on ? "bg-ink-900 text-white ring-ink-900" : "bg-white ring-slate-200 hover:ring-slate-300"}`}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
                  {meta.label}
                </span>
                <span className="mt-2 block text-2xl font-semibold">{n}</span>
                <span className={`mt-1 block text-xs ${on ? "text-white/70" : "text-slate-500"}`}>
                  {meta.hint}
                </span>
                <span className={`mt-2 block text-xs font-medium ${on ? "text-teal-200" : "text-teal-700"}`}>
                  {meta.idea}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card
          title="Monthly Segment Trend"
          subtitle={
            f.segments.length
              ? `${segKeys.map((k) => SEGMENTS[k].label).join(", ")} members at the end of each month`
              : "Where every member stood at the end of each month: new, loyal, at risk, lost …"
          }
        >
          <BarChartBox
            key={segKeys.join(",")}
            data={segTrend}
            xKey="label"
            stacked
            height={280}
            series={segKeys.map((k) => ({ key: k, label: SEGMENTS[k].label, color: SEGMENT_COLOR[k] }))}
          />
        </Card>
        <Card title="Segments today" subtitle="Click a slice to see who's in it">
          <DonutChart
            height={280}
            unit="members"
            centerLabel="Members"
            onSelect={(x) => {
              const k = SEGMENT_ORDER.find((s) => SEGMENTS[s].label === x.label);
              if (k) setF({ ...EMPTY_FILTER, segments: [k] });
            }}
            data={SEGMENT_ORDER.map((k) => ({
              label: SEGMENTS[k].label,
              value: count(k),
              color: SEGMENT_COLOR[k],
            }))}
          />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card
          title="New vs repeat customers"
          subtitle={
            filtered
              ? `Only the ${shown.length} members in your filter: first visit vs coming back`
              : "Members who shopped each month: first visit vs coming back"
          }
        >
          <BarChartBox
            data={trend}
            xKey="label"
            stacked
            height={260}
            series={[
              { key: "repeat", label: "Repeat", color: "#0f766e" },
              { key: "new", label: "New", color: "#7dd3c0" },
            ]}
          />
        </Card>
        <Card
          title="Busiest days"
          subtitle={
            filtered
              ? `Visits by the ${shown.length} members in your filter, last 90 days`
              : "Member visits by weekday, last 90 days"
          }
        >
          <BarChartBox
            data={week}
            xKey="day"
            height={260}
            series={[{ key: "visits", label: "Visits", color: "#6366f1" }]}
          />
        </Card>
      </div>

      <Card
        title={`Customers (${shown.length})`}
        subtitle="Filter, then send a campaign to exactly these people"
        action={
          canCampaign(user) && (
            <button
              type="button"
              className="btn-primary"
              disabled={!shown.length}
              onClick={() =>
                picked.size
                  ? sendTo([...picked])
                  : onlySeg
                    ? router.push(`/admin/loyalty/campaigns?segment=${onlySeg}`)
                    : sendTo(shown.map((r) => r.m.id))
              }
            >
              <Megaphone size={15} />
              {picked.size
                ? `Send campaign to ${picked.size} picked`
                : `Send campaign to these ${shown.length}`}
            </button>
          )
        }
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Name, phone or email"
              value={f.q}
              onChange={(e) => setF({ ...f, q: e.target.value })}
            />
          </div>
          <button type="button" className="btn-ghost" onClick={() => setPanel(true)}>
            <SlidersHorizontal size={15} /> Filters
            {chips.length > 0 && (
              <span className="ml-1 rounded-full bg-ink-900 px-1.5 text-xs text-white">{chips.length}</span>
            )}
          </button>
        </div>
        {chips.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {chips.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => setF(c.clear(f))}
                className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-100"
              >
                {c.label} <X size={12} />
              </button>
            ))}
            <button
              type="button"
              className="ml-1 text-xs font-medium text-slate-500 hover:underline"
              onClick={() => setF({ ...EMPTY_FILTER, q: f.q })}
            >
              Clear all
            </button>
          </div>
        )}
        <Table
          basic={false}
          empty={!shown.length}
          head={
            <tr>
              <th className="th w-8">
                <input
                  type="checkbox"
                  aria-label="Pick all"
                  checked={shown.length > 0 && shown.every((r) => picked.has(r.m.id))}
                  onChange={(e) =>
                    setPicked(e.target.checked ? new Set(shown.map((r) => r.m.id)) : new Set())
                  }
                />
              </th>
              <th className="th">Member</th>
              <th className="th">Segment</th>
              <th className="th">Tags</th>
              <th className="th text-right">Visits</th>
              <th className="th text-right">Spend</th>
              <th className="th text-right">Avg bill</th>
              <th className="th">Last visit</th>
              <th className="th">Habits</th>
              <th className="th text-right">{P}</th>
            </tr>
          }
        >
          {shown.map((r) => (
            <tr key={r.m.id}>
              <td className="td">
                <input
                  type="checkbox"
                  aria-label={`Pick ${r.m.name}`}
                  checked={picked.has(r.m.id)}
                  onChange={(e) => {
                    const n = new Set(picked);
                    if (e.target.checked) n.add(r.m.id);
                    else n.delete(r.m.id);
                    setPicked(n);
                  }}
                />
              </td>
              <td className="td">
                <Link
                  href={`/admin/loyalty/${r.m.id}`}
                  className="font-medium text-slate-800 hover:text-teal-700"
                >
                  {r.m.name}
                </Link>
                <span className="block text-xs text-slate-500">
                  {r.m.phone}
                  {!r.m.optIn && " · no messages"}
                </span>
              </td>
              <td className="td">
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${SEGMENTS[r.segment].tone}`}
                >
                  {SEGMENTS[r.segment].label}
                </span>
              </td>
              <td className="td">
                <span className="flex max-w-[220px] flex-wrap gap-1">
                  {r.tags.length ? (
                    r.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"
                      >
                        {t}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400">-</span>
                  )}
                </span>
              </td>

              <td className="td text-right">{r.visits}</td>
              <td className="td text-right">{fmtMoney(r.spend)}</td>
              <td className="td text-right">
                {fmtMoney(r.avgBill)}
                <span className="block text-xs text-slate-500">{r.spendLevel}</span>
              </td>
              <td className="td whitespace-nowrap">
                {r.lastVisit ? fmtDate(r.lastVisit) : "-"}
                {r.daysSince !== null && (
                  <span className="block text-xs text-slate-500">{r.daysSince} days ago</span>
                )}
              </td>
              <td className="td text-xs text-slate-600">
                {r.dayPref !== "-" ? `${r.dayPref}s · ${r.timePref}` : "-"}
              </td>
              <td className="td text-right">{r.points.toLocaleString("en-CA")}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <CustomerFilters
        open={panel}
        f={f}
        set={setF}
        onClose={() => setPanel(false)}
        count={shown.length}
        tags={tagList(data)}
        stores={stores}
      />
    </div>
  );
}
