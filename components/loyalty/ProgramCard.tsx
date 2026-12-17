"use client";

// The customer-facing loyalty card: what members see on their phone. Used as the live preview in the
// builder (with "Edit" buttons beside each part) and on the Loyalty page.

import { Gift, Lock, Pencil, Plus, ShoppingCart, Zap } from "lucide-react";
import { BANNERS, termsText, type LoyaltyProgram, type Section } from "@/lib/erp/loyaltyProgram";

const money = (n: number) =>
  `$${n.toLocaleString("en-CA", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function bannerStyle(b: string): React.CSSProperties {
  if (b.startsWith("data:") || b.startsWith("/"))
    return { backgroundImage: `url(${b})`, backgroundSize: "cover", backgroundPosition: "center" };
  return { background: (BANNERS[b] ?? BANNERS.aurora).css };
}

export function ruleLine(p: LoyaltyProgram) {
  if (p.type === "points")
    return `$${p.spendPer} spent = ${p.pointsPer} point${p.pointsPer === 1 ? "" : "s"}`;
  if (p.type === "visits") return `1 visit = ${p.pointsPerVisit} point${p.pointsPerVisit === 1 ? "" : "s"}`;
  if (p.cashbackMode === "basic") return `Earn ${p.basicPct}% cashback`;
  return p.cashbackMode === "lifetime" ? "Earn more as you spend more" : "Bigger bills, bigger cashback";
}

function EditPill({ label, on, active }: { label: string; on?: () => void; active?: boolean }) {
  if (!on) return null;
  // a small pencil in the corner of each part of the card, so the card can sit in a narrow column
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        on();
      }}
      aria-label={label}
      title={label}
      className={`absolute right-1.5 top-1.5 z-10 grid h-6 w-6 place-items-center rounded-full shadow ring-1 transition ${active ? "bg-teal-600 text-white ring-teal-600" : "bg-white/90 text-slate-600 ring-slate-200 hover:bg-white hover:text-slate-900"}`}
    >
      <Pencil size={13} />
    </button>
  );
}

export default function ProgramCard({
  p,
  edit,
  active,
  selectedStage,
  onStage,
  onAddStage,
  width = 340,
  showExtras = true,
  onText,
}: {
  p: LoyaltyProgram;
  /** opens a builder section; omit for a read-only card */
  edit?: (s: Section | "redeem") => void;
  active?: Section | "redeem" | null;
  selectedStage?: string | null;
  onStage?: (id: string) => void;
  onAddStage?: () => void;
  width?: number;
  showExtras?: boolean;
  /** when given, the name and the line under it can be typed straight on the card */
  onText?: (x: { title?: string; subtitle?: string }) => void;
}) {
  const t = p.theme;
  const fg = t.textColor;
  const sub = { color: fg, opacity: 0.75 };
  const stageBox = (id: string) =>
    `rounded-xl px-3.5 py-3 text-left transition ${onStage ? "cursor-pointer" : ""} ${selectedStage === id ? "ring-2 ring-teal-400" : ""}`;

  return (
    <div style={{ width }} className="relative max-w-full">
      <div className="rounded-2xl shadow-xl ring-1 ring-black/5" style={{ background: t.color, color: fg }}>
        {/* banner and logo */}
        <div className="relative">
          <EditPill label="Edit theme" on={edit && (() => edit("theme"))} active={active === "theme"} />
          <div className="h-32 rounded-t-2xl" style={bannerStyle(t.banner)} />
          <div
            className="absolute -bottom-9 left-4 grid h-[72px] w-[72px] place-items-center overflow-hidden rounded-full bg-white shadow-md ring-4"
            style={{ ["--tw-ring-color" as string]: t.color }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={t.logo || "/icon_orange.svg"}
              alt=""
              className={t.logo ? "h-full w-full object-cover" : "h-12 w-12 rounded-xl"}
            />
          </div>
        </div>

        <div className="space-y-4 px-4 pb-5 pt-11">
          <div className="relative">
            <EditPill label="Edit title" on={edit && (() => edit("title"))} active={active === "title"} />
            {onText ? (
              <>
                <input
                  aria-label="Programme name"
                  className="w-full rounded bg-transparent pr-7 text-xl font-semibold leading-tight outline-none placeholder:opacity-50 focus:ring-2 focus:ring-teal-400/60"
                  style={{ color: fg }}
                  value={p.title}
                  placeholder="Your programme name"
                  maxLength={40}
                  onChange={(e) => onText({ title: e.target.value })}
                />
                <input
                  aria-label="Line under the name"
                  className="mt-0.5 w-full rounded bg-transparent text-sm outline-none placeholder:opacity-50 focus:ring-2 focus:ring-teal-400/60"
                  style={sub}
                  value={p.subtitle}
                  placeholder="A short line under the name"
                  maxLength={60}
                  onChange={(e) => onText({ subtitle: e.target.value })}
                />
              </>
            ) : (
              <>
                <p className="text-xl font-semibold leading-tight">{p.title || "Your programme name"}</p>
                <p className="mt-0.5 text-sm" style={sub}>
                  {p.subtitle}
                </p>
              </>
            )}
          </div>

          {p.type !== "cashback" && (
            <div className="relative">
              <EditPill
                label="Edit points"
                on={edit && (() => edit("points"))}
                active={active === "points"}
              />
              <p className="text-sm font-semibold">{ruleLine(p)}</p>
            </div>
          )}

          <div className="relative">
            <EditPill label="Edit rewards" on={edit && (() => edit("reward"))} active={active === "reward"} />
            {p.type === "cashback" && p.cashbackMode === "basic" && (
              <div className="rounded-xl bg-white/10 p-4">
                <p className="text-xs" style={sub}>
                  Earn
                </p>
                <p className="text-5xl font-bold tracking-tight">{p.basicPct}%</p>
                <p className="text-lg font-medium">Cashback</p>
                <p className="text-xs" style={sub}>
                  on any purchase amount
                </p>
              </div>
            )}

            {p.type === "cashback" && p.cashbackMode === "lifetime" && (
              <div className="space-y-2">
                {p.stages.map((s, i) => (
                  <div
                    key={s.id}
                    role={onStage ? "button" : undefined}
                    onClick={() => onStage?.(s.id)}
                    className={`${stageBox(s.id)} bg-white text-slate-900`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide">
                        <Zap size={14} className="text-amber-500" /> {s.label || `Level ${i + 1}`}
                      </p>
                      <Lock size={14} className={i === 0 ? "text-emerald-600" : "text-slate-400"} />
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                      <Gift size={13} className="text-rose-500" /> Earn{" "}
                      <b className="text-slate-900">{s.value}% cashback</b> on every purchase
                    </p>
                    <p className="mt-2 border-t border-dashed border-slate-200 pt-2 text-xs font-medium text-slate-700">
                      {s.to ? `${money(s.from)} - ${money(s.to)} total spent` : `${money(s.from)} and upward`}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {p.type === "cashback" && p.cashbackMode === "order" && (
              <div className="space-y-2">
                {p.stages.map((s) => (
                  <div
                    key={s.id}
                    role={onStage ? "button" : undefined}
                    onClick={() => onStage?.(s.id)}
                    className={`${stageBox(s.id)} bg-white text-slate-900`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-base font-semibold">
                        {s.to ? `${money(s.from)} - ${money(s.to)}` : `${money(s.from)}+`}
                      </p>
                      <span className="flex items-center gap-1 text-xs text-slate-500">
                        Bill value <ShoppingCart size={13} />
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                      <Gift size={13} className="text-rose-500" /> Earn{" "}
                      <b className="text-slate-900">{s.value}% cashback</b> on the whole bill
                    </p>
                  </div>
                ))}
              </div>
            )}

            {p.type !== "cashback" && (
              <div className="divide-y" style={{ borderColor: `${fg}22` }}>
                {p.stages.map((s) => (
                  <div
                    key={s.id}
                    role={onStage ? "button" : undefined}
                    onClick={() => onStage?.(s.id)}
                    className={`flex items-start gap-4 py-2.5 ${onStage ? "cursor-pointer rounded-lg px-1" : ""} ${selectedStage === s.id ? "bg-white/10 ring-2 ring-teal-400" : ""}`}
                    style={{ borderColor: `${fg}22` }}
                  >
                    <p className="w-24 shrink-0 text-xl font-bold tabular-nums">
                      {s.from.toLocaleString("en-CA")}
                      <span className="ml-1 text-[10px] font-semibold uppercase" style={sub}>
                        {p.type === "visits" ? "visits" : "pts"}
                      </span>
                    </p>
                    <p className="text-sm leading-snug" style={sub}>
                      {s.label || `Get ${money(s.value)} off`}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {onAddStage && !(p.type === "cashback" && p.cashbackMode === "basic") && (
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  onClick={onAddStage}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow hover:bg-teal-700"
                >
                  Add reward stage <Plus size={13} />
                </button>
              </div>
            )}
          </div>

          {showExtras && (
            <div
              className="relative rounded-xl p-3 text-xs ring-1"
              style={{ ["--tw-ring-color" as string]: `${fg}33` }}
            >
              <EditPill label="Edit terms" on={edit && (() => edit("terms"))} active={active === "terms"} />
              <p className="font-semibold">Terms &amp; Conditions</p>
              {termsText(p)
                .split("\n")
                .map((n, i) => (
                  <p key={i} style={sub} className="min-h-[1em] whitespace-pre-wrap">
                    {n}
                  </p>
                ))}
            </div>
          )}
        </div>
      </div>

      {showExtras && (
        <div className="relative mt-4 rounded-xl bg-white p-4 text-sm text-slate-700 shadow-sm ring-1 ring-slate-200">
          <EditPill
            label="Edit redemption"
            on={edit && (() => edit("redeem"))}
            active={active === "redeem"}
          />
          <p className="font-semibold text-slate-900">How to redeem?</p>
          <p className="mt-1 text-xs text-slate-600">{p.howToRedeem}</p>
        </div>
      )}
    </div>
  );
}
