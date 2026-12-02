# Vinay Vault — Personal CyberOps Knowledge Hub (HACKER EDITION)

Vinay Bandaru's private personal blog and learning vault at **vinaybandaru.com**.
A static site — no build step, no framework. Senior Network Security Engineer,
Palo Alto & Cloud Security, CCNP & CEH.

## The look

Single dark hacker theme throughout — near-black background, neon green
`#00ff41` primary with cyan accents, terminal monospace typography (JetBrains
Mono from Google Fonts, with a full system-monospace fallback so the site
still looks right offline if fonts fail). CRT scanlines, a subtle matrix-rain
canvas in the hero (light on CPU, ~15 fps, paused when the tab is hidden,
disabled under `prefers-reduced-motion`), a typing/glitch hero title, `>_` 
terminal prompts and a blinking cursor. Readable on mobile — no horizontal
overflow, fluid type, stacked layouts under 900px.

**Important CSS rule — do not remove:** `style.css` starts with
`[hidden] { display: none !important; }`. Author `display` rules (e.g.
`.palette-overlay { display: flex }`) override the browser's built-in
`[hidden]` styling; without this rule the command palette was permanently
stuck open covering the whole site (bug found 2026-11-30, fixed the same
day). Every overlay on the site (palette, lightbox, detail view, panels)
relies on this rule.

## Multi-page site — every section is its own real page

The vault is a REAL multi-page site, not one page with filters. Clicking
a tab, tile, note, map, image or task opens a different `.html` document
in a new browser tab — each page is a focused, dedicated page for that
thing only, with its own header, back-to-home link, search/filter, list
and create button:

- `index.html` — home: NEW INTEL quick capture, vault stats, activity
  log, category tabs + tiles (links to the pages below), Cyber Lab,
  Portfolio, Quick Private Note.
- `notes.html` — All notes, with the editor + drafts.
- One page per category (12): `networking.html`, `cybersecurity.html`,
  `soc-investigations.html`, `siem-use-cases.html`,
  `firewall-configurations.html`, `threat-hunting.html`,
  `cloud-security.html`, `automation-scripts.html`, `palo-alto.html`,
  `nac-zero-trust.html`, `sd-wan.html`, `general.html`. Each shows only
  its own notes and has a "+ New note in \<Category\>" button.
- `maps.html` — Network Maps: saved maps + the SVG topology builder.
- `images.html` — Images gallery: lab images + upload.
- `tasks.html` — Tasks board (To do / In progress / Done).
- `trash.html` — Trash: deleted items + Restore.
- `topics.html` — Topics: his own tree of tabs (create / delete, tree / grid / table views, `#topic-<id>` detail). The tree is stored as a hidden System row in Supabase and mirrored to localStorage.

All pages share `style.css` and the four JS files, and every page carries
the MFA lock overlay — a locked page shows the login/setup screen, never
the content. `script.js` reads the page from `data-page` /
`data-category` on `<body>` and renders ONLY that page's UI; every
renderer and binding no-ops when its elements are absent, so one shared
script runs everywhere.

**Pages are generated, not hand-written.** `index.source.html` is the
template (a copy of the old single-page `index.html`) and
`gen-pages.mjs` slices its sections out and assembles all 19 pages —
edit the template and run `node gen-pages.mjs` to regenerate; never
hand-edit a generated page's shared sections. `gen-pages.mjs`,
`index.source.html` and `harness.mjs` live only in the working copy:
they are NOT pushed to GitHub and NOT uploaded to Cloudflare Pages.

**URLs:** a note's own link is `notes.html#note-<id>`, a map's is
`maps.html#map-<id>`, a new note is `notes.html#new`, a new map is
`maps.html#map-new`, a new image is `images.html#image-new`, a new task
is `tasks.html#task-new`. A deep link opened on the wrong page redirects
to the page that owns it. Legacy `#cat-<slug>` links (the old same-page
filter, removed 2026-12-02) redirect to the real category page.

**Verification:** `harness.mjs` (`node harness.mjs`) checks the whole
rebuild — every page exists with the lock + scripts, each category page
declares its own category, home tabs/tiles are real links, no page
renders the full home shell, `node --check` on every JS file — and then
boots every page in a Node vm with a stub DOM and a valid lock session
to prove startApp runs, the tabs are links, the legacy `#cat-` redirect
lands on the real page, and the `#note-` / `#map-` / `#new` / `#map-new` /
`#image-new` / `#task-new` routes work, plus one locked-path run proving
the lock overlay still gates a page with no session.

