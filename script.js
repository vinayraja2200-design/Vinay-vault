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
   NEW TAB BY DEFAULT: clicking a note card or a map card opens that item
   in a NEW browser tab (detailUrl / mapUrl with the #note-<id> / #map-<id>
   hash); "Open here" / "Open / Edit" opens it on this page instead.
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
const THEME_KEY = "vv_theme";

const DRAFTS_KEY = "vv_drafts";
const TASKS_KEY = "vv_tasks";

let allPosts = [];      // every row from Supabase (all versions, notes + maps)
let activeCategory = "All";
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
  if (!supabaseClient) { $("postsError").hidden = false; return; }
  const { data, error } = await supabaseClient
    .from("notes").select("*").order("created_at", { ascending: false });
  if (error) { console.error(error); $("postsError").hidden = false; logActivity("[!] vault sync failed — " + (error.message || "supabase error")); return; }
  $("postsError").hidden = true;
  allPosts = Array.isArray(data) ? data : [];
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
  const list = filteredPosts();
  const total = latestNotes().length;
  $("postsEmpty").hidden = list.length !== 0;
  $("vaultCount").textContent = list.length + " of " + total + " notes shown" +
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
      '<button type="button" class="link-btn" data-open-here="' + esc(p.id) + '">Open here</button>' +
      '<button type="button" class="link-btn danger" data-del-note="' + esc(p.id) + '">Delete</button>' +
      "</div>" +
      "</article>";
  }).join("");
  /* Primary click opens the note in a NEW browser tab; "Open here" reads it
     on this page instead. Buttons stop propagation so they don't also open
     a tab. Keyboard: Enter/Space on the card itself opens a new tab too. */
  grid.querySelectorAll(".post-card").forEach(card => {
    const openNew = () => openDetailInNewTab(Number(card.dataset.id));
    card.addEventListener("click", openNew);
    card.addEventListener("keydown", e => {
      if (e.target !== card) return; // a button inside the card handles its own keys
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openNew(); }
    });
  });
  grid.querySelectorAll("[data-open-here]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    openDetail(Number(b.dataset.openHere));
  }));
  grid.querySelectorAll("[data-del-note]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.delNote));
    if (row) softDeleteRow(row);
  }));
}

