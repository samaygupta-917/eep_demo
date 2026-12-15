// Customer engagement on top of the loyalty programme:
//   - customer segments (New, Promising, Loyal, At risk, One-time, Lost) from each member's visits
//   - campaigns: a message with an optional offer, sent to a segment or hand-picked members by WhatsApp / SMS / email
//   - auto campaigns: rules that message members by themselves (second visit, win-back, points ready, ...)
//   - feedback: a rating and comment after a bill, with bonus points
//   - referrals: members invite friends; the member gets points when the friend's first bill is paid
//
// Messages are recorded, not actually delivered (this is a demo with no SMS / WhatsApp gateway).
// "Came back" for a campaign = the member visited within 14 days of the message.

import type { ErpData, User } from "../types";
import { logAudit } from "../audit";
import { can } from "../perms";
import { addPoints, loyaltyOf, pointsBalance, tierFor, type LoyaltyMember } from "./loyalty";
import { getRec, recs, round2 } from "./ledger";

/* ---------------- types ---------------- */

export type Channel = "WhatsApp" | "SMS" | "Email";
export const CHANNELS: Channel[] = ["WhatsApp", "SMS", "Email"];

export type OfferKind = "none" | "pct" | "amount" | "points" | "free";
export interface Offer {
  kind: OfferKind;
  value: number;
  /** for "free": what they get */
  item?: string;
}

export type Segment = "new" | "promising" | "loyal" | "atRisk" | "oneTime" | "lost";

export interface Audience {
  segment: Segment | "all";
  /** hand-picked from the customer list (overrides the segment) */
  ids?: string[];
}

export interface Campaign {
  id: string;
  title: string;
  message: string;
  occasion?: string;
  offer: Offer;
  channels: Channel[];
  audience: Audience;
  status: "draft" | "scheduled" | "sent";
  createdBy: string;
  createdOn: string; // ISO
  /** when it goes out (scheduled) */
  sendAt?: string;
  sentAt?: string;
  recipients?: string[];
  /** code printed in the message, used at the till */
  code?: string;
}

export type AutoKey = "thank-you" | "second-visit" | "win-back" | "points-ready" | "milestone" | "tier-up";
export interface AutoRule {
  on: boolean;
  /** days after the first visit / since the last visit; for "milestone" the visit count */
  days: number;
  offer: Offer;
  message: string;
  channels: Channel[];
}
export interface AutoSend {
  key: AutoKey;
  memberId: string;
  at: string; // yyyy-mm-dd
  /** what made it fire, e.g. the milestone number or the tier */
  tag?: string;
}

export interface PastVisit {
  memberId: string;
  date: string; // yyyy-mm-dd
  time: string; // HH:MM
  amount: number;
  storeId?: string;
}

export interface FeedbackEntry {
  id: string;
  memberId?: string;
  name: string;
  billNo?: string;
  storeId?: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string;
  at: string; // ISO
  resolved?: { by: string; on: string; note: string };
}

export interface Referral {
  id: string;
  referrerId: string;
  friendId: string;
  on: string; // yyyy-mm-dd
  /** the friend's first bill after joining */
  firstBillOn?: string;
  rewarded: boolean;
}

export interface EngageData {
  campaigns: Campaign[];
  auto: Record<AutoKey, AutoRule>;
  autoLog: AutoSend[];
  lastAutoRun?: string;
  /** visits from before this system (imported), used with real bills for segments */
  history: PastVisit[];
  feedback: FeedbackEntry[];
  feedbackSettings: { on: boolean; bonus: number; channels: Channel[] };
  referrals: Referral[];
  referralSettings: { on: boolean; referrerPoints: number; friendPct: number };
  /** the tags staff can pick from */
  tagList?: string[];
  seeded?: boolean;
  /** tags, gender and imported flags were added to the demo members */
  extrasSeeded2?: boolean;
}

/* ---------------- basics ---------------- */

const DAY = 864e5;
const uid = () => Math.random().toString(36).slice(2, 10);
const ymd = (t: Date) =>
  `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
const daysAgo = (iso: string, now: Date) =>
  Math.floor((new Date(ymd(now) + "T00:00:00").getTime() - new Date(iso + "T00:00:00").getTime()) / DAY);
const addDaysIso = (iso: string, n: number) => {
  const t = new Date(iso + "T00:00:00");
  t.setDate(t.getDate() + n);
  return ymd(t);
};

export const COME_BACK_DAYS = 14;

const DEFAULT_AUTO: Record<AutoKey, AutoRule> = {
  "thank-you": {
    on: true,
    days: 1,
    offer: { kind: "none", value: 0 },
    message: "Hi {name}, thanks for shopping with {company}! Your {points} are waiting for your next visit.",
    channels: ["WhatsApp"],
  },
  "second-visit": {
    on: true,
    days: 10,
    offer: { kind: "amount", value: 5 },
    message: "Hi {name}, here's {offer} on your next visit to {company}. Show code {code} at the till.",
    channels: ["WhatsApp", "SMS"],
  },
  "win-back": {
    on: true,
    days: 45,
    offer: { kind: "pct", value: 15 },
    message: "We miss you, {name}! Come back this week for {offer}. Code {code}.",
    channels: ["WhatsApp", "Email"],
  },
  "points-ready": {
    on: true,
    days: 21,
    offer: { kind: "none", value: 0 },
    message: "Hi {name}, you have {balance} {points} - enough to save on your next bill at {company}.",
    channels: ["SMS"],
  },
  milestone: {
    on: false,
    days: 10,
    offer: { kind: "points", value: 200 },
    message: "That's visit number {milestone}, {name}! We've added {offer} to say thank you.",
    channels: ["WhatsApp"],
  },
  "tier-up": {
    on: true,
    days: 0,
    offer: { kind: "points", value: 100 },
    message: "Congratulations {name}, you're now {tier}! Enjoy {offer} and faster earning.",
    channels: ["WhatsApp", "Email"],
  },
};

export const AUTO_META: Record<
  AutoKey,
  { title: string; tag: string; when: (r: AutoRule) => string; daysLabel?: string }
> = {
  "thank-you": {
    title: "Say thank you after the first visit",
    tag: "First impression",
    when: (r) => `${r.days} day${r.days === 1 ? "" : "s"} after a new member's first visit`,
    daysLabel: "Days after first visit",
  },
  "second-visit": {
    title: "Bring first-timers back for a second visit",
    tag: "Second visit",
    when: (r) => `${r.days} days after the first visit, if they haven't come back`,
    daysLabel: "Days after first visit",
  },
  "win-back": {
    title: "Win back members who stopped coming",
    tag: "Win back",
    when: (r) => `When a member hasn't visited for ${r.days} days (once every 90 days)`,
    daysLabel: "Days without a visit",
  },
  "points-ready": {
    title: "Remind members their points can be used",
    tag: "Points",
    when: (r) => `When the balance is enough to use and they haven't visited for ${r.days} days`,
    daysLabel: "Days without a visit",
  },
  milestone: {
    title: "Celebrate visit milestones",
    tag: "Milestone",
    when: (r) => `On every ${r.days}th visit`,
    daysLabel: "Every Nth visit",
  },
  "tier-up": {
    title: "Congratulate members who move up a tier",
    tag: "Tier",
    when: () => "When a member reaches a higher tier",
  },
};

export function engageOf(d: ErpData): EngageData {
  const L = loyaltyOf(d) as ReturnType<typeof loyaltyOf> & { engage?: EngageData };
  L.engage ??= {
    campaigns: [],
    auto: structuredClone(DEFAULT_AUTO),
    autoLog: [],
    history: [],
    feedback: [],
    feedbackSettings: { on: true, bonus: 25, channels: ["WhatsApp", "SMS"] },
    referrals: [],
    referralSettings: { on: true, referrerPoints: 250, friendPct: 15 },
  };
  for (const k of Object.keys(DEFAULT_AUTO) as AutoKey[])
    L.engage.auto[k] ??= structuredClone(DEFAULT_AUTO[k]);
  return L.engage;
}

/* ---------------- visits and segments ---------------- */

export interface Visit {
  date: string;
  time: string;
  amount: number;
  storeId?: string;
}

