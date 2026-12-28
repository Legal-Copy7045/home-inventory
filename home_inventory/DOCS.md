# Home Inventory

A household inventory you open from the Home Assistant sidebar.

## First steps

1. **Locations**: create your places, as deep as you like. To set up many at once, use *Locations → Import from Excel*: download the template, write one row per place (`Property | Shed | Rear Right Shelving | Middle Shelf`), upload it and confirm the preview. For example *Property › House › Garage › Upper shelving*. Shelves, drawers, workbenches and tool racks are locations too, so items can sit on them directly ("loose items").
2. **Containers**: create boxes, totes and bins, give them a number, and place them in a location or inside another container. Print QR labels from **Print labels**.
3. **Items**: tap **+**, take a photo, let AI suggest what it is (optional), check the details, pick where it is, and save.
4. **Scan mode**: in the storage area, scan a box's label to open it, then scan product barcodes to add (+1) or take out (−1). Tap ⇄ to move something to another box.


## The menu

The menu is grouped by what you're doing:

- **Top:** Home, Needs attention, Add item, Scan.
- **Do now:** **Quick photos** (take photos, then the To sort and To finish tabs: photos waiting to be put away and items waiting for details), Put-away route, Check inventory.
- **Find:** Items, Containers, Locations, Kits, Visual maps.
- **Look after:** **Equipment & repairs** (tabs for your equipment, maintenance, repair jobs and customers), Restock & shopping, Loans & borrowed.
- **Reports & history:** Reports (every report on one page; the maintenance ones together under *Maintenance*), Activity history.
- **Set up:** **Labels & tags** (print labels and NFC tags), Categories, **Clean-up** (possible duplicates, and recently deleted: the only trash, where you restore items and containers and administrators delete for good), Settings (for members, **Account & about**: who you are and what the App is set up with), and for administrators Voice history.
- On a phone, the bottom bar has Home, Search, **+** (Add item, Quick photos or Add container), Scan and More.
- Read-only users don't see the pages they can't act on (Labels & tags, Check inventory, Settings) or what the household's things are worth. They find Categories under **Find**, and the equipment page is called **Equipment & maintenance** for them, since they don't see repair jobs.
- An administrator can switch back to the previous menu in **Settings → Menu**; every old page address still works.

Tap a section's heading to fold it away or open it, including the section you're in; the menu remembers your choice. Going to a page opens its section again. On a phone, the **More** menu starts with every section open, apart from any you folded.

On an item page, **Previous** and **Next** step through the list you came from (the Items page with its search and filters, or the inventory report), or the whole inventory by name. In the inventory report, tap an item's name to open it.
## Configuration

| Option | Default | Meaning |
|---|---|---|
| `ai_provider` | `home_assistant` | `home_assistant` uses a Home Assistant **AI Task** entity (Settings → Devices & services → e.g. *Google Generative AI*); the Gemini free tier works. `gemini`, `anthropic` and `openai` call a provider directly with `ai_api_key`. `ollama` uses a local Ollama server (`ai_base_url`). `none` turns AI off. |
| `ai_task_entity` | *(auto)* | For example `ai_task.google_ai_task`. Leave empty to use the first AI Task entity that accepts images. |
| `ai_api_key` | | Only for direct providers. It is stored by the Supervisor, never in Git. |
| `ai_model`, `ai_base_url` | | Optional overrides for direct providers. The direct `gemini` provider defaults to `gemini-flash-lite-latest`, which follows Google's current model, so it keeps working when a dated model is retired. With `home_assistant`, the model is chosen in Home Assistant's AI integration. |
| `ai_requests_per_minute`, `ai_tokens_per_minute`, `ai_requests_per_day` | `15`, `250000`, `500` | Your AI plan's limits (the defaults are Gemini's free tier). Every AI request waits its turn so they're never exceeded. Background work (reading manuals and documents, value estimates) waits as long as it takes, into the next day if needed; something you're waiting for (identifying a photo) gives up after 30 seconds and says when to try again. The day's count survives restarts. 0 = no limit. **Settings → AI** shows what's been used. |
| `ai_retry_cooldown` | `60` | When the AI service says "too many requests", every AI request pauses this many seconds, then tries again. |
| `barcode_open_facts` | `true` | Open Food/Products/Beauty Facts lookups (free, no key). |
| `barcode_upcitemdb` | `true` | UPCitemdb trial lookups (free, 100/day). |
| `barcode_lookup_api_key` | | Optional commercial barcodelookup.com key. |
| `admin_users` | `[]` | Extra administrators: Home Assistant usernames (or user ids). Display names are not unique, so they no longer count. Home Assistant administrators are always administrators here. |
| `read_only_users` | `[]` | People who may only view. |
| `default_role` | `member` | Role for everyone else (`member` or `read_only`). |
| `warranty_notice_days` | `30` | When to fire `home_inventory_warranty_expiring`. |
| `expiry_notice_days` | `14` | When to fire `home_inventory_item_expiring`. |
| `max_upload_mb` | `25` | Upload size limit. |
| `photo_detail` | `standard` | `standard` suits a Raspberry Pi. `high` (for a powerful machine or VM) keeps larger photos (6144 px instead of 4096), makes sharper wide-area panoramas and cut-outs, and sends the AI more detail (2048 px instead of 1568), using more memory and AI tokens. |
| `backup_max_mb` | `2048` | Largest backup archive accepted by *Restore*. |
| `log_level` | `info` | |

AI is optional. Without it you type the details in. Search still works: the built-in parser handles questions like "How many USB-C chargers do I own?".

