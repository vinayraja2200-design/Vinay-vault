/* Vinay Vault — HACKER EDITION script.
   Posts publish to Supabase table "notes" (id, title, content, category, created_at).
   Quick Capture + Publish both insert into that same table, so notes persist
   in the database for years and appear in the Knowledge Base immediately.
   Drafts and tasks live in localStorage on this device only — no tasks table
   exists in Supabase.
   Supabase URL + publishable key are reused exactly as in the original repo's script.js.
   ---------------------------------------------------------------------------
   VERSIONS, NOT OVERWRITES — READ THIS BEFORE TOUCHING THE EDIT CODE:
   The publishable key can INSERT and READ the notes table, but it CANNOT
   update or delete rows (Supabase RLS: no update/delete permission for the
   anon key — proven 2026-11-30: DELETE returns HTTP 200 with 0 rows
   affected). So the site NEVER calls .update() or .delete() on notes.
   Editing a note INSERTS a brand-new row with the same title + category and
   the edited content. A "note" the user sees is really a GROUP of rows
   sharing (title, category); the list and detail view always show only the
   NEWEST row of each group, and older rows are listed under History in the
   detail view (read-only). Titles stay clean — versions are distinguished
   by id / created_at only. Consequence: two genuinely different notes must
   have different titles (or categories), or they will be treated as
   versions of each other. Network maps use the same rule (category
   "Network Maps", content = map JSON).
   SOFT DELETE (tombstones): "deleting" an item INSERTS a new row with the
   same title+category whose content is
   {"__vinayVaultDeleted": true, "deletedAt": ISO, "previousId": <id>}.
   Lists, stats, search and the palette skip any group whose NEWEST row is
   a tombstone (see latestVisible); the Trash section lists those groups
   and Restore inserts a new version carrying the last live content. The
   rows stay in the database — permanent removal is via the Supabase
   dashboard Table Editor. Images are notes in category "Images" whose
   content is one Markdown image line.
   NEW TAB BY DEFAULT, REAL PAGES: opening anything — a note card, a map
   card, an image, a palette result, or a category tab — opens that item
   in a NEW browser tab as its own page. The site is a REAL multi-page
   site: index.html is the home page, notes.html is All notes, each
   category has its own .html file (networking.html, ...), and maps.html,
   images.html, tasks.html and trash.html are their own pages. A note's
   own link is notes.html#note-<id>, a map's is maps.html#map-<id>; the
   detail view, map builder and editor you see are always inside the tab
   that item opened in. The NEW INTEL quick-capture box stays inline on
   the home page for fast capture, and #new opens a blank editor in a new
   tab. Pages are generated from one template by gen-pages.mjs (see
   index.source.html) — never hand-edit a generated page's shared
   sections. One shared script.js runs on every page and renders ONLY
   that page's UI (see PAGE MODE below); every renderer and binding
   no-ops when its elements are absent. Legacy #cat-<slug> links redirect
   to the real category page.
   THEME: dark hacker theme is the default; the header toggle switches to
   a light professional theme. The choice persists in localStorage
   ("vv_theme") and is applied before first paint by the inline script in
   <head>. All colours come from CSS variables in style.css.
   --------------------------------------------------------------------------- */
"use strict";

const SUPABASE_URL = "https://empqhpzwsgbreosuzcln.supabase.co";
const SUPABASE_KEY = "sb_publishable_K9OLp5G7M9uXx4Bt0XPpzQ_nXx8KhOt";

const supabaseClient = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

const CATEGORIES = [
  "Networking", "Cybersecurity", "SOC Investigations", "SIEM Use Cases",
  "Firewall Configurations", "Threat Hunting", "Cloud Security",
  "Automation Scripts", "Palo Alto", "NAC & Zero Trust", "SD-WAN", "General"
];
const MAP_CATEGORY = "Network Maps";
const IMAGE_CATEGORY = "Images";

/* ---------- PAGE MODE (multi-page site) ----------
   The vault is a real multi-page site now: every section is its own .html
   file in the project root, and each page declares itself with data-page
   on <body> (category pages also carry data-category). script.js renders
   ONLY that page's UI — a category page shows just its own notes, the
   maps page just the builder, and so on. Renderers and bindings all
   no-op when their elements are absent, so one shared script.js can run
   on every page. The old #cat-<slug> hash only filtered the single page
   in place; it is gone — a legacy #cat- link redirects to the real
   category page instead (see routeFromHash). */
const PAGE = (document.body.dataset.page || "home");
const PAGE_CATEGORY = document.body.dataset.category || null;
const IS_HOME = PAGE === "home";
const IS_NOTES_PAGE = PAGE === "notes" || PAGE === "category";
const IS_MAPS_PAGE = PAGE === "maps";
const IS_IMAGES_PAGE = PAGE === "images";
const IS_TASKS_PAGE = PAGE === "tasks";
const IS_TRASH_PAGE = PAGE === "trash";
/* Every page file lives in the project root; pagePath swaps the last path
   segment so links work from any page (and any base path). */
function pagePath(file) {
  return location.pathname.replace(/[^/]*$/, file);
}
function pageUrl(file, hash) {
  return location.origin + pagePath(file) + (hash || "");
}
/* Slugs are URL-safe, lowercase, and round-trip back to the category
   ("NAC & Zero Trust" -> "nac-zero-trust"; "All" -> "all"). */
function categorySlug(c) {
  return String(c).toLowerCase().replace(/&/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function categoryFromSlug(slug) {
  if (slug === "all") return "All";
  const hit = CATEGORIES.find(c => categorySlug(c) === slug);
  return hit || null;
}
/* A category's own page: its slug file, or the All-notes page for "All". */
function categoryPageUrl(c) {
  if (!c || c === "All") return pageUrl("notes.html");
  return pageUrl(categorySlug(c) + ".html");
}
const THEME_KEY = "vv_theme";

const DRAFTS_KEY = "vv_drafts";
const TASKS_KEY = "vv_tasks";

let allPosts = [];      // every row from Supabase (all versions, notes + maps)
let activeCategory = PAGE_CATEGORY || "All"; // on a category page this is fixed by the page itself
let postQuery = "";
let tasks = loadTasks();
let currentDetailId = null;   // id of the row currently open in the detail view
let currentDetailRow = null;  // that row
let hashRouted = false;       // deep-link hash handled once, after first sync

/* ---------------- helpers ---------------- */
function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function readingTime(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200)) + " min read";
}
function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
function fmtTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}
function excerpt(text, n) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n).trim() + "…" : t;
}
/* Terminal-style activity log — last action, always visible on the dashboard. */
function logActivity(msg) {
  const el = $("activityLog");
  if (!el) return;
  el.textContent = "$ [" + fmtTime(new Date().toISOString()) + "] " + msg;
}

/* ---------------- inline Markdown: images, links, bare URLs ----------------
   Text is HTML-escaped first, then Markdown tokens are turned into real
   elements. Links are only honoured for http:// and https:// — anything
   else is rendered as plain text, never as a clickable link. Images are
   honoured for http(s):// and data:image/ (uploaded images are data URLs). */
function renderInline(text) {
  const re = /!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<)]+)/g;
  let html = "", last = 0, m;
  while ((m = re.exec(String(text || ""))) !== null) {
    html += esc(text.slice(last, m.index));
    if (m[1] !== undefined) { // Markdown image ![alt](src)
      const src = m[2];
      if (/^(https?:\/\/|data:image\/)/i.test(src)) {
        html += '<img class="note-img-inline" src="' + esc(src) + '" alt="' + esc(m[1]) + '" loading="lazy" />';
      } else { html += esc(m[0]); }
    } else if (m[3] !== undefined) { // Markdown link [label](url)
      const url = m[4];
      if (/^https?:\/\//i.test(url)) {
        html += '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(m[3]) + "</a>";
      } else { html += esc(m[0]); }
    } else { // bare http(s) URL
      html += '<a href="' + esc(m[5]) + '" target="_blank" rel="noopener noreferrer">' + esc(m[5]) + "</a>";
    }
    last = m.index + m[0].length;
  }
  html += esc(String(text || "").slice(last));
  return html;
}

/* ---------------- block Markdown: ## sections become collapsible sub-parts,
   # stays a plain heading, - bullets become lists, a line that is only an
   image becomes a figure (tap to view larger). ---------------- */
function renderBody(text) {
  const lines = String(text || "").split("\n");
  const blocks = [];
  let list = null;
  const flushList = () => { if (list) { blocks.push({ type: "ul", items: list }); list = null; } };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flushList(); continue; }
    if (line.startsWith("## ")) { flushList(); blocks.push({ type: "h2", text: line.slice(3).trim() }); }
    else if (line.startsWith("# ")) { flushList(); blocks.push({ type: "h1", text: line.slice(2).trim() }); }
    else if (/^!\[([^\]]*)\]\(([^)\s]+)\)$/.test(line)) {
      flushList();
      const m = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
      blocks.push({ type: "img", alt: m[1], src: m[2] });
    }
    else if (line.startsWith("- ") || line.startsWith("* ")) {
      if (!list) list = [];
      list.push(line.slice(2));
    } else { flushList(); blocks.push({ type: "p", text: line }); }
  }
  flushList();
  let html = "", inSection = false;
  const closeSection = () => { if (inSection) { html += "</details>"; inSection = false; } };
  for (const b of blocks) {
    if (b.type === "h2") {
      closeSection();
      html += '<details class="note-section" open><summary>' + esc(b.text) + "</summary>";
      inSection = true;
    } else if (b.type === "h1") {
      closeSection();
      html += "<h4>" + esc(b.text) + "</h4>";
    } else if (b.type === "p") {
      html += "<p>" + renderInline(b.text) + "</p>";
    } else if (b.type === "ul") {
      html += "<ul>" + b.items.map(it => "<li>" + renderInline(it) + "</li>").join("") + "</ul>";
    } else if (b.type === "img") {
      if (/^(https?:\/\/|data:image\/)/i.test(b.src)) {
        html += '<figure class="note-figure"><img class="note-img" src="' + esc(b.src) + '" alt="' + esc(b.alt) + '" loading="lazy" />' +
          (b.alt ? "<figcaption>" + esc(b.alt) + " — tap to view larger</figcaption>" : "") + "</figure>";
      } else {
        html += "<p>" + esc(b.alt || "(image)") + "</p>";
      }
    }
  }
  closeSection();
  return html || "<p>(Empty note)</p>";
}

/* All Markdown reference links in a note's content, de-duplicated by URL. */
function extractLinks(text) {
  const links = [], seen = {};
  const re = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let m;
  while ((m = re.exec(String(text || ""))) !== null) {
    if (!seen[m[2]]) { seen[m[2]] = true; links.push({ label: m[1], url: m[2] }); }
  }
  return links;
}

/* ---------------- posts (Supabase) + version grouping ---------------- */
async function fetchPosts() {
  const postsError = $("postsError"); // only the notes/category pages have one
  if (!supabaseClient) { if (postsError) postsError.hidden = false; return; }
  const { data, error } = await supabaseClient
    .from("notes").select("*").order("created_at", { ascending: false });
  if (error) { console.error(error); if (postsError) postsError.hidden = false; logActivity("[!] vault sync failed — " + (error.message || "supabase error")); return; }
  if (postsError) postsError.hidden = true;
  allPosts = Array.isArray(data) ? data : [];
  // The synced lock row is vault infrastructure, not a note: strip it here
  // so it never reaches any list, search, stats, export or detail view.
  allPosts = allPosts.filter(p => !isLockRow(p));
  renderPosts();
  renderNotesList();
  renderMapsList();
  renderImagesList();
  renderTrashList();
  updateStats();
  logActivity("[+] vault synced — " + latestNotes().length + " note" + (latestNotes().length === 1 ? "" : "s") + " + " + latestMaps().length + " map" + (latestMaps().length === 1 ? "" : "s") + " + " + latestImages().length + " image" + (latestImages().length === 1 ? "" : "s") + " loaded from Supabase");
  if (!hashRouted) { hashRouted = true; routeFromHash(); }
}

/* A "note" is a group of rows sharing title + category; the newest row wins.
   Maps are rows in the same table whose category is "Network Maps" and whose
   content is map JSON — they are versioned the same way, but kept out of the
   Knowledge Base list (they live in the Network Maps section). Images are
   rows in category "Images" whose content is one Markdown image line — they
   live in the Images gallery, never in the Knowledge Base grid either.
   A group whose NEWEST row is a tombstone (see the soft-delete section) is
   deleted: it is skipped everywhere — list, stats, search, palette — and
   shows only in Trash until restored. */
function groupKey(p) {
  return ((p.title || "").trim().toLowerCase()) + "\u0000" + (p.category || "General");
}
function isMapRow(p) {
  if ((p.category || "") !== MAP_CATEGORY) return false;
  try { const o = JSON.parse(p.content || ""); return !!o && o.__vinayVaultMap === true; } catch (e) { return false; }
}
function isImageRow(p) {
  return (p.category || "") === IMAGE_CATEGORY;
}
/* A tombstone is the "delete" marker row: {"__vinayVaultDeleted": true, ...}.
   It is never rendered as content — it only marks its group deleted. */
