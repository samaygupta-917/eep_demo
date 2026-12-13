"use client";

// Loyalty page: the programme that's live (or still a draft), with a link to the builder.

import Link from "next/link";
import { ArrowRight, Wand2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { MODE_META, TYPE_META } from "@/lib/erp/loyaltyProgram";
import { loyaltySettings } from "@/lib/erp/loyalty";
import ProgramCard, { ruleLine } from "./ProgramCard";

export default function ProgramBanner() {
  const { data } = useStore();
  const p = loyaltySettings(data).program;
  if (!p)
    return (
      <Link
        href="/admin/loyalty/program"
        className="flex items-center gap-4 rounded-2xl bg-gradient-to-r from-teal-600 to-violet-600 p-5 text-white shadow-md transition hover:shadow-lg"
      >
        <Wand2 size={28} />
        <div className="flex-1">
          <p className="text-lg font-semibold">Design your loyalty programme</p>
          <p className="text-sm text-white/85">
            Cashback, points for every dollar, or rewards for visits, with your logo, colours and reward
            stages.
          </p>
        </div>
        <ArrowRight size={20} />
      </Link>
    );
  return (
    <div className="card flex flex-wrap items-center gap-6">
      <div className="pointer-events-none h-44 overflow-hidden rounded-xl [mask-image:linear-gradient(#000_75%,transparent)]">
        <ProgramCard p={p} width={220} showExtras={false} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
          {p.title}
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${p.active ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200"}`}
          >
            {p.active ? `Live since ${p.activatedOn}` : "Draft"}
          </span>
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {TYPE_META[p.type].label}
          {p.type === "cashback" ? ` · ${MODE_META[p.cashbackMode].tab}` : ""} · {ruleLine(p)} ·{" "}
          {p.stages.length || 1} reward {p.stages.length === 1 ? "stage" : "stages"}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {p.active
            ? "Every counter bill and every bill on Customer being served earns by these rules."
            : "Not live yet: bills still earn by the original Maple Points rules."}
        </p>
      </div>
      <Link href="/admin/loyalty/program" className="btn-primary bg-teal-600 hover:bg-teal-700">
        <Wand2 size={16} /> {p.active ? "Edit programme" : "Continue designing"}
      </Link>
    </div>
  );
}