/* ---------------- note detail view (deep-linkable: #note-<id>) ---------------- */
function detailUrl(id) {
  return location.origin + location.pathname + "#note-" + id;
}
function openDetail(id, opts) {
  opts = opts || {};
  const row = allPosts.find(x => Number(x.id) === id);
  if (!row || isTombstoneRow(row)) {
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
    b.addEventListener("click", () => openDetail(Number(b.dataset.viewVersion))));
  $("detailStatus").textContent = "";
  bindDetailImages();
}
function hideDetailOnly() {
  $("detailView").hidden = true;
  currentDetailId = null;
  currentDetailRow = null;
}
function closeDetail() {
  if ($("detailView").hidden) return;
  hideDetailOnly();
  if ((location.hash || "").match(/^#note-/)) location.hash = "blog";
}

/* Deep links: #note-<id> opens that note; #map-<id> opens that map in the
   builder; any other hash closes the detail view. A fresh tab opened on a
   #note- or #map- link loads straight into that item (routeFromHash runs
   after the first vault sync). */
function routeFromHash() {
  const hash = location.hash || "";
  const m = hash.match(/^#note-(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (currentDetailId === id && !$("detailView").hidden) return;
    if (!openDetail(id, { fromHash: true })) logActivity("[!] link target #note-" + id + " not found in the vault");
    return;
  }
  const mm = hash.match(/^#map-(\d+)$/);
  if (mm) {
    const id = Number(mm[1]);
    const row = allPosts.find(x => Number(x.id) === id);
    if (row && isMapRow(row)) {
      if (!$("detailView").hidden) hideDetailOnly();
      openMap(row);
      $("maps").scrollIntoView({ behavior: "smooth" });
    } else {
      logActivity("[!] link target #map-" + id + " not found in the vault");
    }
    return;
  }
  if (!$("detailView").hidden) hideDetailOnly();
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
  const deleted = latestDeleted();
  $("trashEmpty").hidden = deleted.length !== 0;
  $("trashList").innerHTML = deleted.map(row => {
    let deletedAt = row.created_at;
    try { deletedAt = JSON.parse(row.content || "").deletedAt || row.created_at; } catch (e) { /* keep created_at */ }
    const kind = row.category === MAP_CATEGORY ? "Map" : row.category === IMAGE_CATEGORY ? "Image" : "Note";
    return '<div class="trash-item"><div><strong>' + esc(row.title || "Untitled") + '</strong> <span class="chip">' + esc(row.category || "General") + "</span>" +
      '<div class="trash-meta">' + kind + " &bull; deleted " + esc(fmtDate(deletedAt)) + " " + esc(fmtTime(deletedAt)) + "</div></div>" +
      '<div class="actions"><button type="button" class="btn secondary small" data-restore="' + esc(row.id) + '">&#8618; Restore</button></div></div>';
  }).join("");
  $("trashList").querySelectorAll("[data-restore]").forEach(b => b.addEventListener("click", () => {
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.restore));
    if (row) restoreRow(row);
  }));
}

/* Category tabs + the original category grid both filter posts. */
function buildCategoryUI() {
  const tabs = $("categoryTabs");
  const all = ["All"].concat(CATEGORIES);
  tabs.innerHTML = all.map(c =>
    '<button type="button" class="tab' + (c === activeCategory ? " active" : "") + '" data-cat="' + esc(c) + '">' + esc(c) + "</button>"
  ).join("");
  tabs.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setCategory(b.dataset.cat)));

  const grid = $("categoryGrid");
  grid.innerHTML = CATEGORIES.map(c =>
    '<div data-cat="' + esc(c) + '" class="' + (c === activeCategory ? "active" : "") + '">' + esc(c) + "</div>"
  ).join("");
  grid.querySelectorAll("div").forEach(d => d.addEventListener("click", () => setCategory(d.dataset.cat)));

  const fillSelect = sel => {
    sel.innerHTML = CATEGORIES.map(c => '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
  };
  fillSelect($("postCategory"));
  fillSelect($("qcCategory"));
  fillSelect($("taskCategory"));
  const tf = $("taskFilterCategory");
  tf.innerHTML = '<option value="all">All categories</option>' +
    CATEGORIES.map(c => '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
}
function setCategory(c) {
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
  const drafts = loadDrafts();
  $("draftsEmpty").hidden = drafts.length !== 0;
  $("draftsList").innerHTML = drafts.map(d =>
    '<li><span><strong>' + esc(d.title || "Untitled draft") + '</strong> &bull; ' + esc(d.category || "General") +
    ' &bull; ' + esc(fmtDate(d.savedAt)) + '</span>' +
    '<span class="actions">' +
    '<button type="button" class="link-btn" data-resume="' + esc(d.id) + '">Resume</button>' +
    '<button type="button" class="link-btn danger" data-del-draft="' + esc(d.id) + '">Delete</button>' +
    "</span></li>"
  ).join("");
  $("draftsList").querySelectorAll("[data-resume]").forEach(b => b.addEventListener("click", () => {
    const d = loadDrafts().find(x => x.id === b.dataset.resume);
    if (!d) return;
    exitEditMode();
    $("postTitle").value = d.title || ""; $("postCategory").value = d.category || "General";
    $("postBody").value = d.body || "";
    $("postStatus").textContent = "Draft loaded — edit and publish when ready.";
    $("write").scrollIntoView({ behavior: "smooth" });
  }));
  $("draftsList").querySelectorAll("[data-del-draft]").forEach(b => b.addEventListener("click", () => {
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
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}

function enterEditMode(row) {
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
  $("postTitle").value = ""; $("postBody").value = "";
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
  setCategory(category);
  if (newId) openDetail(newId);
  else $("blog").scrollIntoView({ behavior: "smooth" });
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
  $("lightboxImg").src = src;
  $("lightboxImg").alt = alt || "";
  $("lightboxCaption").textContent = alt || "";
  $("imgLightbox").hidden = false;
}
function closeLightbox() {
  $("imgLightbox").hidden = true;
  $("lightboxImg").src = "";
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
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}
function renderImagesList() {
  const images = latestImages();
  $("imagesEmpty").hidden = images.length !== 0;
  $("imagesGrid").innerHTML = images.map(row => {
    const img = firstImageIn(row.content);
    const versions = versionsOf(row).length;
    return '<article class="image-card" data-id="' + esc(row.id) + '">' +
      (img
        ? '<img src="' + esc(img.src) + '" alt="' + esc(row.title || "Image") + '" loading="lazy" data-img-open="' + esc(row.id) + '" />'
        : '<div class="image-missing">[!] image could not be read</div>') +
      "<h3>" + esc(row.title || "Untitled image") + "</h3>" +
      '<p>' + esc(fmtDate(row.created_at)) + (versions > 1 ? " &bull; v" + versions : "") + "</p>" +
      '<div class="actions">' +
      '<button type="button" class="link-btn" data-img-view="' + esc(row.id) + '">View</button>' +
      '<button type="button" class="link-btn" data-img-tab="' + esc(row.id) + '">&#8599; New tab</button>' +
      '<button type="button" class="link-btn" data-img-md="' + esc(row.id) + '">Copy Markdown</button>' +
      '<button type="button" class="link-btn danger" data-img-del="' + esc(row.id) + '">Delete</button>' +
      "</div></article>";
  }).join("");
  const openInLightbox = id => {
    const row = allPosts.find(x => Number(x.id) === Number(id));
    const img = row && firstImageIn(row.content);
    if (img) openLightbox(img.src, row.title || img.alt || "");
  };
  $("imagesGrid").querySelectorAll("[data-img-open]").forEach(el =>
    el.addEventListener("click", () => openInLightbox(el.dataset.imgOpen)));
  $("imagesGrid").querySelectorAll("[data-img-view]").forEach(b =>
    b.addEventListener("click", () => openInLightbox(b.dataset.imgView)));
  $("imagesGrid").querySelectorAll("[data-img-tab]").forEach(b =>
    b.addEventListener("click", () => openDetailInNewTab(Number(b.dataset.imgTab))));
  $("imagesGrid").querySelectorAll("[data-img-md]").forEach(b => b.addEventListener("click", async () => {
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
  $("imagesGrid").querySelectorAll("[data-img-del]").forEach(b => b.addEventListener("click", () => {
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
  $("images").scrollIntoView({ behavior: "smooth" });
}

/* ---------------- quick private note (original behaviour) ---------------- */
async function saveNote() {
  const noteInput = $("noteInput");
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

/* ---------------- tasks (localStorage only) ---------------- */
function loadTasks() {
  try { return JSON.parse(localStorage.getItem(TASKS_KEY) || "[]"); } catch (e) { return []; }
}
function persistTasks() { localStorage.setItem(TASKS_KEY, JSON.stringify(tasks)); }

function priorityRank(p) { return p === "High" ? 0 : p === "Medium" ? 1 : 2; }
function isOverdue(t) {
  if (!t.due || t.status === "done") return false;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return new Date(t.due + "T00:00:00") < today;
}
function nextUpTask() {
  const open = tasks.filter(t => t.status !== "done");
  open.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) ||
    (a.due || "9999").localeCompare(b.due || "9999") ||
    new Date(a.createdAt) - new Date(b.createdAt));
  return open[0] || null;
}

function renderTasks() {
  const q = ($("taskSearch").value || "").toLowerCase();
  const cat = $("taskFilterCategory").value;
  const st = $("taskFilterStatus").value;
  const match = t => {
    if (cat !== "all" && (t.category || "General") !== cat) return false;
    if (st !== "all" && t.status !== st) return false;
    if (q && !((t.title || "") + " " + (t.notes || "")).toLowerCase().includes(q)) return false;
    return true;
  };
  const cols = { todo: $("boardTodo"), in_progress: $("boardInProgress"), done: $("boardDone") };
  const counts = { todo: 0, in_progress: 0, done: 0 };
  Object.values(cols).forEach(ul => { ul.innerHTML = ""; });
  tasks.filter(match).forEach(t => {
    counts[t.status] = (counts[t.status] || 0) + 1;
    const li = document.createElement("li");
    li.className = "task-item priority-" + esc(t.priority) + (t.status === "done" ? " done-task" : "");
    li.innerHTML =
      '<div class="task-title">' + esc(t.title) + "</div>" +
      (t.notes ? '<div class="task-notes">' + esc(t.notes) + "</div>" : "") +
      '<div class="task-meta"><span class="pill pill-' + esc(t.priority) + '">' + esc(t.priority) + "</span>" +
      "<span>" + esc(t.category || "General") + "</span>" +
      (t.due ? "<span>Due " + esc(fmtDate(t.due)) + "</span>" : "") +
      (isOverdue(t) ? '<span class="pill pill-overdue">Overdue</span>' : "") +
      "</div>" +
      '<div class="actions">' +
      (t.status !== "done" ? '<button type="button" class="link-btn" data-act="done">Check off</button>' : "") +
      (t.status === "todo" ? '<button type="button" class="link-btn" data-act="start">Start</button>' : "") +
      (t.status === "in_progress" ? '<button type="button" class="link-btn" data-act="back">Back to To do</button>' : "") +
      (t.status === "done" ? '<button type="button" class="link-btn" data-act="reopen">Reopen</button>' : "") +
      '<button type="button" class="link-btn" data-act="post">Turn into post draft</button>' +
      '<button type="button" class="link-btn danger" data-act="delete">Delete</button>' +
      "</div>";
    li.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", () => taskAction(t.id, b.dataset.act)));
    cols[t.status].appendChild(li);
  });
  $("countTodo").textContent = counts.todo;
  $("countInProgress").textContent = counts.in_progress;
  $("countDone").textContent = counts.done;

  const next = nextUpTask();
  $("nextUp").hidden = !next;
  $("tasksAllDone").hidden = !!next;
  if (next) {
    $("nextUpTitle").textContent = next.title;
    $("nextUpMeta").textContent = next.priority + " priority \u2022 " + (next.category || "General") +
      (next.due ? " \u2022 Due " + fmtDate(next.due) : "") + (isOverdue(next) ? " \u2022 Overdue" : "");
    $("heroNextTask").textContent = "Next up: " + next.title + " (" + next.priority + ")";
  } else {
    $("heroNextTask").textContent = "No open tasks \u2014 you are all caught up.";
  }
  updateStats();
}

function taskAction(id, act) {
  const t = tasks.find(x => x.id === id);
  if (!t) return;
  if (act === "done") t.status = "done";
  else if (act === "start") t.status = "in_progress";
  else if (act === "back") t.status = "todo";
  else if (act === "reopen") t.status = "todo";
  else if (act === "delete") {
    if (!confirm("Delete this task?")) return;
    tasks = tasks.filter(x => x.id !== id);
    persistTasks(); renderTasks(); logActivity("[-] task deleted: " + t.title); return;
  } else if (act === "post") {
    exitEditMode();
    $("postTitle").value = t.title;
    $("postCategory").value = t.category || "General";
    $("postBody").value = (t.notes ? t.notes + "\n\n" : "") + "# " + t.title + "\n";
    setPostStatus("Task turned into a post draft — edit it, then Save Draft or Publish.");
    $("write").scrollIntoView({ behavior: "smooth" });
    logActivity("[>] task turned into post draft: " + t.title);
    return;
  }
  persistTasks(); renderTasks();
  logActivity("[>] task updated: " + t.title + " → " + t.status);
}

function addTask(e) {
  e.preventDefault();
  const title = $("taskTitle").value.trim();
  if (!title) return;
  tasks.unshift({
    id: "t" + Date.now(),
    title: title,
    notes: $("taskNotes").value.trim(),
    category: $("taskCategory").value,
    priority: $("taskPriority").value,
    due: $("taskDue").value || "",
    status: "todo",
    createdAt: new Date().toISOString()
  });
  persistTasks();
  e.target.reset();
  $("taskPriority").value = "Medium";
  renderTasks();
  logActivity("[+] task added: " + title);
}

function updateStats() {
  const notes = latestNotes();
  const maps = latestMaps();
  $("statPosts").textContent = notes.length;
  $("statMaps").textContent = maps.length;
  $("statImages").textContent = latestImages().length;
  $("statTasks").textContent = tasks.filter(t => t.status !== "done").length;
  $("statDrafts").textContent = loadDrafts().length;
  const perCat = {};
  notes.forEach(p => { const c = p.category || "General"; perCat[c] = (perCat[c] || 0) + 1; });
  $("statCats").textContent = Object.keys(perCat).length;
  // Category breakdown pills on the dashboard (click = filter).
  const breakdown = $("catBreakdown");
  breakdown.innerHTML = Object.keys(perCat).sort((a, b) => perCat[b] - perCat[a]).map(c =>
    '<button type="button" class="cat-pill" data-cat="' + esc(c) + '">' + esc(c) + ' <b>' + perCat[c] + '</b></button>'
  ).join("");
  breakdown.querySelectorAll(".cat-pill").forEach(b => b.addEventListener("click", () => {
    setCategory(b.dataset.cat);
    $("blog").scrollIntoView({ behavior: "smooth" });
  }));
  // Per-category counts on the three dashboard cards.
  document.querySelectorAll("[data-cat-count]").forEach(el => {
    el.textContent = perCat[el.dataset.catCount] || 0;
  });
}

/* ---------------- hero typing + matrix rain ---------------- */
const HERO_LINES = [
  "root@vinay-vault:~# ./learn --forever",
  "Personal Cybersecurity & Networking Knowledge Hub",
  "Palo Alto // NAC // SOC // Cloud Security"
];
function startTyping() {
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    $("typedTitle").textContent = HERO_LINES[1];
    return;
  }
  const el = $("typedTitle");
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
const PALETTE_COMMANDS = [
  { tag: "go", label: "Go to Dashboard", run: () => scrollToId("dashboard") },
  { tag: "go", label: "Go to Knowledge Base", run: () => scrollToId("blog") },
  { tag: "go", label: "Go to Network Maps", run: () => scrollToId("maps") },
  { tag: "go", label: "Go to Images", run: () => scrollToId("images") },
  { tag: "go", label: "Go to Trash", run: () => scrollToId("trash") },
  { tag: "go", label: "Go to Write a Post", run: () => scrollToId("write") },
  { tag: "go", label: "Go to Tasks", run: () => scrollToId("tasks") },
  { tag: "go", label: "Go to Cyber Lab", run: () => scrollToId("lab") },
  { tag: "go", label: "Go to Portfolio", run: () => scrollToId("portfolio") },
  { tag: "new", label: "New Intel — capture a concept to the vault", run: () => { scrollToId("quick-capture"); setTimeout(() => $("qcTitle").focus(), 400); } },
  { tag: "new", label: "New Task", run: () => { scrollToId("tasks"); setTimeout(() => $("taskTitle").focus(), 400); } },
  { tag: "new", label: "New Draft (long-form editor)", run: () => { scrollToId("write"); setTimeout(() => $("postTitle").focus(), 400); } },
  { tag: "new", label: "New Network Map", run: () => { newMap(); scrollToId("maps"); } },
  { tag: "new", label: "New Image — upload a lab photo", run: () => { scrollToId("images"); setTimeout(() => $("imgTitle").focus(), 400); } },
  { tag: "export", label: "Export all notes as JSON", run: exportNotesJSON },
  { tag: "export", label: "Export all notes as Markdown", run: exportNotesMD },
  { tag: "filter", label: "Show all notes", run: () => { setCategory("All"); scrollToId("blog"); } }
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
  const noteItems = latestNotes()
    .filter(matchesText)
    .slice(0, 8)
    .map(p => ({ tag: "note", label: (p.title || "Untitled") + " — " + (p.category || "General"), run: () => { setCategory("All"); openDetail(Number(p.id)); } }));
  const mapItems = latestMaps()
    .filter(m => !q || (m.title || "").toLowerCase().includes(q))
    .slice(0, 4)
    .map(m => ({ tag: "map", label: (m.title || "Untitled map") + " — Network Map", run: () => { openMap(m); scrollToId("maps"); } }));
  const imageItems = latestImages()
    .filter(m => !q || (m.title || "").toLowerCase().includes(q))
    .slice(0, 4)
    .map(m => ({ tag: "image", label: (m.title || "Untitled image") + " — Image", run: () => { setCategory("All"); openDetail(Number(m.id)); } }));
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
    } else if (e.key === "Escape" && !$("imgLightbox").hidden) {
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

/* ---------------- NETWORK MAPS ----------------
   Topology builder on an SVG canvas. A map is stored as ONE Supabase note:
   category "Network Maps", content = JSON
   {"__vinayVaultMap": true, "name": ..., "nodes": [{id,type,x,y,name}],
    "links": [{id,from,to,label}]}
   Saving an edited map inserts a new row — the same version rule as notes
   (see header comment). Maps never appear in the Knowledge Base grid.
   Interaction is tap-first so it works on a phone: tap a device to select
   it, tap "Add device" to place one, switch to Connect and tap two devices
   to link them. Dragging to move works with mouse and touch (pointer events). */
const MAP_DEVICE_TYPES = [
  { type: "Switch", glyph: "SW", color: "#00ff41" },
  { type: "Router", glyph: "RT", color: "#00e5ff" },
  { type: "Firewall", glyph: "FW", color: "#ff3b5c" },
  { type: "Server", glyph: "SV", color: "#ffb000" },
  { type: "Access Point", glyph: "AP", color: "#7dffa0" },
  { type: "Cloud", glyph: "CL", color: "#00e5ff" },
  { type: "Workstation", glyph: "WS", color: "#d6ffd9" },
  { type: "Storage", glyph: "ST", color: "#ffb000" },
  { type: "Other", glyph: "??", color: "#8fbf96" }
];
function deviceStyle(type) {
  const found = MAP_DEVICE_TYPES.find(d => d.type === type);
  return found || MAP_DEVICE_TYPES[MAP_DEVICE_TYPES.length - 1];
}
let currentMap = { name: "", nodes: [], links: [] };
let mapMode = "select"; // "select" | "connect"
let mapSelected = null; // {kind: "node"|"link", id} or null
let mapPendingFrom = null;
let editingMapRowId = null;
let mapDrag = null;

function parseMapRow(row) {
  try {
    const o = JSON.parse(row.content || "");
    if (!o || o.__vinayVaultMap !== true) return null;
    return { name: o.name || row.title || "Untitled map", nodes: Array.isArray(o.nodes) ? o.nodes : [], links: Array.isArray(o.links) ? o.links : [] };
  } catch (e) { return null; }
}
function setMapStatus(msg, isError) {
  const el = $("mapStatus");
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}
function mapNodeById(id) { return currentMap.nodes.find(n => n.id === id); }

function renderMap() {
  const linksLayer = $("mapLinksLayer");
  const nodesLayer = $("mapNodesLayer");
  // Links first (under the nodes).
  linksLayer.innerHTML = currentMap.links.map(l => {
    const a = mapNodeById(l.from), b = mapNodeById(l.to);
    if (!a || !b) return "";
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const sel = mapSelected && mapSelected.kind === "link" && mapSelected.id === l.id;
    return '<g class="map-link' + (sel ? " selected" : "") + '" data-link-id="' + esc(l.id) + '">' +
      '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="' + (sel ? "#00ff41" : "#2f5c39") + '" stroke-width="' + (sel ? 3 : 2) + '" />' +
      '<text class="map-link-label" x="' + mx + '" y="' + (my - 6) + '" fill="#00e5ff" font-size="12" font-family="monospace" text-anchor="middle" paint-order="stroke" stroke="#020503" stroke-width="4">' + esc(l.label || "") + "</text>" +
      "</g>";
  }).join("");
  nodesLayer.innerHTML = currentMap.nodes.map(n => {
    const st = deviceStyle(n.type);
    const sel = mapSelected && mapSelected.kind === "node" && mapSelected.id === n.id;
    const pending = mapPendingFrom === n.id;
    return '<g class="map-node' + (sel ? " selected" : "") + (pending ? " pending" : "") + '" data-node-id="' + esc(n.id) + '" transform="translate(' + n.x + "," + n.y + ')">' +
      '<rect x="-55" y="-28" width="110" height="56" rx="10" fill="#081009" stroke="' + st.color + '" stroke-width="' + (sel || pending ? 3 : 2) + '"' + (pending ? ' stroke-dasharray="6 4"' : "") + " />" +
      '<text y="-4" fill="' + st.color + '" font-size="16" font-weight="800" font-family="monospace" text-anchor="middle">' + esc(st.glyph) + "</text>" +
      '<text y="16" fill="#d6ffd9" font-size="11" font-family="monospace" text-anchor="middle">' + esc(n.name || n.type) + "</text>" +
      "</g>";
  }).join("");
  renderMapInspector();
}
function renderMapInspector() {
  const box = $("mapInspector");
  if (!mapSelected) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  if (mapSelected.kind === "node") {
    const n = mapNodeById(mapSelected.id);
    if (!n) { box.hidden = true; return; }
    box.innerHTML =
      '<p class="inspector-title">// SELECTED DEVICE — ' + esc(n.type) + "</p>" +
      '<label>Device name <input type="text" id="mapNodeName" value="' + esc(n.name || "") + '" maxlength="60" /></label>' +
      '<p class="hint">Drag the device on the canvas to move it. Rename it here — the name updates as you type.</p>' +
      '<button type="button" class="btn ghost small danger-btn" id="mapDeleteNodeBtn">Delete device</button>';
    $("mapNodeName").addEventListener("input", e => { n.name = e.target.value; renderMapNodesOnly(); });
    $("mapDeleteNodeBtn").addEventListener("click", () => deleteSelectedMapItem());
  } else {
    const l = currentMap.links.find(x => x.id === mapSelected.id);
    if (!l) { box.hidden = true; return; }
    const a = mapNodeById(l.from), b = mapNodeById(l.to);
    box.innerHTML =
      '<p class="inspector-title">// SELECTED LINK</p>' +
      '<p class="hint">' + esc(a ? (a.name || a.type) : "?") + " &harr; " + esc(b ? (b.name || b.type) : "?") + "</p>" +
      '<label>Link label <input type="text" id="mapLinkLabelEdit" value="' + esc(l.label || "") + '" maxlength="40" /></label>' +
      '<button type="button" class="btn ghost small danger-btn" id="mapDeleteLinkBtn">Delete link</button>';
    $("mapLinkLabelEdit").addEventListener("input", e => { l.label = e.target.value; renderMap(); });
  }
}
/* Re-render only node labels while typing a device name (keeps focus in the input). */
function renderMapNodesOnly() {
  const nodesLayer = $("mapNodesLayer");
  currentMap.nodes.forEach(n => {
    const g = nodesLayer.querySelector('[data-node-id="' + CSS.escape(n.id) + '"]');
    if (!g) return;
    const texts = g.querySelectorAll("text");
    if (texts[1]) texts[1].textContent = n.name || n.type;
  });
}
function selectMapItem(kind, id) {
  mapSelected = kind ? { kind: kind, id: id } : null;
  if (kind) mapPendingFrom = null;
  renderMap();
}
function deleteSelectedMapItem() {
  if (!mapSelected) return;
  if (mapSelected.kind === "node") {
    const n = mapNodeById(mapSelected.id);
    currentMap.links = currentMap.links.filter(l => l.from !== mapSelected.id && l.to !== mapSelected.id);
    currentMap.nodes = currentMap.nodes.filter(x => x.id !== mapSelected.id);
    setMapStatus("[-] Device removed: " + (n ? (n.name || n.type) : "") + " (its links went too). Save the map to keep this change.");
    logActivity("[-] map device removed");
  } else {
    currentMap.links = currentMap.links.filter(l => l.id !== mapSelected.id);
    setMapStatus("[-] Link removed. Save the map to keep this change.");
    logActivity("[-] map link removed");
  }
  mapSelected = null;
  renderMap();
}
function addMapDevice() {
  const type = $("mapDeviceType").value;
  const st = deviceStyle(type);
  const count = currentMap.nodes.filter(n => n.type === type).length + 1;
  const node = {
    id: "n" + Date.now() + Math.floor(Math.random() * 999),
    type: type,
    name: st.glyph + "-" + String(count).padStart(2, "0"),
    x: 450 + ((currentMap.nodes.length % 5) - 2) * 60,
    y: 110 + Math.floor(currentMap.nodes.length / 5) * 100
  };
  currentMap.nodes.push(node);
  selectMapItem("node", node.id);
  renderMap();
  setMapStatus("[+] " + type + " added as \"" + node.name + "\" — rename it in the panel below the canvas, drag it into place.");
  logActivity("[+] map device added: " + type);
}
function setMapMode(mode) {
  mapMode = mode;
  mapPendingFrom = null;
  $("mapModeSelectBtn").classList.toggle("mode-active", mode === "select");
  $("mapModeConnectBtn").classList.toggle("mode-active", mode === "connect");
  $("mapModeSelectBtn").setAttribute("aria-pressed", mode === "select" ? "true" : "false");
  $("mapModeConnectBtn").setAttribute("aria-pressed", mode === "connect" ? "true" : "false");
  $("mapHint").textContent = mode === "connect"
    ? "CONNECT mode: tap one device, then tap a second device to link them. The link uses the label in the box above."
    : "Tap a device to select it. Drag it to move it. Switch to Connect and tap two devices to link them.";
  renderMap();
}
function connectTap(id) {
  if (!mapPendingFrom) {
    mapPendingFrom = id;
    renderMap();
    setMapStatus("Connect: first device selected — tap a second device to link them.");
    return;
  }
  if (mapPendingFrom === id) { mapPendingFrom = null; renderMap(); return; }
  const exists = currentMap.links.some(l =>
    (l.from === mapPendingFrom && l.to === id) || (l.from === id && l.to === mapPendingFrom));
  if (exists) {
    setMapStatus("[!] Those two devices are already linked.");
    mapPendingFrom = null; renderMap(); return;
  }
  const label = (($("mapLinkLabel").value || "1G").trim()) || "1G";
  currentMap.links.push({ id: "l" + Date.now() + Math.floor(Math.random() * 999), from: mapPendingFrom, to: id, label: label });
  mapPendingFrom = null;
  renderMap();
  setMapStatus("[+] Link created: " + label + ". Save the map to keep it.");
  logActivity("[+] map link added: " + label);
}
function mapSvgPoint(e) {
  const svg = $("mapCanvas");
  const pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}
function initMapCanvas() {
  const svg = $("mapCanvas");
  svg.addEventListener("pointerdown", e => {
    const nodeEl = e.target && e.target.closest ? e.target.closest("[data-node-id]") : null;
    const linkEl = !nodeEl && e.target && e.target.closest ? e.target.closest("[data-link-id]") : null;
    if (mapMode === "connect") {
      if (nodeEl) connectTap(nodeEl.dataset.nodeId);
      else { mapPendingFrom = null; renderMap(); }
      return;
    }
    if (nodeEl) {
      const node = mapNodeById(nodeEl.dataset.nodeId);
      if (!node) return;
      const p = mapSvgPoint(e);
      mapDrag = { id: node.id, dx: node.x - p.x, dy: node.y - p.y, moved: false, startX: p.x, startY: p.y };
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* pointer capture is best-effort */ }
      e.preventDefault();
    } else if (linkEl) {
      selectMapItem("link", linkEl.dataset.linkId);
    } else {
      selectMapItem(null);
    }
  });
  svg.addEventListener("pointermove", e => {
    if (!mapDrag) return;
    const p = mapSvgPoint(e);
    const node = mapNodeById(mapDrag.id);
    if (!node) return;
    if (Math.abs(p.x - mapDrag.startX) > 5 || Math.abs(p.y - mapDrag.startY) > 5) mapDrag.moved = true;
    node.x = Math.round(Math.max(60, Math.min(840, p.x + mapDrag.dx)));
    node.y = Math.round(Math.max(32, Math.min(488, p.y + mapDrag.dy)));
    renderMap();
  });
  const endDrag = () => {
    if (!mapDrag) return;
    const d = mapDrag; mapDrag = null;
    if (!d.moved) selectMapItem("node", d.id);
  };
  svg.addEventListener("pointerup", endDrag);
  svg.addEventListener("pointercancel", () => { mapDrag = null; });
}
function newMap() {
  currentMap = { name: "", nodes: [], links: [] };
  editingMapRowId = null;
  mapSelected = null;
  mapPendingFrom = null;
  $("mapName").value = "";
  setMapStatus("");
  renderMap();
  logActivity("[>] new blank map started");
}
function openMap(row) {
  const parsed = parseMapRow(row);
  if (!parsed) { setMapStatus("[!] That map row could not be read.", true); return; }
  currentMap = { name: parsed.name, nodes: parsed.nodes, links: parsed.links };
  editingMapRowId = Number(row.id);
  mapSelected = null;
  mapPendingFrom = null;
  $("mapName").value = parsed.name;
  const versions = mapVersionsOf(row).length;
  setMapStatus("Opened \"" + parsed.name + "\"" + (versions > 1 ? " — v" + versions + " (latest). Saving creates a new version." : ".") + " Edit it, then Save map.");
  renderMap();
  logActivity("[>] opened map: " + parsed.name);
}
async function saveMap() {
  const name = (($("mapName").value || "").trim()) || "Untitled map";
  $("mapName").value = name;
  const payload = { __vinayVaultMap: true, name: name, nodes: currentMap.nodes, links: currentMap.links };
  const content = JSON.stringify(payload);
  if (!supabaseClient) { setMapStatus("[!] Supabase is not available — the map was not saved.", true); return; }
  setMapStatus("[...] saving map to vault...");
  const { data, error } = await insertNote(name, content, MAP_CATEGORY);
  if (error) {
    console.error(error);
    setMapStatus("[!] SAVE FAILED: " + (error.message || "check console / Supabase permissions.") + " — your map is still on screen.", true);
    logActivity("[!] map save failed — " + (error.message || "supabase error"));
    return;
  }
  if (data && data[0]) editingMapRowId = Number(data[0].id);
  await fetchPosts();
  setMapStatus("[+] Map \"" + name + "\" saved to the vault (Network Maps). Saving again later creates a new version — older versions stay in the vault.");
  logActivity("[+] map saved: \"" + name + "\"");
}
/* A map's own link: #map-<id> opens it in the builder, in any tab. */
function mapUrl(id) {
  return location.origin + location.pathname + "#map-" + id;
}
function openMapInNewTab(id) {
  if (!id) return;
  window.open(mapUrl(id), "_blank");
}
function renderMapsList() {
  const maps = latestMaps();
  $("mapsCount").textContent = maps.length ? "(" + maps.length + " saved)" : "";
  $("mapsEmpty").hidden = maps.length !== 0;
  $("mapsList").innerHTML = maps.map(row => {
    const parsed = parseMapRow(row);
    const nodes = parsed ? parsed.nodes.length : 0;
    const links = parsed ? parsed.links.length : 0;
    const versions = mapVersionsOf(row).length;
    return '<article class="map-card" data-id="' + esc(row.id) + '" tabindex="0" role="button" aria-label="Open map in a new tab: ' + esc(row.title || "Untitled map") + '">' +
      '<h3>' + esc(row.title || "Untitled map") + "</h3>" +
      '<p>' + nodes + " device" + (nodes === 1 ? "" : "s") + " &bull; " + links + " link" + (links === 1 ? "" : "s") +
      " &bull; " + esc(fmtDate(row.created_at)) + (versions > 1 ? " &bull; v" + versions : "") + "</p>" +
      '<div class="actions">' +
      '<button type="button" class="link-btn" data-open-map="' + esc(row.id) + '">Open / Edit</button>' +
      '<button type="button" class="link-btn" data-map-tab="' + esc(row.id) + '">&#8599; New tab</button>' +
      '<button type="button" class="link-btn" data-export-map="' + esc(row.id) + '">Export JSON</button>' +
      '<button type="button" class="link-btn danger" data-del-map="' + esc(row.id) + '">Delete</button>' +
      "</div></article>";
  }).join("");
  /* Primary click opens the map in a NEW browser tab; "Open / Edit" loads it
     into the builder on this page instead. Buttons stop propagation. */
  $("mapsList").querySelectorAll(".map-card").forEach(card => {
    const openNew = () => openMapInNewTab(Number(card.dataset.id));
    card.addEventListener("click", openNew);
    card.addEventListener("keydown", e => {
      if (e.target !== card) return; // a button inside the card handles its own keys
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openNew(); }
    });
  });
  $("mapsList").querySelectorAll("[data-open-map]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.openMap));
    if (row) { openMap(row); $("maps").scrollIntoView({ behavior: "smooth" }); }
  }));
  $("mapsList").querySelectorAll("[data-map-tab]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    openMapInNewTab(Number(b.dataset.mapTab));
  }));
  $("mapsList").querySelectorAll("[data-export-map]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.exportMap));
    if (!row) return;
    downloadFile("vinay-vault-map-" + (row.title || "map").replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".json",
      JSON.stringify(parseMapRow(row) || {}, null, 2), "application/json");
    logActivity("[+] exported map as JSON: " + (row.title || "Untitled map"));
  }));
  $("mapsList").querySelectorAll("[data-del-map]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.delMap));
    if (row) softDeleteRow(row);
  }));
}
function exportCurrentMapJSON() {
  const name = (($("mapName").value || "").trim()) || "Untitled map";
  const payload = { __vinayVaultMap: true, name: name, nodes: currentMap.nodes, links: currentMap.links };
  downloadFile("vinay-vault-map-" + name.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".json",
    JSON.stringify(payload, null, 2), "application/json");
  logActivity("[+] exported current map as JSON");
}
async function exportCurrentMapPNG() {
  try {
    const svg = $("mapCanvas");
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", "1800");
    clone.setAttribute("height", "1040");
    // Background rect, so the PNG is not transparent.
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("x", "0"); bg.setAttribute("y", "0");
    bg.setAttribute("width", "900"); bg.setAttribute("height", "520");
    bg.setAttribute("fill", "#020503");
    clone.insertBefore(bg, clone.firstChild);
    const xml = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("SVG could not be rasterised"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 1800; canvas.height = 1040;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#020503";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, 1800, 1040);
    URL.revokeObjectURL(url);
    const name = (($("mapName").value || "").trim()) || "Untitled map";
    await new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (!blob) { reject(new Error("PNG conversion failed")); return; }
        const a = document.createElement("a");
        const dl = URL.createObjectURL(blob);
        a.href = dl;
        a.download = "vinay-vault-map-" + name.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".png";
        document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(dl); a.remove(); }, 500);
        resolve();
      }, "image/png");
    });
    setMapStatus("[+] Map exported as PNG.");
    logActivity("[+] exported current map as PNG");
  } catch (err) {
    console.error(err);
    setMapStatus("[!] PNG export failed in this browser — JSON export still works.", true);
    logActivity("[!] map PNG export failed");
  }
}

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
const LOCK_SESSION_KEY = "vv_session_v1"; // per-tab unlock flag
const LOCK_REMEMBER_KEY = "vv_remember_v1"; // 30-day device token
const LOCK_ATTEMPTS_KEY = "vv_lock_attempts_v1";
const LOCK_PBKDF2_ITERATIONS = 100000;
const LOCK_MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30000;
const LOCK_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;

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

