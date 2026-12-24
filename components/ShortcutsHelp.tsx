"use client";

// Keyboard shortcuts help: Ctrl + / (Cmd + / on a Mac) opens and closes it anywhere in the app.

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui";

const GROUPS: { title: string; keys: [string[], string][] }[] = [
  {
    title: "Anywhere",
    keys: [
      [["Ctrl", "K"], "Search or jump to a page, item or document"],
      [["Ctrl", "B"], "Open or close the sidebar"],
      [["Ctrl", "J"], "Open the AI assistant"],
      [["Ctrl", "/"], "Show these shortcuts"],
      [["Esc"], "Close a pop-up, menu or panel"],
      [["↑", "↓"], "Move through an open menu"],
    ],
  },
  {
    title: "Documents (invoices, orders, receipts …)",
    keys: [
      [["Ctrl", "S"], "Save"],
      [["Ctrl", "Enter"], "Submit"],
    ],
  },
  {
    title: "Point of sale",
    keys: [
      [["F2"], "Search items (or press /)"],
      [["F9"], "Take payment"],
      [["Esc"], "Clear the search or close a pop-up"],
    ],
  },
];

export default function ShortcutsHelp() {
  const [open, setOpen] = useState(false);
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Keyboard shortcuts">
      <div className="space-y-5">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{g.title}</h3>
            <ul className="divide-y divide-slate-100">
              {g.keys.map(([keys, what]) => (
                <li key={what} className="flex items-center justify-between gap-4 py-2 text-sm">
                  <span className="text-slate-700">{what}</span>
                  <span className="flex shrink-0 gap-1">
                    {keys.map((k) => (
                      <kbd
                        key={k}
                        className="min-w-[1.75rem] rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-center font-mono text-xs text-slate-700 shadow-sm"
                      >
                        {mac && k === "Ctrl" ? "⌘" : k}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
