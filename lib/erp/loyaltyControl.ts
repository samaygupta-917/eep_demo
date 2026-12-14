// Who may change the loyalty programme, and the record of every version that went live.
//
// Marketing designs (drafts only) → sends for approval → the Owner (loyalty.live) approves and it goes live.
// Every live version is kept so it can be restored as a draft. Every step is written to the activity log.

import type { ErpData, User } from "../types";
import { logAudit } from "../audit";
import { can } from "../perms";
import {
  activateProgram,
  pauseProgram,
  pointValueOf,
  TYPE_META,
  type LoyaltyProgram,
} from "./loyaltyProgram";
import { loyaltyOf } from "./loyalty";

export interface ProgramRequest {
  program: LoyaltyProgram;
  by: string;
  byId: string;
  on: string; // ISO time
  summary: string;
}

export interface ProgramVersion {
  id: string;
  at: string; // ISO time
  action: "live" | "paused";
  by: string; // who designed / sent it
  approvedBy: string; // who put it live (or paused it)
  summary: string;
  program: LoyaltyProgram;
}

/** the parts of loyalty settings this file looks after */
interface ControlState {
  programDraft?: LoyaltyProgram;
  programRequest?: ProgramRequest;
  programHistory?: ProgramVersion[];
}

const ctl = (d: ErpData) => loyaltyOf(d).settings as ControlState & ReturnType<typeof loyaltyOf>["settings"];
const now = () => new Date().toISOString();
const sid = () => Math.random().toString(36).slice(2, 10);

export const programRequest = (d: ErpData) => ctl(d).programRequest;
export const programHistory = (d: ErpData) => ctl(d).programHistory ?? [];

/** what the builder should open: the waiting request, then a saved draft, then the live one */
export function programToEdit(d: ErpData): LoyaltyProgram | undefined {
  const s = ctl(d);
  return s.programRequest?.program ?? s.programDraft ?? s.program;
}

/** one line that says what a programme does, e.g. "Points: $1 = 1 point · 1 point = $0.05" */
export function describeProgram(p: LoyaltyProgram) {
  const rule =
    p.type === "cashback"
      ? `${p.stages.map((s) => `${s.value}%`).join(" / ")} cashback`
      : p.type === "visits"
        ? `${p.pointsPerVisit} points a visit`
        : `$${p.spendPer} = ${p.pointsPer} point${p.pointsPer === 1 ? "" : "s"}`;
  return `${TYPE_META[p.type].label} "${p.title}": ${rule} · ${p.stages.length} reward stage${p.stages.length === 1 ? "" : "s"} · 1 point = $${pointValueOf(p)}`;
}

/** what changed between two versions, in plain words */
export function changeSummary(before: LoyaltyProgram | undefined, after: LoyaltyProgram) {
  if (!before) return `New programme. ${describeProgram(after)}`;
  const out: string[] = [];
  if (before.type !== after.type)
    out.push(`type ${TYPE_META[before.type].label} → ${TYPE_META[after.type].label}`);
  if (before.title !== after.title) out.push(`name "${before.title}" → "${after.title}"`);
  if (before.spendPer !== after.spendPer || before.pointsPer !== after.pointsPer)
    out.push(`earn $${before.spendPer}=${before.pointsPer} → $${after.spendPer}=${after.pointsPer}`);
  if (before.pointsPerVisit !== after.pointsPerVisit)
    out.push(`points a visit ${before.pointsPerVisit} → ${after.pointsPerVisit}`);
  if (JSON.stringify(before.stages) !== JSON.stringify(after.stages)) out.push("reward stages changed");
  if (JSON.stringify(before.terms) !== JSON.stringify(after.terms)) out.push("terms changed");
  if (JSON.stringify(before.theme) !== JSON.stringify(after.theme)) out.push("look changed");
  if (JSON.stringify(before.channels) !== JSON.stringify(after.channels))
    out.push("message channels changed");
  if (pointValueOf(before) !== pointValueOf(after))
    out.push(`point value $${pointValueOf(before)} → $${pointValueOf(after)}`);
  return out.length ? out.join(" · ") : "No changes to the rules";
}

