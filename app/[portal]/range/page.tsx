"use client";

// Category range: head office decides, per category, which products the supermarkets carry
// (approved) and which they must never buy (blocked). Only approved products show up in store orders.

import { useMemo, useState } from "react";
import { Ban, CheckCircle2, CircleDashed, Search } from "lucide-react";
import { can } from "@/lib/perms";
import { useStore } from "@/lib/store";
import { rangeRows, setRange, type RangeStatus } from "@/lib/erp/storeBuying";
import { fmtMoney } from "@/lib/utils";
import { Card, Modal, NoAccess, PageHeader, StatCard, Table, TabButtons } from "@/components/ui";

const LOOK: Record<RangeStatus, { label: string; icon: typeof Ban; on: string }> = {
  approved: { label: "Approved", icon: CheckCircle2, on: "bg-emerald-600 text-white" },
  undecided: { label: "Not decided", icon: CircleDashed, on: "bg-slate-600 text-white" },
  blocked: { label: "Blocked", icon: Ban, on: "bg-rose-600 text-white" },
};

export default function RangePage() {
  const { data, user, run } = useStore();
  const rows = useMemo(() => rangeRows(data), [data]);
  const [cat, setCat] = useState("");
  const [tab, setTab] = useState<"all" | RangeStatus>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [blocking, setBlocking] = useState<string[] | null>(null);
  const [why, setWhy] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!can(user, "buy") && !can(user, "po.approve")) return <NoAccess needs={["buy"]} />;
  const editable = can(user, "buy");

  const cats = [...new Set(rows.map((r) => r.category))].sort();
  const inCat = rows.filter((r) => !cat || r.category === cat);
  const term = q.trim().toLowerCase();
  const shown = inCat.filter(
    (r) => (tab === "all" || r.status === tab) && (!term || r.name.toLowerCase().includes(term)),
  );
  const count = (s: RangeStatus, list = rows) => list.filter((r) => r.status === s).length;

  const apply = (codes: string[], status: RangeStatus, reason?: string) => {
    const e = run((d) => setRange(d, user!, codes, status, reason));
    if (e) return setErr(e);
    setErr(null);
    setPicked([]);
    setBlocking(null);
    setWhy("");
  };
  const choose = (codes: string[], s: RangeStatus) =>
    s === "blocked" ? setBlocking(codes) : apply(codes, s);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Category range"
        subtitle="Decide what the supermarkets carry. Stores only see approved products in their orders, and can never order a blocked one."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Approved" value={count("approved")} tone="good" hint="Stores can order these" />
        <StatCard
          label="Blocked"
          value={count("blocked")}
          tone={count("blocked") ? "danger" : "default"}
          hint="Stores can't buy these"
        />
        <StatCard
          label="Not decided"
          value={count("undecided")}
          tone={count("undecided") ? "warn" : "default"}
          hint="Left out of store orders until you decide"
        />
        <StatCard label="Categories" value={cats.length} />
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
                return (
                  <li key={c || "all"}>
                    <button
                      type="button"
                      onClick={() => {
                        setCat(c);
                        setPicked([]);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left ${cat === c ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}
                    >
                      <span>{c || "All categories"}</span>
                      <span className="flex gap-1 text-xs tabular-nums">
                        <span className={cat === c ? "text-emerald-300" : "text-emerald-700"}>
                          {count("approved", list)}
                        </span>
                        {count("blocked", list) > 0 && (
                          <span className={cat === c ? "text-rose-300" : "text-rose-600"}>
                            · {count("blocked", list)}
                          </span>
                        )}
                        {count("undecided", list) > 0 && (
                          <span className={cat === c ? "text-amber-300" : "text-amber-600"}>
                            · {count("undecided", list)}?
                          </span>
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
                { id: "all", label: "All", count: inCat.length },
                { id: "approved", label: "Approved", count: count("approved", inCat) },
                { id: "undecided", label: "Not decided", count: count("undecided", inCat) },
                { id: "blocked", label: "Blocked", count: count("blocked", inCat) },
              ]}
              active={tab}
              onChange={setTab}
            />
            <div className="relative">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                className="input w-56 py-1.5 pl-8"
                placeholder="Search products"
                aria-label="Search products"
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
                onClick={() => choose(picked, "approved")}
              >
                Approve
              </button>
              <button
                type="button"
                className="rounded-lg bg-rose-600 px-3 py-1"
                onClick={() => choose(picked, "blocked")}
              >
                Block
              </button>
              <button
                type="button"
                className="rounded-lg bg-white/15 px-3 py-1"
                onClick={() => choose(picked, "undecided")}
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
                <th className="th">Supplier · agreed price</th>
                <th className="th text-right">Sold in stores (4 wks)</th>
              </tr>
            }
          >
            {shown.map((r) => (
              <tr key={r.code} className={r.status === "blocked" ? "bg-rose-50/40" : undefined}>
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
                    {r.status === "blocked" && r.entry?.reason && (
                      <span className="text-rose-600"> · {r.entry.reason}</span>
                    )}
                  </p>
                </td>
                <td className="td">
                  <div
                    className="inline-flex rounded-lg bg-slate-100 p-0.5"
                    role="group"
                    aria-label={`Range for ${r.name}`}
                  >
                    {(["approved", "undecided", "blocked"] as RangeStatus[]).map((s) => {
                      const L = LOOK[s];
                      return (
                        <button
                          key={s}
                          type="button"
                          disabled={!editable}
                          title={L.label}
                          aria-pressed={r.status === s}
                          onClick={() => r.status !== s && choose([r.code], s)}
                          className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${r.status === s ? L.on : "text-slate-500 hover:text-slate-800"} disabled:cursor-default`}
                        >
                          <L.icon size={13} />
                          <span className="hidden 2xl:inline">{L.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </td>
                <td className="td">
                  {r.supplier ? (
                    <>
                      <p className="text-slate-800">{r.supplier}</p>
                      <p className="text-xs text-slate-500">
                        {fmtMoney(r.price)} a unit
                        {r.negotiated ? ` · cases of ${r.pack}` : " · no agreed price yet"}
                      </p>
                    </>
                  ) : (
                    <span className="text-slate-400">No supplier</span>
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
        title={blocking && blocking.length > 1 ? `Block ${blocking.length} products` : "Block this product"}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            apply(blocking!, "blocked", why);
          }}
        >
          <p className="text-sm text-slate-600">
            Stores won&apos;t be able to order{" "}
            {blocking?.length === 1
              ? rows.find((r) => r.code === blocking[0])?.name
              : `these ${blocking?.length} products`}
            . They&apos;ll see the reason you give.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {["Brand not approved", "Wholesale only", "Delisted: poor sales", "Quality problem"].map((x) => (
              <button
                key={x}
                type="button"
                onClick={() => setWhy(x)}
                className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-200"
              >
                {x}
              </button>
            ))}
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
              Block
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