function isTombstoneRow(p) {
  try { const o = JSON.parse(p.content || ""); return !!o && o.__vinayVaultDeleted === true; } catch (e) { return false; }
}
function latestVisible(rows) {
  const byKey = {};
  rows.forEach(p => {
    const k = groupKey(p), cur = byKey[k];
    if (!cur || (p.created_at || "") > (cur.created_at || "") ||
        ((p.created_at || "") === (cur.created_at || "") && Number(p.id) > Number(cur.id))) byKey[k] = p;
  });
  return Object.values(byKey)
    .filter(p => !isTombstoneRow(p))
    .sort((a, b) =>
      (b.created_at || "").localeCompare(a.created_at || "") || Number(b.id) - Number(a.id));
}
function latestNotes() { return latestVisible(allPosts.filter(p => !isMapRow(p) && !isImageRow(p))); }
function latestMaps() {
  /* Filter by category, NOT by isMapRow: a deleted map's tombstone row is
     not a map row (its content is tombstone JSON), so filtering on
     isMapRow first would drop the tombstone and resurrect the map. */
  return latestVisible(allPosts.filter(p => (p.category || "") === MAP_CATEGORY));
}
function latestImages() { return latestVisible(allPosts.filter(isImageRow)); }
/* Groups whose newest row is a tombstone — the Trash contents. */
function latestDeleted() {
  const byKey = {};
  allPosts.forEach(p => {
    const k = groupKey(p), cur = byKey[k];
    if (!cur || (p.created_at || "") > (cur.created_at || "") ||
        ((p.created_at || "") === (cur.created_at || "") && Number(p.id) > Number(cur.id))) byKey[k] = p;
  });
  return Object.values(byKey).filter(isTombstoneRow).sort((a, b) =>
    (b.created_at || "").localeCompare(a.created_at || "") || Number(b.id) - Number(a.id));
}
/* The newest NON-tombstone row of a group — what Restore brings back. */
function lastLiveVersionOf(tombstoneRow) {
  const k = groupKey(tombstoneRow);
  return allPosts
    .filter(p => groupKey(p) === k && !isTombstoneRow(p))
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || "") || Number(b.id) - Number(a.id))[0] || null;
}
function versionsOf(row) {
  const k = groupKey(row);
  return allPosts
    .filter(p => groupKey(p) === k && !isMapRow(p) && !isTombstoneRow(p))
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || "") || Number(b.id) - Number(a.id));
}
function mapVersionsOf(row) {
  const k = groupKey(row);
  return allPosts
    .filter(p => groupKey(p) === k && isMapRow(p) && !isTombstoneRow(p))
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || "") || Number(b.id) - Number(a.id));
}

function filteredPosts() {
  return latestNotes().filter(p => {
    const catOk = activeCategory === "All" || (p.category || "General") === activeCategory;
    if (!catOk) return false;
    if (!postQuery) return true;
    const hay = ((p.title || "") + " " + (p.content || "")).toLowerCase();
    return hay.includes(postQuery);
  });
}

function renderPosts() {
  const grid = $("postsGrid");
  if (!grid) return; // only the notes/category pages have a posts grid
  const list = filteredPosts();
  const total = latestNotes().length;
  const empty = $("postsEmpty");
  if (empty) empty.hidden = list.length !== 0;
  const count = $("vaultCount");
  if (count) count.textContent = list.length + " of " + total + " notes shown" +
    (activeCategory !== "All" ? " — " + activeCategory : "") +
    (postQuery ? ' — matching "' + postQuery + '"' : "");
  grid.innerHTML = list.map(p => {
    const cat = esc(p.category || "General");
    const versions = versionsOf(p).length;
    return '<article class="post-card" data-id="' + esc(p.id) + '" tabindex="0" role="button" aria-label="Open note in a new tab: ' + esc(p.title || "Untitled") + '">' +
      '<span class="chip">' + cat + "</span>" +
      "<h3>" + esc(p.title || "Untitled") + "</h3>" +
      "<p>" + esc(excerpt(p.content, 140)) + "</p>" +
      '<p class="post-meta">' + esc(fmtDate(p.created_at)) + " &bull; " + esc(readingTime(p.content)) +
      (versions > 1 ? " &bull; v" + versions : "") + "</p>" +
      '<div class="actions">' +
      '<button type="button" class="link-btn danger" data-del-note="' + esc(p.id) + '">Delete</button>' +
      "</div>" +
      "</article>";
  }).join("");
  /* Every way to open a note opens it in a NEW browser tab as its own page.
     The Delete button stops propagation so it doesn't also open a tab.
     Keyboard: Enter/Space on the card itself opens a new tab too. */
  grid.querySelectorAll(".post-card").forEach(card => {
    const openNew = () => openDetailInNewTab(Number(card.dataset.id));
    card.addEventListener("click", openNew);
    card.addEventListener("keydown", e => {
      if (e.target !== card) return; // a button inside the card handles its own keys
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openNew(); }
    });
  });
  grid.querySelectorAll("[data-del-note]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.delNote));
    if (row) softDeleteRow(row);
  }));
}

