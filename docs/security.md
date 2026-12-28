# Security model

## Exposure

- The App publishes **no host ports**. The UI is reachable only through Home Assistant Ingress, which requires a logged-in Home Assistant session. Nothing is exposed to the internet beyond what Home Assistant itself exposes.
- The integration API port (8100) is reachable only on the Supervisor's internal Docker network, and every request for data needs the App-generated bearer token (only the health check and the App's empty web page answer without it).
- No Cloudflare tunnel, public reverse proxy or separate login service is used or needed.

## Identity

Ingress alone does **not** pass identity to an App unless the App checks it. Here is how it is handled:

1. The Supervisor's Ingress proxy authenticates the Home Assistant session and adds `X-Remote-User-Id`, `X-Remote-User-Name` and `X-Remote-User-Display-Name` headers.
2. Any container on the internal network could forge those headers. The backend therefore accepts them **only when the TCP peer is the Ingress proxy (172.30.32.2)**. Requests from any other peer are rejected with 403, and requests without an identity get 401 (see `auth.py`, tested in `tests/test_auth.py`).
3. Home Assistant administrator status is read from Home Assistant (`config/auth/list` via the Supervisor's Home Assistant API proxy) and cached for five minutes. A user id that isn't on the list is read again once (at most every few seconds, in case the person is new) and is otherwise not an administrator. If Home Assistant can't be asked, the stored status is kept unchanged, so an outage neither grants nor removes administrator rights.
   - **Nobody is made administrator automatically.** If no administrator can be established at all (Home Assistant's user list is unavailable, none is configured in `admin_users`, and none exists in the database), the App writes a one-time **setup code** to its log. Only Home Assistant administrators can read App logs.
   - Entering the code in the app grants the administrator role to that one person. The code is single-use, held only in memory, rotated after 5 wrong attempts and on every restart, and refused for anyone listed in `read_only_users`.
   - Claims are serialised, so only one of several simultaneous claims can succeed (tested in `tests/test_auth.py`).
4. On the API port, the integration authenticates with the bearer token (constant-time comparison). It may act for a Home Assistant user by forwarding that user's id (and, from the Container/Core sidebar proxy, their display name, admin flag and, only when it comes from their Home Assistant login, their username). The App trusts these only because the token proves the caller is the integration. Whenever the App can ask Home Assistant (Supervisor, or `HINV_HA_URL`/`HINV_HA_TOKEN`), only Home Assistant's answers count: a forwarded admin flag or username is ignored, so the token alone can't make someone an administrator or match them to a role list. `admin_users` and `read_only_users` match Home Assistant user ids and usernames, never display names, which aren't unique. A username can only restrict unless it was confirmed on the same request: `read_only_users` always matches the stored username too, while `admin_users` matches a username on the API port only when Home Assistant reported it for this request (or, when Home Assistant can't be asked at all, when the integration read it from the person's login and sent it with this request). A username stored from an earlier request never grants admin on its own, also not while Home Assistant is unreachable (then only the stored Home Assistant administrator flag counts), so a voice or service call that carries only the user id keeps a read-only person read-only and doesn't make anyone an administrator. Usernames stored by earlier versions are kept: before 0.45.0 the integration could send a display name as the username, which can now at most restrict that person. Setting your own role to automatic is checked with the same username rule as the request's own role. A forwarded id must look like an id (letters, digits, `_.@-`, at most 64 characters) and may never name the App's own identities (`system`, `integration`); otherwise the request gets 401.
6. **Requests without a user (0.31.0).** A voice platform that sends no user (Alexa through `/api/alexa`), an automation calling a Home Inventory action, and the integration's own polling all reach the App with the token but no `X-Remote-User-Id`. They act as the restricted *Home Assistant* service identity:
   - it may read and change **household** inventory (automations need to), with history attributed to "Home Assistant";
   - it **never sees customer data**: no customers, customer equipment, repair jobs or their history, through any endpoint or search (the same database-level filter as read-only users), and customer endpoints answer 403;
   - it is **never an administrator**, even if someone gave that identity the role;
   - the integration's sensors still get the repair *totals* from `/stats`;
   - the one exception is the integration's own "ready for collection" message, which must read one job's customer contact. It declares `X-Home-Inventory-Purpose: customer-message`, and the App honours that only for a `GET` of a single repair job (`/api/v1/repair-jobs/<id>`, nothing below it).
5. Container/Core installs: the integration's sidebar panel proxy obtains a single-use, 60-second token through Home Assistant's authenticated WebSocket. It exchanges the token for an `HttpOnly; SameSite=Strict` session cookie scoped to `/api/home_inventory/panel/`. Every proxied request re-checks that the Home Assistant user is still active. Writes are refused when the Origin is another site or the browser marks the request as cross-site (`Sec-Fetch-Site`). Unused sign-in links and sessions are capped, so they can't pile up. Only an allow-list of request headers is forwarded: client cookies, `Authorization` and any `X-Remote-User-*` headers are never passed on; the user's identity is set by the integration.

## Authorisation

Roles are `admin`, `member` and `read_only`, enforced server-side on every endpoint. Writes require `member`. User management, settings, backup/restore and permanently deleting records from the trash require `admin`. Removing a photo or document from a record can't be undone and needs only `member`. An administrator cannot remove their own admin role, either by choosing another role or by setting their own role to automatic when that wouldn't make them an administrator.

### What things are worth (0.45.0)

Read-only users don't see recorded value: the App leaves out the price paid and AI value estimates from every item it sends them (lists, item pages, the dashboard, warranties, the trash), prices from history entries, the value totals on the dashboard and statistics, the last price paid for a restock product (and any restock cost estimate worked out from it; a shop's own estimated price still counts), what maintenance cost (part prices, labour, parts and total cost in service history, the equipment page and the maintenance history report; the service-history PDF has no costs), and the prices, values, AI estimates and totals from the inventory report (its CSV and Excel files have no value columns for them). Sorting items by value gives them name order, and the warranty claim pack and "worth fixing?" answer 403. One flag set per request (`can_view_value`, next to the customer filter below) decides it, so item output added later follows it too. Members, administrators and the integration's sensors (requests without a user) still get the values.

### Customer data and read-only users (0.7.1)

**Rule:** read-only users never see customer information or customer repair records. That covers customers, their equipment (including its name, photos, documents, notes, serial number, maintenance and meter history, NFC tags, related-item links and kit membership), repair jobs, and history entries about any of these. Household inventory is unaffected.

Enforcement is central (`privacy.py`):
- **ORM filter.** Every ORM query made for a read-only user gets `with_loader_criteria` filters that hide customer-owned items, products that only customers own, their attachments, service events and parts, meter readings, tasks, loans, links, kit members, tags, restock records and history, as well as all customers and repair jobs. This covers direct lookups (`Session.get`), lists, search, relationship loads and anything added later. Hidden records answer exactly like missing ones (404 / "Tag not recognised"). The filters are built once and reused, so a read-only request costs about as much as an administrator's.
- **Marked when written.** History entries and inventory-check results ("found here") about customer equipment are marked as such when they are written, and earlier ones when an item gets a customer owner. They stay hidden after the item is permanently deleted, when there's no longer an owner to look up. (Entries from before 0.45.0 were marked on upgrade: those about items with a customer owner, or that ever had one. Inventory-check results whose item was already permanently deleted are marked when their item name is the name a marked history entry recorded for that equipment (its "belongs to customer", "received from" or "Permanently deleted" entry, or a name change); results without an item that can't be matched that way stay visible. Results without an item are hidden from read-only users only when marked.)
- **Route checks.** Customer and repair routes also require the member role, even to read (403).
- **Second-record history.** A history entry about one record that mentions another item (links, kit members, tag moves, parts taken from stock) says "customer equipment" instead of naming it.
- **Home Assistant events.** Events about customer equipment never carry its name, because Home Assistant's event bus is visible to every Home Assistant user.
- **Ownership is immutable from the household side.** Household purchases can't be added to a customer's holding, and service parts can't be taken from customer stock.

