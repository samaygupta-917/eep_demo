"use client";

// A campaign poster: a celebration picture with the words on top.
// With `onChange` the words can be typed straight onto the poster; without it it's just the picture.

import { useLayoutEffect, useRef, useState } from "react";
import type { Poster as PosterData } from "@/lib/erp/posters";

const INK = { light: "#ffffff", dark: "#1f2937", gold: "#ffd166" } as const;

/** a text box that grows with its words and looks like plain text on the poster */
function PosterText({
  value,
  shown,
  onChange,
  placeholder,
  className,
  style,
  label,
}: {
  value: string;
  /** the words with {name}, {offer} etc. filled in, shown while not typing */
  shown: string;
  onChange?: (v: string) => void;
  placeholder: string;
  className: string;
  style?: React.CSSProperties;
  label: string;
}) {
  const [typing, setTyping] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const text = typing ? value : shown;
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.style.height = "0px";
    t.style.height = `${t.scrollHeight}px`;
  }, [text]);
  if (!onChange)
    return shown.trim() ? (
      <p className={`whitespace-pre-wrap ${className}`} style={style}>
        {shown}
      </p>
    ) : null;
  return (
    <textarea
      ref={ref}
      aria-label={label}
      rows={1}
      value={text}
      placeholder={placeholder}
      onFocus={() => setTyping(true)}
      onBlur={() => setTyping(false)}
      onChange={(e) => onChange(e.target.value)}
      className={`block w-full resize-none overflow-hidden rounded-md bg-transparent text-center outline-none placeholder:text-current placeholder:opacity-50 hover:ring-1 focus:ring-2 ${className}`}
      style={{ ...style, ["--tw-ring-color" as string]: "currentColor" }}
    />
  );
}

export default function Poster({
  p,
  render,
  onChange,
  width = 320,
  className = "",
}: {
  p: PosterData;
  /** fills in {name}, {offer}, {code}, {company} … */
  render: (s: string) => string;
  onChange?: (x: Partial<PosterData>) => void;
  width?: number;
  className?: string;
}) {
  const ink = INK[p.ink];
  const dark = p.ink === "dark";
  const shade = dark ? "255,255,255" : "0,0,0";
  const overlay =
    p.place === "top"
      ? `linear-gradient(to bottom, rgba(${shade},.6), rgba(${shade},0) 60%)`
      : p.place === "bottom"
        ? `linear-gradient(to top, rgba(${shade},.65), rgba(${shade},0) 60%)`
        : `radial-gradient(ellipse 75% 45% at 50% 50%, rgba(${shade},.5), rgba(${shade},0))`;
  const glow = dark ? "0 1px 8px rgba(255,255,255,.6)" : "0 2px 10px rgba(0,0,0,.45)";
  const set = onChange;
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-2xl bg-slate-800 shadow-lg ${className}`}
      style={{ width, height: width * 1.25, fontSize: width / 16 }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.bg} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      <div className="absolute inset-0" style={{ background: overlay }} />
      <div
        className={`absolute inset-0 flex flex-col items-center gap-[0.45em] px-[8%] py-[10%] text-center ${p.place === "top" ? "justify-start" : p.place === "bottom" ? "justify-end" : "justify-center"}`}
        style={{ color: ink }}
      >
        <PosterText
          label="Headline"
          value={p.headline}
          shown={render(p.headline)}
          onChange={set && ((v) => set({ headline: v }))}
          placeholder="Your headline"
          className="text-[1.75em] font-extrabold leading-[1.1] tracking-tight"
          style={{ textShadow: glow }}
        />
        <PosterText
          label="Line under the headline"
          value={p.sub}
          shown={render(p.sub)}
          onChange={set && ((v) => set({ sub: v }))}
          placeholder="A short line (optional)"
          className="text-[0.8em] font-medium leading-snug"
          style={{ textShadow: glow }}
        />
        {(set || render(p.badge).trim()) && (
          <div
            className="mt-[0.3em] rounded-full px-[0.9em] py-[0.25em] shadow-md"
            style={{
              background: dark ? "#1f2937" : "#ffd166",
              color: dark ? "#ffffff" : "#1f1300",
              minWidth: set ? "60%" : undefined,
            }}
          >
            <PosterText
              label="Offer"
              value={p.badge}
              shown={render(p.badge)}
              onChange={set && ((v) => set({ badge: v }))}
              placeholder="Offer (optional)"
              className="text-[1.3em] font-black uppercase leading-tight"
            />
          </div>
        )}
        <PosterText
          label="Small print"
          value={p.footer}
          shown={render(p.footer)}
          onChange={set && ((v) => set({ footer: v }))}
          placeholder="Code, shop name (optional)"
          className="mt-[0.3em] text-[0.6em] font-semibold uppercase tracking-wider opacity-95"
          style={{ textShadow: glow }}
        />
      </div>
    </div>
  );
}
