"use client";

// Supplier terms: what head office has negotiated with each supplier. Lead time, payment days,
// minimum order and volume discount, plus the agreed price and case size of each product.
// Store orders and the combined supplier orders use these automatically.

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { can } from "@/lib/perms";
import { useStore } from "@/lib/store";
import { getRec, recs } from "@/lib/erp/ledger";
import { lastPrice } from "@/lib/erp/reorder";
import { blockOf, rangeOf, setTerms, termsOf, type SupplierTerms } from "@/lib/erp/storeBuying";
import { fmtDate, fmtMoney, isoDate } from "@/lib/utils";
import { Badge, Card, NoAccess, PageHeader, Table } from "@/components/ui";
import LinkInput from "@/components/erp/LinkInput";

type Draft = Omit<SupplierTerms, "items"> & { items: Record<string, { price: string; pack: string }> };

const toDraft = (t: SupplierTerms): Draft => ({
  ...t,
  items: Object.fromEntries(
    Object.entries(t.items).map(([k, v]) => [k, { price: String(v.price), pack: String(v.pack) }]),
  ),
});

// Supplier terms is switched off for now: the page is out of the menu and shows a notice.
// Set TERMS_ON to true (and uncomment the menu entry in components/Shell.tsx) to bring it back.
const TERMS_ON = false;

export default function TermsPage() {
  if (!TERMS_ON)
    return (
      <div className="space-y-6">
        <PageHeader title="Supplier terms" subtitle="This page is switched off for now." />
      </div>
    );
  return <TermsPageOn />;
}