## Theme — dark hacker / light professional

A **☀ LIGHT / ☾ DARK** toggle button sits in the header, next to the
command-palette button, always visible. **Dark hacker is the default.**
The light theme is a proper polished professional variant, not a plain
white page: same terminal/monospace character and green accents, but on
a light paper background (`#eef4ec`) with darker greens (`#00731f`) and
cyan (`#00707f`) so text stays readable everywhere.

- The choice persists in **localStorage under `vv_theme`** and sticks
  across visits and new tabs. It is also applied before first paint by a
  tiny inline script in `<head>`, so there is no dark/light flash on load.
- Every colour on the site comes from CSS variables (`:root` for dark,
  `html[data-theme="light"]` overrides for light), so notes, detail
  views, the map builder, Images gallery, lightbox, command palette,
  Trash, Tasks and stats all follow the theme. Filled green buttons use
  `--on-green` for their text (near-black on dark, white on light).
- Deliberately dark in both themes: the **map canvas** and the **terminal
  panels** (console surfaces — their green-on-black text is designed for
  them) and the **lightbox / palette overlays** (dimming layers). The
  matrix rain in the hero switches to deeper greens on the light theme.

## Vault lock — User ID + password + Microsoft Authenticator (MFA)

The whole site sits behind a lock screen. On every load — unless this tab
is already unlocked or the device was remembered — the vault shows a lock
screen first, and the site (notes, maps, images, tasks, palette) does not
load until it is unlocked. The lock overlay sits above everything,
including the command palette, and the lock screen follows the saved
theme (dark or light).

**First run (setup):** when no lock exists yet, the lock screen is a setup
screen. Vinay creates his own **User ID** and **password** (minimum 8
characters, typed twice). The site then generates a random 160-bit TOTP
secret in the browser and shows it as a **QR code** (scan it in Microsoft
Authenticator: add an account → Other account) and as plain text for
manual entry. He types the 6-digit code the app shows to confirm
enrolment; only then is the lock saved. Nothing is hard-coded — there is
no default User ID, password or secret anywhere in the code. The setup
screen says plainly that this browser hasn't been set up yet (first-time
setup, not sign-in), so it is never mistaken for the login screen.

**Everyday login (two steps):** (1) User ID + password. (2) The 6-digit
code from Microsoft Authenticator — six single-digit boxes with
auto-advance (typing, backspace, arrow keys and paste all work). A wrong
User ID, password or code all give the same generic "Incorrect details"
message — the screen never says which one was wrong. After 5 failed
attempts the lock screen locks out for 30 seconds.

**Sessions:** a successful unlock creates a session in localStorage
(`vv_session_v1`, an expiry timestamp) valid for **1 hour** — unlock once
and every tab, including new tabs opened within the hour, skips the lock;
when the hour passes the lock comes back. Ticking **"Remember this device
for 30 days"** on the code step stores a random 256-bit token in
localStorage, valid 30 days; while it is valid the lock screen is skipped.
A **🔒 LOCK** button in the header locks the vault again immediately
(clears the session). Deep links keep working: after unlocking,
`#note-<id>` / `#map-<id>` in the URL opens that note or map, exactly as
before.

**One login, every browser:** set the lock up once and the **login**
screen (User ID + password, then the 6-digit code) appears on all his
browsers and devices — no more first-time setup on each new browser. The
encrypted lock config is synced through the vault itself: it is stored as
a hidden row in the Supabase `notes` table (category `System`, title
`__vinay_vault_lock__`, content = the config as JSON); the newest row
wins, exactly like note versions. On load, a browser with no local lock
pulls that row down and shows login; a browser with a lock the vault
doesn't know about yet pushes its config up; the newest setup wins if two
browsers disagree (compared by an `updatedAt` stamp on the config). If
the vault is unreachable the browser just falls back to its local lock.
The row is stripped out right after fetching, so it never appears in any
note list, search, stats, export, or detail view — and a
`#note-<id>` link to it opens nothing. The 1-hour session and the 30-day
remember token stay per-browser (each device still times out on its own).
Only the encrypted config is ever synced — never the password or the raw
authenticator secret. Single user only: there is no user-adding anywhere.

