"use client";

// Admin dashboard "Targets vs actual": what each section (Grocery, Bright Idea, Raw Material) spent on
// stock this month, against its monthly buying budget.

import { useMemo } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { sectionSpend } from "@/lib/erp/dashAlerts";
import { Gauge } from "./Gauge";
import { Card } from "./ui";
import { fmtDate, fmtMoney, isoDate } from "@/lib/utils";

export default function SpendGauges({ settingsHref }: { settingsHref?: string }) {
  const { data } = useStore();
  const rows = useMemo(() => sectionSpend(data), [data]);
  const now = new Date();
  const from = fmtDate(isoDate(new Date(now.getFullYear(), now.getMonth(), 1)));
  const total = rows.reduce((s, r) => s + r.spent, 0);
  const budget = rows.reduce((s, r) => s + r.budget, 0);
  return (
    <Card
      title="Targets vs actual"
      subtitle={`Stock bought ${from} - ${fmtDate(isoDate(now))}, by section, against each monthly buying budget · ${fmtMoney(total)} of ${fmtMoney(budget)} spent`}
      action={
        settingsHref && (
          <Link href={settingsHref} className="text-sm font-medium text-violet-700 hover:underline">
            Set budgets →
          </Link>
        )
      }
    >
      <div className="grid gap-8 sm:grid-cols-3">
        {rows.map((r) => (
          <Gauge
            key={r.section}
            spend
            label={`${r.label} spend`}
            value={r.spent}
            target={r.budget}
            marker={{ value: r.dueByToday, label: "budget by today" }}
            format={(n) => fmtMoney(n)}
            sub={`On course for ${fmtMoney(r.projected)} this month${r.budgetSet ? "" : " · budget = last 3 months' average"}`}
          />
        ))}
      </div>
    </Card>
  );
}
