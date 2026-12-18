"use client";

// Average bill, items a bill and average item price over the last 7 days, for one store or one person.

import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { basketNumbers, change, counterBills, periods } from "@/lib/erp/basket";
import { Card } from "@/components/ui";
import { ChangeChip } from "@/components/TrendBits";
import { fmtMoney } from "@/lib/utils";

export default function BasketCard({
  storeId,
  staff,
  title,
}: {
  storeId?: string;
  staff?: string;
  title: string;
}) {
  const { data } = useStore();
  const { cur, prev } = useMemo(() => {
    const p = periods(7);
    const all = counterBills(data).filter(
      (b) => (!storeId || b.storeId === storeId) && (!staff || b.staff === staff),
    );
    return {
      cur: basketNumbers(all.filter((b) => b.date >= p.from && b.date <= p.to)),
      prev: basketNumbers(all.filter((b) => b.date >= p.pFrom && b.date <= p.pTo)),
    };
  }, [data, storeId, staff]);
  const tiles = [
    { label: "Average bill", value: fmtMoney(cur.atv), ch: change(cur.atv, prev.atv) },
    { label: "Items a bill", value: cur.abs.toFixed(2), ch: change(cur.abs, prev.abs) },
    { label: "Avg item price", value: fmtMoney(cur.aip), ch: change(cur.aip, prev.aip) },
  ];
  return (
    <Card
      title={title}
      subtitle={`Last 7 days · ${cur.bills} counter bills${prev.bills ? " · compared with the 7 days before" : ""}`}
    >
      {cur.bills ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            {tiles.map((t) => (
              <div key={t.label} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                <p className="text-xs text-slate-500">{t.label}</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">{t.value}</p>
                {prev.bills > 0 && <ChangeChip value={t.ch} />}
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {cur.single}% of bills had one item. Suggesting one more item on those is the quickest way to grow
            the average bill.
          </p>
        </>
      ) : (
        <p className="text-sm text-slate-500">No counter bills in the last 7 days.</p>
      )}
    </Card>
  );
}
