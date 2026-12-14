// Demo logins for the head-office roles (Purchasing, Warehouse, Accounts, Marketing).

import type { ErpData, Role, User } from "./types";

export const DEMO_STAFF: { name: string; email: string; password: string; role: Role }[] = [
  { name: "Priya Nair", email: "purchasing@erp.com", password: "buy123", role: "purchasing" },
  { name: "Marco Rossi", email: "warehouse@erp.com", password: "stock123", role: "warehouse" },
  { name: "Linda Chen", email: "accounts@erp.com", password: "accounts123", role: "accounts" },
  { name: "Sofia Martin", email: "marketing@erp.com", password: "market123", role: "marketing" },
];

/** adds the demo head-office logins once (also to older saved data) */
export function ensureDemoStaff(d: ErpData) {
  for (const s of DEMO_STAFF) {
    if (d.users.some((u) => u.email.toLowerCase() === s.email)) continue;
    const u: User = {
      id: `u-${s.role}`,
      name: s.name,
      email: s.email,
      password: s.password,
      role: s.role,
      active: true,
      sections: ["grocery", "bright-idea", "raw-material"],
      monthlySalesTarget: 0,
      weeklyTaskTarget: 0,
    };
    d.users.push(u);
  }
}
