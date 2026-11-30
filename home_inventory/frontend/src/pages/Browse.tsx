import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { TagsSection } from "./Tags";
import { AlertTriangle, BellRing, Box, Camera, ChevronDown, ChevronRight, ClipboardCheck, FileSpreadsheet, Images, Map as MapIcon, MapPin, Package, Pencil, Plus, Printer, QrCode, RotateCw, ScanBarcode, Search as SearchIcon, Sparkles, Trash2 } from "lucide-react";
import { api, qrImageUrl, type Dashboard, type Item, type LocationDetail, type LocationNode, type Scan, type SearchResult } from "../api";
import { rememberList } from "../browse";
import { ScanReview, scanPlaceholder } from "../components/PhotoInventory";
import { SelectableItems } from "../components/BulkActions";
import { LocationImportSheet } from "../components/LocationImport";
import { PlacementPicker } from "../components/PlacementPicker";
import { ContainerFormSheet } from "./Containers";
import { ContainerRow, Empty, ErrorBox, ItemRow, Section, Sheet, Spinner, fmtDate, money, useAction, useApi, useMe, useToast } from "../components/ui";

export function SearchBox({ hero, initial = "" }: { hero?: boolean; initial?: string }) {
  const [q, setQ] = useState(initial);
  const nav = useNavigate();
  useEffect(() => setQ(initial), [initial]);
  return (
    <form className={`searchbox ${hero ? "hero" : ""}`} onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`); }} role="search">
      <SearchIcon size={20} />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={hero ? 'Ask: "Where are my axle stands?"' : "Search inventory"} aria-label="Search inventory" enterKeyHint="search" />
    </form>
  );
}

type Checkup = { type: "location" | "container"; id: number; name: string; path: string; things: number; last_checked: string | null; days: number | null };

/** "What do I need to take care of?": the most urgent groups, linking to the full list. */
function AttentionCard() {
  const a = useApi(() => api.get<{ groups: { key: string; title: string; severity: string; count: number }[]; urgent: number; soon: number }>("attention"), []);
  if (!a.data || !(a.data.urgent + a.data.soon)) return null;
  const top = a.data.groups.filter((g) => g.severity !== "info").slice(0, 4);
  return (
    <Link to="/attention" className="card" style={{ display: "block", marginBottom: 14, color: "inherit" }}>
      <div className="row between"><b><BellRing size={16} style={{ verticalAlign: "-3px" }} /> Needs attention</b><span className="badge" style={{ background: a.data.urgent ? "var(--danger)" : "var(--warn)", color: "#fff" }}>{a.data.urgent + a.data.soon}</span></div>
      {top.map((g) => <div key={g.key} className="s" style={{ color: g.severity === "urgent" ? "var(--danger)" : undefined }}>{g.count} · {g.title}</div>)}
    </Link>
  );
}

/** This month's shelf check-up: the place that most needs a fresh photo. */
function CheckupCard() {
  const c = useApi(() => api.get<{ places: Checkup[] }>("checkups", { limit: 3 }), []);
  const p = c.data?.places[0];
  if (!p || (p.days !== null && p.days < 30)) return null;
  const to = p.type === "container" ? `/containers/${p.id}` : `/locations/${p.id}`;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="row between wrap" style={{ gap: 8 }}>
        <div>
          <b>Shelf check-up</b>
          <div className="s">{p.path} · {p.things} thing{p.things === 1 ? "" : "s"} · {p.days === null ? "never photographed" : `last photographed ${p.days} days ago`}</div>
          <div className="s muted">One photo inventory shows what's new, missing or moved.</div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <Link className="btn small primary" to={to}><Camera size={16} /> Photo</Link>
          <Link className="btn small" to={`/verify?${p.type}=${p.id}`}><ClipboardCheck size={16} /> Check it</Link>
        </div>
      </div>
      {(c.data?.places.length ?? 0) > 1 && <div className="s" style={{ marginTop: 6 }}>Next: {c.data!.places.slice(1).map((x) => x.name).join(", ")}</div>}
    </div>
  );
}

export function DashboardPage() {
  const me = useMe();
  const d = useApi(() => api.get<Dashboard>("dashboard"), []);
  const s = d.data?.stats;
  return (
    <div className="page">
      <SearchBox hero />
      {/* On a phone these are in the bottom bar and its + button, so only on wider screens. */}
      <div className="quick dash-actions" style={{ margin: "14px 0" }}>
        {me.can_edit && <Link to="/add"><span className="ico"><Plus size={20} /></span>Add item</Link>}
        <Link to="/scan"><span className="ico"><ScanBarcode size={20} /></span>Scan a barcode or label</Link>
        {me.can_edit && <Link to="/containers?new=1"><span className="ico"><Box size={20} /></span>Add container</Link>}
        {me.can_edit && <Link to="/capture"><span className="ico"><Camera size={20} /></span>Quick photos</Link>}
      </div>
      <div style={{ height: 14 }} className="show-sm" />
      <ErrorBox error={d.error} />
      {!s ? <Spinner /> : (
        <>
          <AttentionCard />
          {me.can_edit && <CheckupCard />}
          <div className="grid stats" style={{ marginBottom: 14 }}>
            <Link className="stat" to="/items"><div className="v">{s.total_items}</div><div className="l">Items</div></Link>
            <Link className="stat" to="/containers"><div className="v">{s.containers}</div><div className="l">Containers</div></Link>
            <Link className={`stat ${s.loans_overdue ? "alert" : ""}`} to="/loans"><div className="v">{s.on_loan}</div><div className="l">On loan{s.loans_overdue ? ` · ${s.loans_overdue} overdue` : ""}</div></Link>
            <Link className={`stat ${s.expired ? "alert" : ""}`} to="/reports/warranties?tab=expiry"><div className="v">{s.expiring_soon + s.expired}</div><div className="l">Expiring / expired</div></Link>
            {(s.repairs_awaiting_pickup ?? 0) > 0 && <Link className="stat" to="/repairs"><div className="v" style={{ color: "var(--ok)" }}>{s.repairs_awaiting_pickup}</div><div className="l">Repairs ready for pickup</div></Link>}
            {(s.maintenance_overdue ?? 0) > 0 && <Link className="stat alert" to="/maintenance"><div className="v">{s.maintenance_overdue}</div><div className="l">Maintenance overdue</div></Link>}
            {(s.unsorted_photos ?? 0) > 0 && <Link className="stat" to="/sort"><div className="v" style={{ color: "var(--primary)" }}>{s.unsorted_photos}</div><div className="l">To sort (no place yet)</div></Link>}
            {s.needs_details > 0 && <Link className="stat" to="/to-finish"><div className="v" style={{ color: "var(--primary)" }}>{s.needs_details}</div><div className="l">To finish (quick photos)</div></Link>}
            {s.low_stock > 0 && <Link className="stat alert" to="/shopping"><div className="v">{s.low_stock}</div><div className="l">Running low</div></Link>}
            {s.total_value > 0 && <div className="stat"><div className="v" style={{ fontSize: "1.2rem" }}>{money(s.total_value, s.currency)}</div><div className="l">Recorded value</div></div>}
          </div>
          {d.data!.loans.length > 0 && (
            <Section title="Out on loan" action={<Link to="/loans">All</Link>} tight>
              <div className="list">{d.data!.loans.map((l) => <ItemRow key={l.id} item={l.item} right={<div className="s" style={{ textAlign: "right" }}>{l.borrower}<br />{l.expected_return ? `due ${fmtDate(l.expected_return)}` : ""}</div>} />)}</div>
            </Section>
          )}
          {(d.data!.expiring.length > 0 || d.data!.low_stock.length > 0) && (
            <Section title="Use soon & restock" action={<Link to="/reports/warranties?tab=expiry">All</Link>} tight>
              <div className="list">
                {d.data!.expiring.map((i) => <ItemRow key={i.id} item={i} right={<div className="s" style={{ textAlign: "right" }}>{i.expired ? "expired" : "expires"}<br />{fmtDate(i.expires_on)}</div>} />)}
                {d.data!.low_stock.map((p) => (
                  <Link key={`p${p.product_id}`} to={p.item_id ? `/items/${p.item_id}` : "/items"}>
                    <AlertTriangle size={22} color="var(--warn)" />
                    <div className="grow"><div className="t">{p.name}</div><div className="s">Running low — {p.quantity} left (alert below {p.min_quantity})</div></div>
                  </Link>
                ))}
              </div>
            </Section>
          )}
          {d.data!.warranties.length > 0 && (
            <Section title="Warranties ending soon" action={<Link to="/reports/warranties">All</Link>} tight>
              <div className="list">{d.data!.warranties.map((i) => <ItemRow key={i.id} item={i} right={<div className="s">{fmtDate(i.warranty_expires)}</div>} />)}</div>
            </Section>
          )}
          {s.total_items === 0 && (
            <Section title="Getting started">
              <p className="muted" style={{ margin: 0 }}>Create your places first (e.g. House › Garage › Rack 1) under <Link to="/locations">Locations</Link>, then add containers and items. Recent changes are under <Link to="/activity">Activity history</Link> in the menu.</p>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

export function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get("q") || "";
  const r = useApi(() => (q ? api.get<SearchResult>("search", { q }) : Promise.resolve(null)), [q]);
  return (
    <div className="page">
      <SearchBox hero initial={q} />
      <div style={{ height: 14 }} />
      {!q ? <Empty>Try “How many USB-C chargers do I own?”, “Find my Christmas decorations” or “Did I lend anyone my impact wrench?”</Empty> : r.error && !r.data ? <ErrorBox error={r.error} retry={r.reload} /> : r.loading ? <Spinner /> : (
        <>
          <ErrorBox error={r.error} />
          {r.data && (
            <>
              <div className="answer">
                {r.data.answer}
                {r.data.interpretation.by.startsWith("ai") && <div className="muted" style={{ fontSize: ".8rem", marginTop: 4 }}><Sparkles size={12} /> Question interpreted by AI; results come from your inventory.</div>}
              </div>
              <SelectableItems items={r.data.results} onChanged={r.reload} resetKey={params.get("q") || ""} empty={<Empty>No matches.</Empty>} />
            </>
          )}
        </>
      )}
    </div>
  );
}

export function ItemsPage() {
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const sort = params.get("sort") || "name";
  const status = params.get("status") || "";
  const loose = params.get("loose") === "1";
  const cats = useApi(() => api.get<{ id: number; name: string; item_count: number }[]>("categories"), []);
  const category = params.get("category") || "";
  const filters = { q, sort, status, category, loose: loose || undefined };
  const key = JSON.stringify(filters);
  useEffect(() => { rememberList({ filters }); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const PAGE = 100;
  const list = useApi(() => api.get<{ total: number; items: Item[] }>("items", { ...filters, limit: PAGE }), [key]);
  // Further pages are appended to the first one ("Show more").
  const [more, setMore] = useState<Item[]>([]);
  useEffect(() => setMore([]), [list.data]);
  const shown = [...(list.data?.items || []), ...more];
  const loadMore = async () => {
    const r = await api.get<{ total: number; items: Item[] }>("items", { ...filters, limit: PAGE, offset: shown.length });
    setMore((m) => [...m, ...r.items]);
  };
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  const [showFilters, setShowFilters] = useState(false);
  const activeFilters = [category, status, sort !== "name" ? sort : "", loose ? "1" : ""].filter(Boolean).length;
  return (
    <div className="page">
      <div className="row between"><h1>Items</h1>{me.can_edit && <Link className="btn primary" to="/add"><Plus size={18} /> New item</Link>}</div>
      <div className="row" style={{ gap: 8 }}>
        <input className="grow" placeholder="Filter by name, maker, model, serial…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="btn show-sm-flex" aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}>
          Filters{activeFilters ? ` (${activeFilters})` : ""}
        </button>
      </div>
      <div className={`row wrap item-filters ${showFilters ? "open" : ""}`} style={{ margin: "10px 0" }}>
        <select value={category} onChange={(e) => set("category", e.target.value)} style={{ width: "auto", flex: 1 }}>
          <option value="">All categories</option>
          {cats.data?.map((c) => <option key={c.id} value={c.name}>{c.name} ({c.item_count})</option>)}
        </select>
        <select value={status} onChange={(e) => set("status", e.target.value)} style={{ width: "auto", flex: 1 }}>
          <option value="">Any status</option><option value="stored">In storage</option><option value="in_use">In use</option><option value="temporarily_relocated">Temporarily moved</option><option value="on_loan">Lent out</option><option value="missing">Missing</option>
        </select>
        <select value={sort} onChange={(e) => set("sort", e.target.value)} style={{ width: "auto", flex: 1 }}>
          <option value="name">A–Z</option><option value="location">Location</option><option value="recent">Recently changed</option><option value="created">Newest</option>{me.can_edit && <option value="value">Value</option>}<option value="warranty">Warranty end</option><option value="expiry">Expiry date</option>
        </select>
        <label className="check"><input type="checkbox" checked={loose} onChange={(e) => set("loose", e.target.checked ? "1" : "")} /> Loose only</label>
      </div>
      {list.error && !list.data ? <ErrorBox error={list.error} retry={list.reload} /> : list.loading && !list.data ? <Spinner /> : (
        <SelectableItems
          items={shown}
          total={list.data?.total}
          groupByPlace={sort === "location"}
          onChanged={list.reload}
          onLoadMore={loadMore}
          allIds={() => api.get<{ ids: number[] }>("items/ids", filters).then((r) => r.ids)}
          resetKey={key}
          empty={<Empty>No items.</Empty>}
        />
      )}
      {list.data && (
        <p className="muted row between">
          <span>{list.data.total} record{list.data.total === 1 ? "" : "s"}</span>
          <span className="row" style={{ gap: 12 }}>
            {me.can_edit && <Link to="/duplicates">Possible duplicates</Link>}
            {me.can_edit && <Link to="/deleted">Recently deleted</Link>}
          </span>
        </p>
      )}
    </div>
  );
}

function TreeNode({ n }: { n: LocationNode }) {
  const [open, setOpen] = useState(true);
  return (
    <li>
      <div className="tree-row">
        {n.children.length ? <button className="iconbtn" style={{ width: 28, height: 28 }} onClick={() => setOpen(!open)} aria-label={open ? "Collapse" : "Expand"}>{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button> : <span style={{ width: 28 }} />}
        <MapPin size={16} className="muted" />
        <Link to={`/locations/${n.id}`}>{n.name}</Link>
        <span className="muted" style={{ fontSize: ".8rem" }}>{n.item_count ? `${n.item_count} loose` : ""}{n.container_count ? ` ${n.container_count} ctr` : ""}</span>
      </div>
      {open && n.children.length > 0 && <ul className="tree">{n.children.map((c) => <TreeNode key={c.id} n={c} />)}</ul>}
    </li>
  );
}

export function LocationsPage() {
  const me = useMe();
  const tree = useApi(() => api.get<LocationNode[]>("locations/tree"), []);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  return (
    <div className="page">
      <div className="row between wrap" style={{ marginBottom: 6 }}>
        <h1 style={{ margin: 0 }}>Locations</h1>
        {me.can_edit && (
          <div className="row wrap">
            <button className="btn" onClick={() => setImporting(true)}><FileSpreadsheet size={18} /> Import from Excel</button>
            <button className="btn primary" onClick={() => setAdding(true)}><Plus size={18} /> New location</button>
          </div>
        )}
      </div>
      <p className="muted">Nest places as deep as you like: Property › Shed › Right side › Ground level. Items can live directly in a location (shelves, drawers, workbenches) or in containers.</p>
      <div className="card">
        {tree.error && !tree.data ? <ErrorBox error={tree.error} retry={tree.reload} /> : tree.loading && !tree.data ? <Spinner /> : tree.data?.length ? <ul className="tree tree-root">{tree.data.map((n) => <TreeNode key={n.id} n={n} />)}</ul> : <Empty>No locations yet. Add them one by one, or use <b>Import from Excel</b> to create your whole hierarchy at once.</Empty>}
      </div>
      {adding && <LocationFormSheet onClose={() => setAdding(false)} onSaved={() => { setAdding(false); tree.reload(); }} />}
      {importing && <LocationImportSheet onClose={() => setImporting(false)} onDone={() => { setImporting(false); tree.reload(); }} />}
    </div>
  );
}

const KINDS = ["Property", "Building", "Room", "Area", "Rack", "Shelf", "Drawer", "Cabinet", "Closet", "Workbench", "Tool rack", "Wall"];

function LocationFormSheet({ parentId, parentPath, loc, onClose, onSaved }: {
  parentId?: number | null; parentPath?: string; loc?: LocationDetail; onClose: () => void; onSaved: (id: number) => void;
}) {
  const [name, setName] = useState(loc?.name || "");
  const [kind, setKind] = useState(loc?.kind || "");
  const [desc, setDesc] = useState(loc?.description || "");
  // A new place goes inside the one it was started from, unless changed to the top level.
  const [inside, setInside] = useState<number | null>(parentId ?? null);
  const { busy, run } = useAction();
  const title = loc ? "Edit location" : inside ? `New location inside ${parentPath || "this location"}` : "New top-level location";
  return (
    <Sheet title={title} onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        const body = { name, kind: kind || null, description: desc || null };
        const r = loc ? await run(() => api.patch<{ id: number }>(`locations/${loc.id}`, body), "Saved") : await run(() => api.post<{ id: number }>("locations", { ...body, parent_id: inside }), "Location added");
        if (r) onSaved(r.id);
      }}>
        {!loc && (
          <div className="notice row between wrap" style={{ gap: 8 }}>
            <span>{inside ? <>Goes inside <b>{parentPath || "this location"}</b>.</> : <>Goes at the <b>top level</b> (like a building or a room of its own).</>}</span>
            {parentId ? (
              <button type="button" className="btn small ghost" onClick={() => setInside(inside ? null : parentId)}>
                {inside ? "Make it top-level instead" : `Put it inside ${parentPath || "this location"}`}
              </button>
            ) : null}
          </div>
        )}
        <label className="field">Name<input required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Shelf 2" /></label>
        <label className="field">Kind<input list="kinds" value={kind} onChange={(e) => setKind(e.target.value)} /><datalist id="kinds">{KINDS.map((k) => <option key={k} value={k} />)}</datalist></label>
        <label className="field">Description<textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
        <button className="btn primary block" disabled={busy}>Save</button>
      </form>
    </Sheet>
  );
}

/** "Shelf · 2 boxes · 7 things" for a place inside another. */
function childSummary(c: { kind?: string | null; container_count?: number; item_count?: number }): string {
  const bits = [c.kind || ""];
  if (c.container_count) bits.push(`${c.container_count} box${c.container_count === 1 ? "" : "es"}`);
  if (c.item_count) bits.push(`${c.item_count} thing${c.item_count === 1 ? "" : "s"}`);
  if (!c.container_count && !c.item_count) bits.push("empty");
  return bits.filter(Boolean).join(" · ");
}

export function LocationDetailPage() {
  const { id } = useParams();
  const me = useMe();
  const nav = useNavigate();
  const d = useApi(() => api.get<LocationDetail>(`locations/${id}`), [id]);
  const scans = useApi(() => api.get<Scan[]>(`locations/${id}/scans`), [id]);
  const [sheet, setSheet] = useState<null | "child" | "edit" | "move" | "container" | "qr" | "scan">(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [tagReq, setTagReq] = useState(0);
  const { run } = useAction();
  const toast = useToast();
  if (d.error && !d.data) return <ErrorBox error={d.error} retry={d.reload} />;
  if (d.loading && !d.data) return <Spinner />;
  if (!d.data) return <div className="page"><ErrorBox error={d.error} /></div>;
  const l = d.data;
  const pendingScan = scans.data?.find((s) => s.status === "ready");

  // The newest confirmed photo inventory with its photo: can be looked at again
  // (e.g. so the AI also lists things it couldn't identify the first time).
  const lastPhoto = scans.data?.find((s) => s.status === "confirmed" && s.photo)?.photo || null;
  async function analyseAgain() {
    if (!lastPhoto || !window.confirm("Look at the last photo inventory photo again? Things already recorded are recognised; you review anything new before it's added.")) return;
    setSheet("scan");
    setScan(scanPlaceholder("location", l.id));
    const f = new FormData();
    f.append("attachment_id", String(lastPhoto.id));
    try {
      setScan(await api.upload<Scan>(`locations/${l.id}/scans`, f));
      scans.reload();
    } catch (e) {
      toast((e as Error).message, true);
      setSheet(null);
    }
  }

  async function analyse(file: File | File[]) {
    const list = Array.isArray(file) ? file : [file];
    if (list.length > 4) { toast("Choose up to 4 photos of the area, left to right.", true); return; }
    setSheet("scan");
    setScan(scanPlaceholder("location", l.id));
    const f = new FormData();
    if (list.length === 1) f.append("file", list[0]);
    // Several photos of a wide area, left to right: joined into one panorama.
    else list.forEach((x) => f.append("files", x));
    try {
      setScan(await api.upload<Scan>(`locations/${l.id}/scans`, f));
      scans.reload();
    } catch (e) {
      toast((e as Error).message, true);
      setSheet(null);
    }
  }
  return (
    <div className="page">
      <div className="path" style={{ marginBottom: 4 }}>{l.path_parts.slice(0, -1).map((p) => <span key={p.id} className="row" style={{ gap: 4 }}><Link to={`/locations/${p.id}`}>{p.name}</Link><ChevronRight size={12} /></span>)}</div>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <h1 style={{ flex: 1 }}>{l.name} {l.kind && <span className="badge">{l.kind}</span>}</h1>
        <button className="iconbtn" onClick={() => setSheet("qr")} aria-label="Show QR label"><QrCode size={26} /></button>
      </div>
      {l.description && <p>{l.description}</p>}
      {me.can_edit && (
        <div className="quick" style={{ marginBottom: 14 }}>
          <Link to={`/add?location_id=${l.id}&return=/locations/${l.id}`}><span className="ico"><Package size={20} /></span>Add loose item</Link>
          <Link to={`/verify?location=${l.id}`}><span className="ico"><ClipboardCheck size={20} /></span>Check this place</Link>
          {me.app.ai.enabled && (
            <label style={{ cursor: "pointer" }}>
              <span className="ico"><Sparkles size={20} /></span>Photo inventory
              <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) analyse(f); }} />
            </label>
          )}
          {me.app.ai.enabled && (
            <label style={{ cursor: "pointer" }} title="Photograph a long wall or bench in 2-4 overlapping photos, left to right">
              <span className="ico"><Images size={20} /></span>Wide area (2-4 photos)
              <input type="file" accept="image/*" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ""; if (fs.length) analyse(fs.sort((a, b) => a.lastModified - b.lastModified)); }} />
            </label>
          )}
          {me.app.ai.enabled && lastPhoto && (
            <button onClick={analyseAgain}><span className="ico"><RotateCw size={20} /></span>Last photo again</button>
          )}
          <Link to={`/capture?location_id=${l.id}`}><span className="ico"><Images size={20} /></span>Quick photos</Link>
          <button onClick={() => setSheet("container")}><span className="ico"><Box size={20} /></span>Add container</button>
          <button onClick={() => setSheet("child")}><span className="ico"><MapPin size={20} /></span>Add sub-location</button>
          <Link to={`/maps?location=${l.id}`}><span className="ico"><MapIcon size={20} /></span>Visual maps</Link>
        </div>
      )}
      {me.can_edit && pendingScan && sheet !== "scan" && (
        <div className="notice row between">
          <span>A photo inventory is waiting for review ({pendingScan.suggestions.length} suggestions).</span>
          <button className="btn small" onClick={() => { setScan(pendingScan); setSheet("scan"); }}>Review</button>
        </div>
      )}
      {me.can_edit && me.app.ai.enabled && !l.items!.length && !pendingScan && (
        <p className="muted"><Sparkles size={14} /> Tip: <b>Photo inventory</b> lists everything on this shelf from one photo for you to check.</p>
      )}
      {l.children!.length > 0 && <Section title="Inside" tight><div className="list">{l.children!.map((c) => <Link key={c.id} to={`/locations/${c.id}`}><MapPin size={20} /><div className="grow"><div className="t">{c.name}</div><div className="s">{childSummary(c)}</div></div><ChevronRight size={18} /></Link>)}</div></Section>}
      {l.containers!.length > 0 && <Section title="Containers" tight><div className="list">{l.containers!.map((c) => <ContainerRow key={c.id} c={c} />)}</div></Section>}
      {(l.items!.length > 0 || (!l.children!.length && !l.containers!.length)) && (
        <Section title={l.children!.length || l.containers!.length ? "Loose items" : "Items"} tight>
          <SelectableItems bare inPlace items={l.items!} onChanged={d.reload} empty={<Empty>Nothing here yet.</Empty>} />
        </Section>
      )}
      <TagsSection targetType="location" targetId={l.id} name={l.name} hideWhenEmpty request={tagReq} />
      {me.can_edit && <div className="add-row"><span className="muted">Add:</span><button className="chip" onClick={() => setTagReq((n) => n + 1)}><Plus size={14} /> NFC tag</button></div>}
      {l.maps!.length > 0 && <Section title="Visual maps">{l.maps!.map((m) => <Link key={m.id} className="btn" to={`/maps/${m.id}`} style={{ marginRight: 8 }}>{m.title}</Link>)}</Section>}
      {me.can_edit && (
        <div className="row wrap">
          <button className="btn" onClick={() => setSheet("edit")}><Pencil size={18} /> Edit</button>
          <button className="btn" onClick={() => setSheet("move")}>Move under…</button>
          <span className="spacer" />
          <button className="btn danger" onClick={async () => {
            if (!(await run(() => api.del(`locations/${l.id}`).then(() => true)))) return;
            const id = l.id;
            toast(`Deleted ${l.name}`, false, async () => { await api.post(`locations/${id}/restore`); nav(`/locations/${id}`); });
            nav("/locations");
          }}><Trash2 size={18} /> Delete</button>
        </div>
      )}
      {sheet === "qr" && (
        <Sheet title="QR label" onClose={() => setSheet(null)}>
          <div className="stack" style={{ alignItems: "center" }}>
            <img src={qrImageUrl("locations", l.id)} alt={`QR code ${l.qr_code}`} style={{ width: 240, background: "#fff", borderRadius: 12, padding: 8 }} />
            <div className="mono" style={{ fontSize: "1.2rem", fontWeight: 700 }}>{l.qr_code}</div>
            <p className="muted" style={{ textAlign: "center" }}>Stick this on the shelf, cabinet or drawer. Scanning it with your phone's camera shows everything stored here, including the containers.</p>
            <Link className="btn primary block" to={`/labels?locs=${l.id}`}><Printer size={18} /> Print label</Link>
          </div>
        </Sheet>
      )}
      {sheet === "scan" && scan && (
        <ScanReview scan={scan} target={{ kind: "location", id: l.id, name: l.name, items: l.items || [] }}
          onClose={() => { setSheet(null); setScan(null); d.reload(); scans.reload(); }} />
      )}
      {sheet === "child" && <LocationFormSheet parentId={l.id} parentPath={l.path} onClose={() => setSheet(null)} onSaved={(nid) => nav(`/locations/${nid}`)} />}
      {sheet === "edit" && <LocationFormSheet loc={l} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); d.reload(); }} />}
      {sheet === "container" && <ContainerFormSheet initial={{ location_id: l.id, container_id: null, label: l.path }} onClose={() => setSheet(null)} onSaved={(c) => nav(`/containers/${c.id}`)} />}
      {sheet === "move" && <PlacementPicker title="Move this location under…" allowContainers={false} topLevelLabel="Move it to the top level" onClose={() => setSheet(null)} onPick={async (p) => { setSheet(null); await run(() => api.patch(`locations/${l.id}`, { parent_id: p.location_id }), "Moved"); d.reload(); }} />}
    </div>
  );
}
