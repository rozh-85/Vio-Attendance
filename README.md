# Vio Attendance

A React web app for taking employee attendance with QR codes. A supervisor
starts a session and shows two QR codes; employees scan them with their phone to
**check in** and **check out**. Closing a session checks nobody out: whoever
never scanned out is marked **Not checked out**, in amber, so a missed scan is
visible instead of invented. Results export to a cleanly-formatted Excel
workbook, and any one employee's history exports to a Vio-branded PDF.

## How it works

- **Supervisor** signs in at `/VioAdmin`, adds employees, then starts a session.
  A session is two fields: the supervisor's name and the day it covers, which
  defaults to today and becomes the session's name.
- **Add employee** → three fields: **full name**, **phone number** and
  **position**. The employee is identified by their unique phone number and
  receives a short sequential **code** (`001`, `002`, …).
- **Check-In QR / Check-Out QR** → the employee scans, types their code, and is
  marked in / out. Each gate can be opened or paused independently. The QR
  rotates every 5 seconds so a forwarded screenshot won't work; a **Constant QR**
  toggle switches to one code that lasts the whole session and shows its link
  with a **Copy link** button, ready to paste into WhatsApp.
- **Close session** → ends it. Nobody is checked out automatically: anyone still
  checked in becomes **Not checked out** (amber) on the session screen, in the
  employee report, in the Excel sheet and on the PDF, next to **Present**
  (green) and **Absent** (red). The supervisor can enter the real check-out time
  by hand from either the session screen or the employee report.
- **⋯ on an employee row** → mark them **Off**, **Not their shift**,
  **Overtime**, **Hourly leave** or **Official leave** for that session. On
  someone who did not check in, the mark replaces "Absent" — on screen, in the
  employee PDF and in both Excel sheets — and counts as **Excused** instead of
  absent. On someone who did, it shows next to their status. Needs
  [`supabase/attendance-marks.sql`](supabase/attendance-marks.sql) run once.
- **Note button on an employee row** → the supervisor's own note on that
  person in that session (up to 500 characters). A row with a note shows a dot
  on the button and the note under the name; a row without one shows nothing
  extra. The note is on the employee report and printed on the employee PDF
  under that session. Notes live in their own supervisor-only table, so they
  never go back to the employee's phone with a check-in. Needs
  [`supabase/attendance-notes.sql`](supabase/attendance-notes.sql) run once.
- **Delete session** → after a confirmation, removes the session for good
  together with its attendance and check-in log. The database must allow
  signed-in supervisors to delete sessions; until it does, the button says so.
- **Export Excel** (per session) → one sheet: code, name, position, check-in,
  check-out, total time present.
- **Employee report** → search an employee, narrow to a **month** or a **custom
  date range**, tick the sessions that belong to them, correct any missed scan
  by hand, and **Export PDF**. The chosen period is printed on the PDF, so an
  exported report always says what it covers.