/** every member's visits (imported history + real counter bills), newest first */
export function visitIndex(d: ErpData): Map<string, Visit[]> {
  const out = new Map<string, Visit[]>();
  const push = (id: string, v: Visit) => {
    const a = out.get(id);
    if (a) a.push(v);
    else out.set(id, [v]);
  };
  for (const h of engageOf(d).history) push(h.memberId, h);
  for (const b of recs(d, "pos-invoice"))
    if (b.docstatus === 1 && !b.isReturn && b.loyaltyMember)
      push(b.loyaltyMember, {
        date: b.postingDate,
        time: b.postingTime ?? "12:00",
        amount: Number(b.roundedTotal) || 0,
        storeId: getRec(d, "pos-profile", b.posProfile)?.storeId,
      });
  for (const a of out.values()) a.sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time));
  return out;
}

export const SEGMENTS: Record<
  Segment,
  { label: string; hint: string; tone: string; dot: string; idea: string }
> = {
  new: {
    label: "New",
    hint: "First visit in the last 30 days",
    tone: "bg-sky-50 text-sky-800 ring-sky-200",
    dot: "bg-sky-500",
    idea: "Welcome them and give a reason for a second visit",
  },
  promising: {
    label: "Promising",
    hint: "2+ visits, came in the last 45 days, not yet regular",
    tone: "bg-teal-50 text-teal-800 ring-teal-200",
    dot: "bg-teal-500",
    idea: "Nudge them towards their next tier",
  },
  loyal: {
    label: "Loyal",
    hint: "6+ visits a year and came in the last 45 days",
    tone: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    dot: "bg-emerald-500",
    idea: "Thank them; early access, double points",
  },
  atRisk: {
    label: "At risk",
    hint: "Regulars who haven't come for 46-120 days",
    tone: "bg-amber-50 text-amber-800 ring-amber-200",
    dot: "bg-amber-500",
    idea: "A strong offer before they're gone",
  },
  oneTime: {
    label: "One-time",
    hint: "Came once, 1-4 months ago",
    tone: "bg-violet-50 text-violet-800 ring-violet-200",
    dot: "bg-violet-500",
    idea: "Remind them what they liked",
  },
  lost: {
    label: "Lost",
    hint: "No visit for more than 120 days",
    tone: "bg-rose-50 text-rose-800 ring-rose-200",
    dot: "bg-rose-500",
    idea: "Your best offer, or let them go",
  },
};
export const SEGMENT_ORDER: Segment[] = ["new", "promising", "loyal", "atRisk", "oneTime", "lost"];

export type Spend = "Low" | "Medium" | "High" | "Very high";
export type DayPref = "Weekday" | "Weekend" | "-";
export type TimePref = "Morning" | "Afternoon" | "Evening" | "Night" | "-";

export interface CustomerRow {
  m: LoyaltyMember;
  segment: Segment;
  visits: number;
  visits12: number;
  spend: number;
  avgBill: number;
  firstVisit: string;
  lastVisit: string;
  daysSince: number | null;
  spendLevel: Spend;
  dayPref: DayPref;
  timePref: TimePref;
  points: number;
  tier: string;
  tags: string[];
  gender: string;
  imported: boolean;
  /** has email and birthday */
  profileComplete: boolean;
  /** the last feedback rating (1-5), 0 if none */
  lastRating: number;
  /** how many times they paid with points */
  redeemed: number;
  storeId?: string;
}

function segmentOf(v: Visit[], m: LoyaltyMember, now: Date): Segment {
  if (!v.length) return daysAgo(m.joinedOn, now) <= 30 ? "new" : "lost";
  const last = daysAgo(v[0].date, now);
  const first = daysAgo(v[v.length - 1].date, now);
  const in12 = v.filter((x) => daysAgo(x.date, now) <= 365).length;
  if (first <= 30) return "new";
  if (v.length === 1) return last <= 120 ? "oneTime" : "lost";
  if (last > 120) return "lost";
  if (last > 45) return "atRisk";
  return in12 >= 6 ? "loyal" : "promising";
}

const timeBucket = (t: string): Exclude<TimePref, "-"> => {
  const h = Number(t.slice(0, 2));
  return h >= 5 && h < 12
    ? "Morning"
    : h >= 12 && h < 16
      ? "Afternoon"
      : h >= 16 && h < 20
        ? "Evening"
        : "Night";
};

/** one row per member with segment, spend level and habits */
export function customerRows(d: ErpData, now = new Date()): CustomerRow[] {
  const idx = visitIndex(d);
  const L = loyaltyOf(d);
  const yearAgo = ymd(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()));
  const lastRating = new Map<string, number>();
  for (const f of engageOf(d).feedback)
    if (f.memberId && !lastRating.has(f.memberId)) lastRating.set(f.memberId, f.rating);
  const redeemCount = new Map<string, number>();
  for (const t of L.txns)
    if (t.kind === "redeem") redeemCount.set(t.memberId, (redeemCount.get(t.memberId) ?? 0) + 1);
  const rows = L.members.map((m) => {
    const v = idx.get(m.id) ?? [];
    const spend = round2(v.reduce((s, x) => s + x.amount, 0));
    const spend12 = v.filter((x) => x.date >= yearAgo).reduce((s, x) => s + x.amount, 0);
    const weekend = v.filter((x) => [0, 6].includes(new Date(x.date + "T00:00:00").getDay())).length;
    const buckets = new Map<string, number>();
    for (const x of v) buckets.set(timeBucket(x.time), (buckets.get(timeBucket(x.time)) ?? 0) + 1);
    const top = [...buckets].sort((a, b) => b[1] - a[1])[0]?.[0] as TimePref | undefined;
    return {
      m,
      segment: segmentOf(v, m, now),
      visits: v.length,
      visits12: v.filter((x) => x.date >= yearAgo).length,
      spend,
      avgBill: v.length ? round2(spend / v.length) : 0,
      firstVisit: v[v.length - 1]?.date ?? "",
      lastVisit: v[0]?.date ?? "",
      daysSince: v[0] ? daysAgo(v[0].date, now) : null,
      spendLevel: "Low" as Spend,
      dayPref: (v.length ? (weekend * 2 > v.length ? "Weekend" : "Weekday") : "-") as DayPref,
      timePref: top ?? "-",
      points: pointsBalance(d, m.id),
      tier: tierFor(d, spend12).tier.name,
      tags: m.tags ?? [],
      gender: m.gender ?? "Not specified",
      imported: !!m.imported,
      profileComplete: !!(m.email && m.birthday),
      lastRating: lastRating.get(m.id) ?? 0,
      redeemed: redeemCount.get(m.id) ?? 0,
      storeId: m.storeId,
    };
  });
  // spend level by quarters of average bill among members who bought
  const bills = rows
    .filter((r) => r.visits)
    .map((r) => r.avgBill)
    .sort((a, b) => a - b);
  const q = (p: number) => bills[Math.min(bills.length - 1, Math.floor(bills.length * p))] ?? 0;
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  for (const r of rows)
    r.spendLevel =
      r.avgBill >= q3 ? "Very high" : r.avgBill >= q2 ? "High" : r.avgBill >= q1 ? "Medium" : "Low";
  return rows;
}

/** customers by month: new (first visit that month) vs repeat */
export function newVsRepeat(d: ErpData, months = 12, now = new Date()) {
  const idx = visitIndex(d);
  const out: { month: string; label: string; new: number; repeat: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const t = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = ymd(t).slice(0, 7);
    out.push({ month: key, label: t.toLocaleDateString("en-CA", { month: "short" }), new: 0, repeat: 0 });
  }
  const pos = new Map(out.map((o, i) => [o.month, i]));
  for (const v of idx.values()) {
    const first = v[v.length - 1]?.date.slice(0, 7);
    const seen = new Set(v.map((x) => x.date.slice(0, 7)));
    for (const mo of seen) {
      const i = pos.get(mo);
      if (i === undefined) continue;
      if (mo === first) out[i].new++;
      else out[i].repeat++;
    }
  }
  return out;
}

/** visits by weekday (Mon..Sun) over the last 90 days */
export function visitsByWeekday(d: ErpData, now = new Date()) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const from = addDaysIso(ymd(now), -90);
  for (const v of visitIndex(d).values())
    for (const x of v) if (x.date >= from) counts[(new Date(x.date + "T00:00:00").getDay() + 6) % 7]++;
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, i) => ({ day, visits: counts[i] }));
}

/* ---------------- messages and offers ---------------- */

export function offerText(o: Offer, d?: ErpData) {
  switch (o.kind) {
    case "pct":
      return `${o.value}% off`;
    case "amount":
      return `$${o.value} off`;
    case "points":
      return `${o.value} bonus ${d ? loyaltyOf(d).settings.pointsName || "points" : "points"}`;
    case "free":
      return `a free ${o.item || "gift"}`;
    default:
      return "";
  }
}

