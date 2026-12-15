"use client";

// Feedback: how customers rated their visit, who needs a call back, and the form settings.

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ExternalLink, MessageSquareHeart, Smile, Star } from "lucide-react";
import { useStore } from "@/lib/store";
import { canAny, isHeadOffice } from "@/lib/perms";
import {
  CHANNELS,
  RATING_FACE,
  RATING_LABEL,
  canCampaign,
  engageOf,
  feedbackStats,
  resolveFeedback,
} from "@/lib/erp/engage";
import { pointsLabel } from "@/lib/erp/loyalty";
import LoyaltyNav from "@/components/loyalty/LoyaltyNav";
import { Card, NoAccess, PageHeader, StatCard, Table } from "@/components/ui";
import { fmtDateTime } from "@/lib/utils";

export default function FeedbackPage() {
  const { data, user, run } = useStore();
  const [days, setDays] = useState(90);
  const [rating, setRating] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const st = useMemo(() => feedbackStats(data, days), [data, days]);
  if (!isHeadOffice(user) || !canAny(user, ["loyalty.design", "loyalty.live", "money"])) return <NoAccess />;
  const S = engageOf(data).feedbackSettings;
  const editable = canCampaign(user);
  const max = Math.max(1, ...st.dist);
  const list = st.list.filter((f) => !rating || f.rating === rating).slice(0, 60);
  const setS = (p: Partial<typeof S>) =>
    setErr(
      run((d) => {
        Object.assign(engageOf(d).feedbackSettings, p);
      }),
    );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feedback"
        subtitle="After a bill, members get a short link to rate their visit. Happy ones earn bonus points; unhappy ones get a call back."
        actions={
          <>
            <select
              className="input w-auto"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              aria-label="Period"
            >
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last 12 months</option>
            </select>
            <Link href="/feedback" target="_blank" className="btn-ghost">
              <ExternalLink size={15} /> Open the form
            </Link>
          </>
        }
      />
      <LoyaltyNav />
      {err && <p className="text-sm text-rose-700">{err}</p>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Average rating"
          value={st.count ? `${st.avg} / 5` : "-"}
          hint={
            st.count ? `${RATING_FACE[Math.round(st.avg) - 1]} ${RATING_LABEL[Math.round(st.avg) - 1]}` : ""
          }
          icon={<Star size={16} />}
          tone="good"
        />
        <StatCard
          label="Answers"
          value={st.count}
          hint={`In the last ${days} days`}
          icon={<MessageSquareHeart size={16} />}
        />
        <StatCard
          label="Happy customers"
          value={`${st.happy}%`}
          hint="Rated Good or Loved it"
          icon={<Smile size={16} />}
        />
        <StatCard
          label="Need a call back"
          value={st.unhappy.length}
          hint="Rated Poor or Very poor, not followed up"
          icon={<AlertTriangle size={16} />}
          tone={st.unhappy.length ? "warn" : "good"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="How they rated" subtitle="Click a row to see those answers">
          <div className="space-y-2">
            {[5, 4, 3, 2, 1].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRating(rating === r ? 0 : r)}
                className={`flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm ${rating === r ? "bg-teal-50 ring-1 ring-teal-200" : "hover:bg-slate-50"}`}
              >
                <span className="w-6 text-xl">{RATING_FACE[r - 1]}</span>
                <span className="w-20 text-slate-600">{RATING_LABEL[r - 1]}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <span
                    className={`block h-full rounded-full ${r >= 4 ? "bg-emerald-500" : r === 3 ? "bg-amber-400" : "bg-rose-500"}`}
                    style={{ width: `${(st.dist[r - 1] / max) * 100}%` }}
                  />
                </span>
                <span className="w-8 text-right font-medium text-slate-800">{st.dist[r - 1]}</span>
              </button>
            ))}
          </div>
          {st.byStore.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <p className="mb-2 text-sm font-medium text-slate-800">By store</p>
              <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
                {st.byStore
                  .sort((a, b) => b.avg - a.avg)
                  .map((s) => (
                    <li key={s.id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5">
                      <span className="truncate text-slate-700">{s.name}</span>
                      <span className="font-medium text-slate-900">
                        {s.avg} <span className="text-xs font-normal text-slate-500">({s.count})</span>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title="Need a call back" subtitle="Unhappy customers nobody has followed up yet">
          {st.unhappy.length ? (
            <ul className="divide-y divide-slate-100">
              {st.unhappy.map((f) => (
                <li key={f.id} className="flex items-start gap-3 py-3">
                  <span className="text-2xl">{RATING_FACE[f.rating - 1]}</span>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium text-slate-800">
                      {f.memberId ? (
                        <Link href={`/admin/loyalty/${f.memberId}`} className="hover:text-teal-700">
                          {f.name}
                        </Link>
                      ) : (
                        f.name
                      )}
                      <span className="ml-2 text-xs font-normal text-slate-500">{fmtDateTime(f.at)}</span>
                    </p>
                    <p className="text-slate-600">{f.comment || "No comment"}</p>
                  </div>
                  {editable && (
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1 text-xs"
                      onClick={() => {
                        const note = window.prompt(`What did you do for ${f.name}?`, "Called and apologised");
                        if (note === null) return;
                        setErr(run((d) => resolveFeedback(d, user!, f.id, note)));
                      }}
                    >
                      <CheckCircle2 size={13} /> Followed up
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-slate-500">Everyone has been looked after. 🎉</p>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title={rating ? `${RATING_LABEL[rating - 1]} (${list.length})` : "Latest answers"}>
          <Table
            empty={!list.length}
            head={
              <tr>
                <th className="th">Rating</th>
                <th className="th">Customer</th>
                <th className="th">Comment</th>
                <th className="th">When</th>
              </tr>
            }
          >
            {list.map((f) => (
              <tr key={f.id}>
                <td className="td text-xl" title={RATING_LABEL[f.rating - 1]}>
                  {RATING_FACE[f.rating - 1]}
                </td>
                <td className="td font-medium text-slate-800">{f.name}</td>
                <td className="td max-w-[340px] text-slate-600 whitespace-normal">
                  {f.comment || <span className="text-slate-400">-</span>}
                  {f.resolved && (
                    <span className="block text-xs text-emerald-700">
                      Followed up by {f.resolved.by}: {f.resolved.note}
                    </span>
                  )}
                </td>
                <td className="td whitespace-nowrap text-slate-500">{fmtDateTime(f.at)}</td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Settings">
          <div className="space-y-4 text-sm">
            <label className="flex items-center justify-between gap-3">
              <span>Ask for feedback after each bill</span>
              <input
                type="checkbox"
                checked={S.on}
                disabled={!editable}
                onChange={(e) => setS({ on: e.target.checked })}
              />
            </label>
            <label className="block">
              <span className="label">Bonus {pointsLabel(data)} for answering</span>
              <input
                type="number"
                min={0}
                className="input w-28"
                disabled={!editable}
                value={S.bonus}
                onChange={(e) => setS({ bonus: Math.max(0, Number(e.target.value)) })}
              />
            </label>
            <div>
              <span className="label">Send the link by</span>
              <div className="flex flex-wrap gap-3">
                {CHANNELS.map((ch) => (
                  <label key={ch} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={!editable}
                      checked={S.channels.includes(ch)}
                      onChange={(e) =>
                        setS({
                          channels: e.target.checked
                            ? [...S.channels, ch]
                            : S.channels.filter((x) => x !== ch),
                        })
                      }
                    />
                    {ch}
                  </label>
                ))}
              </div>
            </div>
            <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              Customers open a simple page with five faces and a comment box. Try it with <b>Open the form</b>
              ; answers show up here.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
