import { Fragment, Suspense, lazy, useEffect, useState, type ComponentType } from "react";
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Activity, ArrowLeft, Box, Mic, Tags, ChevronDown, ChevronRight, Copy, Handshake, Home, ListChecks, Map as MapIcon, MapPin, Menu, Package, Plus, Printer, ScanLine, Search, Settings, Trash2,  Boxes, Nfc, ShoppingCart, Camera, FileText, Route as RouteIcon, Tractor, BellRing, ClipboardCheck } from "lucide-react";
import { api, appBaseUrl, labelRef, type Me, type QrTarget } from "./api";
import { MeContext, Sheet, Spinner, ToastHost, useToast } from "./components/ui";
import { DashboardPage, ItemsPage, LocationDetailPage, LocationsPage, SearchBox, SearchPage } from "./pages/Browse";
// Quick photos stays in the main bundle: it has to open offline.
import QuickCapture from "./pages/QuickCapture";
import { startQueue, subscribe as subscribeUploads, waitingCount } from "./uploadQueue";

// The other pages load when first opened, so the app starts faster.  Once
// it's idle they're fetched in the background (and kept by the service
// worker), so they still open offline and without a wait later.
type Loader = () => Promise<Record<string, unknown>>;
const loaders: Loader[] = [];
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  loaders.push(load as Loader);
  return lazy(() => load().then((m) => ({ default: m[name] })));
}
function preloadPages() {
  const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback || ((f: () => void) => setTimeout(f, 2000));
  idle(() => { loaders.forEach((l) => l().catch(() => undefined)); });
}
loaders.push(() => import("./components/Scanner").then((m) => m.loadZxing()).then(() => ({})));
const AddItem = page(() => import("./pages/AddItem"), "default");
const ContainersPage = page(() => import("./pages/Containers"), "ContainersPage");
const ContainerDetail = page(() => import("./pages/Containers"), "ContainerDetail");
const ContainerChecklist = page(() => import("./pages/ContainerChecklist"), "ContainerChecklist");
const ItemDetail = page(() => import("./pages/ItemDetail"), "default");
const MapsPage = page(() => import("./pages/Maps"), "MapsPage");
const MapView = page(() => import("./pages/Maps"), "MapView");
const ActivityPage = page(() => import("./pages/Other"), "ActivityPage");
const LabelsPage = page(() => import("./pages/Other"), "LabelsPage");
const LoansPage = page(() => import("./pages/Other"), "LoansPage");
const SettingsPage = page(() => import("./pages/Other"), "SettingsPage");
const WarrantiesPage = page(() => import("./pages/Other"), "WarrantiesPage");
const CustomersPage = page(() => import("./pages/Customers"), "CustomersPage");
const CustomerDetailPage = page(() => import("./pages/Customers"), "CustomerDetailPage");
const RepairsPage = page(() => import("./pages/Customers"), "RepairsPage");
const RepairJobPage = page(() => import("./pages/Customers"), "RepairJobPage");
const WorkOrderPage = page(() => import("./pages/Customers"), "WorkOrderPage");
const KitsPage = page(() => import("./pages/Kits"), "KitsPage");
const KitPage = page(() => import("./pages/Kits"), "KitPage");
const ShoppingPage = page(() => import("./pages/Shopping"), "ShoppingPage");
const TagsPage = page(() => import("./pages/Tags"), "TagsPage");
const TagScanPage = page(() => import("./pages/Tags"), "TagScanPage");
const MaintenancePage = page(() => import("./pages/Maintenance"), "MaintenancePage");
const ScanPage = page(() => import("./pages/ScanPage"), "default");
const SortPhotos = page(() => import("./pages/SortPhotos"), "default");
const ReportPage = page(() => import("./pages/Report"), "default");
const DuplicatesPage = page(() => import("./pages/Duplicates"), "default");
const RecentlyDeleted = page(() => import("./components/BulkActions"), "RecentlyDeleted");
const ToFinish = page(() => import("./pages/ToFinish"), "default");
const VoiceHistoryPage = page(() => import("./pages/VoiceHistory"), "default");
const CategoriesPage = page(() => import("./pages/Categories"), "default");
const TodoPage = page(() => import("./pages/Hubs"), "TodoPage");
const LabelsTagsPage = page(() => import("./pages/Hubs"), "LabelsTagsPage");
const CleanupPage = page(() => import("./pages/Hubs"), "CleanupPage");
const CarePage = page(() => import("./pages/Hubs"), "CarePage");
const ReportsPage = page(() => import("./pages/Hubs"), "ReportsPage");
const MaintenancePlanPage = page(() => import("./pages/Hubs"), "MaintenancePlanPage");
const SeasonPage = page(() => import("./pages/Hubs"), "SeasonPage");
const PutAwayRoutePage = page(() => import("./components/TakeAway"), "PutAwayRoutePage");
const EquipmentPage = page(() => import("./pages/Equipment"), "EquipmentPage");
const MaintenanceReportsPage = page(() => import("./pages/Equipment"), "MaintenanceReportsPage");
const VerifyPage = page(() => import("./pages/Verify"), "VerifyPage");
const AttentionPage = page(() => import("./pages/Verify"), "AttentionPage");

