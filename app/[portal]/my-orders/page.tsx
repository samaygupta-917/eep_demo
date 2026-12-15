"use client";

// A sales person's own client orders: the invoice, how much is still unpaid, and where the goods are.

import { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Search, ShoppingBag, Wallet } from "lucide-react";
import { useStore } from "@/lib/store";
import { recs } from "@/lib/erp/ledger";
import { creditRows } from "@/lib/erp/credit";
import { Badge, NoAccess, PageHeader, StatCard, Table } from "@/components/ui";
import ExportMenu from "@/components/ExportMenu";
import { fmtDate, fmtMoney } from "@/lib/utils";

export default function MyOrdersPage() {
  const { data, user } = useStore();
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    if (!user) return [];
    const unpaid = new Map<string, number>();
    for (const c of creditRows(data)) for (const b of c.bills) unpaid.set(b.voucherNo, b.outstanding);
    const picks = recs(data, "pick-list").filter((p) => p.purpose === "Delivery");
    return recs(data, "sales-invoice")
      .filter((r) => r.docstatus === 1 && r.createdBy === user.name)
      .map((r) => {
        const pick = picks.find((p) => p.against === r.name);
        const due = unpaid.get(r.name) ?? 0;
        return {
          id: r.id as string,
          no: r.name as string,
          date: r.postingDate as string,
          customer: r.customer as string,
          total: Number(r.grandTotal) || 0,
          due,
          delivery: !pick ? "No picking list" : pick.docstatus === 1 ? "Picked, ready to go" : "Being picked",
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
  }, [data, user]);
  if (user?.role !== "sales") return <NoAccess />;
  const s = q.trim().toLowerCase();
  const shown = rows.filter(
    (r) => !s || r.customer.toLowerCase().includes(s) || r.no.toLowerCase().includes(s),
  );
  const month = new Date().toLocaleDateString("en-CA").slice(0, 7);
  const thisMonth = rows.filter((r) => r.date.startsWith(month));

  return (
    <div className="space-y-6">
      <PageHeader
        title="My orders"
        subtitle="Client orders you took: the invoice, what's still unpaid, and whether the warehouse has picked it."
        actions={
          <>
            <ExportMenu
              filename="my-orders"
              sheet="Orders"
              rows={() =>
                shown.map((r) => ({
                  Invoice: r.no,
                  Date: r.date,
                  Customer: r.customer,
                  Total: r.total,
                  Unpaid: r.due,
                  Delivery: r.delivery,
                }))
              }
            />
            <Link href="/sales/order" className="btn-primary">
              <ShoppingBag size={16} /> New order
            </Link>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard
          label="Orders this month"
          value={thisMonth.length}
          hint={fmtMoney(thisMonth.reduce((t, r) => t + r.total, 0))}
          icon={<ClipboardCheck size={16} />}
        />
        <StatCard
          label="Still unpaid"
          value={fmtMoney(rows.reduce((t, r) => t + r.due, 0))}
          hint={`${rows.filter((r) => r.due > 0).length} invoices`}
          icon={<Wallet size={16} />}
          tone={rows.some((r) => r.due > 0) ? "warn" : "good"}
        />
        <StatCard
          label="Being picked"
          value={rows.filter((r) => r.delivery === "Being picked").length}
          hint="In the warehouse now"
          icon={<ShoppingBag size={16} />}
        />
      </div>
      <div className="relative max-w-sm">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          className="input pl-9"
          placeholder="Customer or invoice no."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <Table
        basic={false}
        preview={false}
        empty={!shown.length}
        head={
          <tr>
            <th className="th">Invoice</th>
            <th className="th">Date</th>
            <th className="th">Customer</th>
            <th className="th text-right">Total</th>
            <th className="th text-right">Unpaid</th>
            <th className="th">Delivery</th>
          </tr>
        }
      >
        {shown.map((r) => (
          <tr key={r.id}>
            <td className="td">
              <Link
                href={`/sales/app/sales-invoice/${r.id}`}
                className="font-medium text-slate-800 hover:text-teal-700"
              >
                {r.no}
              </Link>
            </td>
            <td className="td whitespace-nowrap">{fmtDate(r.date)}</td>
            <td className="td">{r.customer}</td>
            <td className="td text-right">{fmtMoney(r.total)}</td>
            <td className="td text-right">
              {r.due > 0 ? (
                <span className="font-medium text-amber-700">{fmtMoney(r.due)}</span>
              ) : (
                <span className="text-emerald-700">Paid</span>
              )}
            </td>
            <td className="td">
              <Badge
                tone={
                  r.delivery === "Being picked" ? "warn" : r.delivery.startsWith("Picked") ? "good" : "muted"
                }
              >
                {r.delivery}
              </Badge>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
