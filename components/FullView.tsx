"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, FileText, Loader2, Maximize2 } from "lucide-react";

/**
 * Full view: any page opened with ?full=1 shows without the sidebar and top bar,
 * with every table showing all its columns and rows. Tables elsewhere show the key
 * columns and the first rows, with a link that opens the full view in a new tab.
 */
export const FullViewContext = createContext(false);
export const useFullView = () => useContext(FullViewContext);

export const isFullUrl = () =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("full") === "1";

const stateKey = (path: string) => `erp-fullview:${path}`;

/** the current page's address with ?full=1 (and &only=… to show just one table or box) */
export function fullViewHref(only?: string | null) {
  const u = new URL(window.location.href);
  u.searchParams.set("full", "1");
  u.searchParams.delete("only");
  if (only) u.searchParams.set("only", only);
  return u.pathname + u.search + u.hash;
}

/**
 * Which box a "Full report" button sits in, so the new tab shows only that box:
 * "nav:<n>:<title>" for a titled box (the n-th with that title), else "card:<n>".
 */
export function sectionKey(el: HTMLElement | null): string | null {
  const main = el?.closest("main");
  if (!el || !main) return null;
  const nav = el.closest<HTMLElement>("[data-nav]");
  if (nav && main.contains(nav)) {
    const t = nav.getAttribute("data-nav") ?? "";
    const same = [...main.querySelectorAll("[data-nav]")].filter((e) => e.getAttribute("data-nav") === t);
    return `nav:${Math.max(0, same.indexOf(nav))}:${t}`;
  }
  const card = el.closest(".card");
  if (card && main.contains(card)) return `card:${[...main.querySelectorAll(".card")].indexOf(card)}`;
  return null;
}

/**
 * In a full view opened with &only=…, hide everything on the page except that one box
 * (its own title, filters and table stay), and let it use the whole width.
 */
