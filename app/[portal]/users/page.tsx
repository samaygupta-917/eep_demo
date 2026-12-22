"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, KeyRound, XCircle } from "lucide-react";
import {
  approvePermRequest,
  declinePermRequest,
  pendingPermRequests,
  settleRequestsFor,
  type PermRequest,
} from "@/lib/permRequests";
import { fmtDateTime } from "@/lib/utils";
import { Pencil, Plus, Power } from "lucide-react";
import { useStore } from "@/lib/store";
import type { Section, User } from "@/lib/types";
import { Badge, Field, Modal, NoAccess, PageHeader, RowMenu, Table } from "@/components/ui";
import { fmtMoney, SECTION_META, uid } from "@/lib/utils";
import { recs } from "@/lib/erp/ledger";
import { ALL_PERMS, PERMS, ROLE_META, STAFF_ROLES, can, limitsOf, permsOf, type Perm } from "@/lib/perms";
import { logAudit } from "@/lib/audit";
import PasswordInput from "@/components/PasswordInput";

const ALL: Section[] = ["grocery", "bright-idea", "raw-material"];

const ROLE_ORDER: Record<User["role"], number> = {
  admin: 0,
  purchasing: 1,
  warehouse: 2,
  accounts: 3,
  marketing: 4,
  sales: 5,
  store: 6,
  executive: 7,
};
const ROLE_TONE: Record<User["role"], "info" | "warn" | "good" | "muted" | "danger"> = {
  admin: "danger",
  purchasing: "info",
  warehouse: "info",
  accounts: "info",
  marketing: "info",
  sales: "muted",
  store: "good",
  executive: "warn",
};

