// Grocery back store split into Frozen, Chilled and Dry stores, and supplier POs split into
// one receiving part per warehouse (each warehouse books in its own goods; together they close the PO).

import type { ErpData, PurchaseOrder } from "../types";
import type { Rec, Row } from "./types";
import { WH, ZONE_LIST, getRec, itemByRef, recs, zoneOf } from "./ledger";

/** add the three stores and move grocery back-store stock (and its history) into them; runs once */
export function ensureZones(d: ErpData) {
  const e = d.erp as ErpData["erp"] & { zonesV1?: boolean };
  if (e.zonesV1) return;
  const whs = recs(d, "warehouse");
  for (const z of ZONE_LIST)
    if (!whs.some((w) => w.name === z.wh))
      whs.push({ id: z.wh, name: z.wh, warehouseName: z.name, section: "grocery", address: z.address });
  const gs = whs.find((w) => w.name === WH.groceryStore);
  if (gs) gs.warehouseName = "Grocery - Back Store (all zones)";

  const grocery = new Map(
    recs(d, "item")
      .filter((i) => i.section === "grocery")
      .map((i) => [i.name as string, i]),
  );
  for (const it of grocery.values())
    if (it.defaultWarehouse === WH.groceryStore) it.defaultWarehouse = zoneOf(it);
  // stock ledger and document rows: back-store lines name the item's own store
  for (const s of d.erp.sle) {
    const it = s.warehouse === WH.groceryStore ? grocery.get(s.itemCode) : undefined;
    if (it) s.warehouse = zoneOf(it);
  }
  for (const list of Object.values(d.erp.records))
    for (const r of list)
      for (const t of ["rows", "items"])
        for (const row of (r[t] as Row[] | undefined) ?? []) {
          const it = row?.itemCode ? grocery.get(row.itemCode) : undefined;
          if (!it) continue;
          for (const k of ["warehouse", "sWarehouse", "tWarehouse"])
            if (row[k] === WH.groceryStore) row[k] = zoneOf(it);
        }
  e.zonesV1 = true;
}

export type PartStatus = "waiting" | "partial" | "received";
export interface POPart {
  warehouse: string;
  name: string;
  /** indexes into po.lines */
  lines: number[];
  ordered: number;
  received: number;
  status: PartStatus;
}

/** the warehouse a PO line is booked into */
export function lineWarehouse(d: ErpData, po: PurchaseOrder, refId: string): string {
  if (po.storeId) {
    const st = getRec(d, "store", po.storeId);
    if (st?.warehouse) return st.warehouse as string;
  }
  const it = itemByRef(d, refId);
  if (!it) return WH.groceryStore;
  return it.section === "grocery" ? zoneOf(it) : ((it.defaultWarehouse as string) ?? WH.groceryStore);
}

/** a PO split into one receiving part per warehouse (one part when everything goes to one place) */
export function poParts(d: ErpData, po: PurchaseOrder): POPart[] {
  const by = new Map<string, POPart>();
  po.lines.forEach((l, i) => {
    const wh = lineWarehouse(d, po, l.refId);
    let p = by.get(wh);
    if (!p) {
      const w: Rec | undefined = getRec(d, "warehouse", wh);
      p = {
        warehouse: wh,
        name: (w?.warehouseName as string) ?? wh,
        lines: [],
        ordered: 0,
        received: 0,
        status: "waiting",
      };
      by.set(wh, p);
    }
    p.lines.push(i);
    p.ordered += l.qty;
    p.received += Math.min(l.qty, l.receivedQty);
  });
  for (const p of by.values())
    p.status = p.lines.every((i) => po.lines[i].receivedQty >= po.lines[i].qty)
      ? "received"
      : p.received > 0
        ? "partial"
        : "waiting";
  // the cold chain first: frozen, chilled, then the rest
  const order = (wh: string) => {
    const i = ZONE_LIST.findIndex((z) => z.wh === wh);
    return i < 0 ? 9 : i;
  };
  return [...by.values()].sort((a, b) => order(a.warehouse) - order(b.warehouse));
}

/** open POs with a part waiting at this warehouse (for the warehouse's receiving list) */
export function incomingAt(d: ErpData, wh: string) {
  return d.purchaseOrders
    .filter((p) => p.status === "sent" || p.status === "partial")
    .flatMap((po) => {
      const part = poParts(d, po).find((x) => x.warehouse === wh && x.status !== "received");
      return part ? [{ po, part }] : [];
    });
}
