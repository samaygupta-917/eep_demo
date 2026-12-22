"use client";

// Every buying alert: busy and quiet buying months, supplier terms running out, late deliveries,
// store orders waiting and products with no supplier left. The dashboard shows the top few.

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { can } from "@/lib/perms";
import { useStore } from "@/lib/store";
import { buyingAlerts, type BuyAlert } from "@/lib/erp/dashAlerts";
import { Card, NoAccess, PageHeader, StatCard, TabButtons } from "@/components/ui";
import { ALERT_LOOK } from "@/components/BlockedAndAlerts";

const KINDS: BuyAlert["kind"][] = [
  "Buying month",
  // "Supplier terms", // switched off for now
  "Late delivery",
  "Store orders",
  "Range",
];

export default function AlertsPage() {
  const { data, user } = useStore();
  const { portal } = useParams<{ portal: string }>();
  const base = `/${portal}`;
  const alerts = useMemo(() => buyingAlerts(data), [data]);
  const [kind, setKind] = useState<"all" | BuyAlert["kind"]>("all");
  if (!can(user, "buy") && !can(user, "po.approve")) return <NoAccess needs={["buy"]} />;
  const shown = alerts.filter((a) => kind === "all" || a.kind === kind);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Alerts"
        subtitle="Things in buying that need a look: what's coming, what's late and what's waiting."
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="All alerts" value={alerts.length} />
        <StatCard
          label="Urgent"
          value={alerts.filter((a) => a.tone === "danger").length}
          tone={alerts.some((a) => a.tone === "danger") ? "danger" : "default"}
        />
        <StatCard label="To watch" value={alerts.filter((a) => a.tone === "warn").length} tone="warn" />
        <StatCard label="For information" value={alerts.filter((a) => a.tone === "info").length} />
      </div>
      <TabButtons
        tabs={[
          { id: "all" as const, label: "All", count: alerts.length },
          ...KINDS.map((k) => ({ id: k, label: k, count: alerts.filter((a) => a.kind === k).length })),
        ]}
        active={kind}
        onChange={setKind}
      />
      <Card>
        <ul className="-my-2 divide-y divide-slate-100">
          {shown.map((a) => {
            const L = ALERT_LOOK[a.tone];
            return (
              <li key={a.id} className="flex items-start gap-3 py-3">
                <span className={`mt-0.5 rounded-lg p-2 ring-1 ${L.c}`}>
                  <L.icon size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">{a.title}</p>
                  <p className="text-sm text-slate-600">{a.text}</p>
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                  {a.kind}
                </span>
                <Link
                  href={`${base}/${a.href}`}
                  className="shrink-0 text-sm font-medium text-violet-700 hover:underline"
                >
                  Open →
                </Link>
              </li>
            );
          })}
          {!shown.length && <li className="py-8 text-center text-sm text-slate-500">No alerts here.</li>}
        </ul>
      </Card>
    </div>
  );
}
