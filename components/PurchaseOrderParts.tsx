"use client";

import { useState } from "react";
import { CheckCircle2, Circle, CircleDashed, PackageCheck, Star, Warehouse } from "lucide-react";
import { fmtDate } from "@/lib/utils";
import { useStore } from "@/lib/store";
import { receivePO } from "@/lib/actions";
import type { POStatus, PurchaseOrder } from "@/lib/types";
import { Badge, Modal } from "@/components/ui";
import { poOverdue } from "@/lib/perf";
import { poParts, type PartStatus } from "@/lib/erp/zones";

export const PO_TONE: Record<POStatus, "muted" | "info" | "warn" | "good" | "danger"> = {
  pending: "warn",
  rejected: "danger",
  draft: "muted",
  sent: "info",
  partial: "warn",
  received: "good",
  cancelled: "danger",
};

/** plain words for each PO status */
export const PO_LABEL: Record<POStatus, string> = {
  pending: "Awaiting approval",
  rejected: "Rejected",
  draft: "Draft",
  sent: "Ordered",
  partial: "Part delivered",
  received: "Delivered",
  cancelled: "Cancelled",
};

export function POStatusBadge({ po, showDate = true }: { po: PurchaseOrder; showDate?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge tone={PO_TONE[po.status]}>
        {po.status === "received" && <PackageCheck size={12} className="-ml-0.5 mr-0.5 inline" />}
        {PO_LABEL[po.status]}
      </Badge>
      {showDate && po.status === "received" && po.receivedOn && (
        <span className="text-xs text-slate-500">on {fmtDate(po.receivedOn)}</span>
      )}
      {poOverdue(po) && <Badge tone="danger">overdue</Badge>}
    </span>
  );
}

export function Stars({
  value,
  onChange,
  size = 16,
}: {
  value: number;
  onChange?: (n: number) => void;
  size?: number;
}) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          type="button"
          key={n}
          disabled={!onChange}
          onClick={() => onChange?.(n)}
          className={onChange ? "cursor-pointer" : "cursor-default"}
        >
          <Star
            size={size}
            className={n <= Math.round(value) ? "fill-amber-400 text-amber-400" : "text-slate-300"}
          />
        </button>
      ))}
    </span>
  );
}

