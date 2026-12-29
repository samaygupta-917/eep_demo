"use client";

// The grocery back store's three stores (frozen, chilled, dry): what each holds, and the
// parts of open supplier POs each one still has to book in.

import { useMemo, useState } from "react";
import { PackageCheck, Snowflake, Thermometer, Warehouse } from "lucide-react";
import { useStore } from "@/lib/store";
import { can } from "@/lib/perms";
import { ZONE_LIST, legacyQty, recs, zoneOf } from "@/lib/erp/ledger";
import { incomingAt } from "@/lib/erp/zones";
import { fmtDate, fmtMoney } from "@/lib/utils";
import type { PurchaseOrder } from "@/lib/types";
import { Card } from "@/components/ui";
import { ReceivePOModal } from "@/components/PurchaseOrderParts";

const ICON = { frozen: Snowflake, chilled: Thermometer, dry: Warehouse } as const;
const TONE = {
  frozen: "bg-sky-50 text-sky-700",
  chilled: "bg-teal-50 text-teal-700",
  dry: "bg-amber-50 text-amber-700",
} as const;

export default function ZoneStores() {
  const { data, user } = useStore();
  const seeCost = can(user, "costs");
  const [receiving, setReceiving] = useState<{ po: PurchaseOrder; wh: string } | null>(null);
  const [msg, setMsg] = useState("");
  const zones = useMemo(() => {
    const items = recs(data, "item").filter((i) => i.section === "grocery" && !i.disabled);
    return ZONE_LIST.map((z) => {
      const its = items.filter((i) => zoneOf(i) === z.wh);
      const units = its.reduce((s, i) => s + Math.max(0, legacyQty(data, i, z.wh)), 0);
      const value = its.reduce(
        (s, i) => s + Math.max(0, legacyQty(data, i, z.wh)) * (Number(i.valuationRate) || 0),
        0,
      );
      return { ...z, items: its.length, units, value, incoming: incomingAt(data, z.wh) };
    });
  }, [data]);

  return (
    <Card
      title="Stores by storage"
      subtitle="Back-store stock is kept where it belongs: frozen, chilled or dry. Supplier POs are split so each store books in its own goods."
    >
      {msg && <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        {zones.map((z) => {
          const Icon = ICON[z.key];
          return (
            <div key={z.wh} className="rounded-xl border border-slate-200/80 p-4">
              <div className="flex items-center gap-2">
                <span className={`rounded-lg p-1.5 ${TONE[z.key]}`}>
                  <Icon size={16} />
                </span>
                <div>
                  <p className="font-semibold text-slate-900">{z.name}</p>
                  <p className="text-xs text-slate-500">{z.address}</p>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Items</dt>
                  <dd className="font-semibold tabular-nums">{z.items}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Units</dt>
                  <dd className="font-semibold tabular-nums">{z.units.toLocaleString("en-CA")}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Value</dt>
                  <dd className="font-semibold tabular-nums">{seeCost ? fmtMoney(z.value) : "-"}</dd>
                </div>
              </dl>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">To book in</p>
              {z.incoming.length ? (
                <ul className="mt-1 divide-y divide-slate-100 text-sm">
                  {z.incoming.slice(0, 4).map(({ po, part }) => (
                    <li key={po.id} className="flex items-center gap-2 py-1.5">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-800">{po.poNo}</p>
                        <p className="truncate text-xs text-slate-500">
                          {part.lines.length} line{part.lines.length === 1 ? "" : "s"} ·{" "}
                          {part.ordered - part.received} units · due {fmtDate(po.expectedOn)}
                        </p>
                      </div>
                      {(can(user, "stock") || can(user, "buy")) && (
                        <button
                          className="btn-ghost h-7 px-2 text-xs"
                          onClick={() => setReceiving({ po, wh: z.wh })}
                        >
                          <PackageCheck size={13} /> Receive
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-slate-500">Nothing on order.</p>
              )}
            </div>
          );
        })}
      </div>
      {receiving && (
        <ReceivePOModal
          po={receiving.po}
          warehouse={receiving.wh}
          onClose={() => setReceiving(null)}
          onDone={setMsg}
        />
      )}
    </Card>
  );
}
