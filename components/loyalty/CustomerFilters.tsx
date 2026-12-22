"use client";

// Every way to narrow the customer list, in one panel that slides in from the right.
// Changes apply straight away; the button at the bottom shows how many customers are left.

import { OnTop } from "@/components/ui";
import { useEffect } from "react";
import { X } from "lucide-react";
import {
  EMPTY_FILTER,
  SEGMENTS,
  SEGMENT_ORDER,
  WEEKDAYS,
  type CustomerFilter,
  type Spend,
  type TimePref,
} from "@/lib/erp/engage";

type Opt<T> = { v: T; label: string };

function Chips<T extends string | number>({
  opts,
  on,
  toggle,
}: {
  opts: Opt<T>[];
  on: (v: T) => boolean;
  toggle: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {opts.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          onClick={() => toggle(o.v)}
          aria-pressed={on(o.v)}
          className={`rounded-full px-3 py-1 text-sm ring-1 transition ${on(o.v) ? "bg-ink-900 text-white ring-ink-900" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 border-b border-slate-100 py-4 last:border-0">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Range({
  min,
  max,
  set,
  unit,
}: {
  min?: number;
  max?: number;
  set: (a?: number, b?: number) => void;
  unit?: string;
}) {
  const num = (v: string) => (v === "" ? undefined : Math.max(0, Number(v)));
  return (
    <div className="flex items-center gap-2 text-sm">
      <input
        type="number"
        min={0}
        className="input w-28"
        placeholder={`From${unit ? ` (${unit})` : ""}`}
        value={min ?? ""}
        onChange={(e) => set(num(e.target.value), max)}
      />
      <span className="text-slate-400">to</span>
      <input
        type="number"
        min={0}
        className="input w-28"
        placeholder="Any"
        value={max ?? ""}
        onChange={(e) => set(min, num(e.target.value))}
      />
    </div>
  );
}

const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
/** pick one or clear it by clicking again */
const one = <T,>(cur: T | undefined, v: T) => (cur === v ? undefined : v);

export default function CustomerFilters({
  open,
  f,
  set,
  onClose,
  count,
  tags,
  stores,
}: {
  open: boolean;
  f: CustomerFilter;
  set: (f: CustomerFilter) => void;
  onClose: () => void;
  count: number;
  tags: string[];
  stores: { id: string; name: string }[];
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  const up = (p: Partial<CustomerFilter>) => set({ ...f, ...p });
  const dayOpts: Opt<number>[] = [
    { v: 7, label: "7 days" },
    { v: 30, label: "30 days" },
    { v: 90, label: "90 days" },
    { v: 180, label: "6 months" },
  ];

  return (
    <OnTop>
      <div
        className="fixed inset-0 z-[60] flex justify-end"
        role="dialog"
        aria-modal="true"
        aria-label="Filter customers"
      >
        <button
          type="button"
          aria-label="Close"
          className="absolute inset-0 bg-slate-900/30"
          onClick={onClose}
        />
        <div className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
          <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Filter customers</h2>
              <p className="text-sm text-slate-500">Combine as many as you like.</p>
            </div>
            <button type="button" className="btn-ghost px-2 py-1.5" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-5">
            <Section title="Visited in the last">
              <Chips
                opts={dayOpts}
                on={(v) => f.visitedIn === v}
                toggle={(v) => up({ visitedIn: one(f.visitedIn, v), notVisitedIn: undefined })}
              />
            </Section>
            <Section title="Has not visited in the last" hint="Good for win-back offers">
              <Chips
                opts={dayOpts}
                on={(v) => f.notVisitedIn === v}
                toggle={(v) => up({ notVisitedIn: one(f.notVisitedIn, v), visitedIn: undefined })}
              />
            </Section>
            <Section title="Segment">
              <Chips
                opts={SEGMENT_ORDER.map((s) => ({ v: s, label: SEGMENTS[s].label }))}
                on={(v) => f.segments.includes(v)}
                toggle={(v) => up({ segments: flip(f.segments, v) })}
              />
            </Section>
            <Section title="Tags: has any of" hint="e.g. Meat lover">
              <Chips
                opts={tags.map((t) => ({ v: t, label: t }))}
                on={(v) => f.tagsAny.includes(v)}
                toggle={(v) =>
                  up({ tagsAny: flip(f.tagsAny, v), tagsNone: f.tagsNone.filter((x) => x !== v) })
                }
              />
            </Section>
            <Section title="Tags: leave out">
              <Chips
                opts={tags.map((t) => ({ v: t, label: t }))}
                on={(v) => f.tagsNone.includes(v)}
                toggle={(v) =>
                  up({ tagsNone: flip(f.tagsNone, v), tagsAny: f.tagsAny.filter((x) => x !== v) })
                }
              />
            </Section>
            <Section title="Customer profile" hint="Complete = has email and birthday">
              <Chips
                opts={[
                  { v: "complete", label: "Complete" },
                  { v: "incomplete", label: "Missing details" },
                ]}
                on={(v) => f.profile === v}
                toggle={(v) => up({ profile: one(f.profile, v as "complete" | "incomplete") })}
              />
            </Section>
            <Section title="Agreed to receive messages">
              <Chips
                opts={[
                  { v: "in", label: "Yes" },
                  { v: "out", label: "No" },
                ]}
                on={(v) => f.consent === v}
                toggle={(v) => up({ consent: one(f.consent, v as "in" | "out") })}
              />
            </Section>
            <Section title="How they joined">
              <Chips
                opts={[
                  { v: "store", label: "Joined in a store" },
                  { v: "imported", label: "Imported from a list" },
                ]}
                on={(v) => f.source === v}
                toggle={(v) => up({ source: one(f.source, v as "imported" | "store") })}
              />
            </Section>
            <Section title="Gender">
              <Chips
                opts={["Female", "Male", "Not specified"].map((g) => ({ v: g, label: g }))}
                on={(v) => f.genders.includes(v)}
                toggle={(v) => up({ genders: flip(f.genders, v) })}
              />
            </Section>
            <Section title="Average spend" hint="Average bill per visit: pick a level or type a $ range">
              <Chips
                opts={(["Low", "Medium", "High", "Very high"] as Spend[]).map((s) => ({ v: s, label: s }))}
                on={(v) => f.spend.includes(v)}
                toggle={(v) => up({ spend: flip(f.spend, v) })}
              />
              <Range min={f.avgMin} max={f.avgMax} unit="$" set={(a, b) => up({ avgMin: a, avgMax: b })} />
            </Section>
            <Section title="Total spent">
              <Range
                min={f.spentMin}
                max={f.spentMax}
                unit="$"
                set={(a, b) => up({ spentMin: a, spentMax: b })}
              />
            </Section>
            <Section title="Number of visits">
              <Range min={f.visitsMin} max={f.visitsMax} set={(a, b) => up({ visitsMin: a, visitsMax: b })} />
            </Section>
            <Section title="Times they paid with points">
              <Range min={f.redeemMin} max={f.redeemMax} set={(a, b) => up({ redeemMin: a, redeemMax: b })} />
            </Section>
            <Section title="Visit days" hint="Mostly weekdays or weekends, or the days they have come in">
              <Chips
                opts={[
                  { v: "Weekday", label: "Mostly weekdays" },
                  { v: "Weekend", label: "Mostly weekends" },
                ]}
                on={(v) => f.dayPref === v}
                toggle={(v) => up({ dayPref: one(f.dayPref, v as "Weekday" | "Weekend") })}
              />
              <Chips
                opts={WEEKDAYS.map((d, i) => ({ v: i, label: d }))}
                on={(v) => (f.days ?? []).includes(v)}
                toggle={(v) => up({ days: flip(f.days ?? [], v) })}
              />
            </Section>
            <Section title="Time of day">
              <Chips
                opts={
                  [
                    { v: "Morning", label: "Morning (5-12)" },
                    { v: "Afternoon", label: "Afternoon (12-4)" },
                    { v: "Evening", label: "Evening (4-8)" },
                    { v: "Night", label: "Night (8-5)" },
                  ] as Opt<TimePref>[]
                }
                on={(v) => f.timePref.includes(v)}
                toggle={(v) => up({ timePref: flip(f.timePref, v) })}
              />
            </Section>
            <Section title="Home store" hint="The store where they joined">
              <Chips
                opts={stores.map((s) => ({ v: s.id, label: s.name }))}
                on={(v) => f.stores.includes(v)}
                toggle={(v) => up({ stores: flip(f.stores, v) })}
              />
            </Section>
          </div>

          <footer className="flex items-center gap-2 border-t border-slate-100 px-5 py-3">
            <button type="button" className="btn-ghost" onClick={() => set({ ...EMPTY_FILTER, q: f.q })}>
              Clear all
            </button>
            <button type="button" className="btn-primary ml-auto" onClick={onClose}>
              Show {count} customer{count === 1 ? "" : "s"}
            </button>
          </footer>
        </div>
      </div>
    </OnTop>
  );
}