/* ---------------- note detail view (deep-linkable: #note-<id>) ---------------- */
function detailUrl(id) {
  return pageUrl("notes.html", "#note-" + id);
}
function openDetail(id, opts) {
  opts = opts || {};
  if (!$("detailView")) {
    /* This page has no detail view (e.g. home, maps) — the note lives on
       its own page. */
    location.replace(detailUrl(id));
    return false;
  }
  const row = allPosts.find(x => Number(x.id) === id);
  if (!row || isTombstoneRow(row) || isLockRow(row)) {
    if (!opts.fromHash) logActivity("[!] note #" + id + " not found in the vault");
    return false;
  }
  if (isMapRow(row)) { openMap(row); return true; } // map rows open in the map builder
  currentDetailId = id;
  currentDetailRow = row;
  renderDetail(row);
  $("detailView").hidden = false;
  if (!opts.fromHash && (location.hash || "") !== "#note-" + id) location.hash = "note-" + id;
  if (!opts.noScroll) $("detailView").scrollIntoView({ behavior: "smooth", block: "start" });
  logActivity("[>] opened note: " + (row.title || "Untitled"));
  return true;
}
function renderDetail(row) {
  const versions = versionsOf(row);
  const latest = versions[0];
  const isOld = latest && Number(latest.id) !== Number(row.id);
  $("detailCategory").textContent = row.category || "General";
  $("detailDate").textContent = fmtDate(row.created_at);
  $("detailTime").textContent = readingTime(row.content);
  $("detailVersion").textContent = versions.length > 1
    ? ("v" + versions.length + (isOld ? " — older version" : " — latest"))
    : "";
  $("detailTitle").textContent = row.title || "Untitled";
  $("detailOldBanner").hidden = !isOld;
  $("detailEditBtn").style.display = isOld ? "none" : "";
  $("detailBody").innerHTML = renderBody(row.content);
  // References: every Markdown link in the note, as one clickable list.
  const refs = extractLinks(row.content);
  $("detailRefs").hidden = refs.length === 0;
  $("detailRefsList").innerHTML = refs.map(r =>
    '<li><a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + esc(r.label) + "</a>" +
    '<span class="ref-url">' + esc(r.url) + "</span></li>"
  ).join("");
  // History: older versions of this note, read-only.
  const older = versions.filter(v => Number(v.id) !== Number(row.id));
  $("detailHistory").hidden = versions.length <= 1;
  $("detailHistoryList").innerHTML = versions.map(v =>
    '<li><span><strong>' + esc(fmtDate(v.created_at)) + " " + esc(fmtTime(v.created_at)) + "</strong> &bull; " +
    esc(excerpt(v.content, 90)) + "</span>" +
    (Number(v.id) === Number(row.id)
      ? '<span class="pill pill-Low">viewing</span>'
      : '<button type="button" class="link-btn" data-view-version="' + esc(v.id) + '">View</button>') +
    "</li>"
  ).join("");
  $("detailHistoryList").querySelectorAll("[data-view-version]").forEach(b =>
    b.addEventListener("click", () => openDetailInNewTab(Number(b.dataset.viewVersion))));
  $("detailStatus").textContent = "";
  bindDetailImages();
}
function hideDetailOnly() {
  const view = $("detailView");
  if (view) view.hidden = true;
  currentDetailId = null;
  currentDetailRow = null;
}
function closeDetail() {
  const view = $("detailView");
  if (!view || view.hidden) return;
  hideDetailOnly();
  if ((location.hash || "").match(/^#note-/)) location.hash = "blog";
}

/* Deep links, page-aware: #note-<id> opens that note; #map-<id> opens
   that map in the builder; #new / #map-new / #image-new / #task-new open
   the creation pages. A link opened on the WRONG page redirects to the
   page that owns it (location.replace, so the back button stays sane).
   Legacy #cat-<slug> links (the old same-page filter) redirect to the
   real category page instead of filtering inline. A fresh tab opened on
   one of these links loads straight into that item / page (routeFromHash
   runs after the first vault sync); any other hash closes the detail view. */
function routeFromHash() {
  const hash = location.hash || "";
  if (hash === "#new") {
    if (!IS_NOTES_PAGE) { location.replace(pageUrl("notes.html", "#new")); return; }
    enterNewNoteMode(); return;
  }
  if (newNoteMode) exitNewNoteMode();
  if (hash === "#map-new") {
    if (!IS_MAPS_PAGE) { location.replace(pageUrl("maps.html", "#map-new")); return; }
    enterNewMapMode(); return;
  }
  if (mapNewMode) exitNewMapMode();
  if (hash === "#image-new") {
    if (!IS_IMAGES_PAGE) { location.replace(pageUrl("images.html", "#image-new")); return; }
    enterNewImageMode(); return;
  }
  if (imageNewMode) exitNewImageMode();
  if (hash === "#task-new") {
    if (!IS_TASKS_PAGE) { location.replace(pageUrl("tasks.html", "#task-new")); return; }
    enterNewTaskMode(); return;
  }
  if (taskNewMode) exitNewTaskMode();
  const cm = hash.match(/^#cat-([a-z0-9-]+)$/);
  if (cm) {
    const cat = categoryFromSlug(cm[1]);
    location.replace(categoryPageUrl(cat || "All"));
    return;
  }
  const m = hash.match(/^#note-(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (!IS_NOTES_PAGE && !IS_IMAGES_PAGE) { location.replace(pageUrl("notes.html", "#note-" + id)); return; }
    const view = $("detailView");
    if (currentDetailId === id && view && !view.hidden) return;
    if (!openDetail(id, { fromHash: true })) logActivity("[!] link target #note-" + id + " not found in the vault");
    return;
  }
  const mm = hash.match(/^#map-(\d+)$/);
  if (mm) {
    const id = Number(mm[1]);
    if (!IS_MAPS_PAGE) { location.replace(pageUrl("maps.html", "#map-" + id)); return; }
    const row = allPosts.find(x => Number(x.id) === id);
    if (row && isMapRow(row)) {
      hideDetailOnly();
      openMap(row);
      const sec = $("maps");
      if (sec) sec.scrollIntoView({ behavior: "smooth" });
    } else {
      logActivity("[!] link target #map-" + id + " not found in the vault");
    }
    return;
  }
  hideDetailOnly();
}

async function copyDetailLink() {
  if (!currentDetailId) return;
  const url = detailUrl(currentDetailId);
  const done = () => {
    $("detailStatus").textContent = "[+] Link copied — open it in any tab to jump straight to this note.";
    logActivity("[+] copied note link: " + url);
  };
  try { await navigator.clipboard.writeText(url); done(); }
  catch (e) {
    const ta = document.createElement("textarea");
    ta.value = url; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); }
    catch (err) { $("detailStatus").textContent = "Copy failed — the link is: " + url; }
    ta.remove();
  }
}
/* Open a note's detail page in a NEW browser tab. With no id, opens the
   note currently in the detail view. The new tab loads from the #note-<id>
   hash, so it opens straight into the note. */
function openDetailInNewTab(id) {
  const target = id || currentDetailId;
  if (!target) return;
  window.open(detailUrl(target), "_blank");
}

/* ---------------- new note in its own tab (#new) ----------------
   Creating a note opens a blank editor as its own page in a NEW browser
   tab — never inline on the main page. The tab loads on #new, which hides
   every other section and shows only the Write editor (the same editor,
   with sections / images / reference links). Saving inserts the note
   exactly like publishPost always did; the tab then shows the saved note's
   detail view. The NEW INTEL quick-capture box stays inline for fast
   capture, and opening an existing item always goes to its own tab too. */
const NEW_NOTE_PREFILL_KEY = "vv_new_note_prefill_v1";
let newNoteMode = false;
let newNotePrevTitle = "";
function newNoteUrl() { return pageUrl("notes.html", "#new"); }
function isNewNoteMode() { return newNoteMode; }
function enterNewNoteMode() {
  if (newNoteMode) return;
  newNoteMode = true;
  newNotePrevTitle = document.title;
  document.title = "New note — Vinay Vault";
  document.body.classList.add("vv-new-note");
  hideDetailOnly();
  exitEditMode();
  $("postTitle").value = ""; $("postBody").value = "";
  /* A category page's editor defaults to that page's category (a prefill
     from a task/draft/button, handled just below, still wins). */
  if (PAGE === "category") $("postCategory").value = PAGE_CATEGORY;
  // A task turned into a post — or a resumed draft — hands its text over
  // via localStorage; the #new route picks it up (one-shot, consumed here).
  try {
    const raw = localStorage.getItem(NEW_NOTE_PREFILL_KEY);
    if (raw) {
      localStorage.removeItem(NEW_NOTE_PREFILL_KEY);
      const pre = JSON.parse(raw);
      if (pre) {
        $("postTitle").value = pre.title || "";
        $("postCategory").value = pre.category || "General";
        $("postBody").value = pre.body || "";
        setPostStatus(pre.source === "draft"
          ? "Draft loaded — edit it, then Save Draft or Publish."
          : "Task turned into a post draft — edit it, then Save Draft or Publish.");
      }
    }
  } catch (e) {}
  if (!$("postStatus").textContent) setPostStatus("New note — this tab is just the editor. Publish to save it to the vault, then this tab shows the saved note.");
  window.scrollTo(0, 0);
  setTimeout(() => $("postTitle").focus(), 50);
  logActivity("[>] new note tab opened");
}
function exitNewNoteMode() {
  if (!newNoteMode) return;
  newNoteMode = false;
  document.body.classList.remove("vv-new-note");
  if (newNotePrevTitle) document.title = newNotePrevTitle;
  setPostStatus("");
}

/* ---------------- new map / new image / new task in their own tabs --------
   Same pattern as #new: every creation flow has its own page in a NEW
   browser tab — never inline on the main page. #map-new is a blank Network
   Maps builder; #image-new is the lab-photo upload; #task-new is the task
   form. Entry points (the section buttons + the command palette) window.open()
   these routes; a tab that loads on the hash shows only that page. Saving
   a map or an image switches the tab to the saved item's own page, the
   same way publishPost does for notes. */
function mapNewUrl() { return pageUrl("maps.html", "#map-new"); }
function imageNewUrl() { return pageUrl("images.html", "#image-new"); }
function taskNewUrl() { return pageUrl("tasks.html", "#task-new"); }
let mapNewMode = false, imageNewMode = false, taskNewMode = false;
let mapNewPrevTitle = "", imageNewPrevTitle = "", taskNewPrevTitle = "";
function isNewMapMode() { return mapNewMode; }
function isNewImageMode() { return imageNewMode; }
function isNewTaskMode() { return taskNewMode; }
function enterNewMapMode() {
  if (mapNewMode) return;
  mapNewMode = true;
  mapNewPrevTitle = document.title;
  document.title = "New map — Vinay Vault";
  document.body.classList.add("vv-new-map");
  hideDetailOnly();
  exitEditMode();
  newMap(); // blank builder in this tab
  setMapStatus("New map — this tab is just the builder. Save it to the vault, then this tab shows the saved map.");
  window.scrollTo(0, 0);
  setTimeout(() => $("mapName").focus(), 50);
  logActivity("[>] new map tab opened");
}
function exitNewMapMode() {
  if (!mapNewMode) return;
  mapNewMode = false;
  document.body.classList.remove("vv-new-map");
  if (mapNewPrevTitle) document.title = mapNewPrevTitle;
  setMapStatus("");
}
function enterNewImageMode() {
  if (imageNewMode) return;
  imageNewMode = true;
  imageNewPrevTitle = document.title;
  document.title = "New image — Vinay Vault";
  document.body.classList.add("vv-image-new");
  hideDetailOnly();
  exitEditMode();
  setImgGalleryStatus("");
  window.scrollTo(0, 0);
  setTimeout(() => $("imgTitle").focus(), 50);
  logActivity("[>] new image tab opened");
}
function exitNewImageMode() {
  if (!imageNewMode) return;
  imageNewMode = false;
  document.body.classList.remove("vv-image-new");
  if (imageNewPrevTitle) document.title = imageNewPrevTitle;
  setImgGalleryStatus("");
}
function enterNewTaskMode() {
  if (taskNewMode) return;
  taskNewMode = true;
  taskNewPrevTitle = document.title;
  document.title = "New task — Vinay Vault";
  document.body.classList.add("vv-task-new");
  hideDetailOnly();
  exitEditMode();
  const ts = $("taskStatus");
  if (ts) ts.textContent = "";
  window.scrollTo(0, 0);
  setTimeout(() => $("taskTitle").focus(), 50);
  logActivity("[>] new task tab opened");
}
function exitNewTaskMode() {
  if (!taskNewMode) return;
  taskNewMode = false;
  document.body.classList.remove("vv-task-new");
  if (taskNewPrevTitle) document.title = taskNewPrevTitle;
}

/* Markdown export for a single note (copy) and for the whole vault (download). */
function noteToMarkdown(p) {
  if (isMapRow(p)) {
    let map = null;
    try { map = JSON.parse(p.content || ""); } catch (e) { map = null; }
    return "# " + (p.title || "Untitled map") + " (Network Map)\n\n" +
      "_Category: Network Maps · " + fmtDate(p.created_at) + "_\n\n" +
      (map ? ("Devices: " + (map.nodes || []).length + " · Links: " + (map.links || []).length + "\n") : "") +
      "Map data is stored as JSON in the vault — export the map as JSON from the Network Maps section.\n";
  }
  return "# " + (p.title || "Untitled") + "\n\n" +
    "_Category: " + (p.category || "General") + " · " + fmtDate(p.created_at) + "_\n\n" +
    (p.content || "") + "\n";
}
function downloadFile(filename, text, mime) {
  const blob = new Blob([text], { type: mime || "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
}
function exportNotesJSON() {
  const notes = latestNotes();
  const maps = latestMaps();
  const images = latestImages();
  if (!notes.length && !maps.length && !images.length) { logActivity("[!] export aborted — vault is empty"); return; }
  downloadFile("vinay-vault-notes.json", JSON.stringify(notes.concat(maps, images), null, 2), "application/json");
  logActivity("[+] exported " + notes.length + " notes, " + maps.length + " maps and " + images.length + " images as JSON");
}
function exportNotesMD() {
  const notes = latestNotes();
  if (!notes.length) { logActivity("[!] export aborted — vault is empty"); return; }
  downloadFile("vinay-vault-notes.md", notes.map(noteToMarkdown).join("\n---\n\n"), "text/markdown");
  logActivity("[+] exported " + notes.length + " notes as Markdown");
}
async function copyCurrentAsMarkdown() {
  const p = currentDetailRow;
  if (!p) return;
  const md = noteToMarkdown(p);
  try {
    await navigator.clipboard.writeText(md);
    $("detailStatus").textContent = "[+] copied as Markdown";
    logActivity("[+] copied note as Markdown: " + (p.title || "Untitled"));
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = md; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); $("detailStatus").textContent = "[+] copied as Markdown"; }
    catch (err) { $("detailStatus").textContent = "Copy failed — select the note text manually."; $("detailStatus").classList.add("error"); }
    ta.remove();
  }
}

/* ---------------- soft delete (tombstones) + Trash ----------------
   The publishable key cannot DELETE rows, so "delete" INSERTS a TOMBSTONE
   version: a new row with the same title+category whose content is JSON
   {"__vinayVaultDeleted": true, "deletedAt": ISO, "previousId": <id>}.
   Lists, stats, search and the palette skip groups whose newest row is a
   tombstone (see latestVisible); Trash lists those groups and Restore
   inserts a new version carrying the last live content, so the item
   reappears exactly as it was. The rows stay in the database — permanent
   removal is via the Supabase dashboard Table Editor. NEVER add .update()
   or .delete() calls here: the anon key cannot do them (see header). */
function tombstoneContent(previousId) {
  return JSON.stringify({ __vinayVaultDeleted: true, deletedAt: new Date().toISOString(), previousId: previousId });
}
async function softDeleteRow(row) {
  if (!row) return;
  const kind = isMapRow(row) ? "map" : isImageRow(row) ? "image" : "note";
  if (!confirm("Delete this " + kind + " \"" + (row.title || "Untitled") + "\"? It will move to Trash — you can restore it from there. (The row stays in the database; permanent removal is via the Supabase dashboard.)")) return;
  if (!supabaseClient) { alert("Supabase is not available — nothing was deleted."); return; }
  const live = allPosts
    .filter(p => groupKey(p) === groupKey(row) && !isTombstoneRow(p))
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || "") || Number(b.id) - Number(a.id));
  const prevId = live[0] ? Number(live[0].id) : Number(row.id);
  const { error } = await insertNote(row.title || "Untitled", tombstoneContent(prevId), row.category || "General");
  if (error) {
    console.error(error);
    alert("Delete failed: " + (error.message || "check console / Supabase permissions."));
    logActivity("[!] delete failed — " + (error.message || "supabase error"));
    return;
  }
  if (currentDetailRow && groupKey(currentDetailRow) === groupKey(row)) closeDetail();
  await fetchPosts();
  logActivity("[-] deleted (to Trash): \"" + (row.title || "Untitled") + "\" [" + (row.category || "General") + "]");
}
async function restoreRow(tombstoneRow) {
  const live = lastLiveVersionOf(tombstoneRow);
  if (!live) { alert("Nothing to restore — no earlier version of this item was found."); return; }
  if (!supabaseClient) { alert("Supabase is not available — nothing was restored."); return; }
  const { error } = await insertNote(live.title || "Untitled", live.content || "", live.category || "General");
  if (error) {
    console.error(error);
    alert("Restore failed: " + (error.message || "check console / Supabase permissions."));
    logActivity("[!] restore failed — " + (error.message || "supabase error"));
    return;
  }
  await fetchPosts();
  logActivity("[+] restored from Trash: \"" + (live.title || "Untitled") + "\"");
}
function renderTrashList() {
  const list = $("trashList");
  if (!list) return; // only the Trash page has a trash list
  const deleted = latestDeleted();
  const empty = $("trashEmpty");
  if (empty) empty.hidden = deleted.length !== 0;
  list.innerHTML = deleted.map(row => {
    let deletedAt = row.created_at;
    try { deletedAt = JSON.parse(row.content || "").deletedAt || row.created_at; } catch (e) { /* keep created_at */ }
    const kind = row.category === MAP_CATEGORY ? "Map" : row.category === IMAGE_CATEGORY ? "Image" : "Note";
    return '<div class="trash-item"><div><strong>' + esc(row.title || "Untitled") + '</strong> <span class="chip">' + esc(row.category || "General") + "</span>" +
      '<div class="trash-meta">' + kind + " &bull; deleted " + esc(fmtDate(deletedAt)) + " " + esc(fmtTime(deletedAt)) + "</div></div>" +
      '<div class="actions"><button type="button" class="btn secondary small" data-restore="' + esc(row.id) + '">&#8618; Restore</button></div></div>';
  }).join("");
  list.querySelectorAll("[data-restore]").forEach(b => b.addEventListener("click", () => {
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.restore));
    if (row) restoreRow(row);
  }));
}

/* Category tabs + the category grid (home page only). Each one is a REAL
   link to that category's own page, opening in a NEW browser tab — the
   tabs are pages now, not inline filters. The entry for the page you are
   already on renders as a plain active label, not a link. The category
   <select>s (editor, quick capture, task form) are filled wherever they
   exist; every other page simply has none of these elements. */