/* ---- QR encoder (offline, no dependencies) ----
   Byte mode, error-correction level M, versions 1-10, best of 8 masks
   by the spec penalty rules. Verified against independent decoders
   (OpenCV, zxing-cpp) for versions 1-10 including otpauth:// URLs;
   see README.md. */
/* ---- GF(256) tables, primitive polynomial 0x11D ---- */
const QR_EXP = new Uint8Array(512);
const QR_LOG = new Uint8Array(256);
(function qrInitGf() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    QR_EXP[i] = x;
    QR_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) QR_EXP[i] = QR_EXP[i - 255];
})();
function qrGfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return QR_EXP[QR_LOG[a] + QR_LOG[b]];
}
/* Reed-Solomon divisor polynomial of the given degree (Nayuki's algorithm). */
function qrRsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = qrGfMul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = qrGfMul(root, 0x02);
  }
  return result;
}
function qrRsRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift();
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= qrGfMul(coef, factor); });
  }
  return result;
}

/* ---- Version table, EC level M only ----
   Blocks are listed explicitly: some versions have two block groups of
   different lengths (e.g. V8: two 38-byte blocks + two 39-byte blocks).
   Totals cross-checked against the QR spec capacity table AND segno. */
const QR_VERSIONS = [
  null,
  { total: 26, ecc: 10, blocks: [16], align: [] },
  { total: 44, ecc: 16, blocks: [28], align: [6, 18] },
  { total: 70, ecc: 26, blocks: [44], align: [6, 22] },
  { total: 100, ecc: 18, blocks: [32, 32], align: [6, 26] },
  { total: 134, ecc: 24, blocks: [43, 43], align: [6, 30] },
  { total: 172, ecc: 16, blocks: [27, 27, 27, 27], align: [6, 34] },
  { total: 196, ecc: 18, blocks: [31, 31, 31, 31], align: [6, 22, 38] },
  { total: 242, ecc: 22, blocks: [38, 38, 39, 39], align: [6, 24, 42] },
  { total: 292, ecc: 22, blocks: [36, 36, 36, 37, 37], align: [6, 26, 46] },
  { total: 346, ecc: 26, blocks: [43, 43, 43, 43, 44], align: [6, 28, 50] },
];
function qrDataCodewords(v) {
  return QR_VERSIONS[v].blocks.reduce((a, b) => a + b, 0);
}
function qrCharCountBits(v) { return v < 10 ? 8 : 16; }