**Opening things — always a new tab:** every item opens as its own page
in a new browser tab — notes, maps, images, palette results. Nothing
opens inline on the main page any more: no "Open here", no "Open / Edit",
no lightbox from the gallery. Editing and viewing happen in the tab the
item opened in. The front-page **NEW INTEL** quick-capture box stays
inline for fast capture.

**Forgot / reset lock:** a "Forgot / reset lock" link on the login screen
asks you to type **RESET**; that wipes the lock config (and any remembered
device) from this browser **and** writes a tombstone row to the vault, so
every other browser sees "no lock" and shows setup too. There is no
recovery — after a reset you set the lock up again from scratch and
**re-scan the new QR code in Microsoft Authenticator** (the old account
entry in the app stops working, because the secret is new).

**How it is stored (all client-side, WebCrypto only):** the password is
never stored. It is run through PBKDF2 (SHA-256, 100,000 iterations, a
random 16-byte salt) to produce a verifier hash (stored with its own
salt) and, with a different salt, an AES-GCM key that encrypts the TOTP
secret (only ciphertext + IV are stored, in localStorage under
`vv_lock_v1`, and the same encrypted config is what gets synced to the
vault — see "One login, every browser" above). TOTP is RFC 6238:
HMAC-SHA-1, 30-second steps, 6 digits,
current step ±1 accepted for clock skew. The QR code is drawn by a small
self-contained encoder in `qr.js` (byte mode, error-correction level
M, versions 1–10, best of the 8 masks by the spec penalty rules) — no
CDN, no outside request; the site works behind Cloudflare Access with no
outside requests except the ones it already made (Google Fonts, Supabase).
The QR encoder was verified by decoding its output with two independent
decoders (OpenCV and zxing-cpp) across versions 1–10, including real
`otpauth://` URLs; TOTP was checked against the RFC 6238 test vectors in
node, and PBKDF2 + AES-GCM round-trip / wrong-password rejection was
tested the same way.

**Honest limitation — read this:** this is a **client-side lock on a
static site**. It keeps the vault closed on a shared screen or a borrowed
browser, and it keeps the notes out of sight until the code is entered —
but anyone who can read the site's files (or the browser's localStorage)
can inspect how it works, and the encrypted secret lives in that same
browser. The real perimeter keeping the site private from the internet is
**Cloudflare Access, which stays in front of vinaybandaru.com** — that is
what stops strangers reaching the site at all. True server-side
verification of the password + code (Cloudflare Pages Functions or a
Worker) is a possible later upgrade; until then, treat this lock as a
second, local layer, not as the perimeter.

## Quick capture — the point of the site

**NEW INTEL** sits right on the dashboard, front and centre: title + category
(all 12 tabs) + a big concept text box. One button — **[+] SAVE TO VAULT** —
inserts the note straight into the Supabase `notes` table
(`id`, `title`, `content`, `category`, `created_at`), shows a visible
`[+] SAVED TO VAULT` (or an error, with your text kept in the box), and the
note appears in the Knowledge Base under its category immediately, with no
reload. That is how a firewall concept learned at 2pm is still in the vault,
visible and accessible, years later — it lives in the database, not in one
browser. **Save as Draft** keeps it in this browser's localStorage instead.

The same Supabase insert is used by **Write a Post → Publish to Vault**
(long-form editor), by **Quick Private Note** (General note, as before), and
by **Network Maps → Save map** (see below).

## Note detail view — always opens in a new tab

**Opening any note, map or image opens it in a new browser tab as its own
page** — note cards, map cards, image thumbnails, command-palette results
and History versions all call `window.open()` with the item's own URL
(`notes.html#note-<id>` / `maps.html#map-<id>`), so the item loads fresh in that tab from the
hash, and viewing/editing happens in that tab. There is no "Open here"
and no "Open / Edit" any more — nothing opens inline on the main page.
Each card keeps its **"Delete"** button to move the item to Trash (see
below). The gallery lightbox is only for zooming a picture inside a note
already open in its tab.

