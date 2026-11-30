/* Vinay Vault — rebuilt script.
   Posts publish to Supabase table "notes" (title, content, category, created_at).
   Drafts and tasks live in localStorage on this device only — no tasks table exists in Supabase.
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
function excerpt(text, n) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n).trim() + "…" : t;
}
/* Render plain text sensibly: # / ## headings, - bullets, blank-line paragraphs. */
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

/* ---------------- posts (Supabase) ---------------- */
async function fetchPosts() {
  if (!supabaseClient) { $("postsError").hidden = false; return; }
  const { data, error } = await supabaseClient
    .from("notes").select("*").order("created_at", { ascending: false });
  if (error) { console.error(error); $("postsError").hidden = false; return; }
  $("postsError").hidden = true;
  allPosts = Array.isArray(data) ? data : [];
  renderPosts();
  renderNotesList();
  updateStats();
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
  $("readerCategory").textContent = p.category || "General";
  $("readerDate").textContent = fmtDate(p.created_at);
  $("readerTime").textContent = readingTime(p.content);
  $("readerTitle").textContent = p.title || "Untitled";
  $("readerBody").innerHTML = renderBody(p.content);
  $("reader").hidden = false;
  $("reader").scrollIntoView({ behavior: "smooth", block: "start" });
}
function closeReader() { $("reader").hidden = true; }

/* Category tabs + the original category grid both filter posts. */
function buildCategoryUI() {
  const tabs = $("categoryTabs");
  const all = ["All"].concat(CATEGORIES);
  tabs.innerHTML = all.map(c =>
    '<button type="button" class="tab' + (c === activeCategory ? " active" : "") + '" data-cat="' + esc(c) + '">' + esc(c) + "</button>"
  ).join("");
  tabs.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setCategory(b.dataset.cat)));

  const grid = $("categoryGrid");
  grid.innerHTML = CATEGORIES.slice(0, 8).map(c =>
    '<div data-cat="' + esc(c) + '" class="' + (c === activeCategory ? "active" : "") + '">' + esc(c) + "</div>"
  ).join("");
  grid.querySelectorAll("div").forEach(d => d.addEventListener("click", () => setCategory(d.dataset.cat)));

  const fillSelect = sel => {
    sel.innerHTML = CATEGORIES.map(c => '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
  };
  fillSelect($("postCategory"));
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
  setPostStatus("Publishing…");
  const { error } = await supabaseClient.from("notes").insert([{ title: title, content: body, category: category }]);
  if (error) {
    console.error(error);
    setPostStatus("Publish failed: " + (error.message || "check console / Supabase permissions.") + " Nothing was lost — save it as a draft and retry.", true);
    return;
  }
  $("postTitle").value = ""; $("postBody").value = "";
  setPostStatus("Published to the Knowledge Base.");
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
    persistTasks(); renderTasks(); return;
  } else if (act === "post") {
    $("postTitle").value = t.title;
    $("postCategory").value = t.category || "General";
    $("postBody").value = (t.notes ? t.notes + "\n\n" : "") + "# " + t.title + "\n";
    setPostStatus("Task turned into a post draft — edit it, then Save Draft or Publish.");
    $("write").scrollIntoView({ behavior: "smooth" });
    return;
  }
  persistTasks(); renderTasks();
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
}

function updateStats() {
  $("statPosts").textContent = allPosts.length;
  $("statTasks").textContent = tasks.filter(t => t.status !== "done").length;
  $("statDrafts").textContent = loadDrafts().length;
}

/* ---------------- init ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  buildCategoryUI();
  renderDrafts();
  renderTasks();
  updateStats();
  $("postSearch").addEventListener("input", e => { postQuery = e.target.value.trim().toLowerCase(); renderPosts(); });
  $("readerBack").addEventListener("click", closeReader);
  $("postForm").addEventListener("submit", publishPost);
  $("saveDraftBtn").addEventListener("click", saveDraft);
  $("clearEditorBtn").addEventListener("click", () => {
    $("postTitle").value = ""; $("postBody").value = ""; setPostStatus("");
  });
  $("taskForm").addEventListener("submit", addTask);
  ["taskSearch", "taskFilterCategory", "taskFilterStatus"].forEach(id =>
    $(id).addEventListener("input", renderTasks));
  fetchPosts();
});