/* ---- Format info (15 bits): data = (ecLevelBits << 3) | mask; M = 0b00 ---- */
function qrFormatBits(mask) {
  const data = mask; // ec level M = 00
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
/* ---- Version info (18 bits), only for version >= 7 ---- */
function qrVersionBits(version) {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

/* ---- Main encoder: text -> { version, size, modules (rows of 0/1) } ---- */
function encodeQRMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  // Pick the smallest version that fits.
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    if (4 + qrCharCountBits(v) + bytes.length * 8 <= qrDataCodewords(v) * 8) { version = v; break; }
  }
  if (!version) throw new Error("QR: text too long for version 10, level M");
  const info = QR_VERSIONS[version];
  const dataLen = qrDataCodewords(version);

  // Build the data bit stream.
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  pushBits(0x4, 4); // byte mode
  pushBits(bytes.length, qrCharCountBits(version));
  for (const b of bytes) pushBits(b, 8);
  const capBits = dataLen * 8;
  const termLen = Math.min(4, capBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  // Pad bits to a byte boundary. Like the reference encoder (segno), add a
  // full zero byte when the stream is already byte-aligned after the
  // terminator: some decoders (notably OpenCV's) are sensitive to the pad
  // region, and this makes our stream byte-identical to segno's. If the
  // extra byte overflows the capacity it is dropped by the block split.
  const padBits = 8 - (bits.length % 8);
  for (let i = 0; i < padBits; i++) bits.push(0);
  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    dataBytes.push(b);
  }
  const padBytes = [0xec, 0x11];
  const padStart = dataBytes.length;
  for (let i = dataBytes.length; i < dataLen; i++) dataBytes.push(padBytes[(i - padStart) % 2]);
  if (dataBytes.length > dataLen) dataBytes.length = dataLen; // drop overflow pad byte

  // Split into blocks per the version's block-length list and interleave
  // data + ECC (zip order: first byte of each block, then second, ...).
  const blockLens = info.blocks;
  const blocks = [];
  let off = 0;
  for (const len of blockLens) {
    blocks.push(dataBytes.slice(off, off + len));
    off += len;
  }
  const divisor = qrRsDivisor(info.ecc);
  const eccBlocks = blocks.map(bl => qrRsRemainder(bl, divisor));
  const finalBytes = [];
  const maxDataLen = Math.max(...blocks.map(bl => bl.length));
  for (let i = 0; i < maxDataLen; i++)
    for (const bl of blocks) if (i < bl.length) finalBytes.push(bl[i]);
  for (let i = 0; i < info.ecc; i++)
    for (const bl of eccBlocks) finalBytes.push(bl[i]);

  // Draw the matrix.
  const size = 17 + 4 * version;
  const modules = Array.from({ length: size }, () => new Array(size).fill(-1));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFunc = (x, y, val) => { modules[y][x] = val ? 1 : 0; isFunc[y][x] = true; };
  const bitAt = (x, i) => ((x >>> i) & 1) !== 0;

  // Finder patterns + separators.
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunc(x, y, dist !== 2 && dist !== 4);
      }
    }
  };
  // Timing patterns FIRST: the finder patterns drawn next overwrite the
  // overlapping timing modules (col/row 6 inside the finder squares).
  for (let i = 0; i < size; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  // Alignment patterns.
  for (const a of info.align) {
    for (const b of info.align) {
      if ((a === 6 && b === 6) || (a === 6 && b === size - 7) || (a === size - 7 && b === 6)) continue;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          setFunc(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  // Format info cells [x, y, bitIndex]: written per mask trial below.
  // First copy (around the top-left finder), then second copy.
  const formatCells = [];
  for (let i = 0; i <= 5; i++) formatCells.push([8, i, i]);
  formatCells.push([8, 7, 6], [8, 8, 7], [7, 8, 8]);
  for (let i = 9; i < 15; i++) formatCells.push([14 - i, 8, i]);
  for (let i = 0; i < 8; i++) formatCells.push([size - 1 - i, 8, i]);
  for (let i = 8; i < 15; i++) formatCells.push([8, size - 15 + i, i]);
  for (const [x, y] of formatCells) isFunc[y][x] = true; // reserve; values set per mask
  setFunc(8, size - 8, 1); // dark module: column 8, row 4*version+9 (= size-8)
  // Version info for version >= 7.
  if (version >= 7) {
    const vb = qrVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = bitAt(vb, i);
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }
  // Data bits, zigzag from bottom-right, placed unmasked; the mask is
  // chosen by penalty score below (best of 8 masks, per the spec).
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunc[y][x] && bitIdx < finalBytes.length * 8) {
          modules[y][x] = bitAt(finalBytes[bitIdx >>> 3], 7 - (bitIdx & 7)) ? 1 : 0;
          bitIdx++;
        }
      }
    }
  }
  // Try all 8 masks, score each with the spec's penalty rules, keep the best.
  let bestModules = null, bestMask = 0, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const trial = modules.map(r => r.slice());
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (!isFunc[y][x] && qrMaskCondition(mask, x, y)) trial[y][x] ^= 1;
    const fmt = qrFormatBits(mask);
    for (const [x, y, bi] of formatCells) trial[y][x] = bitAt(fmt, bi) ? 1 : 0;
    const score = qrPenalty(trial);
    if (score < bestScore) { bestScore = score; bestMask = mask; bestModules = trial; }
  }
  return { version, size, mask: bestMask, modules: bestModules.map(r => r.map(v => (v === 1 ? 1 : 0))), finalBytes, dataBytes };
}
/* Mask conditions (ISO/IEC 18004 §7.8.2). x = column, y = row. */
function qrMaskCondition(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2 + (x * y) % 3) === 0;
    case 6: return (((x * y) % 2 + (x * y) % 3) % 2) === 0;
    case 7: return (((x + y) % 2 + (x * y) % 3) % 2) === 0;
  }
  return false;
}
/* Penalty score (ISO/IEC 18004 §7.8.3): runs >= 5 (N1), 2x2 blocks (N2),
   finder-like patterns (N3), dark-module proportion (N4). Lower is better. */
