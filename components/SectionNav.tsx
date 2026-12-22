"use client";

// A list of the page's section headings on the right, shown while you scroll, on every page. The
// section you're in is highlighted; clicking a heading jumps to it. Sections are elements with a
// data-nav="Heading" (every titled card has one); one inside another listed section isn't listed again.
// It fades away a moment after scrolling stops (unless the pointer is on it).

import { useEffect, useRef, useState } from "react";

let seq = 0;

export default function SectionNav() {
  const [items, setItems] = useState<{ id: string; label: string }[]>([]);
  const [shown, setShown] = useState(false);
  const [active, setActive] = useState("");
  const hovering = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // find the sections (again whenever the page changes)
  useEffect(() => {
    const collect = () => {
      const els = [...document.querySelectorAll<HTMLElement>("main [data-nav]")].filter(
        (el) => !el.parentElement?.closest("[data-nav]") && el.offsetParent !== null,
      );
      els.forEach((el) => {
        if (!el.id) el.id = `nav-section-${++seq}`;
        el.style.scrollMarginTop = "72px";
      });
      setItems((prev) => {
        const next = els.map((el) => ({ id: el.id, label: el.dataset.nav ?? "" }));
        return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
      });
    };
    collect();
    // pages fill in after they load: look again shortly after the page stops changing
    let t: ReturnType<typeof setTimeout> | undefined;
    const mo = new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(collect, 250);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      clearTimeout(t);
    };
  }, []);

  // show while scrolling, and keep track of the section in view
  useEffect(() => {
    const onScroll = () => {
      let cur = items[0]?.id ?? "";
      for (const it of items) {
        const el = document.getElementById(it.id);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.35) cur = it.id;
      }
      // at the very bottom, the last section counts as the one in view
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && items.length)
        cur = items[items.length - 1].id;
      setActive(cur);
      if (window.scrollY < 80) return setShown(false);
      setShown(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => !hovering.current && setShown(false), 1600);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(timer.current);
    };
  }, [items]);

  if (items.length < 3) return null;
  return (
    <nav
      aria-label="Sections on this page"
      onMouseEnter={() => {
        hovering.current = true;
        clearTimeout(timer.current);
      }}
      onMouseLeave={() => {
        hovering.current = false;
        timer.current = setTimeout(() => setShown(false), 900);
      }}
      className={`no-print fixed right-3 top-1/2 z-30 hidden max-w-[46vw] -translate-y-1/2 transition-all duration-300 md:block ${shown ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-4 opacity-0"}`}
    >
      <ul className="max-h-[70vh] space-y-0.5 overflow-y-auto rounded-2xl border border-white/70 bg-white/90 p-2 shadow-xl shadow-slate-900/10 backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/85">
        {items.map((it) => {
          const on = it.id === active;
          return (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => {
                  document.getElementById(it.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  setActive(it.id);
                }}
                aria-current={on ? "true" : undefined}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${on ? "bg-violet-600 text-white shadow-md shadow-violet-500/30" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"}`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${on ? "bg-white" : "bg-slate-400"}`} />
                <span className="truncate">{it.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