export const companyName = (d: ErpData) => d.settings?.firmName?.replace(/ Pvt Ltd$/, "") || "our store";

/** fills {name}, {offer}, {code}, {company}, {points}, {balance}, {tier}, {milestone} */
export function renderMessage(
  d: ErpData,
  text: string,
  vars: { m?: LoyaltyMember; offer?: Offer; code?: string; tier?: string; milestone?: number },
) {
  const pts = loyaltyOf(d).settings.pointsName || "points";
  return text
    .replace(/\{name\}/g, vars.m?.name.split(" ")[0] ?? "Priya")
    .replace(/\{offer\}/g, vars.offer ? offerText(vars.offer, d) || "a little surprise" : "")
    .replace(/\{code\}/g, vars.code ?? "THANKS10")
    .replace(/\{company\}/g, companyName(d))
    .replace(/\{points\}/g, pts)
    .replace(/\{balance\}/g, String(vars.m ? pointsBalance(d, vars.m.id) : 640))
    .replace(/\{tier\}/g, vars.tier ?? "Gold")
    .replace(/\{milestone\}/g, String(vars.milestone ?? 10));
}

const codeFor = (title: string) =>
  (title.replace(/[^A-Za-z]/g, "").slice(0, 6) || "OFFER").toUpperCase() +
  Math.floor(10 + Math.random() * 89);

/** who a campaign goes to: opted-in members of the segment (or the hand-picked ones) */
export function audienceIds(d: ErpData, a: Audience, rows = customerRows(d)) {
  const optIn = new Map(rows.map((r) => [r.m.id, r]));
  if (a.ids?.length) return a.ids.filter((id) => optIn.get(id)?.m.optIn);
  return rows.filter((r) => r.m.optIn && (a.segment === "all" || r.segment === a.segment)).map((r) => r.m.id);
}

/** how many recipients each channel can reach */
export function reach(d: ErpData, ids: string[]) {
  const L = loyaltyOf(d);
  const byId = new Map(L.members.map((m) => [m.id, m]));
  const ms = ids.map((i) => byId.get(i)).filter(Boolean) as LoyaltyMember[];
  return {
    WhatsApp: ms.filter((m) => m.phone).length,
    SMS: ms.filter((m) => m.phone).length,
    Email: ms.filter((m) => m.email).length,
  } as Record<Channel, number>;
}

/** SMS only goes out between 10 AM and 9 PM */
export const smsWindowOk = (t: Date) => t.getHours() >= 10 && t.getHours() < 21;
const nextSmsWindow = (t: Date) => {
  const n = new Date(t);
  if (n.getHours() >= 21) n.setDate(n.getDate() + 1);
  n.setHours(10, 0, 0, 0);
  return n;
};

export const canCampaign = (u: User | null | undefined) => can(u, "loyalty.design") || can(u, "loyalty.live");

export function newCampaign(u: User, init?: Partial<Campaign>): Campaign {
  return {
    id: uid(),
    title: "",
    message: "",
    offer: { kind: "none", value: 0 },
    channels: ["WhatsApp"],
    audience: { segment: "all" },
    status: "draft",
    createdBy: u.name,
    createdOn: new Date().toISOString(),
    ...init,
  };
}

export function saveCampaign(d: ErpData, u: User, c: Campaign): string | void {
  if (!canCampaign(u)) return "You can't create campaigns";
  if (!c.title.trim()) return "Give the campaign a title";
  const E = engageOf(d);
  const i = E.campaigns.findIndex((x) => x.id === c.id);
  const copy: Campaign = structuredClone({
    ...c,
    status: c.status === "sent" ? ("sent" as const) : ("draft" as const),
  });
  if (i >= 0) E.campaigns[i] = copy;
  else E.campaigns.unshift(copy);
}

/** sends now, or schedules it (a set time, or SMS outside 10 AM - 9 PM waits for 10 AM) */
export function sendCampaign(d: ErpData, u: User, c: Campaign, now = new Date()): string | void {
  if (!canCampaign(u)) return "You can't send campaigns";
  if (!c.title.trim()) return "Give the campaign a title";
  if (!c.message.trim()) return "Write the message";
  if (!c.channels.length) return "Pick at least one way to send it";
  const ids = audienceIds(d, c.audience);
  if (!ids.length) return "Nobody in this audience has agreed to receive messages";
  const E = engageOf(d);
  const x: Campaign = structuredClone(c);
  if (x.offer.kind !== "none" && x.offer.kind !== "points") x.code ||= codeFor(x.title);
  let when = x.sendAt ? new Date(x.sendAt) : now;
  if (x.channels.includes("SMS") && !smsWindowOk(when)) when = nextSmsWindow(when);
  if (when.getTime() > now.getTime() + 60_000) {
    x.status = "scheduled";
    x.sendAt = when.toISOString();
  } else deliver(d, x, ids, now);
  const i = E.campaigns.findIndex((y) => y.id === x.id);
  if (i >= 0) E.campaigns[i] = x;
  else E.campaigns.unshift(x);
  logAudit(
    d,
    u,
    "Loyalty",
    x.status === "sent" ? "Sent campaign" : "Scheduled campaign",
    x.title,
    `${ids.length} members · ${x.channels.join(", ")}${x.offer.kind !== "none" ? ` · ${offerText(x.offer, d)}` : ""}`,
  );
}

function deliver(d: ErpData, x: Campaign, ids: string[], now: Date) {
  x.status = "sent";
  x.sentAt = now.toISOString();
  x.recipients = ids;
  if (x.offer.kind === "points")
    for (const id of ids) addPoints(d, id, x.offer.value, "campaign", x.title, "Campaign", ymd(now));
}

export function deleteCampaign(d: ErpData, u: User, id: string): string | void {
  if (!canCampaign(u)) return "You can't change campaigns";
  const E = engageOf(d);
  const c = E.campaigns.find((x) => x.id === id);
  if (!c || c.status === "sent") return "Sent campaigns are kept for their results";
  E.campaigns = E.campaigns.filter((x) => x.id !== id);
}

/** who came back within 14 days, and what they spent */
export function campaignResult(d: ErpData, c: Campaign, idx = visitIndex(d)) {
  if (c.status !== "sent" || !c.sentAt || !c.recipients) return null;
  const from = c.sentAt.slice(0, 10);
  const to = addDaysIso(from, COME_BACK_DAYS);
  let back = 0,
    revenue = 0,
    visits = 0;
  for (const id of c.recipients) {
    const v = (idx.get(id) ?? []).filter((x) => x.date > from && x.date <= to);
    if (v.length) back++;
    visits += v.length;
    revenue += v.reduce((s, x) => s + x.amount, 0);
  }
  const done = to <= ymd(new Date());
  return {
    sent: c.recipients.length,
    back,
    visits,
    revenue: round2(revenue),
    rate: c.recipients.length ? Math.round((back / c.recipients.length) * 1000) / 10 : 0,
    /** still inside the 14-day window */
    open: !done,
  };
}

/** sends scheduled campaigns whose time has come (called when the loyalty pages open) */
export function runScheduled(d: ErpData, now = new Date()) {
  let n = 0;
  for (const c of engageOf(d).campaigns)
    if (c.status === "scheduled" && c.sendAt && new Date(c.sendAt) <= now) {
      deliver(d, c, audienceIds(d, c.audience), now);
      n++;
    }
  return n;
}

/* ---------------- occasions and templates ---------------- */

export interface Occasion {
  key: string;
  name: string;
  /** fixed "MM-DD", or exact dates for moving holidays */
  md?: string;
  dates?: string[];
  emoji: string;
  hue: string; // tailwind gradient classes for the card
}

