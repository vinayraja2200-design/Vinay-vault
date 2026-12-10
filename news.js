/* Vinay Vault — News v2 (top tech, hacking & security, vulnerabilities,
   new tech). Loaded BEFORE script.js (see gen-pages.mjs). All names are
   plain globals. Live data comes from CORS-enabled, no-key APIs only —
   the site has no server/proxy, so a source only works if it sends
   Access-Control-Allow-Origin: *:
     - Hacker News Algolia API (hn.algolia.com/api/v1) + Firebase
       (hacker-news.firebaseio.com/v0) — HN front page + keyword search.
     - dev.to API (dev.to/api/articles) — top articles + tag feeds.
     - NVD CVE API (services.nvd.nist.gov/rest/json/cves/2.0) — CVEs
       published in the last 7 days, newest first, with CVSS score and
       severity. Only what the API returns is rendered — no CVE data is
       ever invented.
   NOT fetchable from the browser (no CORS header): CISA KEV, Lobsters,
   Reddit, vendor RSS. Those stay as outbound links — never route
   through a public CORS proxy. Pure functions (URL builders, normalising,
   dedupe, timeAgo, list rendering) are testable in isolation;
   initNews() wires the page's DOM on DOMContentLoaded and no-ops on
   every other page. Split out of script.js like tools.js — script.js
   is already at the Cloudflare Pages asset-upload size limit, and each
   JS file now stays well under 100 KB. */

/* ---------- Hacker News API endpoints (both CORS-enabled, no key) ---------- */
var HN_ALGOLIA = "https://hn.algolia.com/api/v1";
var HN_FIREBASE = "https://hacker-news.firebaseio.com/v0";
/* Front page via Algolia (one call, points + comments included) — the
   Firebase topstories.json list + one item fetch per story would be
   31 requests for the same data. */
function hnFrontPageUrl() { return HN_ALGOLIA + "/search?tags=front_page&hitsPerPage=30"; }
function hnSearchUrl(q) { return HN_ALGOLIA + "/search?query=" + encodeURIComponent(q) + "&tags=story&hitsPerPage=30"; }
function hnNetworkUrl(q) { return HN_ALGOLIA + "/search_by_date?query=" + encodeURIComponent(q) + "&tags=story&hitsPerPage=20"; }
/* Firebase item URL (used as the fallback when a story has no URL). */
function hnItemUrl(id) { return "https://news.ycombinator.com/item?id=" + id; }

/* ---------- dev.to API (CORS-enabled, no key) ---------- */
var DEVTO_API = "https://dev.to/api/articles";
/* Top articles of the last 7 days, most reacted-to first. */
function devtoTopUrl() { return DEVTO_API + "?top=7&per_page=20"; }
/* Latest articles carrying a tag (e.g. "security", "ai"). */
function devtoTagUrl(tag) { return DEVTO_API + "?tag=" + encodeURIComponent(tag) + "&per_page=20"; }

/* ---------- NVD CVE API (CORS-enabled, no key) ----------
   Public rate limit is 5 requests / 30 s without a key; this page
   makes one request per load of the Vulnerabilities view. */
var NVD_API = "https://services.nvd.nist.gov/rest/json/cves/2.0";
/* CVEs published in the last 7 days. nowMs is injectable so the
   harness can test with a fixed clock; the API returns oldest-first,
   so the loader sorts newest-first client-side. */
function nvdRecentUrl(nowMs) {
  var now = typeof nowMs === "number" ? nowMs : Date.now();
  var end = new Date(now).toISOString();
  var start = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  return NVD_API + "?pubStartDate=" + encodeURIComponent(start) +
    "&pubEndDate=" + encodeURIComponent(end) + "&resultsPerPage=30";
}
function nvdCveUrl(id) { return "https://nvd.nist.gov/vuln/detail/" + encodeURIComponent(id); }

/* Networking keywords for the filtered feed — a story matches when its
   title contains any of these (case-insensitive). */
var NEWS_KEYWORDS = ["network", "cisco", "bgp", "firewall", "cve", "sd-wan", "wi-fi", "wifi", "ospf", "mpls", "vxlan", "evpn", "dns", "tls", "vpn", "router", "switch", "datacenter", "data center", "cloudflare", "arista", "juniper", "palo alto", "fortinet", "zero trust", "sase", "5g", "6g", "ethernet", "fiber", "wlc", "nac", "siem", "soc", "ransomware", "botnet", "ddos"];
/* The handful of queries actually sent to Algolia for the Networking
   view — broad terms that catch the rest via client-side filtering. */
