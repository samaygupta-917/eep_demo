"use client";

import { can, canAny } from "@/lib/perms";
import ProgramGovernance from "@/components/loyalty/ProgramGovernance";
import {
  goLive as goLiveCtl,
  pauseLive,
  programRequest,
  programToEdit,
  requestApproval,
  saveDraft as saveDraftCtl,
} from "@/lib/erp/loyaltyControl";

// Loyalty programme builder: choose the type, design it next to a live preview of the customer's card,
// check what's left to customise, then go live with SMS, WhatsApp and email messages.

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgePercent,
  Check,
  CheckCircle2,
  Coins,
  Footprints,
  Gift,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  MessageSquare,
  Paintbrush,
  PartyPopper,
  Settings2,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import {
  BANNERS,
  MODE_META,
  TYPE_META,
  defaultStages,
  newProgram,
  pointValueOf,
  sectionsFor,
  stageErrors,
  termsText,
  type CashbackMode,
  type LoyaltyProgram,
  type ProgramType,
  type Section,
} from "@/lib/erp/loyaltyProgram";
import { loyaltyOf } from "@/lib/erp/loyalty";
import { NoAccess, OnTop } from "@/components/ui";
import ProgramCard, { bannerStyle, ruleLine } from "@/components/loyalty/ProgramCard";

type Step = "choose" | "build" | "activate" | "live";
type Panel = Section | "redeem";

const PANEL_META: Record<Section, { label: string; icon: typeof Paintbrush }> = {
  theme: { label: "Theme", icon: Paintbrush },
  title: { label: "Title", icon: Type },
  points: { label: "Points", icon: Coins },
  reward: { label: "Reward", icon: Gift },
  terms: { label: "Terms", icon: Settings2 },
};
const SECTION_LABEL: Record<Section, string> = {
  theme: "Look",
  title: "Name & wording",
  points: "Earning",
  reward: "Rewards",
  terms: "Rules & terms",
};
const STEPS: { step: Step; label: string }[] = [
  { step: "choose", label: "Pick a type" },
  { step: "build", label: "Design" },
  { step: "activate", label: "Review & launch" },
];
/** one worked example per type, shown on the type picker */
const TYPE_EXAMPLE: Record<ProgramType, string> = {
  points: "Spend $1 → earn 1 point. Collect 500 points → $10 off.",
  visits: "Every visit counts. 10th visit → a free reward.",
  cashback: "Pay $100 → $5 back to spend on the next bill.",
};
const TYPE_ICON: Record<ProgramType, typeof Coins> = {
  cashback: BadgePercent,
  points: Coins,
  visits: Footprints,
};

/** shrinks an uploaded picture so it fits in the browser's saved data */
function readImage(file: File, max: number): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onerror = () => rej(new Error("Could not read the file"));
    r.onload = () => {
      const img = new window.Image();
      img.onerror = () => rej(new Error("That file isn't a picture"));
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(r.result);
    };
    r.readAsDataURL(file);
  });
}