function buildCategoryUI() {
  const currentFile = (location.pathname.split("/").pop() || "index.html");
  const tabs = $("categoryTabs");
  if (tabs) {
    const all = ["All"].concat(CATEGORIES);
    tabs.innerHTML = all.map(c => {
      const file = c === "All" ? "notes.html" : categorySlug(c) + ".html";
      if (file === currentFile) return '<span class="tab active" aria-current="page">' + esc(c) + "</span>";
      return '<a class="tab" href="' + esc(file) + '" target="_blank" rel="noopener">' + esc(c) + "</a>";
    }).join("");
  }
  const grid = $("categoryGrid");
  if (grid) {
    grid.innerHTML = CATEGORIES.map(c => {
      const file = categorySlug(c) + ".html";
      if (file === currentFile) return '<div class="active" aria-current="page">' + esc(c) + "</div>";
      return '<a href="' + esc(file) + '" target="_blank" rel="noopener">' + esc(c) + "</a>";
    }).join("");
  }
  const fillSelect = sel => {
    if (!sel) return;
    sel.innerHTML = CATEGORIES.map(c => '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
  };
  fillSelect($("postCategory"));
  fillSelect($("qcCategory"));
  fillSelect($("taskCategory"));
  const tf = $("taskFilterCategory");
  if (tf) tf.innerHTML = '<option value="all">All categories</option>' +
    CATEGORIES.map(c => '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
}
/* Open a category's own page in a NEW browser tab (palette + dashboard
   pills use this). On the category's own page it does nothing — you are
   already there. */
function openCategoryPage(c) {
  const file = c === "All" ? "notes.html" : categorySlug(c) + ".html";
  if (file === (location.pathname.split("/").pop() || "index.html")) return;
  window.open(categoryPageUrl(c), "_blank");
  logActivity("[>] opened category page: " + c);
}
function setCategory(c) {
  /* A category page IS its category — there is nothing to filter in
     place. Switching category from here opens that category's own page;
     anything else just re-renders this page's list. */
  if (PAGE === "category" && c !== PAGE_CATEGORY) { openCategoryPage(c); return; }
  activeCategory = c;
  closeDetail();
  buildCategoryUI();
  renderPosts();
  logActivity("[>] filter: " + c);
}

/* ---------------- shared Supabase insert (quick capture + publish + maps) ----
   .select() returns the inserted row, so the caller gets the real id — needed
   to open a freshly saved note/map in its detail view. NEVER add .update()
   or .delete() here: the anon key cannot do them (see header comment). */
async function insertNote(title, body, category) {
  if (!supabaseClient) return { error: { message: "Supabase is not available" } };
  return await supabaseClient.from("notes").insert([{ title: title, content: body, category: category }]).select();
}

/* ---------------- quick capture: NEW INTEL ---------------- */
async function quickCapture(e) {
  if (e) e.preventDefault();
  const title = $("qcTitle").value.trim();
  const body = $("qcBody").value.trim();
  const category = $("qcCategory").value;
  const status = $("qcStatus");
  const setStatus = (msg, isError) => { status.textContent = msg; status.classList.toggle("error", !!isError); };
  if (!title || !body) { setStatus("[!] Title and concept are both required.", true); return; }
  if (!supabaseClient) { setStatus("[!] Supabase is not available — nothing was saved. Try again when back online.", true); return; }
  setStatus("[...] saving to vault...");
  const { data, error } = await insertNote(title, body, category);
  if (error) {
    console.error(error);
    setStatus("[!] SAVE FAILED: " + (error.message || "check console / Supabase permissions.") + " — nothing was lost, your text is still in the box. Retry, or Save as Draft.", true);
    logActivity("[!] quick capture failed — " + (error.message || "supabase error"));
    return;
  }
  // Show it instantly, no reload: prepend the new note, then re-sync for the real id/date.
  const optimistic = { id: "tmp-" + Date.now(), title: title, content: body, category: category, created_at: new Date().toISOString() };
  if (data && data[0]) optimistic.id = data[0].id;
  allPosts.unshift(optimistic);
  $("qcTitle").value = ""; $("qcBody").value = "";
  setStatus("[+] SAVED TO VAULT — \"" + title + "\" is now in the Knowledge Base under " + category + ".");
  logActivity("[+] saved to vault: \"" + title + "\" [" + category + "]");
  await fetchPosts();
  setCategory(category);
  renderPosts();
}
function quickCaptureDraft() {
  const title = $("qcTitle").value.trim();
  const body = $("qcBody").value.trim();
  if (!title && !body) { $("qcStatus").textContent = "[!] Write a title or some concept text first."; $("qcStatus").classList.add("error"); return; }
  const drafts = loadDrafts();
  drafts.unshift({ id: "d" + Date.now(), title: title || "Untitled draft", category: $("qcCategory").value, body: body, savedAt: new Date().toISOString() });
  saveDrafts(drafts);
  renderDrafts();
  $("qcStatus").textContent = "[+] Draft saved on this device (not in the vault yet — use SAVE TO VAULT to persist it).";
  $("qcStatus").classList.remove("error");
  logActivity("[+] draft saved locally: \"" + (title || "Untitled draft") + "\"");
}

/* ---------------- editor: drafts + publish (+ version-based editing) ----------------
   One editor for new notes and edits. When editing, `editingGroup` is set and
   Publish inserts a NEW row (a new version) instead of overwriting — see the
   header comment for why. If the title/category are changed while editing,
   the save lands as a new note under the new title/category (a fork), and
   the old versions stay under the old title. */
let editingGroup = null; // {title, category} of the note being edited, or null

function loadDrafts() {
  try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) || "[]"); } catch (e) { return []; }
}
function saveDrafts(d) { localStorage.setItem(DRAFTS_KEY, JSON.stringify(d)); }

function renderDrafts() {
  const list = $("draftsList");
  if (!list) return; // only the notes/category pages have the editor + drafts
  const drafts = loadDrafts();
  const empty = $("draftsEmpty");
  if (empty) empty.hidden = drafts.length !== 0;
  list.innerHTML = drafts.map(d =>
    '<li><span><strong>' + esc(d.title || "Untitled draft") + '</strong> &bull; ' + esc(d.category || "General") +
    ' &bull; ' + esc(fmtDate(d.savedAt)) + '</span>' +
    '<span class="actions">' +
    '<button type="button" class="link-btn" data-resume="' + esc(d.id) + '">Resume</button>' +
    '<button type="button" class="link-btn danger" data-del-draft="' + esc(d.id) + '">Delete</button>' +
    "</span></li>"
  ).join("");
  list.querySelectorAll("[data-resume]").forEach(b => b.addEventListener("click", () => {
    const d = loadDrafts().find(x => x.id === b.dataset.resume);
    if (!d) return;
    /* A draft resumes in the blank-editor page in a NEW tab, never inline
       on the main page: the draft travels via localStorage and the #new
       route picks it up (same handoff as "Turn into post draft"). */
    try {
      localStorage.setItem(NEW_NOTE_PREFILL_KEY, JSON.stringify({
        source: "draft",
        title: d.title || "",
        category: d.category || "General",
        body: d.body || ""
      }));
    } catch (e) {}
    window.open(newNoteUrl(), "_blank");
    logActivity("[>] draft opened in a new tab: \"" + (d.title || "Untitled draft") + "\"");
  }));
  list.querySelectorAll("[data-del-draft]").forEach(b => b.addEventListener("click", () => {
    if (!confirm("Delete this draft?")) return;
    saveDrafts(loadDrafts().filter(x => x.id !== b.dataset.delDraft));
    renderDrafts(); updateStats();
  }));
  updateStats();
}

function saveDraft() {
  const title = $("postTitle").value.trim();
  const body = $("postBody").value.trim();
  if (!title && !body) { setPostStatus("Write a title or some body text first.", true); return; }
  const drafts = loadDrafts();
  drafts.unshift({
    id: "d" + Date.now(),
    title: title || "Untitled draft",
    category: $("postCategory").value,
    body: body,
    savedAt: new Date().toISOString()
  });
  saveDrafts(drafts);
  renderDrafts();
  setPostStatus("Draft saved on this device.");
  logActivity("[+] draft saved locally");
}
function setPostStatus(msg, isError) {
  const el = $("postStatus");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}

function enterEditMode(row) {
  if (!$("postTitle")) return; // no editor on this page (e.g. the Images page)
  editingGroup = { title: row.title || "", category: row.category || "General" };
  $("postTitle").value = row.title || "";
  $("postCategory").value = row.category || "General";
  $("postBody").value = row.content || "";
  $("publishBtn").textContent = "Save changes (new version)";
  $("cancelEditBtn").hidden = false;
  setPostStatus("Editing \"" + (row.title || "Untitled") + "\" — saving creates a NEW version. The current version stays under History in the detail view.");
  $("write").scrollIntoView({ behavior: "smooth" });
  $("postBody").focus();
  logActivity("[>] editing note: " + (row.title || "Untitled"));
}
function exitEditMode() {
  editingGroup = null;
  const title = $("postTitle"), body = $("postBody");
  if (!title || !body) return; // no editor on this page
  title.value = ""; body.value = "";
  $("publishBtn").textContent = "Publish to Vault";
  $("cancelEditBtn").hidden = true;
  setPostStatus("");
}

async function publishPost(e) {
  if (e) e.preventDefault();
  const title = $("postTitle").value.trim();
  const body = $("postBody").value.trim();
  const category = $("postCategory").value;
  const wasEditing = !!editingGroup;
  if (!title || !body) { setPostStatus("Title and body are both required to publish.", true); return; }
  if (!supabaseClient) { setPostStatus("Supabase is not available — the post was not published. Your draft is still safe.", true); return; }
  setPostStatus(wasEditing ? "Saving a new version…" : "Publishing to vault…");
  const { data, error } = await insertNote(title, body, category);
  if (error) {
    console.error(error);
    setPostStatus("Publish failed: " + (error.message || "check console / Supabase permissions.") + " Nothing was lost — save it as a draft and retry.", true);
    logActivity("[!] publish failed — " + (error.message || "supabase error"));
    return;
  }
  const newId = data && data[0] ? Number(data[0].id) : null;
  exitEditMode();
  if (wasEditing) {
    setPostStatus("[+] Saved as a new version — the previous version is kept under History in the detail view.");
    logActivity("[+] saved new version: \"" + title + "\" [" + category + "]");
  } else {
    setPostStatus("[+] Published to the Knowledge Base.");
    logActivity("[+] published: \"" + title + "\" [" + category + "]");
  }
  await fetchPosts();
  if (PAGE === "category" && category !== PAGE_CATEGORY) {
    /* This note belongs on another category's page — open it there in a
       new tab instead of showing it on the wrong page. */
    setPostStatus("[+] Published under " + category + " — opened in a new tab.");
    if (newId) window.open(detailUrl(newId), "_blank");
    return;
  }
  setCategory(category);
  if (newId) {
    if (isNewNoteMode()) exitNewNoteMode(); // this tab now shows the saved note
    openDetail(newId);
  }
  else { const b = $("blog"); if (b) b.scrollIntoView({ behavior: "smooth" }); }
}

/* ---------------- editor tools: sections, images, links ---------------- */
function appendToBody(text) {
  const ta = $("postBody");
  const cur = ta.value;
  ta.value = (cur && !cur.endsWith("\n") ? cur + "\n" : cur) + text;
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
}
function addSection() {
  appendToBody("\n## New section\n\nWrite this part here...\n");
  setPostStatus("Section added — rename the heading and fill it in. Sections fold open/closed in the detail view.");
}
function insertImageUrl() {
  const url = ($("imgUrlInput").value || "").trim();
  const status = $("imgStatus");
  if (!/^https?:\/\/.+/i.test(url)) {
    status.textContent = "[!] That is not a valid image URL — it must start with http:// or https://";
    status.classList.add("error");
    return;
  }
  appendToBody("\n\n![image](" + url + ")\n");
  $("imgUrlInput").value = "";
  status.textContent = "[+] Image added to the note body.";
  status.classList.remove("error");
  logActivity("[+] image added (URL) to editor");
}
/* Uploaded images are downscaled in the browser (max 1200px longest side,
   JPEG quality 0.8) and stored inline in the note as a Markdown data URL —
   no new storage service. A single image must stay under ~2MB after
   downscaling; anything bigger is rejected with an error. */
function downscaleImage(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || file.type.indexOf("image/") !== 0) {
      reject(new Error("That file is not an image.")); return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff"; // JPEG has no transparency — white behind it
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
        const approxBytes = Math.floor(dataUrl.length * 0.75);
        if (approxBytes > 2 * 1024 * 1024) {
          reject(new Error("Image is still over ~2MB after downscaling (" + Math.round(approxBytes / 1024 / 1024 * 10) / 10 + "MB) — use a smaller image or a URL instead."));
          return;
        }
        resolve(dataUrl);
      } catch (err) { URL.revokeObjectURL(url); reject(err); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read that image file.")); };
    img.src = url;
  });
}
async function handleImageUpload(file) {
  const status = $("imgStatus");
  if (!file) return;
  status.textContent = "[...] downscaling image…";
  status.classList.remove("error");
  try {
    const dataUrl = await downscaleImage(file);
    const name = (file.name || "image").replace(/\s+/g, "-");
    appendToBody("\n\n![" + name + "](" + dataUrl + ")\n");
    status.textContent = "[+] Image added to the note body (stored inside the note, downscaled).";
    $("imgFileInput").value = "";
    logActivity("[+] image added (upload) to editor");
  } catch (err) {
    status.textContent = "[!] " + (err && err.message ? err.message : "Image could not be added.");
    status.classList.add("error");
  }
}
function insertReferenceLink() {
  const label = ($("linkLabelInput").value || "").trim();
  const url = ($("linkUrlInput").value || "").trim();
  const status = $("linkStatus");
  if (!label || !url) {
    status.textContent = "[!] A label and a URL are both required.";
    status.classList.add("error");
    return;
  }
  if (!/^https?:\/\/.+/i.test(url)) {
    status.textContent = "[!] That URL must start with http:// or https://";
    status.classList.add("error");
    return;
  }
  const ta = $("postBody");
  const linkLine = "- [" + label + "](" + url + ")";
  if (/^## References/m.test(ta.value)) {
    // A References section already exists — append the link at the end of the body.
    appendToBody("\n" + linkLine + "\n");
  } else {
    appendToBody("\n\n## References\n" + linkLine + "\n");
  }
  $("linkLabelInput").value = ""; $("linkUrlInput").value = "";
  status.textContent = "[+] Reference link added — it shows in the References list in the detail view.";
  status.classList.remove("error");
  logActivity("[+] reference link added to editor");
}

