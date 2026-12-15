"use client";

// Referrals: members invite friends with their code; the friend saves on the first bill and the member
// earns points once that bill is paid.

import { useMemo, useState } from "react";
import Link from "next/link";
import { Gift, MessageCircle, ShoppingBag, Trophy, UserPlus, Users } from "lucide-react";
import { useStore } from "@/lib/store";
import { canAny, isHeadOffice } from "@/lib/perms";
import {
  addReferral,
  canCampaign,
  companyName,
  engageOf,
  findByCode,
  referralCode,
  referralStats,
} from "@/lib/erp/engage";
import { loyaltyOf, pointsLabel } from "@/lib/erp/loyalty";
import LoyaltyNav from "@/components/loyalty/LoyaltyNav";
import { Badge, Card, NoAccess, PageHeader, StatCard, Table } from "@/components/ui";
import { fmtDate, fmtMoney } from "@/lib/utils";

export default function ReferralsPage() {
  const { data, user, run } = useStore();
  const st = useMemo(() => referralStats(data), [data]);
  const [code, setCode] = useState("");
  const [friend, setFriend] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!isHeadOffice(user) || !canAny(user, ["loyalty.design", "loyalty.live", "money"])) return <NoAccess />;
  const E = engageOf(data);
  const S = E.referralSettings;
  const P = pointsLabel(data);
  const editable = canCampaign(user);
  const L = loyaltyOf(data);
  const referred = new Set(E.referrals.map((r) => r.friendId));
  const friends = L.members
    .filter((m) => !referred.has(m.id))
    .sort((a, b) => b.joinedOn.localeCompare(a.joinedOn));
  const who = code.trim() ? findByCode(data, code) : undefined;
  const sample = st.leaders[0]?.m ?? L.members[0];
  const setS = (p: Partial<typeof S>) =>
    run((d) => {
      Object.assign(engageOf(d).referralSettings, p);
    });

  const STEPS = [
    {
      icon: MessageCircle,
      title: "Members get their code",
      text: `After a bill, each member gets a message with their own code, like ${sample ? referralCode(sample) : "PRIYA12"}, to share with friends.`,
    },
    {
      icon: UserPlus,
      title: `Friends save ${S.friendPct}%`,
      text: `A friend joins at the till with the code and gets ${S.friendPct}% off their first bill.`,
    },
    {
      icon: Gift,
      title: `Members earn ${S.referrerPoints} ${P}`,
      text: "As soon as the friend's first bill is paid, the member gets their points automatically.",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Referrals"
        subtitle="Your best customers bring their friends. Both of them get something for it."
      />
      <LoyaltyNav />

      <section className="grid gap-3 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <div
            key={s.title}
            className="relative rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-600 p-5 text-white"
          >
            <span className="absolute right-4 top-3 text-4xl font-bold text-white/15">{i + 1}</span>
            <s.icon size={22} />
            <h3 className="mt-3 font-semibold">{s.title}</h3>
            <p className="mt-1 text-sm text-white/85">{s.text}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Friends referred" value={st.total} icon={<Users size={16} />} />
        <StatCard
          label="Friends who bought"
          value={st.bought}
          hint={`${st.total ? Math.round((st.bought / st.total) * 100) : 0}% of referrals`}
          icon={<ShoppingBag size={16} />}
          tone="good"
        />
        <StatCard
          label="Friends' spend"
          value={fmtMoney(st.revenue)}
          hint="Since they joined"
          icon={<Trophy size={16} />}
        />
        <StatCard
          label={`${P} given`}
          value={st.pointsGiven.toLocaleString("en-CA")}
          hint="To members who referred"
          icon={<Gift size={16} />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Top referrers">
          {st.leaders.length ? (
            <ol className="space-y-2">
              {st.leaders.map((l, i) => (
                <li key={l.m.id} className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span
                    className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${i === 0 ? "bg-amber-400 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <Link
                      href={`/admin/loyalty/${l.m.id}`}
                      className="font-medium text-slate-800 hover:text-teal-700"
                    >
                      {l.m.name}
                    </Link>
                    <span className="block text-xs text-slate-500">code {referralCode(l.m)}</span>
                  </span>
                  <span className="text-right">
                    <b>{l.friends}</b> <span className="text-xs text-slate-500">friends</span>
                    <span className="block text-xs text-slate-500">{fmtMoney(l.spend)}</span>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-500">No referrals yet.</p>
          )}
        </Card>

        <Card title="Record a referral" subtitle="When a new member says a friend sent them">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const err = run((d) => addReferral(d, user!, code, friend));
              setMsg(
                err
                  ? { ok: false, text: err }
                  : {
                      ok: true,
                      text: `Saved. ${who?.name} gets ${S.referrerPoints} ${P} after the friend's first bill.`,
                    },
              );
              if (!err) {
                setCode("");
                setFriend("");
              }
            }}
          >
            <label className="block">
              <span className="label">New member (the friend)</span>
              <select
                className="input"
                value={friend}
                onChange={(e) => setFriend(e.target.value)}
                disabled={!editable}
              >
                <option value="">Choose…</option>
                {friends.slice(0, 60).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · joined {fmtDate(m.joinedOn)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label">Referral code they were given</span>
              <input
                className="input uppercase"
                placeholder="e.g. PRIYA12"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                disabled={!editable}
              />
              {code.trim() && (
                <span className={`mt-1 block text-xs ${who ? "text-emerald-700" : "text-rose-700"}`}>
                  {who ? `Code of ${who.name}` : "No member has this code"}
                </span>
              )}
            </label>
            {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</p>}
            <button className="btn-primary w-full justify-center" disabled={!editable || !friend || !who}>
              <UserPlus size={15} /> Save referral
            </button>
          </form>
        </Card>

        <Card title="Settings">
          <div className="space-y-4 text-sm">
            <label className="flex items-center justify-between gap-3">
              <span>Referrals switched on</span>
              <input
                type="checkbox"
                checked={S.on}
                disabled={!editable}
                onChange={(e) => setS({ on: e.target.checked })}
              />
            </label>
            <label className="block">
              <span className="label">Member earns ({P})</span>
              <input
                type="number"
                min={0}
                className="input w-28"
                disabled={!editable}
                value={S.referrerPoints}
                onChange={(e) => setS({ referrerPoints: Math.max(0, Number(e.target.value)) })}
              />
            </label>
            <label className="block">
              <span className="label">Friend saves on first bill (%)</span>
              <input
                type="number"
                min={0}
                max={50}
                className="input w-28"
                disabled={!editable}
                value={S.friendPct}
                onChange={(e) => setS({ friendPct: Math.min(50, Math.max(0, Number(e.target.value))) })}
              />
            </label>
            <div>
              <span className="label">What members share</span>
              <p className="rounded-xl rounded-tl-none bg-[#ece5dd] px-3 py-2 text-xs text-slate-700">
                Hey! I shop at {companyName(data)}. Use my code{" "}
                <b>{sample ? referralCode(sample) : "PRIYA12"}</b> when you join and get {S.friendPct}% off
                your first bill.
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Card title="All referrals">
        <Table
          empty={!st.rows.length}
          head={
            <tr>
              <th className="th">Date</th>
              <th className="th">Member who referred</th>
              <th className="th">Friend</th>
              <th className="th">Status</th>
              <th className="th text-right">Friend&apos;s spend</th>
            </tr>
          }
        >
          {st.rows.map((r) => (
            <tr key={r.id}>
              <td className="td whitespace-nowrap">{fmtDate(r.on)}</td>
              <td className="td">
                <Link
                  href={`/admin/loyalty/${r.referrerId}`}
                  className="font-medium text-slate-800 hover:text-teal-700"
                >
                  {r.referrer?.name ?? "-"}
                </Link>
              </td>
              <td className="td">
                <Link href={`/admin/loyalty/${r.friendId}`} className="text-slate-700 hover:text-teal-700">
                  {r.friend?.name ?? "-"}
                </Link>
              </td>
              <td className="td">
                {r.rewarded ? (
                  <Badge tone="good">
                    Bought {r.firstBillOn ? fmtDate(r.firstBillOn) : ""} · +{S.referrerPoints}
                  </Badge>
                ) : (
                  <Badge tone="warn">Joined, no bill yet</Badge>
                )}
              </td>
              <td className="td text-right">{fmtMoney(r.friendSpend)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
