// The loyalty programme the business designs in the builder (Reelo-style):
//  - Cashback: a % of every bill back as rewards. Basic (one %), by lifetime spend (Bronze/Silver/Gold)
//    or by order value (bigger bills earn a higher %).
//  - Amount spent: points for every $ spent, with rewards to unlock at points milestones.
//  - Visits: points for every visit, with rewards at visit milestones.
// Every counter bill earns by these rules once the
// programme is live. Until then, the original Maple Points rules (points per $ × tier) still apply.

import type { ErpData } from "../types";
import { round2 } from "./ledger";

export type ProgramType = "cashback" | "points" | "visits";
export type CashbackMode = "basic" | "lifetime" | "order";

export interface Stage {
  id: string;
  /** cashback: spend or bill range start ($); points/visits: points needed */
  from: number;
  /** cashback only: range end ($), empty = and upward */
  to?: number | null;
  /** cashback: % back; points/visits: $ off the reward is worth */
  value: number;
  /** what the customer sees, e.g. "Bronze" or "Welcome to the club, $25 off" */
  label: string;
}

export interface ProgramTerms {
  /** a bill must be at least this much to use rewards on it */
  minBillToRedeem: number | null;
  /** bills with a manual discount earn nothing */
  excludeDiscounted: boolean;
  /** most a single bill can earn, in $ of reward */
  maxRewardPerBill: number | null;
  /** most of a bill that can be paid with rewards (%) */
  maxRedeemPct: number | null;
  /** smallest bill that earns anything */
  minBillToEarn: number | null;
  notes: string[];
  /** the terms exactly as the owner typed them; empty = written from the rules and notes */
  text?: string;
}

export interface ProgramTheme {
  color: string;
  textColor: string;
  /** data URL of an uploaded logo, or empty for the company logo */
  logo: string;
  /** a preset banner id, or the data URL of an uploaded picture */
  banner: string;
  uploads: string[];
}

export interface LoyaltyProgram {
  type: ProgramType;
  cashbackMode: CashbackMode;
  title: string;
  subtitle: string;
  /** what customers call their rewards, e.g. "Maple Points" */
  unitName: string;
  basicPct: number;
  /** points programme: every `spendPer` dollars earns `pointsPer` points */
  spendPer: number;
  pointsPer: number;
  /** visits programme: points per visit */
  pointsPerVisit: number;
  stages: Stage[];
  terms: ProgramTerms;
  theme: ProgramTheme;
  howToRedeem: string;
  channels: { sms: boolean; whatsapp: boolean; email: boolean };
  active: boolean;
  activatedOn?: string;
  /** builder sections the owner has opened (for the "still to customize" checklist) */
  touched: string[];
}

export const BANNERS: Record<string, { label: string; css: string }> = {
  aurora: { label: "Aurora", css: "linear-gradient(135deg,#b4a5fa 0%,#f49ac1 55%,#7fdccf 100%)" },
  maple: { label: "Maple", css: "linear-gradient(135deg,#7f1d1d 0%,#dc2626 50%,#f59e0b 100%)" },
  forest: { label: "Forest", css: "linear-gradient(135deg,#064e3b 0%,#059669 60%,#a7f3d0 100%)" },
  ocean: { label: "Ocean", css: "linear-gradient(135deg,#0c4a6e 0%,#0284c7 55%,#67e8f9 100%)" },
  sunset: { label: "Sunset", css: "linear-gradient(135deg,#7c2d12 0%,#f97316 50%,#fde68a 100%)" },
  night: { label: "Night", css: "linear-gradient(135deg,#0f172a 0%,#4338ca 60%,#a78bfa 100%)" },
};

const sid = () => Math.random().toString(36).slice(2, 9);

export const TYPE_META: Record<ProgramType, { label: string; blurb: string; example: string }> = {
  cashback: {
    label: "Cashback",
    blurb: "Customers get a percentage of what they spend back as rewards.",
    example: "Earn 5% back on every bill",
  },
  points: {
    label: "Amount spent",
    blurb: "Customers earn points with every dollar and unlock rewards at milestones.",
    example: "$1 spent = 1 point · 500 points = $25 off",
  },
  visits: {
    label: "Visits made",
    blurb: "Customers earn a point on every visit and unlock rewards as they come back.",
    example: "1 visit = 1 point · 5 visits = $20 off",
  },
};

export const MODE_META: Record<CashbackMode, { label: string; tab: string; hint: string; blurb: string }> = {
  basic: {
    label: "Simple cashback",
    tab: "Basic",
    hint: "Most used loyalty type",
    blurb: "Customers earn a fixed percentage of their bill back on every purchase.",
  },
  lifetime: {
    label: "Advanced cashback · lifetime spend",
    tab: "Lifetime spent",
    hint: "Helps increase lifetime spend",
    blurb: "The more a customer has spent with you in total, the higher their cashback level.",
  },
  order: {
    label: "Advanced cashback · order value",
    tab: "Order value",
    hint: "Helps increase the average bill",
    blurb: "Bigger bills earn a higher percentage back. Higher spend, higher rewards.",
  },
};