> QR codes simply encode a URL (e.g. `…/checkin/<sessionId>?t=…`). Any phone
> camera opens it — no in-app scanner or native app required.

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + production build
```

The live Supabase project is already configured in `.env` (gitignored). See
[`.env.example`](.env.example) for the shape of it.

## Database

Everything lives in one file: [`supabase/schema.sql`](supabase/schema.sql).

1. Supabase Dashboard → **SQL Editor** → **New query** → paste the whole file →
   **Run**. It creates the tables, the code sequence, the four employee-facing
   functions, row-level security and the grants. Safe to re-run.
2. Supabase Dashboard → **Authentication → Users → Add user** → create the
   supervisor login (email + password, "Auto Confirm User" ticked).
3. Open the app at `/VioAdmin` and sign in with that account.

To record the phone's approximate GPS position with each check-in, run
[`supabase/check-in-location.sql`](supabase/check-in-location.sql) after the
main schema. Coordinates are shown only on the owner-gated `/rozhadmin/locations`
page; if an employee declines the browser's location prompt, the check-in still works
without coordinates. To also record the network each check-in came from (for
spotting VPNs), run [`supabase/check-in-network.sql`](supabase/check-in-network.sql).
See [Checking where people check in from](#checking-where-people-check-in-from).

A commented-out smoke test at the bottom of `schema.sql` runs the whole flow
(create session → register employee → check in → check out) and cleans up after
itself, if you want to prove the database works before touching the UI.

| Table             | Holds                                                     |
| ----------------- | --------------------------------------------------------- |
| `employees`       | `code`, `full_name`, `phone` (unique), `position`          |
| `sessions`        | supervisor, title, location, status, the two QR gates      |
| `attendance`      | one row per employee per session, with in/out timestamps   |
| `check_in_events` | append-only phone, optional GPS and network log per check-in |

The app talks to the database with the public **anon key**, which ships inside
the browser bundle. That key can do only four things, all through
security-definer functions: look a code up by phone, check in, check out, and
read the session list. It can never read or edit the employee roster — that
needs a signed-in supervisor.

## Spotting proxy check-ins ("check me in, I'm not there")

The first time a phone checks an employee in, it stores a random **device id**
in its own browser storage. That id rides along with every later check-in, and
the first one opens an **8-hour window** that every later check-in from that
phone joins.

**Nothing is ever blocked.** A phone may check in as many employees as it likes —
the point is that the supervisor sees it. As soon as a phone checks in a *second*
employee, it is reported in two places:

- **On the session screen**, a **Shared phones** card naming everyone that phone
  checked in, with codes and times. Whoever checked in first is marked: that's
  most likely the phone's owner, and the rest were checked in by them. Those
  employees also get a "Same phone as …" line in the table. Both appear **only
  for whoever unlocked the owner report** — an ordinary supervisor opening the
  same session is never even sent the data.
- **On the `/rozhadmin` page**, the same report across every session. Filter by
  period, pick a single **session** (the list offers only sessions a shared phone
  actually touched), or search by employee.

  That page names employees suspected of checking in for each other, so it is
  **unlisted**: reached by typing the address, and asking for the owner's email
  and password on top of the supervisor sign-in. The password is entered once and
  stays in on that device (untick *Keep me signed in on this device* on a shared
  one). **Lock** on Home, or signing out of the supervisor account, closes the
  private pages again, and so does changing the password. Change who can open it with `VITE_OWNER_EMAIL` /
  `VITE_OWNER_PASSWORD` (see [`.env.example`](.env.example)); the built-in
  password is stored only as a SHA-256 digest in
  [`ownerGate.ts`](src/services/auth/ownerGate.ts).

  > That gate runs in the browser, so it hides the page rather than securing it —
  > anyone with devtools can get past it, and by default any signed-in supervisor
  > could query `check_in_events` directly. To make "only me" true in the
  > database, run [`restrict-device-log.sql`](supabase/restrict-device-log.sql)
  > with your Supabase login email in it. Employees keep checking in either way.

The window follows the phone, not the session: a phone that checks in one
employee in the morning and another before lunch is reported in both. Because
two sessions are often open at once, **every name carries the session its
check-in actually landed in**.

The window length lives in one place per side —
`DEVICE_SESSION_WINDOW_HOURS` in [`src/utils/device.ts`](src/utils/device.ts)
and `v_window` in the SQL `check_in` function. Change them together.

> This makes casual proxy check-ins obvious; it does not make them impossible.
> An employee who clears their site data or opens a private tab gets a fresh
> device id. Treat the report as a prompt to look up, not as proof.

## Checking where people check in from

Set the work sites once under **HR management → Locations & devices → Add work
location**: a name, the latitude and longitude of the building (in Google Maps,
press and hold on it) and an allowed radius — 100–200 m suits an office. Only
**active** locations count. **Test a geofence** on the same page checks any
position, or this device's own, against exactly the rule the report uses.

From then on every QR check-in's GPS is compared with those locations, and the
**`/rozhadmin/locations`** page names:

- **Outside** — the phone was beyond the radius of every active location. The
  page says how far, from the nearest one, with a map link.
- **No location shared** — the employee refused the location prompt, or the
  phone gave no GPS. Nothing shows they were on site.

That page is the only place any of this appears: it sits behind the same owner
password as the shared-phone report, and the session screen, the HR pages and
every supervisor never see it. On **Today** it refreshes itself every few
seconds, so it can stay open during check-in. **Nothing is ever blocked.** The
comparison lives in [`geofence.ts`](src/services/attendance/geofence.ts).

**VPNs.** A VPN changes the phone's internet address, never its GPS, so it
cannot move a check-in inside a work location. After
[`supabase/check-in-network.sql`](supabase/check-in-network.sql) has been run,
the database also records each check-in's network address, and its country
when Cloudflare (in front of Supabase) passes one through. When it does not,
the owner page looks the address up itself ([GeoJS](https://www.geojs.io/),
then [country.is](https://country.is/) — only the bare address is sent, once
per address). A network outside `VITE_HOME_COUNTRY` (`IQ` by default) is
marked **VPN?** on that page, next to where the GPS says the phone really was;
the **VPN** filter lists them all.

**When a phone shares no location**, the employee's check-in screen says why —
location blocked for the site, GPS off, too slow, or a browser that cannot
share it — and how to fix it. A precise GPS fix that is slow indoors falls
back to the phone's quicker, rougher position rather than none.

> What this cannot catch: a fake-GPS app on a rooted or developer-mode phone
> reports whatever position it is told to. The rotating QR (someone on site has
> to show it) and the shared-phone report still apply in that case.

## Branding

The official letters are traced in
[`src/services/pos/logo.ts`](src/services/pos/logo.ts); every logo is drawn from
them:

- [`public/vio-logo.svg`](public/vio-logo.svg) — the favicon and the in-app logo.
- [`public/icons`](public/icons) — the same drawing as PNGs with square corners,
  for the phone's Home Screen. Export them again if the logo changes, under a new
  name: an iPhone keeps the old picture for a name it knows.
- [`src/brand.ts`](src/brand.ts) — the name, the colours, and the inline copy of
  the mark that is printed into the PDF report.
- [`src/index.css`](src/index.css) — the `--color-brand-*` tokens every
  `brand-*` utility in the UI reads. Keep them in step with `src/brand.ts`.

Vio red is `#A5292B`.