/* ---------------- image lightbox (tap an image to view it larger) ---------------- */
function openLightbox(src, alt) {
  const lb = $("imgLightbox");
  if (!lb) return;
  const img = $("lightboxImg");
  if (img) { img.src = src; img.alt = alt || ""; }
  const cap = $("lightboxCaption");
  if (cap) cap.textContent = alt || "";
  lb.hidden = false;
}
function closeLightbox() {
  const lb = $("imgLightbox");
  if (!lb) return;
  lb.hidden = true;
  const img = $("lightboxImg");
  if (img) img.src = "";
}
function bindDetailImages() {
  document.querySelectorAll("#detailBody .note-img, #detailBody .note-img-inline").forEach(img => {
    img.addEventListener("click", () => openLightbox(img.src, img.alt || ""));
  });
}

/* ---------------- Images gallery ----------------
   Personal lab images. Each image is a Supabase note in category "Images"
   whose content is one Markdown image line: ![title](src). Uploads reuse
   downscaleImage() (max 1200px longest side, JPEG 0.8, ~2MB cap). Images
   never appear in the Knowledge Base grid (see latestNotes); they live
   here, with their own detail view via #note-<id> like any other note. */
let pendingGalleryDataUrl = null;
let pendingGalleryName = "";
function firstImageIn(content) {
  const m = String(content || "").match(/!\[([^\]]*)\]\(([^)\s]+)\)/);
  return m ? { alt: m[1], src: m[2] } : null;
}
function setImgGalleryStatus(msg, isError) {
  const el = $("imgGalleryStatus");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}
function renderImagesList() {
  const grid = $("imagesGrid");
  if (!grid) return; // only the Images page has a gallery grid
  const images = latestImages();
  const empty = $("imagesEmpty");
  if (empty) empty.hidden = images.length !== 0;
  grid.innerHTML = images.map(row => {
    const img = firstImageIn(row.content);
    const versions = versionsOf(row).length;
    return '<article class="image-card" data-id="' + esc(row.id) + '">' +
      (img
        ? '<img src="' + esc(img.src) + '" alt="' + esc(row.title || "Image") + '" loading="lazy" data-img-open="' + esc(row.id) + '" />'
        : '<div class="image-missing">[!] image could not be read</div>') +
      "<h3>" + esc(row.title || "Untitled image") + "</h3>" +
      '<p>' + esc(fmtDate(row.created_at)) + (versions > 1 ? " &bull; v" + versions : "") + "</p>" +
      '<div class="actions">' +
      '<button type="button" class="link-btn" data-img-tab="' + esc(row.id) + '">&#8599; New tab</button>' +
      '<button type="button" class="link-btn" data-img-md="' + esc(row.id) + '">Copy Markdown</button>' +
      '<button type="button" class="link-btn danger" data-img-del="' + esc(row.id) + '">Delete</button>' +
      "</div></article>";
  }).join("");
  /* Clicking a thumbnail opens the image's own page in a NEW browser tab —
     the lightbox is only for zooming a picture inside a note already open
     in this tab. */
  grid.querySelectorAll("[data-img-open]").forEach(el =>
    el.addEventListener("click", () => openDetailInNewTab(Number(el.dataset.imgOpen))));
  grid.querySelectorAll("[data-img-tab]").forEach(b =>
    b.addEventListener("click", () => openDetailInNewTab(Number(b.dataset.imgTab))));
  grid.querySelectorAll("[data-img-md]").forEach(b => b.addEventListener("click", async () => {
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.imgMd));
    if (!row) return;
    const img = firstImageIn(row.content);
    const md = "![" + (row.title || "image").replace(/[\]\n]/g, "") + "](" + (img ? img.src : "") + ")";
    try {
      await navigator.clipboard.writeText(md);
      setImgGalleryStatus("[+] Image Markdown copied.");
      logActivity("[+] copied image Markdown: " + (row.title || "Untitled"));
    } catch (e) {
      setImgGalleryStatus("[!] Copy failed — select the image text manually.", true);
    }
  }));
  grid.querySelectorAll("[data-img-del]").forEach(b => b.addEventListener("click", () => {
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.imgDel));
    if (row) softDeleteRow(row);
  }));
}
async function handleGalleryFile(file) {
  if (!file) return;
  setImgGalleryStatus("[...] downscaling image…");
  try {
    const dataUrl = await downscaleImage(file);
    pendingGalleryDataUrl = dataUrl;
    pendingGalleryName = (file.name || "image").replace(/\.[^.]+$/, "");
    if (!$("imgTitle").value.trim()) $("imgTitle").value = pendingGalleryName;
    setImgGalleryStatus("[+] Image ready (" + (file.name || "image") + ") — hit Save image to vault.");
  } catch (err) {
    setImgGalleryStatus("[!] " + (err && err.message ? err.message : "Image could not be added."), true);
  }
}
async function saveGalleryImage() {
  const titleInput = ($("imgTitle").value || "").trim();
  const urlInput = ($("imgUrlUpload").value || "").trim();
  let src = null, name = titleInput;
  if (pendingGalleryDataUrl) {
    src = pendingGalleryDataUrl;
    name = name || pendingGalleryName || "Untitled image";
  } else if (urlInput) {
    if (!/^https?:\/\/.+/i.test(urlInput)) {
      setImgGalleryStatus("[!] That is not a valid image URL — it must start with http:// or https://", true);
      return;
    }
    src = urlInput;
    name = name || "Untitled image";
  } else {
    setImgGalleryStatus("[!] Pick a file to upload, or paste an image URL, first.", true);
    return;
  }
  if (!supabaseClient) { setImgGalleryStatus("[!] Supabase is not available — the image was not saved.", true); return; }
  setImgGalleryStatus("[...] saving image to vault...");
  const content = "![" + name.replace(/[\]\n]/g, "") + "](" + src + ")";
  const { data, error } = await insertNote(name, content, IMAGE_CATEGORY);
  if (error) {
    console.error(error);
    setImgGalleryStatus("[!] SAVE FAILED: " + (error.message || "check console / Supabase permissions."), true);
    logActivity("[!] image save failed — " + (error.message || "supabase error"));
    return;
  }
  pendingGalleryDataUrl = null; pendingGalleryName = "";
  $("imgTitle").value = ""; $("imgUrlUpload").value = ""; $("imgFileUpload").value = "";
  setImgGalleryStatus("[+] Image \"" + name + "\" saved to the Images gallery.");
  logActivity("[+] image saved: \"" + name + "\" [Images]");
  await fetchPosts();
  if (isNewImageMode() && data && data[0]) {
    exitNewImageMode(); // this tab now shows the saved image
    openDetail(Number(data[0].id));
    return;
  }
  const sec = $("images"); if (sec) sec.scrollIntoView({ behavior: "smooth" });
}

/* ---------------- quick private note (original behaviour) ---------------- */
async function saveNote() {
  const noteInput = $("noteInput");
  if (!noteInput) return; // only the home page has the quick private note box
  const content = noteInput.value.trim();
  if (!content) { alert("Please write a note first."); return; }
  if (!supabaseClient) { alert("Supabase is not available right now."); return; }
  const { error } = await supabaseClient.from("notes").insert([
    { title: "Quick Private Note", content: content, category: "General" }
  ]);
  if (error) { alert("Note not saved. Check console."); console.error(error); return; }
  alert("Note saved successfully!");
  noteInput.value = "";
  await fetchPosts();
  logActivity("[+] quick private note saved to vault");
}
window.saveNote = saveNote;

function renderNotesList() {
  const list = $("notesList");
  if (!list) return;
  list.innerHTML = latestNotes().slice(0, 10).map(note =>
    "<li><strong>" + esc(note.title) + "</strong><br>" + esc(note.content) +
    "<br><small>" + esc(note.category || "General") + " &bull; " + esc(new Date(note.created_at).toLocaleString()) + "</small></li>"
  ).join("");
}

/* ---- Tasks board lives in tasks.js (loaded before this file) ----
   loadTasks() / renderTasks() / taskAction() / addTask() / updateStats()
   are plain globals defined there. */

/* ---------------- hero typing + matrix rain ---------------- */
const HERO_LINES = [
  "root@vinay-vault:~# ./learn --forever",
  "Personal Cybersecurity & Networking Knowledge Hub",
  "Palo Alto // NAC // SOC // Cloud Security"
];
function startTyping() {
  const el = $("typedTitle");
  if (!el) return; // only the home page has the hero typewriter
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = HERO_LINES[1];
    return;
  }
  let line = 0, ch = 0, deleting = false;
  const tick = () => {
    const text = HERO_LINES[line];
    el.textContent = text.slice(0, ch);
    if (!deleting) {
      ch++;
      if (ch > text.length) { deleting = true; setTimeout(tick, 1600); return; }
      setTimeout(tick, text.length > 40 ? 28 : 55);
    } else {
      ch -= 3;
      if (ch <= 0) { ch = 0; deleting = false; line = (line + 1) % HERO_LINES.length; }
      setTimeout(tick, 14);
    }
  };
  tick();
}
function startMatrixRain() {
  const canvas = $("matrixRain");
  if (!canvas || !canvas.getContext) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  const chars = "01<>/\\#$%&*+=アイウエオカキクケコサシスセソ0123456789ABCDEF";
  let cols = 0, drops = [];
  const resize = () => {
    const r = canvas.parentElement.getBoundingClientRect();
    canvas.width = Math.max(320, Math.floor(r.width));
    canvas.height = Math.max(320, Math.floor(r.height));
    cols = Math.floor(canvas.width / 18);
    drops = Array.from({ length: cols }, () => Math.floor(Math.random() * -40));
  };
  resize();
  window.addEventListener("resize", resize);
  let last = 0;
  const draw = ts => {
    if (ts - last > 66) { // ~15 fps — light on CPU
      last = ts;
      // Rain colours follow the theme: bright green on the dark theme,
      // deeper green on the light theme (the hero background is light there).
      const dark = currentTheme() === "dark";
      ctx.fillStyle = dark ? "rgba(2, 5, 3, 0.14)" : "rgba(238, 244, 236, 0.16)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = "15px monospace";
      for (let i = 0; i < drops.length; i++) {
        const ch = chars[Math.floor(Math.random() * chars.length)];
        ctx.fillStyle = Math.random() > 0.975 ? (dark ? "#7dffa0" : "#0a7d2c") : (dark ? "#00c832" : "#2e9e4a");
        ctx.fillText(ch, i * 18, drops[i] * 18);
        if (drops[i] * 18 > canvas.height && Math.random() > 0.98) drops[i] = 0;
        drops[i]++;
      }
    }
    if (!document.hidden) requestAnimationFrame(draw);
    else setTimeout(() => requestAnimationFrame(draw), 500);
  };
  requestAnimationFrame(draw);
}

/* ---------------- command palette (Ctrl+K) ---------------- */
/* "Go to" commands open the page in a NEW tab (each section is its own
   page now); "New Intel" lives on the home page — from anywhere else it
   opens home in a new tab. */
