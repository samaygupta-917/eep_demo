"use client";

import { isHeadOffice } from "@/lib/perms";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { readFullViewState } from "@/components/FullView";
import type { ApprovalRequest, ErpData } from "@/lib/types";
import { Badge, Card, NoAccess, PageHeader, StatCard, TabButtons, Table } from "@/components/ui";
import { SECTION_META, fmtDateTime, fmtMoney, totalQty } from "@/lib/utils";

function stockContext(d: ErpData, r: ApprovalRequest): string | null {
  const a = r.action;
  if (a.type === "grocery-adjust") {
    const g = d.grocery.find((x) => x.id === a.itemId);
    if (!g) return null;
    const now = g[a.where];
    return `${a.where === "shelfQty" ? "Shelf" : "Store room"} now ${now} → ${Math.max(0, now + a.delta)} after`;
  }
  if (a.type === "grocery-writeoff") {
    const g = d.grocery.find((x) => x.id === a.itemId);
    return g ? `Total stock now ${totalQty(g)} → ${Math.max(0, totalQty(g) - a.qty)} after` : null;
  }
  if (a.type === "bright-adjust") {
    const b = d.bright.find((x) => x.id === a.productId);
    return b
      ? `Quantity now ${b.quantity} → ${Math.max(0, b.quantity + a.delta)} after (alert below ${b.minQuantity})`
      : null;
  }
  if (a.type === "raw-export") {
    const p = a.shipment.product;
    const bal =
      d.imports.filter((i) => i.product === p).reduce((s, i) => s + i.quantity, 0) -
      d.exports.filter((e) => e.product === p).reduce((s, e) => s + e.quantity, 0);
    return `${p} in stock: ${bal.toLocaleString("en-CA")} kg → ${(bal - a.shipment.quantity).toLocaleString("en-CA")} kg after`;
  }
  return null;
}

const KIND_TONE = { Adjustment: "info", "Write-off": "danger", Export: "warn" } as const;

export default function Approvals() {
  const { data, user, decide } = useStore();
  const [tab, setTab] = useState<"pending" | "history">(
    () => (readFullViewState<{ tab: "pending" | "history" }>().tab as "pending" | "history") ?? "pending",
  );
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<{ id: string; msg: string } | null>(null);
  if (!isHeadOffice(user)) return <NoAccess />;

  const pending = data.approvals.filter((a) => a.status === "pending");
  const history = data.approvals.filter((a) => a.status !== "pending");
  const decidedThisWeek = history.filter(
    (h) => h.decidedAt && Date.now() - new Date(h.decidedAt).getTime() < 7 * 86_400_000,
  );

  const act = (id: string, ok: boolean, n?: string) => {
    const err = decide(id, ok, n);
    if (err) setError({ id, msg: err });
    else {
      setRejecting(null);
      setNote("");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approvals"
        subtitle="Staff's big adjustments, write-offs and exports wait here. Nothing changes in stock until you approve."
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Waiting for you" value={pending.length} tone={pending.length ? "warn" : "good"} />
        <StatCard label="Value waiting" value={fmtMoney(pending.reduce((s, p) => s + p.value, 0))} />
        <StatCard
          label="Approved this week"
          value={decidedThisWeek.filter((h) => h.status === "approved").length}
        />
        <StatCard
          label="Rejected this week"
          value={decidedThisWeek.filter((h) => h.status === "rejected").length}
        />
      </div>

      <TabButtons
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "pending", label: "Pending", count: pending.length },
          { id: "history", label: "History", count: history.length },
        ]}
      />

      {tab === "pending" ? (
        pending.length === 0 ? (
          <Card>
            <p className="py-6 text-center text-sm text-slate-500">Nothing waiting for approval. 🎉</p>
          </Card>
        ) : (
          <div className="card overflow-hidden p-0">
            <Table
              basic={false}
              fullState={{ tab }}
              head={
                <tr>
                  <th className="th">Requested On</th>
                  <th className="th">Type</th>
                  <th className="th">Details</th>
                  <th className="th">Requested By</th>
                  <th className="th text-right">Value ($)</th>
                  <th className="th text-right">Action</th>
                </tr>
              }
            >
              {pending.map((r) => (
                <tr key={r.id} className="align-top hover:bg-slate-50">
                  <td className="td whitespace-nowrap text-slate-600">{fmtDateTime(r.at)}</td>
                  <td className="td">
                    <Badge tone={KIND_TONE[r.kind]}>{r.kind}</Badge>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: SECTION_META[r.section].color }}
                      />
                      {SECTION_META[r.section].label}
                    </p>
                  </td>
                  <td className="td whitespace-normal">
                    <p className="font-medium text-slate-900">{r.summary}</p>
                    {stockContext(data, r) && (
                      <p className="mt-0.5 text-xs text-slate-500">{stockContext(data, r)}</p>
                    )}
                    {error?.id === r.id && (
                      <p className="mt-1 text-xs text-red-600">Couldn&apos;t apply: {error.msg}</p>
                    )}
                  </td>
                  <td className="td whitespace-nowrap">{r.requestedBy}</td>
                  <td className="td text-right tabular-nums">{fmtMoney(r.value)}</td>
                  <td className="td text-right">
                    {rejecting === r.id ? (
                      <div className="ml-auto flex w-64 flex-col gap-2">
                        <input
                          className="input py-1.5 text-sm"
                          autoFocus
                          placeholder="Reason for rejecting"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                        />
                        <div className="flex justify-end gap-2">
                          <button className="btn-ghost h-8 px-3 text-xs" onClick={() => setRejecting(null)}>
                            Cancel
                          </button>
                          <button
                            className="btn-danger h-8 px-3 text-xs"
                            onClick={() => act(r.id, false, note || undefined)}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-end gap-2 whitespace-nowrap">
                        <button className="btn-ghost h-8 px-3 text-xs" onClick={() => setRejecting(r.id)}>
                          <X size={14} /> Reject
                        </button>
                        <button
                          className="btn h-8 bg-emerald-500 px-3 text-xs text-white hover:bg-emerald-600"
                          onClick={() => act(r.id, true)}
                        >
                          <Check size={14} /> Approve
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </div>
        )
      ) : (
        <div className="card overflow-hidden p-0">
          <Table
            basic={false}
            fullState={{ tab }}
            empty={!history.length}
            head={
              <tr>
                <th className="th">Requested On</th>
                <th className="th">Performed By</th>
                <th className="th">Transaction Type</th>
                <th className="th">Details</th>
                <th className="th text-right">Value ($)</th>
                <th className="th">Approval Status</th>
                <th className="th">Remarks</th>
              </tr>
            }
          >
            {history.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="td">{fmtDateTime(r.at)}</td>
                <td className="td">{r.requestedBy}</td>
                <td className="td">
                  <Badge tone={KIND_TONE[r.kind]}>{r.kind}</Badge>
                </td>
                <td className="td whitespace-normal">{r.summary}</td>
                <td className="td text-right tabular-nums">{fmtMoney(r.value)}</td>
                <td className="td">
                  <Badge tone={r.status === "approved" ? "good" : "danger"}>{r.status}</Badge>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {r.decidedBy} · {r.decidedAt && fmtDateTime(r.decidedAt)}
                  </p>
                </td>
                <td className="td whitespace-normal text-slate-500">{r.note ?? "-"}</td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </div>
  );
}
