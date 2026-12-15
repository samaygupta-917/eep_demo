"use client";

// Auto campaigns: set a rule once and it messages the right members every day by itself.

import { useMemo, useState } from "react";
import Link from "next/link";
import { Cake, Pencil, Repeat2, Send, TrendingUp, Users } from "lucide-react";
import { useStore } from "@/lib/store";
import { canAny, isHeadOffice } from "@/lib/perms";
import {
  AUTO_META,
  CHANNELS,
  autoDue,
  autoResult,
  canCampaign,
  offerText,
  renderMessage,
  saveAutoRule,
  visitIndex,
  type AutoKey,
  type AutoRule,
  type OfferKind,
} from "@/lib/erp/engage";
import { loyaltyOf } from "@/lib/erp/loyalty";
import LoyaltyNav from "@/components/loyalty/LoyaltyNav";
import { Card, Modal, NoAccess, PageHeader, StatCard, Table } from "@/components/ui";
import { fmtDate, fmtMoney } from "@/lib/utils";

const ORDER: AutoKey[] = ["thank-you", "second-visit", "win-back", "points-ready", "tier-up", "milestone"];

export default function AutoCampaignsPage() {
  const { data, user, run } = useStore();
  const [edit, setEdit] = useState<{ key: AutoKey; r: AutoRule } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const idx = useMemo(() => visitIndex(data), [data]);
  const E = data.loyalty?.engage;
  if (!isHeadOffice(user) || !canAny(user, ["loyalty.design", "loyalty.live", "money"])) return <NoAccess />;
  if (!E) return null;
  const editable = canCampaign(user);
  const L = loyaltyOf(data);
  const byId = new Map(L.members.map((m) => [m.id, m]));
  const stats = Object.fromEntries(ORDER.map((k) => [k, autoResult(data, k, idx)])) as Record<
    AutoKey,
    ReturnType<typeof autoResult>
  >;
  const all = ORDER.reduce(
    (a, k) => ({
      sent: a.sent + stats[k].last30,
      back: a.back + stats[k].back,
      total: a.total + stats[k].sent,
      rev: a.rev + stats[k].revenue,
    }),
    { sent: 0, back: 0, total: 0, rev: 0 },
  );
  const recent = [...E.autoLog].reverse().slice(0, 40);
  const toggle = (k: AutoKey) =>
    setErr(run((d) => saveAutoRule(d, user!, k, { ...E.auto[k], on: !E.auto[k].on })));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Auto campaigns"
        subtitle="Set a rule once. Every day it messages the members it fits, by itself."
      />
      <LoyaltyNav />
      {err && <p className="text-sm text-rose-700">{err}</p>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Rules switched on"
          value={ORDER.filter((k) => E.auto[k].on).length}
          hint={`of ${ORDER.length}`}
          icon={<Repeat2 size={16} />}
        />
        <StatCard
          label="Messages, last 30 days"
          value={all.sent}
          hint={`${all.total} since the start`}
          icon={<Send size={16} />}
        />
        <StatCard
          label="Came back within 14 days"
          value={`${all.total ? Math.round((all.back / all.total) * 100) : 0}%`}
          hint={`${all.back} members`}
          icon={<Users size={16} />}
          tone="good"
        />
        <StatCard
          label="Their spend"
          value={fmtMoney(all.rev)}
          hint="After an auto message"
          icon={<TrendingUp size={16} />}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {ORDER.map((k) => {
          const r = E.auto[k];
          const meta = AUTO_META[k];
          const st = stats[k];
          const today = autoDue(data, k, new Date(), idx).length;
          return (
            <article
              key={k}
              className={`flex flex-col rounded-2xl p-5 ring-1 transition ${r.on ? "bg-white ring-teal-200" : "bg-slate-50 ring-slate-200"}`}
            >
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-teal-700">
                    {meta.tag}
                  </span>
                  <h3 className="mt-2 font-semibold text-slate-900">{meta.title}</h3>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {meta.when(r)}
                    {r.offer.kind !== "none" && (
                      <>
                        {" "}
                        · gives <b className="text-slate-700">{offerText(r.offer, data)}</b>
                      </>
                    )}
                  </p>
                </div>
                <label
                  className="relative inline-flex cursor-pointer items-center"
                  title={r.on ? "Switch off" : "Switch on"}
                >
                  <input
                    type="checkbox"
                    className="peer sr-only"
                    checked={r.on}
                    disabled={!editable}
                    onChange={() => toggle(k)}
                    aria-label={`${meta.title}: ${r.on ? "on" : "off"}`}
                  />
                  <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-teal-600" />
                  <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
                </label>
              </div>
              <p className="mt-3 rounded-xl bg-[#ece5dd] px-3 py-2 text-xs text-slate-700">
                {renderMessage(data, r.message, { offer: r.offer, code: "COMEBACK15" })}
              </p>
              <dl className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                <div>
                  <dt className="text-slate-500">Today</dt>
                  <dd className="text-base font-semibold text-slate-900">{r.on ? today : "-"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Sent</dt>
                  <dd className="text-base font-semibold text-slate-900">{st.sent}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Came back</dt>
                  <dd className="text-base font-semibold text-emerald-700">{st.rate}%</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Spend</dt>
                  <dd className="text-base font-semibold text-slate-900">{fmtMoney(st.revenue)}</dd>
                </div>
              </dl>
              {editable && (
                <button
                  type="button"
                  className="btn-ghost mt-3 self-start px-3 py-1.5 text-sm"
                  onClick={() => setEdit({ key: k, r: structuredClone(r) })}
                >
                  <Pencil size={14} /> Change
                </button>
              )}
            </article>
          );
        })}
        <article className="flex flex-col justify-between rounded-2xl bg-gradient-to-br from-rose-50 to-amber-50 p-5 ring-1 ring-rose-100">
          <div>
            <span className="inline-flex rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-rose-700">
              Celebrations
            </span>
            <h3 className="mt-2 font-semibold text-slate-900">Birthday and anniversary wishes</h3>
            <p className="mt-0.5 text-sm text-slate-600">
              Already automatic: a wish and {L.settings.birthdayBonus} bonus points on the day.
            </p>
          </div>
          <Link
            href="/admin/loyalty"
            className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-rose-700 hover:underline"
          >
            <Cake size={15} /> See who&apos;s celebrating
          </Link>
        </article>
      </div>

      <Card title="Latest auto messages" subtitle="What the rules sent, newest first">
        <Table
          empty={!recent.length}
          head={
            <tr>
              <th className="th">Date</th>
              <th className="th">Member</th>
              <th className="th">Rule</th>
              <th className="th">Sent by</th>
            </tr>
          }
        >
          {recent.map((s, i) => (
            <tr key={`${s.key}-${s.memberId}-${s.at}-${i}`}>
              <td className="td whitespace-nowrap">{fmtDate(s.at)}</td>
              <td className="td">
                <Link
                  href={`/admin/loyalty/${s.memberId}`}
                  className="font-medium text-slate-800 hover:text-teal-700"
                >
                  {byId.get(s.memberId)?.name ?? s.memberId}
                </Link>
              </td>
              <td className="td">
                {AUTO_META[s.key].tag}
                {s.tag ? ` · ${s.tag}` : ""}
              </td>
              <td className="td text-slate-500">{E.auto[s.key].channels.join(", ")}</td>
            </tr>
          ))}
        </Table>
      </Card>

      {edit && (
        <Modal open onClose={() => setEdit(null)} title={AUTO_META[edit.key].title} size="lg">
          <div className="space-y-4">
            {AUTO_META[edit.key].daysLabel && (
              <label className="block">
                <span className="label">{AUTO_META[edit.key].daysLabel}</span>
                <input
                  type="number"
                  min={1}
                  className="input w-32"
                  value={edit.r.days || ""}
                  onChange={(e) => setEdit({ ...edit, r: { ...edit.r, days: Number(e.target.value) } })}
                />
              </label>
            )}
            <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
              <label className="block">
                <span className="label">Offer</span>
                <select
                  className="input"
                  value={edit.r.offer.kind}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      r: { ...edit.r, offer: { ...edit.r.offer, kind: e.target.value as OfferKind } },
                    })
                  }
                >
                  <option value="none">No offer, just a message</option>
                  <option value="pct">% off the bill</option>
                  <option value="amount">$ off the bill</option>
                  <option value="points">Bonus points</option>
                  <option value="free">Free item</option>
                </select>
              </label>
              {edit.r.offer.kind !== "none" && (
                <label className="block">
                  <span className="label">{edit.r.offer.kind === "free" ? "Item" : "Amount"}</span>
                  {edit.r.offer.kind === "free" ? (
                    <input
                      className="input"
                      value={edit.r.offer.item ?? ""}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          r: { ...edit.r, offer: { ...edit.r.offer, item: e.target.value } },
                        })
                      }
                    />
                  ) : (
                    <input
                      type="number"
                      min={1}
                      className="input"
                      value={edit.r.offer.value || ""}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          r: { ...edit.r, offer: { ...edit.r.offer, value: Number(e.target.value) } },
                        })
                      }
                    />
                  )}
                </label>
              )}
            </div>
            <label className="block">
              <span className="label">Message</span>
              <textarea
                className="input min-h-[90px]"
                value={edit.r.message}
                onChange={(e) => setEdit({ ...edit, r: { ...edit.r, message: e.target.value } })}
              />
              <span className="mt-1 block text-xs text-slate-500">
                Use {"{name}"}, {"{offer}"}, {"{code}"}, {"{company}"}, {"{points}"}, {"{balance}"},{" "}
                {"{tier}"}
              </span>
            </label>
            <div className="flex flex-wrap gap-3 text-sm">
              {CHANNELS.map((ch) => (
                <label key={ch} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={edit.r.channels.includes(ch)}
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        r: {
                          ...edit.r,
                          channels: e.target.checked
                            ? [...edit.r.channels, ch]
                            : edit.r.channels.filter((x) => x !== ch),
                        },
                      })
                    }
                  />
                  {ch}
                </label>
              ))}
            </div>
            <p className="rounded-xl bg-[#ece5dd] px-3 py-2 text-xs text-slate-700">
              {renderMessage(data, edit.r.message, { offer: edit.r.offer, code: "COMEBACK15" })}
            </p>
            {err && <p className="text-sm text-rose-700">{err}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  const e = run((d) => saveAutoRule(d, user!, edit.key, edit.r));
                  if (e) return setErr(e);
                  setErr(null);
                  setEdit(null);
                }}
              >
                Save
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