var NEWS_NET_QUERIES = ["network", "Cisco", "firewall", "BGP", "SD-WAN", "Wi-Fi", "CVE"];
/* Hacking & security queries (breaches, ransomware, exploits, CVEs),
   sent alongside the networking queries in the Security view. */
var NEWS_SEC_QUERIES = ["breach", "ransomware", "hack", "exploit"];
/* New-tech queries for the New Tech view. */
var NEWS_NEWTECH_QUERIES = ["AI", "quantum", "chips", "6G", "Wi-Fi", "robotics", "space"];

function newsEsc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* Is this Algolia hit about networking/security? Title match only —
   Algolia's search already did the heavy lifting for the query. */
function isNetworkStory(hit) {
  var t = ((hit && hit.title) || "").toLowerCase();
  for (var i = 0; i < NEWS_KEYWORDS.length; i++) {
    if (t.indexOf(NEWS_KEYWORDS[i]) >= 0) return true;
  }
  return false;
}

/* One Algolia hit -> a flat story record. Stories without an external
   URL (Ask HN, Show HN text posts) link to their HN discussion page. */
function normalizeHnHit(hit) {
  var id = hit.objectID || hit.id;
  return {
    id: id,
    source: "hn",
    title: hit.title || "(no title)",
    url: hit.url || hnItemUrl(id),
    hnUrl: hnItemUrl(id),
    points: typeof hit.points === "number" ? hit.points : 0,
    comments: typeof hit.num_comments === "number" ? hit.num_comments : 0,
    author: hit.author || "unknown",
    created: hit.created_at || null,
    createdTs: hit.created_at ? Date.parse(hit.created_at) : 0
  };
}

/* One dev.to article -> the same flat story record. Reactions stand in
   for points; the description renders under the title. */
function normalizeDevtoArticle(a) {
  var id = a.id;
  var ts = a.published_timestamp || a.published_at || null;
  return {
    id: id,
    source: "devto",
    title: a.title || "(no title)",
    url: a.url || "https://dev.to/",
    desc: a.description || "",
    points: typeof a.public_reactions_count === "number" ? a.public_reactions_count : 0,
    comments: typeof a.comments_count === "number" ? a.comments_count : 0,
    author: (a.user && a.user.name) || "unknown",
    created: ts,
    createdTs: ts ? Date.parse(ts) : 0
  };
}

/* Merge hit arrays from several keyword queries: dedupe by id, newest
   first, cap at 30. */
function mergeHnHits(arrays) {
  var seen = {};
  var all = [];
  for (var i = 0; i < arrays.length; i++) {
    var arr = arrays[i] || [];
    for (var j = 0; j < arr.length; j++) {
      var s = normalizeHnHit(arr[j]);
      if (!s.id || seen[s.id]) continue;
      seen[s.id] = true;
      all.push(s);
    }
  }
  all.sort(function (a, b) { return b.createdTs - a.createdTs; });
  return all.slice(0, 30);
}

/* Merge already-normalised story arrays from DIFFERENT sources (HN +
   dev.to). Keys are source:id — HN and dev.to ids are both numeric
   and could collide. Newest first, cap at 30. */
function mergeNewsStories(arrays) {
  var seen = {};
  var all = [];
  for (var i = 0; i < arrays.length; i++) {
    var arr = arrays[i] || [];
    for (var j = 0; j < arr.length; j++) {
      var s = arr[j];
      if (!s || s.id == null) continue;
      var key = (s.source || "?") + ":" + s.id;
      if (seen[key]) continue;
      seen[key] = true;
      all.push(s);
    }
  }
  all.sort(function (a, b) { return (b.createdTs || 0) - (a.createdTs || 0); });
  return all.slice(0, 30);
}

/* "5m ago" / "3h ago" / "2d ago" — nowMs is injectable so the harness
   can test with a fixed clock. */
function timeAgo(iso, nowMs) {
  if (!iso) return "unknown age";
  var then = Date.parse(iso);
  if (isNaN(then)) return "unknown age";
  var now = typeof nowMs === "number" ? nowMs : Date.now();
  var s = Math.max(0, Math.floor((now - then) / 1000));
  if (s < 60) return s + "s ago";
  var m = Math.floor(s / 60);
  if (m < 60) return m + "m ago";
  var h = Math.floor(m / 60);
  if (h < 24) return h + "h ago";
  var d = Math.floor(h / 24);
  if (d < 30) return d + "d ago";
  return Math.floor(d / 30) + "mo ago";
}

