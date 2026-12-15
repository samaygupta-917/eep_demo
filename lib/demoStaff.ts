// Demo logins for the head-office roles (Purchasing, Warehouse, Accounts, Marketing).

import type { ErpData, Role, User } from "./types";
import { recs } from "./erp/ledger";
import { availability, isCounterCustomer, placeClientOrder } from "./erp/clientOrders";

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

/** the old "Rep" role is now "Sales person" (role "sales", demo login sales@erp.com / sales123) */
export function migrateRepToSales(d: ErpData) {
  for (const u of d.users) {
    if ((u.role as string) !== "rep") continue;
    u.role = "sales";
    if (u.email === "rep@erp.com") u.email = "sales@erp.com";
    if (u.password === "rep123") u.password = "sales123";
  }
}

/** a few client orders taken by the demo sales person, so My orders has something to show */
export function ensureSalesOrders(d: ErpData) {
  const sp = d.users.find((u) => u.role === "sales" && u.active);
  if (!sp || recs(d, "sales-invoice").some((r) => r.createdBy === sp.name)) return;
  const customers = recs(d, "customer")
    .map((c) => c.name as string)
    .filter((n) => !isCounterCustomer(n))
    .slice(0, 4);
  const stock = availability(d).filter((a) => a.free >= 20 && a.price > 0);
  customers.forEach((c, i) => {
    const lines = [stock[(i * 3) % stock.length], stock[(i * 3 + 1) % stock.length]]
      .filter(Boolean)
      .map((a, k) => ({ itemCode: a.code, qty: 2 + ((i + k) % 4) }));
    placeClientOrder(d, sp, { customer: c, lines, note: "Demo order" });
  });
}