export function defaultStages(type: ProgramType, mode: CashbackMode): Stage[] {
  const s = (from: number, to: number | null, value: number, label: string): Stage => ({
    id: sid(),
    from,
    to,
    value,
    label,
  });
  if (type === "points")
    return [
      s(500, null, 25, "Welcome to the club. Get $25 off"),
      s(1000, null, 60, "You're special. Get $60 off"),
      s(2000, null, 130, "You deserve it. Get $130 off"),
      s(5000, null, 350, "Party time! Get $350 off your bill"),
    ];
  if (type === "visits")
    return [
      s(3, null, 10, "Third visit treat. Get $10 off"),
      s(5, null, 20, "You're a regular. Get $20 off"),
      s(7, null, 35, "We love your loyalty. Get $35 off"),
      s(10, null, 60, "Party time! Get $60 off your bill"),
    ];
  if (mode === "lifetime")
    return [s(0, 500, 2, "Bronze"), s(500.01, 1500, 4, "Silver"), s(1500.01, null, 6, "Gold")];
  if (mode === "order") return [s(50, 100, 2, ""), s(100.01, 250, 4, ""), s(250.01, null, 6, "")];
  return [];
}

export function newProgram(type: ProgramType, firm: string, mode: CashbackMode = "basic"): LoyaltyProgram {
  const short = firm.replace(/\s+(Pvt|Private|Ltd|Limited|Inc|Corp)\.?.*$/i, "").trim() || "Our";
  return {
    type,
    cashbackMode: mode,
    title: type === "cashback" ? `${short} Cashback Club` : `${short} Rewards`,
    subtitle:
      type === "cashback"
        ? "Get cashback on every purchase"
        : type === "visits"
          ? "Get rewarded on every visit"
          : "Get rewarded on every purchase",
    unitName: type === "cashback" ? "Cashback points" : "Maple Points",
    basicPct: 5,
    spendPer: 1,
    pointsPer: 1,
    pointsPerVisit: 1,
    stages: defaultStages(type, mode),
    terms: {
      minBillToRedeem: null,
      excludeDiscounted: false,
      maxRewardPerBill: null,
      maxRedeemPct: 50,
      minBillToEarn: null,
      notes: ["Minimum purchase required.", "Two offers cannot be combined."],
    },
    theme: { color: "#2b2340", textColor: "#ffffff", logo: "", banner: "aurora", uploads: [] },
    howToRedeem: "Give your mobile number at the counter on your next purchase and ask us to redeem.",
    channels: { sms: true, whatsapp: true, email: true },
    active: false,
    touched: [],
  };
}

/** ranges that overlap another stage, by stage id → message */
export function stageErrors(p: LoyaltyProgram): Record<string, string> {
  const out: Record<string, string> = {};
  const st = p.stages;
  st.forEach((s, i) => {
    if (p.type === "cashback") {
      if (p.cashbackMode === "basic") return;
      if (!(s.value > 0) || s.value > 100) out[s.id] = "Cashback must be between 0 and 100%";
      if (s.to !== null && s.to !== undefined && s.to <= s.from)
        out[s.id] = "The end must be more than the start";
      const prev = st[i - 1];
      if (prev && (prev.to === null || prev.to === undefined || s.from <= prev.to))
        out[s.id] = `This range overlaps with stage ${i}`;
    } else {
      if (!(s.from > 0))
        out[s.id] = p.type === "visits" ? "Enter the visits needed" : "Enter the points needed";
      if (!(s.value > 0)) out[s.id] = "Enter what the reward is worth";
      const prev = st[i - 1];
      if (prev && s.from <= prev.from)
        out[s.id] = `Needs more ${p.type === "visits" ? "visits" : "points"} than stage ${i}`;
    }
  });
  return out;
}

