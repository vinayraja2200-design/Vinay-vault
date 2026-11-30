/* Vinay Vault — HACKER EDITION script.
   Posts publish to Supabase table "notes" (title, content, category, created_at).
   Quick Capture + Publish both insert into that same table, so notes persist
   in the database for years and appear in the Knowledge Base immediately.
   Drafts and tasks live in localStorage on this device only — no tasks table
   exists in Supabase.
   Supabase URL + publishable key are reused exactly as in the original repo's script.js. */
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

const DRAFTS_KEY = "vv_drafts";
const TASKS_KEY = "vv_tasks";

let allPosts = [];      // published posts from Supabase
let activeCategory = "All";
let postQuery = "";
let tasks = loadTasks();
let currentReaderId = null;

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
function renderBody(text) {
  const lines = String(text || "").split("\n");
  let html = "", inList = false;
  const closeList = () => { if (inList) { html += "</ul>"; inList = false; } };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { closeList(); continue; }
    if (line.startsWith("## ")) { closeList(); html += "<h4>" + esc(line.slice(3)) + "</h4>"; }
    else if (line.startsWith("# ")) { closeList(); html += "<h4>" + esc(line.slice(2)) + "</h4>"; }
    else if (line.startsWith("- ") || line.startsWith("* ")) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += "<li>" + esc(line.slice(2)) + "</li>";
    } else {
      closeList();
      html += "<p>" + esc(line) + "</p>";
    }
  }
  closeList();
  return html || "<p>(Empty post)</p>";
}
/* Terminal-style activity log — last action, always visible on the dashboard. */
function logActivity(msg) {
  const el = $("activityLog");
  if (!el) return;
  el.textContent = "$ [" + fmtTime(new Date().toISOString()) + "] " + msg;
}

/* ---------------- posts (Supabase) ---------------- */
async function fetchPosts() {
  if (!supabaseClient) { $("postsError").hidden = false; return; }
  const { data, error } = await supabaseClient
    .from("notes").select("*").order("created_at", { ascending: false });
  if (error) { console.error(error); $("postsError").hidden = false; logActivity("[!] vault sync failed — " + (error.message || "supabase error")); return; }
  $("postsError").hidden = true;
  allPosts = Array.isArray(data) ? data : [];
  renderPosts();
  renderNotesList();
  updateStats();
  logActivity("[+] vault synced — " + allPosts.length + " note" + (allPosts.length === 1 ? "" : "s") + " loaded from Supabase");
}

