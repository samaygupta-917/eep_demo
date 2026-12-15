"use client";

// A sales person's customers: credit left before taking an order, what's due and overdue, the last order,
// and one tap to take a new order or send a polite payment reminder.

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, MessageCircle, Search, ShoppingBag, Users, Wallet } from "lucide-react";
import { useStore } from "@/lib/store";
import { recs } from "@/lib/erp/ledger";
import { creditRows, reminderLink } from "@/lib/erp/credit";
import { isCounterCustomer } from "@/lib/erp/clientOrders";
import { Badge, NoAccess, PageHeader, StatCard, Table } from "@/components/ui";
import { fmtDate, fmtMoney } from "@/lib/utils";

const TONE = {
  "Over limit": "danger",
  "Near limit": "warn",
  Overdue: "warn",
  OK: "good",
  "No limit": "muted",
} as const;

export default function MyCustomersPage() {
  const { data, user } = useStore();
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "overdue" | "tight">("all");
  const rows = useMemo(() => {
    const lastOrder = new Map<string, string>();
    const mine = new Map<string, number>();
    const month = new Date().toLocaleDateString("en-CA").slice(0, 7);
    for (const r of recs(data, "sales-invoice")) {
      if (r.docstatus !== 1) continue;
      if ((lastOrder.get(r.customer) ?? "") < r.postingDate) lastOrder.set(r.customer, r.postingDate);
      if (r.createdBy === user?.name && String(r.postingDate).startsWith(month))
        mine.set(r.customer, (mine.get(r.customer) ?? 0) + (Number(r.grandTotal) || 0));
    }
    return creditRows(data)
      .filter((c) => !isCounterCustomer(c.name))
      .map((c) => ({ ...c, last: lastOrder.get(c.name) ?? "", mine: mine.get(c.name) ?? 0 }));
  }, [data, user]);
  if (user?.role !== "sales") return <NoAccess />;
  const s = q.trim().toLowerCase();
  const shown = rows
    .filter((r) => !s || r.name.toLowerCase().includes(s))
    .filter(
      (r) =>
        only === "all" ||
        (only === "overdue" ? r.overdue > 0 : r.status === "Over limit" || r.status === "Near limit"),
    )
    .sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name));
  const firm = data.settings.firmName;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My customers"
        subtitle="Check credit before you take an order, and chase what's overdue."
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard label="Customers" value={rows.length} icon={<Users size={16} />} />
        <StatCard
          label="Money due"
          value={fmtMoney(rows.reduce((t, r) => t + r.due, 0))}
          hint={`${fmtMoney(rows.reduce((t, r) => t + r.overdue, 0))} overdue`}
          icon={<Wallet size={16} />}
          tone="warn"
        />
        <StatCard
          label="Near or over their limit"
          value={rows.filter((r) => r.status === "Over limit" || r.status === "Near limit").length}
          hint="Talk to accounts before a big order"
          icon={<AlertTriangle size={16} />}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="input pl-9"
            placeholder="Search a customer"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {(
          [
            ["all", "All"],
            ["overdue", "Overdue"],
            ["tight", "Near limit"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setOnly(k)}
            className={`rounded-full px-3 py-1.5 text-sm ring-1 ${only === k ? "bg-ink-900 text-white ring-ink-900" : "text-slate-700 ring-slate-200 hover:bg-slate-50"}`}
          >
            {l}
          </button>
        ))}
      </div>
      <Table
        basic={false}
        preview={false}
        empty={!shown.length}
        head={
          <tr>
            <th className="th">Customer</th>
            <th className="th">Credit</th>
            <th className="th text-right">Due</th>
            <th className="th text-right">Overdue</th>
            <th className="th">Last order</th>
            <th className="th text-right">My sales this month</th>
            <th className="th" />
          </tr>
        }
      >
        {shown.map((r) => (
          <tr key={r.name}>
            <td className="td font-medium text-slate-800">{r.name}</td>
            <td className="td">
              <Badge tone={TONE[r.status]}>{r.status}</Badge>
              {r.limit > 0 && (
                <span className="block text-xs text-slate-500">
                  {fmtMoney(Math.max(0, r.limit - r.due))} left of {fmtMoney(r.limit)}
                </span>
              )}
            </td>
            <td className="td text-right">{fmtMoney(r.due)}</td>
            <td className="td text-right">
              {r.overdue > 0 ? (
                <span className="font-medium text-rose-700">
                  {fmtMoney(r.overdue)}
                  <span className="block text-xs font-normal text-slate-500">{r.oldestDays} days late</span>
                </span>
              ) : (
                "-"
              )}
            </td>
            <td className="td whitespace-nowrap">{r.last ? fmtDate(r.last) : "-"}</td>
            <td className="td text-right">{r.mine ? fmtMoney(r.mine) : "-"}</td>
            <td className="td">
              <div className="flex justify-end gap-1">
                <Link
                  href={`/sales/order?customer=${encodeURIComponent(r.name)}`}
                  className="btn-ghost px-2.5 py-1 text-xs"
                >
                  <ShoppingBag size={13} /> Order
                </Link>
                {r.overdue > 0 && (
                  <a
                    href={reminderLink(r, firm)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-ghost px-2.5 py-1 text-xs text-emerald-700"
                  >
                    <MessageCircle size={13} /> Remind
                  </a>
                )}
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
