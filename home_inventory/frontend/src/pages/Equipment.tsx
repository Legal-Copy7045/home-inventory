// The Equipment section: things you *manage* (a mower, a generator), on the
// same item records as the rest of the inventory, with their own pages.
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowUp, BookOpen, Check, ClipboardList, FileText, Gauge, Package, Printer, ShieldCheck, ShoppingCart, Tractor } from "lucide-react";
import { api, url, type EquipmentProfile, type Item, type MaintenanceSummary, type MaintTask, type PartBrief, type ReadinessLine, type ServiceEntry } from "../api";
import { EquipmentSection, ServiceSheet, TaskBadge, TaskSheet, dueText } from "./Maintenance";
import { ManualSheet, ReadyBadge, TaskPartsSheet } from "../components/Parts";
import { Empty, ErrorBox, Section, Sheet, Spinner, Thumb, fmtDate, money, useAction, useApi, useMe } from "../components/ui";

type Attention = "overdue" | "due_soon" | "ok";
interface EquipmentRow {
  id: number; name: string; label: string | null; manufacturer: string | null; model_number: string | null; serial_number: string | null;
  equipment_type: string | null; lifecycle_status: string; lifecycle_label: string; hours: number | null; placement: string;
  photo_url: string | null; last_service: { on: string; title: string } | null; plan: PlanState;
  overdue: number; due_soon: number; tasks: number; attention: Attention;
  next: { id: number; title: string; status: string; next_due_on: string | null; hours_left: number | null; days_left: number | null } | null;
}
type PlanState = "from_manual" | "from_manual_confirmed" | "generic" | "manual_not_read" | "no_manual";
interface PartLine extends Omit<ReadinessLine, "sources" | "tasks"> {
  needed_soon: boolean;
  tasks: { id: number; title: string; status: string }[];
  sources: { product: ReadinessLine["product"]; sure: boolean; why: string; count: number; amount: number | null;
    items: { id: number; quantity: number; label: string | null; where: string | null }[] }[];
}
interface Overview {
  item: Item; profile: EquipmentProfile; lifecycle_label: string;
  meters: { hours: number | null; cycles: number | null };
  summary: { overdue: number; due_soon: number; tasks: number; attention: Attention; next: EquipmentRow["next"] };
  upcoming: MaintTask[]; last_completed: ServiceEntry | null; recent: ServiceEntry[];
  plan: { state: PlanState; manuals: ManualFile[]; applied_reading_id: number | null; needs_review: number };
  parts: PartLine[]; costs: { services: number; labor: number | null; parts: number | null; total: number | null };
  warranty: { expires: string; active: boolean; days_left: number } | null; entities: LinkedEntity[];
}
interface LinkedEntity {
  entity_id: string; purpose: string; purpose_label: string; label: string | null; meter: boolean; error: string | null;
  state: { value: string | null; unit: string | null; name: string | null; available: boolean; last_changed: string | null } | null;
}
interface Checklist { groups: { key: string; label: string; tasks: (MaintTask & { parts: ReadinessLine[] })[] }[]; meters: { hours: number | null } }

const PLAN_TEXT: Record<PlanState, string> = {
  from_manual: "Maintenance plan from the manufacturer's manual",
  from_manual_confirmed: "Plan from a manual you confirmed fits this model",
  generic: "Generic plan: a typical schedule, not this model's manual",
  manual_not_read: "A manual is attached but its schedule hasn't been read in",
  no_manual: "No manufacturer's manual on file",
};
const EVERY: Record<string, string> = { before_use: "Every time, before use", after_use: "Every time, after use", storage: "Before storing it", seasonal: "Each season" };
const ATTN: Record<Attention, { text: string; color: string }> = {
  overdue: { text: "Overdue", color: "var(--danger)" },
  due_soon: { text: "Due soon", color: "var(--warn)" },
  ok: { text: "Up to date", color: "var(--ok, #2e7d32)" },
};

function AttnBadge({ a, n }: { a: Attention; n?: number }) {
  return <span className="badge" style={{ background: ATTN[a].color, color: "#fff" }}>{n ? `${n} ` : ""}{ATTN[a].text.toLowerCase()}</span>;
}

function nextText(n: EquipmentRow["next"]): string {
  if (!n) return "Nothing scheduled";
  const bits = [];
  if (n.hours_left !== null) bits.push(n.hours_left <= 0 ? `${Math.abs(n.hours_left)} h overdue` : `in ${n.hours_left} h`);
  if (n.days_left !== null) bits.push(n.days_left < 0 ? `${-n.days_left} days overdue` : n.days_left === 0 ? "today" : `in ${n.days_left} days`);
  return `${n.title}${bits.length ? ` (${bits.join(" or ")})` : ""}`;
}

// ---------------------------------------------------------------- list