| Endpoint group | Read-only users |
|---|---|
| Items, containers, locations, search, dashboard, loans, low stock, trash, labels, maps, kits, item links, history | Household records only |
| Attachment file and thumbnail | Household attachments only; 404 for customer equipment and repair-job files |
| Maintenance (item summary, dashboard) | Household equipment only; `owner=customer` returns 403 |
| Restock, shopping list | Household products only |
| NFC tag list and resolve, QR resolve | Allowed (lookups); customer equipment tags don't resolve |
| Customers, customer equipment, repair jobs, item repair jobs | 403 |
| Barcode lookup | 403 (unchanged: it can call paid external services) |
| Inventory report (JSON, CSV, Excel) | Household items, without prices, values, AI estimates or totals |
| Warranty claim pack, "worth fixing?" | 403 (they state the price paid) |
| Inventory checks | Household items only, also after customer equipment is deleted |
| All writes | 403 |

`tests/test_privacy.py` checks each path, and `tests/test_authz_routes.py` walks the real route table, so new endpoints are covered automatically. It checks that every state-changing route refuses read-only users, that every route on the API port requires the token, and that every Ingress route refuses untrusted peers.

## Secrets

- AI and barcode API keys are entered in the App configuration (stored by the Supervisor in `/data/options.json`, schema type `password`). They are never written to the repository or logs.
- The integration token is generated randomly (256 bits), stored in `/data/integration_token` (mode 600), handed to Home Assistant through Supervisor discovery, and redacted in diagnostics.
- When using the default `home_assistant` AI provider, the App holds **no** AI key. Home Assistant's AI Task integration does the call.