function TermsPageOn() {
  const { data, user, run } = useStore();
  const sups = useMemo(
    () =>
      [...data.suppliers].sort(
        (a, b) =>
          Object.keys(termsOf(data, b.id).items).length - Object.keys(termsOf(data, a.id).items).length ||
          a.name.localeCompare(b.name),
      ),
    [data],
  );
  const [sid, setSid] = useState(sups[0]?.id ?? "");
  const [draft, setDraft] = useState<Draft>(() => toDraft(termsOf(data, sups[0]?.id ?? "")));
  const [adding, setAdding] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!can(user, "buy") && !can(user, "po.approve")) return <NoAccess needs={["buy"]} />;
  const editable = can(user, "buy");

  const sup = data.suppliers.find((s) => s.id === sid);
  const pickSupplier = (id: string) => {
    setSid(id);
    setDraft(toDraft(termsOf(data, id)));
    setMsg(null);
  };
  const set = (p: Partial<Draft>) => setDraft((x) => ({ ...x, ...p }));
  const num = (v: string | number) => (v === "" ? NaN : Number(v));
  const expired = draft.validUntil && draft.validUntil < isoDate();

  const save = () => {
    const e = run((d) =>
      setTerms(d, user!, sid, {
        ...draft,
        leadDays: num(draft.leadDays),
        payDays: num(draft.payDays),
        minOrder: num(draft.minOrder) || 0,
        discountPct: num(draft.discountPct) || 0,
        discountOver: num(draft.discountOver) || 0,
        items: Object.fromEntries(
          Object.entries(draft.items).map(([k, v]) => [
            k,
            { price: num(v.price), pack: Math.round(num(v.pack)) },
          ]),
        ),
      }),
    );
    setMsg(e ? { ok: false, text: e } : { ok: true, text: "Saved. New store orders use these terms." });
  };

  // products this supplier can be given a price for: in the supermarket range, same kind of goods
  const options = recs(data, "item")
    .filter((it) => !it.disabled && !draft.items[it.name] && (!sup || sup.sections.includes(it.section)))
    .map((it) => ({ value: it.name as string, label: it.itemName as string, hint: it.itemGroup as string }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Supplier terms"
        subtitle="What you've agreed with each supplier. Store orders and the combined supplier orders use these prices and terms automatically."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="self-start">
          <Card title="Suppliers">
            <ul className="-mx-2 space-y-0.5 text-sm">
              {sups.map((s) => {
                const t = termsOf(data, s.id);
                const n = Object.keys(t.items).length;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => pickSupplier(s.id)}
                      className={`w-full rounded-lg px-2 py-1.5 text-left ${sid === s.id ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}
                    >
                      <span className="block truncate">{s.name}</span>
                      <span className={`text-xs ${sid === s.id ? "text-white/70" : "text-slate-500"}`}>
                        {n ? `${n} agreed prices` : "No terms yet"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        {sup && (
          <div className="min-w-0 space-y-6">
            <Card
              title={sup.name}
              subtitle={`${sup.contactPerson} · ${sup.phone}`}
              action={
                expired ? (
                  <Badge tone="danger">Expired {fmtDate(draft.validUntil)}</Badge>
                ) : draft.validUntil ? (
                  <Badge tone="good">Valid until {fmtDate(draft.validUntil)}</Badge>
                ) : undefined
              }
            >
              <fieldset disabled={!editable} className="grid grid-cols-2 gap-4 md:grid-cols-3">
                <label>
                  <span className="label">Delivers in (days)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={draft.leadDays}
                    onChange={(e) => set({ leadDays: e.target.value as never })}
                  />
                </label>
                <label>
                  <span className="label">Pay within (days)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={draft.payDays}
                    onChange={(e) => set({ payDays: e.target.value as never })}
                  />
                </label>
                <label>
                  <span className="label">Minimum order ($)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={draft.minOrder}
                    onChange={(e) => set({ minOrder: e.target.value as never })}
                  />
                </label>
                <label>
                  <span className="label">Volume discount (%)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    value={draft.discountPct}
                    onChange={(e) => set({ discountPct: e.target.value as never })}
                  />
                </label>
                <label>
                  <span className="label">…on orders of ($ or more)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={draft.discountOver}
                    onChange={(e) => set({ discountOver: e.target.value as never })}
                  />
                </label>
                <label>
                  <span className="label">Terms valid until</span>
                  <input
                    className="input"
                    type="date"
                    value={draft.validUntil}
                    onChange={(e) => set({ validUntil: e.target.value })}
                  />
                </label>
                <label className="col-span-2 md:col-span-3">
                  <span className="label">Notes</span>
                  <input
                    className="input"
                    value={draft.notes}
                    onChange={(e) => set({ notes: e.target.value })}
                    placeholder="e.g. Free delivery on Tuesdays"
                  />
                </label>
              </fieldset>
            </Card>

            <Card
              title="Agreed prices"
              subtitle="Price for one unit, and how many units come in a case. Stores order in whole cases."
            >
              <Table
                preview={false}
                basic={false}
                empty={!Object.keys(draft.items).length}
                head={
                  <tr>
                    <th className="th">Product</th>
                    <th className="th text-right">Agreed price</th>
                    <th className="th text-right">Case of</th>
                    <th className="th text-right">Last paid</th>
                    {editable && <th className="th" />}
                  </tr>
                }
              >
                {Object.entries(draft.items).map(([code, v]) => {
                  const it = getRec(data, "item", code);
                  const last = lastPrice(data, code, sid);
                  const p = Number(v.price);
                  return (
                    <tr key={code}>
                      <td className="td">
                        <p className="font-medium text-slate-900">{it?.itemName ?? code}</p>
                        <p className="text-xs text-slate-500">
                          {code} · {it?.itemGroup}
                          {rangeOf(data, code) === "undecided" && (
                            <span className="text-amber-600"> · not in the range yet</span>
                          )}
                          {blockOf(data, code, sid) && (
                            <span className="text-rose-600">
                              {" "}
                              · blocked for this product: {blockOf(data, code, sid)!.reason}
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="td text-right">
                        <input
                          className="input ml-auto w-24 py-1 text-right"
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={!editable}
                          aria-label={`Agreed price for ${it?.itemName}`}
                          value={v.price}
                          onChange={(e) =>
                            set({ items: { ...draft.items, [code]: { ...v, price: e.target.value } } })
                          }
                        />
                      </td>
                      <td className="td text-right">
                        <input
                          className="input ml-auto w-20 py-1 text-right"
                          type="number"
                          min={1}
                          disabled={!editable}
                          aria-label={`Case size for ${it?.itemName}`}
                          value={v.pack}
                          onChange={(e) =>
                            set({ items: { ...draft.items, [code]: { ...v, pack: e.target.value } } })
                          }
                        />
                      </td>
                      <td className="td text-right">
                        {fmtMoney(last)}
                        {p > 0 && last > 0 && p < last && (
                          <p className="text-xs text-emerald-700">{Math.round((1 - p / last) * 100)}% less</p>
                        )}
                      </td>
                      {editable && (
                        <td className="td">
                          <div className="flex justify-end">
                            <button
                              type="button"
                              aria-label={`Remove ${it?.itemName}`}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              onClick={() => {
                                const items = { ...draft.items };
                                delete items[code];
                                set({ items });
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </Table>
              {editable && (
                <div className="mt-4 flex flex-wrap items-end gap-2">
                  <div className="w-72">
                    <span className="label">Add a product</span>
                    <LinkInput
                      value={adding}
                      options={options}
                      onChange={setAdding}
                      placeholder="Search products"
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={!adding}
                    onClick={() => {
                      set({
                        items: {
                          ...draft.items,
                          [adding]: { price: String(lastPrice(data, adding, sid) || ""), pack: "1" },
                        },
                      });
                      setAdding("");
                    }}
                  >
                    <Plus size={15} /> Add
                  </button>
                </div>
              )}
            </Card>

            {editable && (
              <div className="flex flex-wrap items-center justify-end gap-3">
                {msg && (
                  <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-rose-600"}`}>{msg.text}</p>
                )}
                <button type="button" className="btn-ghost" onClick={() => pickSupplier(sid)}>
                  Undo changes
                </button>
                <button type="button" className="btn-primary" onClick={save}>
                  Save terms
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