/** the cashback % a bill earns */
/** the Terms & conditions customers read: the owner's own text, or lines written from the rules */
export function termsText(p: LoyaltyProgram) {
  const t = p.terms;
  if (t.text !== undefined) return t.text;
  const $ = (n: number) =>
    `$${n.toLocaleString("en-CA", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  const lines: string[] = [];
  if (t.minBillToRedeem) lines.push(`Rewards can be used on bills of ${$(t.minBillToRedeem)} or more.`);
  if (t.maxRedeemPct && t.maxRedeemPct < 100)
    lines.push(`Rewards can pay up to ${t.maxRedeemPct}% of a bill.`);
  if (t.excludeDiscounted) lines.push("Discounted bills don't earn rewards.");
  lines.push(...t.notes.filter((n) => n.trim()));
  return lines.map((l) => `* ${l}`).join("\n");
}

export function cashbackPct(p: LoyaltyProgram, billAmount: number, lifetimeSpend: number) {
  if (p.cashbackMode === "basic") return p.basicPct;
  const key = p.cashbackMode === "lifetime" ? lifetimeSpend : billAmount;
  let pct = 0;
  for (const s of p.stages)
    if (key >= s.from && (s.to === null || s.to === undefined || key <= s.to)) pct = s.value;
  // lifetime: anyone above the last range keeps the top level
  if (!pct && p.cashbackMode === "lifetime" && p.stages.length && key > (p.stages.at(-1)!.to ?? Infinity))
    pct = p.stages.at(-1)!.value;
  return pct;
}

/** what one point is worth at the till under this programme */
export function pointValueOf(p: LoyaltyProgram) {
  if (p.type === "cashback") return 0.01; // cashback is kept in cents
  const first = p.stages[0];
  return first && first.from > 0 ? round2((first.value / first.from) * 10000) / 10000 : 0.05;
}

/**
 * Points a bill earns under the live programme. Returns null when no programme is live, so the caller
 * uses the original rules.
 */
export function programEarn(
  d: ErpData,
  billAmount: number,
  lifetimeSpend: number,
  opts: { discounted?: boolean } = {},
): { points: number; note: string } | null {
  const p = d.loyalty?.settings.program;
  if (!p?.active) return null;
  const amt = Math.max(0, billAmount);
  const t = p.terms;
  if (opts.discounted && t.excludeDiscounted) return { points: 0, note: "Discounted bill: no rewards" };
  if (t.minBillToEarn && amt < t.minBillToEarn)
    return { points: 0, note: `Bills under $${t.minBillToEarn} earn nothing` };
  let points = 0;
  let note = "";
  if (p.type === "cashback") {
    const pct = cashbackPct(p, amt, lifetimeSpend);
    let back = (amt * pct) / 100;
    if (t.maxRewardPerBill) back = Math.min(back, t.maxRewardPerBill);
    points = Math.floor(back * 100 + 1e-9);
    note = `${pct}% cashback ($${back.toFixed(2)})`;
  } else if (p.type === "points") {
    points = Math.floor((amt / Math.max(0.01, p.spendPer)) * p.pointsPer + 1e-9);
    note = `$${p.spendPer} spent = ${p.pointsPer} point${p.pointsPer === 1 ? "" : "s"}`;
    if (t.maxRewardPerBill) points = Math.min(points, Math.floor(t.maxRewardPerBill / pointValueOf(p)));
  } else {
    points = amt > 0 ? p.pointsPerVisit : 0;
    note = `1 visit = ${p.pointsPerVisit} point${p.pointsPerVisit === 1 ? "" : "s"}`;
  }
  return { points, note };
}

/** which builder sections still look untouched */
export const SECTIONS = ["theme", "title", "points", "reward", "terms"] as const;
export type Section = (typeof SECTIONS)[number];
export const sectionsFor = (p: LoyaltyProgram): Section[] =>
  SECTIONS.filter((s) => s !== "points" || p.type !== "cashback");

/**
 * Puts a programme live. The till's point value, points needed to redeem and redeem cap follow it, and
 * every member's balance is converted so it keeps the same dollar value.
 */
export function activateProgram(d: ErpData, p: LoyaltyProgram, by?: string) {
  const L = d.loyalty!;
  const s = L.settings;
  const oldValue = s.pointValue || 0.05;
  const newValue = pointValueOf(p);
  if (Math.abs(newValue - oldValue) > 1e-9) {
    const bal = new Map<string, number>();
    for (const t of L.txns) bal.set(t.memberId, (bal.get(t.memberId) ?? 0) + t.points);
    const today = new Date().toISOString().slice(0, 10);
    for (const [memberId, b] of bal) {
      if (b <= 0) continue;
      const diff = Math.round((b * oldValue) / newValue) - b;
      if (diff)
        L.txns.push({
          id: sid(),
          memberId,
          date: today,
          kind: "adjust",
          points: diff,
          note: `Balance converted to ${p.unitName} ($${round2(b * oldValue).toFixed(2)} kept)`,
          by,
        });
    }
  }
  s.program = { ...p, active: true, activatedOn: new Date().toISOString().slice(0, 10) };
  s.enabled = true;
  s.pointsName = p.unitName.trim() || s.pointsName;
  s.pointValue = newValue;
  s.minRedeem = p.type === "cashback" ? 100 : Math.max(1, p.stages[0]?.from ?? 1);
  s.maxRedeemPct = p.terms.maxRedeemPct ?? 100;
}

/** back to the original Maple Points rules */
export function pauseProgram(d: ErpData) {
  const p = d.loyalty?.settings.program;
  if (p) p.active = false;
}