export function OnlySection() {
  useEffect(() => {
    const only = new URLSearchParams(window.location.search).get("only");
    const root = document.querySelector<HTMLElement>("main");
    if (!only || !root) return;
    const find = (): Element | undefined => {
      if (only.startsWith("nav:")) {
        const [, idx, ...rest] = only.split(":");
        const t = rest.join(":");
        const list = [...root.querySelectorAll("[data-nav]")].filter((e) => e.getAttribute("data-nav") === t);
        return list[Number(idx)] ?? list[0];
      }
      if (only.startsWith("card:")) return root.querySelectorAll(".card")[Number(only.slice(5))];
    };
    const apply = () => {
      const target = find();
      if (!target) return;
      root
        .querySelectorAll("[data-only-hide],[data-only-path],[data-only]")
        .forEach((e) =>
          ["data-only-hide", "data-only-path", "data-only"].forEach((a) => e.removeAttribute(a)),
        );
      target.setAttribute("data-only", "");
      // a box without its own title gets the page's title (and the open tab) on top
      if (only.startsWith("card:") && !target.querySelector("h2,h3")) {
        const h1 = root.querySelector("h1")?.textContent?.trim() ?? "";
        const tab = root
          .querySelector('button[aria-selected="true"]')
          ?.textContent?.replace(/\d+$/, "")
          .trim();
        target.setAttribute("data-only-title", tab ? `${h1} · ${tab}` : h1);
      }
      let el: Element = target;
      while (el.parentElement && el !== root) {
        const p: HTMLElement = el.parentElement;
        for (const sib of p.children) if (sib !== el) sib.setAttribute("data-only-hide", "");
        if (p !== root) p.setAttribute("data-only-path", "");
        el = p;
      }
    };
    apply();
    // the page renders after loading its data, and tables re-render: keep the focus on the box
    const mo = new MutationObserver(() => {
      mo.disconnect();
      apply();
      mo.observe(root, { childList: true, subtree: true });
    });
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return null;
}

const saveState = (state?: Record<string, unknown>) => {
  try {
    if (state) localStorage.setItem(stateKey(window.location.pathname), JSON.stringify(state));
  } catch {}
};

/** open this page's full view (or another page, e.g. a report) in a new tab, carrying filters along */
export function openFullView(state?: Record<string, unknown>, href?: string, only?: string | null) {
  saveState(state);
  window.open(href ?? fullViewHref(only), "_blank", "noopener");
}

const withPreview = (href: string) => href + (href.includes("?") ? "&" : "?") + "preview=1";

// the preview renders the real page at this size, then shrinks it into the popup
const FRAME_W = 1280,
  FRAME_H = 860,
  SCALE = 0.3;
const POP_W = Math.round(FRAME_W * SCALE),
  POP_H = Math.round(FRAME_H * SCALE);

/**
 * "Full report" button: hovering shows a small live preview of the report,
 * clicking opens it in a new tab (with the page's filters carried along).
 */
export function FullReportButton({
  state,
  href,
  label = "Full report",
  className = "table-foot-btn",
  icon = "file",
  title,
}: {
  state?: Record<string, unknown>;
  /** another page to open, e.g. `/admin/report/cash-flow`; default is this page's full view */
  href?: string;
  label?: React.ReactNode;
  className?: string;
  icon?: "file" | "expand";
  title?: string;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [pop, setPop] = useState<{ top: number; left: number; src: string } | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!pop) return;
    const hide = () => setPop(null);
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [pop]);

  const show = () => {
    // no hover on touch screens: there a tap simply opens the report
    if (typeof window === "undefined" || !window.matchMedia("(hover: hover)").matches) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = btn.current;
      if (!el) return;
      saveState(state); // the preview shows the same filters as the page
      const r = el.getBoundingClientRect();
      const gap = 10,
        headH = 34;
      const above = r.top - (POP_H + headH) - gap > 8;
      const top = above ? r.top - (POP_H + headH) - gap : r.bottom + gap;
      const left = Math.min(Math.max(8, r.right - POP_W), window.innerWidth - POP_W - 8);
      setLoaded(false);
      setPop({ top, left, src: withPreview(href ?? fullViewHref(sectionKey(el))) });
    }, 350);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setPop(null);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`no-print ${className}`}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={() => {
          hide();
          // only the table / box this button belongs to, not the whole page
          openFullView(state, href, sectionKey(btn.current));
        }}
        title={title}
      >
        {icon === "expand" ? <Maximize2 size={14} /> : <FileText size={14} />} {label}{" "}
        <ExternalLink size={12} className="opacity-60" />
      </button>
      {pop &&
        createPortal(
          <div
            className="report-peek pointer-events-none fixed z-[70] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
            style={{ top: pop.top, left: pop.left, width: POP_W }}
            role="tooltip"
          >
            <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <FileText size={12} className="text-violet-600" />
              <span className="font-semibold text-slate-800">Preview</span>
              <span className="ml-auto">Click to open in a new tab</span>
            </div>
            <div className="relative bg-white" style={{ height: POP_H }}>
              <iframe
                src={pop.src}
                title="Report preview"
                tabIndex={-1}
                onLoad={() => setTimeout(() => setLoaded(true), 400)}
                style={{
                  width: FRAME_W,
                  height: FRAME_H,
                  transform: `scale(${SCALE})`,
                  transformOrigin: "0 0",
                  border: 0,
                  opacity: loaded ? 1 : 0,
                  transition: "opacity .2s",
                }}
              />
              {!loaded && (
                <div className="absolute inset-0 grid place-items-center text-xs text-slate-500">
                  <span className="flex items-center gap-2">
                    <Loader2 size={14} className="animate-spin" /> Loading preview…
                  </span>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/** in the full view, the filters the page had when it was opened */
export function readFullViewState<T extends Record<string, unknown>>(): Partial<T> {
  if (!isFullUrl()) return {};
  try {
    return JSON.parse(localStorage.getItem(stateKey(window.location.pathname)) ?? "{}");
  } catch {
    return {};
  }
}

export function FullViewButton({
  state,
  label = "Full view",
  className = "btn-ghost",
}: {
  state?: Record<string, unknown>;
  label?: string;
  className?: string;
}) {
  if (useFullView()) return null;
  return (
    <FullReportButton
      state={state}
      label={label}
      className={className}
      icon="expand"
      title="Open every column and row in a new tab"
    />
  );
}

/**
 * A long list shows its first few rows; "Full report" opens the page's full view in a new tab,
 * where every row is listed.
 */
export function ShortList<T>({
  items,
  limit = 5,
  children,
  noun = "rows",
}: {
  items: T[];
  limit?: number;
  children: (shown: T[]) => React.ReactNode;
  noun?: string;
}) {
  const full = useFullView();
  // a short list opens in full only in its own report (&only=…); in a whole-page full
  // report it stays short, with its own "Full report" button
  const [own, setOwn] = useState(true);
  useEffect(() => setOwn(new URLSearchParams(window.location.search).has("only")), []);
  const expanded = full && own;
  const shown = expanded ? items : items.slice(0, limit);
  return (
    <>
      {children(shown)}
      {!expanded && items.length > limit && (
        <div className="table-foot no-print">
          <span>
            Showing {limit} of {items.length} {noun}
          </span>
          <FullReportButton />
        </div>
      )}
    </>
  );
}

/**
 * An infographic in place of a table: the page shows the picture, with a "Full report" button under it
 * that opens the page's full view in a new tab, where the full table is shown instead.
 */
export function InfoReport({
  visual,
  table,
  state,
  note,
  label = "Full report",
}: {
  visual: React.ReactNode;
  table: React.ReactNode;
  /** filters / tabs to carry into the new tab */
  state?: Record<string, unknown>;
  /** e.g. "Top 8 of 24 items by value" */
  note?: React.ReactNode;
  label?: string;
}) {
  if (useFullView()) return <>{table}</>;
  return (
    <>
      {visual}
      <div className="table-foot no-print">
        <span>{note}</span>
        <FullReportButton state={state} label={label} />
      </div>
    </>
  );
}
