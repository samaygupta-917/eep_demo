"use client";

// "No access" for head-office staff, with a button to ask the Owner for the permission.

import { useState } from "react";
import { CheckCircle2, Clock, KeyRound, XCircle } from "lucide-react";
import { useStore } from "@/lib/store";
import { PERMS, type Perm } from "@/lib/perms";
import { myRequestFor, requestPermission } from "@/lib/permRequests";
import { fmtDateTime } from "@/lib/utils";

export default function RequestAccess({ needs, page }: { needs: Perm[]; page: string }) {
  const { data, user, run } = useStore();
  const [perm, setPerm] = useState<Perm | "">(needs[0] ?? "");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const last = needs.length ? myRequestFor(data, user!, needs) : undefined;
  const pending = last?.status === "pending";

  return (
    <div className="mx-auto mt-12 max-w-md p-6 text-center">
      <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-slate-500">
        <KeyRound size={20} />
      </div>
      <h2 className="text-lg font-semibold">No access</h2>
      <p className="mt-2 text-sm text-slate-500">
        Your account doesn&apos;t have permission to view this page.
        {needs.length > 0 && (
          <>
            {" "}
            It needs <b className="text-slate-700">{needs.map((p) => PERMS[p].label).join(" or ")}</b>.
          </>
        )}
      </p>

      {pending ? (
        <p className="mt-5 flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-left text-sm text-amber-900 ring-1 ring-amber-200">
          <Clock size={16} className="mt-0.5 shrink-0" />
          <span>
            You asked for <b>{PERMS[last!.perm].label}</b> ({fmtDateTime(last!.on)}). The Admin has it in
            their notifications. This page opens as soon as it&apos;s approved.
          </span>
        </p>
      ) : needs.length > 0 ? (
        <form
          className="mt-5 space-y-3 rounded-xl bg-white p-4 text-left ring-1 ring-slate-200"
          onSubmit={(e) => {
            e.preventDefault();
            if (!perm) return;
            setErr(run((d) => requestPermission(d, user!, perm, page, note)));
          }}
        >
          {last?.status === "declined" && (
            <p className="flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
              <XCircle size={15} className="mt-0.5 shrink-0" />
              <span>
                {last.decidedBy} declined your last request
                {last.reason ? `: "${last.reason}"` : ""}. You can ask again.
              </span>
            </p>
          )}
          {last?.status === "approved" && (
            <p className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> {last.decidedBy} approved{" "}
              {PERMS[last.perm].label}.
            </p>
          )}
          {needs.length > 1 && (
            <label className="block">
              <span className="label">Permission</span>
              <select className="input" value={perm} onChange={(e) => setPerm(e.target.value as Perm)}>
                {needs.map((p) => (
                  <option key={p} value={p}>
                    {PERMS[p].label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="label">Why do you need it? (optional)</span>
            <textarea
              className="input min-h-[70px]"
              placeholder="e.g. covering for Priya this week"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {err && <p className="text-sm text-rose-700">{err}</p>}
          <button className="btn-primary w-full">
            <KeyRound size={15} /> Request permission
          </button>
        </form>
      ) : (
        <p className="mt-3 text-sm text-slate-500">Ask the Admin to give you access.</p>
      )}
    </div>
  );
}