## Uploads

- The type is determined from file content (Pillow decode or PDF magic), never from the filename or Content-Type. Only JPEG/PNG/WebP/GIF images and PDFs are accepted.
- A wide-area photo inventory (2-4 photos) shrinks each photo as it's decoded, before the next is opened, so large photos can't exhaust memory.
- Images are decoded and re-encoded. This strips EXIF (including GPS) and anything appended to the file. There are pixel and size limits (decompression-bomb protection).
- Storage names are random and generated by the server. Path traversal is impossible by construction and is also checked.
- Files are served with `X-Content-Type-Options: nosniff`. PDFs get `Content-Security-Policy: sandbox`. Only the types the App itself stores (JPEG, PNG, WebP, GIF, PDF) are shown inline; anything else, which only a crafted backup could hold, is sent as `application/octet-stream` with `Content-Disposition: attachment` and the sandbox policy.
- Uploads are limited to `max_upload_mb`. The limit is enforced by ASGI middleware *before* the multipart parser spools anything to disk: an oversized `Content-Length` is refused at once, and streamed bodies are cut off at the limit.

## Backup restore

Restore is administrator-only and treats the archive as untrusted:

- The upload is limited to `backup_max_mb` (default 2048).
- Before anything is extracted, the zip directory is checked:
  - only `manifest.json`, `inventory.sqlite3` and `media/**` may appear, with no duplicates;
  - no absolute paths, `..`, backslashes, drive letters, symlinks, special files or encrypted entries;
  - entry count, per-file size, total size and compression ratio are limited (zip bombs).
- Entries are extracted by streaming, and the real bytes written are counted, because header sizes can lie.
- The manifest must have the right format, a supported format version and a schema revision this version knows. Backups from newer versions are refused.
- The database must:
  - be SQLite;
  - pass `integrity_check` and `foreign_key_check`;
  - contain the required tables;
  - carry an `alembic_version` matching the manifest.
- It is then upgraded to the current schema *in staging*.
- Its rows are untrusted too: every photo and document must have a type the App stores (JPEG, PNG, WebP, GIF, PDF) and a stored name of the App's random pattern (`ab/ab…32 hex….jpg`, with its `.thumb.jpg`). Otherwise the restore is refused, so a crafted backup can't make the App serve HTML or script from its own origin.
- Only then is the current data exported to `/data/backups/before-restore-*.zip` and swapped in by renames. If the swap or re-opening the database fails, the previous data is put back. Staging and rollback folders are always removed.

## Web hardening

- A strict Content-Security-Policy (`script-src 'self'`, `frame-ancestors 'self'`, `object-src 'none'`), `Referrer-Policy: same-origin`, and a `Permissions-Policy` that allows only the camera and switches the other powerful features off (microphone, location, USB, serial, HID, Bluetooth, payment, screen capture, MIDI, motion sensors and others).
- All request bodies are validated with Pydantic models that reject unknown fields (`tests/test_security_review_046.py` walks every route to check it). Database check constraints back up the important invariants.
- API docs (OpenAPI) are never served on the Ingress listener, and on the internal API port only while `log_level` is `debug`.
- API responses, photos, documents, QR codes and the integration's event stream included, carry `Cache-Control: no-store`, so inventory data isn't kept by browsers or proxies on shared devices. Every response carries `Cross-Origin-Resource-Policy: same-origin`, so other sites can't embed the App's pages, photos or data.
- The web server doesn't announce itself (no `Server` header).
- Web addresses people enter (product pages, shop links, the QR label address) must be `http(s)://`. A `javascript:` or other address is refused.