export const OCCASIONS: Occasion[] = [
  { key: "christmas", name: "Christmas", md: "12-25", emoji: "🎄", hue: "from-emerald-600 to-teal-500" },
  { key: "boxing", name: "Boxing Day", md: "12-26", emoji: "🎁", hue: "from-rose-500 to-orange-400" },
  { key: "newyear", name: "New Year", md: "01-01", emoji: "🎉", hue: "from-indigo-600 to-violet-500" },
  {
    key: "lunar",
    name: "Lunar New Year",
    dates: ["2027-02-06", "2028-01-26"],
    emoji: "🏮",
    hue: "from-red-600 to-amber-500",
  },
  { key: "valentine", name: "Valentine's Day", md: "02-14", emoji: "💝", hue: "from-pink-500 to-rose-400" },
  {
    key: "holi",
    name: "Holi",
    dates: ["2027-03-22", "2028-03-11"],
    emoji: "🌈",
    hue: "from-fuchsia-500 to-amber-400",
  },
  {
    key: "easter",
    name: "Easter",
    dates: ["2027-03-28", "2028-04-16"],
    emoji: "🐣",
    hue: "from-lime-500 to-sky-400",
  },
  {
    key: "mothers",
    name: "Mother's Day",
    dates: ["2027-05-09", "2028-05-14"],
    emoji: "🌷",
    hue: "from-rose-400 to-pink-300",
  },
  { key: "canada", name: "Canada Day", md: "07-01", emoji: "🍁", hue: "from-red-600 to-rose-500" },
  {
    key: "thanksgiving",
    name: "Thanksgiving",
    dates: ["2026-10-12", "2027-10-11"],
    emoji: "🦃",
    hue: "from-amber-600 to-orange-500",
  },
  {
    key: "diwali",
    name: "Diwali",
    dates: ["2026-11-08", "2027-10-29"],
    emoji: "🪔",
    hue: "from-amber-500 to-yellow-400",
  },
  { key: "halloween", name: "Halloween", md: "10-31", emoji: "🎃", hue: "from-orange-600 to-slate-800" },
  {
    key: "blackfriday",
    name: "Black Friday",
    dates: ["2026-11-27", "2027-11-26"],
    emoji: "🛍️",
    hue: "from-slate-900 to-slate-600",
  },
];

/** the next date of an occasion on or after today */
export function nextDate(o: Occasion, now = new Date()) {
  const today = ymd(now);
  if (o.md) {
    const y = now.getFullYear();
    const d1 = `${y}-${o.md}`;
    return d1 >= today ? d1 : `${y + 1}-${o.md}`;
  }
  return o.dates?.find((x) => x >= today) ?? "";
}

export interface Template {
  occasion: string; // occasion key, or "any"
  title: string;
  message: string;
  offer: Offer;
  segment?: Segment | "all";
}

export const TEMPLATES: Template[] = [
  {
    occasion: "christmas",
    title: "Christmas treats are in",
    message:
      "Merry Christmas, {name}! Stock up for the holidays at {company} with {offer}. Code {code} until Dec 26.",
    offer: { kind: "pct", value: 10 },
  },
  {
    occasion: "christmas",
    title: "Double points this Christmas week",
    message: "Hi {name}, every bill earns double {points} this Christmas week at {company}. See you soon!",
    offer: { kind: "none", value: 0 },
  },
  {
    occasion: "christmas",
    title: "A gift for our regulars",
    message: "Thank you for a great year, {name}. Here's {offer} for your Christmas shopping. Code {code}.",
    offer: { kind: "amount", value: 10 },
    segment: "loyal",
  },
  {
    occasion: "boxing",
    title: "Boxing Day deals",
    message: "Boxing Day at {company}, {name}: {offer} on your bill today only. Code {code}.",
    offer: { kind: "pct", value: 20 },
  },
  {
    occasion: "newyear",
    title: "New year, fresh pantry",
    message: "Happy New Year, {name}! Start the year with {offer} at {company}. Code {code}.",
    offer: { kind: "pct", value: 10 },
  },
  {
    occasion: "newyear",
    title: "Thank you for the year",
    message: "Wishing you a wonderful {company} new year, {name}. {offer} are waiting for you.",
    offer: { kind: "points", value: 150 },
  },
  {
    occasion: "lunar",
    title: "Lunar New Year feast",
    message: "Happy Lunar New Year, {name}! Get {offer} on your festive shopping. Code {code}.",
    offer: { kind: "pct", value: 12 },
  },
  {
    occasion: "valentine",
    title: "Something sweet",
    message: "Happy Valentine's, {name}! Pick up {offer} with any purchase this week. Code {code}.",
    offer: { kind: "free", value: 0, item: "chocolate bar" },
  },
  {
    occasion: "holi",
    title: "Colours of Holi",
    message: "Happy Holi, {name}! Sweets and snacks are {offer} at {company}. Code {code}.",
    offer: { kind: "pct", value: 15 },
  },
  {
    occasion: "easter",
    title: "Easter weekend",
    message: "Happy Easter, {name}! {offer} on your Easter shopping. Code {code}.",
    offer: { kind: "amount", value: 5 },
  },
  {
    occasion: "mothers",
    title: "For mom",
    message: "Treat mom this Mother's Day, {name}: {offer} with code {code}.",
    offer: { kind: "free", value: 0, item: "bouquet over $40" },
  },
  {
    occasion: "canada",
    title: "Canada Day BBQ",
    message: "Happy Canada Day, {name}! BBQ essentials are {offer}. Code {code}.",
    offer: { kind: "pct", value: 10 },
  },
  {
    occasion: "thanksgiving",
    title: "Thanksgiving table",
    message: "Happy Thanksgiving, {name}! Get {offer} on your holiday shopping at {company}. Code {code}.",
    offer: { kind: "pct", value: 10 },
  },
  {
    occasion: "diwali",
    title: "Diwali sweets & savouries",
    message: "Happy Diwali, {name}! Celebrate with {offer} on sweets, dry fruits and more. Code {code}.",
    offer: { kind: "pct", value: 15 },
  },
  {
    occasion: "diwali",
    title: "Diwali double points",
    message: "This Diwali, {name}, every bill earns double {points}. Shubh Deepavali!",
    offer: { kind: "none", value: 0 },
  },
  {
    occasion: "halloween",
    title: "Spooky snacks",
    message: "Trick or treat, {name}! Candy and snacks are {offer} this week. Code {code}.",
    offer: { kind: "pct", value: 10 },
  },
  {
    occasion: "blackfriday",
    title: "Black Friday at {company}",
    message: "Our biggest deal of the year, {name}: {offer} on everything. Code {code}, this weekend only.",
    offer: { kind: "pct", value: 20 },
  },
  {
    occasion: "any",
    title: "We miss you",
    message: "It's been a while, {name}! Come back for {offer}. Code {code}.",
    offer: { kind: "pct", value: 15 },
    segment: "atRisk",
  },
  {
    occasion: "any",
    title: "Weekend special",
    message: "This weekend at {company}, {name}: {offer} on bills over $50. Code {code}.",
    offer: { kind: "amount", value: 7 },
  },
  {
    occasion: "any",
    title: "Your points are waiting",
    message: "Hi {name}, you have {balance} {points}. Use them on your next visit!",
    offer: { kind: "none", value: 0 },
  },
  {
    occasion: "any",
    title: "Come back for a second visit",
    message: "Thanks for trying {company}, {name}! Here's {offer} for your next visit. Code {code}.",
    offer: { kind: "amount", value: 5 },
    segment: "new",
  },
  {
    occasion: "any",
    title: "Thank you, regulars",
    message: "You're one of our best customers, {name}. Enjoy {offer} on us.",
    offer: { kind: "points", value: 200 },
    segment: "loyal",
  },
];

/** occasions coming up (next 120 days), soonest first */
export function upcomingOccasions(now = new Date(), days = 120) {
  const limit = addDaysIso(ymd(now), days);
  return OCCASIONS.map((o) => ({ o, date: nextDate(o, now) }))
    .filter((x) => x.date && x.date <= limit && TEMPLATES.some((t) => t.occasion === x.o.key))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------------- auto campaigns ---------------- */

/** members an auto rule would message today (not sent before within its cool-down) */
export function autoDue(d: ErpData, key: AutoKey, now = new Date(), idx = visitIndex(d)) {
  const E = engageOf(d);
  const r = E.auto[key];
  const L = loyaltyOf(d);
  const today = ymd(now);
  const log = E.autoLog.filter((x) => x.key === key);
  const sentTo = (id: string, tag?: string, within?: number) =>
    log.some(
      (x) =>
        x.memberId === id &&
        (tag === undefined || x.tag === tag) &&
        (within === undefined || daysAgo(x.at, now) < within),
    );
  const out: { m: LoyaltyMember; tag?: string }[] = [];
  for (const m of L.members) {
    if (!m.optIn) continue;
    // only visits up to "now" (the demo builds past sends day by day)
    const v = (idx.get(m.id) ?? []).filter((x) => x.date <= today);
    const last = v[0] ? daysAgo(v[0].date, now) : null;
    const first = v.length ? daysAgo(v[v.length - 1].date, now) : null;
    switch (key) {
      case "thank-you":
        if (v.length === 1 && first !== null && first >= r.days && first <= r.days + 6 && !sentTo(m.id))
          out.push({ m });
        break;
      case "second-visit":
        if (v.length === 1 && first !== null && first >= r.days && first <= 60 && !sentTo(m.id))
          out.push({ m });
        break;
      case "win-back":
        if (v.length >= 2 && last !== null && last >= r.days && last <= 365 && !sentTo(m.id, undefined, 90))
          out.push({ m });
        break;
      case "points-ready":
        if (
          last !== null &&
          last >= r.days &&
          pointsBalance(d, m.id) >= L.settings.minRedeem &&
          !sentTo(m.id, undefined, 60)
        )
          out.push({ m });
        break;
      case "milestone": {
        const n = r.days > 1 ? Math.floor(v.length / r.days) * r.days : 0;
        if (n > 0 && v[0] && daysAgo(v[0].date, now) <= 7 && !sentTo(m.id, String(n)))
          out.push({ m, tag: String(n) });
        break;
      }
      case "tier-up": {
        const yearAgo = ymd(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()));
        const t = tierFor(
          d,
          v.filter((x) => x.date >= yearAgo).reduce((s, x) => s + x.amount, 0),
        ).tier;
        const lowest = [...L.settings.tiers].sort((a, b) => a.minSpend - b.minSpend)[0]?.name;
        if (t.name !== lowest && !sentTo(m.id, t.name)) out.push({ m, tag: t.name });
        break;
      }
    }
  }
  return out;
}