**New note (`notes.html#new`):** creating a note also opens its own page — the
`~/write` nav link, the palette's "New Draft" command and a task's "Turn
into post draft" all open a blank editor in a **new tab** (`notes.html#new`), which
hides every other section and shows only the Write editor (same editor:
title, category, body, sections, images, reference links). Nothing is
saved until you hit Publish — no empty row is created first — and after
saving, the tab switches to the saved note's detail view. Resuming a
**draft** from the Drafts list opens it the same way — the draft travels
to the new tab via a one-shot localStorage handoff and the `#new` editor
picks it up. The front-page **NEW INTEL** quick-capture box stays inline
for fast capture.

**Creating anything opens its own page, too:** the same pattern covers
every creation flow, so nothing is created inline on the main page any
more — **`maps.html#map-new`** (blank Network Maps builder, opened by the
**+ New map** button and the palette's "New Network Map" command;
saving switches the tab to the saved map's `maps.html#map-<id>` page),
**`images.html#image-new`** (lab-photo upload, opened by the **+ New image** button
and the palette's "New Image" command; saving switches the tab to the
saved image's detail page) and **`tasks.html#task-new`** (task form, opened by the
**+ New task** button and the palette's "New Task" command). Each tab
hides every other section and shows only that creation page. Reference
links inside notes (Markdown links and the References list) always open
with `target="_blank"`, and the image lightbox stays inline only for
zooming a picture inside a note already open in its tab.

The detail view itself shows: title, category, date, reading time, a
version badge, the fully rendered body (collapsible sections, images,
links), a References list, action buttons, and a History of older
versions.

**Deep links:** opening a note sets the URL to `notes.html#note-<id>` (e.g.
`https://vinaybandaru.com/notes.html#note-5`). The site reads that hash on load and
opens the note straight away — so a note can be opened in a real separate
browser tab, bookmarked, and linked to. The detail view has **Copy link**
(copies the `notes.html#note-<id>` URL) and **Open in new tab** buttons, and the
**Back** button (and the browser Back button) returns to the note list.
Works for the existing notes (ids 2, 3, 5) as well as new ones. Maps have
the same treatment with `#map-<id>` links.

## Deleting — soft delete (tombstones), read this first

**There is no hard delete on the site, because the key cannot do one.**
The publishable key can INSERT and READ the `notes` table, but it cannot
update or delete rows (Supabase RLS — proven 2026-11-30). So the site
**never** calls `.update()` or `.delete()` on `notes`. Instead, deleting
works by **tombstone**:

- **Delete** buttons live on note cards, in the note detail view, on map
  cards, and on image cards. Clicking one asks for confirmation, then
  INSERTS a new row with the same title + category whose content is
  `{"__vinayVaultDeleted": true, "deletedAt": "<ISO timestamp>",
  "previousId": <id of last live version>}`.
- The list, detail view, stats, search and command palette all **skip**
  any group whose newest row is a tombstone (see `latestVisible()` in
  `script.js`) — the item simply disappears from the site.
- **Trash** (`~/trash` in the nav) lists every deleted note, map and
  image with its title, category and deleted date, and a **Restore**
  button. Restore INSERTS a new version carrying the last non-deleted
  content, so the item reappears exactly as it was.
- **Honest limitation, shown in the Trash UI too:** the rows stay in the
  Supabase database — "delete" only hides the item from the site. To
  permanently erase a deleted item, remove its rows in the Supabase
  dashboard Table Editor (or with a service-role key).

## Editing — versions, not overwrites (read this first)

**The publishable key can INSERT and READ the `notes` table, but it cannot
update or delete rows** (Supabase RLS: no update/delete permission for the
anon key — proven 2026-11-30: DELETE returns HTTP 200 with 0 rows affected,
and UPDATE behaves the same way). So the site **never** calls `.update()` or
`.delete()` on `notes` — any code that did would silently do nothing.

Instead, editing works by **versions**:

- A "note" the user sees is really a **group of rows sharing the same
  (title, category)**. The list and the detail view always show only the
  **newest** row of each group.
- **Save changes** in the detail view (the same Write a Post editor — title,
  category, body — pre-filled with the note) INSERTS a brand-new row with
  the same title + category and the edited content. Titles stay clean;
  versions are distinguished by `id` / `created_at` only.
- The detail view shows a version badge (`v3 — latest`) and a **History**
  section listing older versions with dates and excerpts. Clicking one views
  it read-only, with a banner and a "View latest version" button. Older
  versions cannot be edited.
- If the title or category is changed while editing, the save lands as a
  **new note** under the new title/category (a fork); the old versions stay
  under the old title. So: **two genuinely different notes must have
  different titles (or categories), or they will be treated as versions of
  each other.**
- Repeated **Quick Private Note** saves (same title, General) likewise
  become versions of one note — the list shows the latest, the rest are in
  History.

The code that enforces this lives in `script.js`: `groupKey()`,
`latestVisible()` / `latestNotes()`, `versionsOf()`, and `insertNote()`
(insert with `.select()` so the new row's id is returned). Deleting uses
the same insert path with a tombstone row — see "Deleting — soft delete"
above; there is deliberately no `.update()` / `.delete()` call anywhere.

## Sub-parts — sections inside a note

- In the editor, **+ Add section** appends a `## New section` block to the
  body. Rename the heading and fill it in; add as many as you like — a long
  note (e.g. about switches, one switch today, another tomorrow) grows
  section by section.
- In the detail view, every `##` heading renders as a **collapsible
  sub-part** (`<details open>` — click the heading to fold it closed or
  open it again). `#` headings stay plain headings. `-` lines are bullets,
  blank lines are new paragraphs, all HTML-escaped.

## Images

- In the editor, **Add image** offers two ways:
  1. **Paste an image URL** — must start with `http://` or `https://`;
     inserted as `![image](url)`.
  2. **Upload a file from the device** — downscaled in the browser (max
     1200px on the longest side, JPEG quality 0.8) and stored **inline in
     the note body as a Markdown data URL**. No new storage service.
     A single image must stay under ~2 MB after downscaling; anything
     bigger is rejected with a clear error. (JPEG has no transparency, so
     transparent PNGs get a white background.)
## Images gallery — personal lab images

A top-level section, **~/images** in the nav, with its own stat on the
dashboard ("images").

- **Add an image** two ways: **upload a file from the device** (downscaled
  in the browser, same rules as editor images: max 1200px longest side,
  JPEG 0.8, ~2 MB cap after downscaling, clear error) or **paste an image
  URL**. Give it a title and hit **Save image to vault**.
- Each image is saved as a Supabase note in category **"Images"** whose
  content is one Markdown image line: `![title](src)`. Images never appear
  in the Knowledge Base grid (like Network Maps, they are kept out by
  `latestNotes()`), and they have their own detail view via `#note-<id>`.
- The gallery shows thumbnails with title and date. Click a thumbnail (or
  its **↗ New tab** button) to open the image's detail page in a **new
  tab** (`#note-<id>`), where the picture can be zoomed (lightbox) and the
  note edited. Each card also has **Copy Markdown** (copies the
  `![title](src)` line) and **Delete** (soft delete, same tombstone
  mechanism as notes).
- The command palette (`Ctrl+K`) searches image titles too (tag `image`)
  and has "Go to Images" / "New Image" commands.
- Same version rule as notes: two images with the same title both land in
  category "Images", so they would be treated as versions of one image —
  give different images different titles.

## Reference links / URLs

- In the editor, **Add link** asks for a label and a URL and appends
  `- [label](url)` to a **References** section of the note (a `## References`
  heading is created if there isn't one yet).
- URLs are validated: they must start with `http://` or `https://`, and an
  error is shown otherwise. Inline `[label](url)` links and bare `http(s)`
  URLs in note text are also rendered as clickable links that open in a
  new browser tab (`target="_blank"`, `rel="noopener noreferrer"`).
- The detail view also collects every reference link in the note into a
  **References** list at the bottom, with the label and the full URL.

## Network Maps — topology builder

A brand-new top-level section, **~/network-maps** in the nav, with its own
stat on the dashboard ("network maps").

- **Canvas:** an SVG topology canvas (900×520 viewBox). **Add device**
  offers Switch, Router, Firewall, Server, Access Point, Cloud,
  Workstation, Storage, Other — each node shows a two-letter code
  (SW / RT / FW / SV / AP / CL / WS / ST / ??) in its type colour and an
  editable name. Nodes are added near the centre and can be **dragged** to
  reposition (mouse and touch, via pointer events).
- **Connect mode:** switch to Connect, tap two devices, and a labelled
  link is drawn between them (label from the "Link label" box, default
  `1G`; e.g. `10G`, `Trunk`, `192.168.1.0/24`). Tapping two already-linked
  devices shows an error instead of duplicating the link.
- **Select / edit / delete:** tap a device or a link to select it. The
  inspector panel below the canvas lets you rename a device (updates as
  you type), edit a link's label, or delete the selected device (its links
  go too) or link. **Delete selected** also works from the toolbar.
- **Saving:** **Save map** stores the map as a Supabase note with category
  `"Network Maps"` whose content is the map JSON:
  `{"__vinayVaultMap": true, "name": ..., "nodes": [{id, type, x, y, name}],
  "links": [{id, from, to, label}]}` — using the same proven insert path
  as notes. Saving an edited map inserts a **new version** (same version
  rule as notes; maps do not appear in the Knowledge Base grid, and the
  map list shows only the newest version of each map name).
- **Saved maps:** listed below the canvas with device/link counts, date
  and version count. Clicking a card (or its **↗ New tab** button) opens
  the map in a **new tab** (`#map-<id>`), where it loads into the builder
  in that tab for viewing/editing; **Export JSON** downloads that map's
  JSON. **+ New map** opens a blank builder as its own page in a new tab
  (`#map-new`); saving there switches the tab to the saved map.
- **Export:** the toolbar exports the map on screen as **JSON** and as
  **PNG** (SVG serialised and rasterised to 1800×1040 in the browser; node
  colours are set as SVG presentation attributes so the PNG keeps them.
  If PNG rasterisation fails in a browser, it shows an error and JSON
  export still works.)
- **Mobile:** tap-to-add and tap-two-nodes-to-connect are the primary
  interactions; drag is a bonus. The canvas is 420px tall on small
  screens and the toolbar wraps.
- **Finding maps:** the command palette (`Ctrl+K`) searches maps by name
  (tag `map`) and has "Go to Network Maps" / "New Network Map" commands.

## What's in it (everything else, unchanged)

- **Dashboard** — hero with typing title + matrix rain, live-status terminal
  card, vault stats (total notes, network maps, images, open tasks, drafts,
  categories used), per-category breakdown pills (click one to open that
  category's own page in a new tab), and a terminal **activity log** line showing the last
  action with a timestamp.
- **Knowledge Base** — notes stored in Supabase (table `notes`). Every
  category has its own page (see "Multi-page site" above): Networking,
  Cybersecurity, SOC Investigations, SIEM Use Cases, Firewall
  Configurations, Threat Hunting, Cloud Security, Automation Scripts,
  Palo Alto, NAC & Zero Trust, SD-WAN, General — plus an All-notes page,
  and on the home page a tab row + 12-tile category grid linking to those
  pages, and search on each notes page. Cards show a `vN` marker
  when a note has more than one version. Maps are never listed here.
- **Command palette** — press `Ctrl+K` / `Cmd+K` anywhere (or the ⌘K button)
  to open any page (including Network Maps, Images and Trash), start
  a new capture / task / draft / map / image, export the vault, or search
  notes, maps and images by title. ↑↓ + Enter, Esc closes.
- **Export** — download all notes as JSON or Markdown from the Knowledge
  Base toolbar (latest versions only; map rows and image rows are included
  in the JSON export; maps are summarised in the Markdown export).
- **Theme toggle** — ☀ LIGHT / ☾ DARK in the header; dark hacker is the
  default, light is a polished professional variant; the choice is stored
  in localStorage (`vv_theme`). See "Theme" above.
- **Write a Post** — the shared editor for new notes and edits (see above).
  **Save Draft** keeps it in this browser's localStorage; **Publish to
  Vault** inserts it into Supabase.
- **Tasks & Next Tasks** — add a task (title, notes, category, priority,
  optional due date), move it To do → In progress → Done, next-up highlight
  (highest-priority open task), overdue flagging, search/filter, check off,
  delete, and "Turn into post draft" which prefills the editor. Tasks are
  stored in localStorage only — there is no tasks table in Supabase.
- **Cyber Lab** — lab repository / terminal view. **Portfolio** — projects,
  implementations, deployments, certifications, CCNP/CEH.
- **Quick Private Note** — saves straight to Supabase as a General note,
  exactly as the original site did (repeated saves become versions — see
  above).

No posts, tasks, notes, or maps are pre-filled. On first load the only
published notes are whatever is already in the Supabase `notes` table —
as of 2026-11-30 that is Vinay's "Quick Private Note" (id 2, General,
2026-06-10), "WLC" (id 3, Networking, 2026-11-30) and "Firewall" (id 5,
Networking, 2026-11-30). (The "[TEST] delete me" test note, id 4, was
removed from the Supabase dashboard Table Editor on 2026-11-30.)

## Deployment (Cloudflare Pages)

Deploy from the repo root with **no build step**: no build command, output
directory is the repo root (`.`). Attach the custom domain `vinaybandaru.com`
in Pages → Custom domains, and keep Cloudflare Access in front of it so the
site stays private to Vinay only.

**JavaScript is split into four files** (all plain classic scripts, loaded
in this order from every page): `qr.js` — the QR-code encoder;
`maps.js` — the Network Maps topology builder; `tasks.js` — the Tasks
board; `script.js` — everything else (vault, notes, lock/MFA, theme).
They share plain globals, so each file calls the others' functions
unchanged. The split is deliberate, not cosmetic: the single `script.js`
grew to 120 KB and the Cloudflare Pages assets-upload endpoint refused it
(HTTP 500, "error code: 1101", in both JSON and multipart upload forms,
while 27–35 KB files uploaded fine). After the split every JS file is
well under 100 KB except `script.js` itself (~105 KB as of the multi-page
rebuild — it is uploaded gzipped, which keeps the upload small; see
AGENTS.md for the deploy flow). If you add a big feature, keep each file
under 100 KB — split it into its own file the same way rather than
growing `script.js`. The deploy uploads every `.html` page (18 files) plus
`style.css` and the four JS files; `gen-pages.mjs`, `index.source.html`
and `harness.mjs` are build/test tools and are never deployed.

## Local preview

```bash
cd vinay-vault
python3 -m http.server 8000
# open http://localhost:8000
# deep link test: http://localhost:8000/notes.html#note-5
# category page test: http://localhost:8000/networking.html
```

## Notes / limitations

- Publishing, loading and deleting notes need network access to Supabase; if
  Supabase is unreachable the page still loads, shows an error note, and
  drafts/tasks keep working locally. Quick capture never silently drops text:
  on a failed save the text stays in the box and the error is shown.
- **No update/delete via the site, by design** (see "Editing — versions"
  above). Supabase write was verified 2026-11-30: insert works and reads
  back immediately — but delete does NOT work with the publishable key
  (REST DELETE by title and by id both return HTTP 200 with 0 rows
  affected, `Content-Range: */*`; the row stays). Deleting on the site is
  therefore a **soft delete (tombstone)** — see "Deleting" above. Delete
  rows permanently from the Supabase dashboard Table Editor (or with a
  service-role key).
- The version system groups by (title, category): give genuinely different
  notes different titles, or they merge into one note's history.
- Uploaded images live inside the note body as data URLs, so a note with
  several large images is a large database row — the ~2 MB per-image cap
  keeps this in check, but prefer image URLs for big diagrams.
- PNG map export depends on the browser rasterising an SVG image; if it
  fails, JSON export is the fallback. Map node colours are inline SVG
  attributes so the PNG keeps them.
- Tasks and drafts never leave the browser they were created in.
- The Supabase URL and publishable key are the ones already in the original
  repo's `script.js` — reused unchanged.
- **Verification before shipping:** run `node harness.mjs` — it checks the
  pages statically and boots every page in a Node vm with a stub DOM
  (394 checks as of the multi-page rebuild, including the lock gating a
  page with no session and every deep-link route). That is not a real
  browser: hand-test after deploying — open the home page, click a
  category tab and confirm a DIFFERENT page loads (different URL path,
  focused layout), open a note in a new tab, delete and restore
  something, upload an image, and flip the theme toggle and look at
  every section. The lock/MFA flow (setup, login, wrong-code lockout,
  remember-me, reset) was likewise verified in node (TOTP vectors,
  PBKDF2/AES-GCM round-trip and wrong-password rejection, QR decoding
  with two independent decoders) and statically, not in a real browser —
  hand-test it after deploying: do the first-run setup with Microsoft
  Authenticator, log out with the 🔒 LOCK button, log back in, try a
  wrong code five times to see the 30-second lockout, and check the
  remembered-device skip in a fresh tab.