/** the warehouse parts of a PO, e.g. "Frozen ✓ · Chilled ◐ · Dry ○" (nothing when it all goes to one place) */
export function POSplitChips({ po }: { po: PurchaseOrder }) {
  const { data } = useStore();
  const parts = poParts(data, po);
  if (parts.length < 2) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1" title="One PO, received in parts by each warehouse">
      {parts.map((p) => (
        <span
          key={p.warehouse}
          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-medium ring-1 ${PART_TONE[p.status]}`}
        >
          <PartIcon status={p.status} />
          {shortWh(p.name)}
        </span>
      ))}
    </span>
  );
}

const PART_TONE: Record<PartStatus, string> = {
  waiting: "bg-white text-slate-600 ring-slate-200",
  partial: "bg-amber-50 text-amber-800 ring-amber-200",
  received: "bg-emerald-50 text-emerald-800 ring-emerald-200",
};
const PART_LABEL: Record<PartStatus, string> = {
  waiting: "Waiting",
  partial: "Part in",
  received: "Received",
};
function PartIcon({ status, size = 11 }: { status: PartStatus; size?: number }) {
  return status === "received" ? (
    <CheckCircle2 size={size} />
  ) : status === "partial" ? (
    <CircleDashed size={size} />
  ) : (
    <Circle size={size} />
  );
}
/** "Frozen Store (-18 °C)" -> "Frozen" */
const shortWh = (n: string) => n.replace(/ Store.*$/, "").replace(/^Grocery - /, "");

/** the lines of a PO grouped by the warehouse that books them in */
export function POPartsList({ po }: { po: PurchaseOrder }) {
  const { data } = useStore();
  const parts = poParts(data, po);
  return (
    <div className="space-y-3">
      {parts.length > 1 && (
        <p className="text-sm text-slate-600">
          Split into {parts.length} receiving parts, one per warehouse. Each warehouse books in its own goods,
          and the PO closes as one once every part is in.
        </p>
      )}
      {parts.map((p) => (
        <div key={p.warehouse} className="overflow-hidden rounded-lg bg-slate-900/[0.035]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-3 py-2 text-sm">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <Warehouse size={14} className="text-slate-500" /> {p.name}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${PART_TONE[p.status]}`}
            >
              <PartIcon status={p.status} size={12} /> {PART_LABEL[p.status]} · {p.received} of {p.ordered}
            </span>
          </div>
          {p.lines.map((i) => {
            const l = po.lines[i];
            return (
              <div key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <span className="tabular-nums text-slate-500">
                  {l.receivedQty} of {l.qty} in
                </span>
                <span className="w-20 text-right tabular-nums">${l.unitPrice}</span>
                <span className="w-24 text-right font-medium tabular-nums">
                  ${(l.qty * l.unitPrice).toFixed(2)}
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function ReceivePOModal({
  po: start,
  warehouse,
  onClose,
  onDone,
}: {
  po: PurchaseOrder;
  /** open on this warehouse's part */
  warehouse?: string;
  onClose: () => void;
  /** called with a one-line summary once the delivery is booked in */
  onDone?: (msg: string) => void;
}) {
  const { data, run, user } = useStore();
  // the PO as it is now (a part may have been booked in since the modal opened)
  const po = data.purchaseOrders.find((p) => p.id === start.id) ?? start;
  const parts = poParts(data, po);
  const firstOpen = parts.find((p) => p.status !== "received") ?? parts[0];
  const [partWh, setPartWh] = useState(warehouse ?? firstOpen?.warehouse ?? "");
  const part = parts.find((p) => p.warehouse === partWh) ?? firstOpen;
  const [qtys, setQtys] = useState(po.lines.map((l) => l.qty - l.receivedQty));
  const [rating, setRating] = useState(0);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const sup = data.suppliers.find((s) => s.id === po.supplierId);
  const split = parts.length > 1;
  const show = part ? part.lines : po.lines.map((_, i) => i);

  const confirm = () => {
    // only this warehouse's lines are booked in now
    const q = po.lines.map((_, i) => (show.includes(i) ? qtys[i] || 0 : 0));
    const e = run((d) => receivePO(d, po.id, q, rating || undefined, user!.name));
    if (e) return setErr(e);
    setErr("");
    const got = show
      .map((i) => (q[i] > 0 ? `${q[i]} ${po.lines[i].name}` : ""))
      .filter(Boolean)
      .join(", ");
    const full = po.lines.every((l, i) => l.receivedQty + (q[i] || 0) >= l.qty);
    if (split && !full) {
      // next warehouse still to book in: stay open on it
      const next = parts.find(
        (p) =>
          p.warehouse !== part!.warehouse && p.lines.some((i) => po.lines[i].receivedQty < po.lines[i].qty),
      );
      setNote(`${part!.name}: ${got || "nothing"} booked in.${next ? ` Next: ${next.name}.` : ""}`);
      setQtys(po.lines.map((l, i) => l.qty - l.receivedQty - (q[i] || 0)));
      if (next) {
        setPartWh(next.warehouse);
        return;
      }
    }
    onDone?.(
      split && full
        ? `${po.poNo} delivered: all ${parts.length} warehouse parts are in, the PO is closed as one`
        : `${po.poNo} ${full ? "delivered" : "part delivered"}: ${got || "nothing"} added to stock` +
            (full ? "" : ". The rest stays on order"),
    );
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={`Receive ${po.poNo}`}>
      <p className="mb-3 text-sm text-slate-500">
        From <b className="text-slate-700">{sup?.name}</b>.{" "}
        {split
          ? "This PO is split by warehouse: each one books in its own goods. Pick the warehouse, enter what arrived there."
          : "Enter what actually arrived - stock is added straight away and the supplier bill is raised."}
      </p>
      {split && (
        <div className="mb-3 flex flex-wrap gap-2">
          {parts.map((p) => (
            <button
              key={p.warehouse}
              type="button"
              onClick={() => setPartWh(p.warehouse)}
              aria-pressed={p.warehouse === part?.warehouse}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ring-1 transition ${
                p.warehouse === part?.warehouse
                  ? "bg-violet-600 text-white ring-violet-600"
                  : `${PART_TONE[p.status]} hover:ring-violet-300`
              }`}
            >
              <PartIcon status={p.status} size={13} />
              {shortWh(p.name)}
              <span className="text-xs opacity-75">{p.lines.length}</span>
            </button>
          ))}
        </div>
      )}
      {note && <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{note}</p>}
      {split && part && (
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <Warehouse size={13} /> Receiving at {part.name}
        </p>
      )}
      <div className="space-y-2">
        {show.map((i) => {
          const l = po.lines[i];
          const left = l.qty - l.receivedQty;
          return (
            <div
              key={l.refId + i}
              className="flex items-center gap-3 rounded-lg bg-slate-900/[0.035] px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{l.name}</p>
                <p className="text-xs text-slate-500">
                  Ordered {l.qty} · received {l.receivedQty} · ${l.unitPrice}/unit
                </p>
              </div>
              <input
                type="number"
                min={0}
                max={left}
                disabled={left === 0}
                className="input w-24 text-right"
                value={qtys[i]}
                onChange={(e) => setQtys(qtys.map((q, j) => (j === i ? Number(e.target.value) : q)))}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <span className="text-sm text-slate-600">Delivery rating</span>
        <Stars value={rating} onChange={setRating} size={20} />
      </div>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
      <div className="mt-4 flex justify-end">
        <button className="btn-primary" disabled={part?.status === "received"} onClick={confirm}>
          {split && part ? `Confirm receipt at ${shortWh(part.name)}` : "Confirm receipt"}
        </button>
      </div>
    </Modal>
  );
}