/** runs every switched-on rule once a day; returns how many messages went out */
export function runAuto(d: ErpData, now = new Date(), force = false) {
  const E = engageOf(d);
  const today = ymd(now);
  if (!force && E.lastAutoRun === today) return 0;
  const idx = visitIndex(d);
  let n = 0;
  for (const key of Object.keys(E.auto) as AutoKey[]) {
    const r = E.auto[key];
    if (!r.on) continue;
    for (const { m, tag } of autoDue(d, key, now, idx)) {
      E.autoLog.push({ key, memberId: m.id, at: today, tag });
      if (r.offer.kind === "points")
        addPoints(d, m.id, r.offer.value, "campaign", AUTO_META[key].tag, "Auto campaign", today);
      n++;
    }
  }
  // referral rewards: the friend has now bought something
  n += rewardReferrals(d, idx);
  E.lastAutoRun = today;
  if (E.autoLog.length > 20000) E.autoLog = E.autoLog.slice(-20000);
  return n;
}

export function saveAutoRule(d: ErpData, u: User, key: AutoKey, r: AutoRule): string | void {
  if (!canCampaign(u)) return "You can't change auto campaigns";
  if (!r.message.trim()) return "Write the message";
  if (!r.channels.length) return "Pick at least one way to send it";
  if (key !== "tier-up" && !(r.days > 0)) return "Enter the number of days";
  const E = engageOf(d);
  const was = E.auto[key].on;
  E.auto[key] = structuredClone(r);
  logAudit(
    d,
    u,
    "Loyalty",
    was === r.on
      ? "Changed auto campaign"
      : r.on
        ? "Switched on auto campaign"
        : "Switched off auto campaign",
    AUTO_META[key].title,
  );
}

/** sends, came back (14 days) and revenue for one rule */
export function autoResult(d: ErpData, key: AutoKey, idx = visitIndex(d)) {
  const log = engageOf(d).autoLog.filter((x) => x.key === key);
  let back = 0,
    revenue = 0;
  for (const s of log) {
    const to = addDaysIso(s.at, COME_BACK_DAYS);
    const v = (idx.get(s.memberId) ?? []).filter((x) => x.date > s.at && x.date <= to);
    if (v.length) back++;
    revenue += v.reduce((t, x) => t + x.amount, 0);
  }
  const last30 = log.filter((s) => daysAgo(s.at, new Date()) <= 30).length;
  return {
    sent: log.length,
    last30,
    back,
    rate: log.length ? Math.round((back / log.length) * 1000) / 10 : 0,
    revenue: round2(revenue),
  };
}

/* ---------------- feedback ---------------- */

export function submitFeedback(
  d: ErpData,
  f: { memberId?: string; name?: string; rating: number; comment: string; billNo?: string; storeId?: string },
): string | void {
  const E = engageOf(d);
  if (!(f.rating >= 1 && f.rating <= 5)) return "Pick how it was";
  const L = loyaltyOf(d);
  const m = f.memberId ? L.members.find((x) => x.id === f.memberId) : undefined;
  E.feedback.unshift({
    id: uid(),
    memberId: m?.id,
    name: m?.name ?? (f.name?.trim() || "Guest"),
    billNo: f.billNo,
    storeId: f.storeId ?? m?.storeId,
    rating: f.rating as FeedbackEntry["rating"],
    comment: f.comment.trim(),
    at: new Date().toISOString(),
  });
  if (m && E.feedbackSettings.on && E.feedbackSettings.bonus > 0)
    addPoints(d, m.id, E.feedbackSettings.bonus, "feedback", "Thanks for your feedback");
}

export function resolveFeedback(d: ErpData, u: User, id: string, note: string): string | void {
  const f = engageOf(d).feedback.find((x) => x.id === id);
  if (!f) return "Not found";
  f.resolved = { by: u.name, on: new Date().toISOString(), note: note.trim() };
  logAudit(d, u, "Loyalty", "Followed up on feedback", f.name, note.trim() || undefined);
}

export function feedbackStats(d: ErpData, days = 90, now = new Date()) {
  const from = new Date(now.getTime() - days * DAY).toISOString();
  const list = engageOf(d).feedback.filter((f) => f.at >= from);
  const dist = [1, 2, 3, 4, 5].map((r) => list.filter((f) => f.rating === r).length);
  const avg = list.length ? Math.round((list.reduce((s, f) => s + f.rating, 0) / list.length) * 10) / 10 : 0;
  const happy = list.length ? Math.round(((dist[3] + dist[4]) / list.length) * 100) : 0;
  const unhappy = list.filter((f) => f.rating <= 2 && !f.resolved);
  const stores = new Map<string, number[]>();
  for (const f of list) if (f.storeId) stores.set(f.storeId, [...(stores.get(f.storeId) ?? []), f.rating]);
  const byStore = [...stores].map(([id, r]) => ({
    id,
    name: (getRec(d, "store", id)?.storeName ?? getRec(d, "store", id)?.name ?? id) as string,
    avg: Math.round((r.reduce((s, x) => s + x, 0) / r.length) * 10) / 10,
    count: r.length,
  }));
  return { list, count: list.length, dist, avg, happy, unhappy, byStore };
}

export const RATING_FACE = ["😞", "🙁", "😐", "🙂", "😍"];
export const RATING_LABEL = ["Very poor", "Poor", "Okay", "Good", "Loved it"];

/* ---------------- referrals ---------------- */

/** a member's referral code, e.g. PRIYA12 */
export const referralCode = (m: LoyaltyMember) =>
  (m.name
    .split(" ")[0]
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase() || "FRIEND") + m.id.replace(/\D/g, "").slice(-3);

export function findByCode(d: ErpData, code: string) {
  const c = code.trim().toUpperCase();
  return loyaltyOf(d).members.find((m) => referralCode(m) === c);
}

export function addReferral(d: ErpData, u: User, referrerCode: string, friendId: string): string | void {
  const E = engageOf(d);
  if (!E.referralSettings.on) return "Referrals are switched off";
  const r = findByCode(d, referrerCode);
  if (!r) return "No member has that referral code";
  if (r.id === friendId) return "A member can't refer themselves";
  if (E.referrals.some((x) => x.friendId === friendId)) return "This friend was already referred";
  E.referrals.unshift({ id: uid(), referrerId: r.id, friendId, on: ymd(new Date()), rewarded: false });
  logAudit(
    d,
    u,
    "Loyalty",
    "Recorded referral",
    r.name,
    `Friend: ${loyaltyOf(d).members.find((m) => m.id === friendId)?.name ?? friendId}`,
  );
}

/** gives the referrer their points once the friend has made a purchase */
export function rewardReferrals(d: ErpData, idx = visitIndex(d)) {
  const E = engageOf(d);
  let n = 0;
  for (const r of E.referrals) {
    if (r.rewarded) continue;
    const first = (idx.get(r.friendId) ?? []).filter((v) => v.date >= r.on).at(-1);
    if (!first) continue;
    r.firstBillOn = first.date;
    r.rewarded = true;
    const friend = loyaltyOf(d).members.find((m) => m.id === r.friendId);
    addPoints(
      d,
      r.referrerId,
      E.referralSettings.referrerPoints,
      "referral",
      `Referred ${friend?.name ?? "a friend"}`,
      "Referral",
      first.date,
    );
    n++;
  }
  return n;
}

