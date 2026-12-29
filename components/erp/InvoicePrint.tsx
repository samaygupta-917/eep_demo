"use client";

import { createPortal } from "react-dom";
import type { Rec, Row } from "@/lib/erp/types";
import type { ErpData } from "@/lib/types";
import { getRec } from "@/lib/erp/ledger";
import { amountInWords } from "@/lib/erp/words";
import { docLocation, type VoucherKind } from "@/lib/erp/vouchers";
import { fmtDate } from "@/lib/utils";

const money = (n: number) =>
  "$" + (Number(n) || 0).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * The printed tax invoice. Lives in #print-root on <body>: hidden on screen,
 * and the only thing on paper when the page prints (see globals.css).
 */
export default function InvoicePrint({ d, r, kind }: { d: ErpData; r: Rec; kind: VoucherKind }) {
  if (typeof document === "undefined") return null;
  const s = d.settings;
  const partyName: string = r[kind.party] ?? "";
  // customers are ERP records; suppliers live in the buying list
  const c: { address?: string; phone?: string; email?: string; gstin?: string } | undefined =
    kind.party === "customer"
      ? (getRec(d, "customer", partyName) as
          { address?: string; phone?: string; email?: string; gstin?: string } | undefined)
      : d.suppliers.find((x) => x.name === partyName || x.id === partyName);
  // references worth printing when the document has them
  const refs: [string, unknown][] = (
    [
      ["Valid till", r.validTill && fmtDate(r.validTill)],
      ["Delivery note", r.deliveryNote],
      ["Purchase order", r.purchaseOrder],
      ["Supplier invoice no.", r.supplierInvoiceNo],
      ["Vehicle no.", r.vehicleNo],
      ["Driver / transporter", r.driver],
      ["Cashier", r.cashier],
    ] as [string, unknown][]
  ).filter(([, v]) => v);
  const disc = (r.rows ?? []).some((x: Row) => x.discountPct);
  const loc = docLocation(d, r);
  const terms: string =
    r.terms ||
    (kind.print === "TAX INVOICE"
      ? `Payment due ${r.dueDate ? `by ${fmtDate(r.dueDate)}` : "on receipt"}. Goods once sold are not taken back without a credit note.`
      : kind.print === "QUOTATION" || kind.print === "SUPPLIER QUOTATION"
        ? `Prices valid ${r.validTill ? `till ${fmtDate(r.validTill)}` : "for 30 days"}. Taxes as shown.`
        : "Goods received in good condition unless noted above.");
  const rows: Row[] = (r.rows ?? []).filter((x: Row) => x.itemCode);
  const stamp = r.docstatus === 2 ? "CANCELLED" : r.docstatus === 1 ? "" : "DRAFT";
  const lines = (t?: string) => (t ? t.split("\n").map((l, i) => <div key={i}>{l}</div>) : null);

  return createPortal(
    <div id="print-root">
      <div className="inv">
        {stamp && <div className="inv-stamp">{stamp}</div>}
        <div className="inv-head">
          <div className="inv-firm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon_orange.svg" alt="" className="inv-logo" />
            <div>
              <div className="inv-firm-name">{s.firmName}</div>
              <div className="inv-small">
                {lines(s.firmAddress)}
                {(s.firmPhone || s.firmEmail) && (
                  <div>{[s.firmPhone, s.firmEmail].filter(Boolean).join(" · ")}</div>
                )}
                {s.firmTaxNo && <div>Tax reg. no.: {s.firmTaxNo}</div>}
              </div>
            </div>
          </div>
          <div className="inv-title">
            <div>{kind.print}</div>
            <div className="inv-small">Original for recipient</div>
          </div>
        </div>

        <section className="inv-meta">
          <div className="inv-box">
            <div className="inv-cap">{kind.partyCap}</div>
            <div className="inv-strong">{partyName || "-"}</div>
            <div className="inv-small">
              {lines(c?.address)}
              {c?.phone && <div>Phone: {c.phone}</div>}
              {c?.email && <div>{c.email}</div>}
              {c?.gstin && <div>Tax reg. no.: {c.gstin}</div>}
            </div>
          </div>
          <table className="inv-box inv-kv">
            <tbody>
              <tr>
                <td>Number</td>
                <td className="inv-strong">{r.name || "-"}</td>
              </tr>
              <tr>
                <td>Date</td>
                <td>{r.postingDate ? fmtDate(r.postingDate) : "-"}</td>
              </tr>
              {loc && (
                <tr>
                  <td>{kind.party === "supplier" ? "Received at" : "Store / location"}</td>
                  <td>
                    <div className="inv-strong">{loc.name}</div>
                    {loc.address && <div className="inv-small">{loc.address}</div>}
                    {loc.phone && <div className="inv-small">{loc.phone}</div>}
                  </td>
                </tr>
              )}
              {r.dueDate && (
                <tr>
                  <td>Due date</td>
                  <td>{fmtDate(r.dueDate)}</td>
                </tr>
              )}
              {refs.map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{String(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <table className="inv-items">
          <thead>
            <tr>
              <th className="inv-c">#</th>
              <th>Description</th>
              <th className="inv-r">Qty</th>
              <th className="inv-r">Rate</th>
              {disc && <th className="inv-r">Disc %</th>}
              <th className="inv-r">Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x, i) => (
              <tr key={i}>
                <td className="inv-c">{i + 1}</td>
                <td>
                  <div className="inv-strong">{x.itemName || x.itemCode}</div>
                  <div className="inv-small">
                    {x.itemCode}
                    {x.batchNo ? ` · Batch ${x.batchNo}` : ""}
                    {x.serialNos ? ` · S/N ${x.serialNos}` : ""}
                  </div>
                </td>
                <td className="inv-r">{Number(x.qty || 0).toLocaleString("en-CA")}</td>
                <td className="inv-r">{money(x.rate)}</td>
                {disc && <td className="inv-r">{x.discountPct ? `${x.discountPct}%` : ""}</td>}
                <td className="inv-r">{money(x.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <section className="inv-foot">
          <div className="inv-words">
            <div className="inv-cap">Amount in words</div>
            <div className="inv-strong">{amountInWords(Number(r.grandTotal) || 0)}</div>
            {r.remarks && (
              <>
                <div className="inv-cap" style={{ marginTop: 12 }}>
                  Notes
                </div>
                <div className="inv-small">{r.remarks}</div>
              </>
            )}
            <div className="inv-cap" style={{ marginTop: 12 }}>
              Terms
            </div>
            <div className="inv-small">{terms}</div>
          </div>
          <table className="inv-totals">
            <tbody>
              <tr>
                <td>Total qty</td>
                <td>{Number(r.totalQty || 0).toLocaleString("en-CA")}</td>
              </tr>
              <tr>
                <td>Subtotal</td>
                <td>{money(r.netTotal)}</td>
              </tr>
              {(r.taxes ?? []).map((t: Row, i: number) => (
                <tr key={i}>
                  <td>{t.description}</td>
                  <td>{money(t.amount)}</td>
                </tr>
              ))}
              <tr className="inv-grand">
                <td>Total</td>
                <td>{money(r.grandTotal)}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="inv-sign">
          <div className="inv-small">
            {kind.party === "supplier" ? "Supplier signature" : "Customer signature"}
          </div>
          <div className="inv-r">
            <div className="inv-small">for {s.firmName}</div>
            <div className="inv-sigline">Authorised signatory</div>
          </div>
        </section>
        <div className="inv-thanks">Thank you for your business · This is a computer-generated document</div>
      </div>
    </div>,
    document.body,
  );
}
