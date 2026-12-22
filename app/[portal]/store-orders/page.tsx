"use client";

// Store orders: what every store checked and sent, combined into one order per supplier.
// The purchasing team checks each combined order and approves it at the agreed terms; that sends one
// purchase order per store (each store receives its own delivery), all under one CO number.

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, PiggyBank, Truck, X } from "lucide-react";
import { can } from "@/lib/perms";
import { useStore } from "@/lib/store";
import { isoAdd, recs } from "@/lib/erp/ledger";
import {
  approveSupplierOrder,
  canApproveBuying,
  consolidation,
  dropStoreLine,
  priceUp,
  type StoreOrder,
  type SupplierGroup,
} from "@/lib/erp/storeBuying";
import { fmtDate, fmtMoney, isoDate } from "@/lib/utils";
import { Badge, Card, Modal, NoAccess, PageHeader, StatCard, Table, TabButtons } from "@/components/ui";

type Tab = "approve" | "stores" | "placed";

const STATUS_TONE: Record<StoreOrder["status"], "warn" | "good" | "info" | "muted" | "danger"> = {
  waiting: "warn",
  ordered: "good",
  "part ordered": "info",
  dropped: "danger",
  cancelled: "muted",
};

export default function StoreOrdersPage() {
  const { data, user, run } = useStore();
  const groups = useMemo(() => consolidation(data), [data]);
  const [tab, setTab] = useState<Tab>("approve");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<SupplierGroup | null>(null);
  const [drop, setDrop] = useState<{ orderId: string; code: string; label: string } | null>(null);
  const [why, setWhy] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  if (!can(user, "buy") && !can(user, "po.approve")) return <NoAccess needs={["po.approve"]} />;
  const approver = canApproveBuying(user!);

  const storeName = (id: string) =>
    String(recs(data, "store").find((s) => s.id === id)?.storeName ?? "Store").replace(/ Store$/, "");
  const supName = (id: string) => data.suppliers.find((s) => s.id === id)?.name ?? "Supplier";
  const storeOrders = data.storeOrders ?? [];
  const placed = data.supplierOrders ?? [];

  // the group with the quantities typed on this page
  const edited = (g: SupplierGroup) => {
    const lines = g.lines.map((l) => ({
      ...l,
      stores: l.stores.map((s) => {
        const v = qty[`${s.orderId}|${l.code}`];
        return { ...s, qty: v === undefined || v === "" ? s.qty : Math.max(0, Number(v) || 0) };
      }),
    }));
    return {
      lines,
      ...priceUp(
        g.terms,
        lines.filter((l) => !l.blocked),
      ),
    };
  };

  const approve = (g: SupplierGroup) => {
    const q: Record<string, number> = {};
    for (const l of g.lines)
      for (const s of l.stores) {
        const v = qty[`${s.orderId}|${l.code}`];
        if (v !== undefined && v !== "") q[`${s.orderId}|${l.code}`] = Math.max(0, Number(v) || 0);
      }
    let res: { no: string; poNos: string[] } | null = null;
    const e = run((d) => {
      const r = approveSupplierOrder(d, user!, g.supplierId, { qty: q });
      if ("error" in r) return r.error;
      res = r;
    });
    setConfirm(null);
    if (e) return setErr(e);
    const r = res as unknown as { no: string; poNos: string[] };
    setErr(null);
    setFlash(`${r.no} ordered from ${g.supplier}: ${r.poNos.length} purchase orders, one for each store.`);
  };

  const waitingStores = new Set(storeOrders.filter((o) => o.status === "waiting").map((o) => o.storeId)).size;
  const total = groups.reduce((s, g) => s + g.net, 0);
  const saving = groups.reduce((s, g) => s + g.extraSaving, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Store orders"
        subtitle="Orders the stores checked and sent, combined by supplier. Approve each supplier once: it's ordered at the agreed terms, with one delivery per store."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Stores waiting" value={waitingStores} tone={waitingStores ? "warn" : "default"} />
        <StatCard label="Supplier orders to approve" value={groups.length} />
        <StatCard label="Value to order" value={fmtMoney(total)} hint="After volume discounts" />
        <StatCard
          label="Saved by combining"
          value={fmtMoney(saving)}
          tone={saving ? "good" : "default"}
          hint="Discounts no store would get on its own"
        />
      </div>

      {flash && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 size={16} /> {flash}
        </p>
      )}
      {err && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{err}</p>
      )}
      {!approver && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 ring-1 ring-slate-200">
          You can see these orders. Approving them is for the purchasing team.
        </p>
      )}

      <TabButtons
        tabs={[
          { id: "approve", label: "To approve", count: groups.length },
          { id: "stores", label: "By store", count: storeOrders.length },
          { id: "placed", label: "Ordered", count: placed.length },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === "approve" &&
        (groups.length ? (
          groups.map((g) => {
            const e = edited(g);
            const t = g.terms;
            const guesses = g.lines.filter((l) => !l.negotiated).length;
            const checks = g.lines.flatMap((l) =>
              l.stores.filter((s) => s.counted !== undefined).map((s) => ({ l, s })),
            );
            return (
              <Card
                key={g.supplierId}
                title={g.supplier}
                subtitle={`${g.stores} store${g.stores === 1 ? "" : "s"} · ${g.lines.length} product${g.lines.length === 1 ? "" : "s"} · waiting since ${fmtDate(g.since)}`}
                action={
                  <div className="text-right">
                    <p className="text-lg font-semibold tabular-nums text-slate-900">{fmtMoney(e.net)}</p>
                    {e.discount > 0 && (
                      <p className="text-xs text-emerald-700">
                        {t.discountPct}% volume discount: −{fmtMoney(e.discount)}
                      </p>
                    )}
                  </div>
                }
              >
                <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span>Delivers in {t.leadDays} days</span>
                  <span>Pay in {t.payDays} days</span>
                  {t.minOrder > 0 && <span>Minimum order {fmtMoney(t.minOrder)}</span>}
                  {t.discountPct > 0 && (
                    <span>
                      {t.discountPct}% off orders of {fmtMoney(t.discountOver)} or more
                    </span>
                  )}
                  {t.validUntil && t.validUntil < isoDate() && (
                    <span className="text-rose-600">Terms expired {fmtDate(t.validUntil)}</span>
                  )}
                </p>

                <div className="mb-3 space-y-2">
                  {e.extraSaving > 0 && (
                    <Note tone="good" icon={PiggyBank}>
                      Combining {g.stores} stores reaches the {t.discountPct}% discount:{" "}
                      {fmtMoney(e.extraSaving)} that the stores wouldn&apos;t get ordering one by one.
                    </Note>
                  )}
                  {e.belowMin && (
                    <Note tone="warn" icon={AlertTriangle}>
                      {fmtMoney(e.gross)} is under {g.supplier}&apos;s {fmtMoney(t.minOrder)} minimum. You can
                      wait for more stores, or order anyway.
                    </Note>
                  )}
                  {!e.belowMin && g.storesUnderMin > 0 && (
                    <Note tone="info" icon={Truck}>
                      {g.storesUnderMin} of these stores would have been under the minimum ordering alone.
                    </Note>
                  )}
                  {guesses > 0 && (
                    <Note tone="warn" icon={AlertTriangle}>
                      {guesses} product{guesses > 1 ? "s have" : " has"} no agreed price yet, so the last
                      price paid is used.
                      {/* Supplier terms switched off for now:
                      {" "}<Link href="terms" className="underline">Set terms</Link> */}
                    </Note>
                  )}
                  {checks.map(({ l, s }) => (
                    <Note key={s.orderId + l.code} tone="info" icon={AlertTriangle}>
                      {storeName(s.storeId)} counted {s.counted} of {l.name} on the shelf; the system said{" "}
                      {s.systemStock}. Worth a stock count.
                    </Note>
                  ))}
                </div>

                <Table
                  preview={false}
                  basic={false}
                  head={
                    <tr>
                      <th className="th">Product</th>
                      <th className="th">Stores</th>
                      <th className="th text-right">Total</th>
                      <th className="th text-right">Price</th>
                      <th className="th text-right">Value</th>
                    </tr>
                  }
                >
                  {e.lines.map((l) => {
                    const n = l.stores.reduce((s, x) => s + x.qty, 0);
                    return (
                      <tr key={l.code}>
                        <td className="td">
                          <p
                            className={`font-medium ${l.blocked ? "text-slate-400 line-through" : "text-slate-900"}`}
                          >
                            {l.name}
                          </p>
                          {l.blocked && (
                            <p className="text-xs text-rose-600">
                              Supplier blocked for it since it was sent: won&apos;t be ordered from them
                            </p>
                          )}
                          <p className="text-xs text-slate-500">
                            {l.pack > 1 ? `Cases of ${l.pack}` : "Single units"}
                          </p>
                        </td>
                        <td className="td">
                          <div className="flex flex-wrap gap-1.5">
                            {l.stores.map((s) => {
                              const k = `${s.orderId}|${l.code}`;
                              const changed = s.qty !== s.suggested && s.suggested > 0;
                              return (
                                <span
                                  key={k}
                                  className="inline-flex items-center gap-1 rounded-lg bg-slate-50 py-0.5 pl-2 pr-0.5 text-xs ring-1 ring-slate-200"
                                  title={changed ? `The system suggested ${s.suggested}` : undefined}
                                >
                                  <span className="text-slate-600">{storeName(s.storeId)}</span>
                                  <input
                                    type="number"
                                    min={0}
                                    step={l.pack}
                                    disabled={!approver}
                                    aria-label={`${storeName(s.storeId)} quantity of ${l.name}`}
                                    value={qty[k] ?? s.qty}
                                    onChange={(ev) => setQty((x) => ({ ...x, [k]: ev.target.value }))}
                                    className="w-14 rounded border border-slate-200 bg-white px-1 py-0.5 text-right tabular-nums"
                                  />
                                  {approver && (
                                    <button
                                      type="button"
                                      aria-label={`Take ${l.name} out of ${storeName(s.storeId)}'s order`}
                                      title="Take out, with a reason for the store"
                                      className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                      onClick={() =>
                                        setDrop({
                                          orderId: s.orderId,
                                          code: l.code,
                                          label: `${l.name} for ${storeName(s.storeId)}`,
                                        })
                                      }
                                    >
                                      <X size={13} />
                                    </button>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="td text-right">{n}</td>
                        <td className="td text-right">
                          {fmtMoney(l.price)}
                          {!l.negotiated && <p className="text-[11px] text-amber-600">last paid</p>}
                        </td>
                        <td className="td text-right">{l.blocked ? "-" : fmtMoney(l.price * n)}</td>
                      </tr>
                    );
                  })}
                </Table>

                {approver && (
                  <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                    <p className="text-sm text-slate-500">
                      Arrives about {fmtDate(isoAdd(isoDate(), t.leadDays || 3))}
                    </p>
                    <button type="button" className="btn-primary" onClick={() => setConfirm(g)}>
                      Approve and order
                    </button>
                  </div>
                )}
              </Card>
            );
          })
        ) : (
          <Card>
            <p className="py-6 text-center text-sm text-slate-500">
              Nothing waiting. Store orders show up here as soon as a store sends one.
            </p>
          </Card>
        ))}

      {tab === "stores" && (
        <Card title="Orders sent by stores">
          <Table
            preview={false}
            basic={false}
            empty={!storeOrders.length}
            head={
              <tr>
                <th className="th">Order</th>
                <th className="th">Store</th>
                <th className="th">Products</th>
                <th className="th text-right">Value</th>
                <th className="th">Status</th>
              </tr>
            }
          >
            {storeOrders.map((o) => (
              <tr key={o.id}>
                <td className="td">
                  <p className="font-medium text-slate-900">{o.no}</p>
                  <p className="text-xs text-slate-500">
                    {fmtDate(o.createdOn)} · {o.createdBy}
                  </p>
                </td>
                <td className="td">
                  {storeName(o.storeId)}
                  {o.note && <p className="text-xs text-slate-500">“{o.note}”</p>}
                </td>
                <td className="td">
                  <ul className="space-y-0.5 text-xs">
                    {o.lines.map((l) => (
                      <li
                        key={l.code}
                        className={l.status === "dropped" ? "text-slate-400 line-through" : "text-slate-700"}
                      >
                        {l.qty} × {l.name}
                        {l.status === "ordered" && l.orderedQty !== l.qty && ` (ordered ${l.orderedQty})`}
                        {l.status === "ordered" && l.groupNo && (
                          <span className="text-emerald-700"> · {l.groupNo}</span>
                        )}
                        {l.status === "dropped" && l.reason && (
                          <span className="no-underline"> · {l.reason}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="td text-right">
                  {fmtMoney(o.lines.reduce((s, l) => s + l.qty * l.price, 0))}
                </td>
                <td className="td">
                  <Badge tone={STATUS_TONE[o.status]}>
                    {o.status === "waiting" ? "Waiting" : o.status[0].toUpperCase() + o.status.slice(1)}
                  </Badge>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {tab === "placed" && (
        <Card title="Combined orders placed with suppliers">
          <Table
            preview={false}
            basic={false}
            empty={!placed.length}
            head={
              <tr>
                <th className="th">Order</th>
                <th className="th">Supplier</th>
                <th className="th text-right">Stores</th>
                <th className="th text-right">Value</th>
                <th className="th">Arrives</th>
                <th className="th">Purchase orders</th>
              </tr>
            }
          >
            {placed.map((o) => (
              <tr key={o.id}>
                <td className="td">
                  <p className="font-medium text-slate-900">{o.no}</p>
                  <p className="text-xs text-slate-500">
                    {fmtDate(o.createdOn)} · approved by {o.approvedBy}
                  </p>
                </td>
                <td className="td">
                  {supName(o.supplierId)}
                  <p className="text-xs text-slate-500">Pay in {o.payDays} days</p>
                </td>
                <td className="td text-right">{o.poNos.length}</td>
                <td className="td text-right">
                  {fmtMoney(o.net)}
                  {o.discount > 0 && (
                    <p className="text-xs text-emerald-700">−{fmtMoney(o.discount)} discount</p>
                  )}
                </td>
                <td className="td">{fmtDate(o.expectedOn)}</td>
                <td className="td">
                  <div className="flex flex-wrap gap-1">
                    {o.poNos.map((no) => {
                      const p = data.purchaseOrders.find((x) => x.poNo === no);
                      return p ? (
                        <Link
                          key={no}
                          href={`purchase-orders?po=${p.id}`}
                          className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700 hover:bg-slate-200"
                          title={storeName(p.storeId ?? "")}
                        >
                          {no}
                        </Link>
                      ) : null;
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm ? `Order from ${confirm.supplier}` : ""}
      >
        {confirm &&
          (() => {
            const e = edited(confirm);
            const storesIn = new Set(
              e.lines.flatMap((l) => l.stores.filter((s) => s.qty > 0).map((s) => s.storeId)),
            );
            return (
              <div className="space-y-4 text-sm">
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
                  <dt className="text-slate-500">Purchase orders</dt>
                  <dd className="text-right">{storesIn.size}, one for each store</dd>
                  <dt className="text-slate-500">Before discount</dt>
                  <dd className="text-right tabular-nums">{fmtMoney(e.gross)}</dd>
                  {e.discount > 0 && (
                    <>
                      <dt className="text-slate-500">{confirm.terms.discountPct}% volume discount</dt>
                      <dd className="text-right tabular-nums text-emerald-700">−{fmtMoney(e.discount)}</dd>
                    </>
                  )}
                  <dt className="font-semibold text-slate-900">To pay in {confirm.terms.payDays} days</dt>
                  <dd className="text-right font-semibold tabular-nums">{fmtMoney(e.net)}</dd>
                  <dt className="text-slate-500">Arrives about</dt>
                  <dd className="text-right">{fmtDate(isoAdd(isoDate(), confirm.terms.leadDays || 3))}</dd>
                </dl>
                {e.belowMin && (
                  <p className="text-amber-700">
                    This is under the supplier&apos;s {fmtMoney(confirm.terms.minOrder)} minimum.
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-ghost" onClick={() => setConfirm(null)}>
                    Cancel
                  </button>
                  <button type="button" className="btn-primary" onClick={() => approve(confirm)}>
                    Approve and order
                  </button>
                </div>
              </div>
            );
          })()}
      </Modal>

      <Modal
        open={!!drop}
        onClose={() => {
          setDrop(null);
          setWhy("");
        }}
        title="Take out of the order"
      >
        <form
          className="space-y-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            const e = run((d) => dropStoreLine(d, user!, drop!.orderId, drop!.code, why));
            if (e) return setErr(e);
            setErr(null);
            setDrop(null);
            setWhy("");
          }}
        >
          <p className="text-sm text-slate-600">
            {drop?.label} won&apos;t be ordered. The store sees your reason.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {[
              "Enough stock already",
              "Being delisted",
              "Supplier out of stock",
              "Order from the warehouse instead",
            ].map((x) => (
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
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setDrop(null)}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Take out
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function Note({
  tone,
  icon: Icon,
  children,
}: {
  tone: "good" | "warn" | "info";
  icon: typeof AlertTriangle;
  children: React.ReactNode;
}) {
  const c = {
    good: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    warn: "bg-amber-50 text-amber-800 ring-amber-200",
    info: "bg-sky-50 text-sky-800 ring-sky-200",
  }[tone];
  return (
    <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ring-1 ${c}`}>
      <Icon size={15} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
