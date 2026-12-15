"use client";

// Activity log: who approved, changed or gave away what, and when. Owner only by default ("audit" permission).

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { can } from "@/lib/perms";
import type { AuditEntry } from "@/lib/audit";
import ExportMenu from "@/components/ExportMenu";
import { Badge, NoAccess, PageHeader, Table } from "@/components/ui";
import { fmtDateTime } from "@/lib/utils";

const AREAS: AuditEntry["area"][] = [
  "Buying",
  "Stock",
  "Selling",
  "Accounts",
  "Loyalty",
  "Users",
  "Settings",
];
const TONE: Record<AuditEntry["area"], "good" | "warn" | "danger" | "info" | "muted"> = {
  Buying: "info",
  Stock: "muted",
  Selling: "good",
  Accounts: "warn",
  Loyalty: "good",
  Users: "danger",
  Settings: "muted",
};

export default function ActivityPage() {
  const { data, user } = useStore();
  const [area, setArea] = useState<"all" | AuditEntry["area"]>("all");
  const [who, setWho] = useState("all");
  const [q, setQ] = useState("");
  const all = useMemo(() => data.audit ?? [], [data.audit]);
  const people = useMemo(() => [...new Set(all.map((a) => a.user))].sort(), [all]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all.filter(
      (a) =>
        (area === "all" || a.area === area) &&
        (who === "all" || a.user === who) &&
        (!s || `${a.action} ${a.target} ${a.detail ?? ""} ${a.user}`.toLowerCase().includes(s)),
    );
  }, [all, area, who, q]);
  if (!can(user, "audit")) return <NoAccess />;

  return (
    <div>
      <PageHeader
        title="Activity log"
        subtitle="Approvals, permission changes, loyalty changes and points given by hand. Nobody can edit or delete it."
        actions={
          <ExportMenu
            filename="activity-log"
            sheet="Activity"
            rows={() =>
              rows.map((a) => ({
                When: fmtDateTime(a.at),
                Who: a.user,
                Role: a.role,
                Area: a.area,
                Action: a.action,
                On: a.target,
                Detail: a.detail ?? "",
              }))
            }
          />
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="input pl-9"
            placeholder="Search action, order no., member…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          className="input w-auto"
          value={area}
          onChange={(e) => setArea(e.target.value as typeof area)}
        >
          <option value="all">All areas</option>
          {AREAS.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <select className="input w-auto" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="all">Everyone</option>
          {people.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </div>
      <Table
        empty={!rows.length}
        basic={false}
        head={
          <tr>
            <th className="th">When</th>
            <th className="th">Who</th>
            <th className="th">Area</th>
            <th className="th">What</th>
            <th className="th">Detail</th>
          </tr>
        }
      >
        {rows.slice(0, 500).map((a) => (
          <tr key={a.id}>
            <td className="td whitespace-nowrap text-slate-500">{fmtDateTime(a.at)}</td>
            <td className="td">
              <span className="font-medium text-slate-800">{a.user}</span>
              <span className="block text-xs text-slate-500">{a.role}</span>
            </td>
            <td className="td">
              <Badge tone={TONE[a.area]}>{a.area}</Badge>
            </td>
            <td className="td">
              {a.action} <span className="font-medium text-slate-800">{a.target}</span>
            </td>
            <td className="td max-w-[360px] text-slate-600 whitespace-normal">{a.detail}</td>
          </tr>
        ))}
      </Table>
      {rows.length > 500 && (
        <p className="mt-2 text-xs text-slate-500">
          Showing the latest 500 of {rows.length}. Export for all.
        </p>
      )}
    </div>
  );
}
