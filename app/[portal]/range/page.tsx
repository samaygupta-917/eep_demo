"use client";

// Category range: head office decides, per category, which products the supermarkets carry (approved).
// A product can come from several suppliers: head office can block one supplier for a product (with a
// reason), and stores then buy it from the cheapest supplier that isn't blocked.

import { useEffect, useMemo, useState } from "react";
import { Ban, CheckCircle2, CircleDashed, Search, ShieldCheck } from "lucide-react";
import { can } from "@/lib/perms";
import { useStore } from "@/lib/store";
import {
  rangeRows,
  setRange,
  setSupplierBlock,
  type RangeRow,
  type RangeStatus,
} from "@/lib/erp/storeBuying";
import { fmtMoney } from "@/lib/utils";
import { Card, Modal, NoAccess, PageHeader, StatCard, Table, TabButtons } from "@/components/ui";

const LOOK: Record<RangeStatus, { label: string; icon: typeof Ban; on: string }> = {
  approved: { label: "Approved", icon: CheckCircle2, on: "bg-emerald-600 text-white" },
  undecided: { label: "Not decided", icon: CircleDashed, on: "bg-slate-600 text-white" },
};

type Tab = "all" | RangeStatus | "blocks" | "none";

export default function RangePage() {
  const { data, user, run } = useStore();
  const rows = useMemo(() => rangeRows(data), [data]);
  const [cat, setCat] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  // ?tab=blocks opens straight on the blocked suppliers (the dashboard's "Full report")
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "blocks") setTab("blocks");
  }, []);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [blocking, setBlocking] = useState<{ row: RangeRow; supplierId: string } | null>(null);
  const [why, setWhy] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!can(user, "buy") && !can(user, "po.approve")) return <NoAccess needs={["buy"]} />;
  const editable = can(user, "buy");

  const hasBlock = (r: RangeRow) => r.suppliers.some((s) => s.blocked);
  // approved, but every supplier is blocked: stores can't order it
  const noSupplier = (r: RangeRow) => r.status === "approved" && !r.supplierId;
  const cats = [...new Set(rows.map((r) => r.category))].sort();
  const inCat = rows.filter((r) => !cat || r.category === cat);
  const term = q.trim().toLowerCase();
  const shown = inCat.filter(
    (r) =>
      (tab === "all" ||
        (tab === "blocks" ? hasBlock(r) : tab === "none" ? noSupplier(r) : r.status === tab)) &&
      (!term ||
        r.name.toLowerCase().includes(term) ||
        r.suppliers.some((s) => s.name.toLowerCase().includes(term))),
  );
  const count = (s: RangeStatus, list = rows) => list.filter((r) => r.status === s).length;
  const blockCount = rows.reduce((n, r) => n + r.suppliers.filter((s) => s.blocked).length, 0);
  const stuck = rows.filter(noSupplier).length;

  const apply = (codes: string[], status: RangeStatus) => {
    const e = run((d) => setRange(d, user!, codes, status));
    if (e) return setErr(e);
    setErr(null);
    setPicked([]);
  };
  const block = (code: string, supplierId: string, reason: string | null) => {
    const e = run((d) => setSupplierBlock(d, user!, code, supplierId, reason));
    if (e) return setErr(e);
    setErr(null);
    setBlocking(null);
    setWhy("");
  };

  // who stores would buy from once this supplier is blocked
  const nextUp = blocking
    ? blocking.row.suppliers.find((s) => !s.blocked && s.supplierId !== blocking.supplierId)
    : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Category range"
        subtitle="Decide what the supermarkets carry, and which suppliers each product may come from. Stores buy every approved product from its cheapest supplier that isn't blocked."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Approved" value={count("approved")} tone="good" hint="Stores can order these" />
        <StatCard
          label="Not decided"
          value={count("undecided")}
          tone={count("undecided") ? "warn" : "default"}
          hint="Left out of store orders until you decide"
        />
        <StatCard label="Suppliers blocked" value={blockCount} hint="Each for one product" />
        <StatCard
          label="No supplier left"
          value={stuck}
          tone={stuck ? "danger" : "default"}
          hint="Approved, but every supplier is blocked"
        />
      </div>

      {err && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{err}</p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="self-start">
          <Card title="Categories">
            <ul className="-mx-2 space-y-0.5 text-sm">
              {["", ...cats].map((c) => {
                const list = rows.filter((r) => !c || r.category === c);
                const on = cat === c;
                return (
                  <li key={c || "all"}>
                    <button
                      type="button"
                      onClick={() => {
                        setCat(c);
                        setPicked([]);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left ${on ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}
                    >
                      <span>{c || "All categories"}</span>
                      <span className="flex items-center gap-1 text-xs tabular-nums">
                        <span className={on ? "text-emerald-300" : "text-emerald-700"}>
                          {count("approved", list)}
                        </span>
                        {count("undecided", list) > 0 && (
                          <span className={on ? "text-amber-300" : "text-amber-600"}>
                            · {count("undecided", list)}?
                          </span>
                        )}
                        {list.some(hasBlock) && (
                          <Ban
                            size={12}
                            className={on ? "text-rose-300" : "text-rose-500"}
                            aria-label="has a blocked supplier"
                          />
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabButtons
              tabs={[
                { id: "all" as Tab, label: "All", count: inCat.length },
                { id: "approved" as Tab, label: "Approved", count: count("approved", inCat) },
                { id: "undecided" as Tab, label: "Not decided", count: count("undecided", inCat) },
                { id: "blocks" as Tab, label: "Supplier blocked", count: inCat.filter(hasBlock).length },
                ...(stuck
                  ? [{ id: "none" as Tab, label: "No supplier left", count: inCat.filter(noSupplier).length }]
                  : []),
              ]}
              active={tab}
              onChange={setTab}
            />
            <div className="relative">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                className="input w-64 py-1.5 pl-8"
                placeholder="Search products or suppliers"
                aria-label="Search products or suppliers"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
          </div>

          {editable && picked.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white">
              <span className="mr-2">{picked.length} selected</span>
              <button
                type="button"
                className="rounded-lg bg-emerald-600 px-3 py-1"
                onClick={() => apply(picked, "approved")}
              >
                Approve
              </button>
              <button
                type="button"
                className="rounded-lg bg-white/15 px-3 py-1"
                onClick={() => apply(picked, "undecided")}
              >
                Not decided
              </button>
              <button
                type="button"
                className="ml-auto text-white/70 hover:text-white"
                onClick={() => setPicked([])}
              >
                Clear
              </button>
            </div>
          )}

          <Table
            preview={false}
            basic={false}
            empty={!shown.length}
            head={
              <tr>
                {editable && (
                  <th className="th w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      className="h-4 w-4"
                      checked={shown.length > 0 && shown.every((r) => picked.includes(r.code))}
                      onChange={(e) => setPicked(e.target.checked ? shown.map((r) => r.code) : [])}
                    />
                  </th>
                )}
                <th className="th">Product</th>
                <th className="th">In the range?</th>
                <th className="th">Suppliers</th>
                <th className="th text-right">Sold in stores (4 wks)</th>
              </tr>
            }
          >
            {shown.map((r) => (
              <tr key={r.code} className="align-top">
                {editable && (
                  <td className="td">
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.name}`}
                      className="h-4 w-4"
                      checked={picked.includes(r.code)}
                      onChange={(e) =>
                        setPicked((p) => (e.target.checked ? [...p, r.code] : p.filter((x) => x !== r.code)))
                      }
                    />
                  </td>
                )}
                <td className="td">
                  <p className="font-medium text-slate-900">{r.name}</p>
                  <p className="text-xs text-slate-500">
                    {r.code} · {r.category}
                  </p>
                </td>
                <td className="td">
                  <div
                    className="inline-flex rounded-lg bg-slate-100 p-0.5"
                    role="group"
                    aria-label={`Range for ${r.name}`}
                  >
                    {(["approved", "undecided"] as RangeStatus[]).map((s) => {
                      const L = LOOK[s];
                      return (
                        <button
                          key={s}
                          type="button"
                          disabled={!editable}
                          title={L.label}
                          aria-pressed={r.status === s}
                          onClick={() => r.status !== s && apply([r.code], s)}
                          className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${r.status === s ? L.on : "text-slate-500 hover:text-slate-800"} disabled:cursor-default`}
                        >
                          <L.icon size={13} />
                          <span className="hidden 2xl:inline">{L.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </td>
                <td className="td whitespace-normal">
                  {r.suppliers.length ? (
                    <ul className="space-y-1">
                      {r.suppliers.map((s) => {
                        const chosen = s.supplierId === r.supplierId;
                        return (
                          <li
                            key={s.supplierId}
                            className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm"
                          >
                            <span className={s.blocked ? "text-slate-400 line-through" : "text-slate-800"}>
                              {s.name}
                            </span>
                            <span className="text-xs text-slate-500">
                              {fmtMoney(s.price)}
                              {s.negotiated
                                ? s.pack > 1
                                  ? ` · case of ${s.pack}`
                                  : ""
                                : " · no agreed price"}
                            </span>
                            {chosen && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                                <ShieldCheck size={11} /> Stores buy from this one
                              </span>
                            )}
                            {s.blocked && (
                              <span className="rounded-full bg-rose-50 px-1.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200">
                                Blocked: {s.blocked}
                              </span>
                            )}
                            {editable &&
                              (s.blocked ? (
                                <button
                                  type="button"
                                  aria-label={`Allow ${s.name} again for ${r.name}`}
                                  className="text-xs font-medium text-teal-700 hover:underline"
                                  onClick={() => block(r.code, s.supplierId, null)}
                                >
                                  Allow again
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`Block ${s.name} for ${r.name}`}
                                  className="text-xs font-medium text-rose-600 hover:underline"
                                  onClick={() => setBlocking({ row: r, supplierId: s.supplierId })}
                                >
                                  Block
                                </button>
                              ))}
                          </li>
                        );
                      })}
                      {noSupplier(r) && (
                        <li className="text-xs font-medium text-rose-600">
                          Every supplier is blocked: stores can&apos;t order this until you allow one.
                        </li>
                      )}
                    </ul>
                  ) : (
                    <span className="text-slate-400">No supplier yet</span>
                  )}
                </td>
                <td className="td text-right">
                  {r.soldInStores || "-"}
                  {r.stores > 0 && <p className="text-xs text-slate-500">in {r.stores} stores</p>}
                </td>
              </tr>
            ))}
          </Table>
        </div>
      </div>

      <Modal
        open={!!blocking}
        onClose={() => {
          setBlocking(null);
          setWhy("");
        }}
        title="Block this supplier for this product"
      >
        {blocking && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              block(blocking.row.code, blocking.supplierId, why);
            }}
          >
            <p className="text-sm text-slate-600">
              Stores won&apos;t buy <b>{blocking.row.name}</b> from{" "}
              <b>{blocking.row.suppliers.find((s) => s.supplierId === blocking.supplierId)?.name}</b> any
              more. The product stays in the range.{" "}
              {nextUp ? (
                <>
                  They&apos;ll buy it from <b>{nextUp.name}</b> ({fmtMoney(nextUp.price)}) instead.
                </>
              ) : (
                <span className="text-rose-600">
                  There&apos;s no other supplier, so stores can&apos;t order it until you add one in Supplier
                  terms.
                </span>
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {["Quality complaints", "Late deliveries", "Price too high", "Not an approved brand"].map(
                (x) => (
                  <button
                    key={x}
                    type="button"
                    onClick={() => setWhy(x)}
                    className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-200"
                  >
                    {x}
                  </button>
                ),
              )}
            </div>
            <label className="block">
              <span className="label">Reason</span>
              <input className="input" value={why} onChange={(e) => setWhy(e.target.value)} autoFocus />
            </label>
            {err && <p className="text-sm text-rose-600">{err}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setBlocking(null)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary bg-rose-600 hover:bg-rose-700">
                Block supplier
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