// edit: members and up; admin: administrators; noRo: not for read-only users (nothing they can do there);
// onlyRo: only for read-only users (a second place for an entry they'd otherwise find alone under a heading).
type NavEntry = { to: string; label: string; icon: typeof Home; end?: boolean; edit?: boolean; admin?: boolean; noRo?: boolean; onlyRo?: boolean };
type NavGroup = { title: string | null; items: NavEntry[] };

// The menu before 0.45.0 ("classic"), kept so an administrator can switch back in Settings.
const CLASSIC_GROUPS: NavGroup[] = [
  { title: null, items: [
    { to: "/", label: "Home", icon: Home, end: true },
    { to: "/attention", label: "Needs attention", icon: BellRing },
    { to: "/add", label: "Add item", icon: Plus, edit: true },
    { to: "/scan", label: "Scan", icon: ScanLine },
    { to: "/capture", label: "Quick photos", icon: Camera, edit: true },
    { to: "/todo", label: "To sort & finish", icon: ListChecks, noRo: true },
    { to: "/shopping", label: "Restock & shopping", icon: ShoppingCart },
    { to: "/care", label: "Equipment & repairs", icon: Tractor },
  ] },
  { title: "Inventory", items: [
    { to: "/items", label: "Items", icon: Package },
    { to: "/containers", label: "Containers", icon: Box },
    { to: "/locations", label: "Locations", icon: MapPin },
    { to: "/kits", label: "Kits", icon: Boxes },
    { to: "/maps", label: "Visual maps", icon: MapIcon },
    { to: "/verify", label: "Check inventory", icon: ClipboardCheck, noRo: true },
    { to: "/loans", label: "Loans & borrowed", icon: Handshake },
    { to: "/put-away", label: "Put-away route", icon: RouteIcon, edit: true },
    { to: "/labels", label: "Print labels", icon: Printer, noRo: true },
    { to: "/tags", label: "NFC tags", icon: Nfc, edit: true },
  ] },
  { title: "Reports", items: [
    { to: "/reports", label: "Reports", icon: FileText },
  ] },
  { title: "Manage", items: [
    { to: "/categories", label: "Categories", icon: Tags },
    { to: "/activity", label: "Activity history", icon: Activity },
    { to: "/duplicates", label: "Possible duplicates", icon: Copy, edit: true },
    { to: "/deleted", label: "Recently deleted", icon: Trash2, edit: true },
    { to: "/settings", label: "Settings", icon: Settings, noRo: true },
  ] },
  { title: "Admin", items: [
    { to: "/voice-history", label: "Voice history", icon: Mic, admin: true },
  ] },
];
// The menu by moment of use (0.45.0, the default).  The first group has no heading.
const GROUPED_GROUPS: NavGroup[] = [
  { title: null, items: [
    { to: "/", label: "Home", icon: Home, end: true },
    { to: "/attention", label: "Needs attention", icon: BellRing },
    { to: "/add", label: "Add item", icon: Plus, edit: true },
    { to: "/scan", label: "Scan", icon: ScanLine },
  ] },
  { title: "Do now", items: [
    { to: "/todo", label: "Quick photos", icon: Camera, edit: true },
    { to: "/put-away", label: "Put-away route", icon: RouteIcon, edit: true },
    { to: "/verify", label: "Check inventory", icon: ClipboardCheck, noRo: true },
  ] },
  { title: "Find", items: [
    { to: "/items", label: "Items", icon: Package },
    { to: "/containers", label: "Containers", icon: Box },
    { to: "/locations", label: "Locations", icon: MapPin },
    { to: "/kits", label: "Kits", icon: Boxes },
    { to: "/maps", label: "Visual maps", icon: MapIcon },
    { to: "/categories", label: "Categories", icon: Tags, onlyRo: true },
  ] },
  { title: "Look after", items: [
    { to: "/care", label: "Equipment & repairs", icon: Tractor },
    { to: "/shopping", label: "Restock & shopping", icon: ShoppingCart },
    { to: "/loans", label: "Loans & borrowed", icon: Handshake },
  ] },
  { title: "Reports & history", items: [
    { to: "/reports", label: "Reports", icon: FileText },
    { to: "/activity", label: "Activity history", icon: Activity },
  ] },
  { title: "Set up", items: [
    { to: "/labels-tags", label: "Labels & tags", icon: Printer, noRo: true },
    { to: "/categories", label: "Categories", icon: Tags, noRo: true },
    { to: "/cleanup", label: "Clean-up", icon: Trash2, edit: true },
    { to: "/settings", label: "Settings", icon: Settings, noRo: true },
    { to: "/voice-history", label: "Voice history", icon: Mic, admin: true },
  ] },
];
const menuFor = (layout?: string) => (layout === "classic" ? CLASSIC_GROUPS : GROUPED_GROUPS);
// A few entries read differently by role, in the menu and as the page title:
// members' Settings has nothing to set, and read-only users see no repairs.
function roleLabel(path: string, me: Me): string | null {
  if (path === "/settings" && !me.is_admin) return "Account & about";
  if ((path === "/care" || path === "/equipment") && !me.can_edit) return "Equipment & maintenance";
  return null;
}
// Every menu destination is a top-level page: no Back arrow there.
const ROOTS = new Set(["/search", "/equipment", "/labels", "/tags", "/duplicates", "/deleted", "/capture",
  ...[...CLASSIC_GROUPS, ...GROUPED_GROUPS].flatMap((g) => g.items.map((n) => n.to))]);

