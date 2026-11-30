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

## Quick capture — the point of the site

**NEW INTEL** sits right on the dashboard, front and centre: title + category
(all 12 tabs) + a big concept text box. One button — **[+] SAVE TO VAULT** —
inserts the note straight into the Supabase `notes` table
(`title`, `content`, `category`, `created_at`), shows a visible
`[+] SAVED TO VAULT` (or an error, with your text kept in the box), and the
note appears in the Knowledge Base under its category immediately, with no
reload. That is how a firewall concept learned at 2pm is still in the vault,
visible and accessible, years later — it lives in the database, not in one
browser. **Save as Draft** keeps it in this browser's localStorage instead.

The same Supabase insert is used by **Write a Post → Publish to Vault**
(long-form editor) and by **Quick Private Note** (General note, as before).

## What's in it

- **Dashboard** — hero with typing title + matrix rain, live-status terminal
  card, vault stats (total notes, open tasks, drafts, categories used),
  per-category breakdown pills (click one to filter the Knowledge Base), and
  a terminal **activity log** line showing the last action with a timestamp.
- **Knowledge Base** — posts stored in Supabase (table `notes`). Tabs
  segregate posts by category: Networking, Cybersecurity, SOC Investigations,
  SIEM Use Cases, Firewall Configurations, Threat Hunting, Cloud Security,
  Automation Scripts, Palo Alto, NAC & Zero Trust, SD-WAN, General — plus an
  All tab, a 12-tile category grid, and search. Click a post card to read the
  full body in the reader view (`#`/`##` headings, `-` bullets, HTML-escaped).
  Reader action: **Copy as Markdown**. (There is deliberately no delete
  button in the UI: the Supabase publishable key can insert and read, but
  not delete — deletes return 200 with 0 rows affected. Delete rows from
  the Supabase dashboard Table Editor instead.)
- **Command palette** — press `Ctrl+K` / `Cmd+K` anywhere (or the ⌘K button)
  to jump to any section, start a new capture/task/draft, export the vault,
  or search notes by title/content. ↑↓ + Enter, Esc closes.
- **Export** — download all notes as JSON or Markdown from the Knowledge
  Base toolbar (works from the locally loaded list).
- **Write a Post** — title, category, body (plain text; blank lines = new
  paragraphs, `#` lines = headings, `-` lines = bullets). **Save Draft**
  keeps it in this browser's localStorage; **Publish to Vault** inserts it
  into Supabase.
- **Tasks & Next Tasks** — add a task (title, notes, category, priority,
  optional due date), move it To do → In progress → Done, next-up highlight
  (highest-priority open task), overdue flagging, search/filter, check off,
  delete, and "Turn into post draft" which prefills the editor. Tasks are
  stored in localStorage only — there is no tasks table in Supabase.
- **Cyber Lab** — lab repository / terminal view. **Portfolio** — projects,
  implementations, deployments, certifications, CCNP/CEH.
- **Quick Private Note** — saves straight to Supabase as a General note,
  exactly as the original site did.

No posts or tasks are pre-filled. On first load the only published posts are
whatever is already in the Supabase `notes` table — as of 2026-11-30 that is
Vinay's "Quick Private Note" (2026-06-10, General) and a "WLC" note
(Networking, added 2026-11-30), plus the leftover "[TEST] delete me" test
note (id 4) that cannot be deleted via the API — see the limitation below.

## Deployment (Cloudflare Pages)

Deploy from the repo root with **no build step**: no build command, output
directory is the repo root (`.`). Attach the custom domain `vinaybandaru.com`
in Pages → Custom domains, and keep Cloudflare Access in front of it so the
site stays private to Vinay only.

## Local preview

```bash
cd vinay-vault
python3 -m http.server 8000
# open http://localhost:8000
```

## Notes / limitations

- Publishing, loading and deleting notes need network access to Supabase; if
  Supabase is unreachable the page still loads, shows an error note, and
  drafts/tasks keep working locally. Quick capture never silently drops text:
  on a failed save the text stays in the box and the error is shown.
- Supabase write was verified 2026-11-30: insert of a test note worked and
  it read back immediately — **but delete does NOT work with the publishable
  key** (REST DELETE by title and by id both return HTTP 200 with 0 rows
  affected, `Content-Range: */*`; the row stays). So the test note
  "[TEST] delete me" (id 4) is still in the `notes` table and must be
  removed from the Supabase dashboard Table Editor (or with a service-role
  key) — do not deploy and assume it is gone. This also means the site has
  no delete button for notes, by design.
- Tasks and drafts never leave the browser they were created in.
- The Supabase URL and publishable key are the ones already in the original
  repo's `script.js` — reused unchanged.