function qrPenalty(m) {
  const size = m.length;
  let score = 0;
  const pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let isRow = 0; isRow < 2; isRow++) {
    for (let i = 0; i < size; i++) {
      let runColor = -1, runLen = 0;
      const line = [];
      for (let j = 0; j < size; j++) {
        const v = isRow ? m[i][j] : m[j][i];
        line.push(v);
        if (v === runColor) runLen++;
        else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = v; runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
      for (let j = 0; j + 10 < size; j++) {
        let p1 = true, p2 = true;
        for (let k = 0; k < 11; k++) {
          if (line[j + k] !== pat1[k]) p1 = false;
          if (line[j + k] !== pat2[k]) p2 = false;
        }
        if (p1 || p2) score += 40;
      }
    }
  }
  for (let y = 0; y < size - 1; y++)
    for (let x = 0; x < size - 1; x++) {
      const v = m[y][x];
      if (v === m[y][x + 1] && v === m[y + 1][x] && v === m[y + 1][x + 1]) score += 3;
    }
  let dark = 0;
  for (const row of m) for (const v of row) dark += v;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  score += k * 10;
  return score;
}

/* ---- QR rendering (offline, uses the encoder above) ---- */
function drawQrToCanvas(canvas, text) {
  const m = encodeQRMatrix(text);
  const quiet = 4;
  const scale = 6;
  const total = m.size + quiet * 2;
  canvas.width = total * scale;
  canvas.height = total * scale;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000000";
  for (let y = 0; y < m.size; y++) {
    for (let x = 0; x < m.size; x++) {
      if (m.modules[y][x]) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    }
  }
}

