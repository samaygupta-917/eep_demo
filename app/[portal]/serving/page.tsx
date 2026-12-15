"use client";

// Customer being served: a counter screen. Key in the customer's phone number (or tap the keypad), see who they
// are and what they like, enter the bill, and their points are added. New customers join in the same place.

import { useMemo, useRef, useState } from "react";
import {
  Cake,
  CheckCircle2,
  Delete,
  Frown,
  Heart,
  MessageSquareHeart,
  Phone,
  Receipt,
  RotateCcw,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { isHeadOffice } from "@/lib/perms";
import {
  TIER_TONE,
  addBillPoints,
  celebrations,
  loyaltyOf,
  loyaltySettings,
  memberStats,
  phoneKey,
  pointsForBill,
  pointsLabel,
  saveMember,
} from "@/lib/erp/loyalty";
import { SEGMENTS, customerRows, engageOf, referralCode, setMemberTags } from "@/lib/erp/engage";
import TagPicker from "@/components/loyalty/TagPicker";
import { NoAccess, PageHeader } from "@/components/ui";
import { fmtDate, fmtMoney, fmtNum } from "@/lib/utils";

const pretty = (p: string) => {
  const k = phoneKey(p);
  return k.length === 10 ? `(${k.slice(0, 3)}) ${k.slice(3, 6)}-${k.slice(6)}` : p;
};
const todayIso = () => new Date().toLocaleDateString("en-CA");
const initials = (n: string) =>
  n
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

interface Done {
  id: string;
  name: string;
  isNew: boolean;
  welcome: number;
  points: number;
  balance: number;
  invoiceNo: string;
  amount: number;
  optIn: boolean;
}

const BLANK = {
  name: "",
  email: "",
  birthday: "",
  anniversary: "",
  gender: "" as "" | "Female" | "Male" | "Not specified",
  tags: [] as string[],
  invoiceNo: "",
  amount: "",
};

export default function ServingPage() {
  const { data, user, run } = useStore();
  const P = pointsLabel(data);
  const S = loyaltySettings(data);
  const [phone, setPhone] = useState("");
  const [f, setF] = useState(BLANK);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  const digits = phoneKey(phone);
  const ready = digits.length === 10;
  const existing = useMemo(
    () => (ready ? loyaltyOf(data).members.find((m) => phoneKey(m.phone) === digits) : undefined),
    [data, digits, ready],
  );
  const st = existing ? memberStats(data, existing.id) : null;
  const row = useMemo(
    () => (existing ? customerRows(data).find((r) => r.m.id === existing.id) : undefined),
    [data, existing],
  );
  const amount = Number(f.amount) || 0;
  const preview = pointsForBill(data, existing?.id, amount).points;
  const served = useMemo(() => {
    const today = todayIso();
    const L = loyaltyOf(data);
    const byId = new Map(L.members.map((m) => [m.id, m.name]));
    return L.txns
      .filter((t) => t.kind === "earn" && t.date === today && t.by === user?.name)
      .slice(-6)
      .reverse()
      .map((t) => ({ name: byId.get(t.memberId) ?? "", points: t.points, bill: t.billNo }));
  }, [data, user]);

  // head office and the sales person (who also works the counter)
  if (!isHeadOffice(user) && user?.role !== "sales") return <NoAccess />;

  const E = engageOf(data);
  const set = <K extends keyof typeof BLANK>(k: K, v: (typeof BLANK)[K]) => setF((x) => ({ ...x, [k]: v }));
  const key = (k: string) => {
    setErr(null);
    if (k === "clear") return setPhone("");
    if (k === "back") return setPhone((p) => phoneKey(p).slice(0, -1));
    if (digits.length < 10) setPhone(digits + k);
  };
  const reset = () => {
    setPhone("");
    setF(BLANK);
    setErr(null);
    setDone(null);
    setTimeout(() => phoneRef.current?.focus(), 50);
  };
  const soon = existing ? celebrations(data, 7).filter((c) => c.member.id === existing.id && !c.wished) : [];
  const lastFb = existing ? E.feedback.find((x) => x.memberId === existing.id) : undefined;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.invoiceNo.trim()) return setErr("Enter the invoice number");
    if (!(amount > 0)) return setErr("Enter the bill amount");
    let out: Done | { error: string } = { error: "Could not save" };
    run((d) => {
      let id = existing?.id;
      let name = existing?.name ?? "";
      let optIn = existing?.optIn ?? true;
      if (!id) {
        const m = saveMember(
          d,
          {
            name: f.name,
            phone: pretty(phone),
            email: f.email,
            birthday: f.birthday,
            anniversary: f.anniversary,
            gender: f.gender || undefined,
            tags: f.tags,
          },
          user!.name,
        );
        if ("error" in m) return void (out = m);
        id = m.id;
        name = m.name;
        optIn = m.optIn;
      }
      const r = addBillPoints(d, id, f.invoiceNo, amount, user!.name);
      if ("error" in r) {
        // a new customer is only kept if the bill went through
        if (!existing) {
          const L = loyaltyOf(d);
          L.members = L.members.filter((m) => m.id !== id);
          L.txns = L.txns.filter((t) => t.memberId !== id);
        }
        return void (out = r);
      }
      out = {
        id,
        name,
        isNew: !existing,
        welcome: existing ? 0 : S.welcomeBonus,
        points: r.points,
        balance: r.balance,
        invoiceNo: f.invoiceNo.trim(),
        amount,
        optIn,
      };
    });
    if ("error" in out) return setErr(out.error);
    setErr(null);
    setDone(out);
  };

  const doneMember = done ? loyaltyOf(data).members.find((m) => m.id === done.id) : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer being served"
        subtitle={`Key in the customer's phone number, check who they are, then enter the bill to add their ${P}.`}
      />

      <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* ---------- left: the phone number ---------- */}
        <aside className="space-y-4">
          <div className="rounded-3xl bg-gradient-to-b from-ink-900 to-[#16224a] p-5 text-white shadow-lg">
            <label
              htmlFor="serve-phone"
              className="text-xs font-medium uppercase tracking-wider text-white/60"
            >
              Phone number
            </label>
            <div className="mt-2 flex items-center gap-2 rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 focus-within:ring-teal-300">
              <Phone size={18} className="text-white/50" />
              <input
                id="serve-phone"
                ref={phoneRef}
                autoFocus
                inputMode="tel"
                disabled={!!done}
                className="w-full bg-transparent text-2xl font-semibold tabular-nums tracking-wide text-white outline-none placeholder:text-white/30"
                placeholder="(416) 555-0101"
                value={ready ? pretty(phone) : phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setErr(null);
                }}
              />
            </div>
            <p className="mt-2 h-4 text-xs text-white/60">
              {ready ? (existing ? "Member found" : "Not a member yet") : `${digits.length} of 10 digits`}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"].map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={!!done}
                  onClick={() => key(k)}
                  aria-label={k === "back" ? "Delete digit" : k === "clear" ? "Clear" : k}
                  className={`grid h-12 place-items-center rounded-xl text-lg font-semibold transition active:scale-95 disabled:opacity-40 ${
                    k === "clear" || k === "back"
                      ? "bg-white/5 text-sm text-white/70 hover:bg-white/10"
                      : "bg-white/10 hover:bg-white/20"
                  }`}
                >
                  {k === "back" ? <Delete size={18} /> : k === "clear" ? "Clear" : k}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
            <p className="text-sm font-semibold text-slate-900">You served today</p>
            {served.length ? (
              <ul className="mt-2 space-y-1.5 text-sm">
                {served.map((s, i) => (
                  <li key={`${s.bill}-${i}`} className="flex items-center justify-between gap-2">
                    <span className="truncate text-slate-700">{s.name}</span>
                    <span className="shrink-0 text-xs font-medium text-emerald-700">+{fmtNum(s.points)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-slate-500">
                Nobody yet. Customers you add points for show here.
              </p>
            )}
          </div>
        </aside>

        {/* ---------- right: who they are, and the bill ---------- */}
        <section className="min-w-0">
          {done ? (
            <div className="mx-auto max-w-md" role="status">
              <div className="relative rounded-2xl bg-white px-6 pb-6 pt-8 shadow-lg ring-1 ring-slate-200">
                <div className="absolute inset-x-0 top-0 h-1.5 rounded-t-2xl bg-gradient-to-r from-teal-500 via-emerald-400 to-lime-400" />
                <div className="text-center">
                  <CheckCircle2 size={44} className="mx-auto text-emerald-500" />
                  <p className="mt-2 text-sm text-slate-500">
                    {done.isNew ? "Welcome to the programme" : "Points added"}
                  </p>
                  <h2 className="text-2xl font-semibold text-slate-900">{done.name}</h2>
                  <p className="mt-1 text-4xl font-bold tabular-nums text-emerald-600">
                    +{fmtNum(done.points + done.welcome)}
                    <span className="ml-1 text-base font-medium text-slate-500">{P}</span>
                  </p>
                </div>
                <dl className="mt-6 space-y-2 border-t border-dashed border-slate-300 pt-4 text-sm">
                  <Line k="Invoice" v={done.invoiceNo} />
                  <Line k="Bill" v={fmtMoney(done.amount)} />
                  <Line k="For this bill" v={`+${fmtNum(done.points)}`} />
                  {done.welcome > 0 && <Line k="Welcome bonus" v={`+${fmtNum(done.welcome)}`} />}
                  <Line
                    k="Balance now"
                    v={`${fmtNum(done.balance)} · worth ${fmtMoney(done.balance * S.pointValue)}`}
                    strong
                  />
                </dl>
                <div className="mt-4 space-y-1.5 border-t border-dashed border-slate-300 pt-4 text-xs text-slate-600">
                  {E.feedbackSettings.on && done.optIn && (
                    <p className="flex items-center gap-1.5">
                      <MessageSquareHeart size={14} className="text-teal-600" /> Feedback link sent by{" "}
                      {E.feedbackSettings.channels.join(" / ") || "message"}
                    </p>
                  )}
                  {doneMember && E.referralSettings.on && (
                    <p className="flex items-center gap-1.5">
                      <Sparkles size={14} className="text-amber-500" /> Their referral code:{" "}
                      <b className="text-slate-800">{referralCode(doneMember)}</b> (friends save{" "}
                      {E.referralSettings.friendPct}%)
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                autoFocus
                className="btn-primary mt-4 w-full justify-center py-3"
                onClick={reset}
              >
                <RotateCcw size={16} /> Next customer
              </button>
            </div>
          ) : !ready ? (
            <div className="grid h-full min-h-[360px] place-items-center rounded-3xl border-2 border-dashed border-slate-200 p-8 text-center">
              <div>
                <div className="mx-auto flex w-fit items-center gap-3 text-slate-400">
                  <Step n={1} label="Phone" on />
                  <span className="h-px w-8 bg-slate-200" />
                  <Step n={2} label="Check" />
                  <span className="h-px w-8 bg-slate-200" />
                  <Step n={3} label="Bill" />
                </div>
                <p className="mt-6 text-lg font-semibold text-slate-800">Who&apos;s at the counter?</p>
                <p className="mt-1 text-sm text-slate-500">
                  Key in their 10-digit phone number to find them.
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5">
              {existing && st ? (
                <div className="overflow-hidden rounded-3xl bg-white ring-1 ring-slate-200">
                  <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-teal-700 to-emerald-600 px-5 py-4 text-white">
                    <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/15 text-lg font-bold">
                      {initials(existing.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xl font-semibold">{existing.name}</p>
                      <p className="text-sm text-white/80">
                        {pretty(existing.phone)} · member since {fmtDate(existing.joinedOn)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-3xl font-bold tabular-nums">{fmtNum(st.points)}</p>
                      <p className="text-xs text-white/80">
                        {P} · worth {fmtMoney(st.points * S.pointValue)}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-4 px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`badge ring-1 ${TIER_TONE[st.tier.name] ?? TIER_TONE.Silver}`}>
                        {st.tier.name}
                      </span>
                      {row && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-medium ring-1 ${SEGMENTS[row.segment].tone}`}
                        >
                          {SEGMENTS[row.segment].label}
                        </span>
                      )}
                      <Fact k="Visits" v={String(st.visits)} />
                      <Fact k="Last" v={st.lastVisit ? fmtDate(st.lastVisit) : "-"} />
                      <Fact k="Avg bill" v={fmtMoney(st.avgBill)} />
                      {row && row.dayPref !== "-" && (
                        <Fact k="Usually" v={`${row.dayPref}s, ${row.timePref.toLowerCase()}`} />
                      )}
                    </div>
                    {st.next && (
                      <div>
                        <div className="flex justify-between text-xs text-slate-500">
                          <span>
                            {fmtMoney(st.toNext)} more this year to reach {st.next.name}
                          </span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-400"
                            style={{
                              width: `${Math.max(4, Math.min(100, (st.spend12 / st.next.minSpend) * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                    {(soon.length > 0 || (lastFb && lastFb.rating <= 2)) && (
                      <div className="space-y-1.5">
                        {soon.map((c) => (
                          <p
                            key={c.kind}
                            className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800"
                          >
                            {c.kind === "birthday" ? <Cake size={15} /> : <Heart size={15} />}
                            {c.kind === "birthday" ? "Birthday" : "Anniversary"}{" "}
                            {c.inDays === 0
                              ? "today! Wish them well."
                              : `in ${c.inDays} day${c.inDays === 1 ? "" : "s"}`}
                          </p>
                        ))}
                        {lastFb && lastFb.rating <= 2 && (
                          <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                            <Frown size={15} className="mt-0.5 shrink-0" />
                            <span>
                              Wasn&apos;t happy last time{lastFb.comment ? `: "${lastFb.comment}"` : ""}.
                              Extra care today.
                            </span>
                          </p>
                        )}
                      </div>
                    )}
                    <div>
                      <p className="label">What they like</p>
                      <TagPicker
                        value={existing.tags ?? []}
                        memberId={existing.id}
                        onChange={(t) => run((d) => void setMemberTags(d, existing.id, t))}
                        compact
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-3xl bg-white p-5 ring-1 ring-slate-200">
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 place-items-center rounded-2xl bg-amber-100 text-amber-700">
                      <UserPlus size={20} />
                    </span>
                    <div>
                      <p className="font-semibold text-slate-900">New customer · {pretty(phone)}</p>
                      <p className="text-sm text-slate-500">
                        Add their details to join
                        {S.welcomeBonus ? ` with ${S.welcomeBonus} ${P} welcome bonus` : ""}.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Field label="Name *">
                      <input
                        autoFocus
                        className="input"
                        value={f.name}
                        onChange={(e) => set("name", e.target.value)}
                        placeholder="Full name"
                      />
                    </Field>
                    <Field label="Email">
                      <input
                        type="email"
                        className="input"
                        value={f.email}
                        onChange={(e) => set("email", e.target.value)}
                        placeholder="name@example.com"
                      />
                    </Field>
                    <Field label="Birthday">
                      <input
                        type="date"
                        max={todayIso()}
                        className="input"
                        value={f.birthday}
                        onChange={(e) => set("birthday", e.target.value)}
                      />
                    </Field>
                    <Field label="Anniversary">
                      <input
                        type="date"
                        max={todayIso()}
                        className="input"
                        value={f.anniversary}
                        onChange={(e) => set("anniversary", e.target.value)}
                      />
                    </Field>
                    <Field label="Gender">
                      <select
                        className="input"
                        value={f.gender}
                        onChange={(e) => set("gender", e.target.value as typeof f.gender)}
                      >
                        <option value="">Not given</option>
                        <option>Female</option>
                        <option>Male</option>
                        <option>Not specified</option>
                      </select>
                    </Field>
                    <div className="sm:col-span-2">
                      <span className="label">What they like</span>
                      <TagPicker value={f.tags} onChange={(t) => set("tags", t)} compact />
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-3xl bg-white p-5 ring-1 ring-slate-200">
                <p className="flex items-center gap-2 font-semibold text-slate-900">
                  <Receipt size={17} className="text-slate-400" /> The bill
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field label="Invoice number *">
                    <input
                      autoFocus={!!existing}
                      className="input"
                      value={f.invoiceNo}
                      onChange={(e) => set("invoiceNo", e.target.value)}
                      placeholder="e.g. INV-10482"
                    />
                  </Field>
                  <Field label="Bill amount *">
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                        $
                      </span>
                      <input
                        inputMode="decimal"
                        className="input pl-7 tabular-nums"
                        value={f.amount}
                        onChange={(e) => set("amount", e.target.value.replace(/[^\d.]/g, ""))}
                        placeholder="0.00"
                      />
                    </div>
                  </Field>
                  <button type="submit" className="btn-primary h-[42px] px-5">
                    <CheckCircle2 size={16} />
                    {amount > 0
                      ? `Add ${fmtNum(preview + (existing ? 0 : S.welcomeBonus))} ${P}`
                      : `Add ${P}`}
                  </button>
                </div>
                {err && (
                  <p
                    className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200"
                    role="alert"
                  >
                    {err}
                  </p>
                )}
                <button
                  type="button"
                  className="mt-3 text-sm font-medium text-slate-500 hover:underline"
                  onClick={reset}
                >
                  Start over
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}

function Step({ n, label, on }: { n: number; label: string; on?: boolean }) {
  return (
    <span className="flex flex-col items-center gap-1">
      <span
        className={`grid h-9 w-9 place-items-center rounded-full text-sm font-semibold ${on ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-400"}`}
      >
        {n}
      </span>
      <span className={`text-xs ${on ? "text-teal-700" : "text-slate-400"}`}>{label}</span>
    </span>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
      <span className="text-slate-500">{k}</span> {v}
    </span>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-slate-500">{k}</dt>
      <dd className={`tabular-nums ${strong ? "font-semibold text-slate-900" : "text-slate-700"}`}>{v}</dd>
    </div>
  );
}