/* One story -> an <article>. Everything opens in a new tab, like the
   rest of the vault. The source badge (HN / dev.to) tells the reader
   where it came from; the "discuss on HN" link only exists for HN
   stories. */
function renderNewsStory(s) {
  var badge = s.source === "devto" ? '<span class="news-src">dev.to</span> ' : (s.source === "hn" ? '<span class="news-src">HN</span> ' : "");
  var discuss = s.hnUrl ? ' &bull; <a href="' + newsEsc(s.hnUrl) + '" target="_blank" rel="noopener">discuss on HN &nearr;</a>' : "";
  var desc = s.desc ? '<p class="news-desc">' + newsEsc(s.desc) + "</p>" : "";
  return '<article class="news-item">' +
    '<h3>' + badge + '<a href="' + newsEsc(s.url) + '" target="_blank" rel="noopener">' + newsEsc(s.title) + "</a></h3>" +
    '<p class="news-meta">' + s.points + " points &bull; " + s.comments + " comments &bull; by " + newsEsc(s.author) +
    " &bull; " + timeAgo(s.created) + discuss + "</p>" +
    desc +
    "</article>";
}
function renderHnStory(s) { return renderNewsStory(s); }
function renderHnList(stories) {
  return (stories || []).map(renderHnStory).join("\n");
}

/* ---------- NVD CVE normalising + rendering ---------- */
/* Pick the newest CVSS metric present: v4.0, then v3.1, v3.0, v2.0.
   A CVE with no metric at all reports score null / severity NONE. */
function nvdBestCvss(cve) {
  var m = (cve && cve.metrics) || {};
  var order = ["cvssMetricV40", "cvssMetricV31", "cvssMetricV30", "cvssMetricV2"];
  for (var i = 0; i < order.length; i++) {
    var arr = m[order[i]];
    if (arr && arr.length) {
      var d = arr[0].cvssData || {};
      if (typeof d.baseScore === "number") return { score: d.baseScore, severity: d.baseSeverity || "NONE", version: d.version || "" };
    }
  }
  return { score: null, severity: "NONE", version: "" };
}
function nvdEnDescription(cve) {
  var ds = (cve && cve.descriptions) || [];
  for (var i = 0; i < ds.length; i++) if (ds[i].lang === "en") return ds[i].value || "";
  return ds.length ? (ds[0].value || "") : "";
}
/* One NVD vulnerabilities[] entry -> a flat CVE record. */
function normalizeNvdCve(vuln) {
  var cve = (vuln && vuln.cve) || {};
  var cvss = nvdBestCvss(cve);
  return {
    id: cve.id || "(unknown CVE)",
    desc: nvdEnDescription(cve),
    score: cvss.score,
    severity: cvss.severity,
    published: cve.published || null,
    publishedTs: cve.published ? Date.parse(cve.published) : 0,
    url: nvdCveUrl(cve.id || "")
  };
}
function cveSevClass(sev) {
  if (sev === "CRITICAL") return "sev-crit";
  if (sev === "HIGH") return "sev-high";
  if (sev === "MEDIUM") return "sev-med";
  if (sev === "LOW") return "sev-low";
  return "sev-none";
}
function renderNvdCve(c) {
  var score = c.score == null ? "no CVSS score yet" : "CVSS " + c.score;
  var d = c.desc || "";
  if (d.length > 320) d = d.slice(0, 320) + "…";
  return '<article class="news-item news-cve">' +
    '<h3><a href="' + newsEsc(c.url) + '" target="_blank" rel="noopener">' + newsEsc(c.id) + "</a></h3>" +
    '<p class="news-meta"><span class="cve-sev ' + cveSevClass(c.severity) + '">' + newsEsc(c.severity) + "</span> " +
    newsEsc(score) + " &bull; published " + timeAgo(c.published) + "</p>" +
    (d ? '<p class="news-desc">' + newsEsc(d) + "</p>" : "") +
    "</article>";
}
function renderNvdList(cves) {
  return (cves || []).map(renderNvdCve).join("\n");
}

/* Curated vendor security-advisory pages — curated links only, verified
   live 2026-12-09. These are not fetched (RSS would need a proxy);
   the live feeds above are the live part of this page. */