/* ---------- lock state ---------- */
let appStarted = false;
let siteLocked = true;       // true until unlockSite() runs
let lockSecretBytes = null;  // decrypted TOTP secret, memory only, cleared on lock
let pendingSetup = null;     // { userId, password, secretBytes } during enrolment

function isSiteLocked() { return siteLocked; }

function loadLockConfig() {
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw);
    return cfg && cfg.v === 1 && cfg.userId && cfg.ct ? cfg : null;
  } catch (e) { return null; }
}
function saveLockConfig(cfg) { localStorage.setItem(LOCK_KEY, JSON.stringify(cfg)); }

function hasValidRemember() {
  try {
    const rem = JSON.parse(localStorage.getItem(LOCK_REMEMBER_KEY) || "null");
    return !!(rem && rem.token && rem.exp && Date.now() < rem.exp);
  } catch (e) { return false; }
}
function isSessionUnlocked() {
  try { return sessionStorage.getItem(LOCK_SESSION_KEY) === "1"; } catch (e) { return false; }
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
  try { sessionStorage.setItem(LOCK_SESSION_KEY, "1"); } catch (e) {}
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
  try { sessionStorage.removeItem(LOCK_SESSION_KEY); } catch (e) {}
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
    sessionStorage.removeItem(LOCK_SESSION_KEY);
  } catch (e) {}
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
function initLock() {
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

  // Remembered device or same-tab session: skip both steps.
  if (isSessionUnlocked() || hasValidRemember()) {
    siteLocked = false;
    hideLockOverlay();
    startApp();
    return;
  }

  const cfg = loadLockConfig();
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
   Deep links (#note-<id>, #map-<id>) are honoured because routeFromHash()
   runs after fetchPosts() here, exactly as before. */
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
  $("postSearch").addEventListener("input", e => { postQuery = e.target.value.trim().toLowerCase(); renderPosts(); });
  // Detail view
  $("detailBack").addEventListener("click", () => { closeDetail(); $("blog").scrollIntoView({ behavior: "smooth" }); });
  $("detailEditBtn").addEventListener("click", () => { if (currentDetailRow) enterEditMode(currentDetailRow); });
  $("viewLatestBtn").addEventListener("click", () => {
    if (!currentDetailRow) return;
    const latest = versionsOf(currentDetailRow)[0];
    if (latest) openDetail(Number(latest.id));
  });
  $("detailCopyLinkBtn").addEventListener("click", copyDetailLink);
  $("detailOpenTabBtn").addEventListener("click", () => openDetailInNewTab());
  $("detailCopyMdBtn").addEventListener("click", copyCurrentAsMarkdown);
  $("detailDeleteBtn").addEventListener("click", () => { if (currentDetailRow) softDeleteRow(currentDetailRow); });
  // Hash routing for deep links (#note-<id>)
  window.addEventListener("hashchange", routeFromHash);
  // Lightbox
  $("imgLightbox").addEventListener("click", e => { if (e.target === $("imgLightbox") || e.target.id === "lightboxClose" || e.target.id === "lightboxImg") closeLightbox(); });
  $("lightboxClose").addEventListener("click", closeLightbox);
  // Editor
  $("postForm").addEventListener("submit", publishPost);
  $("saveDraftBtn").addEventListener("click", saveDraft);
  $("cancelEditBtn").addEventListener("click", exitEditMode);
  $("clearEditorBtn").addEventListener("click", () => {
    exitEditMode();
    $("postTitle").value = ""; $("postBody").value = ""; setPostStatus("");
  });
  $("addSectionBtn").addEventListener("click", addSection);
  $("addImageBtn").addEventListener("click", () => { $("imagePanel").hidden = !$("imagePanel").hidden; $("linkPanel").hidden = true; });
  $("closeImgPanelBtn").addEventListener("click", () => { $("imagePanel").hidden = true; });
  $("insertImgUrlBtn").addEventListener("click", insertImageUrl);
  $("imgFileInput").addEventListener("change", e => { handleImageUpload(e.target.files && e.target.files[0]); });
  $("addLinkBtn").addEventListener("click", () => { $("linkPanel").hidden = !$("linkPanel").hidden; $("imagePanel").hidden = true; });
  $("closeLinkPanelBtn").addEventListener("click", () => { $("linkPanel").hidden = true; });
  $("insertLinkBtn").addEventListener("click", insertReferenceLink);
  // Quick capture
  $("quickCaptureForm").addEventListener("submit", quickCapture);
  $("qcDraftBtn").addEventListener("click", quickCaptureDraft);
  $("qcClearBtn").addEventListener("click", () => {
    $("qcTitle").value = ""; $("qcBody").value = ""; $("qcStatus").textContent = ""; $("qcStatus").classList.remove("error");
  });
  $("exportJsonBtn").addEventListener("click", exportNotesJSON);
  $("exportMdBtn").addEventListener("click", exportNotesMD);
  // Tasks
  $("taskForm").addEventListener("submit", addTask);
  ["taskSearch", "taskFilterCategory", "taskFilterStatus"].forEach(id =>
    $(id).addEventListener("input", renderTasks));
  // Images gallery
  $("imgFileUpload").addEventListener("change", e => { handleGalleryFile(e.target.files && e.target.files[0]); });
  $("imgUploadBtn").addEventListener("click", saveGalleryImage);
  // Network Maps
  $("mapAddDeviceBtn").addEventListener("click", addMapDevice);
  $("mapModeSelectBtn").addEventListener("click", () => setMapMode("select"));
  $("mapModeConnectBtn").addEventListener("click", () => setMapMode("connect"));
  $("mapDeleteSelectedBtn").addEventListener("click", deleteSelectedMapItem);
  $("mapNewBtn").addEventListener("click", newMap);
  $("mapSaveBtn").addEventListener("click", saveMap);
  $("mapExportJsonBtn").addEventListener("click", exportCurrentMapJSON);
  $("mapExportPngBtn").addEventListener("click", exportCurrentMapPNG);
  fetchPosts();
}
