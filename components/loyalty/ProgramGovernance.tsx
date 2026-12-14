"use client";

// The approval strip and version history at the top of the loyalty builder.

import { useState } from "react";
import { CheckCircle2, Clock, History, RotateCcw, Undo2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { can } from "@/lib/perms";
import { goLive, programHistory, rejectRequest, type ProgramRequest } from "@/lib/erp/loyaltyControl";
import type { LoyaltyProgram } from "@/lib/erp/loyaltyProgram";
import { fmtDateTime } from "@/lib/utils";

export default function ProgramGovernance({
  request,
  onReview,
  onLive,
  onRestore,
}: {
  request?: ProgramRequest;
  onReview: (p: LoyaltyProgram) => void;
  onLive: () => void;
  onRestore: (p: LoyaltyProgram) => void;
}) {
  const { data, user, run } = useStore();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canLive = can(user, "loyalty.live");
  const history = programHistory(data);

  return (
    <div className="mb-4 space-y-2">
      {request &&
        (canLive ? (
          <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm ring-1 ring-amber-200">
            <p className="flex items-center gap-2 font-medium text-amber-900">
              <Clock size={16} /> Waiting for your approval: {request.by} sent changes on{" "}
              {fmtDateTime(request.on)}
            </p>
            <p className="mt-1 text-amber-800">{request.summary}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-ghost px-3 py-1.5"
                onClick={() => onReview(request.program)}
              >
                Show changes on the card
              </button>
              <button
                type="button"
                className="btn-primary bg-teal-600 px-3 py-1.5 hover:bg-teal-700"
                onClick={() => {
                  const e = run((d) => goLive(d, user!, request.program));
                  if (e) return setErr(e);
                  onReview({ ...request.program, active: true });
                  onLive();
                }}
              >
                <CheckCircle2 size={15} /> Approve and go live
              </button>
              <button
                type="button"
                className="btn-ghost px-3 py-1.5 text-red-700"
                onClick={() => {
                  const why = window.prompt(`Why are you sending this back to ${request.by}?`) ?? "";
                  const e = run((d) => rejectRequest(d, user!, why));
                  if (e) setErr(e);
                }}
              >
                <Undo2 size={15} /> Send back
              </button>
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
            <Clock size={16} /> {request.by} sent changes on {fmtDateTime(request.on)} · waiting for the Owner
            to approve. You can keep editing and send again.
          </p>
        ))}
      {!canLive && !request && (
        <p className="rounded-xl bg-slate-50 px-4 py-2.5 text-sm text-slate-600 ring-1 ring-slate-200">
          You design the programme. The Owner approves it before customers see it.
        </p>
      )}
      {err && <p className="text-sm text-red-700">{err}</p>}

      {history.length > 0 && (
        <div className="rounded-xl ring-1 ring-slate-200">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-medium text-slate-700"
          >
            <History size={16} /> Version history ({history.length})
            <span className="ml-auto text-xs text-slate-400">{open ? "Hide" : "Show"}</span>
          </button>
          {open && (
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {history.map((v) => (
                <li key={v.id} className="flex flex-wrap items-start gap-3 px-4 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-800">
                      {v.action === "live" ? "Went live" : "Paused"}: {v.program.title}
                      <span className="ml-2 text-xs font-normal text-slate-500">{fmtDateTime(v.at)}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      Designed by {v.by}
                      {v.action === "live" ? ` · approved by ${v.approvedBy}` : ` · by ${v.approvedBy}`}
                    </p>
                    <p className="text-xs text-slate-600">{v.summary}</p>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-1 text-xs"
                    onClick={() => onRestore(v.program)}
                  >
                    <RotateCcw size={13} /> Restore as draft
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