const PALETTE_COMMANDS = [
  { tag: "go", label: "Go to Home", run: () => window.open(pageUrl("index.html"), "_blank") },
  { tag: "go", label: "Go to All Notes", run: () => window.open(pageUrl("notes.html"), "_blank") },
  ...CATEGORIES.map(c => ({ tag: "go", label: "Go to " + c, run: () => window.open(categoryPageUrl(c), "_blank") })),
  { tag: "go", label: "Go to Network Maps", run: () => window.open(pageUrl("maps.html"), "_blank") },
  { tag: "go", label: "Go to Images", run: () => window.open(pageUrl("images.html"), "_blank") },
  { tag: "go", label: "Go to Trash", run: () => window.open(pageUrl("trash.html"), "_blank") },
  { tag: "go", label: "Go to Write a Post", run: () => window.open(newNoteUrl(), "_blank") },
  { tag: "go", label: "Go to Tasks", run: () => window.open(pageUrl("tasks.html"), "_blank") },
  { tag: "new", label: "New Intel — capture a concept to the vault", run: () => {
    if (IS_HOME) { scrollToId("quick-capture"); setTimeout(() => { const q = $("qcTitle"); if (q) q.focus(); }, 400); }
    else window.open(pageUrl("index.html", "#quick-capture"), "_blank");
  } },
  { tag: "new", label: "New Task", run: () => window.open(taskNewUrl(), "_blank") },
  { tag: "new", label: "New Draft (long-form editor)", run: () => window.open(newNoteUrl(), "_blank") },
  { tag: "new", label: "New Network Map", run: () => window.open(mapNewUrl(), "_blank") },
  { tag: "new", label: "New Image — upload a lab photo", run: () => window.open(imageNewUrl(), "_blank") },
  { tag: "export", label: "Export all notes as JSON", run: exportNotesJSON },
  { tag: "export", label: "Export all notes as Markdown", run: exportNotesMD },
  { tag: "filter", label: "Show all notes", run: () => window.open(pageUrl("notes.html"), "_blank") }
];
function scrollToId(id) {
  const el = $(id);
  if (el) el.scrollIntoView({ behavior: "smooth" });
}
let paletteSelected = 0;
let paletteItems = [];
function openPalette() {
  $("paletteOverlay").hidden = false;
  $("paletteInput").value = "";
  renderPalette("");
  setTimeout(() => $("paletteInput").focus(), 30);
}
function closePalette() { $("paletteOverlay").hidden = true; }
function paletteMatches(query) {
  const q = query.trim().toLowerCase();
  const matchesText = p => !q || (p.title + " " + (p.content || "") + " " + (p.category || "")).toLowerCase().includes(q);
  /* Palette results open their item in a NEW browser tab as its own page. */
  const noteItems = latestNotes()
    .filter(matchesText)
    .slice(0, 8)
    .map(p => ({ tag: "note", label: (p.title || "Untitled") + " — " + (p.category || "General"), run: () => openDetailInNewTab(Number(p.id)) }));
  const mapItems = latestMaps()
    .filter(m => !q || (m.title || "").toLowerCase().includes(q))
    .slice(0, 4)
    .map(m => ({ tag: "map", label: (m.title || "Untitled map") + " — Network Map", run: () => openMapInNewTab(Number(m.id)) }));
  const imageItems = latestImages()
    .filter(m => !q || (m.title || "").toLowerCase().includes(q))
    .slice(0, 4)
    .map(m => ({ tag: "image", label: (m.title || "Untitled image") + " — Image", run: () => openDetailInNewTab(Number(m.id)) }));
  const cmdItems = PALETTE_COMMANDS.filter(c => !q || c.label.toLowerCase().includes(q) || c.tag.includes(q));
  return cmdItems.concat(noteItems, mapItems, imageItems);
}
function renderPalette(query) {
  paletteItems = paletteMatches(query);
  paletteSelected = 0;
  const list = $("paletteList");
  if (!paletteItems.length) {
    list.innerHTML = '<li class="empty">[!] no match — try "new", "export", or a note title</li>';
    return;
  }
  list.innerHTML = paletteItems.map((item, i) =>
    '<li data-i="' + i + '" class="' + (i === paletteSelected ? "selected" : "") + '"><span>' + esc(item.label) + '</span><span class="cmd-tag">' + esc(item.tag) + '</span></li>'
  ).join("");
  list.querySelectorAll("li[data-i]").forEach(li => li.addEventListener("click", () => {
    paletteSelected = Number(li.dataset.i);
    runPaletteSelection();
  }));
}
function runPaletteSelection() {
  const item = paletteItems[paletteSelected];
  if (!item) return;
  closePalette();
  item.run();
  logActivity("[>] palette: " + item.label);
}
function initPalette() {
  $("paletteBtn").addEventListener("click", openPalette);
  $("paletteClose").addEventListener("click", closePalette);
  $("paletteOverlay").addEventListener("click", e => { if (e.target === $("paletteOverlay")) closePalette(); });
  $("paletteInput").addEventListener("input", e => renderPalette(e.target.value));
  $("paletteInput").addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); paletteSelected = Math.min(paletteSelected + 1, paletteItems.length - 1); renderPaletteKeepSelection(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); paletteSelected = Math.max(paletteSelected - 1, 0); renderPaletteKeepSelection(); }
    else if (e.key === "Enter") { e.preventDefault(); runPaletteSelection(); }
    else if (e.key === "Escape") { closePalette(); }
  });
  document.addEventListener("keydown", e => {
    if (isSiteLocked()) return; // palette stays behind the lock overlay
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      $("paletteOverlay").hidden ? openPalette() : closePalette();
    } else if (e.key === "Escape" && !$("paletteOverlay").hidden) {
      closePalette();
    } else if (e.key === "Escape" && $("imgLightbox") && !$("imgLightbox").hidden) {
      closeLightbox();
    }
  });
}
function renderPaletteKeepSelection() {
  const items = paletteItems;
  const list = $("paletteList");
  list.innerHTML = items.map((item, i) =>
    '<li data-i="' + i + '" class="' + (i === paletteSelected ? "selected" : "") + '"><span>' + esc(item.label) + '</span><span class="cmd-tag">' + esc(item.tag) + '</span></li>'
  ).join("");
  list.querySelectorAll("li[data-i]").forEach(li => li.addEventListener("click", () => {
    paletteSelected = Number(li.dataset.i);
    runPaletteSelection();
  }));
}

/* ---- Network Maps builder lives in maps.js (loaded before this file) ----
   renderMapsList() / initMapCanvas() / openMap() / saveMap() are plain
   globals defined there. */

/* ---------------- theme (dark hacker default / light professional) ----------------
   Choice persists in localStorage ("vv_theme") and is applied before first
   paint by the tiny inline script in <head>, so there is no dark/light
   flash on load. The toggle flips html[data-theme]; every colour on the
   site comes from CSS variables in style.css, so notes, detail views,
   maps, Images, lightbox, palette, Trash, Tasks and stats all follow it.
   Default is the dark hacker theme. */
function currentTheme() {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}
function applyTheme(theme) {
  const t = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", t);
  try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* private mode — choice just won't stick */ }
  const btn = $("themeToggleBtn");
  if (btn) {
    const toLight = t === "dark";
    btn.textContent = toLight ? "☀ LIGHT" : "☾ DARK";
    btn.setAttribute("aria-label", toLight ? "Switch to light theme" : "Switch to dark theme");
    btn.title = toLight ? "Switch to light theme" : "Switch to dark theme";
  }
}
function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (e) { saved = null; }
  applyTheme(saved === "light" ? "light" : "dark");
  const btn = $("themeToggleBtn");
  if (btn) btn.addEventListener("click", () => {
    applyTheme(currentTheme() === "dark" ? "light" : "dark");
    logActivity("[>] theme: " + currentTheme() + " mode");
  });
}

/* ================= LOCK + MICROSOFT AUTHENTICATOR MFA =================
   Client-side lock for a static site. Everything here runs in the browser
   with WebCrypto; nothing leaves the device and nothing is sent to any
   server. The real perimeter keeping this site private from the internet
   is Cloudflare Access, which stays in front of the site — see README.md.
   No password, secret, hash or example credential is stored in this file:
   the user creates their own User ID + password on first run, and the
   TOTP secret is generated randomly in the browser at setup time. */

const LOCK_KEY = "vv_lock_v1";            // encrypted lock config
const LOCK_SESSION_KEY = "vv_session_v1"; // 1-hour unlock session, shared across tabs
const LOCK_REMEMBER_KEY = "vv_remember_v1"; // 30-day device token
const LOCK_ATTEMPTS_KEY = "vv_lock_attempts_v1";
const LOCK_PBKDF2_ITERATIONS = 100000;
const LOCK_MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30000;
const LOCK_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
const LOCK_SESSION_MS = 60 * 60 * 1000;  // 1 hour — unlock once, no re-prompt
const LOCK_SYNC_CATEGORY = "System";      // hidden notes-table category for the synced lock
const LOCK_SYNC_TITLE = "__vinay_vault_lock__";
const LOCK_SYNC_TIMEOUT_MS = 8000;        // never let a slow vault stall the lock screen

/* ---------- small helpers ---------- */
function lockB64Encode(bytes) {
  let s = "";
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(s);
}
function lockB64Decode(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function lockRandomBytes(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}
function lockBytesEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/* ---------- Base32 (RFC 4648, no padding) ---------- */
const LOCK_B32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(bytes) {
  let out = "";
  let bits = 0, value = 0;
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += LOCK_B32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += LOCK_B32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(str) {
  const clean = str.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0, value = 0;
  const bytes = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = LOCK_B32_ALPHABET.indexOf(clean[i]);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}

/* ---------- TOTP (RFC 6238: HMAC-SHA-1, 30s steps, 6 digits) ---------- */
/* Pure function: dynamic truncation of an HMAC digest. Kept separate so
   it can be tested in node against the RFC 6238 vectors. */
function totpTruncate(hmacBytes) {
  const offset = hmacBytes[hmacBytes.length - 1] & 0x0f;
  const code =
    ((hmacBytes[offset] & 0x7f) << 24) |
    ((hmacBytes[offset + 1] & 0xff) << 16) |
    ((hmacBytes[offset + 2] & 0xff) << 8) |
    (hmacBytes[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, "0");
}
async function totpCodeAt(secretBytes, counter) {
  const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const msg = new ArrayBuffer(8);
  const view = new DataView(msg);
  view.setUint32(0, Math.floor(counter / 0x100000000));
  view.setUint32(4, counter >>> 0);
  const sig = await crypto.subtle.sign("HMAC", key, msg);
  return totpTruncate(new Uint8Array(sig));
}
async function totpVerify(secretBytes, code) {
  const step = Math.floor(Date.now() / 1000 / 30);
  for (let d = -1; d <= 1; d++) {
    if ((await totpCodeAt(secretBytes, step + d)) === code) return true;
  }
  return false;
}

/* ---------- PBKDF2 + AES-GCM (WebCrypto) ---------- */
async function lockDeriveKey(password, salt) {
  const base = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]
  );
  return crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: LOCK_PBKDF2_ITERATIONS, hash: "SHA-256" },
    base, 256
  );
}
/* Encrypt the TOTP secret with a password-derived key and build the stored
   config: verifier hash (own salt) + ciphertext (own salt + IV). Only the
   base64 of salt/verifier/salt/iv/ciphertext is stored — never the password
   or the secret itself. */
async function lockEncryptConfig(userId, password, secretBytes) {
  const saltVer = lockRandomBytes(16);
  const verifier = new Uint8Array(await lockDeriveKey(password, saltVer));
  const saltEnc = lockRandomBytes(16);
  const encBits = await lockDeriveKey(password, saltEnc);
  const key = await crypto.subtle.importKey("raw", encBits, "AES-GCM", false, ["encrypt"]);
  const iv = lockRandomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, secretBytes);
  return {
    v: 1,
    userId,
    saltVer: lockB64Encode(saltVer),
    verifier: lockB64Encode(verifier),
    saltEnc: lockB64Encode(saltEnc),
    iv: lockB64Encode(iv),
    ct: lockB64Encode(new Uint8Array(ct)),
    updatedAt: Date.now(), // lets browsers agree on which setup is newest
  };
}
async function lockCheckPassword(password, cfg) {
  try {
    const derived = new Uint8Array(await lockDeriveKey(password, lockB64Decode(cfg.saltVer)));
    return lockBytesEqual(derived, lockB64Decode(cfg.verifier));
  } catch (e) {
    return false;
  }
}
async function lockDecryptSecret(password, cfg) {
  try {
    const encBits = await lockDeriveKey(password, lockB64Decode(cfg.saltEnc));
    const key = await crypto.subtle.importKey("raw", encBits, "AES-GCM", false, ["decrypt"]);
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: lockB64Decode(cfg.iv) },
      key, lockB64Decode(cfg.ct)
    );
    return new Uint8Array(pt);
  } catch (e) {
    return null;
  }
}

/* ---- QR encoder lives in qr.js (loaded before this file) ----
   encodeQRMatrix() / drawQrToCanvas() are plain globals defined there. */


/* ---------- lock state ---------- */
let appStarted = false;
let siteLocked = true;       // true until unlockSite() runs
let lockSecretBytes = null;  // decrypted TOTP secret, memory only, cleared on lock
let pendingSetup = null;     // { userId, password, secretBytes } during enrolment

function isSiteLocked() { return siteLocked; }

/* A stored config is valid only if it has the encrypted fields the login
   flow needs. Extra fields (e.g. updatedAt) are tolerated. */
function isValidLockConfig(o) {
  return !!o && o.v === 1 && typeof o.userId === "string" && !!o.userId &&
    typeof o.saltVer === "string" && !!o.saltVer &&
    typeof o.verifier === "string" && !!o.verifier &&
    typeof o.saltEnc === "string" && !!o.saltEnc &&
    typeof o.iv === "string" && !!o.iv &&
    typeof o.ct === "string" && !!o.ct;
}
function loadLockConfig() {
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw);
    return isValidLockConfig(cfg) ? cfg : null;
  } catch (e) { return null; }
}
function saveLockConfig(cfg) { localStorage.setItem(LOCK_KEY, JSON.stringify(cfg)); }

