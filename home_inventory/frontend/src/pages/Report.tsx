import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { rememberList } from "../browse";
import { FileSpreadsheet, FileText, MapPin, Printer, X } from "lucide-react";
import { api, url } from "../api";
import { PlacementPicker } from "../components/PlacementPicker";
import { ValueEstimates } from "../components/ValueEstimates";
import { ErrorBox, Spinner, Thumb, fmtDate, money, useApi, useMe } from "../components/ui";

interface Row {
  item_id: number;
  place: string;
  room: string;
  name: string;
  category: string | null;
  manufacturer: string | null;
  model_number: string | null;
  serial_number: string | null;
  quantity: number;
  purchase_date: string | null;
  retailer: string | null;
  unit_price: string | null;
  currency: string | null;
  value: string | null;
  estimated_value?: string | null;
  warranty_expires: string | null;
  photos: number;
  receipts: number;
  documents: number;
  thumb_url: string | null;
}
interface Report {
  currency: string;
  count: number;
  total_value: string | null;
  unvalued: number | null;
  estimated_unvalued_total?: string;
  groups: { room: string; count: number; value: string | null; items: Row[] }[];
}

/**
 * Inventory / insurance report: everything you own grouped by room, with
 * photos, serial numbers, recorded values and paperwork - printable, or as
 * CSV / Excel.  Values are what you paid, not replacement cost.
 */
export default function ReportPage() {
  const [place, setPlace] = useState<{ location_id: number | null; container_id: number | null; label: string } | null>(null);
  const [category, setCategory] = useState("");
  const [picking, setPicking] = useState(false);
  const cats = useApi(() => api.get<{ id: number; name: string }[]>("categories"), []);
  const filters: Record<string, string | number | undefined> = {
    location_id: place?.location_id ?? undefined,
    container_id: place?.container_id ?? undefined,
    category: category || undefined,
  };
  const rep = useApi(() => api.get<Report>("reports/inventory", filters), [place?.label, category]);
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();
  const file = (fmt: string) => url(`api/v1/reports/inventory.${fmt}${qs ? `?${qs}` : ""}`);
  const r = rep.data;
  const me = useMe();
  // On a phone each room is one line (count and value) that opens on tap; printing opens them all.
  const narrow = useMemo(() => typeof window !== "undefined" && window.matchMedia?.("(max-width: 639px)").matches, []);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [printing, setPrinting] = useState(false);
  const shown = (room: string) => !narrow || printing || opened.has(room);
  const toggle = (room: string) => setOpened((o) => { const n = new Set(o); if (n.has(room)) n.delete(room); else n.add(room); return n; });
  const print = () => { setPrinting(true); window.setTimeout(() => { window.print(); setPrinting(false); }, 50); };

  return (
    <div className="page report">
      <h1 className="no-print">Inventory report</h1>
      <p className="muted no-print">For insurance or a record of what you own. Values are the prices you recorded, times quantity; where there's no price, an AI estimate (≈) is shown if you've made one. Customer equipment is never included.</p>
      <div className="row wrap no-print" style={{ gap: 6 }}>
        <button className="btn small" onClick={print}><Printer size={16} /> Print / PDF</button>
        <a className="btn small" href={file("csv")} download><FileText size={16} /> CSV</a>
        <a className="btn small" href={file("xlsx")} download><FileSpreadsheet size={16} /> Excel</a>
      </div>
      <div className="row wrap no-print" style={{ margin: "10px 0" }}>
        <button className="btn small" onClick={() => setPicking(true)}><MapPin size={16} /> {place ? place.label : "Everywhere"}</button>
        {place && <button className="btn small ghost" onClick={() => setPlace(null)} aria-label="Everywhere"><X size={16} /></button>}
        <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: "auto" }} aria-label="Category">
          <option value="">All categories</option>
          {cats.data?.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
        </select>
      </div>
      {me.can_edit && <div className="no-print"><ValueEstimates onFinished={rep.reload} /></div>}
      <ErrorBox error={rep.error} />
      {rep.loading && !r ? <Spinner /> : r && (
        <>
          <div className="report-head">
            <h2 className="print-only">Home inventory{place ? ` — ${place.label}` : ""}{category ? ` — ${category}` : ""}</h2>
            <div className="grid stats">
              <div className="stat"><div className="v">{r.count}</div><div className="l">Items</div></div>
              {r.total_value !== null && <div className="stat"><div className="v" style={{ fontSize: "1.2rem" }}>{money(r.total_value, r.currency)}</div><div className="l">Recorded value</div></div>}
              {(r.unvalued ?? 0) > 0 && <div className="stat"><div className="v">{r.unvalued}</div><div className="l">Without a price</div></div>}
              {Number(r.estimated_unvalued_total || 0) > 0 && <div className="stat"><div className="v" style={{ fontSize: "1.2rem" }}>≈ {money(r.estimated_unvalued_total!, r.currency)}</div><div className="l">AI estimate for items without a price</div></div>}
            </div>
            <p className="muted print-only">Generated {new Date().toLocaleString()}</p>
          </div>
          {r.groups.map((g) => (
            <section key={g.room} className="card tight report-room">
              <button type="button" className="card-title room-toggle" style={{ padding: "14px 16px 0" }} aria-expanded={shown(g.room)}
                onClick={() => narrow && toggle(g.room)} disabled={!narrow}>
                <h2>{g.room}</h2>
                <span className="muted">{g.count} item{g.count === 1 ? "" : "s"}{g.value !== null ? ` · ${money(g.value, r.currency)}` : ""}</span>
              </button>
              {shown(g.room) && <ul className="list">
                {g.items.map((it) => (
                  <li key={it.item_id}>
                    <Thumb src={it.thumb_url} />
                    <div className="grow">
                      <div className="t"><Link to={`/items/${it.item_id}`} onClick={() => rememberList({ ids: r.groups.flatMap((x) => x.items.map((y) => y.item_id)), label: "report" })}>{it.name}</Link>{it.quantity !== 1 ? ` × ${it.quantity}` : ""}</div>
                      <div className="s">{[it.manufacturer, it.model_number, it.serial_number && `S/N ${it.serial_number}`].filter(Boolean).join(" · ") || it.category || ""}</div>
                      <div className="s">{it.place}{it.purchase_date ? ` · bought ${fmtDate(it.purchase_date)}` : ""}{it.retailer ? ` at ${it.retailer}` : ""}{it.warranty_expires ? ` · warranty to ${fmtDate(it.warranty_expires)}` : ""}</div>
                      <div className="s">{it.receipts ? `${it.receipts} receipt${it.receipts === 1 ? "" : "s"}` : "No receipt"}{it.documents ? ` · ${it.documents} document${it.documents === 1 ? "" : "s"}` : ""}</div>
                    </div>
                    <div style={{ textAlign: "right", fontWeight: 600 }}>{it.value ? money(it.value, it.currency || r.currency) : it.estimated_value ? <span className="muted" title="AI estimate to replace">≈ {money(it.estimated_value, r.currency)}</span> : <span className="muted">—</span>}</div>
                  </li>
                ))}
              </ul>}
            </section>
          ))}
          {!r.count && <div className="card"><div className="empty">Nothing matches.</div></div>}
        </>
      )}
      {picking && (
        <PlacementPicker title="Report for…" onClose={() => setPicking(false)} onPick={(p) => {
          setPicking(false);
          setPlace(p.location_id === null && p.container_id === null ? null : p);
        }} />
      )}
    </div>
  );
}
