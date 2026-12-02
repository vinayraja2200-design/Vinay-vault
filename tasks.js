/* Vinay Vault — Tasks board (localStorage only, no Supabase table).
   Loaded BEFORE script.js (see index.html). All names are plain
   globals so script.js (init, stats) calls them unchanged:
   loadTasks(), persistTasks(), renderTasks(), taskAction(), addTask(),
   updateStats(), nextUpTask(). The task list itself (`let tasks`) is
   initialised in script.js (`let tasks = loadTasks();`) after this
   file has loaded.
   Split out of script.js — pure relocation, no logic changed — because
   the single script.js (120 KB) exceeded the Cloudflare Pages
   assets-upload size limit (HTTP 500, error code 1101); each JS file
   now stays well under 100 KB. */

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
  renderNextUp();
  const board = $("boardTodo");
  if (!board) return; // the home page has no board — only the "next up" line
  const q = (($("taskSearch") || {}).value || "").toLowerCase();
  const cat = (($("taskFilterCategory") || {}).value || "all");
  const st = (($("taskFilterStatus") || {}).value || "all");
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
  const setText = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  setText("countTodo", counts.todo);
  setText("countInProgress", counts.in_progress);
  setText("countDone", counts.done);
  updateStats();
}
/* The "next up" line: the hero on the home page and the preview panel on
   the Tasks page. Runs on every page; each element is guarded. */
function renderNextUp() {
  const next = nextUpTask();
  const panel = $("nextUp");
  if (panel) panel.hidden = !next;
  const allDone = $("tasksAllDone");
  if (allDone) allDone.hidden = !!next;
  if (next) {
    const t = $("nextUpTitle");
    if (t) t.textContent = next.title;
    const m = $("nextUpMeta");
    if (m) m.textContent = next.priority + " priority \u2022 " + (next.category || "General") +
      (next.due ? " \u2022 Due " + fmtDate(next.due) : "") + (isOverdue(next) ? " \u2022 Overdue" : "");
    const hero = $("heroNextTask");
    if (hero) hero.textContent = "Next up: " + next.title + " (" + next.priority + ")";
  } else {
    const hero = $("heroNextTask");
    if (hero) hero.textContent = "No open tasks \u2014 you are all caught up.";
  }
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
    /* A task turned into a post opens the blank-editor page in a NEW tab;
       the draft travels via localStorage and the #new route picks it up. */
    try {
      localStorage.setItem(NEW_NOTE_PREFILL_KEY, JSON.stringify({
        source: "task",
        title: t.title,
        category: t.category || "General",
        body: (t.notes ? t.notes + "\n\n" : "") + "# " + t.title + "\n"
      }));
    } catch (e) {}
    window.open(newNoteUrl(), "_blank");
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
  if (typeof isNewTaskMode === "function" && isNewTaskMode()) {
    const ts = $("taskStatus");
    if (ts) ts.textContent = "[+] Task \"" + title + "\" added — add another, or close this tab.";
  }
}

function updateStats() {
  if (!$("statPosts")) return; // only the home page has the dashboard stats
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
    /* Dashboard pills open that category's own page in a new tab. */
    window.open(categoryPageUrl(b.dataset.cat), "_blank");
  }));
  // Per-category counts on the three dashboard cards.
  document.querySelectorAll("[data-cat-count]").forEach(el => {
    el.textContent = perCat[el.dataset.catCount] || 0;
  });
}

