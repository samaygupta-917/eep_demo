// The activity log: important actions, who did them and when. Only people with the "audit" permission
// (the Owner by default) can read it.

import type { ErpData, User } from "./types";
import { ROLE_META } from "./perms";

export interface AuditEntry {
  id: string;
  at: string;
  user: string;
  role: string;
  /** short verb phrase, e.g. "Approved purchase order" */
  action: string;
  /** what it was done to, e.g. "PO-3031" */
  target: string;
  detail?: string;
  area: "Buying" | "Stock" | "Selling" | "Accounts" | "Loyalty" | "Users" | "Settings";
}

export function logAudit(
  d: ErpData,
  u: Pick<User, "name" | "role"> | null | undefined,
  area: AuditEntry["area"],
  action: string,
  target: string,
  detail?: string,
) {
  d.audit ??= [];
  d.audit.unshift({
    id: Math.random().toString(36).slice(2, 10),
    at: new Date().toISOString(),
    user: u?.name ?? "System",
    role: u ? (ROLE_META[u.role]?.label ?? u.role) : "System",
    action,
    target,
    detail,
    area,
  });
  if (d.audit.length > 5000) d.audit.length = 5000;
}