**The logo reveal** is in [`index.html`](index.html), so it is on screen before the
app has loaded: about 2 seconds, once each time the site or the app is opened, not
on a refresh. A tap or a key skips it. It never plays on check-in and check-out, or
on a device set to reduce motion.

## Data layer

All persistence goes through the [`DataService`](src/services/data/DataService.ts)
interface, so the UI never touches the backend directly.

- **`supabase`** (default) — [`SupabaseDataService`](src/services/data/SupabaseDataService.ts).
- **`local`** — [`LocalStorageDataService`](src/services/data/LocalStorageDataService.ts),
  stores everything in the browser. Handy for an offline demo; data is
  per-browser, so cross-device check-ins don't sync. Sign-in is skipped
  entirely when no Supabase credentials are configured.

Switch with `VITE_DATA_BACKEND` in `.env`. If Supabase credentials are missing
the app falls back to local storage rather than failing to boot.

## HR workspace

The authenticated `/hr` route contains the HR workspace described in the HR
brief: employee profiles and document archive, departments and business
sectors, day and overnight shifts, work cycles and assignments, holidays,
attendance reports, typed leave requests with balances and approvals,
performance reviews, recruitment, work locations and geofences, ZK iFace 1000 CSV imports, backups,
CSV reports and an audit log.

### Work day

Everyone without a shift assignment or work cycle works **9 AM – 4 PM
(7 hours), Saturday to Thursday**. *Work time & settings* in the **Rules &
settings** room changes it; the attendance register reads late arrivals,
early leaves and overtime against those hours.

For a shared deployment, run [`supabase/hr.sql`](supabase/hr.sql) after the
main schema. It adds revision-safe HR JSON persistence and a private
`hr-documents` storage bucket. Local development stores the same workspace in
browser storage.

For the Gashben places page and its linked place orders, run
[`supabase/gashben-places.sql`](supabase/gashben-places.sql) after
[`supabase/social-orders.sql`](supabase/social-orders.sql). The script finds the
Gashben seller account by username/display name; it also includes a marked
insert statement for pointing the feature at the account UUID directly.

## Prices and profit on social media orders

**Profit** has its own page at `/rozhadmin/profit`, in the sidebar next to
*Social media orders* once the owner password is entered:

> Sales − goods − sponsors = **net profit**