export function EquipmentListPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const type = params.get("type") || "";
  const attention = params.get("attention") || "";
  const lifecycle = params.get("lifecycle") || "";
  const list = useApi(() => api.get<{ equipment: EquipmentRow[]; types: string[] | null; lifecycle: Record<string, string> }>("equipment",
    { q, equipment_type: type, attention, lifecycle }), [q, type, attention, lifecycle]);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  const [types, setTypes] = useState<string[]>([]);
  if (list.data?.types && list.data.types.join() !== types.join()) setTypes(list.data.types);
  const rows = list.data?.equipment || [];
  const totals = { overdue: rows.filter((r) => r.attention === "overdue").length, due: rows.filter((r) => r.attention === "due_soon").length };
  return (
    <div className="page">
      <div className="row between wrap">
        <h1 style={{ margin: 0 }}><Tractor size={24} style={{ verticalAlign: "-4px" }} /> Equipment</h1>
        <Link className="btn small" to="/maintenance/reports"><ClipboardList size={16} /> Maintenance reports</Link>
      </div>
      <p className="muted">Things you look after: their maintenance, manuals, parts and history. Ordinary supplies (oil, plugs, filters) stay in your inventory. To add equipment, open an item and choose <b>Manage as equipment</b>.</p>
      {list.data && rows.length > 0 && !q && !attention && (
        <div className="row wrap" style={{ gap: 8, marginBottom: 10 }}>
          {totals.overdue > 0 && <button className="btn small" onClick={() => set("attention", "overdue")}><AlertTriangle size={14} color="var(--danger)" /> {totals.overdue} with overdue work</button>}
          {totals.due > 0 && <button className="btn small" onClick={() => set("attention", "due_soon")}>{totals.due} due soon</button>}
        </div>
      )}
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <input className="grow" type="search" placeholder="Search equipment: name, make, model, serial" value={q} onChange={(e) => set("q", e.target.value)} />
        {types.length > 1 && <select value={type} onChange={(e) => set("type", e.target.value)} style={{ width: "auto" }}><option value="">All types</option>{types.map((t) => <option key={t}>{t}</option>)}</select>}
        <select value={attention} onChange={(e) => set("attention", e.target.value)} style={{ width: "auto" }} aria-label="Needs attention">
          <option value="">Any status</option><option value="overdue">Overdue</option><option value="due_soon">Due soon</option><option value="ok">Up to date</option>
        </select>
        <select value={lifecycle} onChange={(e) => set("lifecycle", e.target.value)} style={{ width: "auto" }} aria-label="Lifecycle">
          <option value="">Active and stored</option>{Object.entries(list.data?.lifecycle || {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <div className="list card tight">
        {list.error && !list.data ? <ErrorBox error={list.error} retry={list.reload} /> : !list.data ? <Spinner /> : rows.length ? rows
          .filter((r) => lifecycle || !["retired", "disposed"].includes(r.lifecycle_status))
          .map((r) => (
            <Link key={r.id} to={`/equipment/${r.id}`}>
              <Thumb src={r.photo_url} icon={<Tractor size={24} />} />
              <div className="grow">
                <div className="t">{r.name}{r.label ? ` · ${r.label}` : ""} {r.attention !== "ok" && <AttnBadge a={r.attention} n={r.attention === "overdue" ? r.overdue : r.due_soon} />}</div>
                <div className="s">{[r.manufacturer, r.model_number, r.equipment_type].filter(Boolean).join(" · ")}{r.lifecycle_status !== "active" ? ` · ${r.lifecycle_label}` : ""}</div>
                <div className="s">Next: {nextText(r.next)}{r.hours !== null ? ` · ${r.hours} h` : ""}{r.last_service ? ` · last service ${fmtDate(r.last_service.on)}` : ""}</div>
              </div>
            </Link>
          )) : <Empty>{q || attention || type ? "No equipment matches." : "No equipment yet. Open an item (a mower, a generator) and choose Manage as equipment."}</Empty>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- one piece of equipment

export function EquipmentPage() {
  const { id } = useParams();
  const itemId = Number(id);
  const me = useMe();
  const edit = me.can_edit;
  const [key, setKey] = useState(0);
  const refresh = () => setKey((k) => k + 1);
  const ov = useApi(() => api.get<Overview>(`equipment/${itemId}`), [itemId, key]);
  const cl = useApi(() => api.get<Checklist>(`equipment/${itemId}/checklist`), [itemId, key]);
  const summary = useApi(() => api.get<MaintenanceSummary>(`items/${itemId}/maintenance`), [itemId, key]);
  const [sheet, setSheet] = useState<null | { kind: "done" | "edit" | "add" | "parts" | "manual" | "entity" | "pick" | "standard" | "meets"; task?: MaintTask & { parts?: ReadinessLine[] }; part?: PartBrief; unit?: string | null }>(null);
  const allTasks = (cl.data?.groups || []).flatMap((g) => g.tasks);
  const taskById = (id: number) => allTasks.find((t) => t.id === id);
  const [params, setParams] = useSearchParams();
  const doAction = params.get("do");
  const quick = (what: "meter" | "service") => setParams({ do: what }, { replace: true });
  const { busy, run } = useAction();
  const close = () => setSheet(null);
  const done = () => { setSheet(null); refresh(); };

  if (ov.error && !ov.data) {
    return <div className="page"><ErrorBox error={ov.error} retry={ov.reload} />
      {/not managed/.test(ov.error) && <p><Link to={`/items/${itemId}`}>Open it as an item</Link></p>}</div>;
  }
  if (!ov.data) return <Spinner />;
  const o = ov.data;
  const it = o.item;
  const p = o.profile;
  const ident = [it.manufacturer, it.model_number && `model ${it.model_number}`, it.serial_number && `serial ${it.serial_number}`].filter(Boolean).join(" · ");
  const engine = [p.engine_manufacturer, p.engine_model].filter(Boolean).join(" ");
  const toBuy = o.parts.filter((l) => l.status === "missing" || l.status === "partial");

  const setNA = async (t: MaintTask, value: boolean) => {
    if (await run(() => api.post(`maintenance-tasks/${t.id}/not-applicable`, { value }), value ? "Disabled for this equipment" : "Back in the schedule")) refresh();
  };
  const approve = async (t: MaintTask) => {
    if (await run(() => api.patch(`maintenance-tasks/${t.id}`, { review_status: "approved" }), "Kept your version")) refresh();
  };
  const useManual = async (t: MaintTask) => {
    const m = t.manual_values || {};
    if (await run(() => api.patch(`maintenance-tasks/${t.id}`, { interval_hours: m.interval_hours ?? null, interval_days: m.interval_days ?? null,
      interval_cycles: m.interval_cycles ?? null, review_status: "approved" }), "Now follows the manual")) refresh();
  };
  const addToList = async () => {
    for (const l of toBuy) if (l.buy) await api.post("shopping-list", { product_id: l.buy.product_id, quantity: l.buy.quantity });
    await run(async () => undefined, `${toBuy.length} added to the shopping list`);
  };

  return (
    <div className="page">
      <div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
        <div style={{ width: 84, flex: "none" }}><Thumb src={it.photo?.thumb_url} size="lg" icon={<Tractor size={32} />} /></div>
        <div className="grow">
          <h1 style={{ margin: "0 0 2px" }}>{it.display_name}</h1>
          {ident && <div className="muted">{ident}</div>}
          <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
            <AttnBadge a={o.summary.attention} n={o.summary.attention === "overdue" ? o.summary.overdue : o.summary.attention === "due_soon" ? o.summary.due_soon : undefined} />
            <span className="badge">{o.lifecycle_label}</span>
            {p.equipment_type && <span className="badge">{p.equipment_type}</span>}
            {o.meters.hours !== null && <span className="badge"><Gauge size={12} /> {o.meters.hours} h</span>}
          </div>
        </div>
      </div>

      {edit && (
        <div className="row wrap" style={{ gap: 6, marginTop: 12 }}>
          {p.meter !== "none" && <button className="btn small primary" onClick={() => quick("meter")}><Gauge size={16} /> Log {p.meter === "cycles" ? "uses" : "hours"}</button>}
          <button className="btn small" onClick={() => quick("service")}>Record service</button>
          <select aria-label="Equipment status" value={p.lifecycle_status || "active"} style={{ width: "auto" }} disabled={busy} onChange={async (e) => {
            if (await run(() => api.put(`items/${itemId}/equipment`, { lifecycle_status: e.target.value }), "Status updated")) refresh();
          }}>
            <option value="active">Active</option><option value="storage">In storage</option><option value="under_repair">Under repair</option>
            <option value="loaned">Loaned out</option><option value="retired">Retired</option><option value="disposed">Disposed of</option>
          </select>
        </div>
      )}
      <div className="row wrap" style={{ gap: 6, margin: "12px 0" }}>
        <Link className="btn small ghost" to={`/items/${itemId}`}><Package size={16} /> Item record</Link>
        <details className="more-menu">
          <summary className="btn small ghost" aria-label="More: print and download">⋯ Print / PDF</summary>
          <div className="more-menu-items">
            <a className="btn small" href={url(`api/v1/equipment/${itemId}/checklist.pdf`)} target="_blank" rel="noreferrer"><Printer size={16} /> Print checklist</a>
            <a className="btn small" href={url(`api/v1/items/${itemId}/service-history.pdf`)} download>Service history PDF</a>
          </div>
        </details>
      </div>

      {/* What needs attention */}
      <Section title="Status">
        <div className="grid two">
          <div><b>Next</b><div>{nextText(o.summary.next)}</div></div>
          <div><b>Last completed</b><div>{o.last_completed ? `${o.last_completed.title}, ${fmtDate(o.last_completed.performed_on)}${o.last_completed.hours !== null ? ` at ${o.last_completed.hours} h` : ""}` : "Nothing recorded yet"}</div></div>
          <div><b>Where it is</b><div>{it.placement.path}</div></div>
          <div><b>Plan</b><div style={{ color: o.plan.state === "generic" || o.plan.state === "no_manual" ? "var(--warn)" : undefined }}>
            {o.plan.state.startsWith("from_manual") && <ShieldCheck size={14} style={{ verticalAlign: "-2px" }} />} {PLAN_TEXT[o.plan.state]}
            {o.plan.needs_review > 0 && <div className="s" style={{ color: "var(--warn)" }}>{o.plan.needs_review} task{o.plan.needs_review === 1 ? "" : "s"} to review below</div>}
          </div></div>
        </div>
        {edit && (o.plan.state === "no_manual" || o.plan.state === "manual_not_read" || o.plan.state === "generic") && me.app.ai.enabled && (
          <button className="btn small" style={{ marginTop: 10 }} onClick={() => setSheet({ kind: "manual" })}><BookOpen size={16} /> Read the manufacturer's manual</button>
        )}
      </Section>

      {/* The checklist */}
      <Section title="Maintenance checklist" action={edit && <button className="btn small" onClick={() => setSheet({ kind: "add" })}>Add task</button>}>
        {cl.error && !cl.data ? <ErrorBox error={cl.error} retry={cl.reload} /> : !cl.data ? <Spinner /> : !cl.data.groups.length ? (
          <Empty>No tasks yet.{me.app.ai.enabled ? " Read the manual to build the checklist from it, or add tasks." : " Add tasks, e.g. from the manual's maintenance table."}</Empty>
        ) : cl.data.groups.map((g) => (
          <div key={g.key} style={{ marginBottom: 12 }}>
            <h3 style={{ margin: "8px 0 4px" }}>{g.label}</h3>
            <ul className="list">
              {g.tasks.map((t) => (
                <li key={t.id} style={t.not_applicable ? { opacity: 0.55 } : undefined}>
                  <div className="grow" onClick={() => edit && setSheet({ kind: "edit", task: t })} style={{ cursor: edit ? "pointer" : undefined }}>
                    <div className="t">{t.title} {t.not_applicable ? <span className="badge">disabled</span> : t.status !== "manual" && <TaskBadge t={t} />}</div>
                    <div className="s">{t.not_applicable ? "Not part of this equipment's schedule" : t.status === "manual" && EVERY[g.key] ? EVERY[g.key] : dueText(t)}{t.last_done_on ? ` · last ${fmtDate(t.last_done_on)}${t.last_done_hours !== null ? ` at ${t.last_done_hours} h` : ""}` : ""}</div>
                    {t.instructions && <div className="s" style={{ whiteSpace: "pre-line" }}>{t.instructions}</div>}
                    <div className="s">
                      {t.source === "manual" ? <><ShieldCheck size={12} style={{ verticalAlign: "-2px" }} /> {t.source_ref || "Manufacturer's manual"}</>
                        : t.source === "generic" ? <span style={{ color: "var(--warn)" }}>Generic: {t.source_ref || "typical schedule, not this model's manual"}</span>
                        : "Added by hand"}
                      {t.user_edited && t.source === "manual" ? " · changed by you" : ""}
                    </div>
                    {t.parts.length > 0 ? <div className="s" onClick={(e) => { e.stopPropagation(); if (edit) setSheet({ kind: "parts", task: t }); }} style={{ cursor: edit ? "pointer" : undefined }}>
                      Needs: {t.parts.map((l) => `${l.product.name} ×${l.quantity}${l.unit ? ` ${l.unit}` : ""}`).join(", ")}{edit && <span className="linkish"> · edit</span>}</div>
                      : edit && !t.not_applicable && t.task_kind !== "inspect" && (
                        <button className="btn small ghost" style={{ marginTop: 4 }} onClick={(e) => { e.stopPropagation(); setSheet({ kind: "parts", task: t }); }}>+ Add parts</button>
                      )}
                    {t.review_status === "needs_review" && t.manual_values && (
                      <div className="notice" style={{ marginTop: 6 }} onClick={(e) => e.stopPropagation()}>
                        The manual now says {[t.manual_values.interval_hours && `every ${t.manual_values.interval_hours} h`, t.manual_values.interval_days && `every ${t.manual_values.interval_days} days`].filter(Boolean).join(" or ") || "something different"}; you have {[t.interval_hours && `every ${t.interval_hours} h`, t.interval_days && `every ${t.interval_days} days`].filter(Boolean).join(" or ") || "no interval"}.
                        {edit && <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
                          <button className="btn small" disabled={busy} onClick={() => approve(t)}>Keep mine</button>
                          <button className="btn small" disabled={busy} onClick={() => useManual(t)}>Use the manual's</button></div>}
                      </div>
                    )}
                  </div>
                  {edit && (
                    <div className="stack" style={{ gap: 4, alignItems: "flex-end" }}>
                      {!t.not_applicable && <button className="btn small primary" onClick={() => setSheet({ kind: "done", task: t })} aria-label={`Mark ${t.title} done`}><Check size={16} /> Done</button>}
                      {/* Not next to Done: switching a task off is rare and easy to hit by mistake. */}
                      <details className="more-menu">
                        <summary className="iconbtn" aria-label={`More for ${t.title}`}>⋯</summary>
                        <div className="more-menu-items">
                          <button className="btn small" disabled={busy} onClick={() => setNA(t, !t.not_applicable)}>{t.not_applicable ? "Back in the schedule" : "Not for this equipment"}</button>
                        </div>
                      </details>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Section>

      {/* Parts and consumables */}
      <Section title="Parts and consumables" action={edit && (
        <div className="row" style={{ gap: 6 }}>
          {toBuy.some((l) => l.buy) && <button className="btn small" onClick={addToList}><ShoppingCart size={16} /> Add {toBuy.length} to list</button>}
          <button className="btn small" onClick={() => setSheet({ kind: "pick" })}>Edit</button>
        </div>
      )}>
        {!o.parts.length ? <Empty>No parts linked to its tasks yet. Reading the manual links them, or tap a task's parts.</Empty> : (
          <ul className="list">
            {o.parts.map((l) => {
              const where = l.sources.flatMap((s) => s.items.filter((i) => i.where).map((i) => `${i.quantity > 1 ? `${i.quantity} in ` : ""}${i.where}`));
              return (
                <li key={l.key}>
                  <div className="grow">
                    <div className="t">{l.product.name} <ReadyBadge status={l.status} />{l.needed_soon && <span className="badge">needed soon</span>}</div>
                    <div className="s">{l.quantity}{l.unit ? ` ${l.unit}` : ""} per service · for {l.tasks.map((t, n) => (
                      <span key={t.id}>{n ? ", " : ""}{edit ? <a href="#" onClick={(e) => { e.preventDefault(); const task = taskById(t.id); if (task) setSheet({ kind: "parts", task }); }}>{t.title}</a> : t.title}</span>
                    ))}</div>
                    {where.length > 0 && <div className="s">Kept in: {where.slice(0, 3).join("; ")}</div>}
                    {l.buy && <div className="s" style={{ color: "var(--warn)" }}>Buy: {l.buy.quantity} × {l.buy.name}</div>}
                    {edit && l.status !== "in_stock" && !l.product.is_generic && (
                      <div className="s">Only this exact part, or a standard it's linked to, counts as stock.{" "}
                        <a href="#" onClick={(e) => { e.preventDefault(); setSheet({ kind: "standard", part: l.product }); }}>Use a standard I have…</a></div>
                    )}
                    {edit && l.status !== "in_stock" && l.product.is_generic && (
                      <div className="s">{l.status === "uncertain" ? "Some of what you have can't be compared in " + (l.unit || "this unit") + " yet." : "Only things linked to this standard count as stock."}{" "}
                        <a href="#" onClick={(e) => { e.preventDefault(); setSheet({ kind: "meets", part: l.product, unit: l.unit }); }}>It's something I have…</a></div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {o.plan.manuals.length > 0 && <ManualsSection itemId={itemId} manuals={o.plan.manuals} edit={edit} onChanged={refresh} />}

      {/* Lifecycle, purchase, warranty, costs */}
      <Section title="Details">
        <div className="grid two">
          {it.purchase_date && <div><b>Bought</b><div>{fmtDate(it.purchase_date)}{it.purchase_price ? `, ${money(it.purchase_price, it.currency || me.app.currency)}` : ""}{p.acquired_from ? ` from ${p.acquired_from}` : it.retailer ? ` from ${it.retailer}` : ""}</div></div>}
          {o.warranty && <div><b>Warranty</b><div style={{ color: o.warranty.active ? undefined : "var(--muted)" }}>{o.warranty.active ? `Until ${fmtDate(o.warranty.expires)} (${o.warranty.days_left} days)` : `Ended ${fmtDate(o.warranty.expires)}`}</div></div>}
          {engine && <div><b>Engine</b><div>{engine}{p.engine_serial ? ` · ${p.engine_serial}` : ""}</div></div>}
          {p.fuel_type && <div><b>Fuel</b><div>{p.fuel_type}</div></div>}
          {o.costs.total === null
            ? <div><b>Maintenance</b><div>{o.costs.services} service{o.costs.services === 1 ? "" : "s"}</div></div>
            : <div><b>Maintenance spent</b><div>{money(o.costs.total, me.app.currency) || "—"} over {o.costs.services} service{o.costs.services === 1 ? "" : "s"}</div></div>}
        </div>
        <div style={{ marginTop: 10 }}>
          <div className="row between"><b>Home Assistant</b>{edit && <button className="btn small ghost" onClick={() => setSheet({ kind: "entity" })}>Link an entity</button>}</div>
          {o.entities.length ? (
            <ul className="list">
              {o.entities.map((e) => (
                <li key={e.entity_id}>
                  <div className="grow">
                    <div className="t">{e.label || e.state?.name || e.purpose_label} <span className="s">· {e.purpose_label}{e.meter ? " (feeds maintenance)" : ""}</span></div>
                    <div className="s mono">{e.entity_id}</div>
                    <div className="s" style={{ color: e.error || !e.state?.available ? "var(--warn)" : undefined }}>
                      {e.error || (e.state?.available ? `${e.state.value}${e.state.unit ? ` ${e.state.unit}` : ""}` : "unavailable right now")}</div>
                  </div>
                  {edit && <button className="iconbtn" aria-label={`Unlink ${e.entity_id}`} disabled={busy} onClick={async () => {
                    if (window.confirm(`Unlink ${e.entity_id}? Readings already recorded are kept.`) && await run(() => api.del(`equipment/${itemId}/entities/${e.entity_id}`), "Unlinked")) refresh();
                  }}>✕</button>}
                </li>
              ))}
            </ul>
          ) : <p className="muted s" style={{ margin: "4px 0 0" }}>None linked. Link a runtime sensor to count operating hours, or a battery, energy or smart-plug entity to see it here.</p>}
        </div>
        {p.specs.length > 0 && <div className="s" style={{ marginTop: 8 }}>{p.specs.filter((s) => s.value).map((s) => `${s.label}: ${s.value}`).join(" · ")}</div>}
      </Section>

      {/* Meter, readings, sensors, service history, editing: the existing maintenance tools */}
      <EquipmentSection key={doAction || "-"} itemId={itemId} edit={edit} hideTasks reloadKey={key} onChanged={refresh}
        initial={doAction === "meter" || doAction === "service" ? doAction : undefined} />
      {sheet?.kind === "entity" && <EntitySheet itemId={itemId} onClose={close} onDone={done} />}

      {sheet?.kind === "done" && sheet.task && summary.data && (
        <ServiceSheet itemId={itemId} task={sheet.task} summary={summary.data} needs={sheet.task.parts} onClose={close} onDone={done} />
      )}
      {(sheet?.kind === "edit" || sheet?.kind === "add") && <TaskSheet itemId={itemId} task={sheet.kind === "edit" ? sheet.task : undefined} parts={sheet.kind === "edit" ? sheet.task?.parts : undefined} onClose={close} onDone={done} />}
      {sheet?.kind === "pick" && (
        <Sheet title="Which task's parts?" onClose={close}>
          <p className="muted" style={{ marginTop: 0 }}>Parts belong to the job that uses them. Choose a task to add, change or remove its parts and consumables.</p>
          <ul className="list">
            {allTasks.filter((t) => !t.not_applicable).map((t) => (
              <li key={t.id} onClick={() => setSheet({ kind: "parts", task: t })} style={{ cursor: "pointer" }}>
                <div className="grow"><div className="t">{t.title}</div>
                  <div className="s">{t.parts.length ? t.parts.map((l) => l.product.name).join(", ") : "No parts yet"}</div></div>
              </li>
            ))}
          </ul>
          <button className="btn block" onClick={() => setSheet({ kind: "add" })}>Add a task with its parts</button>
        </Sheet>
      )}
      {sheet?.kind === "parts" && sheet.task && <TaskPartsSheet taskId={sheet.task.id} title={sheet.task.title} rows={sheet.task.parts || []} onClose={close} onDone={done} />}
      {sheet?.kind === "standard" && sheet.part && <StandardSheet part={sheet.part} onClose={close} onDone={done}
        onGeneric={(p) => { refresh(); setSheet({ kind: "meets", part: p, unit: o?.parts.find((x) => x.product.id === p.id)?.unit ?? null }); }} />}
      {sheet?.kind === "meets" && sheet.part && <MeetsSheet standard={sheet.part} unit={sheet.unit ?? null} onClose={close} onDone={done} />}
      {sheet?.kind === "manual" && <ManualSheet itemId={itemId} onClose={close} onDone={done} />}
    </div>
  );
}

/** Say that a specific part (from the manual, say) meets one of your
 * standards, so your stock of the standard counts for it. */
function StandardSheet({ part, onClose, onDone, onGeneric }: { part: PartBrief; onClose: () => void; onDone: () => void; onGeneric: (p: PartBrief) => void }) {
  const list = useApi(() => api.get<PartBrief[]>("parts/standards"), []);
  const [q, setQ] = useState("");
  const { busy, run } = useAction();
  const pick = async (std: PartBrief) => {
    if (await run(() => api.post(`products/${part.id}/links`, { target_id: std.id, kind: "meets", status: "confirmed" }),
      `${part.name} now counts your ${std.name}`)) onDone();
  };
  const shown = (list.data || []).filter((s) => !q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Sheet title="Use a standard I have" onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>Choose the standard that <b>{part.name}</b> meets. Everything you have of that standard (and any brand linked to it) then counts as stock for this part. Only choose one that really fits: a spark plug's thread, reach and heat range, an oil's grade.</p>
      <input placeholder="Search your standards" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your standards" />
      <ErrorBox error={list.error} />
      {!list.data ? <Spinner /> : shown.length ? (
        <ul className="list" style={{ marginTop: 8 }}>
          {shown.map((s) => (
            <li key={s.id}><button type="button" className="linkish grow" style={{ textAlign: "left", textDecoration: "none" }} disabled={busy} onClick={() => pick(s)}>
              <div className="t">{s.name}</div>
              <div className="s">{Object.entries(s.specs || {}).map(([k, v]) => `${k}: ${v}`).join(" · ") || "No specifications"}</div>
            </button></li>
          ))}
        </ul>
      ) : <Empty>No standards yet. Mark an item as a standard in its <b>Part details</b> (e.g. "Spark plug, 14 mm, RN9YC").</Empty>}
      <div className="notice" style={{ marginTop: 10 }}>
        Not a particular brand at all (“{part.name}” just means any of the right grade)?{" "}
        <button type="button" className="linkish" disabled={busy} onClick={async () => {
          if (await run(() => api.put(`products/${part.id}/parts`, { is_generic: true }), `${part.name} is now a standard`)) onGeneric({ ...part, is_generic: true });
        }}>Make it a standard and choose what I have</button>
      </div>
    </Sheet>
  );
}

interface ManualFile { id: number; name: string | null; url: string; role: string | null; role_label: string | null; priority: number | null; position: number }

const MANUAL_ROLES: [string, string][] = [["", "What is it?"], ["operator", "Operator's manual"], ["engine", "Engine manual"],
  ["service", "Service / shop manual"], ["parts", "Parts list"], ["other", "Other"]];

/** The item's manuals in priority order: when two say different things
 * about the same job (the operator's manual and the engine manual), the one
 * higher up wins. */
function ManualsSection({ itemId, manuals, edit, onChanged }: { itemId: number; manuals: ManualFile[]; edit: boolean; onChanged: () => void }) {
  const { busy, run } = useAction();
  const save = async (list: { id: number; role: string | null }[], msg: string) => {
    if (await run(() => api.put(`equipment/${itemId}/manuals`, { order: list.map((m) => ({ attachment_id: m.id, role: m.role || null })) }), msg)) onChanged();
  };
  const rows = manuals.map((m) => ({ id: m.id, role: m.role }));
  const move = (i: number, d: number) => {
    const next = [...rows];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    save(next, "Order saved");
  };
  return (
    <Section title={manuals.length > 1 ? "Manuals (first one wins)" : "Manual"}>
      {manuals.length > 1 && <p className="muted" style={{ marginTop: 0 }}>When manuals disagree about a job (say the operator's manual and the engine manual give different oil intervals), the one higher in this list wins. Reading a lower one never overrides it.</p>}
      <ul className="list">
        {manuals.map((m, i) => (
          <li key={m.id} style={{ flexWrap: "wrap" }}>
            {manuals.length > 1 && <span className="badge">{i + 1}</span>}
            <div className="grow">
              <a href={url(m.url)} target="_blank" rel="noreferrer"><BookOpen size={14} style={{ verticalAlign: "-2px" }} /> {m.name || "Manual"}</a>
              {!edit && m.role_label && <div className="s">{m.role_label}</div>}
            </div>
            {edit && (
              <span className="row" style={{ gap: 6 }}>
                <select aria-label={`What ${m.name || "this manual"} covers`} value={m.role || ""} disabled={busy}
                  onChange={(e) => save(rows.map((r) => (r.id === m.id ? { ...r, role: e.target.value || null } : r)), "Saved")}>
                  {MANUAL_ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                {manuals.length > 1 && <>
                  <button className="iconbtn" aria-label={`Move ${m.name || "manual"} up`} disabled={busy || i === 0} onClick={() => move(i, -1)}><ArrowUp size={18} /></button>
                  <button className="iconbtn" aria-label={`Move ${m.name || "manual"} down`} disabled={busy || i === manuals.length - 1} onClick={() => move(i, 1)}><ArrowDown size={18} /></button>
                </>}
              </span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

const VOLUME_OR_WEIGHT = /^(l|ml|cl|dl|gal|qt|pt|fl ?oz|oz|kg|g|lb)$/i;

/** A standard the job needs (e.g. "Engine oil SAE 10W-30") and something
 * you actually keep (a bottle of Castrol): say the bottle meets it, and how
 * much one holds when the job is measured in litres, so your stock counts. */
function MeetsSheet({ standard, unit, onClose, onDone }: { standard: PartBrief; unit: string | null; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<PartBrief[]>([]);
  const [picked, setPicked] = useState<PartBrief | null>(null);
  const [size, setSize] = useState("");
  const [sizeUnit, setSizeUnit] = useState(unit || "");
  const { busy, run } = useAction();
  const measured = !!unit && VOLUME_OR_WEIGHT.test(unit);
  useEffect(() => {
    if (picked || q.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(() => api.get<PartBrief[]>("parts/search", { q }).then((r) => setFound(r.filter((p) => !p.is_generic))).catch(() => setFound([])), 250);
    return () => clearTimeout(t);
  }, [q, picked]);
  const pick = (p: PartBrief) => {
    setPicked(p);
    setSize(p.content_quantity ? String(p.content_quantity) : "");
    setSizeUnit(p.content_unit || unit || "");
  };
  const save = async () => {
    if (!picked) return;
    const ok = await run(async () => {
      if (measured && size) await api.put(`products/${picked.id}/parts`, { content_quantity: Number(size), content_unit: sizeUnit || unit });
      return api.post(`products/${picked.id}/links`, { target_id: standard.id, kind: "meets", status: "confirmed" });
    }, `${picked.name} now counts as ${standard.name}`);
    if (ok) onDone();
  };
  return (
    <Sheet title="It's something I have" onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>The job needs <b>{standard.name}</b>, a standard: any brand that meets it will do. Choose what you keep (the bottle or box in your inventory) so it counts as stock for this and every other machine that needs the same standard.</p>
      {!picked ? (
        <>
          <input autoFocus placeholder="Search your inventory, e.g. Castrol or 10W-30" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your inventory" />
          {found.length > 0 && (
            <ul className="list" style={{ marginTop: 8 }}>
              {found.map((p) => (
                <li key={p.id}><button type="button" className="linkish grow" style={{ textAlign: "left", textDecoration: "none" }} onClick={() => pick(p)}>
                  <div className="t">{p.name}</div>
                  <div className="s">{[p.manufacturer, p.model_number, p.content_quantity ? `${p.content_quantity} ${p.content_unit || ""} each` : null].filter(Boolean).join(" · ") || "In your inventory"}</div>
                </button></li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className="stack">
          <div className="row between card" style={{ margin: 0 }}>
            <b>{picked.name}</b>
            <button type="button" className="btn small ghost" onClick={() => setPicked(null)}>Change</button>
          </div>
          {measured && (
            <div className="grid two">
              <label className="field">One holds<input type="number" inputMode="decimal" min={0} step="0.001" value={size} onChange={(e) => setSize(e.target.value)} placeholder="5" /></label>
              <label className="field">Unit<input value={sizeUnit} onChange={(e) => setSizeUnit(e.target.value)} placeholder={unit || "L"} /></label>
            </div>
          )}
          {measured && !size && <p className="muted" style={{ margin: 0 }}>Without how much one holds, the App can't tell whether you have the {unit} the job needs, so it shows "uncertain".</p>}
          <p className="muted" style={{ margin: 0 }}>Only link it if it really meets the standard (the right grade, the right spec).</p>
          <button className="btn primary block" disabled={busy} onClick={save}>Count it as {standard.name}</button>
        </div>
      )}
    </Sheet>
  );
}

function EntitySheet({ itemId, onClose, onDone }: { itemId: number; onClose: () => void; onDone: () => void }) {
  const [entity, setEntity] = useState("");
  const [purpose, setPurpose] = useState("battery");
  const [label, setLabel] = useState("");
  const [checked, setChecked] = useState<{ exists: boolean; problems: string[]; state: LinkedEntity["state"]; entity_id: string } | null>(null);
  const { busy, run } = useAction();
  const check = async () => {
    const r = await run(() => api.post<typeof checked>(`equipment/${itemId}/entities/check`, { entity_id: entity, purpose }));
    if (r) setChecked(r);
  };
  const save = async () => {
    if (await run(() => api.post(`equipment/${itemId}/entities`, { entity_id: entity, purpose, label: label || null, confirm: true }), "Linked")) onDone();
  };
  return (
    <Sheet title="Link a Home Assistant entity" onClose={onClose}>
      <div className="stack">
        <label className="field">Entity id<input value={entity} onChange={(e) => { setEntity(e.target.value.trim()); setChecked(null); }} placeholder="sensor.generator_battery" autoCapitalize="none" /></label>
        <label className="field">What it tells you
          <select value={purpose} onChange={(e) => { setPurpose(e.target.value); setChecked(null); }}>
            <option value="runtime">Operating hours (feeds maintenance)</option><option value="usage">Uses / cycles (feeds maintenance)</option>
            <option value="battery">Battery level</option><option value="energy">Energy used</option><option value="power">Power</option>
            <option value="status">On / off</option><option value="other">Something else</option>
          </select>
        </label>
        <label className="field">Name (optional)<input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} /></label>
        {!checked ? <button className="btn primary block" disabled={busy || !entity} onClick={check}>Check it</button> : (
          <>
            <div className={checked.problems.length ? "notice" : "card tight"} style={{ padding: 10 }}>
              {checked.exists ? <>Now: <b>{checked.state?.available ? `${checked.state.value}${checked.state.unit ? ` ${checked.state.unit}` : ""}` : "unavailable"}</b>{checked.state?.name ? ` (${checked.state.name})` : ""}</> : "Home Assistant doesn't know this entity."}
              {checked.problems.map((p) => <div key={p} className="s">⚠ {p}</div>)}
            </div>
            {checked.exists && <button className="btn primary block" disabled={busy} onClick={save}>{checked.problems.length ? "Link it anyway" : "Link it"}</button>}
            <p className="muted s" style={{ margin: 0 }}>Only operating-hour and use sensors change anything: they record validated readings that move maintenance due dates. Nothing else is recorded from these.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- reports

type ReportKind = "overdue" | "upcoming" | "history" | "consolidated";

export function MaintenanceReportsPage() {
  const [params, setParams] = useSearchParams();
  const kind = (params.get("kind") as ReportKind) || "overdue";
  const days = Number(params.get("days") || 30);
  const me = useMe();
  const rep = useApi(() => api.get<{ tasks?: MaintTask[]; events?: (ServiceEntry & { item: { id: number; name: string } })[]; total_cost?: number | null; equipment?: EquipmentRow[] }>(
    `maintenance/reports/${kind}`, kind === "upcoming" ? { days } : undefined), [kind, days]);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p, { replace: true }); };
  const titles: Record<ReportKind, string> = { overdue: "Overdue", upcoming: "Upcoming", history: "History", consolidated: "All equipment" };
  return (
    <div className="page">
      <div className="row between wrap">
        <h1 style={{ margin: 0 }}>Maintenance reports</h1>
        <button className="btn small" onClick={() => window.print()}><Printer size={16} /> Print</button>
      </div>
      <div className="tabs" role="tablist" style={{ margin: "12px 0" }}>
        {(Object.keys(titles) as ReportKind[]).map((k) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "active" : ""} onClick={() => set("kind", k)}>{titles[k]}</button>)}
      </div>
      {kind === "upcoming" && (
        <label className="field" style={{ maxWidth: 220 }}>Due within
          <select value={days} onChange={(e) => set("days", e.target.value)}><option value="7">a week</option><option value="14">two weeks</option><option value="30">a month</option><option value="90">3 months</option><option value="365">a year</option></select>
        </label>
      )}
      <div className="card tight">
        {rep.error && !rep.data ? <ErrorBox error={rep.error} retry={rep.reload} /> : !rep.data || rep.loading ? <Spinner /> : kind === "history" ? (
          rep.data.events?.length ? (
            <>
              <ul className="list">{rep.data.events.map((e) => (
                <li key={e.id}><div className="grow">
                  <div className="t"><Link to={`/equipment/${e.item.id}`}>{e.item.name}</Link>: {e.title}</div>
                  <div className="s">{fmtDate(e.performed_on)}{e.hours !== null ? ` · ${e.hours} h` : ""}{e.performed_by ? ` · ${e.performed_by}` : ""}
                    {(e.labor_cost || e.parts_cost) ? ` · ${money((e.labor_cost || 0) + (e.parts_cost || 0), e.currency || me.app.currency)}` : ""}</div>
                  {e.parts.length > 0 && <div className="s">Parts: {e.parts.map((p) => `${p.description}${p.quantity !== 1 ? ` ×${p.quantity}` : ""}`).join(", ")}</div>}
                </div></li>))}</ul>
              {rep.data.total_cost !== null && rep.data.total_cost !== undefined
                && <div style={{ padding: 12 }}><b>Total: {money(rep.data.total_cost, me.app.currency)}</b></div>}
            </>
          ) : <Empty>No maintenance recorded in the last year.</Empty>
        ) : kind === "consolidated" ? (
          rep.data.equipment?.length ? <ul className="list">{rep.data.equipment.map((r) => (
            <li key={r.id}><Link to={`/equipment/${r.id}`} className="grow" style={{ display: "block" }}>
              <div className="t">{r.name} {r.attention !== "ok" && <AttnBadge a={r.attention} n={r.attention === "overdue" ? r.overdue : r.due_soon} />}</div>
              <div className="s">{r.tasks} task{r.tasks === 1 ? "" : "s"} · next: {nextText(r.next)} · {PLAN_TEXT[r.plan]}</div>
              <div className="s">{r.last_service ? `Last service ${fmtDate(r.last_service.on)} (${r.last_service.title})` : "No service recorded"}{r.hours !== null ? ` · ${r.hours} h` : ""}</div>
            </Link></li>))}</ul> : <Empty>No equipment yet.</Empty>
        ) : rep.data.tasks?.length ? (
          <ul className="list">{rep.data.tasks.map((t) => (
            <li key={t.id}><div className="grow">
              <div className="t"><Link to={`/equipment/${t.item?.id}`}>{t.item?.name}</Link>: {t.title} <TaskBadge t={t} /></div>
              <div className="s">{dueText(t)}{t.last_done_on ? ` · last ${fmtDate(t.last_done_on)}` : ""}</div>
            </div></li>))}</ul>
        ) : <Empty>{kind === "overdue" ? "Nothing is overdue." : "Nothing due in that time."}</Empty>}
      </div>
      <p className="muted s"><FileText size={12} /> Each piece of equipment's own printable checklist is on its page (Print checklist).</p>
    </div>
  );
}