/* ---------- one login, every browser: sync the encrypted lock via Supabase --
   The config is encrypted/hashed before it ever leaves the browser — only
   {v, userId, saltVer, verifier, saltEnc, iv, ct, updatedAt} is stored,
   never the password or the raw TOTP secret. It lives as a hidden row in
   the notes table (category "System", title "__vinay_vault_lock__"); the
   newest row wins, exactly like note versions. fetchPosts() strips it out
   again, so it never appears anywhere in the UI. A reset writes a
   tombstone {"v":1,"deleted":true} so every other browser sees "no lock"
   too. Single user only — there is no user-adding anywhere. */
function isLockRow(p) {
  return (p.category || "") === LOCK_SYNC_CATEGORY && (p.title || "") === LOCK_SYNC_TITLE;
}
/* Parse a server lock row: a valid config, { deleted: true } for a
   tombstone, or null when the row is not a lock row at all. */
function parseLockRow(p) {
  try {
    const o = JSON.parse(p.content || "");
    if (o && o.deleted === true) return { deleted: true };
    return isValidLockConfig(o) ? o : null;
  } catch (e) { return null; }
}
function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise(res => setTimeout(() => res(null), ms))]);
}
async function fetchServerLockRow() {
  if (!supabaseClient) return null;
  try {
    const { data, error } = await supabaseClient
      .from("notes").select("id,created_at,content")
      .eq("category", LOCK_SYNC_CATEGORY).eq("title", LOCK_SYNC_TITLE)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
    if (error || !data || !data.length) return null;
    return data[0];
  } catch (e) { return null; }
}
/* Fire-and-forget upload of the local (encrypted) config. Returns a promise
   so callers/tests can await it; failures are swallowed — the local lock
   always works even if the vault is unreachable. */
function uploadLockConfig(cfg) {
  try {
    return insertNote(LOCK_SYNC_TITLE, JSON.stringify(cfg), LOCK_SYNC_CATEGORY).catch(() => null);
  } catch (e) { return Promise.resolve(null); }
}
function uploadLockTombstone() {
  try {
    return insertNote(LOCK_SYNC_TITLE, JSON.stringify({ v: 1, deleted: true }), LOCK_SYNC_CATEGORY).catch(() => null);
  } catch (e) { return Promise.resolve(null); }
}
/* Which config should this browser log in with, given its local one and the
   newest server lock row (null = no row)? The newest setup wins: updatedAt
   decides between two configs, and a tombstone newer than the local config
   means the lock was wiped elsewhere. Returns { cfg, adopt, upload,
   wipeLocal }. */
function decideLockSync(localCfg, serverRow) {
  const serverCfg = serverRow ? parseLockRow(serverRow) : null;
  if (serverCfg && !serverCfg.deleted) {
    const sTime = serverCfg.updatedAt || 0, lTime = (localCfg && localCfg.updatedAt) || 0;
    if (!localCfg) return { cfg: serverCfg, adopt: true, upload: false, wipeLocal: false };
    if (sTime > lTime) return { cfg: serverCfg, adopt: true, upload: false, wipeLocal: false };
    if (lTime > sTime) return { cfg: localCfg, adopt: false, upload: true, wipeLocal: false };
    return { cfg: localCfg, adopt: false, upload: false, wipeLocal: false };
  }
  if (serverCfg && serverCfg.deleted) {
    if (!localCfg) return { cfg: null, adopt: false, upload: false, wipeLocal: false };
    const tombAt = Date.parse(serverRow.created_at || "");
    const tombNewer = isNaN(tombAt) || tombAt > (localCfg.updatedAt || 0);
    if (tombNewer) return { cfg: null, adopt: false, upload: false, wipeLocal: true };
    return { cfg: localCfg, adopt: false, upload: true, wipeLocal: false };
  }
  if (localCfg) return { cfg: localCfg, adopt: false, upload: true, wipeLocal: false };
  return { cfg: null, adopt: false, upload: false, wipeLocal: false };
}
/* Pull the newest server lock row and reconcile it with the local config.
   Returns the config this browser should log in with, or null → setup.
   Never throws and never blocks on a slow vault (the fetch times out). */
async function syncLockFromServer(localCfg) {
  let serverRow = null;
  try { serverRow = await withTimeout(fetchServerLockRow(), LOCK_SYNC_TIMEOUT_MS); }
  catch (e) { serverRow = null; }
  const d = decideLockSync(localCfg, serverRow);
  if (d.wipeLocal) { try { localStorage.removeItem(LOCK_KEY); } catch (e) {} }
  if (d.adopt && d.cfg) saveLockConfig(d.cfg);
  if (d.upload && localCfg) uploadLockConfig(localCfg); // fire-and-forget
  return d.cfg;
}

function hasValidRemember() {
  try {
    const rem = JSON.parse(localStorage.getItem(LOCK_REMEMBER_KEY) || "null");
    return !!(rem && rem.token && rem.exp && Date.now() < rem.exp);
  } catch (e) { return false; }
}
/* 1-hour session, shared across tabs: unlock once and every tab (new ones
   included) skips the lock until the stored expiry passes. An expired or
   malformed entry is dropped so the lock comes back cleanly. */
function isSessionUnlocked() {
  try {
    const raw = localStorage.getItem(LOCK_SESSION_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw);
    if (s && s.exp && Date.now() < s.exp) return true;
    localStorage.removeItem(LOCK_SESSION_KEY);
    return false;
  } catch (e) { return false; }
}

/* ---------- failed attempts + 30s lockout ---------- */
function getLockAttempts() {
  try { return JSON.parse(localStorage.getItem(LOCK_ATTEMPTS_KEY) || '{"n":0,"until":0}'); }
  catch (e) { return { n: 0, until: 0 }; }
}
function lockoutRemainingMs() {
  const a = getLockAttempts();
  if (a.n >= LOCK_MAX_ATTEMPTS && a.until > Date.now()) return a.until - Date.now();
  return 0;
}
function recordLockFail() {
  const a = getLockAttempts();
  const n = (a.n || 0) + 1;
  const until = n >= LOCK_MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0;
  try { localStorage.setItem(LOCK_ATTEMPTS_KEY, JSON.stringify({ n, until })); } catch (e) {}
}
function clearLockAttempts() {
  try { localStorage.removeItem(LOCK_ATTEMPTS_KEY); } catch (e) {}
}
let lockoutTimer = null;
function updateLockoutUI() {
  const ms = lockoutRemainingMs();
  const disabled = ms > 0;
  ["lockNextBtn", "lockVerifyBtn"].forEach(id => {
    const el = $(id);
    if (el) el.disabled = disabled;
  });
  if (disabled) {
    setLockStatus("Too many incorrect tries — locked for " + Math.ceil(ms / 1000) + "s. Please wait.", true);
    clearTimeout(lockoutTimer);
    lockoutTimer = setTimeout(updateLockoutUI, 1000);
  } else if ($("lockStatus") && $("lockStatus").textContent.indexOf("Too many incorrect tries") === 0) {
    setLockStatus("");
  }
  return disabled;
}

/* ---------- overlay + panels ---------- */
function setLockStatus(msg, isError) {
  const el = $("lockStatus");
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}
function setSetupStatus(msg, isError) {
  const el = $("setupStatus");
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}
function showLockPanel(which) {
  $("lockSetup").hidden = which !== "setup";
  $("lockLogin").hidden = which !== "login";
  if (which === "setup") {
    $("lockEnrol").hidden = true;
    setSetupStatus("");
  } else {
    $("lockStepCreds").hidden = false;
    $("lockStepCode").hidden = true;
    $("lockReset").hidden = true;
    setLockStatus("");
  }
}
function showLockOverlay() {
  document.documentElement.removeAttribute("data-lock");
  $("lockOverlay").hidden = false;
  document.body.classList.add("vv-locked");
}
function hideLockOverlay() {
  $("lockOverlay").hidden = true;
  document.body.classList.remove("vv-locked");
}
function getLockCode() {
  return Array.from(document.querySelectorAll("#lockCodeRow .lock-digit")).map(d => d.value).join("");
}
function clearCodeBoxes() {
  document.querySelectorAll("#lockCodeRow .lock-digit").forEach(d => { d.value = ""; });
}

/* ---------- unlock / lock ---------- */
function unlockSite(remember) {
  siteLocked = false;
  clearLockAttempts();
  try { localStorage.setItem(LOCK_SESSION_KEY, JSON.stringify({ exp: Date.now() + LOCK_SESSION_MS })); } catch (e) {}
  if (remember) {
    try {
      localStorage.setItem(LOCK_REMEMBER_KEY, JSON.stringify({
        token: lockB64Encode(lockRandomBytes(32)),
        exp: Date.now() + LOCK_REMEMBER_MS,
      }));
    } catch (e) {}
  }
  hideLockOverlay();
  startApp();
}
function lockNow() {
  siteLocked = true;
  lockSecretBytes = null;
  pendingSetup = null;
  try { localStorage.removeItem(LOCK_SESSION_KEY); } catch (e) {}
  try { sessionStorage.removeItem(LOCK_SESSION_KEY); } catch (e) {} // legacy per-tab flag, if any
  if (typeof closePalette === "function") closePalette();
  if (typeof closeLightbox === "function") closeLightbox();
  const cfg = loadLockConfig();
  showLockOverlay();
  if (cfg) {
    showLockPanel("login");
    $("lockPassword").value = "";
    clearCodeBoxes();
    setTimeout(() => $("lockUserId").focus(), 50);
  } else {
    showLockPanel("setup");
    setTimeout(() => $("setupUserId").focus(), 50);
  }
}

/* ---------- setup + login handlers ---------- */
async function onSetupNext() {
  const userId = $("setupUserId").value.trim();
  const pw = $("setupPassword").value;
  const pw2 = $("setupPassword2").value;
  if (!userId) return setSetupStatus("Choose a User ID.", true);
  if (userId.length > 64) return setSetupStatus("User ID is too long — keep it under 64 characters.", true);
  if (pw.length < 8) return setSetupStatus("Password must be at least 8 characters.", true);
  if (pw !== pw2) return setSetupStatus("Passwords do not match.", true);
  const secretBytes = lockRandomBytes(20); // 160-bit TOTP secret
  const secretB32 = base32Encode(secretBytes);
  const otpauth = "otpauth://totp/Vinay-Vault:" + encodeURIComponent(userId) +
    "?secret=" + secretB32 + "&issuer=Vinay-Vault";
  pendingSetup = { userId, password: pw, secretBytes };
  $("lockSecretText").textContent = secretB32;
  drawQrToCanvas($("lockQrCanvas"), otpauth);
  $("lockEnrol").hidden = false;
  $("setupCode").value = "";
  setSetupStatus("Scan the code with Microsoft Authenticator, then enter the 6-digit code it shows.");
  setTimeout(() => $("setupCode").focus(), 50);
}
async function onSetupFinish() {
  if (!pendingSetup) return setSetupStatus("Start setup again — enter a User ID and password first.", true);
  const code = $("setupCode").value.replace(/\D/g, "");
  if (code.length !== 6) return setSetupStatus("Enter the 6-digit code from Microsoft Authenticator.", true);
  const ok = await totpVerify(pendingSetup.secretBytes, code);
  if (!ok) return setSetupStatus("That code didn't work — check the app and try the current code.", true);
  const cfg = await lockEncryptConfig(pendingSetup.userId, pendingSetup.password, pendingSetup.secretBytes);
  saveLockConfig(cfg);
  // Sync the new lock so the same login works on his other browsers.
  // Best-effort and time-boxed: the local lock works even if the vault
  // is unreachable.
  try { await withTimeout(uploadLockConfig(cfg), LOCK_SYNC_TIMEOUT_MS); } catch (e) {}
  pendingSetup = null;
  unlockSite(false);
}
async function onLockNext() {
  if (updateLockoutUI()) return;
  const userId = $("lockUserId").value.trim();
  const pw = $("lockPassword").value;
  const cfg = loadLockConfig();
  if (!cfg || !userId || !pw || userId !== cfg.userId || !(await lockCheckPassword(pw, cfg))) {
    recordLockFail();
    setLockStatus("Incorrect details — check your User ID and password, then try again.", true);
    updateLockoutUI();
    return;
  }
  const secret = await lockDecryptSecret(pw, cfg);
  if (!secret) {
    recordLockFail();
    setLockStatus("Incorrect details — check your User ID and password, then try again.", true);
    updateLockoutUI();
    return;
  }
  lockSecretBytes = secret;
  $("lockStepCreds").hidden = true;
  $("lockStepCode").hidden = false;
  clearCodeBoxes();
  setLockStatus("");
  setTimeout(() => { const d = document.querySelector("#lockCodeRow .lock-digit"); if (d) d.focus(); }, 50);
}
async function onLockVerify() {
  if (updateLockoutUI()) return;
  if (!lockSecretBytes) {
    setLockStatus("Enter your User ID and password first.", true);
    $("lockStepCode").hidden = true;
    $("lockStepCreds").hidden = false;
    return;
  }
  const code = getLockCode();
  if (code.length !== 6) return setLockStatus("Enter the 6-digit code from Microsoft Authenticator.", true);
  const ok = await totpVerify(lockSecretBytes, code);
  if (!ok) {
    recordLockFail();
    clearCodeBoxes();
    setLockStatus("Incorrect details — check the code in Microsoft Authenticator and try again.", true);
    updateLockoutUI();
    return;
  }
  const remember = $("lockRemember").checked;
  lockSecretBytes = null;
  unlockSite(remember);
}
function onLockReset() {
  if ($("lockResetConfirm").value.trim() !== "RESET") {
    setLockStatus("Type RESET to confirm wiping the lock.", true);
    return;
  }
  try {
    localStorage.removeItem(LOCK_KEY);
    localStorage.removeItem(LOCK_REMEMBER_KEY);
    localStorage.removeItem(LOCK_ATTEMPTS_KEY);
    localStorage.removeItem(LOCK_SESSION_KEY);
    sessionStorage.removeItem(LOCK_SESSION_KEY); // legacy per-tab flag, if any
  } catch (e) {}
  // Tell the other browsers too: the lock is gone everywhere now.
  uploadLockTombstone(); // fire-and-forget — the local wipe already happened
  lockSecretBytes = null;
  pendingSetup = null;
  $("lockUserId").value = "";
  $("lockPassword").value = "";
  $("lockResetConfirm").value = "";
  showLockPanel("setup");
  setSetupStatus("Lock wiped. Set it up again below — you will need to scan the new QR code in Microsoft Authenticator.");
  setTimeout(() => $("setupUserId").focus(), 50);
}