export function referralStats(d: ErpData) {
  const E = engageOf(d);
  const L = loyaltyOf(d);
  const byId = new Map(L.members.map((m) => [m.id, m]));
  const idx = visitIndex(d);
  const rows = E.referrals.map((r) => {
    const v = (idx.get(r.friendId) ?? []).filter((x) => x.date >= r.on);
    return {
      ...r,
      referrer: byId.get(r.referrerId),
      friend: byId.get(r.friendId),
      friendSpend: round2(v.reduce((s, x) => s + x.amount, 0)),
    };
  });
  const leaders = new Map<string, { m: LoyaltyMember; friends: number; joined: number; spend: number }>();
  for (const r of rows) {
    if (!r.referrer) continue;
    const e = leaders.get(r.referrerId) ?? { m: r.referrer, friends: 0, joined: 0, spend: 0 };
    e.friends++;
    if (r.rewarded) e.joined++;
    e.spend += r.friendSpend;
    leaders.set(r.referrerId, e);
  }
  return {
    rows,
    total: rows.length,
    bought: rows.filter((r) => r.rewarded).length,
    revenue: round2(rows.reduce((s, r) => s + r.friendSpend, 0)),
    pointsGiven: rows.filter((r) => r.rewarded).length * E.referralSettings.referrerPoints,
    leaders: [...leaders.values()].sort((a, b) => b.friends - a.friends || b.spend - a.spend).slice(0, 5),
  };
}

/* ---------------- demo data ---------------- */

/** past visits, campaigns, auto sends, feedback and referrals so the pages have something to show */
export function seedEngage(d: ErpData, now = new Date()) {
  const E = engageOf(d);
  if (E.seeded) return;
  const L = loyaltyOf(d);
  let seed = 9041;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const int = (a: number, b: number) => Math.floor(rnd() * (b - a + 1)) + a;
  const today = ymd(now);
  const time = (bias: number) => {
    const h = [9, 11, 13, 15, 17, 18, 19, 20][Math.min(7, Math.max(0, bias + int(-1, 1)))];
    return `${String(h).padStart(2, "0")}:${String(int(0, 59)).padStart(2, "0")}`;
  };
  // each member gets a shopping pattern, so every segment has people in it
  type Persona = "new" | "regular" | "occasional" | "atRisk" | "lost" | "oneTime";
  const persona = new Map<string, Persona>();
  for (const m of L.members) {
    const p = rnd();
    const age = daysAgo(m.joinedOn, now);
    persona.set(
      m.id,
      age <= 30
        ? "new"
        : p < 0.36
          ? "regular"
          : p < 0.56
            ? "occasional"
            : p < 0.7
              ? "atRisk"
              : p < 0.88
                ? age > 150
                  ? "lost"
                  : "atRisk"
                : "oneTime",
    );
  }
  // this week's counter bills belong to the members who still shop (moved with their points)
  const cap: Record<Persona, number> = {
    new: 2,
    regular: 1e9,
    occasional: 1,
    atRisk: 0,
    lost: 0,
    oneTime: 0,
  };
  const regulars = L.members.filter((m) => persona.get(m.id) === "regular");
  const kept = new Map<string, number>();
  const billsNow = recs(d, "pos-invoice")
    .filter((b) => b.docstatus === 1 && b.loyaltyMember)
    .sort((a, b) => String(a.postingDate).localeCompare(String(b.postingDate)));
  for (const b of billsNow) {
    const id = b.loyaltyMember as string;
    const k = kept.get(id) ?? 0;
    if (k < cap[persona.get(id) ?? "regular"]) {
      kept.set(id, k + 1);
      continue;
    }
    const st = getRec(d, "pos-profile", b.posProfile)?.storeId;
    const ok = regulars.filter((m) => m.joinedOn <= b.postingDate);
    const local = ok.filter((m) => m.storeId === st);
    const pool = local.length ? local : ok;
    if (!pool.length) continue;
    const to = pool[int(0, pool.length - 1)];
    b.loyaltyMember = to.id;
    b.loyaltyMemberName = to.name;
    for (const t of L.txns) if (t.billNo === b.name) t.memberId = to.id;
  }

  for (const m of L.members) {
    const age = daysAgo(m.joinedOn, now);
    const bias = int(0, 7);
    const avg = [18, 32, 48, 75, 120][int(0, 4)];
    const weekendFan = rnd() < 0.35;
    const add = (ago: number) => {
      if (ago < 11 || ago > age) return; // the last 10 days are real bills
      let t = new Date(now.getTime() - ago * DAY);
      if (weekendFan && ![0, 6].includes(t.getDay()))
        t = new Date(t.getTime() + ((6 - t.getDay()) % 7) * DAY);
      if (ymd(t) >= addDaysIso(today, -10) || ymd(t) < m.joinedOn) return;
      E.history.push({
        memberId: m.id,
        date: ymd(t),
        time: time(bias),
        amount: round2(avg * (0.6 + rnd() * 0.9)),
        storeId: m.storeId,
      });
    };
    const top = Math.min(age, 420);
    switch (persona.get(m.id)) {
      case "regular":
        for (let ago = int(11, 20); ago <= top; ago += int(7, 21)) add(ago);
        break;
      case "occasional":
        for (let i = int(1, 3); i > 0; i--) add(int(11, Math.min(age, 75)));
        break;
      case "atRisk":
        for (let ago = int(50, 110); ago <= top; ago += int(8, 24)) add(ago);
        break;
      case "lost":
        for (let ago = int(130, Math.max(131, Math.min(300, age - 5))); ago <= top; ago += int(10, 30))
          add(ago);
        break;
      case "oneTime":
        add(Math.min(age, int(35, 110)));
        break;
    }
  }

  // past campaigns, with some of the members coming back in the 14 days after
  const rowsThen = customerRows(d, now);
  const past: { days: number; t: Template; seg: Segment | "all"; ch: Channel[]; lift: number }[] = [
    {
      days: 37,
      t: TEMPLATES.find((x) => x.occasion === "diwali")!,
      seg: "all",
      ch: ["WhatsApp", "SMS"],
      lift: 0.18,
    },
    {
      days: 19,
      t: TEMPLATES.find((x) => x.occasion === "blackfriday")!,
      seg: "all",
      ch: ["WhatsApp", "Email"],
      lift: 0.22,
    },
    { days: 62, t: TEMPLATES.find((x) => x.title === "We miss you")!, seg: "atRisk", ch: ["SMS"], lift: 0.2 },
    {
      days: 75,
      t: TEMPLATES.find((x) => x.occasion === "thanksgiving")!,
      seg: "loyal",
      ch: ["Email"],
      lift: 0.2,
    },
  ];
  for (const x of past) {
    const at = new Date(now.getTime() - x.days * DAY);
    at.setHours(11, 30, 0, 0);
    const ids = rowsThen
      .filter(
        (r) =>
          r.m.optIn &&
          (x.seg === "all" || r.segment === x.seg || (x.seg === "atRisk" && r.segment === "lost")),
      )
      .map((r) => r.m.id);
    const sentAt = ymd(at);
    for (const id of ids)
      if (rnd() < x.lift) {
        const ago = x.days - int(1, 12);
        if (ago >= 11) {
          const m = L.members.find((y) => y.id === id)!;
          E.history.push({
            memberId: id,
            date: addDaysIso(sentAt, x.days - ago),
            time: time(int(2, 6)),
            amount: round2(int(25, 110) * 1.0),
            storeId: m.storeId,
          });
        }
      }
    E.campaigns.push({
      id: uid(),
      title: x.t.title.replace("{company}", companyName(d)),
      message: x.t.message,
      occasion: x.t.occasion,
      offer: x.t.offer,
      channels: x.ch,
      audience: { segment: x.seg },
      status: "sent",
      createdBy: "Sofia Martin",
      createdOn: new Date(at.getTime() - 2 * DAY).toISOString(),
      sentAt: at.toISOString(),
      recipients: ids,
      code: x.t.offer.kind !== "none" && x.t.offer.kind !== "points" ? codeFor(x.t.title) : undefined,
    });
  }
  E.campaigns.sort((a, b) => (b.sentAt ?? b.createdOn).localeCompare(a.sentAt ?? a.createdOn));
  // a draft ready to go for Christmas
  const xmas = TEMPLATES.find((x) => x.occasion === "christmas")!;
  E.campaigns.unshift({
    id: uid(),
    title: xmas.title,
    message: xmas.message,
    occasion: "christmas",
    offer: xmas.offer,
    channels: ["WhatsApp", "SMS"],
    audience: { segment: "all" },
    status: "draft",
    createdBy: "Sofia Martin",
    createdOn: new Date(now.getTime() - DAY).toISOString(),
  });

  // auto campaigns that ran over the last 4 months
  for (let ago = 120; ago >= 1; ago -= 1) {
    const t = new Date(now.getTime() - ago * DAY);
    E.lastAutoRun = undefined;
    runAutoQuiet(d, t);
  }

  // feedback after bills over the last 90 days
  const COMMENTS: Record<number, string[]> = {
    5: [
      "Fresh vegetables and friendly staff!",
      "Always find what I need.",
      "Fast checkout, love the points.",
      "Best paneer in town.",
      "",
    ],
    4: ["Good prices this week.", "Nice store, a bit busy on Saturday.", "Staff helped me find spices.", ""],
    3: ["Okay, some shelves were empty.", "Queue was long at the till.", ""],
    2: ["Milk was close to expiry.", "Couldn't find atta 10 kg again."],
    1: ["Waited 20 minutes at checkout.", "Wrong price on the shelf."],
  };
  const idx = visitIndex(d);
  for (const m of L.members) {
    for (const v of (idx.get(m.id) ?? []).filter((x) => daysAgo(x.date, now) <= 90)) {
      if (rnd() > 0.28) continue;
      const r = (
        rnd() < 0.55 ? 5 : rnd() < 0.6 ? 4 : rnd() < 0.6 ? 3 : rnd() < 0.55 ? 2 : 1
      ) as FeedbackEntry["rating"];
      const c = COMMENTS[r][int(0, COMMENTS[r].length - 1)];
      E.feedback.push({
        id: uid(),
        memberId: m.id,
        name: m.name,
        storeId: v.storeId,
        rating: r,
        comment: c,
        at: new Date(v.date + "T" + v.time + ":00").toISOString(),
        resolved:
          r <= 2 && rnd() < 0.5
            ? {
                by: "Ravi Sharma",
                on: new Date(v.date + "T18:00:00").toISOString(),
                note: "Called the customer and apologised",
              }
            : undefined,
      });
      L.txns.push({
        id: uid(),
        memberId: m.id,
        date: v.date,
        kind: "feedback",
        points: E.feedbackSettings.bonus,
        note: "Thanks for your feedback",
      });
    }
  }
  E.feedback.sort((a, b) => b.at.localeCompare(a.at));

  // referrals: friends who joined after the member who invited them
  const byJoin = [...L.members].sort((a, b) => a.joinedOn.localeCompare(b.joinedOn));
  for (let i = 8; i < byJoin.length; i += 2) {
    if (rnd() > 0.7) continue;
    const friend = byJoin[i];
    const ref = byJoin[int(0, i - 4)];
    if (E.referrals.some((r) => r.friendId === friend.id)) continue;
    E.referrals.push({
      id: uid(),
      referrerId: ref.id,
      friendId: friend.id,
      on: friend.joinedOn,
      rewarded: false,
    });
  }
  rewardReferrals(d, visitIndex(d));
  E.referrals.sort((a, b) => b.on.localeCompare(a.on));
  E.lastAutoRun = undefined;
  E.seeded = true;
}