## External calls

- **Product web links** (import from a URL): every hop, including redirects and the image download, is resolved **once**. Every address must be public: no loopback, private, link-local, CGNAT, multicast or IPv4-mapped private addresses. The connection is then made to that exact IP, while the `Host` header, TLS SNI and certificate verification keep the hostname. DNS is never asked again, so DNS rebinding can't swap in a private address. IPv6 addresses that carry an IPv4 address (mapped, IPv4-compatible, the well-known NAT64 prefix `64:ff9b::/96`) are checked as that IPv4 address; local-use NAT64 (`64:ff9b:1::/48`) is refused. Environment proxies are ignored, and the connected peer is checked when the transport reports it. Responses are size- and time-limited: each request has its own timeout, and the whole fetch (every redirect and the body) must finish within about 30 seconds. The deadline is checked as the body arrives, so a site that sends very slowly can hold the fetch for at most one more read timeout (a few seconds) past it.
- **The companion integration only talks to the App on your own network.** Its requests carry the App's API token and, for a person, only their Home Assistant user **id** (an opaque identifier). The App looks up that person's name and whether they're an administrator itself, from Home Assistant through the Supervisor, so no personal details are sent by the integration. The exception is the sidebar proxy on Home Assistant Container/Core, where the App can't ask Home Assistant: it passes the signed-in user's display name, admin flag and, when they sign in with a Home Assistant username, that username (never the display name in its place). The integration never follows a redirect from the App. The App address must therefore be on this machine or your own network: the Supervisor's internal hostname (`http://homeinventory:8100`), a container name, `localhost`, a `.local`/`.lan`/`.home.arpa`/`.internal`/`.localdomain` name, a private, loopback, link-local or CGNAT address, or a name that resolves only to those. Numeric IPv4 spellings (`http://3232235777:8100`, `0x…`) count as the address they stand for. Anything else is refused when the integration is set up, and again before every request (API, events, photos or the sidebar proxy), so nothing is sent. A name that needs a lookup is resolved and checked for each request, and the request goes to exactly the checked address, so a DNS answer can't change between the check and the connection. Voice and automation requests (`intent.py`, `services.py`) don't look users up in Home Assistant at all: they pass the request's user id through. Voice answers (spoken, and sent as notifications) only name household inventory, never customer equipment; "what's lent out?" leaves out customer equipment that was lent on. The photo view for notifications forwards only the user id.
- **The sidebar proxy** (`/api/home_inventory/panel/...`, Home Assistant Container/Core only) is registered with `requires_auth = False` because a browser loading the App page in the sidebar can't send Home Assistant's bearer token. Instead it has its own login. A one-time link, issued over Home Assistant's authenticated WebSocket to a signed-in user, sets a short-lived, HttpOnly, SameSite=Strict session cookie scoped to the proxy path. Requests without a valid session get 401, and changes from another site are refused. Under Home Assistant OS the App uses Ingress instead and this view isn't used.
- **Rate limits** (per user, in memory): AI calls 20 per minute (*Look closer* and reading a manual count once however many requests they send, and an administrator's bulk value estimates don't count: the App-wide limits per minute and per day still cover them; a quick photo's background AI suggestion counts, over the limit the photo is kept without one; each page of a checklist PDF counts, and a PDF with more pages than remain is refused; a web-link import's AI fallback counts too, and is skipped over the limit), web-link imports 10 per minute, online barcode lookups 30 per minute. Over the limit, the API answers 429 with `Retry-After`; AI search falls back to keyword search instead.
- **AI Task photo hand-off**: the App mounts **no** Home Assistant folders.
  - Photos go through Home Assistant's media upload API into `media/home_inventory/.ai-tmp/`. On older Home Assistant versions they go to the media root, named `home_inventory_ai_*`.
  - They are removed with the `media_source/local_source/remove` WebSocket command as soon as the AI call returns, even if it fails.
  - Both calls are admin-only in Home Assistant. The App reaches them through the Supervisor's Home Assistant API proxy (`homeassistant_api: true`), which already gives the App that level of Home Assistant access.
  - Without a folder mount, a bug in the App can't touch other files in `/media`.
