"use client";

// Pick a member's tags: tap to add from the list, tap a chip to remove, or type a new one.
// Suggestions come from what the member actually bought.

import { useState } from "react";
import { Plus, Sparkles, Tag, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { addTag, suggestTags, tagList } from "@/lib/erp/engage";

export default function TagPicker({
  value,
  onChange,
  memberId,
  compact,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  /** to suggest tags from their bills */
  memberId?: string;
  compact?: boolean;
}) {
  const { data, run } = useStore();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const all = tagList(data);
  const rest = all.filter((t) => !value.includes(t));
  const ideas = memberId ? suggestTags(data, memberId).filter((s) => !value.includes(s.tag)) : [];
  const add = (t: string) => onChange([...value, t]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((t) => (
          <span
            key={t}
            className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-800 ring-1 ring-violet-200"
          >
            <Tag size={11} />
            {t}
            <button
              type="button"
              aria-label={`Remove ${t}`}
              onClick={() => onChange(value.filter((x) => x !== t))}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        {!value.length && !open && <span className="text-xs text-slate-400">No tags yet</span>}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-teal-700 border border-dashed border-teal-300 hover:bg-teal-50"
        >
          <Plus size={12} /> {open ? "Done" : "Add tag"}
        </button>
      </div>

      {ideas.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1 text-amber-700">
            <Sparkles size={12} /> From what they buy:
          </span>
          {ideas.map((s) => (
            <button
              key={s.tag}
              type="button"
              title={s.why}
              onClick={() => add(s.tag)}
              className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
            >
              + {s.tag}
            </button>
          ))}
        </div>
      )}

      {open && (
        <div className={`rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 ${compact ? "" : "space-y-2"}`}>
          <div className="flex flex-wrap gap-1.5">
            {rest.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => add(t)}
                className="rounded-full bg-white px-2.5 py-1 text-xs text-slate-700 ring-1 ring-slate-200 hover:ring-teal-300"
              >
                {t}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              className="input h-9 flex-1 text-sm"
              placeholder="New tag, e.g. Halal"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setErr(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  (e.currentTarget.nextElementSibling as HTMLButtonElement | null)?.click();
                }
              }}
            />
            <button
              type="button"
              className="btn-ghost h-9 px-3 text-sm"
              onClick={() => {
                const t = typed.trim().replace(/\s+/g, " ");
                const e = run((d) => addTag(d, t));
                if (e) return setErr(e);
                const name = all.find((x) => x.toLowerCase() === t.toLowerCase()) ?? t;
                if (!value.includes(name)) add(name);
                setTyped("");
              }}
            >
              Add
            </button>
          </div>
          {err && <p className="mt-1 text-xs text-rose-700">{err}</p>}
        </div>
      )}
    </div>
  );
}