export default function LoyaltyProgramPage() {
  const { data, user, run } = useStore();
  const saved = loyaltyOf(data).settings.program;
  const firm = data.settings.firmName;
  const [step, setStep] = useState<Step>(programToEdit(data) ? "build" : "choose");
  const [p, setP] = useState<LoyaltyProgram>(() => {
    const start = programToEdit(data);
    return start ? structuredClone(start) : newProgram("points", firm);
  });
  // design = draft and send for approval; live = put live, pause, approve
  const canLive = can(user, "loyalty.live");
  const request = programRequest(data);
  const [panel, setPanel] = useState<Panel>("theme");
  const [stage, setStage] = useState<string | null>(null);
  const [checklist, setChecklist] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const errors = useMemo(() => stageErrors(p), [p]);
  const members = loyaltyOf(data).members.length;
  if (!canAny(user, ["loyalty.design", "loyalty.live"])) return <NoAccess />;

  // any change counts the open section as customised
  const set = (patch: Partial<LoyaltyProgram>) =>
    setP((x) => {
      const sec: Section = panel === "redeem" ? "title" : panel;
      return { ...x, ...patch, touched: x.touched.includes(sec) ? x.touched : [...x.touched, sec] };
    });
  const open = (s: Panel) => {
    setPanel(s);
    const sec: Section = s === "redeem" ? "title" : s;
    setP((x) => (x.touched.includes(sec) ? x : { ...x, touched: [...x.touched, sec] }));
  };
  const say = (m: string) => {
    setToast(m);
    setTimeout(() => setToast((t) => (t === m ? null : t)), 4000);
  };

  const choose = (type: ProgramType) => {
    const fresh = newProgram(type, firm, "basic");
    // keep the look if they already designed one
    setP(
      saved
        ? { ...fresh, theme: saved.theme, howToRedeem: saved.howToRedeem, channels: saved.channels }
        : fresh,
    );
    setPanel("theme");
  };
  const setMode = (m: CashbackMode) =>
    setP((x) => ({ ...x, cashbackMode: m, stages: defaultStages("cashback", m) }));

  const addStage = () => {
    setP((x) => {
      const last = x.stages.at(-1);
      const id = Math.random().toString(36).slice(2, 9);
      let st;
      if (x.type === "cashback") {
        const from = last ? (last.to ?? last.from) + (last.to ? 0.01 : 500) : 0;
        if (last && (last.to === null || last.to === undefined)) last.to = Math.round(from - 0.01);
        st = {
          id,
          from: Math.round(from * 100) / 100,
          to: null,
          value: (last?.value ?? 2) + 2,
          label: x.cashbackMode === "lifetime" ? "Platinum" : "",
        };
      } else {
        const from = last ? Math.round(last.from * 1.6) : x.type === "visits" ? 3 : 500;
        const value = last ? Math.round(last.value * 1.7) : 20;
        st = { id, from, to: null, value, label: `Get $${value} off your bill` };
      }
      setStage(id);
      return { ...x, stages: [...x.stages.map((s) => ({ ...s })), st] };
    });
    open("reward");
  };
  const patchStage = (id: string, patch: Partial<LoyaltyProgram["stages"][number]>) =>
    setP((x) => ({ ...x, stages: x.stages.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  const next = () => {
    if (step === "choose") return setStep("build");
    if (step === "build") {
      const bad = Object.entries(errors)[0];
      if (bad) {
        const i = p.stages.findIndex((s) => s.id === bad[0]);
        setStage(bad[0]);
        open("reward");
        return say(`Stage ${i + 1}: ${bad[1]}`);
      }
      if (!p.title.trim()) {
        open("title");
        return say("Give the programme a name");
      }
      if (sectionsFor(p).some((s) => !p.touched.includes(s))) return setChecklist(true);
      return setStep("activate");
    }
  };

  const showFlash = (m: string) => {
    setFlash(m);
    setTimeout(() => setFlash((f) => (f === m ? null : f)), 4000);
  };
  const goLive = () => {
    if (!canLive) {
      // marketing: the Owner approves before customers see it
      run((d) => requestApproval(d, user!, p));
      setStep("build");
      return showFlash(
        "Sent to the Admin for approval. Bills keep earning by the current rules until it's approved.",
      );
    }
    if (run((d) => goLiveCtl(d, user!, p))) return;
    setP((x) => ({ ...x, active: true }));
    setStep("live");
  };
  const saveDraft = () => {
    run((d) => saveDraftCtl(d, user!, p));
    showFlash("Draft saved. Bills keep earning by the current rules until it goes live.");
  };

  /* ---------- header: where you are, and the steps ---------- */
  const stepIdx = step === "choose" ? 0 : step === "build" ? 1 : 2;
  const status = request ? "Waiting for approval" : saved?.active ? "Live" : "Draft";
  const bar = (
    <div className="mb-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href="/admin/loyalty"
            className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-teal-700"
          >
            <ArrowLeft size={14} /> Loyalty
          </Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold text-slate-900">
            {step === "choose" ? "Set up your loyalty programme" : p.title || "Loyalty programme"}
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${status === "Live" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : status === "Draft" ? "bg-slate-100 text-slate-600 ring-slate-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}
            >
              {status}
            </span>
          </h1>
        </div>
      </div>
      <ol className="flex flex-wrap items-center gap-2" aria-label="Steps">
        {STEPS.map((x, i) => {
          const done = i < stepIdx || step === "live";
          const here = i === stepIdx && step !== "live";
          return (
            <li key={x.step} className="flex items-center gap-2">
              <button
                type="button"
                disabled={!done}
                onClick={() => setStep(x.step)}
                className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-sm font-medium ring-1 transition ${here ? "bg-ink-900 text-white ring-ink-900" : done ? "bg-white text-slate-700 ring-slate-200 hover:ring-teal-300" : "bg-white text-slate-400 ring-slate-200"}`}
              >
                <span
                  className={`grid h-6 w-6 place-items-center rounded-full text-xs ${here ? "bg-white/15" : done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100"}`}
                >
                  {done ? <Check size={13} /> : i + 1}
                </span>
                {x.label}
              </button>
              {i < STEPS.length - 1 && <span className="hidden h-px w-6 bg-slate-300 sm:block" />}
            </li>
          );
        })}
      </ol>
    </div>
  );
  /* ---------- the buttons at the bottom ---------- */
  const actions = (
    <div className="sticky bottom-4 z-20 mt-8 mr-16 flex flex-wrap items-center gap-2 rounded-2xl bg-white/95 p-3 shadow-lg ring-1 ring-slate-200 backdrop-blur">
      {step !== "choose" && (
        <button
          type="button"
          className="btn-ghost"
          onClick={() => setStep(step === "activate" ? "build" : "choose")}
        >
          <ArrowLeft size={15} /> Back
        </button>
      )}
      <span className="hidden text-sm text-slate-500 sm:block">
        Step {stepIdx + 1} of {STEPS.length}: {STEPS[stepIdx].label}
      </span>
      <div className="ml-auto flex gap-2">
        {step === "build" && (
          <button type="button" className="btn-ghost" onClick={saveDraft}>
            Save draft
          </button>
        )}
        {(step === "choose" || step === "build") && (
          <button type="button" className="btn-primary bg-teal-600 hover:bg-teal-700" onClick={next}>
            Continue <ArrowRight size={15} />
          </button>
        )}
      </div>
    </div>
  );

  /* ---------- 1. pick the type (and, for cashback, how it works) ---------- */
  if (step === "choose")
    return (
      <div>
        {bar}
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-3" role="radiogroup" aria-label="Programme type">
            {(["points", "visits", "cashback"] as ProgramType[]).map((t) => {
              const Icon = TYPE_ICON[t];
              const on = p.type === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => !on && choose(t)}
                  className={`flex w-full items-start gap-4 rounded-2xl p-4 text-left ring-1 transition ${on ? "bg-white shadow-md ring-2 ring-teal-500" : "bg-white/70 ring-slate-200 hover:bg-white hover:ring-slate-300"}`}
                >
                  <span
                    className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${on ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-500"}`}
                  >
                    <Icon size={22} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900">{TYPE_META[t].label}</span>
                    <span className="mt-0.5 block text-sm text-slate-500">{TYPE_META[t].blurb}</span>
                    <span className="mt-2 inline-block rounded-lg bg-slate-50 px-2.5 py-1 text-xs text-slate-700 ring-1 ring-slate-200">
                      {TYPE_EXAMPLE[t]}
                    </span>
                  </span>
                  <span
                    className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full ring-2 ${on ? "bg-teal-600 text-white ring-teal-600" : "ring-slate-300"}`}
                  >
                    {on && <Check size={12} />}
                  </span>
                </button>
              );
            })}
            {p.type === "cashback" && (
              <div className="rounded-2xl bg-teal-50/60 p-4 ring-1 ring-teal-200">
                <p className="text-sm font-semibold text-slate-900">How should cashback work?</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {(["basic", "lifetime", "order"] as CashbackMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`rounded-xl p-3 text-left text-sm ring-1 transition ${p.cashbackMode === m ? "bg-white ring-2 ring-teal-500" : "bg-white/60 ring-slate-200 hover:bg-white"}`}
                    >
                      <span className="block font-semibold text-slate-900">{MODE_META[m].label}</span>
                      <span className="mt-1 block text-xs text-slate-500">{MODE_META[m].blurb}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p className="px-1 text-xs text-slate-500">
              You can change every number, reward and colour in the next step.
            </p>
          </div>
          <div className="lg:sticky lg:top-20">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              What members see
            </p>
            <div className="pointer-events-none flex justify-center rounded-2xl bg-slate-50 py-5 ring-1 ring-slate-200">
              <ProgramCard p={p} width={290} showExtras={false} />
            </div>
          </div>
        </div>
        {actions}
      </div>
    );

  /* ---------- 4. go live ---------- */
  if (step === "activate" || step === "live") {
    const msg =
      p.type === "cashback"
        ? `Hi Owen! Welcome to ${p.title}. You've earned $6.45 cashback on today's bill. Use it on your next visit.`
        : p.type === "visits"
          ? `Hi Owen! Thanks for visiting. You now have 2 visits at ${p.title}. ${p.stages[0] ? `${p.stages[0].from - 2} more for: ${p.stages[0].label}` : ""}`
          : `Hi Owen! You earned 129 ${p.unitName} at ${p.title}. ${p.stages[0] ? `Reach ${p.stages[0].from} for: ${p.stages[0].label}` : ""}`;
    const channels: { key: keyof LoyaltyProgram["channels"]; label: string; icon: typeof Mail }[] = [
      { key: "sms", label: "SMS", icon: MessageSquare },
      { key: "whatsapp", label: "WhatsApp", icon: MessageCircle },
      { key: "email", label: "Email", icon: Mail },
    ];
    return (
      <div>
        {bar}
        <div className="grid items-start gap-8 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:grid-cols-[minmax(0,1fr)_320px] lg:p-8">
          <div>
            {step === "live" ? (
              <>
                <PartyPopper size={40} className="text-teal-600" />
                <h1 className="mt-3 text-3xl font-bold leading-tight text-slate-900 lg:text-4xl">
                  {p.title} is live!
                </h1>
                <p className="mt-3 text-slate-600">
                  From the next bill, members earn by these rules: <b>{ruleLine(p)}</b>
                  {p.type === "cashback" && p.cashbackMode !== "basic"
                    ? ` (${MODE_META[p.cashbackMode].tab.toLowerCase()})`
                    : ""}
                  . At the till, each point is worth ${pointValueOf(p)}
                  {p.type === "cashback" ? " (1 point = 1¢ of cashback)" : ""}. All {members} members&apos;
                  balances kept their dollar value.
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <Link href="/admin/loyalty" className="btn-primary bg-teal-600 hover:bg-teal-700">
                    Back to loyalty
                  </Link>
                  <button type="button" className="btn-ghost" onClick={() => setStep("build")}>
                    Edit programme
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="text-2xl font-semibold text-slate-900">Check it, then launch</h2>
                <dl className="mt-4 divide-y divide-slate-100 rounded-2xl bg-slate-50 px-4 text-sm ring-1 ring-slate-200">
                  {[
                    ["Programme", `${p.title} · ${TYPE_META[p.type].label}`],
                    ["Members earn", ruleLine(p)],
                    [
                      "Rewards",
                      p.stages.length
                        ? p.stages
                            .map((x) =>
                              p.type === "cashback"
                                ? `${x.value}%${x.label ? ` ${x.label}` : ""}`
                                : `${x.from}: ${x.label}`,
                            )
                            .join(" · ")
                        : "None",
                    ],
                    ["Each point is worth", `$${pointValueOf(p)} at the till`],
                    ["Members today", `${members} (balances keep their dollar value)`],
                  ].map(([k, v]) => (
                    <div key={k} className="flex gap-4 py-2.5">
                      <dt className="w-36 shrink-0 text-slate-500">{k}</dt>
                      <dd className="font-medium text-slate-800">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-5 text-sm font-semibold text-slate-900">
                  Message members after every bill by
                </p>

                <div className="mt-5 grid grid-cols-3 gap-3">
                  {channels.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => set({ channels: { ...p.channels, [c.key]: !p.channels[c.key] } })}
                      className={`flex flex-col items-center gap-1.5 rounded-xl p-3 text-sm font-medium ring-1 transition ${p.channels[c.key] ? "bg-teal-50 text-teal-800 ring-teal-400" : "bg-white text-slate-500 ring-slate-200"}`}
                    >
                      <c.icon size={20} />
                      {c.label}
                      <span className="text-xs">{p.channels[c.key] ? "On" : "Off"}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-primary mt-6 w-full bg-teal-600 py-3 hover:bg-teal-700"
                  onClick={goLive}
                >
                  {!canLive
                    ? "Send to Admin for approval"
                    : saved?.active
                      ? "Update live programme"
                      : "Go live"}
                </button>
                <p className="mt-2 text-center text-xs text-slate-500">
                  Existing balances are converted so members keep the same dollar value.
                </p>
              </>
            )}
          </div>
          {/* phone */}
          <div className="flex justify-center">
            <div className="w-[270px] rounded-[2.6rem] bg-slate-900 p-2.5 shadow-2xl">
              <div className="overflow-hidden rounded-[2.1rem] bg-[#ece5dd]">
                <div className="flex items-center gap-2 bg-[#075e54] px-4 pb-2.5 pt-6 text-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.theme.logo || "/icon_orange.svg"}
                    alt=""
                    className="h-8 w-8 rounded-full bg-white object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{firm}</p>
                    <p className="text-[10px] opacity-80">Business account</p>
                  </div>
                </div>
                <div className="space-y-2 p-3">
                  <div className="overflow-hidden rounded-lg bg-white shadow-sm">
                    <div className="h-20" style={bannerStyle(p.theme.banner)} />
                    <div className="p-2.5 text-[12px] leading-snug text-slate-800">
                      <p className="font-semibold">{p.title}</p>
                      <p className="mt-1">{msg}</p>
                      <p className="mt-1.5 text-right text-[10px] text-slate-400">10:42 AM</p>
                    </div>
                    <div className="border-t border-slate-100 py-1.5 text-center text-[12px] font-medium text-sky-600">
                      View my rewards
                    </div>
                  </div>
                  <div className="ml-auto w-fit rounded-lg bg-[#dcf8c6] px-2.5 py-1.5 text-[12px] text-slate-800 shadow-sm">
                    Thank you! 🙌
                  </div>
                </div>
                <div className="h-24" />
              </div>
            </div>
          </div>
        </div>
        {step === "activate" && actions}
      </div>
    );
  }

  /* ---------- 3. build ---------- */
  const secs = sectionsFor(p);
  const sel = p.stages.find((s) => s.id === stage) ?? null;
  const selIdx = sel ? p.stages.indexOf(sel) : -1;
  const isCash = p.type === "cashback";
  const unitWord = p.type === "visits" ? "visits" : "points";

  return (
    <div>
      {bar}
      {toast && (
        <div
          className="fixed right-6 top-24 z-50 flex max-w-sm items-start gap-3 rounded-xl bg-white p-4 shadow-xl ring-1 ring-red-200"
          role="alert"
        >
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-red-600 text-xs font-bold text-white">
            !
          </span>
          <div className="text-sm">
            <p className="font-semibold text-slate-900">Check the rewards</p>
            <p className="text-slate-600">{toast}</p>
          </div>
          <button type="button" onClick={() => setToast(null)} aria-label="Close" className="text-slate-400">
            <X size={16} />
          </button>
        </div>
      )}
      {flash && (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 size={16} /> {flash}
        </p>
      )}
      <ProgramGovernance
        request={request}
        onReview={(x) => {
          setP(structuredClone(x));
          showFlash("Showing the changes sent for approval");
        }}
        onLive={() => setStep("live")}
        onRestore={(x) => {
          setP({ ...structuredClone(x), active: false });
          showFlash("Old version restored as a draft. Check it, then save or send it on.");
        }}
      />
      <p className="mb-4 text-sm text-teal-700">
        ✨ We&apos;ve set up{" "}
        {p.type === "points" ? "an amount spent" : p.type === "visits" ? "a visits" : "a cashback"} programme
        for you. Work down the list on the left, or click any part of the card.{" "}
        <button type="button" className="font-medium underline" onClick={() => setStep("choose")}>
          Change type
        </button>
        {saved?.active && canLive && (
          <>
            {" · "}
            <button
              type="button"
              className="font-medium text-red-700 underline"
              onClick={() => {
                run((d) => pauseLive(d, user!));
                setP((x) => ({ ...x, active: false }));
                setFlash("Programme paused. Bills earn by the original Maple Points rules again.");
              }}
            >
              Pause programme
            </button>
          </>
        )}
      </p>

      <div className="grid items-start gap-6 lg:grid-cols-[210px_minmax(0,1fr)] xl:grid-cols-[210px_minmax(0,1fr)_340px]">
        {/* what to set up */}
        <nav
          className="flex gap-2 overflow-x-auto lg:sticky lg:top-20 lg:flex-col"
          aria-label="Programme settings"
        >
          {secs.map((s, i) => {
            const M = PANEL_META[s];
            const on = panel === s || (s === "title" && panel === "redeem");
            const done = p.touched.includes(s);
            return (
              <button
                key={s}
                type="button"
                onClick={() => open(s)}
                className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${on ? "bg-ink-900 text-white shadow" : "text-slate-600 hover:bg-white hover:ring-1 hover:ring-slate-200"}`}
              >
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs ${on ? "bg-white/15" : done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
                >
                  {done && !on ? <Check size={13} /> : i + 1}
                </span>
                <M.icon size={15} className="shrink-0 opacity-70" />
                {SECTION_LABEL[s]}
              </button>
            );
          })}
        </nav>

        {/* the settings for the chosen part */}
        <div className="card min-w-0 p-0">
          <div className="p-5">
            {panel === "theme" && <ThemePanel p={p} set={set} />}

            {(panel === "title" || panel === "redeem") && (
              <div className="space-y-4">
                <h2 className="text-xl font-semibold text-slate-900">
                  {panel === "redeem" ? "How to redeem" : "Name & wording"}
                </h2>
                {panel === "title" && (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 focus-within:border-teal-500">
                    <input
                      aria-label="Programme name"
                      className="w-full bg-transparent text-2xl font-semibold text-slate-900 outline-none placeholder:text-slate-300"
                      value={p.title}
                      placeholder="Programme name"
                      onChange={(e) => set({ title: e.target.value })}
                      maxLength={40}
                    />
                    <input
                      aria-label="Line under the name"
                      className="mt-1 w-full bg-transparent text-base text-slate-600 outline-none placeholder:text-slate-300"
                      value={p.subtitle}
                      placeholder="A short line under the name"
                      onChange={(e) => set({ subtitle: e.target.value })}
                      maxLength={60}
                    />
                    <p className="mt-2 text-xs text-slate-400">
                      Type here or straight on the card. {40 - p.title.length} letters left in the name.
                    </p>
                  </div>
                )}
                <Field
                  label={isCash ? "What customers call their cashback" : "What customers call their points"}
                >
                  <input
                    className="input"
                    value={p.unitName}
                    onChange={(e) => set({ unitName: e.target.value })}
                    maxLength={24}
                  />
                </Field>
                <Field label="How to redeem (shown under the card)">
                  <textarea
                    className="input min-h-20"
                    value={p.howToRedeem}
                    onChange={(e) => set({ howToRedeem: e.target.value })}
                  />
                </Field>
              </div>
            )}

            {panel === "points" && !isCash && (
              <div className="space-y-4">
                <h2 className="text-xl font-semibold text-slate-900">How many points can customers earn?</h2>
                {p.type === "points" ? (
                  <>
                    <Field label="Every time a customer spends">
                      <Money value={p.spendPer} onChange={(v) => set({ spendPer: Math.max(0.01, v) })} />
                    </Field>
                    <Field label="They earn">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          className="input w-28"
                          value={p.pointsPer}
                          onChange={(e) =>
                            set({ pointsPer: Math.max(1, Math.round(Number(e.target.value) || 1)) })
                          }
                        />
                        <span className="text-sm text-slate-600">points</span>
                      </div>
                    </Field>
                  </>
                ) : (
                  <Field label="Points for every visit">
                    <input
                      type="number"
                      min={1}
                      className="input w-28"
                      value={p.pointsPerVisit}
                      onChange={(e) =>
                        set({ pointsPerVisit: Math.max(1, Math.round(Number(e.target.value) || 1)) })
                      }
                    />
                  </Field>
                )}
                <p className="rounded-xl bg-violet-50 px-4 py-3 text-sm text-violet-900 ring-1 ring-violet-200">
                  Customers earn <b>{ruleLine(p).replace(" = ", " → ")}</b>. Points are given on what&apos;s
                  paid after rewards are used.
                </p>
              </div>
            )}

            {panel === "reward" && (
              <div className="space-y-4">
                <h2 className="text-xl font-semibold text-slate-900">
                  {isCash && p.cashbackMode === "basic"
                    ? "Cashback"
                    : sel
                      ? `Configure stage ${selIdx + 1}`
                      : "Reward stages"}
                </h2>
                {isCash && (
                  <div className="flex flex-wrap gap-2">
                    {(["basic", "lifetime", "order"] as CashbackMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setMode(m);
                          setStage(null);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ${p.cashbackMode === m ? "bg-teal-600 text-white ring-teal-600" : "bg-white text-slate-600 ring-slate-200"}`}
                      >
                        {MODE_META[m].tab}
                      </button>
                    ))}
                  </div>
                )}
                {isCash && p.cashbackMode === "basic" ? (
                  <Field label="Customer earns back on every bill">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0.5}
                        max={50}
                        step={0.5}
                        className="input w-28"
                        value={p.basicPct}
                        onChange={(e) =>
                          set({ basicPct: Math.min(50, Math.max(0, Number(e.target.value) || 0)) })
                        }
                      />
                      <span className="text-sm text-slate-600">% cashback</span>
                    </div>
                  </Field>
                ) : (
                  <>
                    {!sel && (
                      <p className="text-sm text-slate-500">
                        Click a stage on the card, or one below, to change it.
                      </p>
                    )}
                    <div className="space-y-2">
                      {p.stages.map((s, i) => (
                        <div
                          key={s.id}
                          className={`rounded-xl p-3 ring-1 ${s.id === stage ? "bg-teal-50/50 ring-teal-400" : "ring-slate-200"}`}
                        >
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              className="text-sm font-semibold text-slate-900"
                              onClick={() => setStage(s.id === stage ? null : s.id)}
                            >
                              Stage {i + 1}
                              {isCash
                                ? ` · ${s.to ? `$${s.from}-$${s.to}` : `$${s.from}+`} · ${s.value}%`
                                : ` · ${s.from} ${unitWord} · $${s.value} off`}
                            </button>
                            <button
                              type="button"
                              className="text-slate-400 hover:text-red-600 disabled:opacity-30"
                              aria-label={`Delete stage ${i + 1}`}
                              disabled={p.stages.length <= 1}
                              onClick={() =>
                                setP((x) => ({ ...x, stages: x.stages.filter((y) => y.id !== s.id) }))
                              }
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                          {errors[s.id] && <p className="mt-1 text-xs text-red-700">⚠ {errors[s.id]}</p>}
                          {s.id === stage && (
                            <div className="mt-3 space-y-3">
                              {isCash ? (
                                <>
                                  <Field
                                    label={
                                      p.cashbackMode === "lifetime" ? "Customer's total spend" : "Bill value"
                                    }
                                  >
                                    <div className="flex items-center gap-2">
                                      <Money value={s.from} onChange={(v) => patchStage(s.id, { from: v })} />
                                      <span className="text-slate-400">-</span>
                                      <Money
                                        value={s.to ?? ""}
                                        placeholder="and up"
                                        onChange={(v) => patchStage(s.id, { to: v || null })}
                                      />
                                    </div>
                                  </Field>
                                  <Field label="Customer earns">
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="number"
                                        min={0.5}
                                        max={50}
                                        step={0.5}
                                        className="input w-24"
                                        value={s.value}
                                        onChange={(e) =>
                                          patchStage(s.id, { value: Number(e.target.value) || 0 })
                                        }
                                      />
                                      <span className="text-sm text-slate-600">% cashback</span>
                                    </div>
                                  </Field>
                                  {p.cashbackMode === "lifetime" && (
                                    <Field label="Level name">
                                      <input
                                        className="input"
                                        value={s.label}
                                        onChange={(e) => patchStage(s.id, { label: e.target.value })}
                                        placeholder="e.g. Silver"
                                      />
                                    </Field>
                                  )}
                                </>
                              ) : (
                                <>
                                  <Field label={`${p.type === "visits" ? "Visits" : "Points"} needed`}>
                                    <input
                                      type="number"
                                      min={1}
                                      className="input w-32"
                                      value={s.from}
                                      onChange={(e) =>
                                        patchStage(s.id, { from: Math.round(Number(e.target.value) || 0) })
                                      }
                                    />
                                  </Field>
                                  <Field label="Reward worth">
                                    <Money value={s.value} onChange={(v) => patchStage(s.id, { value: v })} />
                                  </Field>
                                  <Field label="What the customer sees">
                                    <input
                                      className="input"
                                      value={s.label}
                                      onChange={(e) => patchStage(s.id, { label: e.target.value })}
                                    />
                                  </Field>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    <button type="button" className="btn-ghost w-full" onClick={addStage}>
                      + Add reward stage
                    </button>
                    {!isCash && p.stages[0] && (
                      <p className="text-xs text-slate-500">
                        At the till each point is worth ${pointValueOf(p)} (from stage 1: ${p.stages[0].value}{" "}
                        for {p.stages[0].from} {unitWord}). Members can use rewards once they reach stage 1.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {panel === "terms" && (
              <div className="space-y-3">
                <h2 className="text-xl font-semibold text-slate-900">Terms</h2>
                <Toggle
                  label="Minimum bill for using rewards"
                  on={p.terms.minBillToRedeem !== null}
                  set={(on) => set({ terms: { ...p.terms, minBillToRedeem: on ? 25 : null } })}
                >
                  <Money
                    value={p.terms.minBillToRedeem ?? 0}
                    onChange={(v) => set({ terms: { ...p.terms, minBillToRedeem: v } })}
                  />
                </Toggle>
                <Toggle
                  label="Minimum bill to earn rewards"
                  on={p.terms.minBillToEarn !== null}
                  set={(on) => set({ terms: { ...p.terms, minBillToEarn: on ? 10 : null } })}
                >
                  <Money
                    value={p.terms.minBillToEarn ?? 0}
                    onChange={(v) => set({ terms: { ...p.terms, minBillToEarn: v } })}
                  />
                </Toggle>
                <Toggle
                  label="No rewards on bills with a manual discount"
                  on={p.terms.excludeDiscounted}
                  set={(on) => set({ terms: { ...p.terms, excludeDiscounted: on } })}
                />
                <Toggle
                  label="Most a customer can earn on one bill"
                  on={p.terms.maxRewardPerBill !== null}
                  set={(on) => set({ terms: { ...p.terms, maxRewardPerBill: on ? 25 : null } })}
                >
                  <Money
                    value={p.terms.maxRewardPerBill ?? 0}
                    onChange={(v) => set({ terms: { ...p.terms, maxRewardPerBill: v } })}
                  />
                </Toggle>
                <Toggle
                  label="Limit rewards to part of the bill"
                  on={p.terms.maxRedeemPct !== null}
                  set={(on) => set({ terms: { ...p.terms, maxRedeemPct: on ? 50 : null } })}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      className="input w-24"
                      value={p.terms.maxRedeemPct ?? 100}
                      onChange={(e) =>
                        set({
                          terms: {
                            ...p.terms,
                            maxRedeemPct: Math.min(100, Math.max(1, Number(e.target.value) || 1)),
                          },
                        })
                      }
                    />
                    <span className="text-sm text-slate-600">% of the bill</span>
                  </div>
                </Toggle>
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Terms &amp; conditions</p>
                      <p className="text-xs text-slate-500">
                        Write them the way customers should read them. This text goes on the card as it is.
                      </p>
                    </div>
                    {p.terms.text !== undefined && (
                      <button
                        type="button"
                        className="shrink-0 text-xs font-medium text-teal-700 hover:underline"
                        onClick={() => set({ terms: { ...p.terms, text: undefined } })}
                      >
                        Rewrite from the rules
                      </button>
                    )}
                  </div>
                  <textarea
                    aria-label="Terms and conditions"
                    className="min-h-56 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 font-[inherit] text-sm leading-relaxed text-slate-800 outline-none focus:border-teal-500"
                    value={termsText(p)}
                    onChange={(e) => set({ terms: { ...p.terms, text: e.target.value } })}
                  />
                  {p.terms.text === undefined && (
                    <p className="text-xs text-slate-400">
                      Written from the rules above until you change it.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* live preview: click any part of the card to jump to it */}
        <div className="xl:sticky xl:top-20">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            What members see
          </p>
          <div className="flex justify-center rounded-2xl bg-slate-50 py-5 ring-1 ring-slate-200">
            <ProgramCard
              p={p}
              width={300}
              edit={open}
              onText={set}
              active={panel}
              selectedStage={panel === "reward" ? stage : null}
              onStage={(id) => {
                setStage(id);
                open("reward");
              }}
              onAddStage={addStage}
            />
          </div>
        </div>
      </div>

      {actions}

      {/* still to customise */}
      {checklist && (
        <OnTop>
          <div
            className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <p className="text-lg font-semibold leading-snug text-slate-900">
                  You still have a few more things to customise in your loyalty
                </p>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setChecklist(false)}
                  className="text-slate-400"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="mt-4 space-y-2">
                {secs.map((s) => {
                  const done = p.touched.includes(s);
                  const M = PANEL_META[s];
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setChecklist(false);
                        open(s);
                      }}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${done ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900"}`}
                    >
                      <M.icon size={16} />
                      <span className="flex-1 text-left">{M.label}</span>
                      {done ? (
                        <Check size={16} className="text-emerald-600" />
                      ) : (
                        <X size={16} className="text-red-600" />
                      )}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn-primary mt-4 w-full bg-teal-600 hover:bg-teal-700"
                onClick={() => {
                  setChecklist(false);
                  open(secs.find((s) => !p.touched.includes(s)) ?? "theme");
                }}
              >
                Edit loyalty
              </button>
              <button
                type="button"
                className="btn-ghost mt-2 w-full"
                onClick={() => {
                  setChecklist(false);
                  setStep("activate");
                }}
              >
                Proceed anyway
              </button>
            </div>
          </div>
        </OnTop>
      )}
    </div>
  );
}

/* ---------- pieces ---------- */

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function Money({
  value,
  onChange,
  placeholder,
}: {
  value: number | "";
  onChange: (v: number) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative w-32">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
        $
      </span>
      <input
        inputMode="decimal"
        className="input pl-6 tabular-nums"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(Number(e.target.value.replace(/[^\d.]/g, "")) || 0)}
      />
    </div>
  );
}

function Toggle({
  label,
  on,
  set,
  children,
}: {
  label: string;
  on: boolean;
  set: (on: boolean) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl p-3 ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-800">{label}</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          onClick={() => set(!on)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-teal-600" : "bg-slate-300"}`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`}
          />
        </button>
      </div>
      {on && children && <div className="mt-3">{children}</div>}
    </div>
  );
}

function ThemePanel({ p, set }: { p: LoyaltyProgram; set: (x: Partial<LoyaltyProgram>) => void }) {
  const logoIn = useRef<HTMLInputElement>(null);
  const bannerIn = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const t = p.theme;
  const setT = (x: Partial<LoyaltyProgram["theme"]>) => set({ theme: { ...t, ...x } });
  const upload = async (f: File | undefined, kind: "logo" | "banner") => {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) return setErr("Pick a picture under 10 MB");
    try {
      const url = await readImage(f, kind === "logo" ? 256 : 900);
      setErr(null);
      if (kind === "logo") setT({ logo: url });
      else setT({ banner: url, uploads: [url, ...t.uploads.filter((u) => u !== url)].slice(0, 6) });
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-slate-900">Edit theme</h2>
      <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
        <p className="font-medium text-slate-900">Logo</p>
        <p className="text-xs text-slate-500">
          A square picture works best (JPG or PNG). Without one, the company logo is used.
        </p>
        <div className="mt-3 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={t.logo || "/icon_orange.svg"}
            alt=""
            className="h-12 w-12 rounded-full bg-white object-cover ring-1 ring-slate-200"
          />
          <button type="button" className="btn-ghost flex-1" onClick={() => logoIn.current?.click()}>
            <Upload size={15} /> Upload your logo
          </button>
          {t.logo && (
            <button
              type="button"
              className="text-xs text-slate-500 underline"
              onClick={() => setT({ logo: "" })}
            >
              Use company logo
            </button>
          )}
        </div>
        <input
          ref={logoIn}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => upload(e.target.files?.[0], "logo")}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            ["color", "Theme colour"],
            ["textColor", "Text colour"],
          ] as const
        ).map(([k, label]) => (
          <label
            key={k}
            className="flex items-center justify-between rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70"
          >
            <span className="text-sm font-medium text-slate-800">{label}</span>
            <input
              type="color"
              value={t[k]}
              onChange={(e) => setT({ [k]: e.target.value })}
              className="h-8 w-8 cursor-pointer rounded-full border-0 bg-transparent p-0"
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          ["#2b2340", "#ffffff"],
          ["#9d174d", "#ffffff"],
          ["#065f46", "#ffffff"],
          ["#1e3a8a", "#ffffff"],
          ["#fff7ed", "#7c2d12"],
          ["#ffffff", "#0f172a"],
        ].map(([bg, fg]) => (
          <button
            key={bg}
            type="button"
            aria-label={`Colours ${bg}`}
            onClick={() => setT({ color: bg, textColor: fg })}
            className={`h-8 w-8 rounded-full ring-2 ${t.color === bg ? "ring-teal-500" : "ring-slate-200"}`}
            style={{ background: bg }}
          >
            <span className="text-[10px] font-bold" style={{ color: fg }}>
              Aa
            </span>
          </button>
        ))}
      </div>
      <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
        <p className="font-medium text-slate-900">Banner</p>
        <p className="text-xs text-slate-500">
          Pick a style or upload your own picture (a wide photo of the store or products works well).
        </p>
        <button type="button" className="btn-ghost mt-3 w-full" onClick={() => bannerIn.current?.click()}>
          <ImageIcon size={15} /> Upload your own
        </button>
        <input
          ref={bannerIn}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => upload(e.target.files?.[0], "banner")}
        />
        {err && <p className="mt-2 text-xs text-red-700">{err}</p>}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[...t.uploads, ...Object.keys(BANNERS)].map((b) => (
            <button
              key={b.slice(0, 60)}
              type="button"
              onClick={() => setT({ banner: b })}
              aria-label={BANNERS[b]?.label ?? "Your picture"}
              className={`relative h-16 overflow-hidden rounded-lg ring-2 ${t.banner === b ? "ring-teal-500" : "ring-transparent"}`}
              style={bannerStyle(b)}
            >
              {t.banner === b && (
                <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-white text-teal-600">
                  <Check size={12} />
                </span>
              )}
              <span className="absolute bottom-1 left-1.5 text-[10px] font-semibold text-white drop-shadow">
                {BANNERS[b]?.label ?? "Yours"}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