function filteredPosts() {
  return allPosts.filter(p => {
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
  $("postsEmpty").hidden = list.length !== 0;
  $("vaultCount").textContent = list.length + " of " + allPosts.length + " notes shown" +
    (activeCategory !== "All" ? " — " + activeCategory : "") +
    (postQuery ? ' — matching "' + postQuery + '"' : "");
  grid.innerHTML = list.map(p => {
    const cat = esc(p.category || "General");
    return '<article class="post-card" data-id="' + esc(p.id) + '" tabindex="0" role="button" aria-label="Read post: ' + esc(p.title || "Untitled") + '">' +
      '<span class="chip">' + cat + '</span>' +
      '<h3>' + esc(p.title || "Untitled") + '</h3>' +
      '<p>' + esc(excerpt(p.content, 140)) + '</p>' +
      '<p class="post-meta">' + esc(fmtDate(p.created_at)) + ' &bull; ' + esc(readingTime(p.content)) + '</p>' +
      '</article>';
  }).join("");
  grid.querySelectorAll(".post-card").forEach(card => {
    const open = () => openReader(Number(card.dataset.id));
    card.addEventListener("click", open);
    card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  });
}

function openReader(id) {
  const p = allPosts.find(x => Number(x.id) === id);
  if (!p) return;
  currentReaderId = id;
  $("readerCategory").textContent = p.category || "General";
  $("readerDate").textContent = fmtDate(p.created_at);
  $("readerTime").textContent = readingTime(p.content);
  $("readerTitle").textContent = p.title || "Untitled";
  $("readerBody").innerHTML = renderBody(p.content);
  $("readerStatus").textContent = "";
  $("reader").hidden = false;
  $("reader").scrollIntoView({ behavior: "smooth", block: "start" });
  logActivity("[>] opened note: " + (p.title || "Untitled"));
}
function closeReader() { $("reader").hidden = true; currentReaderId = null; }

/* Markdown export for a single note (copy) and for the whole vault (download). */
function noteToMarkdown(p) {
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
  if (!allPosts.length) { logActivity("[!] export aborted — vault is empty"); return; }
  downloadFile("vinay-vault-notes.json", JSON.stringify(allPosts, null, 2), "application/json");
  logActivity("[+] exported " + allPosts.length + " notes as JSON");
}
function exportNotesMD() {
  if (!allPosts.length) { logActivity("[!] export aborted — vault is empty"); return; }
  downloadFile("vinay-vault-notes.md", allPosts.map(noteToMarkdown).join("\n---\n\n"), "text/markdown");
  logActivity("[+] exported " + allPosts.length + " notes as Markdown");
}
async function copyCurrentAsMarkdown() {
  const p = allPosts.find(x => Number(x.id) === currentReaderId);
  if (!p) return;
  const md = noteToMarkdown(p);
  try {
    await navigator.clipboard.writeText(md);
    $("readerStatus").textContent = "[+] copied as Markdown";
    logActivity("[+] copied note as Markdown: " + (p.title || "Untitled"));
  } catch (e) {
    // Clipboard API needs a secure context — fall back to a selectable prompt.
    const ta = document.createElement("textarea");
    ta.value = md; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); $("readerStatus").textContent = "[+] copied as Markdown"; }
    catch (err) { $("readerStatus").textContent = "Copy failed — select the note text manually."; $("readerStatus").classList.add("error"); }
    ta.remove();
  }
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
  closeReader();
  buildCategoryUI();
  renderPosts();
  logActivity("[>] filter: " + c);
}

