"use client";

// What the loyalty programme costs: rewards given this month and what customers still hold.

import Link from "next/link";
import { Gift } from "lucide-react";
import { useStore } from "@/lib/store";
import { pointsCost, programRequest } from "@/lib/erp/loyaltyControl";
import { can } from "@/lib/perms";
import { Card } from "@/components/ui";
import { fmtMoney, fmtNum } from "@/lib/utils";

export default function LoyaltyCostCard() {
  const { data } = useStore();
  const c = pointsCost(data);
  const cells = [
    {
      label: "Rewards given this month",
      value: fmtMoney(c.givenValue),
      hint: `${fmtNum(c.given)} ${c.pointsName}`,
    },
    {
      label: "Used at the till this month",
      value: fmtMoney(c.usedValue),
      hint: `${fmtNum(c.used)} ${c.pointsName}`,
    },
    { label: "Given by hand this month", value: fmtNum(c.byHand), hint: c.pointsName },
    { label: "Customers still hold", value: fmtMoney(c.liability), hint: "Owed if all were used" },
  ];
  return (
    <Card
      title="Loyalty cost"
      subtitle="What rewards cost the business"
      action={
        <Link href="/admin/loyalty" className="text-sm font-medium text-teal-700 hover:underline">
          <Gift size={14} className="mr-1 inline" />
          Loyalty
        </Link>
      }
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cells.map((x) => (
          <div key={x.label} className="rounded-xl bg-slate-50 px-3 py-2.5">
            <p className="text-xs text-slate-500">{x.label}</p>
            <p className="text-lg font-semibold text-slate-900">{x.value}</p>
            <p className="text-xs text-slate-500">{x.hint}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** a strip for the Owner when Marketing has sent loyalty changes for approval */
export function LoyaltyRequestNotice() {
  const { data, user } = useStore();
  const req = programRequest(data);
  if (!req || !can(user, "loyalty.live")) return null;
  return (
    <Link
      href="/admin/loyalty/program"
      className="block rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200"
    >
      <b>{req.by}</b> sent loyalty programme changes for your approval. Review →
    </Link>
  );
}