## Roles

The first administrator comes from Home Assistant: anyone who is a Home Assistant administrator is an administrator here, as is anyone listed in `admin_users`. If the App can't read Home Assistant's user list and nobody is configured, nobody is made administrator automatically. Instead, the app shows **Set up administrator**: copy the setup code from this App's **Log** tab and enter it there.

- **Administrator**: everything, plus settings, user roles, backup and restore, and emptying the trash. Members can remove a photo or document from a record, which can't be undone.
- **Member**: search, add, edit, move, lend, scan, manage containers and locations, view history, restore from trash.
- **Read-only**: view and search only.

People are identified by their Home Assistant login, and the history records who made each change.

## Categories

Items choose their category from a fixed list; you can't type a new one on an item. Administrators keep the list under **Set up → Categories**:

- **Add** a category, **rename** one, or add **"also known as"** names (used by search and to match suggestions).
- **Merge** two that mean the same: merging *Kitchenware* into *Kitchen & Dining* moves every Kitchenware item across and keeps "Kitchenware" as an also-known-as name, so later AI or barcode suggestions of "Kitchenware" go into Kitchen & Dining.
- **Delete** a category with no items (otherwise merge it).
- *Equipment* is always there (maintenance uses it) and can't be merged away or deleted.

When AI, a barcode lookup or a photo inventory suggests a category, it's matched to yours: the same name spelled differently ("kitchen and dining") or an also-known-as name. If there's no match the item is left without a category and the form says what was suggested; administrators can add it from the category list with **＋ New category…**.

## Shelf check-ups

Inventories drift. The dashboard's **Shelf check-up** card names the place that most needs a fresh photo inventory: places that hold things and were never photographed come first (most things first), then the longest ago. **Photo** opens the place for a photo inventory, which shows what's new, what's missing and what's moved; **Check it** starts an inventory check of it (see *Checking inventory*). Either one counts as the place's check-up. Once a month the App also sends a `home_inventory_checkup_due` event to Home Assistant (with the place's name and path), so an automation can remind you on your phone.

## Needs attention

**Needs attention** (top of the menu, and a card on the dashboard when something is urgent or due soon) answers *what do I need to take care of?* in one list, most urgent first:
- **Urgent:** overdue maintenance, things lent out and overdue back.
- **Soon:** maintenance due in the next two weeks, parts that upcoming maintenance needs but you don't have, supplies running low, things taken out and not put back for a couple of days, use-by dates, customer equipment in for repair (members and administrators only), and results to review (a manual or document that's been read, or a task whose manual has changed).
- **When you can:** equipment still on a generic schedule or without its manual, items to finish, places to check, warranties ending within a month, things moved just for now, and background work that stopped.

Each group shows a few entries that link straight to where you act, and **Open** for the full list. It only reads what the App already knows; nothing changes until you act. The Home Assistant integration has a **Needs attention** sensor with the number of urgent and soon entries, for a dashboard badge or an automation.

## Checking inventory

To make sure the records match what's really there, open a location or box and tap **Check this place** (or **Check contents**), or use **Check Inventory** in the menu (it suggests the places checked longest ago, and can check a whole category).

The check lists everything recorded there, including boxes and shelves inside it. For each thing:
- **✓** it's here;
- **#** count it: saving corrects the stock to your count;
- **✕** it's missing: it's marked *missing*;
- **Scan barcodes** ticks things as you scan them. Something scanned that the records put elsewhere asks whether to **move its record here** or **just note it**.

**Finish check** records who checked, when, and what was found; the place's check-up date updates. Things you didn't check are left exactly as they were: they are never marked missing, and nothing changes behind your back. The next check of the same place shows what's changed since the last one.

Each item shows how recently it was seen (on its page and in checks): *Checked today*, *in the last 30 days*, *in the last year*, *not checked in over a year* or *never checked*, and *(changed since)* when something has been recorded about it after the check. This is for information only: an old date never makes the App treat something as missing.

### Printed checklist for a box

