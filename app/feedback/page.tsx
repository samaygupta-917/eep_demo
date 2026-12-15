"use client";

// The page customers open from the feedback link (no login): how was it, and a comment.
// Opened as /feedback?m=<member id>; without a member it works as a guest form.

import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/BrandIcon";
import { useStore } from "@/lib/store";
import { RATING_FACE, RATING_LABEL, companyName, engageOf, submitFeedback } from "@/lib/erp/engage";
import { loyaltyOf, pointsLabel } from "@/lib/erp/loyalty";

export default function FeedbackForm() {
  const { data, ready, run } = useStore();
  const [memberId, setMemberId] = useState<string | undefined>();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [name, setName] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setMemberId(new URLSearchParams(window.location.search).get("m") ?? undefined);
  }, []);
  if (!ready) return null;
  const m = memberId ? loyaltyOf(data).members.find((x) => x.id === memberId) : undefined;
  const S = engageOf(data).feedbackSettings;

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-teal-50 via-white to-rose-50 p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl ring-1 ring-slate-100">
        <div className="mb-5 flex items-center gap-3">
          <BrandLogo size={40} />
          <div>
            <p className="font-semibold text-slate-900">{companyName(data)}</p>
            <p className="text-xs text-slate-500">We read every answer</p>
          </div>
        </div>
        {done ? (
          <div className="py-8 text-center">
            <p className="text-5xl">{RATING_FACE[rating - 1]}</p>
            <h1 className="mt-3 text-xl font-semibold text-slate-900">
              Thank you{m ? `, ${m.name.split(" ")[0]}` : ""}!
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {m && S.on && S.bonus > 0
                ? `We've added ${S.bonus} ${pointsLabel(data)} to your account.`
                : "Your feedback helps us get better."}
            </p>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const x = run((d) => submitFeedback(d, { memberId: m?.id, name, rating, comment }));
              if (x) return setErr(x);
              setDone(true);
            }}
          >
            <h1 className="text-xl font-semibold text-slate-900">
              {m ? `Hi ${m.name.split(" ")[0]}, how` : "How"} was your visit?
            </h1>
            {m && S.on && S.bonus > 0 && (
              <p className="mt-1 text-sm text-teal-700">
                Earn {S.bonus} {pointsLabel(data)} for telling us
              </p>
            )}
            <div className="mt-5 flex justify-between gap-1">
              {RATING_FACE.map((f, i) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setRating(i + 1)}
                  aria-label={RATING_LABEL[i]}
                  className={`flex flex-1 flex-col items-center rounded-2xl py-2 transition ${rating === i + 1 ? "scale-110 bg-teal-50 ring-2 ring-teal-400" : "hover:bg-slate-50"}`}
                >
                  <span className="text-3xl">{f}</span>
                  <span className="mt-1 text-[10px] text-slate-500">{RATING_LABEL[i]}</span>
                </button>
              ))}
            </div>
            {!m && (
              <label className="mt-4 block">
                <span className="label">Your name (optional)</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            <label className="mt-4 block">
              <span className="label">Anything we should know? (optional)</span>
              <textarea
                className="input min-h-[90px]"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </label>
            {err && <p className="mt-2 text-sm text-rose-700">{err}</p>}
            <button className="btn-primary mt-4 w-full justify-center" disabled={!rating}>
              Send feedback
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
