/* Vinay Vault — Daily Briefing (home page strip) + activity heatmap.
   Loaded BEFORE script.js, AFTER news.js (see gen-pages.mjs) so it can
   reuse the News page's CORS-safe endpoints (hnFrontPageUrl,
   nvdRecentUrl, normalizeHnHit). All names are plain globals with a
   brief* prefix. Each source fails gracefully on its own — one feed
   down never blanks the strip. The heatmap renders from the synced
   vault rows (allPosts): renderBriefingExtras() is called from
   script.js fetchPosts() after every sync. Pure functions
   (briefCountdowns, briefHeatmap, briefTopCve) are testable in
   isolation; initBriefing() wires the DOM on DOMContentLoaded and
   no-ops on every page without the briefing section. */

/* ---------- known deadlines (countdown chips) ---------- */
var BRIEF_DEADLINES = [
  { label: "Trine DIT application", date: "2026-12-23" },
  { label: "Harrisburg PhD deadline", date: "2026-12-26" },
  { label: "CEH expiry", date: "2027-01-31", note: "Jan 2027" },
  { label: "STEM OPT expiry", date: "2027-05-05" },
  { label: "CCNP expiry", date: "2027-06-30", note: "Jun 2027" }
];

/* ---------- pure helpers (harness-testable) ---------- */
function briefEsc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
/* Whole days from today (local) to a YYYY-MM-DD date. */
function briefDaysUntil(dateStr, nowMs) {
  var now = typeof nowMs === "number" ? new Date(nowMs) : new Date();
  var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var parts = String(dateStr).split("-").map(Number);
  var target = new Date(parts[0], parts[1] - 1, parts[2]);
  return Math.round((target - today) / 86400000);
}
function briefCountdowns(nowMs) {
  return BRIEF_DEADLINES.map(function (d) {
    var days = briefDaysUntil(d.date, nowMs);
    return {
      label: d.label, date: d.date, note: d.note || "", days: days,
      urgency: days < 0 ? "past" : days <= 3 ? "crit" : days <= 14 ? "soon" : "ok",
      text: days < 0 ? Math.abs(days) + "d ago" : days === 0 ? "today" : days === 1 ? "tomorrow" : "in " + days + "d"
    };
  }).sort(function (a, b) { return a.days - b.days; });
}
/* Highest-CVSS CVE from an NVD API response, or null. */
function briefTopCve(json) {
  var vulns = (json && json.vulnerabilities) || [];
  var best = null;
  vulns.forEach(function (v) {
    var cve = v && v.cve;
    if (!cve || !cve.id) return;
    var score = null, severity = "";
    var metrics = cve.metrics || {};
    ["cvssMetricV31", "cvssMetricV30", "cvssMetricV2"].forEach(function (k) {
      if (score !== null || !Array.isArray(metrics[k]) || !metrics[k][0]) return;
      var d = metrics[k][0].cvssData || {};
      if (typeof d.baseScore === "number") { score = d.baseScore; severity = d.baseSeverity || metrics[k][0].baseSeverity || ""; }
    });
    var desc = "";
    (cve.descriptions || []).forEach(function (x) { if (x.lang === "en" && !desc) desc = x.value; });
    var row = { id: cve.id, score: score, severity: severity, desc: desc, published: cve.published || "" };
    if (!best || (row.score || 0) > (best.score || 0)) best = row;
  });
  return best;
}
/* GitHub-style activity grid: last `weeks` weeks ending today.
   rows: vault rows with created_at. Returns {cells:[{date,count,level}],
   total, activeDays, streak} with cells column-major (week, then day)
   ready to render as a CSS grid with 7 rows. */
function briefHeatmap(rows, weeks, nowMs) {
  var W = weeks || 26;
  var now = typeof nowMs === "number" ? new Date(nowMs) : new Date();
  var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  /* Start on the Sunday (W-1) weeks before this week's Sunday. */
  var start = new Date(today);
  start.setDate(start.getDate() - start.getDay() - (W - 1) * 7);
  var counts = {};
  (rows || []).forEach(function (p) {
    if (!p || !p.created_at) return;
    var d = new Date(p.created_at);
    if (isNaN(d)) return;
    var key = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    counts[key] = (counts[key] || 0) + 1;
  });
  var cells = [], total = 0, activeDays = 0;
  for (var i = 0; i < W * 7; i++) {
    var day = new Date(start);
    day.setDate(start.getDate() + i);
    var future = day > today;
    var key2 = day.getFullYear() + "-" + (day.getMonth() + 1) + "-" + day.getDate();
    var n = future ? 0 : (counts[key2] || 0);
    total += n;
    if (n > 0) activeDays++;
    cells.push({
      date: day.toISOString().slice(0, 10), count: n, future: future,
      level: n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4
    });
  }
  /* Current streak: consecutive active days ending today (or yesterday). */
  var streak = 0;
  for (var s = 0; s < 370; s++) {
    var sd = new Date(today);
    sd.setDate(today.getDate() - s);
    var sk = sd.getFullYear() + "-" + (sd.getMonth() + 1) + "-" + sd.getDate();
    if (counts[sk]) streak++;
    else if (s === 0) continue; /* today not active yet — streak can still run from yesterday */
    else break;
  }
  return { cells: cells, weeks: W, total: total, activeDays: activeDays, streak: streak };
}

