"use client";

import type { ReactNode } from "react";
import type { Field } from "@/lib/erp/doctypes";
import type { Rec, Row } from "@/lib/erp/types";
import type { ErpData } from "@/lib/types";
import { creditOf } from "@/lib/erp/credit";
import { getRec } from "@/lib/erp/ledger";
import { NARRATION_KEYS, VOUCHER_LABELS, docLocation, type VoucherKind } from "@/lib/erp/vouchers";
import { fmtDate } from "@/lib/utils";
import { MapPin, X } from "lucide-react";

const money = (n: number) =>
  (Number(n) || 0).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type Render = (f: Field, value: unknown, onChange: (v: unknown) => void, row?: Row) => ReactNode;

/**
 * A trade document (invoice, quotation, delivery or receipt note) laid out like a Tally
 * "Accounting Voucher Creation" screen: voucher no. and date on top, party and ledgers,
 * an item grid (Name of Item | Godown | Quantity | Rate | Amount), tax ledgers under the
 * items, the total line, then narration.
 */
export default function TallyVoucher({
  kind,
  d,
  fields,
  rowFields,
  r,
  locked,
  isNew,
  render,
  setField,
  setCell,
  removeRow,
}: {
  kind: VoucherKind;
  d: ErpData;
  fields: Field[];
  rowFields: Field[];
  r: Rec;
  locked: boolean;
  isNew: boolean;
  render: Render;
  setField: (k: string, v: unknown) => void;
  setCell: (i: number, k: string, v: unknown) => void;
  removeRow: (i: number) => void;
}) {
  const fld = (k: string) => fields.find((x) => x.key === k);
  const col = (k: string) => rowFields.find((x) => x.key === k);
  const rows: Row[] = r.rows ?? [];
  // Tally always keeps an empty line ready for the next item
  const lines: Row[] = locked ? rows : [...rows, {}];
  const party = kind.party;
  const bal = party === "customer" && r.customer ? creditOf(d, r.customer) : undefined;
  const narration = NARRATION_KEYS.find((k) => fld(k));
  // every other header field, split over the two columns (empty read-only ones left out)
  const extra = fields.filter(
    (f) =>
      ![party, "postingDate", narration].includes(f.key) &&
      !(f.type === "readonly" && (r[f.key] === undefined || r[f.key] === "")),
  );
  // left column: party (+ balance) then fields until both columns are about even
  const leftN = Math.max(0, Math.ceil((extra.length + 1 + (bal ? 1 : 0)) / 2) - 1 - (bal ? 1 : 0));
  const hasDisc = !!col("discountPct");
  const loc = docLocation(d, r);
  const date = r.postingDate ? new Date(r.postingDate + "T00:00:00") : null;

  const cell = (k: string, i: number, row: Row) => {
    // a submitted voucher reads like Tally's display screen: item names, figures right-aligned
    if (locked && k === "itemCode")
      return (
        <div className="px-2 py-1.5">
          <div className="font-medium">{row.itemName || row.itemCode}</div>
          {row.itemName && <div className="text-[11px] text-slate-400">{row.itemCode}</div>}
        </div>
      );
    if (locked && (k === "qty" || k === "rate" || k === "discountPct"))
      return (
        <div className="px-2 py-1.5 text-right tabular-nums">
          {k === "qty"
            ? Number(row.qty || 0).toLocaleString("en-CA")
            : k === "rate"
              ? money(row.rate)
              : row.discountPct
                ? `${row.discountPct} %`
                : ""}
        </div>
      );
    const f = col(k);
    return f ? render(f, row[k], (v) => setCell(i, k, v), row) : null;
  };
  // batch / serial numbers only where the item is tracked (or one is already filled in)
  const tracking = (i: number, row: Row) => {
    const it = row.itemCode ? getRec(d, "item", row.itemCode) : undefined;
    const keys = (["batchNo", "serialNos"] as const).filter(
      (k) => col(k) && (row[k] || (k === "batchNo" ? it?.hasBatch : it?.hasSerial)),
    );
    if (!keys.length) return null;
    return (
      <div className="flex flex-wrap gap-2 px-1 pb-1">
        {keys.map((k) => (
          <label key={k} className="flex min-w-[10rem] flex-1 items-center gap-1 text-[11px] text-slate-500">
            {k === "batchNo" ? "Batch" : "Serial nos"}
            <div className="min-w-0 flex-1">{cell(k, i, row)}</div>
          </label>
        ))}
      </div>
    );
  };
  const top = (k: string, label = VOUCHER_LABELS[k] ?? fld(k)?.label ?? k, after?: ReactNode) => {
    const f = fld(k);
    if (!f) return null;
    return (
      <div className="tally-line">
        <span className="tally-lbl">
          {label}
          {f.required && !locked && <span className="text-red-500">*</span>}
        </span>
        <span className="tally-colon">:</span>
        <div className="min-w-0 flex-1">{render(f, r[k], (v) => setField(k, v))}</div>
        {after}
      </div>
    );
  };

  return (
    <section className="tally card overflow-hidden !rounded-xl !p-0">
      <div className="flex items-center justify-between bg-[#1f4e5f] px-4 py-1.5 text-xs font-semibold tracking-wide text-white">
        <span>Accounting Voucher {isNew ? "Creation" : locked ? "Display" : "Alteration"}</span>
        <span className="opacity-80">{d.settings.firmName}</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3 border-b tally-line-b tally-soft px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span className="rounded bg-[#1f4e5f] px-3 py-1 text-sm font-bold text-white">{kind.type}</span>
          <span className="text-sm">
            <span className="text-slate-500">No. </span>
            <b className="tabular-nums">{r.name || "(new)"}</b>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          {loc && (
            <span className="flex items-center gap-1.5 text-slate-600" title={loc.address}>
              <MapPin size={14} className="tally-ink" />
              <span className="font-medium">{loc.name}</span>
            </span>
          )}
          <div className="flex items-center gap-2">
            <span className="text-slate-500">Date</span>
            <div className="w-40">
              {fld("postingDate") &&
                render(fld("postingDate")!, r.postingDate, (v) => setField("postingDate", v))}
            </div>
          </div>
          {date && <b className="tally-ink">{DAYS[date.getDay()]}</b>}
        </div>
      </div>

      <div className="grid gap-x-8 gap-y-0.5 border-b tally-line-b tally-panel px-4 py-3 text-sm lg:grid-cols-2">
        <div>
          {top(party)}
          {bal && (
            <div className="tally-line text-xs">
              <span className="tally-lbl text-slate-500">Current balance</span>
              <span className="tally-colon">:</span>
              <span className="tabular-nums font-semibold tally-ink">
                {money(bal?.due ?? 0)} Dr
                {bal && bal.overdue > 0 && (
                  <span className="ml-2 font-normal text-red-600">({money(bal.overdue)} overdue)</span>
                )}
              </span>
            </div>
          )}
          {extra.slice(0, leftN).map((f) => (
            <div key={f.key}>{top(f.key)}</div>
          ))}
        </div>
        <div>
          {extra.slice(leftN).map((f) => (
            <div key={f.key}>{top(f.key)}</div>
          ))}
        </div>
      </div>

      {/* phones: one block per line instead of a squeezed grid */}
      <div className="tally-grid divide-y divide-slate-100 sm:hidden">
        {lines.map((row, i) => {
          const blank = i === rows.length;
          return (
            <div key={i} className="tally-row space-y-1 px-3 py-2">
              <div className="flex items-start gap-1">
                <span className="w-5 pt-2 text-xs text-slate-400">{blank ? "+" : i + 1}</span>
                <div className="min-w-0 flex-1">
                  {cell("itemCode", i, row)}
                  {!blank && tracking(i, row)}
                </div>
                {!locked && !blank && (
                  <button
                    className="rounded p-1.5 text-slate-300 hover:text-red-600"
                    onClick={() => removeRow(i)}
                    aria-label="Remove row"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              {!blank && (
                <div className="grid grid-cols-3 items-center gap-2 pl-6 text-xs text-slate-500">
                  <label>
                    Qty
                    {cell("qty", i, row)}
                  </label>
                  <label>
                    Rate
                    {cell("rate", i, row)}
                  </label>
                  {hasDisc && <label className="col-span-3">Disc %{cell("discountPct", i, row)}</label>}
                  <div className="text-right">
                    Amount
                    <div className="py-1.5 text-sm font-medium tabular-nums text-slate-800">
                      {money(row.amount)}
                    </div>
                  </div>
                  {col("warehouse") && <div className="col-span-3">{cell("warehouse", i, row)}</div>}
                </div>
              )}
            </div>
          );
        })}
        {(r.taxes ?? []).map((t: Row, i: number) => (
          <div key={`t${i}`} className="flex justify-between px-3 py-1.5 text-sm">
            <span className="font-semibold italic">{t.description}</span>
            <span className="tabular-nums">{money(t.amount)}</span>
          </div>
        ))}
        <div className="flex justify-between border-y-2 tally-rule tally-soft px-3 py-2 font-bold">
          <span>Total · {(r.totalQty ?? 0).toLocaleString("en-CA")} qty</span>
          <span className="tabular-nums">${money(r.grandTotal)}</span>
        </div>
      </div>

      <div className="tally-grid hidden sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b tally-rule text-xs font-semibold tally-ink">
              <th className="w-8 px-2 py-2 text-left">Sl</th>
              <th className="px-2 py-2 text-left">Name of Item</th>
              {col("warehouse") && (
                <th className="hidden px-2 py-2 text-left md:table-cell md:w-44">Godown</th>
              )}
              <th className="w-24 px-2 py-2 text-right">Quantity</th>
              <th className="w-28 px-2 py-2 text-right">Rate</th>
              {hasDisc && <th className="w-20 px-2 py-2 text-right">Disc %</th>}
              <th className="w-32 px-2 py-2 text-right">Amount</th>
              {!locked && <th className="w-8" />}
            </tr>
          </thead>
          <tbody>
            {lines.map((row, i) => {
              const blank = i === rows.length;
              return (
                <tr key={i} className="tally-row align-top">
                  <td className="px-2 py-1 text-xs text-slate-400">{blank ? "" : i + 1}</td>
                  <td className="px-1 py-0.5">
                    {cell("itemCode", i, row)}
                    {!blank && tracking(i, row)}

                    {col("warehouse") && !blank && (
                      <div className="px-1 md:hidden">{cell("warehouse", i, row)}</div>
                    )}
                  </td>
                  {col("warehouse") && (
                    <td className="hidden px-1 py-0.5 md:table-cell">
                      {!blank && cell("warehouse", i, row)}
                    </td>
                  )}
                  <td className="px-1 py-0.5">{!blank && cell("qty", i, row)}</td>
                  <td className="px-1 py-0.5">{!blank && cell("rate", i, row)}</td>
                  {hasDisc && <td className="px-1 py-0.5">{!blank && cell("discountPct", i, row)}</td>}
                  <td className="px-3 py-2 text-right tabular-nums">{!blank && money(row.amount)}</td>
                  {!locked && (
                    <td className="py-1">
                      {!blank && (
                        <button
                          className="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600"
                          onClick={() => removeRow(i)}
                          aria-label="Remove row"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            {(r.taxes ?? []).map((t: Row, i: number) => (
              <tr key={`t${i}`} className="text-sm">
                <td />
                <td
                  className="px-3 py-1 font-semibold italic text-slate-700"
                  colSpan={col("warehouse") ? 2 : 1}
                >
                  {t.description}
                </td>
                <td />
                <td className="px-3 py-1 text-right tabular-nums text-slate-500">
                  {t.rate ? `${t.rate} %` : ""}
                </td>
                {hasDisc && <td />}
                <td className="px-3 py-1 text-right tabular-nums">{money(t.amount)}</td>
                {!locked && <td />}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-y-2 tally-rule tally-soft font-bold">
              <td />
              <td className="px-3 py-2" colSpan={col("warehouse") ? 2 : 1}>
                Total
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {(r.totalQty ?? 0).toLocaleString("en-CA")}
              </td>
              <td />
              {hasDisc && <td />}
              <td className="px-3 py-2 text-right tabular-nums">${money(r.grandTotal)}</td>
              {!locked && <td />}
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-start gap-x-8 gap-y-2 tally-panel px-4 py-3 text-sm">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          {narration && top(narration, narration === "terms" ? "Terms" : "Narration")}
        </div>
        <div className="text-right text-xs text-slate-500">
          {r.postingDate && <>Dated {fmtDate(r.postingDate)} · </>}
          {rows.length} item(s) · net {money(r.netTotal)}
        </div>
      </div>
    </section>
  );
}
