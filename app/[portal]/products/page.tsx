"use client";

// Products & prices for a sales person: what's free to sell in the warehouse and the selling price.
// Cost prices and margins are never shown here.

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, ShoppingBag } from "lucide-react";
import { useStore } from "@/lib/store";
import { availability } from "@/lib/erp/clientOrders";
import { Badge, NoAccess, PageHeader, Table } from "@/components/ui";
import ExportMenu from "@/components/ExportMenu";
import { fmtMoney } from "@/lib/utils";

export default function ProductsPage() {
  const { data, user } = useStore();
  const all = useMemo(() => availability(data), [data]);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("all");
  const [inStock, setInStock] = useState(true);
  if (user?.role !== "sales") return <NoAccess />;
  const groups = [...new Set(all.map((a) => a.group).filter(Boolean))].sort();
  const s = q.trim().toLowerCase();
  const shown = all.filter(
    (a) =>
      (group === "all" || a.group === group) &&
      (!inStock || a.free > 0) &&
      (!s ||
        a.name.toLowerCase().includes(s) ||
        a.code.toLowerCase().includes(s) ||
        a.group.toLowerCase().includes(s)),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products & prices"
        subtitle="What's free to sell in the warehouse right now, and the price to quote."
        actions={
          <>
            <ExportMenu
              filename="price-list"
              sheet="Prices"
              rows={() =>
                shown.map((a) => ({
                  Product: a.name,
                  Code: a.code,
                  Group: a.group,
                  "Free to sell": a.free,
                  Unit: a.uom,
                  Price: a.price,
                }))
              }
            />
            <Link href="/sales/order" className="btn-primary">
              <ShoppingBag size={16} /> New order
            </Link>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="input pl-9"
            placeholder="Search a product"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          className="input w-auto"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          aria-label="Category"
        >
          <option value="all">All categories</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} /> Only in
          stock
        </label>
      </div>
      <Table
        basic={false}
        preview={false}
        empty={!shown.length}
        head={
          <tr>
            <th className="th">Product</th>
            <th className="th">Category</th>
            <th className="th text-right">Free to sell</th>
            <th className="th text-right">Price</th>
          </tr>
        }
      >
        {shown.map((a) => (
          <tr key={a.code}>
            <td className="td">
              <span className="font-medium text-slate-800">{a.name}</span>
              <span className="block text-xs text-slate-500">{a.code}</span>
            </td>
            <td className="td">{a.group}</td>
            <td className="td text-right">
              {a.free} {a.uom}
              <span className="block">
                <Badge tone={a.status === "Out" ? "danger" : a.status === "Low" ? "warn" : "good"}>
                  {a.status}
                </Badge>
              </span>
            </td>
            <td className="td text-right font-medium">{fmtMoney(a.price)}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
