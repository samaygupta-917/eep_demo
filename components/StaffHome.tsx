"use client";

// Home page for head-office staff who are not the Owner (Purchasing, Warehouse, Accounts, Marketing, or a
// custom mix): what's waiting for them, their shortcuts and what they're allowed to do.

import Link from "next/link";
import {
  BadgeDollarSign,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Gift,
  Landmark,
  PackageCheck,
  ShoppingCart,
  Truck,
  BarChart3,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { PERMS, ROLE_META, can, limitsOf, permsOf, routeAllowed, NO_LIMIT } from "@/lib/perms";
import { todoFor } from "@/lib/erp/todo";
import { programRequest } from "@/lib/erp/loyaltyControl";
import { Card, PageHeader, StatCard } from "@/components/ui";
import LoyaltyCostCard from "@/components/loyalty/LoyaltyCostCard";
import { fmtMoney } from "@/lib/utils";

const SHORTCUTS = [
  { href: "/reorder", label: "What to reorder", icon: ShoppingCart },
  { href: "/po-approvals", label: "Store orders to approve", icon: CheckCircle2 },
  { href: "/purchase-orders", label: "Purchase orders", icon: ClipboardList },
  { href: "/buy-timing", label: "Best time to buy", icon: BadgeDollarSign },
  { href: "/m/stock", label: "Stock & warehouse", icon: Boxes },
  { href: "/approvals", label: "Store requests", icon: PackageCheck },
  { href: "/stores/transfers", label: "Store transfers", icon: Truck },
  { href: "/count", label: "Stock counts", icon: ClipboardList },
  { href: "/credit", label: "Customer dues", icon: Landmark },
  { href: "/m/accounting", label: "Accounting", icon: Landmark },
  { href: "/banking", label: "Banking", icon: Landmark },
  { href: "/loyalty", label: "Loyalty members", icon: Gift },
  { href: "/loyalty/program", label: "Loyalty programme", icon: Gift },
  { href: "/reports", label: "Reports", icon: BarChart3 },
];

export default function StaffHome() {
  const { data, user } = useStore();
  const u = user!;
  const meta = ROLE_META[u.role];
  const todo = todoFor(data, u);
  const lim = limitsOf(u);
  const mine = [...permsOf(u)];
  const links = SHORTCUTS.filter((s) => routeAllowed(u, s.href));
  const req = programRequest(data);
  const pendingPOs = can(u, "po.approve")
    ? data.purchaseOrders.filter((p) => p.status === "pending").length
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${u.name.split(" ")[0]}`}
        subtitle={`${meta.label} · ${meta.blurb}`}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Link href="/admin/todo">
          <StatCard
            label="Waiting for you"
            value={todo.length}
            hint="Open the Action Centre"
            icon={<ClipboardList size={16} />}
            tone={todo.length ? "warn" : "good"}
          />
        </Link>
        {can(u, "po.approve") && (
          <Link href="/admin/po-approvals">
            <StatCard
              label="Store orders to approve"
              value={pendingPOs}
              hint={
                lim.poApprove < NO_LIMIT ? `You can approve up to ${fmtMoney(lim.poApprove)}` : "No limit"
              }
              icon={<CheckCircle2 size={16} />}
              tone={pendingPOs ? "warn" : "good"}
            />
          </Link>
        )}
        {can(u, "loyalty.design") && (
          <Link href="/admin/loyalty/program">
            <StatCard
              label="Loyalty programme"
              value={req ? "Waiting for Owner" : "Up to date"}
              hint={req ? `Sent by ${req.by}` : "Design changes, then send them for approval"}
              icon={<Gift size={16} />}
              tone={req ? "warn" : "good"}
            />
          </Link>
        )}
      </div>

      {(can(u, "money") || can(u, "accounts")) && <LoyaltyCostCard />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card title="Your shortcuts">
          <div className="grid gap-2 sm:grid-cols-2">
            {links.map((s) => (
              <Link
                key={s.href}
                href={`/admin${s.href}`}
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
              >
                <s.icon size={16} className="text-slate-400" /> {s.label}
              </Link>
            ))}
          </div>
        </Card>
        <Card title="What you can do" subtitle="Set by the Owner in Users & logins">
          <ul className="space-y-1.5 text-sm">
            {mine.map((p) => (
              <li key={p} className="flex items-start gap-2 text-slate-700">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-500" />
                {PERMS[p].label}
              </li>
            ))}
          </ul>
          {(lim.poApprove > 0 || lim.points > 0 || lim.discountPct > 0) && (
            <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
              Limits:{" "}
              {[
                lim.poApprove > 0 && `approve orders up to ${fmtMoney(lim.poApprove)}`,
                lim.points > 0 && `${lim.points} points by hand at a time`,
                lim.discountPct > 0 && `${lim.discountPct}% till discount`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