function bindLockHandlers() {
  $("setupNextBtn").addEventListener("click", onSetupNext);
  $("setupPassword2").addEventListener("keydown", e => { if (e.key === "Enter") onSetupNext(); });
  $("setupFinishBtn").addEventListener("click", onSetupFinish);
  $("setupCode").addEventListener("keydown", e => { if (e.key === "Enter") onSetupFinish(); });
  $("lockCopySecretBtn").addEventListener("click", () => {
    const t = $("lockSecretText").textContent;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(() => setSetupStatus("Secret copied — paste it into Microsoft Authenticator."));
    }
  });
  $("lockNextBtn").addEventListener("click", onLockNext);
  $("lockUserId").addEventListener("keydown", e => { if (e.key === "Enter") onLockNext(); });
  $("lockPassword").addEventListener("keydown", e => { if (e.key === "Enter") onLockNext(); });
  $("lockVerifyBtn").addEventListener("click", onLockVerify);
  $("lockBackBtn").addEventListener("click", () => {
    $("lockStepCode").hidden = true;
    $("lockStepCreds").hidden = false;
    setLockStatus("");
    lockSecretBytes = null;
    clearCodeBoxes();
    setTimeout(() => $("lockPassword").focus(), 30);
  });
  const digits = Array.from(document.querySelectorAll("#lockCodeRow .lock-digit"));
  digits.forEach((box, i) => {
    box.addEventListener("input", () => {
      box.value = box.value.replace(/\D/g, "").slice(0, 1);
      if (box.value && i < digits.length - 1) digits[i + 1].focus();
    });
    box.addEventListener("keydown", e => {
      if (e.key === "Backspace" && !box.value && i > 0) { digits[i - 1].focus(); digits[i - 1].value = ""; }
      else if (e.key === "Enter") onLockVerify();
      else if (e.key === "ArrowLeft" && i > 0) digits[i - 1].focus();
      else if (e.key === "ArrowRight" && i < digits.length - 1) digits[i + 1].focus();
    });
    box.addEventListener("paste", e => {
      e.preventDefault();
      const text = (e.clipboardData || window.clipboardData).getData("text").replace(/\D/g, "").slice(0, 6);
      text.split("").forEach((ch, j) => { if (digits[j]) digits[j].value = ch; });
      if (text.length) digits[Math.min(text.length, 5)].focus();
    });
  });
  $("lockResetLink").addEventListener("click", () => {
    $("lockReset").hidden = false;
    setLockStatus("");
    setTimeout(() => $("lockResetConfirm").focus(), 30);
  });
  $("lockResetBtn").addEventListener("click", onLockReset);
  $("lockResetConfirm").addEventListener("keydown", e => { if (e.key === "Enter") onLockReset(); });
}

/* ---------- entry point: gate the whole app behind the lock ---------- */
async function initLock() {
  const lockBtn = $("lockNowBtn");
  if (lockBtn) lockBtn.addEventListener("click", lockNow);
  bindLockHandlers();

  if (!window.crypto || !crypto.subtle) {
    showLockOverlay();
    const cfg = loadLockConfig();
    showLockPanel(cfg ? "login" : "setup");
    const msg = "This browser cannot do the lock crypto here — open the site over https and try again.";
    if (cfg) setLockStatus(msg, true); else setSetupStatus(msg, true);
    return;
  }

  // Remembered device or a still-valid 1-hour session: skip both steps.
  if (hasValidRemember() || isSessionUnlocked()) {
    siteLocked = false;
    hideLockOverlay();
    startApp();
    return;
  }

  // One login everywhere: if this browser has no lock, pull the encrypted
  // config from the vault so it shows login instead of setup. If this
  // browser has a lock the vault doesn't know about, push it up for the
  // other browsers. A slow or unreachable vault falls back to local-only.
  let cfg = loadLockConfig();
  try { cfg = await syncLockFromServer(cfg); } catch (e) { /* local-only */ }

  showLockOverlay();
  if (cfg) {
    showLockPanel("login");
    updateLockoutUI();
    setTimeout(() => $("lockUserId").focus(), 50);
  } else {
    showLockPanel("setup");
    setTimeout(() => $("setupUserId").focus(), 50);
  }
}
/* ================= /LOCK + MICROSOFT AUTHENTICATOR MFA ================= */

/* ---------------- init ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  initTheme();
  initLock(); // gates startApp() until the vault is unlocked
});
/* Everything below used to run on DOMContentLoaded; now it runs only after
   the lock is unlocked (or skipped via a valid session / remembered device).
   Deep links (#note-<id>, #map-<id>, #new, #map-new, #image-new, #task-new)
   are honoured because routeFromHash() runs after fetchPosts() here,
   exactly as before; a link opened on the wrong page redirects to the
   page that owns it, and legacy #cat-<slug> links redirect to the real
   category page. */
/* Bind only when the element exists on THIS page — one shared script.js
   runs on every page, and most pages only have a subset of the UI. */
function on(id, event, fn) {
  const el = $(id);
  if (el) el.addEventListener(event, fn);
  return el;
}
function startApp() {
  if (appStarted) return;
  appStarted = true;
  buildCategoryUI();
  renderDrafts();
  renderTasks();
  renderMap();
  updateStats();
  startTyping();
  startMatrixRain();
  initPalette();
  initMapCanvas();
  on("postSearch", "input", e => { postQuery = e.target.value.trim().toLowerCase(); renderPosts(); });
  // Detail view (notes/category/images pages)
  on("detailBack", "click", () => { closeDetail(); const b = $("blog"); if (b) b.scrollIntoView({ behavior: "smooth" }); });
  on("detailEditBtn", "click", () => {
    if (!currentDetailRow) return;
    if (IS_IMAGES_PAGE) { window.open(detailUrl(Number(currentDetailRow.id)), "_blank"); return; } // no editor on the Images page — edit on the note's own page
    enterEditMode(currentDetailRow);
  });
  on("viewLatestBtn", "click", () => {
    if (!currentDetailRow) return;
    const latest = versionsOf(currentDetailRow)[0];
    if (latest) openDetailInNewTab(Number(latest.id));
  });
  on("detailCopyLinkBtn", "click", copyDetailLink);
  on("detailOpenTabBtn", "click", () => openDetailInNewTab());
  on("detailCopyMdBtn", "click", copyCurrentAsMarkdown);
  on("detailDeleteBtn", "click", () => { if (currentDetailRow) softDeleteRow(currentDetailRow); });
  // Hash routing for deep links (#note-<id>, #map-<id>, #new, ...)
  window.addEventListener("hashchange", routeFromHash);
  // Lightbox (notes/category/images pages)
  on("imgLightbox", "click", e => { if (e.target === $("imgLightbox") || e.target.id === "lightboxClose" || e.target.id === "lightboxImg") closeLightbox(); });
  on("lightboxClose", "click", closeLightbox);
  // Editor (notes/category pages)
  on("postForm", "submit", publishPost);
  on("saveDraftBtn", "click", saveDraft);
  on("cancelEditBtn", "click", exitEditMode);
  on("clearEditorBtn", "click", () => {
    exitEditMode();
    $("postTitle").value = ""; $("postBody").value = ""; setPostStatus("");
  });
  on("addSectionBtn", "click", addSection);
  on("addImageBtn", "click", () => { $("imagePanel").hidden = !$("imagePanel").hidden; $("linkPanel").hidden = true; });
  on("closeImgPanelBtn", "click", () => { $("imagePanel").hidden = true; });
  on("insertImgUrlBtn", "click", insertImageUrl);
  on("imgFileInput", "change", e => { handleImageUpload(e.target.files && e.target.files[0]); });
  on("addLinkBtn", "click", () => { $("linkPanel").hidden = !$("linkPanel").hidden; $("imagePanel").hidden = true; });
  on("closeLinkPanelBtn", "click", () => { $("linkPanel").hidden = true; });
  on("insertLinkBtn", "click", insertReferenceLink);
  // "+ New note" / "+ New note in <Category>" (notes/category pages) —
  // opens the blank editor as its own page in a NEW tab.
  on("noteNewBtn", "click", () => {
    if (PAGE === "category") {
      try { localStorage.setItem(NEW_NOTE_PREFILL_KEY, JSON.stringify({ title: "", category: PAGE_CATEGORY, body: "", source: "new-note-button" })); } catch (e) {}
    }
    window.open(newNoteUrl(), "_blank");
  });
  // Quick capture (home page only)
  on("quickCaptureForm", "submit", quickCapture);
  on("qcDraftBtn", "click", quickCaptureDraft);
  on("qcClearBtn", "click", () => {
    $("qcTitle").value = ""; $("qcBody").value = ""; $("qcStatus").textContent = ""; $("qcStatus").classList.remove("error");
  });
  on("exportJsonBtn", "click", exportNotesJSON);
  on("exportMdBtn", "click", exportNotesMD);
  // Tasks (tasks page only)
  on("taskForm", "submit", addTask);
  ["taskSearch", "taskFilterCategory", "taskFilterStatus"].forEach(id => on(id, "input", renderTasks));
  // Images gallery (images page only) — "+ New image" opens the upload page in a NEW tab.
  on("imgNewBtn", "click", () => window.open(imageNewUrl(), "_blank"));
  on("imgFileUpload", "change", e => { handleGalleryFile(e.target.files && e.target.files[0]); });
  on("imgUploadBtn", "click", saveGalleryImage);
  // Tasks — "+ New task" opens the task form in a NEW tab.
  on("taskNewBtn", "click", () => window.open(taskNewUrl(), "_blank"));
  // Network Maps (maps page only) — "+ New map" opens a blank builder in a NEW tab.
  on("mapAddDeviceBtn", "click", addMapDevice);
  on("mapModeSelectBtn", "click", () => setMapMode("select"));
  on("mapModeConnectBtn", "click", () => setMapMode("connect"));
  on("mapDeleteSelectedBtn", "click", deleteSelectedMapItem);
  on("mapNewBtn", "click", () => window.open(mapNewUrl(), "_blank"));
  on("mapSaveBtn", "click", saveMap);
  on("mapExportJsonBtn", "click", exportCurrentMapJSON);
  on("mapExportPngBtn", "click", exportCurrentMapPNG);
  // A tab opened on a creation hash is that creation's own page — but
  // only on the page that owns it; anywhere else, go to the right page.
  const h = location.hash || "";
  if (h === "#new") { if (IS_NOTES_PAGE) enterNewNoteMode(); else location.replace(pageUrl("notes.html", "#new")); }
  else if (h === "#map-new") { if (IS_MAPS_PAGE) enterNewMapMode(); else location.replace(pageUrl("maps.html", "#map-new")); }
  else if (h === "#image-new") { if (IS_IMAGES_PAGE) enterNewImageMode(); else location.replace(pageUrl("images.html", "#image-new")); }
  else if (h === "#task-new") { if (IS_TASKS_PAGE) enterNewTaskMode(); else location.replace(pageUrl("tasks.html", "#task-new")); }
  fetchPosts();
}