var NEWS_ADVISORIES = [
  { vendor: "Cisco", url: "https://sec.cloudapps.cisco.com/security/center/publicationListing.x", note: "PSIRT advisories, sorted by severity" },
  { vendor: "Fortinet", url: "https://www.fortiguard.com/psirt", note: "FortiGuard PSIRT advisories" },
  { vendor: "Palo Alto Networks", url: "https://security.paloaltonetworks.com/", note: "PAN-OS + Prisma advisories" },
  { vendor: "Juniper Networks", url: "https://supportportal.juniper.net/", note: "Support portal — search JSAs" },
  { vendor: "Arista Networks", url: "https://www.arista.com/en/support/advisories-notices", note: "PSIRT advisories, newest first" },
  { vendor: "Check Point", url: "https://support.checkpoint.com/security-advisories", note: "Security advisories, no login needed" }
];

/* ---------- DOM wiring (initNews) ---------- */
function newsEl(id) { return document.getElementById(id); }
var newsView = "top"; /* top | security | vuln | newtech | search */
var newsQuery = "";
var newsCache = { top: null, security: null, vuln: null, newtech: null };

function newsSetStatus(msg, isError) {
  var el = newsEl("newsStatus");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("error", !!isError);
}
function newsSetUpdated() {
  var el = newsEl("newsUpdated");
  if (el) el.textContent = "Last updated " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function newsShowList(stories) {
  var list = newsEl("newsList");
  var empty = newsEl("newsEmpty");
  if (!list) return;
  list.innerHTML = renderHnList(stories);
  if (empty) empty.hidden = stories.length !== 0;
}
function newsShowCves(cves) {
  var list = newsEl("newsList");
  var empty = newsEl("newsEmpty");
  if (!list) return;
  list.innerHTML = renderNvdList(cves);
  if (empty) empty.hidden = cves.length !== 0;
}
function newsFetchJson(url) {
  return fetch(url).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  });
}
/* One source fetch that never rejects: { items, failed }. A dead
   source returns an empty list so the other feeds still render. */