// Page titles: the same words as the menu (checked by /walkthrough).
const TITLES: [RegExp, string][] = [
  [/^\/$/, "Home"], [/^\/search/, "Search"], [/^\/add/, "Add item"], [/^\/scan/, "Scan"], [/^\/items\/\d+/, "Item"], [/^\/items/, "Items"],
  [/^\/containers\/\d+\/checklist/, "Printed checklist"], [/^\/containers\/\d+/, "Container"], [/^\/containers/, "Containers"], [/^\/locations\/\d+/, "Location"], [/^\/locations/, "Locations"], [/^\/maps\/\d+/, "Map"], [/^\/maps/, "Visual maps"], [/^\/labels(?!-tags)/, "Print labels"],
  [/^\/capture/, "Quick photos"], [/^\/to-finish/, "To finish"], [/^\/sort/, "To sort"], [/^\/deleted/, "Recently deleted"], [/^\/report(?!s)/, "Inventory report"], [/^\/duplicates/, "Possible duplicates"], [/^\/maintenance\/reports/, "Maintenance reports"], [/^\/maintenance/, "Maintenance"], [/^\/kits\/\d+/, "Kit"], [/^\/tags/, "NFC tags"], [/^\/shopping/, "Restock & shopping"], [/^\/tag\//, "Tag"], [/^\/kits/, "Kits"], [/^\/customers\/\d+/, "Customer"], [/^\/customers/, "Customers"], [/^\/repairs\/\d+\/print/, "Work order"], [/^\/repairs\/\d+/, "Repair job"], [/^\/repairs/, "Repairs"], [/^\/activity/, "Activity history"], [/^\/loans/, "Loans & borrowed"], [/^\/settings/, "Settings"], [/^\/todo/, "To sort & finish"], [/^\/labels-tags/, "Labels & tags"], [/^\/cleanup/, "Clean-up"], [/^\/categories/, "Categories"], [/^\/voice-history/, "Voice history"], [/^\/care/, "Equipment & repairs"], [/^\/reports\/maintenance-plan/, "Maintenance plan"], [/^\/reports\/season/, "Season mode"], [/^\/reports\/warranties/, "Warranties & expiry"], [/^\/put-away/, "Put-away route"], [/^\/verify/, "Check inventory"], [/^\/attention/, "Needs attention"], [/^\/equipment\/\d+/, "Equipment"], [/^\/equipment/, "Equipment & repairs"], [/^\/reports/, "Reports"],
];

/** QR labels can encode `<base>?c=CODE`; open the container when launched that way. */
/**
 * Open the container or location a QR label points at.
 *
 * Labels encode https://<home assistant>/<app panel>/c/<code> (or /l/ for
 * locations).  Home Assistant opens the App's panel and passes the
 * "/c/<code>" tail to the App via its iframe properties message; the page
 * is same-origin, so the top-level address is also checked directly.
 */
function DeepLink() {
  const nav = useNavigate();
  const toast = useToast();
  useEffect(() => {
    let handled = "";
    const open = async (source: string, fromTop: boolean) => {
      const ref = labelRef(source);
      if (!ref || handled === `${ref.kind}${ref.code}`) return;
      handled = `${ref.kind}${ref.code}`;
      if (ref.kind === "R") {
        try {
          const job = await api.get<{ id: number }>(`repair-jobs/by-number/${encodeURIComponent(ref.code)}`);
          nav(`/repairs/${job.id}`, { replace: true });
        } catch (e) {
          toast((e as Error).message, true);
        }
        return;
      }
      if (ref.kind === "N") {
        // NFC tag: the tag page resolves it (login still required) and offers actions.
        nav(`/tag/${ref.code}`, { replace: true });
        const base = appBaseUrl();
        if (fromTop && base) window.parent.postMessage({ type: "home-assistant/navigate", path: new URL(base).pathname, options: { replace: true } }, "*");
        return;
      }
      try {
        const r = await api.post<QrTarget>("qr/resolve", { text: `HINV:${ref.kind}:${ref.code}` });
        nav(r.type === "location" ? `/locations/${r.id}` : `/containers/${r.id}`, { replace: true });
        // Tidy Home Assistant's address bar so a reload doesn't jump back here.
        const base = appBaseUrl();
        if (fromTop && base) {
          window.parent.postMessage({ type: "home-assistant/navigate", path: new URL(base).pathname, options: { replace: true } }, "*");
        }
      } catch (e) {
        toast((e as Error).message, true);
      }
    };
    open(window.location.pathname + window.location.search, false);
    try {
      open(window.top!.location.pathname + window.top!.location.search, true);
    } catch {
      /* not same-origin */
    }
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== window.parent || ev.data?.type !== "home-assistant/properties") return;
      const route = ev.data.route as { path?: string } | undefined;
      if (route?.path) open(route.path, true);
    };
    window.addEventListener("message", onMessage);
    if (window.parent !== window) window.parent.postMessage({ type: "home-assistant/subscribe-properties" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, [nav, toast]);
  return null;
}

/** First run with no administrator: claim the role with the code from the App log. */
function AdminSetup() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("setup/claim-admin", { code });
      window.location.reload();
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="page" style={{ paddingBottom: 0 }}>
      <div className="notice row between wrap">
        <span>This app has no administrator yet.</span>
        <button className="btn small" onClick={() => setOpen(true)}>Set up administrator</button>
      </div>
      {open && (
        <Sheet title="Become the administrator" onClose={() => setOpen(false)}>
          <form className="stack" onSubmit={claim}>
            <p style={{ marginTop: 0 }}>
              In Home Assistant, open <b>Settings → Apps → Home Inventory → Log</b> and copy the setup code shown there.
              Only Home Assistant administrators can see that log. Alternatively, add your username under
              <b> admin_users</b> on the App's Configuration tab.
            </p>
            <label className="field">
              Setup code
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="off" required />
            </label>
            <button className="btn primary block" disabled={busy || code.length < 4}>Become administrator</button>
          </form>
        </Sheet>
      )}
    </div>
  );
}