- **Products** (`/rozhadmin/profit/models`) — a short list of the products
  you sell, empty until you add them. Add one from the catalogue (with its
  photo) or write it yourself, with what one piece costs you: a model on the
  wholesale price list brings its cost, name and type by itself. *Upload
  picture* gives a product your own picture, when you add it or later with
  *Edit* (or a tap on its picture); *Remove* goes back to the catalogue's.
  *N without a picture* above the list shows only those still missing one.
  Edit or delete any of them. Spellings are merged (`V.502`, `v502`, `V-502` and Kurdish
  digits are one model).
- **Add from pictures** (`/rozhadmin/profit/models/add`, the *Add from
  pictures* button on Products) — upload a whole folder of product pictures
  (or many pictures from a phone). Each picture's **file name is its model
  number**: `V-400.jpg` → V-400, `v-502 (2).jpg` → V-502; a camera name such
  as `IMG_2041.jpg` asks for the model. Pictures are made small before upload.
  A picture for a product already there replaces its picture. Costs are set
  afterwards on Products.
- **A cost in dollars** — adding or editing a product, *Cost in dollars
  (optional)* takes the dollar price and that product's own rate
  (today's rate to start with) and fills in the IQD cost. The dollar price and
  its rate are kept with the product (once `social-profit.sql` has been run
  again), so editing shows them; writing the IQD cost by hand makes it an IQD
  price again.
- **Change the dollar rate for all** — the *Dollar rate* box on Products gives
  every product priced in dollars, added before or after, from the wholesale
  list or by hand, a new rate in one go. Costs written in IQD stay, and orders
  already sold keep their cost. One product can still have its own rate.
- **Check costs** — a box on Products lists every product, and every sold order,
  whose cost is not the catalogue's at today's dollar rate (typed by hand, or
  none yet), with the cost and the profit before and after. **Nothing changes
  until the owner ticks a line and presses Approve**; opening Products saves
  nothing by itself. Only the ticked orders change, the others keep their cost.
  *Keep as it is* takes a line off the list on that phone or computer. An order
  sold at an earlier rate the app used (169,000) is the catalogue's cost of its
  day and is not listed. An order whose model is surely a product with a colour
  added (V-657W is V-657) is offered here too. The comparing is in
  `src/services/orders/costCheck.ts`. One correction the owner approved outside
  the app (V-521 at 166,000, sold for 160,000) is in `approvedCost.ts`: it saves
  itself once, and the file can go after that.
- **Change a model number** — editing a product, the model can change too
  (not to one already on the list). Orders already sold under the old model
  keep their cost.
- **Wholesale list 2026** (in the *Dollar rate* box on Products) — the 108
  models of *Vio Catalog – Jumla v4* with their dollar price, read by
  [`scripts/import-wholesale-2026.py`](scripts/import-wholesale-2026.py) into
  `src/services/catalog/wholesale2026.json`. Type today's rate
  (100 $ = 158,000 IQD to start with): products not on the list are added with
  their cost, products without a cost get one, and costs you wrote yourself are
  only changed when you tick the box. It also says which products have no
  picture. Run it again with a new rate when the dollar moves. Products of
  the list that are on yours without a cost are offered under *Check costs*. The colour may be written or left out: V-801
  gets the price and picture of V-801B, V-655B the price of V-655 and the
  picture of the black one. The 15 models only the older
  list had keep their last price for products already on your list, and are not
  offered as new. A product of the list not on yours is added, with its picture
  and cost, from the box at the top with one press. The product list has a
  search box.
- **Sellers write the model and their own price** — on the order form
  (`/orders`), nothing fills in by itself. Your products are suggested as the
  seller writes the model, and a model on your list is ticked green.
- **Profit = the seller's price − your cost × the pieces.** Only orders from
  the start day count (the day the first product was added; *Change* on the
  Products page). Older orders are left out of the profit altogether.
- **A new cost is for new orders** — when a product's cost changes, or the
  product is deleted, the orders already sold keep the cost they had.
- **Spare parts (یەدەگ)** — an order whose item type (or model) says یەدەگ, in
  any keyboard's letters, or *spare*, is only a part of an item: it has no cost, its whole
  price is profit, and it is never asked for a product, whatever model it is
  for. Sellers have one button for it on the order form. All spare parts are
  one row on the Profit page and in its Excel. A cost typed on the order
  itself still counts.
- **Orders to fix** — a counted order whose model is not on your list shows on
  the Products page: pick the product it is, or add the model as a product. Pick the product by
  searching its model or name; a model with a colour letter added (V-657W,
  V.655B) is offered its product (V-657, V-655) under *Check costs*; a less
  certain one (V-1203, grey or white?) is only suggested.
- **The Profit page** shows sales, goods, sponsors and net profit for a
  period, profit or sales by day, how sales become profit, the best-selling
  models and the sponsors, and exports it all to Excel.
- **Sponsors** (`/rozhadmin/profit/sponsors/new`, or a sponsor's own page) —
  platform, amount in dollars (with the rate) or dinars, and the days it ran.
  Its cost is shared evenly over those days. Deleting asks on the page itself.
- **One order's own cost** — on an order's page, *Cost & profit* takes a cost
  for that order alone (a different supplier price).
- Orders with no cost are **left out** and flagged, so a missing cost never
  shows up as profit. Cancelled and returned orders count no sales and no cost.

No pop-ups: going back with something not saved shows a notice on the page
with *Save and go back* or *Leave without saving*.

**Database — run both, in this order, in the Supabase SQL editor** (both are
safe to run again):

1. [`supabase/social-orders.sql`](supabase/social-orders.sql) again — it adds
   the pieces (`quantity`) to orders. Until it is run, an order of two pieces
   is kept as one.
2. [`supabase/social-profit.sql`](supabase/social-profit.sql) — run it again
   after every change. The products (`social_model_costs`: model, name,
   picture, type, cost), per-order costs, sponsors and the start day
   (`social_profit_settings`), readable only by signed-in supervisors; the
   public `product-images` storage bucket the pictures go to (only supervisors
   upload); and `social_price_list()`, which gives sellers the products'
   models, names, types and pictures to suggest — never a cost. The logic lives in
   [`profit.ts`](src/services/orders/profit.ts).

## Repairs (عەتڵ)

The repair desk has its own account, separate from the supervisors:
**`shalaw@vio.com`**. It signs in at **`/repair`**, or at `/VioAdmin` with the
same email and password, which sends it on to `/repair`. The page is in
Kurdish, right to left.

- **عەتڵی نوێ** (new repair): ژمارەی مۆبایل (phone), ناو (name),
  جۆری ئایتم (item type, picked from the same list as the order form, هیتەر,
  چوپەر and the rest, or "شتی تر" to write one), بەرواری هێنان (the day it
  came in), بەرواری چاکردن (the day it was repaired, empty until then) and
  تێبینی (a note).
- **Search by phone.** Any spelling finds the customer: `0750 123 4567`,
  `+964 750…`, Kurdish digits. The customer's profile lists every visit, and
  **عەتڵێکی تر زیاد بکە** adds another repair with the name and phone already
  filled in. Typing a known phone on the form says how many times they came.
- **چاککرا و درایەوە بە کڕیار** (repaired and handed back) closes a repair; it
  can be undone.
- **Red alert.** An item still not repaired **2 days** after it came in
  (`OVERDUE_DAYS` in [`logic.ts`](src/services/repairs/logic.ts)) is red on the
  list, on the customer's profile and in a red banner at the top. The browser
  tab shows the count too. The page reads again every minute.
- **Print, never A4.** A receipt on an **80 mm** or **58 mm** receipt printer,
  or a **50 × 30 mm** sticker for the item itself. The page is exactly the
  receipt's size, so a roll printer cuts it under the last line. The last size
  used is remembered.

**Database: run [`supabase/repairs.sql`](supabase/repairs.sql) once** in the
Supabase SQL editor (safe to run again). It makes the tables, the functions
the page calls, and the `shalaw@vio.com` account (only its bcrypt hash is in
the file; how to change the password is in the file). Until it is run, signing
in says so. Signed-in supervisors may read `repair_tickets`.

## Point of sale (the till)

> **Closed for now.** `/pos` shows "The till is closed" and only sends sales that
> were still waiting on that device. Everything else is kept: the report, prices,
> stock and past sales. To open it again set `POS_OPEN` to `true` in
> [`open.ts`](src/services/pos/open.ts).

The till is at **`/pos`** and has **no sign-in**: whoever has the link can sell,
look up past sales, take returns, and edit or delete a sale. It works in
English and Kurdish, on a computer, a tablet and a phone.

- **Items** are cards with their photo, retail (موفرەد) price in dinars and
  dollars, and their colours. The 54 Black Friday items carry their offer price
  from 1 November to 1 December 2026 and go back to the regular price by
  themselves afterwards.
- **Dollar today.** One rate for every till and every item, changed from the
  button at the top. Open invoices follow it; a price the seller typed stays.
- **Several customers at once.** Each has an own tab, and a save never holds up
  the next one. Every sale needs the customer's **name and mobile**; a mobile
  that bought before fills in its name.
- **Price and discount (داشکاندن)** are fields on every line, in dinars, with
  the commas put in while typing. A price may go up as well as down; a raised
  price is never printed as an offer.
- **A4 invoice** in English and Kurdish: Vio Company, the customer, the items
  with photos, quantity, price, discount, total, the date and the **2-year
  guarantee** with its last day. Also an A4 return note.
- **Past sales**: search by number, customer, mobile or model, with print,
  return, edit and delete on every row. Each opens in a panel on the same page,
  so an open sale on the till is left alone. A deleted sale is only marked
  deleted; a sale with a return is edited once the return is undone.
- **No internet:** sales wait on the device and are sent by themselves later,
  under the same id, so none is saved twice.

The owner's report is at **`/rozhadmin/pos`** (same owner password): items
sold, invoices, days and hours, with filters for period, item, category,
state and search, A4 and Excel. Deleted sales can be put back there.
**Prices and settings** changes the price list, the offer's days, the dollar,
the rounding, and the phone and address printed on invoices, and adds items.

**Database: run [`supabase/pos.sql`](supabase/pos.sql) once** in the Supabase
SQL editor (safe to run again). Until it is run, each till keeps its sales on
its own device. The items and photos come from
[`scripts/import-pos-2026.py`](scripts/import-pos-2026.py), which checks every
offer price against its percentage.

## Employee voice (texts with no name)

For a meeting: the owner makes a **room** at **`/rozhadmin/voice`** (same owner
password) and sends its link, by *Copy link*, *WhatsApp* or the *QR code* on the
screen. Employees open it with no sign-in, in Kurdish or English, and write all
they want in one large box (up to 2,000 letters, about a page). *Send* asks once more,
in the middle of the screen, before anything goes, and then says that it arrived. The
texts show up on the owner's page by themselves, with **New** on the ones not read yet
on that device. *Close* stops the link and keeps what was written, *Reopen* lets it take
texts again. The bin on a room (or *Delete* inside it) deletes it with its texts,
after asking.

**Quick view** (or the eye on a text) reads the texts on the screen, one at a time in large
letters, with *Next* and *Back*, a swipe or the arrow keys
([`QuickView.tsx`](src/components/voice/QuickView.tsx)).

**PDF.** *PDF* on a text makes a file of that one, *Export all* one file with each
text on its own A4 page. It is a real file, not a print window: a phone opens its
share sheet, a computer downloads it ([`voicePdf.ts`](src/services/report/voicePdf.ts)).
The pages are pictures, so their words cannot be selected. A sentence or two stands large
in the middle of its page; a longer text starts at the top, with both edges straight, in
letters of 14 points or more. A text too long for one page goes on to a second one and is
never made small to fit.

**Kurdish letters.** The whole app sets Kurdish in two real weights under one name, *Vio
Kurdish* ([`index.css`](src/index.css)): titles and buttons (600) in Rabar 013, which is a
bold font with no other weight, and all other text in Vazirmatn (free, SIL Open Font
License). Use `font-bold` or `font-semibold` for a title and nothing for reading text, and
keep Kurdish at 14px (`text-sm`) or more. Employee voice and its PDF use `font-rabar`
instead, which is Rabar for every Kurdish letter: Rabar 015 is the regular of the same
design. The printed papers stay in the bold Rabar throughout.

**No name, really.** The database keeps the text and the **day** (and, on texts from
before there was one box, a kind: problem, idea or good). There is no name, phone,
account, device or time, and the list is in random order inside a day. The phone keeps
nothing either. Do not add any of these: the page tells the employees that it is sent
without a name.
(Supabase's own server log lists every request to the whole app with its
network address for a short while, without the text.)

**Database: run [`supabase/voice.sql`](supabase/voice.sql) once** in the
Supabase SQL editor (safe to run again). The database lets only the login
`vioadmin@gmail.com` list the rooms, read the texts or change anything. Whoever
signs in with it is stopped only by the owner password, which hides the page. To
let the owner alone in, make a login of their own in Supabase and put its email
in that file, in `voice_can_read()` and in the check at the top.

## Catalog Management

The unlisted `/catalog` route contains a single Master Catalog and a
snapshot-based catalog builder. The reference products and local image assets
were imported from the supplied Vio catalogue PDF; because that source is a
no-price catalogue, retail and wholesale prices start blank and can be entered
in the Master Catalog. Products photographed in `Appliance images` but missing
from the PDF were added by
[`scripts/add-appliance-images.py`](scripts/add-appliance-images.py), also
without prices, except the air fryers whose retail price is in the folder's
price sheet. The newest wholesale catalogue (*Jumla v4*) added its new models
and corrected names, specifications and photos, by the same
`scripts/import-wholesale-2026.py`. **Import reference** adds what the Master
Catalog lacks, fills blank prices, photos and details — wholesale prices at the
dollar rate of the Products page — and corrects outdated reference details
nobody edited; prices and edits you made are kept.

For shared catalog persistence, run [`supabase/catalog.sql`](supabase/catalog.sql)
after [`supabase/schema.sql`](supabase/schema.sql). Without those optional
tables, the catalog module uses browser local storage when Supabase is not
configured. PDF export opens a print-ready preview so managers can choose
"Save as PDF" in the browser print dialog.

## Project structure

```
src/
  brand.ts           Name, colours, and the inline logo used by the PDF
  components/        Reusable UI (ui/ primitives, QR panels, AttendeeTable)
  hooks/             useSessions, useSessionDetail (with live polling)
  pages/             Dashboard, SessionView, Employee report, Check-in/out
  services/
    attendance/      Shared-phone detection (sharedDevices.ts)
    data/            DataService interface + local & Supabase implementations
    report/          Excel exports + the Vio-branded employee PDF
  types/             Domain models (Employee, Session, AttendanceRecord)
  utils/             id/code/phone, time, device, QR token, url helpers
  routes.ts          Centralised route paths
```

## Routes

| Path                     | Who        | Purpose                                |
| ------------------------ | ---------- | -------------------------------------- |
| `/`                      | Supervisor | Home — every page of the system as a square, in three groups (no sidebar) |
| `/attendance`            | Supervisor | Attendance dashboard — add employees, start sessions |
| `/session/:id`           | Supervisor | Control panel + QR codes               |
| `/employees`             | Supervisor | Employee report + PDF export           |
| `/hr`                    | Supervisor | HR building: a lobby with 4 floors and 11 rooms (`?tab=` is the room) |
| `/VioAdmin`             | Supervisor | Sign in (deliberately non-obvious)     |
| `/rozhadmin`             | Owner      | Phones used by several employees (unlisted, own password) |
| `/rozhadmin/locations`   | Owner      | Check-ins outside the work location, and VPNs (same password) |
| `/rozhadmin/profit`      | Owner      | Profit on social media orders: model costs and sponsors (same password) |
| `/checkin/:sessionId`    | Employee   | Enter code to check in                 |
| `/checkout/:sessionId`   | Employee   | Enter code to check out                |
| `/recover`               | Employee   | Look up code by phone number           |
| `/repair`                | Repair desk | Repairs (عەتڵ): own sign-in, search by phone, small prints |
| `/pos`                   | Anyone with the link | The till: sell, past sales, returns, A4 invoice — no sign-in |
| `/rozhadmin/pos`         | Owner      | What the till sold, every filter, and its price list (same password) |
| `/voice/:roomId`         | Anyone with the link | Employees write about the company, no sign-in and no name |
| `/rozhadmin/voice`       | Owner      | The rooms, their links and what was written (same password) |

Anything else — `/login`, `/register`, any unknown URL, and every supervisor
route while signed out — shows the neutral employee page, so nobody stumbles
onto the admin area.

**On the phone's Home Screen.** Open `/VioAdmin` or Home and choose *Add to Home
Screen*: the app gets the Vio icon and opens on Home, also from an icon saved on
another supervisor page. An iPhone does not share
Safari's sign-in with it, so the first time it asks to sign in once more; in that
app the neutral page leads to the sign-in, because there is no address bar.
Only the supervisor's pages carry the manifest (`useHomeScreenApp`), so a seller
who saves `/orders` still gets `/orders`.
