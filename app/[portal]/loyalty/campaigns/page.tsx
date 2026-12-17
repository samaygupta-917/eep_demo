"use client";

// Campaigns: ready-made ideas for the occasions coming up, your own campaigns, and how each one did.

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Megaphone, Pencil, Plus, Send, Trash2, TrendingUp, Users } from "lucide-react";
import { useStore } from "@/lib/store";
import { canAny, isHeadOffice } from "@/lib/perms";
import {
  OCCASIONS,
  SEGMENTS,
  TEMPLATES,
  campaignResult,
  canCampaign,
  companyName,
  deleteCampaign,
  newCampaign,
  offerText,
  renderMessage,
  runScheduled,
  upcomingOccasions,
  visitIndex,
  type Campaign,
  type Segment,
  type Template,
} from "@/lib/erp/engage";
import LoyaltyNav from "@/components/loyalty/LoyaltyNav";
import CampaignBuilder from "@/components/loyalty/CampaignBuilder";
import Poster from "@/components/loyalty/Poster";
import { PICTURES, newPoster } from "@/lib/erp/posters";
import { Badge, Card, NoAccess, PageHeader, StatCard, Table } from "@/components/ui";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/utils";

const DAY = 864e5;

export default function CampaignsPage() {
  const { data, user, run } = useStore();
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const idx = useMemo(() => visitIndex(data), [data]);
  const campaigns = data.loyalty?.engage?.campaigns ?? [];
  const coming = useMemo(() => upcomingOccasions().slice(0, 4), []);
  const due = campaigns.some((c) => c.status === "scheduled" && c.sendAt && new Date(c.sendAt) <= new Date());

  // scheduled campaigns go out once their time has come
  useEffect(() => {
    if (due) run((d) => void runScheduled(d));
  }, [due, run]);
  // opened from Customer insights with a segment or hand-picked members
  useEffect(() => {
    if (!user || !canCampaign(user)) return;
    const p = new URLSearchParams(window.location.search);
    const ids = p.get("ids")?.split(",").filter(Boolean);
    const seg = p.get("segment") as Segment | null;
    if (ids?.length || seg)
      setEditing(
        newCampaign(user, {
          title: seg ? `For ${SEGMENTS[seg]?.label ?? "members"}` : `For ${ids!.length} picked members`,
          audience: ids?.length ? { segment: "all", ids } : { segment: seg ?? "all" },
        }),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!isHeadOffice(user) || !canAny(user, ["loyalty.design", "loyalty.live", "money"])) return <NoAccess />;
  const editable = canCampaign(user);

  /** the poster a ready-made idea starts with: the same picture every time for the same idea */
  const templatePoster = (t: Template) => {
    const pics = PICTURES.filter((p) => p.for.includes(t.occasion));
    const pic = pics[TEMPLATES.filter((x) => x.occasion === t.occasion).indexOf(t) % pics.length];
    return { ...newPoster(t), bg: pic.src, ink: pic.pale ? ("dark" as const) : ("light" as const) };
  };
  const fromTemplate = (t: Template) =>
    setEditing(
      newCampaign(user!, {
        title: t.title.replace("{company}", companyName(data)),
        message: t.message,
        offer: { ...t.offer },
        occasion: t.occasion,
        audience: { segment: t.segment ?? "all" },
        channels: ["WhatsApp", "SMS"],
        poster: templatePoster(t),
      }),
    );

  const sent = campaigns.filter((c) => c.status === "sent");
  const recent = sent.filter((c) => c.sentAt && Date.now() - Date.parse(c.sentAt) <= 90 * DAY);
  const results = recent.map((c) => campaignResult(data, c, idx)!).filter(Boolean);
  const totSent = results.reduce((s, r) => s + r.sent, 0);
  const totBack = results.reduce((s, r) => s + r.back, 0);
  const totRev = results.reduce((s, r) => s + r.revenue, 0);
  const anyTime = TEMPLATES.filter((t) => t.occasion === "any");

  const TemplateCard = ({ t }: { t: Template }) => (
    <div className="flex w-[220px] shrink-0 flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
      <Poster
        p={templatePoster(t)}
        render={(x) =>
          renderMessage(data, x.replace("{company}", companyName(data)), { offer: t.offer, code: "SAVE10" })
        }
        width={220}
        className="!rounded-none !shadow-none"
      />
      <p className="flex-1 px-3 py-2 text-xs text-slate-500">
        {t.offer.kind === "none" ? "No offer" : offerText(t.offer, data)}
        {t.segment && t.segment !== "all" ? ` · for ${SEGMENTS[t.segment].label}` : ""}
      </p>
      {editable && (
        <button
          type="button"
          onClick={() => fromTemplate(t)}
          className="border-t border-slate-100 px-4 py-2.5 text-left text-sm font-medium text-teal-700 hover:bg-teal-50"
        >
          Use this →
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaigns"
        subtitle="Send members a message, with an offer if you like, by WhatsApp, SMS or email."
        actions={
          editable && (
            <button type="button" className="btn-primary" onClick={() => setEditing(newCampaign(user!))}>
              <Plus size={16} /> New campaign
            </button>
          )
        }
      />
      <LoyaltyNav />
      {flash && (
        <p className="rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 ring-1 ring-emerald-200">
          {flash}
        </p>
      )}
      {err && <p className="text-sm text-rose-700">{err}</p>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Campaigns, last 90 days"
          value={recent.length}
          hint={`${campaigns.filter((c) => c.status !== "sent").length} drafts or scheduled`}
          icon={<Megaphone size={16} />}
        />
        <StatCard
          label="Messages sent"
          value={totSent.toLocaleString("en-CA")}
          hint="Members reached, last 90 days"
          icon={<Send size={16} />}
        />
        <StatCard
          label="Came back within 14 days"
          value={`${totSent ? Math.round((totBack / totSent) * 100) : 0}%`}
          hint={`${totBack} members visited after a message`}
          icon={<Users size={16} />}
          tone="good"
        />
        <StatCard
          label="Their spend"
          value={fmtMoney(totRev)}
          hint="Bills from members who came back"
          icon={<TrendingUp size={16} />}
        />
      </div>

      <section className="space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Ideas for what&apos;s coming up</h2>
          <p className="text-sm text-slate-500">Pick one, change anything you like, and send.</p>
        </div>
        {coming.map(({ o, date }) => {
          const days = Math.round(
            (new Date(date + "T00:00:00").getTime() - new Date(new Date().toDateString()).getTime()) / DAY,
          );
          return (
            <div key={o.key}>
              <p className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-800">
                <span className="text-lg" aria-hidden>
                  {o.emoji}
                </span>
                {o.name}
                <span className="text-slate-500">
                  · {fmtDate(date)} · {days === 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}`}
                </span>
              </p>
              <div className="flex gap-3 overflow-x-auto pb-1">
                {TEMPLATES.filter((t) => t.occasion === o.key).map((t) => (
                  <TemplateCard key={t.title} t={t} />
                ))}
              </div>
            </div>
          );
        })}
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-800">
            <CalendarDays size={16} className="text-slate-400" /> Any time
          </p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {anyTime.map((t) => (
              <TemplateCard key={t.title} t={t} />
            ))}
          </div>
        </div>
      </section>

      <Card
        title="Your campaigns"
        subtitle={`"Came back" counts members who shopped within 14 days of the message`}
      >
        <Table
          basic={false}
          preview={false}
          empty={!campaigns.length}
          head={
            <tr>
              <th className="th">Campaign</th>
              <th className="th">Sent to</th>
              <th className="th">Status</th>
              <th className="th text-right">Came back</th>
              <th className="th text-right">Their spend</th>
              <th className="th" />
            </tr>
          }
        >
          {campaigns.map((c) => {
            const r = campaignResult(data, c, idx);
            const occ = OCCASIONS.find((o) => o.key === c.occasion);
            return (
              <tr key={c.id}>
                <td className="td">
                  <div className="flex items-center gap-3">
                    {c.poster && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.poster.bg} alt="" className="h-10 w-8 shrink-0 rounded object-cover" />
                    )}
                    <div>
                      <span className="font-medium text-slate-800">
                        {occ && <span aria-hidden>{occ.emoji} </span>}
                        {c.title}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {c.offer.kind === "none" ? "Message only" : offerText(c.offer, data)}
                        {c.code ? ` · code ${c.code}` : ""} · {c.channels.join(", ")}
                      </span>
                    </div>
                  </div>
                </td>
                <td className="td text-sm">
                  {c.recipients
                    ? `${c.recipients.length} members`
                    : c.audience.ids?.length
                      ? `${c.audience.ids.length} picked`
                      : c.audience.segment === "all"
                        ? "All members"
                        : SEGMENTS[c.audience.segment].label}
                </td>
                <td className="td whitespace-nowrap">
                  {c.status === "sent" ? (
                    <Badge tone="good">Sent {fmtDate(c.sentAt!.slice(0, 10))}</Badge>
                  ) : c.status === "scheduled" ? (
                    <Badge tone="info">Goes out {fmtDateTime(c.sendAt!)}</Badge>
                  ) : (
                    <Badge tone="muted">Draft</Badge>
                  )}
                </td>
                <td className="td text-right">
                  {r ? (
                    <>
                      {r.back} <span className="text-slate-500">({r.rate}%)</span>
                      {r.open && <span className="block text-xs text-slate-400">still counting</span>}
                    </>
                  ) : (
                    "-"
                  )}
                </td>
                <td className="td text-right">{r ? fmtMoney(r.revenue) : "-"}</td>
                <td className="td">
                  <div className="flex justify-end gap-1">
                    {editable && c.status !== "sent" && (
                      <>
                        <button
                          type="button"
                          className="btn-ghost px-2 py-1"
                          onClick={() => setEditing(c)}
                          aria-label="Edit"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-ghost px-2 py-1 text-rose-700"
                          aria-label="Delete"
                          onClick={() => setErr(run((d) => deleteCampaign(d, user!, c.id)))}
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                    {editable && c.status === "sent" && (
                      <button
                        type="button"
                        className="btn-ghost px-2 py-1 text-xs"
                        onClick={() =>
                          setEditing(
                            newCampaign(user!, {
                              ...c,
                              id: Math.random().toString(36).slice(2, 10),
                              status: "draft",
                              sentAt: undefined,
                              recipients: undefined,
                              code: undefined,
                              title: `${c.title} (again)`,
                            }),
                          )
                        }
                      >
                        Send again
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>

      {editing && (
        <CampaignBuilder
          key={editing.id}
          value={editing}
          onClose={() => setEditing(null)}
          onDone={(m) => {
            setEditing(null);
            setFlash(m);
            setTimeout(() => setFlash(null), 5000);
          }}
        />
      )}
    </div>
  );
}
