// Asking for a permission: a head-office login that hits "No access" can ask the Owner. The request shows in
// the Owner's bell and on Users & logins, where it can be approved as asked, edited, or declined.

import type { ErpData, User } from "./types";
import { logAudit } from "./audit";
import { PERMS, ROLE_META, can, permsOf, type Perm } from "./perms";

export interface PermRequest {
  id: string;
  userId: string;
  userName: string;
  perm: Perm;
  /** the page they were trying to open (path after the portal) */
  page: string;
  note: string;
  on: string; // ISO time
  status: "pending" | "approved" | "declined";
  decidedBy?: string;
  decidedOn?: string;
  reason?: string;
}

const now = () => new Date().toISOString();
export const permRequests = (d: ErpData) => d.permRequests ?? [];
export const pendingPermRequests = (d: ErpData) => permRequests(d).filter((r) => r.status === "pending");

/** this person's latest request for one of these permissions */
export const myRequestFor = (d: ErpData, u: User, perms: Perm[]) =>
  permRequests(d).find((r) => r.userId === u.id && perms.includes(r.perm));

export function requestPermission(d: ErpData, u: User, perm: Perm, page: string, note: string): string | void {
  if (!PERMS[perm]) return "Unknown permission";
  if (can(u, perm)) return "You already have this permission";
  if (pendingPermRequests(d).some((r) => r.userId === u.id && r.perm === perm))
    return "You've already asked for this. The Owner will see it in their notifications.";
  d.permRequests ??= [];
  d.permRequests.unshift({
    id: Math.random().toString(36).slice(2, 10),
    userId: u.id,
    userName: u.name,
    perm,
    page,
    note: note.trim(),
    on: now(),
    status: "pending",
  });
  logAudit(d, u, "Users", "Asked for permission", PERMS[perm].label, note.trim() || undefined);
}

/** switches the permission on for that person (keeps everything else they have) */
export function approvePermRequest(d: ErpData, by: User, id: string): string | void {
  if (!can(by, "users")) return "Only the Owner can give permissions";
  const r = permRequests(d).find((x) => x.id === id);
  if (!r || r.status !== "pending") return "This request has already been answered";
  const u = d.users.find((x) => x.id === r.userId);
  if (!u) return "That login no longer exists";
  const def = ROLE_META[u.role].perms.includes(r.perm);
  u.permsOff = u.permsOff?.filter((p) => p !== r.perm);
  if (!u.permsOff?.length) delete u.permsOff;
  if (!def && !u.permsOn?.includes(r.perm)) u.permsOn = [...(u.permsOn ?? []), r.perm];
  Object.assign(r, { status: "approved", decidedBy: by.name, decidedOn: now() });
  logAudit(d, by, "Users", `Gave ${u.name} a permission`, PERMS[r.perm].label, "Approved their request");
}

export function declinePermRequest(d: ErpData, by: User, id: string, reason: string): string | void {
  if (!can(by, "users")) return "Only the Owner can answer permission requests";
  const r = permRequests(d).find((x) => x.id === id);
  if (!r || r.status !== "pending") return "This request has already been answered";
  Object.assign(r, { status: "declined", decidedBy: by.name, decidedOn: now(), reason: reason.trim() || undefined });
  logAudit(d, by, "Users", `Declined ${r.userName}'s request`, PERMS[r.perm].label, reason.trim() || undefined);
}

/** after the Owner edits someone by hand: their waiting requests that are now covered count as approved */
export function settleRequestsFor(d: ErpData, by: User, u: User) {
  const have = permsOf(u);
  for (const r of pendingPermRequests(d))
    if (r.userId === u.id && have.has(r.perm))
      Object.assign(r, { status: "approved", decidedBy: by.name, decidedOn: now() });
}
