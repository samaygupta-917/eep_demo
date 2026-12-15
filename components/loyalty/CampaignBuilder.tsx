"use client";

// One screen to write a campaign: message and offer on the left, who gets it and how, and a live preview.

import { useMemo, useState } from "react";
import { Clock, Mail, MessageCircle, MessageSquare, Send, Smartphone } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  CHANNELS,
  SEGMENTS,
  SEGMENT_ORDER,
  audienceIds,
  companyName,
  customerRows,
  offerText,
  reach,
  renderMessage,
  saveCampaign,
  sendCampaign,
  smsWindowOk,
  type Campaign,
  type Channel,
  type OfferKind,
} from "@/lib/erp/engage";
import { Modal } from "@/components/ui";

const CH_ICON: Record<Channel, typeof Mail> = { WhatsApp: MessageCircle, SMS: MessageSquare, Email: Mail };
/** an ISO time as the value a datetime-local box shows (local time) */
const toLocalInput = (iso: string) => {
  const t = new Date(iso);
  return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const PLACEHOLDERS = ["{name}", "{offer}", "{code}", "{company}", "{points}", "{balance}"];

export default function CampaignBuilder({
  value,
  onClose,
  onDone,
}: {
  value: Campaign;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const { data, user, run } = useStore();
  const [c, setC] = useState<Campaign>(() => structuredClone(value));
  const [when, setWhen] = useState<"now" | "later">(value.sendAt ? "later" : "now");
  const [view, setView] = useState<Channel>(value.channels[0] ?? "WhatsApp");
  const [err, setErr] = useState<string | null>(null);
  const rows = useMemo(() => customerRows(data), [data]);
  const ids = useMemo(() => audienceIds(data, c.audience, rows), [data, c.audience, rows]);
  const r = useMemo(() => reach(data, ids), [data, ids]);
  const sample = rows.find((x) => x.m.id === ids[0])?.m;
  const set = (p: Partial<Campaign>) => setC((x) => ({ ...x, ...p }));
  const preview = renderMessage(data, c.message || "Your message will show here.", {
    m: sample,
    offer: c.offer,
    code: c.code || (c.offer.kind !== "none" && c.offer.kind !== "points" ? "XMAS24" : undefined),
  });
  const smsLate = c.channels.includes("SMS") && when === "now" && !smsWindowOk(new Date());
  const counts = Object.fromEntries(
    SEGMENT_ORDER.map((s) => [s, rows.filter((x) => x.segment === s && x.m.optIn).length]),
  ) as Record<string, number>;

  const go = (mode: "draft" | "send") => {
    const x = { ...c, sendAt: when === "later" ? c.sendAt : undefined };
    const e = run((d) => (mode === "draft" ? saveCampaign(d, user!, x) : sendCampaign(d, user!, x)));
    if (e) return setErr(e);
    onDone(
      mode === "draft"
        ? "Draft saved"
        : when === "later" || smsLate
          ? `Scheduled for ${ids.length} members`
          : `Sent to ${ids.length} members by ${c.channels.join(", ")}`,
    );
  };

  return (
    <Modal open onClose={onClose} title={value.title ? `Campaign: ${value.title}` : "New campaign"} size="xl">
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">1. The message</h3>
            <label className="block">
              <span className="label">Title (only you see this)</span>
              <input
                className="input"
                value={c.title}
                onChange={(e) => set({ title: e.target.value })}
                placeholder="e.g. Christmas treats are in"
              />
            </label>
            <label className="block">
              <span className="label">Message</span>
              <textarea
                className="input min-h-[96px]"
                value={c.message}
                onChange={(e) => set({ message: e.target.value })}
                placeholder="Hi {name}, ..."
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PLACEHOLDERS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600 hover:bg-slate-200"
                  onClick={() =>
                    set({ message: `${c.message}${c.message.endsWith(" ") || !c.message ? "" : " "}${p}` })
                  }
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
              <label className="block">
                <span className="label">Offer</span>
                <select
                  className="input"
                  value={c.offer.kind}
                  onChange={(e) => set({ offer: { ...c.offer, kind: e.target.value as OfferKind } })}
                >
                  <option value="none">No offer, just a message</option>
                  <option value="pct">% off the bill</option>
                  <option value="amount">$ off the bill</option>
                  <option value="points">Bonus points (added straight away)</option>
                  <option value="free">Free item</option>
                </select>
              </label>
              {c.offer.kind === "free" ? (
                <label className="block">
                  <span className="label">Item</span>
                  <input
                    className="input"
                    value={c.offer.item ?? ""}
                    onChange={(e) => set({ offer: { ...c.offer, item: e.target.value } })}
                  />
                </label>
              ) : (
                c.offer.kind !== "none" && (
                  <label className="block">
                    <span className="label">
                      {c.offer.kind === "pct" ? "%" : c.offer.kind === "amount" ? "$" : "Points"}
                    </span>
                    <input
                      type="number"
                      min={1}
                      className="input"
                      value={c.offer.value || ""}
                      onChange={(e) => set({ offer: { ...c.offer, value: Number(e.target.value) } })}
                    />
                  </label>
                )
              )}
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">2. Who gets it</h3>
            {c.audience.ids?.length ? (
              <p className="flex items-center justify-between rounded-xl bg-teal-50 px-3 py-2 text-sm text-teal-900 ring-1 ring-teal-200">
                {c.audience.ids.length} members picked in Customer insights
                <button
                  type="button"
                  className="text-xs font-medium underline"
                  onClick={() => set({ audience: { segment: "all" } })}
                >
                  Use a segment instead
                </button>
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(["all", ...SEGMENT_ORDER] as const).map((s) => {
                  const on = c.audience.segment === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => set({ audience: { segment: s } })}
                      className={`rounded-full px-3 py-1.5 text-sm ring-1 ${on ? "bg-ink-900 text-white ring-ink-900" : "text-slate-700 ring-slate-200 hover:bg-slate-50"}`}
                    >
                      {s === "all" ? "All members" : SEGMENTS[s].label}
                      <span className={`ml-1.5 text-xs ${on ? "text-white/70" : "text-slate-400"}`}>
                        {s === "all" ? rows.filter((x) => x.m.optIn).length : counts[s]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-xs text-slate-500">
              {ids.length} members · only members who agreed to receive messages are included.
            </p>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">3. How and when</h3>
            <div className="grid gap-2 sm:grid-cols-3">
              {CHANNELS.map((ch) => {
                const on = c.channels.includes(ch);
                const Icon = CH_ICON[ch];
                return (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => {
                      set({ channels: on ? c.channels.filter((x) => x !== ch) : [...c.channels, ch] });
                      if (!on) setView(ch);
                    }}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm ring-1 ${on ? "bg-teal-50 text-teal-900 ring-teal-300" : "text-slate-600 ring-slate-200 hover:bg-slate-50"}`}
                  >
                    <Icon size={16} />
                    <span className="flex-1">
                      {ch}
                      <span className="block text-xs text-slate-500">reaches {r[ch]}</span>
                    </span>
                    <input type="checkbox" readOnly checked={on} tabIndex={-1} />
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={when === "now"} onChange={() => setWhen("now")} /> Send now
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={when === "later"} onChange={() => setWhen("later")} /> Schedule
              </label>
              {when === "later" && (
                <input
                  type="datetime-local"
                  className="input w-auto"
                  value={c.sendAt ? toLocalInput(c.sendAt) : ""}
                  onChange={(e) =>
                    set({ sendAt: e.target.value ? new Date(e.target.value).toISOString() : undefined })
                  }
                />
              )}
            </div>
            {c.channels.includes("SMS") && (
              <p className="flex items-start gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900">
                <Clock size={14} className="mt-0.5 shrink-0" />
                SMS only goes out between 10 AM and 9 PM.
                {smsLate && " It's outside that now, so it will wait until 10 AM."}
              </p>
            )}
          </section>
          {err && <p className="text-sm text-rose-700">{err}</p>}
        </div>

        <aside className="space-y-3">
          <div className="flex rounded-full bg-slate-100 p-1 text-xs font-medium">
            {CHANNELS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setView(ch)}
                className={`flex-1 rounded-full px-2 py-1 ${view === ch ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
              >
                {ch}
              </button>
            ))}
          </div>
          <div className="mx-auto w-full max-w-[270px] rounded-[2rem] bg-slate-900 p-2.5 shadow-xl">
            <div className="overflow-hidden rounded-[1.5rem] bg-white">
              <div
                className={`flex items-center gap-2 px-3 py-2.5 text-xs font-semibold text-white ${view === "WhatsApp" ? "bg-emerald-700" : view === "SMS" ? "bg-slate-700" : "bg-indigo-600"}`}
              >
                <Smartphone size={13} /> {view === "Email" ? "Inbox" : companyName(data)}
              </div>
              <div className={`min-h-[280px] p-3 ${view === "WhatsApp" ? "bg-[#ece5dd]" : "bg-slate-50"}`}>
                {view === "Email" ? (
                  <div className="rounded-lg bg-white p-3 text-xs shadow-sm">
                    <p className="font-semibold text-slate-900">{c.title || "Subject"}</p>
                    <p className="mb-2 text-[11px] text-slate-500">from {companyName(data)}</p>
                    {c.offer.kind !== "none" && (
                      <div className="mb-2 rounded-md bg-gradient-to-r from-teal-600 to-emerald-500 px-3 py-3 text-center text-white">
                        <p className="text-lg font-bold">{offerText(c.offer, data)}</p>
                        {c.offer.kind !== "points" && (
                          <p className="text-[11px] opacity-90">Code {c.code || "XMAS24"}</p>
                        )}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap text-slate-700">{preview}</p>
                  </div>
                ) : (
                  <div
                    className={`max-w-[92%] whitespace-pre-wrap rounded-xl px-3 py-2 text-xs shadow-sm ${view === "WhatsApp" ? "rounded-tl-none bg-white" : "rounded-bl-none bg-slate-200"}`}
                  >
                    {preview}
                    <span className="mt-1 block text-right text-[10px] text-slate-400">11:30</span>
                  </div>
                )}
              </div>
            </div>
          </div>
          <p className="text-center text-xs text-slate-500">
            Preview for {sample?.name ?? "a member"}. Messages are recorded in this demo, not actually
            delivered.
          </p>
        </aside>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-ghost" onClick={() => go("draft")}>
          Save draft
        </button>
        <button type="button" className="btn-primary" onClick={() => go("send")}>
          <Send size={15} /> {when === "later" ? "Schedule" : `Send to ${ids.length}`}
        </button>
      </div>
    </Modal>
  );
}