/** the runner without the daily guard, for building past demo sends */
function runAutoQuiet(d: ErpData, t: Date) {
  const E = engageOf(d);
  const idx = visitIndex(d);
  const day = ymd(t);
  for (const key of Object.keys(E.auto) as AutoKey[]) {
    if (!E.auto[key].on) continue;
    for (const { m, tag } of autoDue(d, key, t, idx)) {
      E.autoLog.push({ key, memberId: m.id, at: day, tag });
      if (E.auto[key].offer.kind === "points")
        addPoints(d, m.id, E.auto[key].offer.value, "campaign", AUTO_META[key].tag, "Auto campaign", day);
    }
  }
}

/** older saved data: add the engagement demo once */
export function ensureEngage(d: ErpData) {
  if (!d.loyalty?.members.length) return;
  seedEngage(d);
  seedExtras(d);
}

export type { LoyaltyMember };

/* ---------------- tags ---------------- */

const DEFAULT_TAGS = [
  "Meat lover",
  "Seafood fan",
  "Vegetarian",
  "Vegan",
  "Dairy lover",
  "Sweet tooth",
  "Bakery fan",
  "Spice lover",
  "Snacks fan",
  "Tea & coffee",
  "Fresh produce",
  "Pantry stocker",
  "Health conscious",
  "Organic",
  "Family shopper",
  "Bulk buyer",
  "Party orders",
  "Festive shopper",
];

export const tagList = (d: ErpData) => engageOf(d).tagList ?? DEFAULT_TAGS;

/** adds a new tag to the list everyone picks from */
export function addTag(d: ErpData, name: string): string | void {
  const t = name.trim().replace(/\s+/g, " ");
  if (!t) return "Type the tag";
  if (t.length > 24) return "Keep tags short (24 letters at most)";
  const E = engageOf(d);
  const list = E.tagList ?? [...DEFAULT_TAGS];
  if (list.some((x) => x.toLowerCase() === t.toLowerCase())) return;
  E.tagList = [...list, t];
}

export function setMemberTags(d: ErpData, memberId: string, tags: string[]) {
  const m = loyaltyOf(d).members.find((x) => x.id === memberId);
  if (!m) return "Member not found";
  for (const t of tags) addTag(d, t);
  m.tags = [...new Set(tags.map((t) => t.trim()).filter(Boolean))];
}

// what a member buys (item group of each line) → the tag it suggests
const GROUP_TAG: Record<string, string> = {
  Meat: "Meat lover",
  Seafood: "Seafood fan",
  Dairy: "Dairy lover",
  Bakery: "Bakery fan",
  Snacks: "Snacks fan",
  Spices: "Spice lover",
  Sauces: "Spice lover",
  Beverages: "Tea & coffee",
  Staples: "Pantry stocker",
  Oils: "Pantry stocker",
  Vegetable: "Fresh produce",
  Fruit: "Fresh produce",
};

/** tags suggested from what the member actually bought (their counter bills) */
export function suggestTags(d: ErpData, memberId: string) {
  const count = new Map<string, number>();
  let lines = 0,
    big = 0;
  for (const b of recs(d, "pos-invoice")) {
    if (b.docstatus !== 1 || b.isReturn || b.loyaltyMember !== memberId) continue;
    if (Number(b.roundedTotal) >= 100) big++;
    for (const row of b.items ?? []) {
      const g = getRec(d, "item", row.itemCode)?.itemGroup as string | undefined;
      const t = g && GROUP_TAG[g];
      lines++;
      if (t) count.set(t, (count.get(t) ?? 0) + 1);
    }
  }
  const have = new Set(loyaltyOf(d).members.find((m) => m.id === memberId)?.tags ?? []);
  const out = [...count]
    .filter(([, n]) => n >= 2 || (lines > 0 && n / lines >= 0.3))
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => ({ tag: t, why: `${n} item${n === 1 ? "" : "s"} bought` }));
  if (big >= 2) out.push({ tag: "Bulk buyer", why: `${big} bills over $100` });
  return out.filter((x) => !have.has(x.tag)).slice(0, 4);
}

/* ---------------- customer filters (Customer insights) ---------------- */

export interface CustomerFilter {
  q: string;
  /** visited within the last N days */
  visitedIn?: number;
  /** no visit within the last N days */
  notVisitedIn?: number;
  segments: Segment[];
  tagsAny: string[];
  tagsNone: string[];
  profile?: "complete" | "incomplete";
  consent?: "in" | "out";
  source?: "imported" | "store";
  genders: string[];
  spend: Spend[];
  feedback?: "happy" | "okay" | "unhappy" | "none";
  spentMin?: number;
  spentMax?: number;
  visitsMin?: number;
  visitsMax?: number;
  redeemMin?: number;
  redeemMax?: number;
  dayPref?: "Weekday" | "Weekend";
  timePref: TimePref[];
  stores: string[];
  tiers: string[];
}

export const EMPTY_FILTER: CustomerFilter = {
  q: "",
  segments: [],
  tagsAny: [],
  tagsNone: [],
  genders: [],
  spend: [],
  timePref: [],
  stores: [],
  tiers: [],
};

const between = (v: number, lo?: number, hi?: number) =>
  (lo === undefined || v >= lo) && (hi === undefined || v <= hi);