/* ---------------- shared Supabase insert (quick capture + publish) ---------------- */
async function insertNote(title, body, category) {
  if (!supabaseClient) return { error: { message: "Supabase is not available" } };
  return await supabaseClient.from("notes").insert([{ title: title, content: body, category: category }]);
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

/* ---------------- editor: drafts + publish ---------------- */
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

async function publishPost(e) {
  if (e) e.preventDefault();
  const title = $("postTitle").value.trim();
  const body = $("postBody").value.trim();
  const category = $("postCategory").value;
  if (!title || !body) { setPostStatus("Title and body are both required to publish.", true); return; }
  if (!supabaseClient) { setPostStatus("Supabase is not available — the post was not published. Your draft is still safe.", true); return; }
  setPostStatus("Publishing to vault…");
  const { error } = await insertNote(title, body, category);
  if (error) {
    console.error(error);
    setPostStatus("Publish failed: " + (error.message || "check console / Supabase permissions.") + " Nothing was lost — save it as a draft and retry.", true);
    logActivity("[!] publish failed — " + (error.message || "supabase error"));
    return;
  }
  $("postTitle").value = ""; $("postBody").value = "";
  setPostStatus("[+] Published to the Knowledge Base.");
  logActivity("[+] published: \"" + title + "\" [" + category + "]");
  await fetchPosts();
  setCategory(category);
  $("blog").scrollIntoView({ behavior: "smooth" });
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
  list.innerHTML = allPosts.slice(0, 10).map(note =>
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
  $("statPosts").textContent = allPosts.length;
  $("statTasks").textContent = tasks.filter(t => t.status !== "done").length;
  $("statDrafts").textContent = loadDrafts().length;
  const perCat = {};
  allPosts.forEach(p => { const c = p.category || "General"; perCat[c] = (perCat[c] || 0) + 1; });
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
      ctx.fillStyle = "rgba(2, 5, 3, 0.14)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = "15px monospace";
      for (let i = 0; i < drops.length; i++) {
        const ch = chars[Math.floor(Math.random() * chars.length)];
        ctx.fillStyle = Math.random() > 0.975 ? "#7dffa0" : "#00c832";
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
  { tag: "go", label: "Go to Write a Post", run: () => scrollToId("write") },
  { tag: "go", label: "Go to Tasks", run: () => scrollToId("tasks") },
  { tag: "go", label: "Go to Cyber Lab", run: () => scrollToId("lab") },
  { tag: "go", label: "Go to Portfolio", run: () => scrollToId("portfolio") },
  { tag: "new", label: "New Intel — capture a concept to the vault", run: () => { scrollToId("quick-capture"); setTimeout(() => $("qcTitle").focus(), 400); } },
  { tag: "new", label: "New Task", run: () => { scrollToId("tasks"); setTimeout(() => $("taskTitle").focus(), 400); } },
  { tag: "new", label: "New Draft (long-form editor)", run: () => { scrollToId("write"); setTimeout(() => $("postTitle").focus(), 400); } },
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
  const noteItems = allPosts
    .filter(p => !q || (p.title + " " + (p.content || "") + " " + (p.category || "")).toLowerCase().includes(q))
    .slice(0, 8)
    .map(p => ({ tag: "note", label: (p.title || "Untitled") + " — " + (p.category || "General"), run: () => { setCategory("All"); openReader(Number(p.id)); } }));
  const cmdItems = PALETTE_COMMANDS.filter(c => !q || c.label.toLowerCase().includes(q) || c.tag.includes(q));
  return cmdItems.concat(noteItems);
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      $("paletteOverlay").hidden ? openPalette() : closePalette();
    } else if (e.key === "Escape" && !$("paletteOverlay").hidden) {
      closePalette();
    }
  });
}
function renderPaletteKeepSelection() {
  const q = $("paletteInput").value;
  const items = paletteItems;
  const list = $("paletteList");
  list.innerHTML = items.map((item, i) =>
    '<li data-i="' + i + '" class="' + (i === paletteSelected ? "selected" : "") + '"><span>' + esc(item.label) + '</span><span class="cmd-tag">' + esc(item.tag) + '</span></li>'
  ).join("");
  list.querySelectorAll("li[data-i]").forEach(li => li.addEventListener("click", () => {
    paletteSelected = Number(li.dataset.i);
    runPaletteSelection();
  }));
  void q;
}

/* ---------------- init ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  buildCategoryUI();
  renderDrafts();
  renderTasks();
  updateStats();
  startTyping();
  startMatrixRain();
  initPalette();
  $("postSearch").addEventListener("input", e => { postQuery = e.target.value.trim().toLowerCase(); renderPosts(); });
  $("readerBack").addEventListener("click", closeReader);
  $("postForm").addEventListener("submit", publishPost);
  $("saveDraftBtn").addEventListener("click", saveDraft);
  $("clearEditorBtn").addEventListener("click", () => {
    $("postTitle").value = ""; $("postBody").value = ""; setPostStatus("");
  });
  $("quickCaptureForm").addEventListener("submit", quickCapture);
  $("qcDraftBtn").addEventListener("click", quickCaptureDraft);
  $("qcClearBtn").addEventListener("click", () => {
    $("qcTitle").value = ""; $("qcBody").value = ""; $("qcStatus").textContent = ""; $("qcStatus").classList.remove("error");
  });
  $("exportJsonBtn").addEventListener("click", exportNotesJSON);
  $("exportMdBtn").addEventListener("click", exportNotesMD);
  $("copyMdBtn").addEventListener("click", copyCurrentAsMarkdown);
  $("taskForm").addEventListener("submit", addTask);
  ["taskSearch", "taskFilterCategory", "taskFilterStatus"].forEach(id =>
    $(id).addEventListener("input", renderTasks));
  fetchPosts();
});