/* ---------- DOM wiring (initBriefing) ---------- */
function briefEl(id) { return document.getElementById(id); }
function briefRenderDate() {
  var el = briefEl("briefDate");
  if (!el) return;
  var now = new Date();
  el.textContent = now.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
}
function briefRenderCountdowns() {
  var el = briefEl("briefCountdowns");
  if (!el) return;
  el.innerHTML = briefCountdowns().map(function (c) {
    return '<span class="brief-chip brief-chip-' + c.urgency + '" title="' + briefEsc(c.date) + '">' +
      briefEsc(c.label) + (c.note ? ' (' + briefEsc(c.note) + ')' : '') +
      ' <strong>' + briefEsc(c.text) + '</strong></span>';
  }).join("");
}
function briefRenderHeatmap() {
  var el = briefEl("briefHeatmap");
  if (!el) return;
  var rows = (typeof allPosts !== "undefined" && Array.isArray(allPosts)) ? allPosts : [];
  var hm = briefHeatmap(rows, 26);
  el.innerHTML = hm.cells.map(function (c) {
    return '<span class="heat-cell heat-' + c.level + (c.future ? " heat-future" : "") +
      '" title="' + c.date + ": " + c.count + (c.count === 1 ? " save" : " saves") + '"></span>';
  }).join("");
  var meta = briefEl("briefHeatMeta");
  if (meta) {
    meta.textContent = rows.length
      ? hm.total + " saves in the last 26 weeks · " + hm.activeDays + " active days · current streak " + hm.streak + (hm.streak === 1 ? " day" : " days")
      : "Syncing vault activity…";
  }
}
/* Called from script.js fetchPosts() after every sync. */
function renderBriefingExtras() {
  if (!briefEl("briefing")) return;
  briefRenderHeatmap();
}
function briefLoadHn() {
  var el = briefEl("briefHn");
  if (!el) return;
  var fallback = 'Top story unavailable right now — <a href="news.html" target="_blank" rel="noopener">open News</a>.';
  if (typeof fetch !== "function" || typeof hnFrontPageUrl !== "function") { el.innerHTML = fallback; return; }
  fetch(hnFrontPageUrl()).then(function (r) {
    if (!r.ok) throw new Error("HN " + r.status);
    return r.json();
  }).then(function (json) {
    var hits = (json && json.hits) || [];
    if (!hits.length) { el.innerHTML = fallback; return; }
    var top = hits.slice().sort(function (a, b) { return (b.points || 0) - (a.points || 0); })[0];
    var s = typeof normalizeHnHit === "function" ? normalizeHnHit(top)
      : { title: top.title, url: top.url, points: top.points || 0, comments: top.num_comments || 0 };
    el.innerHTML = '<a href="' + briefEsc(s.url) + '" target="_blank" rel="noopener">' + briefEsc(s.title) + '</a>' +
      ' <span class="brief-meta">' + s.points + ' pts · ' + s.comments + ' comments</span>';
  }).catch(function () { el.innerHTML = fallback; });
}
function briefLoadCve() {
  var el = briefEl("briefCve");
  if (!el) return;
  var fallback = 'CVE feed unavailable right now — <a href="news.html" target="_blank" rel="noopener">open News → Vulnerabilities</a>.';
  if (typeof fetch !== "function" || typeof nvdRecentUrl !== "function") { el.innerHTML = fallback; return; }
  fetch(nvdRecentUrl()).then(function (r) {
    if (!r.ok) throw new Error("NVD " + r.status);
    return r.json();
  }).then(function (json) {
    var top = briefTopCve(json);
    if (!top) { el.innerHTML = fallback; return; }
    var sev = top.severity ? top.severity.toLowerCase() : "none";
    var sevClass = sev === "critical" || sev === "high" ? "sev-high" : sev === "medium" ? "sev-med" : sev === "low" ? "sev-low" : "sev-none";
    var url = typeof nvdCveUrl === "function" ? nvdCveUrl(top.id) : "https://nvd.nist.gov/vuln/detail/" + encodeURIComponent(top.id);
    el.innerHTML = '<span class="cve-sev ' + sevClass + '">' + briefEsc((top.severity || "N/A").toUpperCase()) +
      (top.score !== null ? " " + top.score.toFixed(1) : "") + '</span>' +
      '<a href="' + briefEsc(url) + '" target="_blank" rel="noopener">' + briefEsc(top.id) + '</a>' +
      (top.desc ? ' <span class="brief-meta">' + briefEsc(top.desc.length > 140 ? top.desc.slice(0, 137) + "…" : top.desc) + '</span>' : "");
  }).catch(function () { el.innerHTML = fallback; });
}
function initBriefing() {
  if (!briefEl("briefing")) return; // not the home page — no-op
  briefRenderDate();
  briefRenderCountdowns();
  briefRenderHeatmap();
  briefLoadHn();
  briefLoadCve();
}
document.addEventListener("DOMContentLoaded", initBriefing);