function newsFetchList(url, toItems) {
  return newsFetchJson(url).then(function (d) {
    return { items: toItems(d), failed: false };
  }).catch(function () {
    return { items: [], failed: true };
  });
}
function newsHnByDate(q) {
  return newsFetchList(hnNetworkUrl(q), function (d) { return (d.hits || []).map(normalizeHnHit); });
}
function newsFinishList(parts, emptyMsg, failedMsg) {
  var failed = parts.some(function (p) { return p.failed; });
  var stories = mergeNewsStories(parts.map(function (p) { return p.items; }));
  newsShowList(stories);
  newsSetStatus(stories.length ? "" : (failed ? failedMsg : emptyMsg), !stories.length && failed);
  if (stories.length) newsSetUpdated();
  return stories;
}
function newsLoadTop() {
  if (newsCache.top) { newsShowList(newsCache.top); return Promise.resolve(); }
  newsSetStatus("Loading top tech stories…");
  return Promise.all([
    newsFetchList(hnFrontPageUrl(), function (d) { return (d.hits || []).map(normalizeHnHit); }),
    newsFetchList(devtoTopUrl(), function (d) { return Array.isArray(d) ? d.map(normalizeDevtoArticle) : []; })
  ]).then(function (parts) {
    newsCache.top = newsFinishList(parts, "No top tech stories found right now — try Refresh.",
      "Could not reach Hacker News or dev.to — check your connection and hit Refresh.");
  });
}
function newsLoadSecurity() {
  if (newsCache.security) { newsShowList(newsCache.security); return Promise.resolve(); }
  newsSetStatus("Loading hacking & security stories…");
  var qs = NEWS_SEC_QUERIES.concat(NEWS_NET_QUERIES).filter(function (q, i, a) { return a.indexOf(q) === i; });
  var jobs = qs.map(newsHnByDate);
  jobs.push(newsFetchList(devtoTagUrl("security"), function (d) { return Array.isArray(d) ? d.map(normalizeDevtoArticle) : []; }));
  return Promise.all(jobs).then(function (parts) {
    newsCache.security = newsFinishList(parts, "No hacking & security stories found right now — try Refresh.",
      "Could not reach Hacker News or dev.to — check your connection and hit Refresh.");
  });
}
function newsLoadVuln() {
  if (newsCache.vuln) { newsShowCves(newsCache.vuln); return Promise.resolve(); }
  newsSetStatus("Loading recent CVEs from NVD…");
  return newsFetchJson(nvdRecentUrl()).then(function (d) {
    var cves = (d.vulnerabilities || []).map(normalizeNvdCve);
    cves.sort(function (a, b) { return (b.publishedTs || 0) - (a.publishedTs || 0); });
    cves = cves.slice(0, 30);
    newsCache.vuln = cves;
    newsShowCves(cves);
    newsSetStatus(cves.length ? "" : "No CVEs published in the last 7 days — try Refresh.");
    if (cves.length) newsSetUpdated();
  }).catch(function () {
    newsShowCves([]);
    newsSetStatus("Could not reach NVD — check your connection and hit Refresh.", true);
  });
}
function newsLoadNewTech() {
  if (newsCache.newtech) { newsShowList(newsCache.newtech); return Promise.resolve(); }
  newsSetStatus("Loading new tech stories…");
  var jobs = NEWS_NEWTECH_QUERIES.map(newsHnByDate);
  jobs.push(newsFetchList(devtoTagUrl("ai"), function (d) { return Array.isArray(d) ? d.map(normalizeDevtoArticle) : []; }));
  return Promise.all(jobs).then(function (parts) {
    newsCache.newtech = newsFinishList(parts, "No new tech stories found right now — try Refresh.",
      "Could not reach Hacker News or dev.to — check your connection and hit Refresh.");
  });
}
function newsLoadSearch(q) {
  newsQuery = q;
  newsSetStatus("Searching Hacker News for “" + q + "”…");
  return newsFetchJson(hnSearchUrl(q)).then(function (data) {
    var stories = (data.hits || []).map(normalizeHnHit);
    newsShowList(stories);
    newsSetStatus(stories.length ? "" : "No stories matched “" + q + "”.");
    newsSetUpdated();
  }).catch(function () {
    newsSetStatus("Could not reach Hacker News — check your connection and hit Refresh.", true);
  });
}
function newsRefresh() {
  if (newsView === "top") { newsCache.top = null; return newsLoadTop(); }
  if (newsView === "security") { newsCache.security = null; return newsLoadSecurity(); }
  if (newsView === "vuln") { newsCache.vuln = null; return newsLoadVuln(); }
  if (newsView === "newtech") { newsCache.newtech = null; return newsLoadNewTech(); }
  return newsQuery ? newsLoadSearch(newsQuery) : newsLoadTop();
}
function newsSetView(view) {
  newsView = view;
  var btns = document.querySelectorAll ? document.querySelectorAll("[data-news-view]") : [];
  for (var i = 0; i < btns.length; i++) {
    var b = btns[i];
    var on = b.getAttribute("data-news-view") === view;
    b.setAttribute("aria-pressed", on ? "true" : "false");
    if (b.classList) b.classList.toggle("mode-active", on);
  }
  try { localStorage.setItem("vv_news_view", view); } catch (e) { /* private mode */ }
  if (view === "top") newsLoadTop();
  else if (view === "security") newsLoadSecurity();
  else if (view === "vuln") newsLoadVuln();
  else if (view === "newtech") newsLoadNewTech();
  else if (view === "search") {
    var q = newsEl("newsSearchInput") ? newsEl("newsSearchInput").value.trim() : "";
    if (q) newsLoadSearch(q);
    else newsSetStatus("Type a search term above, or pick a feed tab.");
  }
}
function initNews() {
  if (!newsEl("news")) return; // not the news page — no-op
  var saved = null;
  try { saved = localStorage.getItem("vv_news_view"); } catch (e) { /* private mode */ }
  /* v1 views renamed in v2: front -> top, network -> security. */
  if (saved === "front") saved = "top";
  if (saved === "network") saved = "security";
  if (saved === "top" || saved === "security" || saved === "vuln" || saved === "newtech" || saved === "search") newsView = saved;
  var btns = document.querySelectorAll ? document.querySelectorAll("[data-news-view]") : [];
  for (var i = 0; i < btns.length; i++) {
    btns[i].addEventListener("click", function () { newsSetView(this.getAttribute("data-news-view")); });
  }
  var searchBtn = newsEl("newsSearchBtn");
  if (searchBtn) searchBtn.addEventListener("click", function () {
    var q = newsEl("newsSearchInput") ? newsEl("newsSearchInput").value.trim() : "";
    if (!q) { newsSetStatus("Type something to search for first.", true); return; }
    newsView = "search";
    newsLoadSearch(q);
  });
  var searchInput = newsEl("newsSearchInput");
  if (searchInput) searchInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); if (searchBtn) searchBtn.click(); }
  });
  var refreshBtn = newsEl("newsRefreshBtn");
  if (refreshBtn) refreshBtn.addEventListener("click", newsRefresh);
  if (typeof fetch !== "function") {
    newsSetStatus("Your browser could not reach the live feeds (fetch unavailable) — the advisory links below still work.", true);
    return;
  }
  newsSetView(newsView);
}
document.addEventListener("DOMContentLoaded", initNews);