- Barcode catalogs (Open Food/Products/Beauty Facts, UPCitemdb, optional Barcode Lookup) receive only product barcode numbers (GTIN/EAN/UPC). Other scanned codes, such as serial numbers or parcel labels, never leave the house. When the scanner reports a symbology that doesn't carry retail product numbers (Code 128, Code 39, Code 93, Codabar, QR, Data Matrix, Aztec, PDF417), no number in it is read as a product barcode, whatever its length and even when its last digit happens to be a valid check digit, so a serial number in one stays at home (GS1-128 codes are not parsed for their (01) product number either). A number from a product symbology (EAN-13, EAN-8, UPC-A, UPC-E, ITF), typed into the scanner by hand, or with no or an unrecognised symbology is read as a product barcode when it has the form of one. Results are cached. A failed lookup is logged by provider and status only, never with the request URL (which may hold the Barcode Lookup key).
- AI providers receive the photo (downscaled to 1568 px) and a fixed prompt. With the default provider, the request goes through your Home Assistant AI Task configuration. Note that Google's Gemini free tier allows Google to use submitted content to improve its products. Use a paid tier or a local model (`ollama`) if that matters to you.

## Automated checks (CI)

| Check | Fails the build on | Why this threshold |
|---|---|---|
| `pip-audit` (backend and its dependencies) | Any known vulnerability | Few dependencies; findings are actionable. Runs when a lockfile changes and weekly. |
| `npm audit --omit=dev` | High or critical, shipped code only | Dev-only tooling never reaches users. Runs when a lockfile changes and weekly. |
| Ruff `S` (bandit) rules | Any finding | S104 (bind all interfaces: required inside the container; Ingress peer is checked) and S110 (deliberate parser fallbacks) are excluded; tests may use asserts and dummy credentials. |
| Privacy guard | No-reply commit addresses, credentials, private terms, photo metadata | Loaded from `main`, so a pull request can't weaken it. The private terms live in the `privacy` environment and are checked on `main` only. |
| Gitleaks | Any secret | The pull request's commits on every PR, the whole history weekly. Test fixtures are allow-listed in `.gitleaks.toml`. |
| Trivy (built image) | High or critical with a fix available | Unfixed issues are reported, not failed: they can only be fixed by the Home Assistant base image's next release. Findings accepted on purpose are listed one by one in `.trivyignore` with the reason. Trivy runs from its pinned container image rather than a third-party action. |
| CodeQL | Alerts in GitHub code scanning | Weekly and on demand. |
| Route authorization tests | Any route without the right role check | Covers new endpoints automatically. |

## Residual risks and recommendations

**Your internet edge is Home Assistant, not the App.** The App has no port of its own; everything reaches it through a logged-in Home Assistant session. So hardening Home Assistant is what protects the App:

- **Remote access:** use Home Assistant Cloud (Nabu Casa) or a VPN (Tailscale, WireGuard). If you forward a port instead, forward only HTTPS (443) to Home Assistant, never 8123 in plain HTTP, and never the Supervisor, SSH or database ports.
- **Accounts:** turn on multi-factor authentication for every Home Assistant user (profile → Security). Remove users and long-lived access tokens you no longer use. Don't use the `trusted_networks` auth provider for remote access.
- **Login protection:** in `configuration.yaml`, under `http:`, set `ip_ban_enabled: true` and `login_attempts_threshold: 5`. If a reverse proxy sits in front, list only its address in `trusted_proxies`, with `use_x_forwarded_for: true`.
- **Apps:** keep "Protection mode" on for every App, and give host network or full access only where needed. Update Home Assistant, the OS and Apps promptly.
- **Home Inventory:** set `default_role: read_only` and list household members in the App configuration, so a guest or shared Home Assistant account can't change the inventory. If you use the Alexa skill, give its long-lived access token a name you'll recognise, keep it only in the skill, and revoke it in your Home Assistant profile if the skill is no longer used.

- Anyone with a Home Assistant account can open the App with the default `member` role. Set `default_role: read_only` and list members explicitly if you share Home Assistant with guests.
- Use HTTPS for Home Assistant. It is also required for live camera scanning.
- A Home Assistant administrator can read the App's data through backups, as with any App.
