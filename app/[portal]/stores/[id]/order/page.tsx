"use client";

// Order stock: the store manager's whole job is to check a ready-made order and send it.
// The system works out what to order from the store's sales and stock, only from the range head
// office approved, at the agreed supplier prices and in whole cases. If the shelf doesn't match the
// system, the manager types what's really there and the quantity is worked out again.
// Head office combines all stores' orders by supplier and places them.

import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  Clock,
  Minus,
  PackageCheck,
  Plus,
  Search,
  Send,
  Truck,
} from "lucide-react";
import { isHeadOffice } from "@/lib/perms";
import { useStore } from "@/lib/store";
import { storeById } from "@/lib/erp/stores";
import { canManage } from "@/lib/erp/storeOps";
import { recs } from "@/lib/erp/ledger";
import { cancelStoreOrder, rangeOf, storeSuggestion, submitStoreOrder, termsOf } from "@/lib/erp/storeBuying";
import { receivePO } from "@/lib/actions";
import { DEMAND_DAYS } from "@/lib/erp/categories";
import { fmtDate, fmtMoney } from "@/lib/utils";
import { Badge, Card, Modal, PageHeader } from "@/components/ui";

export default function StoreOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data, user, run } = useStore();
  const st = storeById(data, id)!;
  const mine = canManage(user!, st) || isHeadOffice(user);
  const [counted, setCounted] = useState<Record<string, number>>({});
  const rows = useMemo(() => storeSuggestion(data, st, counted), [data, st, counted]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [checking, setChecking] = useState<string | null>(null);
  const [countText, setCountText] = useState("");
  const [more, setMore] = useState(false);
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [receiving, setReceiving] = useState<string | null>(null);
  const [recQty, setRecQty] = useState<string[]>([]);

  const qOf = (code: string) => qty[code] ?? rows.find((r) => r.code === code)?.suggest ?? 0;
  const toOrder = rows.filter((r) => qOf(r.code) > 0);
  const total = toOrder.reduce((s, r) => s + qOf(r.code) * r.price, 0);
  const suggested = rows.filter((r) => r.suggest > 0 || (qty[r.code] ?? 0) > 0);
  const term = q.trim().toLowerCase();
  const others = rows.filter(
    (r) =>
      !suggested.includes(r) &&
      (!term || r.name.toLowerCase().includes(term) || r.category.toLowerCase().includes(term)),
  );
  const supName = (sid: string) => data.suppliers.find((s) => s.id === sid)?.name ?? "No supplier";
  const blocked = recs(data, "item").filter((it) => rangeOf(data, it.name) === "blocked");

  const myOrders = (data.storeOrders ?? []).filter((o) => o.storeId === st.id);
  const waiting = myOrders.filter((o) => o.status === "waiting");
  const deliveries = data.purchaseOrders.filter(
    (p) => p.storeId === st.id && (p.status === "sent" || p.status === "partial"),
  );

  const send = () => {
    let no = "";
    const e = run((d) => {
      const r = submitStoreOrder(
        d,
        user!,
        st,
        toOrder.map((r) => ({
          code: r.code,
          qty: qOf(r.code),
          ...(counted[r.code] !== undefined ? { counted: counted[r.code] } : {}),
        })),
        note,
      );
      if ("error" in r) return r.error;
      no = r.no;
    });
    if (e) return setErr(e);
    setErr(null);
    setQty({});
    setCounted({});
    setNote("");
    setFlash(`${no} sent to head office. They'll order it from the suppliers with the other stores' orders.`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveCount = (code: string) => {
    const n = Number(countText);
    if (countText.trim() === "" || !(n >= 0)) return setErr("Type how many are on the shelf (0 or more)");
    setErr(null);
    setCounted((c) => ({ ...c, [code]: n }));
    setQty((x) => {
      const y = { ...x };
      delete y[code];
      return y;
    });
    setChecking(null);
    setCountText("");
  };

  const row = (r: (typeof rows)[number]) => {
    const n = qOf(r.code);
    const step = r.pack || 1;
    const fixed = counted[r.code] !== undefined;
    return (
      <li key={r.code} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <div className="min-w-[180px] flex-1">
          <p className="font-medium text-slate-900">{r.name}</p>
          <p className="text-xs text-slate-500">
            {r.perDay ? `Sells about ${r.perDay} a day · ` : "No sales lately · "}
            {fixed ? <span className="text-sky-700">you counted {r.have}</span> : `${r.have} on the shelf`}
            {r.daysLeft !== null &&
              r.perDay > 0 &&
              ` (about ${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"})`}
            {r.incoming > 0 && ` · ${r.incoming} on the way`}
          </p>
          {mine &&
            (checking === r.code ? (
              <form
                className="mt-1.5 flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveCount(r.code);
                }}
              >
                <input
                  className="input w-24 py-1"
                  type="number"
                  min={0}
                  autoFocus
                  aria-label={`How many ${r.name} are on the shelf`}
                  placeholder="On shelf"
                  value={countText}
                  onChange={(e) => setCountText(e.target.value)}
                />
                <button type="submit" className="btn-primary h-8 px-3 text-xs">
                  Work it out again
                </button>
                <button type="button" className="text-xs text-slate-500" onClick={() => setChecking(null)}>
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="mt-0.5 text-xs font-medium text-teal-700 hover:underline"
                onClick={() => {
                  setChecking(r.code);
                  setCountText("");
                }}
              >
                {fixed ? "Count again" : "Shelf count wrong?"}
              </button>
            ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              disabled={!mine || n <= 0}
              aria-label={`One case less of ${r.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-sm disabled:opacity-40"
              onClick={() => setQty((x) => ({ ...x, [r.code]: Math.max(0, n - step) }))}
            >
              <Minus size={16} />
            </button>
            <span
              className="w-14 text-center text-lg font-semibold tabular-nums text-slate-900"
              aria-label={`Quantity of ${r.name}`}
            >
              {n}
            </span>
            <button
              type="button"
              disabled={!mine}
              aria-label={`One case more of ${r.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-sm disabled:opacity-40"
              onClick={() => setQty((x) => ({ ...x, [r.code]: n + step }))}
            >
              <Plus size={16} />
            </button>
          </div>
          <div className="w-20 text-right text-xs text-slate-500">
            {step > 1 ? `${n / step} case${n / step === 1 ? "" : "s"} of ${step}` : r.uom}
            <p className="tabular-nums text-slate-700">{fmtMoney(n * r.price)}</p>
          </div>
        </div>
      </li>
    );
  };

  // the suggested lines, one block per supplier
  const bySupplier = [...new Set(suggested.map((r) => r.supplierId))].map((sid) => ({
    sid,
    rows: suggested.filter((r) => r.supplierId === sid),
  }));

  return (
    <div className="space-y-6 pb-28">
      <PageHeader
        title="Order stock"
        subtitle={`Your order is ready: worked out from what ${st.storeName} sold in the last ${DEMAND_DAYS} days and what's on the shelf. Check it, fix anything that looks wrong, and send it.`}
      />

      {flash && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 size={16} /> {flash}
        </p>
      )}

      {waiting.map((o) => (
        <div
          key={o.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200"
        >
          <span className="flex items-center gap-2">
            <Clock size={16} /> {o.no} ({o.lines.length} product{o.lines.length === 1 ? "" : "s"}, sent{" "}
            {fmtDate(o.createdOn)}) is waiting at head office. It&apos;s already counted in the order below.
          </span>
          {mine && (
            <button
              type="button"
              className="text-xs font-medium underline"
              onClick={() => {
                const e = run((d) => cancelStoreOrder(d, user!, o.id));
                if (e) setErr(e);
              }}
            >
              Take it back
            </button>
          )}
        </div>
      ))}

      {bySupplier.length ? (
        bySupplier.map(({ sid, rows: list }) => (
          <Card
            key={sid}
            title={supName(sid)}
            subtitle={`Delivers about ${termsOf(data, sid).leadDays} days after head office orders`}
          >
            <ul className="-my-3 divide-y divide-slate-100">{list.map(row)}</ul>
          </Card>
        ))
      ) : (
        <Card>
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-slate-600">
            <PackageCheck size={18} className="text-emerald-600" /> Nothing needs ordering right now. You have
            enough of everything for the next few days.
          </p>
        </Card>
      )}

      <div className="card p-0">
        <button
          type="button"
          onClick={() => setMore((x) => !x)}
          className="flex w-full items-center justify-between px-5 py-4 text-left"
          aria-expanded={more}
        >
          <span>
            <span className="font-semibold text-slate-900">Add something else</span>
            <span className="block text-sm text-slate-500">
              Other products in the approved range ({others.length})
            </span>
          </span>
          <ChevronDown size={18} className={`text-slate-400 transition ${more ? "rotate-180" : ""}`} />
        </button>
        {more && (
          <div className="border-t border-slate-100 px-5 pb-4">
            <div className="relative mt-3">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                className="input py-1.5 pl-8"
                placeholder="Search products"
                aria-label="Search the range"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <ul className="divide-y divide-slate-100">{others.map(row)}</ul>
            {blocked.length > 0 && (
              <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                <p className="mb-1 flex items-center gap-1.5 font-medium text-slate-700">
                  <Ban size={13} /> Head office has blocked these for stores
                </p>
                {blocked.map((it) => (
                  <p key={it.name}>
                    {it.itemName}: {data.range?.[it.name]?.reason}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {deliveries.length > 0 && (
        <Card title="Deliveries on the way" subtitle="Ordered by head office. Receive them when they arrive.">
          <ul className="-my-3 divide-y divide-slate-100">
            {deliveries.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-slate-900">
                    {supName(p.supplierId)}{" "}
                    <span className="text-sm font-normal text-slate-500">
                      · {p.poNo}
                      {p.groupNo ? ` (${p.groupNo})` : ""}
                    </span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {p.lines.map((l) => `${l.qty - l.receivedQty} × ${l.name}`).join(" · ")}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    <Truck size={14} /> due {fmtDate(p.expectedOn)}
                  </span>
                  {mine && (
                    <button
                      type="button"
                      className="btn-primary h-9 px-3 text-sm"
                      onClick={() => {
                        setReceiving(p.id);
                        setRecQty(p.lines.map((l) => String(l.qty - l.receivedQty)));
                      }}
                    >
                      Receive
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {myOrders.length > 0 && (
        <Card title="Orders you sent">
          <ul className="-my-3 divide-y divide-slate-100">
            {myOrders.slice(0, 8).map((o) => (
              <li key={o.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-slate-900">
                    {o.no}{" "}
                    <span className="text-sm font-normal text-slate-500">
                      · {fmtDate(o.createdOn)} · {o.createdBy}
                    </span>
                  </p>
                  <Badge
                    tone={
                      o.status === "waiting"
                        ? "warn"
                        : o.status === "ordered"
                          ? "good"
                          : o.status === "part ordered"
                            ? "info"
                            : "muted"
                    }
                  >
                    {o.status === "waiting"
                      ? "At head office"
                      : o.status === "ordered"
                        ? "Ordered"
                        : o.status === "part ordered"
                          ? "Partly ordered"
                          : o.status === "cancelled"
                            ? "Taken back"
                            : "Not ordered"}
                  </Badge>
                </div>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {o.lines.map((l) => (
                    <li key={l.code} className={l.status === "dropped" ? "text-rose-700" : "text-slate-600"}>
                      {l.orderedQty ?? l.qty} × {l.name}
                      {l.status === "ordered" && ` · ordered on ${l.poNo}`}
                      {l.status === "ordered" && l.orderedQty !== l.qty && ` (you asked for ${l.qty})`}
                      {l.status === "dropped" && ` · not ordered: ${l.reason}`}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {mine && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:left-64">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">
                {toOrder.length} product{toOrder.length === 1 ? "" : "s"} · {fmtMoney(total)}
              </p>
              <input
                className="mt-1 w-full max-w-md border-0 bg-transparent p-0 text-sm text-slate-600 outline-none placeholder:text-slate-400"
                placeholder="Add a note for head office (optional)"
                aria-label="Note for head office"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            {err && <p className="w-full text-sm text-rose-600 sm:w-auto">{err}</p>}
            <button
              type="button"
              className="btn-primary h-11 px-5 text-base"
              disabled={!toOrder.length}
              onClick={send}
            >
              <Send size={17} /> Send to head office
            </button>
          </div>
        </div>
      )}

      <Modal open={!!receiving} onClose={() => setReceiving(null)} title="Receive delivery">
        {(() => {
          const p = data.purchaseOrders.find((x) => x.id === receiving);
          if (!p) return null;
          return (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const er = run((d) =>
                  receivePO(
                    d,
                    p.id,
                    recQty.map((x) => Number(x) || 0),
                    undefined,
                    user!.name,
                  ),
                );
                if (er) return setErr(er);
                setErr(null);
                setReceiving(null);
                setFlash(`${p.poNo} received into ${st.storeName}.`);
              }}
            >
              <p className="text-sm text-slate-600">
                Count what arrived. Change a number if something is short.
              </p>
              <ul className="space-y-2">
                {p.lines.map((l, i) => (
                  <li key={l.refId} className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      {l.name}
                      <span className="block text-xs text-slate-500">ordered {l.qty - l.receivedQty}</span>
                    </span>
                    <input
                      className="input w-24 py-1 text-right"
                      type="number"
                      min={0}
                      aria-label={`Received ${l.name}`}
                      value={recQty[i] ?? ""}
                      onChange={(e) => setRecQty((x) => x.map((v, j) => (j === i ? e.target.value : v)))}
                    />
                  </li>
                ))}
              </ul>
              {err && <p className="text-sm text-rose-600">{err}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-ghost" onClick={() => setReceiving(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Receive into store
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>
    </div>
  );
}