/** keeps a draft without touching how bills earn today */
export function saveDraft(d: ErpData, u: User, p: LoyaltyProgram): string | void {
  if (!can(u, "loyalty.design") && !can(u, "loyalty.live")) return "You can't change the loyalty programme";
  const s = ctl(d);
  const draft = { ...structuredClone(p), active: false };
  if (s.program?.active) s.programDraft = draft;
  else s.program = draft;
  if (s.programRequest && s.programRequest.byId === u.id) s.programRequest.program = draft;
  logAudit(d, u, "Loyalty", "Saved loyalty draft", p.title);
}

/** marketing: hand the draft to the Owner */
export function requestApproval(d: ErpData, u: User, p: LoyaltyProgram): string | void {
  if (!can(u, "loyalty.design")) return "You can't design loyalty programmes";
  const s = ctl(d);
  const summary = changeSummary(s.program?.active ? s.program : undefined, p);
  s.programRequest = {
    program: { ...structuredClone(p), active: false },
    by: u.name,
    byId: u.id,
    on: now(),
    summary,
  };
  logAudit(d, u, "Loyalty", "Sent loyalty programme for approval", p.title, summary);
}

function record(
  d: ErpData,
  u: User,
  p: LoyaltyProgram,
  action: ProgramVersion["action"],
  by: string,
  summary: string,
) {
  const s = ctl(d);
  s.programHistory = [
    { id: sid(), at: now(), action, by, approvedBy: u.name, summary, program: structuredClone(p) },
    ...(s.programHistory ?? []),
  ].slice(0, 50);
}

/** Owner: put a programme live (their own design, or the waiting request) */
export function goLive(d: ErpData, u: User, p: LoyaltyProgram): string | void {
  if (!can(u, "loyalty.live")) return "Only the Owner can put a loyalty programme live";
  const s = ctl(d);
  const req = s.programRequest;
  const summary = changeSummary(s.program?.active ? s.program : undefined, p);
  activateProgram(d, p, u.name);
  record(d, u, p, "live", req?.by ?? u.name, summary);
  logAudit(
    d,
    u,
    "Loyalty",
    req ? `Approved loyalty programme from ${req.by}` : "Put loyalty programme live",
    p.title,
    summary,
  );
  delete s.programRequest;
  delete s.programDraft;
}

/** Owner: send the request back */
export function rejectRequest(d: ErpData, u: User, reason: string): string | void {
  if (!can(u, "loyalty.live")) return "Only the Owner can approve loyalty changes";
  const s = ctl(d);
  const req = s.programRequest;
  if (!req) return "Nothing is waiting";
  s.programDraft = req.program;
  delete s.programRequest;
  logAudit(d, u, "Loyalty", `Sent loyalty changes back to ${req.by}`, req.program.title, reason || undefined);
}

export function pauseLive(d: ErpData, u: User): string | void {
  if (!can(u, "loyalty.live")) return "Only the Owner can pause the loyalty programme";
  const p = ctl(d).program;
  if (!p?.active) return;
  pauseProgram(d);
  record(d, u, p, "paused", u.name, "Paused: bills earn by the standard points rules");
  logAudit(d, u, "Loyalty", "Paused loyalty programme", p.title);
}


/** what the programme costs: rewards given and the dollar value customers still hold */
export function pointsCost(d: ErpData, today = new Date()) {
  const L = loyaltyOf(d);
  const value = L.settings.pointValue || 0;
  const month = today.toISOString().slice(0, 7);
  const thisMonth = L.txns.filter((t) => t.date.startsWith(month));
  const given = thisMonth.filter((t) => t.points > 0).reduce((s, t) => s + t.points, 0);
  const used = Math.abs(thisMonth.filter((t) => t.kind === "redeem").reduce((s, t) => s + t.points, 0));
  const byHand = thisMonth
    .filter((t) => t.kind === "adjust" && t.by)
    .reduce((s, t) => s + Math.abs(t.points), 0);
  const held = L.txns.reduce((s, t) => s + t.points, 0);
  return {
    pointsName: L.settings.pointsName || "points",
    given,
    givenValue: Math.round(given * value * 100) / 100,
    used,
    usedValue: Math.round(used * value * 100) / 100,
    byHand,
    held,
    liability: Math.round(held * value * 100) / 100,
  };
}
