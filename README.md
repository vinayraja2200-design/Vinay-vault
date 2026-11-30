# Vinay Vault — Personal CyberOps Knowledge Hub

Vinay Bandaru's private personal blog and learning vault at **vinaybandaru.com**.
A static site — no build step, no framework. Senior Network Security Engineer,
Palo Alto & Cloud Security, CCNP & CEH.

## What's in it

- **Dashboard** — hero, live-status card, post / open-task / draft counts.
- **Knowledge Base** — posts stored in Supabase (table `notes`: `title`,
  `content`, `category`, `created_at`). Tabs segregate posts by category:
  Networking, Cybersecurity, SOC Investigations, SIEM Use Cases, Firewall
  Configurations, Threat Hunting, Cloud Security, Automation Scripts,
  Palo Alto, NAC & Zero Trust, SD-WAN, General — plus an All tab and search.
  Click a post card to read the full body in the reader view.
- **Write a Post** — title, category, body (plain text; blank lines = new
  paragraphs, `#` lines = headings, `-` lines = bullets). **Save Draft**
  keeps it in this browser's localStorage; **Publish** inserts it into the
  Supabase `notes` table.
- **Tasks & Next Tasks** — add a task (title, notes, category, priority,
  optional due date), move it To do → In progress → Done, next-up highlight
  (highest-priority open task), overdue flagging, search/filter, check off,
  delete, and "Turn into post draft" which prefills the editor. Tasks are
  stored in localStorage only — there is no tasks table in Supabase.
- **Cyber Lab** — lab repository / terminal view. **Portfolio** — projects,
  implementations, deployments, certifications.
- **Quick Private Note** — saves straight to Supabase as a General note,
  exactly as the original site did.

No posts or tasks are pre-filled. On first load the only published post is
whatever is already in the Supabase `notes` table.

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

- Publishing and loading posts need network access to Supabase; if Supabase
  is unreachable the page still loads, shows an error note, and drafts/tasks
  keep working locally.
- Supabase delete/update of published posts is not wired into the UI — posts
  are insert + read only from this site (matching the original behaviour).
- Tasks and drafts never leave the browser they were created in.
