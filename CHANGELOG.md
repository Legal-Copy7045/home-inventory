# Changelog

All notable changes to Home Inventory (the App and the companion integration), newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).
Each section is the text of its GitHub release. Versions up to 0.43.1 are described in
[home_inventory/CHANGELOG.md](home_inventory/CHANGELOG.md) and `docs/release-notes/`.

## [0.45.1] - 2026-12-28

A small goose keeps you company when there's nothing left to do, and the fixes from the full check of this version.

### Changed
- When a page has nothing to do (Needs attention, Put away, the shopping list, photos to sort, items to finish), a
  small goose stands above the message. He's gone as soon as there's something to do.
- Updated libraries.
- Install, update and support links use the project's new address, github.com/suspicious-goose/home-inventory. The old
  links still redirect.
- The label sheet starts on Avery 5160 when your currency is US dollars.
- The Equipment due report has a "two weeks" choice, and the link from Needs attention opens on it.

### Fixed
- Part of an item that is lent out can't be moved until it's returned; before, the split lost track of the loan.
- Merging duplicates keeps maintenance parts, "fits this model" links and shopping links, and stock set aside for a
  repair job stays apart from the merged amount.
- "Due" text for equipment tracked by both hours and days shows both ("due in 3 h or in 180 days").
- Leaving a required field empty gets a clear message ("Name can't be empty") instead of a server error.
- On a phone, Loans & borrowed and Clean-up no longer squeeze text and buttons off the card.

### Security
- Low-stock notices and Home Assistant events no longer name equipment that belongs only to a customer.
- The AI service key is removed from error messages and never written to the log; spaces around it are ignored.
- Uploads from someone who isn't signed in are refused before the file is received.
- Every photo is checked to be a normal photo type and size before it is opened, including those only used for a
  question to the AI.
- Web links in odd formats are refused cleanly, and more kinds of local-network addresses are blocked.
- The live event stream needs a full administrator connection.
- The standalone Docker setup no longer mounts your media folder.
- Both published App images are scanned for known vulnerabilities before release, and built fresh each time.

## [0.45.0] - 2026-11-30

A menu grouped by when you need things, fewer separate pages, and the fixes from the full check of 0.44.1.

### Changed
- **Menu by moment of use**: Home, Needs attention, Add item and Scan at the top, then **Do now** (Quick photos,
  Put-away route, Check inventory), **Find** (Items, Containers, Locations, Kits, Visual maps), **Look after**
  (Equipment & repairs, Restock & shopping, Loans & borrowed), **Reports & history** (Reports, Activity history) and
  **Set up** (Labels & tags, Categories, Clean-up, Settings). An administrator can bring back the previous menu in
  Settings → Menu. On a phone, every section of the More sheet starts open unless you fold it; on a desktop, the
  sidebar shows a shadow at its bottom edge while there is more to scroll.
- **Fewer pages**: Quick photos now holds To sort & finish; Print labels and NFC tags are one **Labels & tags** page;
  Possible duplicates and Recently deleted are one **Clean-up** page. Old links still open the same pages.
- **Read-only users** no longer see Labels & tags, To sort & finish, Check inventory or Settings in the menu, and the
  App no longer sends them recorded values.
- Restock & shopping tabs are named "Running low" and "Parts needed".
- Clearer names: the Restock buttons read "Add 2" (and say what they add to screen readers), the item page's restock
  "Settings" is "Restock levels", members' Settings is "Account & about", read-only users' Equipment & repairs is
  "Equipment & maintenance", and a location or map page is titled "Location" or "Map". Read-only users find Categories
  under Find. Scan has a page heading, and the container page counts "3 items (380 pieces)".
- Reports groups Maintenance reports, Season mode and the Maintenance plan under one "Maintenance" heading.
- Labels & tags keeps "N selected · Create PDF" at the bottom of the screen while you choose labels.
- On a repair job, "Cancel job" sits on its own row below the status buttons and asks before it cancels.

