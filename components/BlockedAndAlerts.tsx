"use client";

// Admin dashboard: suppliers head office blocked for products, and buying alerts (busy months coming,
// supplier terms running out, late deliveries, store orders waiting). Each has a "Full report".

import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle, Ban, CalendarClock, Info } from "lucide-react";
import { useStore } from "@/lib/store";
import { buyingAlerts, supplierBlockList, type BuyAlert } from "@/lib/erp/dashAlerts";
import { Card } from "@/components/ui";
import { FullReportButton } from "@/components/FullView";
import { fmtDate } from "@/lib/utils";

export const ALERT_LOOK: Record<BuyAlert["tone"], { icon: typeof Info; c: string }> = {
  danger: { icon: AlertTriangle, c: "bg-rose-50 text-rose-600 ring-rose-200" },
  warn: { icon: CalendarClock, c: "bg-amber-50 text-amber-600 ring-amber-200" },
  info: { icon: Info, c: "bg-sky-50 text-sky-600 ring-sky-200" },
};

export default function BlockedAndAlerts({ base }: { base: string }) {
  const { data } = useStore();
  const blocks = useMemo(() => supplierBlockList(data), [data]);
  const alerts = useMemo(() => buyingAlerts(data), [data]);
  const companies = new Set(blocks.map((b) => b.supplierId)).size;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Blocked suppliers" subtitle="Suppliers head office won't buy a product from, and why">
        <ul className="divide-y divide-slate-100">
          {blocks.slice(0, 6).map((b) => (
            <li key={b.code + b.supplierId} className="flex items-start gap-3 py-2.5 text-sm">
              <span className="mt-0.5 rounded-lg bg-rose-50 p-1.5 text-rose-600 ring-1 ring-rose-200">
                <Ban size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{b.supplier}</p>
                <p className="truncate text-xs text-slate-500">
                  for {b.product} · {b.reason}
                </p>
              </div>
              <span className="hidden shrink-0 text-xs text-slate-400 sm:block">{fmtDate(b.on)}</span>
            </li>
          ))}
          {!blocks.length && (
            <li className="py-6 text-center text-sm text-slate-500">
              No supplier is blocked for any product.
            </li>
          )}
        </ul>
        <div className="table-foot no-print mt-3">
          <span>
            {blocks.length} block{blocks.length === 1 ? "" : "s"} · {companies} compan
            {companies === 1 ? "y" : "ies"}
          </span>
          <FullReportButton href={`${base}/range?tab=blocks&full=1`} label="Full report" />
        </div>
      </Card>

      <Card title="Alerts" subtitle="Buying months, supplier terms, late deliveries and orders waiting">
        <ul className="divide-y divide-slate-100">
          {alerts.slice(0, 5).map((a) => {
            const L = ALERT_LOOK[a.tone];
            return (
              <li key={a.id}>
                <Link
                  href={`${base}/${a.href}`}
                  className="flex items-start gap-3 py-2.5 text-sm hover:bg-slate-50/60"
                >
                  <span className={`mt-0.5 rounded-lg p-1.5 ring-1 ${L.c}`}>
                    <L.icon size={14} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">{a.title}</p>
                    <p className="line-clamp-2 text-xs text-slate-500">{a.text}</p>
                  </div>
                  <span className="hidden shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 sm:block">
                    {a.kind}
                  </span>
                </Link>
              </li>
            );
          })}
          {!alerts.length && (
            <li className="py-6 text-center text-sm text-slate-500">No alerts. All clear.</li>
          )}
        </ul>
        <div className="table-foot no-print mt-3">
          <span>
            {alerts.length} alert{alerts.length === 1 ? "" : "s"}
            {alerts.filter((a) => a.tone === "danger").length > 0 &&
              ` · ${alerts.filter((a) => a.tone === "danger").length} urgent`}
          </span>
          <FullReportButton href={`${base}/alerts?full=1`} label="Full report" />
        </div>
      </Card>
    </div>
  );
}