export function applyFilter(rows: CustomerRow[], f: CustomerFilter) {
  const s = f.q.trim().toLowerCase();
  const digits = s.replace(/\D/g, "");
  return rows.filter((r) => {
    if (
      s &&
      !(
        r.m.name.toLowerCase().includes(s) ||
        r.m.email.toLowerCase().includes(s) ||
        (digits && r.m.phone.replace(/\D/g, "").includes(digits))
      )
    )
      return false;
    if (f.visitedIn !== undefined && !(r.daysSince !== null && r.daysSince <= f.visitedIn)) return false;
    if (f.notVisitedIn !== undefined && !(r.daysSince === null || r.daysSince > f.notVisitedIn)) return false;
    if (f.segments.length && !f.segments.includes(r.segment)) return false;
    if (f.tagsAny.length && !f.tagsAny.some((t) => r.tags.includes(t))) return false;
    if (f.tagsNone.length && f.tagsNone.some((t) => r.tags.includes(t))) return false;
    if (f.profile && (f.profile === "complete") !== r.profileComplete) return false;
    if (f.consent && (f.consent === "in") !== r.m.optIn) return false;
    if (f.source && (f.source === "imported") !== r.imported) return false;
    if (f.genders.length && !f.genders.includes(r.gender)) return false;
    if (f.spend.length && !(r.visits && f.spend.includes(r.spendLevel))) return false;
    if (f.feedback) {
      const k =
        r.lastRating === 0 ? "none" : r.lastRating >= 4 ? "happy" : r.lastRating === 3 ? "okay" : "unhappy";
      if (k !== f.feedback) return false;
    }
    if (!between(r.spend, f.spentMin, f.spentMax)) return false;
    if (!between(r.visits, f.visitsMin, f.visitsMax)) return false;
    if (!between(r.redeemed, f.redeemMin, f.redeemMax)) return false;
    if (f.dayPref && r.dayPref !== f.dayPref) return false;
    if (f.timePref.length && !f.timePref.includes(r.timePref)) return false;
    if (f.stores.length && !(r.storeId && f.stores.includes(r.storeId))) return false;
    if (f.tiers.length && !f.tiers.includes(r.tier)) return false;
    return true;
  });
}

/** the filters in use, as removable chips */
export function filterChips(f: CustomerFilter, storeName: (id: string) => string) {
  const out: { label: string; clear: (x: CustomerFilter) => CustomerFilter }[] = [];
  const rng = (a?: number, b?: number, money = false) => {
    const v = (n: number) => (money ? `$${n}` : String(n));
    return a !== undefined && b !== undefined
      ? `${v(a)}-${v(b)}`
      : a !== undefined
        ? `${v(a)}+`
        : `up to ${v(b!)}`;
  };
  if (f.visitedIn !== undefined)
    out.push({ label: `Visited in ${f.visitedIn} days`, clear: (x) => ({ ...x, visitedIn: undefined }) });
  if (f.notVisitedIn !== undefined)
    out.push({
      label: `Not visited in ${f.notVisitedIn} days`,
      clear: (x) => ({ ...x, notVisitedIn: undefined }),
    });
  for (const g of f.segments)
    out.push({
      label: SEGMENTS[g].label,
      clear: (x) => ({ ...x, segments: x.segments.filter((y) => y !== g) }),
    });
  for (const t of f.tagsAny)
    out.push({ label: `Tag: ${t}`, clear: (x) => ({ ...x, tagsAny: x.tagsAny.filter((y) => y !== t) }) });
  for (const t of f.tagsNone)
    out.push({ label: `Not: ${t}`, clear: (x) => ({ ...x, tagsNone: x.tagsNone.filter((y) => y !== t) }) });
  if (f.profile)
    out.push({
      label: f.profile === "complete" ? "Profile complete" : "Profile missing details",
      clear: (x) => ({ ...x, profile: undefined }),
    });
  if (f.consent)
    out.push({
      label: f.consent === "in" ? "Agreed to messages" : "No messages",
      clear: (x) => ({ ...x, consent: undefined }),
    });
  if (f.source)
    out.push({
      label: f.source === "imported" ? "Imported" : "Joined in store",
      clear: (x) => ({ ...x, source: undefined }),
    });
  for (const g of f.genders)
    out.push({ label: g, clear: (x) => ({ ...x, genders: x.genders.filter((y) => y !== g) }) });
  for (const g of f.spend)
    out.push({ label: `${g} spender`, clear: (x) => ({ ...x, spend: x.spend.filter((y) => y !== g) }) });
  if (f.feedback)
    out.push({ label: `Feedback: ${f.feedback}`, clear: (x) => ({ ...x, feedback: undefined }) });
  if (f.spentMin !== undefined || f.spentMax !== undefined)
    out.push({
      label: `Spent ${rng(f.spentMin, f.spentMax, true)}`,
      clear: (x) => ({ ...x, spentMin: undefined, spentMax: undefined }),
    });
  if (f.visitsMin !== undefined || f.visitsMax !== undefined)
    out.push({
      label: `Visits ${rng(f.visitsMin, f.visitsMax)}`,
      clear: (x) => ({ ...x, visitsMin: undefined, visitsMax: undefined }),
    });
  if (f.redeemMin !== undefined || f.redeemMax !== undefined)
    out.push({
      label: `Used points ${rng(f.redeemMin, f.redeemMax)} times`,
      clear: (x) => ({ ...x, redeemMin: undefined, redeemMax: undefined }),
    });
  if (f.dayPref) out.push({ label: `${f.dayPref} shopper`, clear: (x) => ({ ...x, dayPref: undefined }) });
  for (const t of f.timePref)
    out.push({ label: t, clear: (x) => ({ ...x, timePref: x.timePref.filter((y) => y !== t) }) });
  for (const id of f.stores)
    out.push({ label: storeName(id), clear: (x) => ({ ...x, stores: x.stores.filter((y) => y !== id) }) });
  for (const t of f.tiers)
    out.push({ label: t, clear: (x) => ({ ...x, tiers: x.tiers.filter((y) => y !== t) }) });
  return out;
}

/** demo members get a gender, a few tags and some are marked imported */
function seedExtras(d: ErpData) {
  const E = engageOf(d);
  if (E.extrasSeeded2) return;
  let seed = 5521;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const FEMALE =
    /^(Priya|Chloe|Jasmine|Camila|Amelia|Olivia|Emma|Sophia|Ananya|Mei|Hannah|Grace|Nina|Zoe|Fatima|Kavya|Sarah|Isabella|Ava|Mia|Charlotte|Emily|Aisha|Sofia|Lily|Leah|Maya|Anika|Ella|Chloé)$/;
  const MALE =
    /^(Daniel|Jacob|Liam|Noah|Ethan|Owen|Diego|Mateo|Benjamin|Lucas|William|James|Arjun|Rohan|Omar|Ali|Hiro|Wei|Jack|Ryan|Michael|Samuel|Aarav|Vikram|Ravi|Logan|Nathan|Leo|Raj)$/;
  for (const m of loyaltyOf(d).members) {
    const first = m.name.split(" ")[0];
    m.gender ??=
      rnd() < 0.12
        ? "Not specified"
        : FEMALE.test(first)
          ? "Female"
          : MALE.test(first)
            ? "Male"
            : rnd() < 0.5
              ? "Female"
              : "Male";
    m.imported ??= rnd() < 0.22;
    if ((m.tags?.length ?? 0) < 2) {
      const picks = new Set<string>(m.tags ?? []);
      for (const s of suggestTags(d, m.id)) if (rnd() < 0.7) picks.add(s.tag);
      // common tags come up more often, so filters like "Meat lover" find a good group
      const WEIGHTED = [
        ...Array(6).fill("Meat lover"),
        ...Array(4).fill("Vegetarian"),
        ...Array(4).fill("Family shopper"),
        ...Array(3).fill("Sweet tooth"),
        ...Array(3).fill("Spice lover"),
        ...Array(3).fill("Fresh produce"),
        ...Array(2).fill("Bulk buyer"),
        ...Array(2).fill("Tea & coffee"),
        ...DEFAULT_TAGS,
      ] as string[];
      const extra = 1 + Math.floor(rnd() * 2);
      for (let i = 0; i < extra; i++) picks.add(WEIGHTED[Math.floor(rnd() * WEIGHTED.length)]);
      if (picks.has("Meat lover") || picks.has("Seafood fan")) {
        picks.delete("Vegetarian");
        picks.delete("Vegan");
      }
      m.tags = [...picks].slice(0, 4);
    }
  }
  E.extrasSeeded2 = true;
}