/** "3 photos waiting to upload": quick photos saved on this phone but not on the server yet. */
function UploadIndicator() {
  const [n, setN] = useState(0);
  const loc = useLocation();
  useEffect(() => {
    startQueue();
    preloadPages();
    const refresh = () => void waitingCount().then(setN);
    refresh();
    return subscribeUploads(refresh);
  }, []);
  if (!n || loc.pathname.startsWith("/capture")) return null;
  return (
    <NavLink to="/capture" className="upload-indicator" aria-live="polite">
      {n} photo{n === 1 ? "" : "s"} waiting to upload
    </NavLink>
  );
}

function Shell({ me }: { me: Me }) {
  const loc = useLocation();
  const nav = useNavigate();
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); setAdding(false); window.scrollTo(0, 0); }, [loc.pathname]);
  const layout = me.app.menu_layout;
  const found = TITLES.find(([re]) => re.test(loc.pathname))?.[1] || "Home Inventory";
  // Menu label = page title: in the grouped menu the photo hub is "Quick photos".
  const title = layout !== "classic" && loc.pathname.startsWith("/todo") ? "Quick photos" : roleLabel(loc.pathname, me) || found;
  const isRoot = ROOTS.has(loc.pathname);
  // On a phone the top bar already shows the title: mark a page heading that
  // only repeats it, so CSS can hide it there (pages load lazily, so watch).
  useEffect(() => {
    const main = document.querySelector(".main");
    if (!main) return;
    const norm = (t: string) => t.trim().toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ");
    const mark = () => main.querySelectorAll(".page h1").forEach((h) => h.classList.toggle("same-as-title", norm(h.textContent || "") === norm(title)));
    mark();
    const obs = new MutationObserver(mark);
    obs.observe(main, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [title]);
  const [adding, setAdding] = useState(false);
  const ro = me.role === "read_only";
  const allowed = (n: NavEntry) => (!n.edit || me.can_edit) && (!n.admin || me.is_admin) && (!n.noRo || !ro) && (!n.onlyRo || ro);
  const groups = menuFor(layout).map((g) => ({ ...g, items: g.items.filter(allowed).map((n) => ({ ...n, label: roleLabel(n.to, me) || n.label })) }))
    .filter((g) => g.items.length);
  // Menu sections fold away.  Each heading always opens and closes it; the
  // section holding the current page opens when you arrive there (and can
  // still be closed).  ``opened`` holds explicit choices: true / false.
  // The phone's More sheet starts with every section open (each page two taps
  // away); a section someone folded stays folded.
  const [opened, setOpened] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem("hi.menu.open") || "{}") as Record<string, boolean>; } catch { return {}; }
  });
  const here = (g: { items: NavEntry[] }) => g.items.some((n) => (n.end ? loc.pathname === n.to : loc.pathname === n.to || loc.pathname.startsWith(n.to + "/")));
  const isOpen = (g: { title: string | null; items: NavEntry[] }, sheet = false) =>
    !g.title || g.items.length === 1 || (opened[g.title] ?? (sheet || here(g)));
  const save = (next: Record<string, boolean>) => {
    try { localStorage.setItem("hi.menu.open", JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  };
  const toggle = (g: { title: string | null; items: NavEntry[] }, sheet = false) => {
    const now = isOpen(g, sheet);
    setOpened((o) => save({ ...o, [g.title!]: !now }));
  };
  // Arriving at a page opens its section, even if it was folded earlier.
  useEffect(() => {
    const g = groups.find((x) => x.title && here(x));
    if (g?.title && opened[g.title] === false) setOpened((o) => save({ ...o, [g.title!]: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.pathname]);
  const heading = (g: { title: string | null; items: NavEntry[] }, cls: string, sheet = false) => g.title && g.items.length > 1 && (
    <button type="button" className={cls} aria-expanded={isOpen(g, sheet)} onClick={() => toggle(g, sheet)}>
      {isOpen(g, sheet) ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {g.title}
      {!isOpen(g, sheet) && <span className="nav-count">{g.items.length}</span>}
    </button>
  );
  return (
    <div className={`app${loc.pathname.startsWith("/capture") ? " full-screen" : ""}`}>
      <nav className="sidebar" aria-label="Main">
        <div className="brand"><img src="./favicon.svg" alt="" width={30} height={30} /> Home Inventory</div>
        {groups.map((g) => (
          <Fragment key={g.title || "main"}>
            {heading(g, "nav-group")}
            {isOpen(g) && g.items.filter((n) => n.to !== "/search").map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? "active" : "")}><n.icon size={20} /> {n.label}</NavLink>
            ))}
          </Fragment>
        ))}
      </nav>
      <div className="main">
        <header className="topbar">
          {!isRoot && <button className="iconbtn" onClick={() => nav(-1)} aria-label="Back"><ArrowLeft size={22} /></button>}
          <div className="title">{title}</div>
          {loc.pathname !== "/" && loc.pathname !== "/search" && <div style={{ maxWidth: 320, flex: 1 }} className="hide-sm"><SearchBox /></div>}
        </header>
        <DeepLink />
        <UploadIndicator />
        {me.admin_setup && <AdminSetup />}
        <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/add" element={<AddItem />} />
          <Route path="/scan" element={<ScanPage />} />
          <Route path="/capture" element={<QuickCapture />} />
          <Route path="/sort" element={<SortPhotos />} />
          <Route path="/deleted" element={<RecentlyDeleted />} />
          <Route path="/report" element={<ReportPage />} />
          <Route path="/duplicates" element={<DuplicatesPage />} />
          <Route path="/to-finish" element={<ToFinish />} />
          <Route path="/todo" element={<TodoPage />} />
          <Route path="/labels-tags" element={<LabelsTagsPage />} />
          <Route path="/cleanup" element={<CleanupPage />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/voice-history" element={<VoiceHistoryPage />} />
          <Route path="/care" element={<CarePage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/reports/maintenance-plan" element={<MaintenancePlanPage />} />
          <Route path="/reports/season" element={<SeasonPage />} />
          <Route path="/reports/warranties" element={<WarrantiesPage />} />
          <Route path="/put-away" element={<PutAwayRoutePage />} />
          <Route path="/equipment" element={<CarePage />} />
          <Route path="/equipment/:id" element={<EquipmentPage />} />
          <Route path="/maintenance/reports" element={<MaintenanceReportsPage />} />
          <Route path="/verify" element={<VerifyPage />} />
          <Route path="/verify/:id" element={<VerifyPage />} />
          <Route path="/attention" element={<AttentionPage />} />
          <Route path="/maintenance" element={<MaintenancePage />} />
          <Route path="/kits" element={<KitsPage />} />
          <Route path="/tags" element={<TagsPage />} />
          <Route path="/shopping" element={<ShoppingPage />} />
          <Route path="/tag/:ref" element={<TagScanPage />} />
          <Route path="/kits/:id" element={<KitPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/customers/:id" element={<CustomerDetailPage />} />
          <Route path="/repairs" element={<RepairsPage />} />
          <Route path="/repairs/:id" element={<RepairJobPage />} />
          <Route path="/repairs/:id/print" element={<WorkOrderPage />} />
          <Route path="/items" element={<ItemsPage />} />
          <Route path="/items/:id" element={<ItemDetail />} />
          <Route path="/containers" element={<ContainersPage />} />
          <Route path="/containers/:id" element={<ContainerDetail />} />
          <Route path="/containers/:id/checklist" element={<ContainerChecklist />} />
          <Route path="/locations" element={<LocationsPage />} />
          <Route path="/locations/:id" element={<LocationDetailPage />} />
          <Route path="/maps" element={<MapsPage />} />
          <Route path="/maps/:id" element={<MapView />} />
          <Route path="/labels" element={<LabelsPage />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/loans" element={<LoansPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<div className="page"><div className="empty">Page not found.</div></div>} />
        </Routes>
        </Suspense>
      </div>
      <nav className="bottomnav" aria-label="Quick">
        <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}><Home size={22} />Home</NavLink>
        <NavLink to="/search" className={({ isActive }) => (isActive ? "active" : "")}><Search size={22} />Search</NavLink>
        {me.can_edit
          ? <button type="button" aria-label="Add" aria-haspopup="dialog" className={["/add", "/capture"].includes(loc.pathname) ? "active" : ""} onClick={() => setAdding(true)}><span className="fab"><Plus size={28} /></span></button>
          : <NavLink to="/items" className={({ isActive }) => (isActive ? "active" : "")}><Package size={22} />Items</NavLink>}
        <NavLink to="/scan" className={({ isActive }) => (isActive ? "active" : "")}><ScanLine size={22} />Scan</NavLink>
        <button onClick={() => setMore(true)}><Menu size={22} />More</button>
      </nav>
      {adding && (
        <Sheet title="Add" onClose={() => setAdding(false)}>
          <div className="quick">
            <NavLink to="/add" onClick={() => setAdding(false)}><span className="ico"><Plus size={20} /></span>Add item</NavLink>
            <NavLink to="/capture" onClick={() => setAdding(false)}><span className="ico"><Camera size={20} /></span>Quick photos</NavLink>
            <NavLink to="/containers?new=1" onClick={() => setAdding(false)}><span className="ico"><Box size={20} /></span>Add container</NavLink>
          </div>
        </Sheet>
      )}
      {more && (
        <Sheet title="Menu" onClose={() => setMore(false)}>
          {groups.map((g) => {
            // Leave out what the bottom bar already has.
            const inBar = ["/", "/search", "/scan", ...(me.can_edit ? ["/add"] : ["/items"])];
            const rows = g.items.filter((n) => !inBar.includes(n.to));
            return rows.length ? (
              <Fragment key={g.title || "main"}>
                {heading({ ...g, items: rows }, "menu-group", true)}
                {isOpen({ ...g, items: rows }, true) && (
                  <div className="quick" style={{ marginBottom: 8 }}>
                    {rows.map((n) => <NavLink key={n.to} to={n.to} onClick={() => setMore(false)}><span className="ico"><n.icon size={20} /></span>{n.label}</NavLink>)}
                  </div>
                )}
              </Fragment>
            ) : null;
          })}
        </Sheet>
      )}
    </div>
  );
}

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.get<Me>("me").then(setMe).catch((e) => setError(e.message));
  }, []);
  if (error) {
    const offline = /fetch|network/i.test(error);
    return (
      <div className="page">
        <div className="error">{offline ? "Home Inventory isn't answering right now." : `Could not start Home Inventory: ${error}`}</div>
        <p>{offline ? "Check that the App is running, then try again." : "Open the app from the Home Assistant sidebar."}</p>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn primary" onClick={() => window.location.reload()}>Try again</button>
          <a className="btn" href="#/" onClick={() => setTimeout(() => window.location.reload(), 0)}>Go to Home</a>
        </div>
      </div>
    );
  }
  if (!me) return <Spinner />;
  return (
    <MeContext.Provider value={me}>
      <ToastHost>
        <HashRouter>
          <Shell me={me} />
        </HashRouter>
      </ToastHost>
    </MeContext.Provider>
  );
}
