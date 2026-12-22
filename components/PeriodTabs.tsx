"use client";

// Period tabs with a "Custom range" option on the end: picking it shows a from / to date pair.

import { CalendarRange } from "lucide-react";
import { TabButtons } from "@/components/ui";

export const CUSTOM = "custom" as const;
export interface CustomRange {
  from: string;
  to: string;
}

/** local yyyy-mm-dd */
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** a sensible first custom range: the last 14 days, or the next 14 for a forecast */
export function defaultCustom(ahead = false): CustomRange {
  const t = new Date();
  const o = new Date(t);
  o.setDate(o.getDate() + (ahead ? 13 : -13));
  return ahead ? { from: ymd(t), to: ymd(o) } : { from: ymd(o), to: ymd(t) };
}

/** days in a range, both ends included */
export const rangeDays = (r: CustomRange) =>
  Math.max(
    1,
    Math.round((new Date(r.to + "T00:00:00").getTime() - new Date(r.from + "T00:00:00").getTime()) / 864e5) +
      1,
  );

export default function PeriodTabs<T extends string>({
  tabs,
  active,
  onChange,
  custom,
  onCustom,
  min,
  max,
}: {
  tabs: readonly { id: T; label: string }[];
  active: T | typeof CUSTOM;
  onChange: (id: T | typeof CUSTOM) => void;
  custom: CustomRange;
  onCustom: (r: CustomRange) => void;
  /** earliest / latest date that may be picked (yyyy-mm-dd) */
  min?: string;
  max?: string;
}) {
  const all = [...tabs, { id: CUSTOM, label: "Custom range" }] as { id: T | typeof CUSTOM; label: string }[];
  return (
    <div className="space-y-3">
      <TabButtons tabs={all} active={active} onChange={onChange} />
      {active === CUSTOM && (
        <div className="no-print flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <CalendarRange size={16} className="text-violet-600" />
          <label className="flex items-center gap-2">
            From
            <input
              type="date"
              className="input w-auto py-1.5"
              value={custom.from}
              min={min}
              max={custom.to || max}
              onChange={(e) => e.target.value && onCustom({ ...custom, from: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-2">
            To
            <input
              type="date"
              className="input w-auto py-1.5"
              value={custom.to}
              min={custom.from || min}
              max={max}
              onChange={(e) => e.target.value && onCustom({ ...custom, to: e.target.value })}
            />
          </label>
          <span className="text-xs text-slate-500">{rangeDays(custom)} days</span>
        </div>
      )}
    </div>
  );
}