### Fixed
- On a phone, the Add and More sheets close when you pick an entry.
- Loans & borrowed has a "Lend an item" button, a compact row with Returned at the side, and a hint when it's empty.
- When the App doesn't answer at start-up, the page says so and offers "Try again" and "Go to Home".
- A container's create form opens when "New container" is chosen from another page.
- Read-only users no longer get "Places to check" and "Items to finish" in Needs attention (they can't do them), and a
  check they can't start says so instead of spinning. A check in progress shows them who started it and when.
- Quick photos has one "Take quick photos" button instead of two, and the container page one way to add an NFC tag.
- Pages a read-only user can't open (customers, repair jobs) offer "Go to Home".
- Pages a read-only user opens (Home, Needs attention, Items, statistics) load in a fraction of a second again
  instead of two to five: the customer-privacy filters are built once instead of for every database query.
- Setting your own role to automatic is checked with the same username rule as your role itself, so an administrator
  listed in `admin_users` by username isn't refused on the API port.

### Security
- Role lists: `admin_users` matches a username only when it is confirmed on the same request (by Home Assistant, or
  without Home Assistant access by the integration's own header), also not from a stored username during a Home
  Assistant outage; `read_only_users` always matches the stored username too, so voice and service calls that send
  only the user id keep a read-only person read-only. A display name is never sent as a username, and a user id Home
  Assistant doesn't list is not an administrator.
- An administrator can't remove their own admin role by setting it to automatic.
- Request bodies refuse unknown fields; a contextless "customer-message" request opens only one repair job; quick
  photos count against the per-user AI limit.
- Web links have a limit of about 30 seconds for the whole fetch, and only `64:ff9b::/96` addresses are unwrapped.
- The integration never follows redirects, and voice answers leave out customers' equipment.
- Permissions-Policy allows only the camera; QR codes and the event stream are never cached.
- Images are smoke-tested before they are published, and no architecture is pushed unless both built and the amd64
  image passed: each architecture's job saves its tested image, and a separate push job that needs them all pushes
  both. `:latest` only moves for the newest release. The privacy job receives only its own secret, the integration
  test harness is pinned, and Dependabot watches the App's base image.
- Version headings in the changelogs must match the whole version.
- Read-only users no longer receive recorded value anywhere: item prices and AI value estimates are left out of every
  item, prices out of history entries, the last price paid out of restock estimates, part prices, labour and totals
  out of maintenance history, and prices, values, estimates and totals out of the inventory report and its CSV and
  Excel files (which drop those columns for them). Sorting by value gives them name order; the warranty claim
  pack and "worth fixing?" need the member role.
- Usernames stored before 0.45.0, which the old integration may have filled with a display name, are kept: a stored
  username can no longer grant a role, only restrict one.
- History entries and inventory-check results about customer equipment are marked when written (and on upgrade, by
  database migration 0019, including check results for equipment already deleted that a marked entry names), so
  read-only users and requests without a user don't see them after the item is permanently deleted.
- Photos and documents are only shown inline with the types the App stores; anything else is a download. Restoring a
  backup refuses photo or document records with another type or a stored name the App wouldn't have chosen.
- The voice answer to "what's lent out?" (and its notification) leaves out customer equipment.
- A number read from a Code 128, QR or other non-product barcode is no longer looked up online, whatever its length;
  a short UPC typed into the scanner by hand still is.
- Each page of a checklist PDF counts against the per-user AI limit, and so does a web-link import's AI fallback.

## [0.44.1] - 2026-11-29

No change to how the App or the integration works: image security fixes, a fix to how dependency updates merge, and the project standard 1.3.0.

### Security
- Dependabot updates now merge only after this project's CI has finished and `ci-result` passed on that exact commit
  (the standard's new `dependabot-automerge.yml`, run after CI). Before, a grouped update could merge at once wherever
  branch protection didn't yet require `ci-result`. No update had merged that way here.
- The App image installs Alpine's latest package fixes when it is built, which brings libxml2 2.13.9-r2 (seven HIGH
  vulnerabilities fixed upstream since the Home Assistant base image was built).
- The Trivy image used by the image scan is pinned by digest, and the secret scan's allowlist is always read from
  `main` (standard 1.3.0's reusable workflows).

### Changed
- Findings from a regression or walkthrough run that have a clear fix go into the next release without asking; the
  owner is asked only when a fix is uncertain, weakens a security setting, changes a legal or governance rule, or merges
  or removes pages (standard 1.2.0).
- `regression/standard.py` 1.2.0: `log` no longer writes a second row for the same commit on the same day.

## [0.44.0] - 2026-11-27

No change to how the App or the integration works: how the project is built, checked and released now follows the owner's
project standard 1.1.0 (`.github/standard.yaml`).

### Changed
- One CI workflow (`ci.yml`) with `ci-result` as the only required check. Drafts run nothing; a ready pull request
  runs the quick checks, the privacy guard and gitleaks over its commits, and each slow job only when its files changed.
  Weekly full run on Sunday, CodeQL on Sunday through the standard's reusable workflow.
- Releases: a merged version bump creates tag `v<version>` and the release "Home Inventory <version>" with this
  changelog's section as its text, then builds and pushes the App images from that tag (`images.yml`). Earlier
  releases were tagged without the `v`. The images keep their `<version>` tags.
- One `VERSION` file; `check_versions.py` checks every place in `.github/versions.yaml`, this changelog and the App's
  changelog.
- Dependabot weekly on Sunday, grouped minor and patch updates that merge themselves once CI passes; majors wait.
- The Trivy image scan now fails on fixable HIGH vulnerabilities as well as CRITICAL ones.

### Security
- The App image upgrades the base image's setuptools (CVE-2025-47273) and leaves out its unused `tempio` tool,
  which was built with a Go version that has known HIGH vulnerabilities.
- One finding the base image's Python build reports (CVE-2025-47273, setuptools 70.3.0, not used by the App) is
  accepted in `.trivyignore`.
- The privacy guard is the standard's (history lines, photo metadata without Pillow) plus this repository's scan of
  binary and large files; the private terms are checked on `main`, from the `privacy` environment.
- Regression runner: answers the standard's commands (`check`, `brief`, `report`, `log`, `summary`, `manual`, `schema`,
  `walkthrough-due`) and writes the standard's files in `regression/out/`; new `profile.yaml` and `claims.yaml`; the
  catalogue, manual checklist and logs use the standard's formats. Check IDs are unchanged.

### Removed
- The project's own `/regression`, `/walkthrough` and `/full-check` skills (the owner's global skills replace them),
  `regression/report.py`, the separate privacy and release workflows.