To check a box away from your phone, open it and tap **Printed checklist**, then **Print checklist**. Every item in the box (and boxes inside it) gets a numbered row with its photo, name, record number and quantity, and boxes to tick: **Back here**, **Dispose**, **Missing**, **Move to ___** (write where) and **Qty now ___** (write the count if it's different). There's space at the end for anything else you found in the box.

When it's filled in, photograph each page (or scan them to one PDF) and tap **Read completed checklist**. You can add pages one at a time with **Read more pages**. The AI reads the ticks and handwriting row by row, matching rows by the printed record number, never by name. It suggests a place for each **Move to** and flags marks it wasn't sure of. Nothing changes yet: check each row, correct anything, choose a place for each move, then tap **Apply**. Everything is applied together and saved as a check of the box. Disposed things go to **Recently deleted** (you can restore them), and missing things are marked missing. Anything written under "also found" is listed so you can add it. Without AI, **Fill in by hand** gives you the same review to complete yourself.

## Possible duplicates

**Set up → Clean-up → Possible duplicates** suggests pairs of products that are probably the same thing: the same barcode, the same maker and model, similar names, or **photos that look the same** even when the names differ ("Black hard case" and "DeWalt carry box"). Each side shows its photos: tap one to see it full size (swipe or use the arrows for the others). **Merge into this one** (on the one you want to keep) moves everything from the other onto it; **Not the same thing** stops suggesting that pair. When you merge, you're asked what to do where both were kept in the same place: **Add them together** (two boxes of screws, 2 and 3, become one record of 5), **It's the same thing recorded twice** (one record with the larger count), or **Keep the records separate**. Things in different places always stay separate records, and a record that's lent out, in use, managed equipment, tagged, in a kit, linked to other items or a customer's is never combined (the App says which were kept apart).

## Quick photos

To inventory a box fast, open the container (or location) and tap **Quick photos**. Take one photo per item; each is saved into that box at once as "Item to identify". Come back later via **To sort & finish** in the menu (the *To finish* tab), which shows the photo beside the details form. **Save & next** moves on to the next one. If AI is configured, a suggested name and category is already filled in. The live shutter needs Home Assistant over https; otherwise the button opens your phone's camera app.

To photograph a whole room first and sort later, tap **Quick photos** in the menu or on the dashboard. Photos taken this way have no place yet. Tap **Next shelf** each time you move to another shelf, box or drawer. Afterwards, open **To sort & finish** (the *To sort* tab): the photos are grouped shelf by shelf. Tap **Put all in…** and choose the shelf (a location) or box (a container). Untick any photo in the group that belongs somewhere else and put it away separately.

Quick photos are saved on your phone before they upload. If you lose signal, or close the app part-way, they upload the next time you open Home Inventory; a banner shows how many are still waiting.

## Asking by voice

Ask "Where is the hedge trimmer?", "Where does the hammer go?" (where it belongs, for putting it back), "I've moved the engine oil to container number 5" (moves it, and asks if the place is unclear), "What's in box 5?", "What maintenance is due?", "What's running low?" or "What's lent out?". It works with Home Assistant Assist once you add a small sentences file, with Siri through an Apple Shortcut that hands your words to Assist, and with Alexa through your own custom skill ("Alexa, ask Home Inventory where the hedge trimmer is"). See `docs/voice.md` in the repository for the setup and the trade-offs (Alexa needs Home Assistant reachable from the internet).

**Voice history** (Admin, administrators): every question asked by voice (Alexa, Assist, Siri through Assist) with its answer, newest first, and a filter for the ones it couldn't answer. Useful to see which names it doesn't recognise. The last 500 are kept for 90 days, on your Home Assistant machine only; **Clear** empties it. Alexa's own "Sorry, I didn't catch that" isn't in it, because that question never reached Home Assistant; the Alexa app's voice history (Settings → Alexa Privacy) shows what Alexa heard.

**Which shelf is this?** On the Scan page (with AI), **Which shelf is this?** takes a photo of a shelf, drawer or open box, works out which of your places it is from the things it sees, and lists what's recorded there but wasn't in the photo. The photo isn't kept.

## Take it and put away

For tools and other things you borrow from their place and bring back:

1. **Take it.** On an item's page tap **Take it**. You can also take it after scanning its barcode (when you have just one of it), or after identifying it from a photo (below). The item is marked as with you (status *In use*), and its record still says where it lives. The Scan page shows what you're carrying. If someone else has already taken it, you're told who, and asked before taking it over (only do that when you have it now); the takeover is recorded in its history.
2. **Put it away.** On the Scan page, scan the label of the box or shelf where you're putting it. You're asked **Put away here?** for each thing you're carrying:
   - if it's the item's own place, or the usual place it was temporarily moved from, it simply goes back;
   - if it's somewhere new, choose **Move it here** (its new home) or **Just this once** (a temporary move: the item remembers its usual place, and *Put back* returns it there).

   No label to hand? On the item page tap **Put away**: it shows where the thing lives, and **Put it back there** returns it. If it's going somewhere else, use **Move** instead.

**Put-away route.** After a job with lots of things out, use **Scan → Collect**: scan the barcode of each thing you used (when you have more than one of something, pick which). Then open **Put-away Route** (Inventory menu, or the link on the Scan page). It lists everything taken, one stop per place it lives, grouped room by room and then place by place within each room (in name order; it is an organised list, not a measured walking route). At each stop tap **All back here**, or scan the place's label. Each thing's result is shown: anything that isn't its usual place is left for you to decide (open it to move it there or put it there just this once), and anything that failed says why. A thing moved somewhere just for now goes back to its usual place. **Everyone's** shows what other people have taken too.

**What is this? Identify by photo.** With AI set up, the Scan page has **What is this? Identify by photo**. Photograph the thing; the AI says what it is and lists your matching items. Pick the right one, then **Take it**, **Take one out** (to use one up), **Put away here** (when a box is open in Scan), or open it. If it isn't in your inventory, **None of these: add it** starts a new item with the name filled in. The photo isn't kept.

## Taking things out of stock by barcode

**Scan → Take one out** turns the scanner into a "used one" button for consumables: every barcode scanned removes one from stock. With a container open in scan mode it takes from that container; otherwise, if you keep the product in more than one place, you're asked which. Low-stock alerts and the shopping list update immediately.

## Using it like an app on your phone

Inside Home Assistant, Home Inventory is a panel in the Home Assistant app, so the simplest "app" is the Home Assistant companion app (or a home-screen bookmark to the panel). The App also ships a web-app manifest and a service worker, so the app loads quickly and keeps working on a weak signal (it caches only the app itself, never inventory data; this needs Home Assistant over https). A standalone install only works where the page is opened on its own rather than inside Home Assistant, because Home Assistant's sign-in session belongs to its own frame.

## Photo inventory (AI, several items in one photo)

With an AI provider set up, one photo can add many things. Open a **location** or a **container** and tap **Photo inventory**.

**Photographing a whole area.** Open the location that holds the area, for example "Basement storage" or "Garage", and photograph the whole area in one picture: several racks side by side, a single shelving unit, a workbench, a pegboard or a closet. The AI:

- works out the **layout**: each rack or unit, left to right, and its shelves from the top down, including things sitting on top;
- lists everything, saying which rack and shelf each thing is on;
- lists things it can see but can't identify too, marked **Unidentified – to finish**. They're saved with their own cut-out photo on the **To finish** list, so you can say what they are later (untick the badge if you name one in the review);
- treats storage boxes, bins and totes as **containers**, named from their labels ("Party supplies", "Double bedding covers"), so you can open each one later and photograph what's inside.

In the review, the **Layout** panel matches each rack and shelf to a place you already have, or creates it (rename it if you like). Each entry's **Put on** can be changed, and only places that something actually goes on are created. Photographing the same area again later reuses those places and recognises what's already recorded. Everything is saved together when you tap **Confirm inventory**: new places, containers and items, each with a photo cut out of the big one. Each row shows its cut-out; if it shows the wrong part of the photo, untick **Photo** and that entry is saved without one. For things already saved with a wrong cut-out, open any one of them and tap **Wrong part of the photo? Redo cut-outs**: the AI looks at the original photo again and makes new cut-outs for everything that photo inventory added (items and boxes). Anything it can't place shows the whole photo instead, and photos you added or chose yourself are kept.

**A long wall or bench.** If one photo can't take it all in, tap **Wide area (2-4 photos)** and choose 2 to 4 photos taken left to right, overlapping a little. They're joined side by side into one panorama, and the AI looks at the whole area at once. Cut-outs and later photo inventories work as with a single photo.

**Labels for new boxes.** When a photo inventory adds boxes, it offers to **Print labels** for them straight away, so they can be scanned later.

**One shelf or one box.** Open that shelf or container and photograph it; everything goes there.

**Look closer for missed things.** In the review, **Look closer for missed things** has the AI look again at overlapping close-ups of the same photo (four for a normal photo, more across a wide panorama), which catches small and half-hidden things the first look missed. New finds are added to the list for you to check; things already listed or already recorded aren't added twice. It uses a few AI requests, so it's a button rather than automatic.

**Look again without a new photo.** **Last photo again** has the AI go through the latest photo inventory photo of that place once more. This is useful after an update, or to pick up things it couldn't identify before. Things already recorded are recognised, so you only review what's new. Every photo button also lets you choose a photo from your library instead of taking one.

In every case nothing is saved until you confirm. Edit names and quantities, tap **Details** for category, maker, model, notes and whether it's an item or a box, remove anything wrong and **Add something it missed**. Things already recorded but not seen in the photo can be kept, marked missing or deleted. The AI's guesses can be wrong, especially counts, brands and partly hidden things, so check before confirming.

**Re-scanning a shelf.** A second photo inventory of the same place is told what's already recorded there, so it reuses those names and boxes instead of adding them again. If a box's or item's cut-out shows the wrong part of the photo, open it and tap **Wrong part of the photo? Redo cut-outs**.

## Receipts, warranties and other documents

Add documents to an item under **Receipts & documents**. A document can be a PDF or a photo of a receipt, warranty card, invoice, order email, manual or certificate. If you're not sure what type it is, choose *Not sure – let AI work it out*.

With AI set up, each document is read in the background. A few seconds later the document shows what it is (e.g. *Receipt – 6 things to fill in*). Tap **Review** to see what it found:
- Purchase date, price, shop, warranty start and end, make, model and serial number, whichever are printed on it.
- **Empty fields are ticked.** Anything that would replace a value you already have is shown with both values and left unticked, so nothing is overwritten unless you choose it.
- You can correct a value before saving. The document can also be filed under the right type and named (e.g. "Lowe's receipt").
- A document that's clearly about a different product isn't used to fill anything in.

**Warranty claims.** **Download the claim pack** (under *Receipts & documents*) gives you a ZIP to send to the shop or maker: a one-page summary (make, model, serial number, where and when it was bought, price, warranty dates) plus the receipts, warranty documents, other documents and photos.

**What it's worth.** With AI set up, **Estimate with AI** (next to *Value* in *Details*) gives a rough replacement price and a second-hand range, with what it assumed. It's marked as an AI estimate and dated. The **Inventory report** keeps it in its own column and shows a total for items without a price; a price you entered always comes first.

To estimate many items at once, open **Inventory report → Estimate values with AI** (administrators). Choose **Items without a price**, **Items in a category** or **Everything**; it shows how many items and AI requests that is before you start. The same product kept in several places is estimated once, and items estimated in the last 30 days are skipped unless you tick *Include items estimated in the last 30 days*. It runs in the background with a progress bar, so you can leave the page, and **Stop** ends it early. Customer equipment is never included.

Values are only ever copied from what's printed, never guessed. A warranty end date is worked out only when the document gives both the purchase date and the warranty length. A scanned PDF is read from pictures of its first pages. Files added from **Read the manual** are recognised too, so a receipt added there by mistake is flagged and can be filed correctly. **Dismiss** hides a suggestion, and **Read with AI** reads an older document.

## Undo

Quick changes don't ask "are you sure?" first; they tell you what happened with an **Undo** button for a few seconds: using or adding one, moving an item (back to where it was), changing its status, deleting an item or an empty location, and moving several items at once. Deleted items can also be restored later from **Recently deleted** or the Trash. Deleting a container still asks first, because its contents are moved out.

## Working with several items

On **Items**, tap **Select**, tick the items you want (or **Select all**), then use **Move**, **Edit** or **Delete** in the bar at the bottom. Tap an item's photo to see it full size (tapping the rest of the row ticks it). **Edit** changes only the fields you fill in. Choose **Sort: Location** to see items grouped by where they are.

## Equipment

**Equipment versus inventory.** A Toro mower is something you *manage*; a bottle of engine oil is something you *store*. Both are ordinary items underneath, with the same search, barcodes, labels, photos and voice answers, but managed equipment also has its own **Equipment** section (in the menu: *Equipment & repairs*) with what managing it takes: its checklist, manual, parts, readings and history. The oil stays ordinary inventory even when the mower uses it.

**Making something equipment.** Open the item and tap **Manage as equipment** (at the foot of *Details*). Any item can be; items in the *Equipment* category get the link first. **Make it an ordinary item** (in the equipment's **Edit** details) turns it back: it leaves the Equipment section and its tasks stop being scheduled, but **nothing is deleted**. Its details, tasks and service history come back if you manage it again.

**The Equipment list** shows each machine with its next job, overdue and due-soon work, hours and last service, most urgent first. Search by name, make, model or serial number, or filter by type, status (overdue, due soon, up to date) and lifecycle (active, in storage, under repair, loaned out, retired, disposed of; retired and disposed equipment is hidden unless you ask for it).

**An equipment page** answers "what does it need?" at a glance:
- **Status**: the next job, what's overdue or due soon (with **Done**), the last completed service, where it is, and where its maintenance plan comes from: *the manufacturer's manual*, *a manual you confirmed fits*, or *generic* (a typical schedule, not this model's).
- **Maintenance checklist**: every task grouped as the manual groups them (before each use, after each use, by hours, periodic, seasonal, annual, storage, one-time), each with its interval, when it was last done and is next due, its parts, and **where it comes from**: the manual's file, section and page, "generic", or "added by hand". **Done** records the work; **Disable** takes a task out of this machine's schedule without deleting it (**Enable** brings it back). Tap a task to edit it.
- **Parts and consumables**: everything its tasks use (one service each). Tap **Edit** (or a task's name under a part) to change what a task uses straight from here: search your parts, part numbers or standards ("10W-30"), set the quantity, remove a line. On the checklist, a task's **Needs: …** line opens the same editor, and a task with no parts has **+ Add parts**. When you add or edit a task, **Parts and consumables it uses** is on the same form. The list shows what you have, **where it's kept**, what to buy (**Add to shopping list**), and which are needed soon. A part shared with other machines (the same oil or plug) is one stock record, never counted separately per machine. Only that exact part, or a **standard** it's linked to, counts as stock: if the manual names a specific plug ("Champion RN9YC") and you keep a standard "Spark plug", tap **Use a standard I have…** under the part and choose it, and your spark plugs count from then on. Choose only a standard that really fits. The other way round: when the job needs a **standard** ("Engine oil") and you keep a particular brand (a 5 L bottle of Castrol), tap **It's something I have…**, choose the bottle and say how much one holds; it then counts for every machine that needs that standard. (A part from the manual saved as a specific product can be made a standard from **Use a standard I have…**.)
- **Details**: purchase, warranty, engine, fuel, specifications, what its maintenance has cost so far, and its Home Assistant sensors.
- Below: the hour meter and readings chart, sensors, **Log service**, **Add task**, **Read the manual**, the service history, and **Edit** for its details (type, engine, fuel, meter, status and where it came from).

**Quick actions** at the top of an equipment page: **Log hours** (or uses), **Record service**, and its status (active, in storage, under repair, loaned out, retired, disposed of). An NFC tag on a machine (see *NFC tags*) opens its equipment page, and its "log hours" and "record service" actions go straight there too.

**Home Assistant entities.** Under *Details → Home Assistant*, **Link an entity** connects the machine to things Home Assistant knows about it:
- **Operating hours** or **uses**: a runtime sensor or counter. These record readings that move maintenance due dates, so only a suitable sensor (a number in a time unit, for hours) is accepted, and a reading never goes backwards.
- **Battery**, **energy**, **power**, **on/off** or **something else**: shown with its current value on the equipment page. Nothing is recorded from these, and they never create maintenance on their own.

**Check it** first shows the entity's current state and anything that looks wrong (a temperature sensor offered as a battery, an unknown entity); you then link it, or not. An entity that is later unavailable or removed is shown as such, and **✕** unlinks it (readings already recorded are kept).

**Print checklist** makes a PDF service checklist: each job with tick box, interval, last done and next due, the parts it needs (marked *have* or *BUY*), and its source. Tasks from a generic schedule are marked GENERIC.

**Maintenance reports** (link on the Equipment list): **Overdue** (most overdue first), **Upcoming** (due within a week, month, 3 months or year), **History** (completed work with dates, hours, parts and costs, and the total) and **All equipment** (each machine's status, next jobs, plan source and last service). Each prints.

## Maintenance

For mowers, trimmers, saws, generators, pressure washers, snow blowers or anything else that needs servicing:

1. Open it and tap **Manage as equipment** (see *Equipment* above).
2. Pick the kind of equipment. A **generic** schedule is added as a starting point, such as oil every 50 hours or yearly, whichever comes first, clearly marked as generic: it isn't your model's manual. Read the manual (below) to replace it with the manufacturer's schedule, or check it against the manual yourself and change, add or remove tasks.
3. For a used machine, enter its current hours first, so it isn't shown as overdue for everything.

On the item page:
- **Log hours** records a meter reading. Tick *Estimate* if there's no hour meter, or *Correction* if the meter was replaced.
  - **Photograph the hour meter** to log a reading from a photo. With AI set up it reads the number for you (including the tenths drum) and you check it; the photo is kept with the reading.
  - **Date of the reading** can be any past day, so older photos can be logged afterwards. A photo picked from the gallery uses the day it was taken. Each reading has to fit between the readings either side of its date.
  - Readings build a **chart of use over time**, with your average hours a week. Hours-based tasks then show roughly when they'll be due at that rate (e.g. "in 18.0 h (≈ 14 Mar at your usage)"), and the **Maintenance** page lists them among the jobs due in the next 7, 30 or 90 days.
- **Done** on a task records the work, including parts, costs, who did it, and photos or receipts. It also works out when the task is next due, from the date and hours you entered.
- A task can also be skipped once, deferred to a date, or marked not applicable.
- **Log service** records unscheduled work or older history; past dates are fine.

The **Maintenance** page lists what's overdue, what's due in the next 7, 30 or 90 days, equipment with no service recorded yet, and recent work.

**This season** lists the dated jobs for the next three months, and suggests seasonal jobs your equipment doesn't have yet (soonest first), such as winterising the mower in October or a pre-season check in March. **Add** turns one into a yearly task, due on the 1st of its month. If you're in the southern hemisphere, choose it under **Settings → Seasons**.

**Reminders.** Once a day, each task that has just become due soon or overdue sends one `home_inventory_maintenance_due` event to Home Assistant. It says whether the parts are in stock and which are missing. Parts it needs that aren't in stock are added to **Restock** (turn this off under **Settings → Add missing maintenance parts to the shopping list**). To get these on your phone, turn on **Send maintenance reminders to your phone** in the Home Inventory integration's options and choose your phone's notify action.

Service history is kept when tasks are changed or removed, and even when you make the equipment an ordinary item again.

**Stock is only used when you say so.** Recording a service with its parts doesn't take anything out of stock; tick **Take from stock** on a part to do that.

**Maintenance plan.** **Reports → Maintenance plan** lists every piece of equipment with its service jobs, how often each is due, when it was last done and the parts each job needs (with whether they're in stock). Print it to keep in the workshop.

**Season mode.** **Reports → Season mode** gets the equipment ready for spring (pre-season checks, oil, plugs, filters, blades, chains) or put away for winter (stabiliser, running dry, batteries in), with anything overdue too. It lists each machine's jobs, the parts still to get (**Add all to the shopping list** in one tap), the **fuel and oils** your machines use (2-stroke oil, petrol, engine oil, bar oil, stabiliser) with what you have and what's missing, and the **hour meters to photograph** on machines without a sensor. A monthly `home_inventory_meter_reading_due` event (for each machine whose last reading is over 30 days old) lets an automation remind you.

**Service history PDF.** On a machine's Maintenance section, **Service history PDF** downloads a record of the machine: make, model, serial and engine, its specifications and parts, every service with date, hours, work and parts, and its schedule. Useful when selling it or for a warranty claim.

**Is it worth fixing?** **Worth fixing?** on the Maintenance section compares a repair quote with the price of a new one (the AI value estimate, or what you paid) and the second-hand value: over about half the price of a new one, or more than an older machine is worth second-hand, usually isn't worth it.

### Reading the manual

On equipment you track, **Read the manual** has the AI read its owner's manual. Choose the PDF attached to the item, or add one. A scanned PDF is read page by page as pictures: the first 12 pages, or the pages you type in **Pages to read** (e.g. 18-26). For a paper manual, photograph the maintenance pages. For equipment you haven't set up yet, **Manage as equipment** offers **Read the manual** first: reading it sets up the schedule and parts.

The AI picks out:
- **each service and its interval**, such as "change oil every 50 hours or yearly, first at 5 hours";
- **what that particular service needs**, since the 50-hour service may need oil only while the 100-hour service also needs a plug and an air filter;
- **the parts and consumables**, with part numbers and grades exactly as printed and the page they're on.

You then review the result:
- Untick anything you don't want, and correct anything that's wrong.
- A service that matches one of your tasks updates it instead of adding a copy.
- A part that's already in your inventory, matched by part number, is reused.
- Oil or grease given only by its grade becomes a **standard** (see below).

Nothing is saved until you tap **Save the plan**. Part numbers are only copied from the manual, never guessed.

**Is it the right manual?** The App compares the manual's manufacturer and model numbers with the item's. If they don't clearly match, if the item has no model number, if the manual doesn't say which model it's for, or if it covers several models whose schedules differ, you're told why and must tick **I've checked: this manual's schedule applies to my item** before the plan can be saved. Nothing is chosen silently.

**Where every task comes from.** A task from the manual records the file, the section and the page, which reading it came from, and exactly what the manual said. The checklist shows this source, and the printed checklist too.

**Your changes are kept.** Edit a task from the manual (its interval, say) and it's marked as changed by you. When the manual is read again (a better scan, a newer manual), tasks you haven't changed are updated in place (never duplicated); a task you changed keeps your version, and if the manual now says something different it's flagged for review with both values: **Keep mine** or **Use the manual's**. Disabled tasks stay disabled.

**Reading several manuals at once.** **Read the manual** lists the machine's manuals in the order set on its page, all selected, with **Select all manuals**. They're read together in that order: when two say different things about the same job, or name different parts for the same role (two engine oils, two oil filters), the higher one wins, and the review shows what the other said. For **engine jobs and parts** (engine oil, oil filter, spark plug, air and fuel filters), a manual marked as the **Engine manual** wins whatever the order, so the engine maker's oil and intervals are used for the engine and the mower maker's for the deck, blades and transmission. Read later, a manual's part replaces the same role's part from a lower-ranked manual instead of adding a third oil; a part you chose yourself is never replaced.

**Several manuals.** Equipment often comes with more than one: the operator's manual and the engine maker's manual, a parts list, a shop manual. The equipment page lists them under **Manuals (first one wins)**: say what each one is, and use the arrows to put them in order. When two manuals say different things about the same job (the operator's manual says change the oil every 50 hours, the engine manual every 100), the one higher in the list wins: read together, its answer is kept and the review shows what the other one says; read separately, reading a lower-ranked manual never changes a job a higher-ranked one set (the App tells you which jobs it left alone). Your own changes still win over every manual. Manuals you haven't ranked count after the ranked ones, oldest first.

### Parts, consumables and standards

Each task can list the parts it uses: tap **+ Parts** under the task. Each part shows whether you have enough:
- **In stock**;
- **Not enough**;
- **None in stock**;
- **Check**: something might do, but you haven't confirmed it yet.

**Standards (any brand will do).** A standard is a grade rather than a brand, such as "Engine oil SAE 10W-30".
- A task that needs a standard can use any brand you've confirmed as meeting it.
- A task that names a brand can also use equivalents, unless you untick **Or an equivalent** (for example, if the warranty requires that brand).
- To link a product to a standard, open it and tap **Part details**. Enter its pack size (e.g. 1 L) and specifications (e.g. Viscosity: 10W-30). Matching standards are then *suggested*, and you **Confirm** each one. Nothing counts as equivalent until you confirm it.
- **It's been replaced by…** records a superseded part number. The newer part counts too, but only one step: a part that replaced the replacement isn't counted.

**Parts needed.** On the **Maintenance** page, this tab adds up the parts for everything due across all your equipment. If the mower and the generator both need 10W-30, one bottle of Castrol counts once for both. Anything short can be added to the shopping list.

**When you complete a service**, its parts are filled in from your stock:
- Pieces such as plugs and filters are taken out of stock.
- For oil and other liquids, tick *used up* when a bottle is empty.

### Consumables: designation, not brand

For consumables, the designation matters and the brand doesn't: 10W-30 engine oil is 10W-30 from any maker, but it isn't 10W-40. The App recognises what a consumable is from its name: its **Type** (engine oil, 2-stroke oil, bar and chain oil, hydraulic/transmission oil, spark plug, grease, fuel stabiliser) and its grade (**Viscosity** such as 10W-30 or SAE 30). "Castrol GTX 10W-30 5L" is engine oil, 10W-30. A part's **Part details** shows what was recognised ("from the name"), and you can set Type and Viscosity yourself to correct it.

A **standard** (a part that's "any brand") counts everything with the same designation as stock, without linking each brand: "10W-30 Motor Oil" counts any 10W-30 engine oil, and a plain "Spark plug" standard counts any spark plug. A named part from the manual (Kawasaki 10W-40) also counts other brands of the same type and grade, unless the task says only that product will do. Filters, blades and belts never match like this: they fit by part number. If a brand shouldn't count for a standard, tap **Doesn't meet it** on the standard's page.

**Parts this model takes** (under the machine's maintenance) can be edited: change what a line is for, swap the part, change how much, remove a line (it won't come back when the manual is read again), or **Add** one. A role listed more than once is flagged so duplicates stand out.

## Restocking

**What to buy** (on *Restock & shopping*) adds up everything that needs stock, one line per part: parts that maintenance due within a chosen time needs (a spark plug the mower, generator and snowblower all use is one line), products below their minimum, and repair reservations bigger than what's on the shelf. Each line says why, how many are in stock and reserved, and how many to buy (in whole packs from the preferred shop), grouped by shop. **Add** or **Add all** puts them on the shopping list; nothing is bought for you.

Set a minimum and a restock level in an item's **Restock** section, and add where to buy it (Amazon, Lowe's, Tractor Supply or any shop). The **Restock & shopping** page (near the top of the menu) lists what's running low with suggested quantities, and keeps a shopping list grouped by shop.

**Open at <shop>** opens the product pages; for Amazon, it opens Amazon's own add-to-cart confirmation. Nothing is bought or added for you. Tap **It's in my cart** when it is.

**What's on the list.** Each entry shows what identifies it at the shop: the maker, the part or model number, the shop's own product number (ASIN, item number, SKU) and the barcode, each tappable to copy, plus a **Product page** link (the shop's page if you've set one, otherwise the item's own link).

**Adding by hand.** **Add to the list** on the *Shopping list* tab: search your inventory, or type something you don't have yet and (optionally) its maker, part number, shop code, barcode and product page. A barcode you already know adds that item rather than a new one.

**Bought.** Confirm the quantity and price, and where it goes: added to one of the places you already keep it (showing the new total), somewhere else (pick a box or location, or leave it to sort later), or just recorded as bought. Something that wasn't in your inventory becomes an item in the place you choose. See the [restock guide](https://github.com/suspicious-goose/home-inventory/blob/main/docs/replenishment.md) for what each shop allows.

## NFC tags

Stick NFC tags on equipment, boxes or shelves. Tapping one with your phone opens the record, or goes straight to an action such as *Log hours*. Assign tags from the record's **NFC tags** section. Android phones can write tags directly; on iPhone, copy the link into an NFC writer app. See the [NFC guide](https://github.com/suspicious-goose/home-inventory/blob/main/docs/nfc.md).

## Related items and kits

Keep accessories as separate items, each with its own place, QR label and search entry, and link them:

- On an item, tap **Link**, then choose how they're related. The options are accessory, component, compatible with, stored with, replacement for, or your own words. The link shows on both items, and searching for one shows the others alongside it.
- A **kit** (e.g. "Air compressor kit") groups items that belong together. Give it the container or shelf where it's kept. The kit then shows which items are *with the kit*, *stored separately*, *on loan*, *missing*, or short (not enough). You can mark an item as *Optional*.
- Moving one item never moves another. Removing a link or deleting a kit never deletes items.

## Customers and repairs

**Parts reserved for a job.** On a repair job, **Parts reserved** sets household stock aside for it: search for the part, choose how many, **Reserve**. The parts stay on the shelf and in your stock count, but stop counting as *available*, so maintenance readiness and other jobs don't plan on them. **Use** is the separate, explicit step that takes them out of stock and adds them to the job's parts (charged at what they cost you); **Release** gives them back. Each item shows how many of it are reserved.

If you repair equipment for other people:

1. Add them under **Equipment & repairs → Customers**, with name, phone and email.
2. Open a **repair job**. You can add their equipment at the same time.
3. Record its condition when received and the reported problem.
4. Move the job through *received → awaiting diagnosis → awaiting approval → waiting for parts → in progress → ready for pickup → returned*.
5. Use **Record work** to log work and parts. These also go into the equipment's own service history, so return visits keep the full record.
6. **Work order** gives a printable summary with charges. **Invoice** gives the same as an invoice, headed with your business name and details (set them in **Settings → Preferences**). Parts taken from your stock for a job are charged at what they cost you (their recorded price), unless you enter a price.
7. **Job ticket** prints a small tag (100 × 62 mm) for the machine: job number, customer, phone, the problem and a QR code. Scanning it with a phone, or in the Scan page, opens the job.

**Messages to customers.** In the Home Inventory integration's options, choose a notify action that reaches customers (an SMS gateway, or the SMTP email integration), whether to use their phone or email, and which changes to send (by default *ready for collection*). The customer then gets, for example, "Hi Pat, your Toro mower (job RJ-0012) is ready for collection." The integration reads the customer's number or address from the App only when it sends a message; Home Assistant events still carry no customer details.

Customer equipment:
- is shown with a purple **Customer** badge everywhere;
- is kept out of your household totals, value, warranty and expiry alerts, and low-stock counts;
- can only change owner through **Change owner** on the item page, which asks for confirmation and is recorded in the history.

Customer names and contact details are visible to members and administrators only. Read-only users see "Customer equipment", and Home Assistant events never include customer details.

## Camera access

Live scanning needs Home Assistant to be opened over **HTTPS** (Home Assistant Cloud, or your own certificate) or in the Home Assistant companion app. Over plain `http://` the browser won't open the camera, but **Photo of code** still works: it takes a picture with the camera app and decodes it.

## QR labels

Every container and every location (shelf, cabinet, drawer…) has a permanent 8-character code. Its label keeps working after renaming, renumbering or moving.

Scan a label with your **phone's normal camera**. It opens Home Assistant (log in the first time) and shows that container's contents, or everything stored at that location, including the containers on it.

**Shelf labels.** To label a shelf, rack, cabinet or drawer, open it and tap the QR icon → **Print label**, or choose it under **Print labels → Locations**. Tick **Print contents list** (on by default from a shelf) and the label also lists what belongs there: the shelves or drawers within it (› Top shelf), the boxes (#7 Christmas lights) and the loose items. That way anyone putting something away can see where it goes. Scanning it shows the up-to-date list.

**Styles.** Under **Print labels → Style**:
- **Standard:** everything above.
- **Large print:** a bigger number and name, and the end of the location, with no contents list. It's readable from across a garage.
- **Small drawer:** a small QR code with the number and name as big as they fit. Use it on parts drawers, for example with the **Avery L7651** sheet (65 per A4).

**Colour band per room.** Tick it and each label gets a coloured strip down its left edge with the room's name; every label in the same room has the same colour. The room is the first level of your locations where there's a choice: with a single top-level place (*Home*), it's the places under it (*Kitchen*, *Garage*); with several top-level places, those. A room keeps its colour each time you print.

**Arrows.** A label can carry a large arrow (up, down, left, right or a diagonal) pointing to where the shelf or box is, e.g. a label at eye level on the end of a rack with an arrow up to the top shelf. Set one for all the selected labels, or pick one per label in the list.

The link printed on the label is the address you used to open Home Assistant when you printed it, e.g. `https://ha.example.com/b1a256fc_home_inventory/c/ABCD2345`. Print labels while using the address your phone can reach. To always print a specific address (for example your external one), set *QR label link* in Settings.

The in-app **Scan** screen reads every label format, including labels printed before version 0.1.2.

Location labels print the place's full path (*Garage › Back wall › Metal racking*) in bold above a line, so you can see at a glance where something goes back.

## Backups

The App's data (database, photos, receipts) is included in Home Assistant backups. The App pauses for a few seconds during a backup so the database is captured consistently. Restoring a Home Assistant backup restores the inventory. Administrators can also download a portable archive under **Settings → Backup & restore**.

## Support

See https://github.com/suspicious-goose/home-inventory