export default function Users() {
  const { data, user, update, run } = useStore();
  const [editing, setEditing] = useState<User | null>(null);
  // the request being looked at (opened from the bell, or "Edit permissions" on a request)
  const [asked, setAsked] = useState<PermRequest | null>(null);
  const [reqErr, setReqErr] = useState<string | null>(null);
  const requests = pendingPermRequests(data);
  const openRequest = (r: PermRequest) => {
    const u = data.users.find((x) => x.id === r.userId);
    if (!u) return;
    // show the editor with the asked-for permission already switched on, so the Owner can adjust and save
    const def = ROLE_META[u.role].perms.includes(r.perm);
    setAsked(r);
    setEditing({
      ...u,
      permsOff: u.permsOff?.filter((p) => p !== r.perm),
      permsOn: def || u.permsOn?.includes(r.perm) ? u.permsOn : [...(u.permsOn ?? []), r.perm],
    });
  };
  // ?request=<id> from the notification bell opens that request straight away
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("request");
    const r = id ? pendingPermRequests(data).find((x) => x.id === id) : undefined;
    if (r) openRequest(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!can(user, "users")) return <NoAccess />;

  const activityCount = (name: string) => data.activity.filter((a) => a.userName === name).length;
  const flagCount = (name: string) => data.activity.filter((a) => a.userName === name && a.suspicious).length;

  return (
    <div className="space-y-6">
      {requests.length > 0 && (
        <section className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <KeyRound size={16} /> Permission requests ({requests.length})
          </h2>
          {reqErr && <p className="mt-2 text-sm text-rose-700">{reqErr}</p>}
          <ul className="mt-3 space-y-2">
            {requests.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center gap-3 rounded-xl bg-white px-4 py-3 ring-1 ring-amber-100"
              >
                <div className="min-w-0 flex-1 text-sm">
                  <p className="text-slate-800">
                    <b>{r.userName}</b> asks for <b>{PERMS[r.perm].label}</b>
                  </p>
                  <p className="text-xs text-slate-500">
                    {fmtDateTime(r.on)} · tried to open {r.page}
                    {r.note ? ` · "${r.note}"` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-primary px-3 py-1.5"
                  onClick={() => setReqErr(run((d) => approvePermRequest(d, user!, r.id)))}
                >
                  <CheckCircle2 size={15} /> Approve
                </button>
                <button type="button" className="btn-ghost px-3 py-1.5" onClick={() => openRequest(r)}>
                  <Pencil size={15} /> Edit permissions
                </button>
                <button
                  type="button"
                  className="btn-ghost px-3 py-1.5 text-rose-700"
                  onClick={() => {
                    const why = window.prompt(`Why are you declining ${r.userName}'s request? (optional)`);
                    if (why === null) return;
                    setReqErr(run((d) => declinePermRequest(d, user!, r.id, why)));
                  }}
                >
                  <XCircle size={15} /> Decline
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <PageHeader
        title="Users & logins"
        subtitle="Create logins and decide what each person can do. Each role comes with sensible permissions; switch individual ones on or off and set limits per person."
        actions={
          <button
            className="btn-primary"
            onClick={() =>
              setEditing({
                id: uid(),
                name: "",
                email: "",
                password: "",
                role: "sales",
                active: true,
                sections: ["grocery"],
                monthlySalesTarget: 200000,
                weeklyTaskTarget: 12,
              })
            }
          >
            <Plus size={16} /> Add login
          </button>
        }
      />
      <Table
        head={
          <tr>
            <th className="th">Name</th>
            <th className="th">Role</th>
            <th className="th">Business Units</th>
            <th className="th">Targets</th>
            <th className="th text-right">Activities</th>
            <th className="th text-right">Exceptions</th>
            <th className="th">Status</th>
            <th className="th" />
          </tr>
        }
      >
        {/* admin first, then reps (the accounts you manage most), executives, store managers */}
        {[...data.users]
          .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role])
          .map((u) => (
            <tr key={u.id} className="hover:bg-slate-50">
              <td className="td">
                <p className="font-medium text-slate-900">{u.name}</p>
                <p className="text-xs text-slate-500">{u.email}</p>
              </td>
              <td className="td">
                <Badge tone={ROLE_TONE[u.role]}>{ROLE_META[u.role].label}</Badge>
                {(u.permsOn?.length || u.permsOff?.length || u.limits) && (
                  <span className="mt-0.5 block text-xs text-violet-700">Custom permissions</span>
                )}
              </td>
              <td className="td">
                {u.role === "store" ? (
                  <span className="text-sm">
                    {recs(data, "store").find((st) => st.id === u.storeId)?.storeName ?? "No store"}
                  </span>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {u.sections.map((s) => (
                      <span key={s} className="badge bg-slate-100 text-slate-700">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: SECTION_META[s].color }}
                        />
                        {SECTION_META[s].label}
                      </span>
                    ))}
                  </div>
                )}
              </td>
              <td className="td">
                {u.role === "sales" ? (
                  <div className="text-sm leading-tight">
                    <p className="tabular-nums text-slate-900">
                      {fmtMoney(u.monthlySalesTarget)}
                      <span className="text-xs text-slate-500"> sales / month</span>
                    </p>
                    <p className="tabular-nums text-slate-600">
                      {u.weeklyTaskTarget}
                      <span className="text-xs text-slate-500"> tasks / week</span>
                    </p>
                  </div>
                ) : (
                  <span className="text-slate-400">-</span>
                )}
              </td>
              <td className="td text-right tabular-nums">{activityCount(u.name)}</td>
              <td className="td text-right tabular-nums">
                {flagCount(u.name) ? <Badge tone="danger">{flagCount(u.name)}</Badge> : 0}
              </td>
              <td className="td">
                {u.active ? <Badge tone="good">Active</Badge> : <Badge tone="muted">Disabled</Badge>}
              </td>
              <td className="td text-right">
                <RowMenu
                  label={`Actions for ${u.name}`}
                  actions={[
                    { label: "Edit", icon: <Pencil />, onClick: () => setEditing(u) },
                    {
                      label: u.active ? "Turn off access" : "Turn on access",
                      icon: <Power />,
                      danger: u.active,
                      disabled: u.id === user!.id,
                      hint: u.id === user!.id ? "You can't turn off your own access" : undefined,
                      onClick: () => {
                        if (
                          u.active &&
                          !confirm(`Turn off access for ${u.name}? They won't be able to sign in.`)
                        )
                          return;
                        update((d) => {
                          const x = d.users.find((y) => y.id === u.id)!;
                          x.active = !x.active;
                        });
                      },
                    },
                  ]}
                />
              </td>
            </tr>
          ))}
      </Table>

      <Modal
        open={!!editing}
        onClose={() => {
          setEditing(null);
          setAsked(null);
        }}
        title={editing && data.users.some((u) => u.id === editing.id) ? "Edit user" : "Add user"}
      >
        {editing && asked && (
          <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
            {asked.userName} asked for <b>{PERMS[asked.perm].label}</b>
            {asked.note ? ` ("${asked.note}")` : ""}. It's switched on below. Change anything else you want,
            set limits, then Save.
          </p>
        )}
        {editing && (
          <UserForm
            initial={editing}
            isSelf={editing.id === user!.id}
            stores={recs(data, "store").map((st) => ({
              id: st.id,
              storeName: st.storeName,
              manager: st.manager,
            }))}
            emailTaken={(email, id) =>
              data.users.some((u) => u.email.toLowerCase() === email.toLowerCase() && u.id !== id)
            }
            onSave={(u) => {
              const before = data.users.find((x) => x.id === u.id);
              update((d) => {
                logAudit(
                  d,
                  user,
                  "Users",
                  before ? "Changed login" : "Created login",
                  u.name,
                  [
                    `${ROLE_META[u.role].label}`,
                    before && before.role !== u.role ? `was ${ROLE_META[before.role].label}` : "",
                    u.permsOn?.length ? `+ ${u.permsOn.map((p) => PERMS[p].label).join(", ")}` : "",
                    u.permsOff?.length ? `− ${u.permsOff.map((p) => PERMS[p].label).join(", ")}` : "",
                    before && before.active !== u.active ? (u.active ? "re-activated" : "deactivated") : "",
                  ]
                    .filter(Boolean)
                    .join(" · "),
                );
                const i = d.users.findIndex((x) => x.id === u.id);
                if (i >= 0) d.users[i] = u;
                else d.users.push(u);
                // any request this covers is answered
                settleRequestsFor(d, user!, u);
                // keep each store's manager name in step
                for (const st of recs(d, "store")) {
                  if (st.manager === u.name && (u.role !== "store" || u.storeId !== st.id)) st.manager = "";
                  if (u.role === "store" && u.storeId === st.id) st.manager = u.name;
                }
              });
              setEditing(null);
              setAsked(null);
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function UserForm({
  initial,
  isSelf,
  stores,
  emailTaken,
  onSave,
}: {
  initial: User;
  isSelf: boolean;
  stores: { id: string; storeName: string; manager?: string }[];
  emailTaken: (email: string, id: string) => boolean;
  onSave: (u: User) => void;
}) {
  const [f, setF] = useState(initial);
  const [err, setErr] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (emailTaken(f.email, f.id)) return setErr("Another user already has this email.");
        if (!f.sections.length) return setErr("Pick at least one section.");
        if (f.role === "store" && !f.storeId) return setErr("Pick the store this manager runs.");
        if (f.password.length < 4) return setErr("Password must be at least 4 characters.");
        onSave(f);
      }}
    >
      <Field label="Full name">
        <input
          className="input"
          required
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
      </Field>
      <Field label="Email (login)">
        <input
          className="input"
          type="email"
          required
          value={f.email}
          onChange={(e) => setF({ ...f, email: e.target.value })}
        />
      </Field>
      <Field label="Password">
        <PasswordInput
          required
          autoComplete="new-password"
          value={f.password}
          onChange={(e) => setF({ ...f, password: e.target.value })}
        />
      </Field>
      <Field label="Role">
        <select
          className="input"
          disabled={isSelf}
          value={f.role}
          onChange={(e) => {
            const role = e.target.value as User["role"];
            setF({ ...f, role, sections: role === "store" ? [...ALL] : f.sections });
          }}
        >
          {STAFF_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_META[r].label}
            </option>
          ))}
        </select>
      </Field>
      {f.role === "store" && (
        <Field label="Store">
          <select
            className="input"
            value={f.storeId ?? ""}
            onChange={(e) => setF({ ...f, storeId: e.target.value })}
          >
            <option value="">Pick a store…</option>
            {stores.map((st) => (
              <option key={st.id} value={st.id}>
                {st.storeName}
                {st.manager && st.manager !== f.name ? ` (now: ${st.manager})` : ""}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Monthly sales target ($)">
          <input
            className="input"
            type="number"
            min={0}
            value={f.monthlySalesTarget}
            onChange={(e) => setF({ ...f, monthlySalesTarget: Number(e.target.value) })}
          />
        </Field>
        <Field label="Weekly task target">
          <input
            className="input"
            type="number"
            min={0}
            value={f.weeklyTaskTarget}
            onChange={(e) => setF({ ...f, weeklyTaskTarget: Number(e.target.value) })}
          />
        </Field>
        {f.role === "sales" && (
          <Field label="Commission (% of sales)">
            <input
              className="input"
              type="number"
              min={0}
              max={50}
              step={0.5}
              value={Math.round((f.commissionRate ?? 0.03) * 1000) / 10}
              onChange={(e) => setF({ ...f, commissionRate: Math.max(0, Number(e.target.value)) / 100 })}
            />
          </Field>
        )}
      </div>
      <div>
        <span className="label">Warehouse sections</span>
        <div className="flex flex-wrap gap-2">
          {ALL.map((s) => (
            <label
              key={s}
              className="flex items-center gap-2 rounded-lg bg-slate-900/[0.035] px-3 py-2 text-sm"
            >
              <input
                type="checkbox"
                checked={f.sections.includes(s)}
                onChange={(e) =>
                  setF({
                    ...f,
                    sections: e.target.checked ? [...f.sections, s] : f.sections.filter((x) => x !== s),
                  })
                }
              />
              {SECTION_META[s].label}
            </label>
          ))}
        </div>
      </div>
      <PermissionsEditor f={f} setF={setF} isSelf={isSelf} />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex justify-end">
        <button className="btn-primary">Save</button>
      </div>
    </form>
  );
}

/** the role's permissions as switches, with per-person limits */
function PermissionsEditor({ f, setF, isSelf }: { f: User; setF: (u: User) => void; isSelf: boolean }) {
  if (f.role === "admin")
    return (
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
        The Admin has every permission and no limits.
      </p>
    );
  const role = ROLE_META[f.role];
  const mine = permsOf(f);
  const lim = limitsOf(f);
  const toggle = (p: Perm, on: boolean) => {
    const def = role.perms.includes(p);
    const permsOn = (f.permsOn ?? []).filter((x) => x !== p);
    const permsOff = (f.permsOff ?? []).filter((x) => x !== p);
    if (on && !def) permsOn.push(p);
    if (!on && def) permsOff.push(p);
    setF({
      ...f,
      permsOn: permsOn.length ? permsOn : undefined,
      permsOff: permsOff.length ? permsOff : undefined,
    });
  };
  const setLimit = (k: "poApprove" | "points" | "discountPct", v: number) =>
    setF({ ...f, limits: { ...(f.limits ?? {}), [k]: Math.max(0, v) } });
  const groups = [...new Set(ALL_PERMS.map((p) => PERMS[p].group))];
  return (
    <div className="rounded-xl ring-1 ring-slate-200">
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">Permissions</p>
          <p className="text-xs text-slate-500">{role.blurb}</p>
        </div>
        {(f.permsOn || f.permsOff || f.limits) && (
          <button
            type="button"
            className="text-xs font-medium text-violet-700 hover:underline"
            onClick={() => setF({ ...f, permsOn: undefined, permsOff: undefined, limits: undefined })}
          >
            Reset to role
          </button>
        )}
      </div>
      <div className="max-h-72 space-y-3 overflow-y-auto p-3">
        {groups.map((g) => (
          <div key={g}>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{g}</p>
            {ALL_PERMS.filter((p) => PERMS[p].group === g).map((p) => {
              const on = mine.has(p);
              const changed = on !== role.perms.includes(p);
              const locked = isSelf && p === "users";
              return (
                <label key={p} className="flex items-start gap-2.5 py-1 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4"
                    checked={on}
                    disabled={locked}
                    onChange={(e) => toggle(p, e.target.checked)}
                  />
                  <span>
                    <span className={changed ? "font-medium text-violet-800" : "text-slate-800"}>
                      {PERMS[p].label}
                      {changed && <span className="text-xs"> (changed)</span>}
                    </span>
                    <span className="block text-xs text-slate-500">{PERMS[p].hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
        ))}
      </div>
      <div className="grid gap-3 border-t border-slate-100 p-3 sm:grid-cols-3">
        {mine.has("po.approve") && (
          <Field label="Approve POs up to ($)">
            <input
              className="input"
              type="number"
              min={0}
              value={lim.poApprove}
              onChange={(e) => setLimit("poApprove", Number(e.target.value))}
            />
          </Field>
        )}
        {mine.has("loyalty.points") && (
          <Field label="Points by hand, at once">
            <input
              className="input"
              type="number"
              min={0}
              value={lim.points}
              onChange={(e) => setLimit("points", Number(e.target.value))}
            />
          </Field>
        )}
        {mine.has("sell") && (
          <Field label="Till discount up to (%)">
            <input
              className="input"
              type="number"
              min={0}
              max={100}
              value={lim.discountPct}
              onChange={(e) => setLimit("discountPct", Number(e.target.value))}
            />
          </Field>
        )}
      </div>
    </div>
  );
}
