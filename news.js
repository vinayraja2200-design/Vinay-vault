/* Vinay Vault — News (live Hacker News feed + networking filter).
   Loaded BEFORE script.js (see gen-pages.mjs). All names are plain
   globals. Live data comes from the Hacker News Algolia API
   (hn.algolia.com/api/v1 — CORS-enabled, no key) and the Firebase API
   (hacker-news.firebaseio.com/v0 — CORS-enabled, also no key). No RSS:
   vendor advisory feeds need a server-side proxy, so advisories are
   curated links only — the HN feed is the live part. Pure functions
   (URL builders, hit normalising, dedupe, timeAgo, list rendering) are
   testable in isolation; initNews() wires the page's DOM on
   DOMContentLoaded and no-ops on every other page. Split out of
   script.js like tools.js — script.js is already at the Cloudflare
   Pages asset-upload size limit, and each JS file now stays well
   under 100 KB. */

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

/* Networking keywords for the filtered feed — a story matches when its
   title contains any of these (case-insensitive). */
var NEWS_KEYWORDS = ["network", "cisco", "bgp", "firewall", "cve", "sd-wan", "wi-fi", "wifi", "ospf", "mpls", "vxlan", "evpn", "dns", "tls", "vpn", "router", "switch", "datacenter", "data center", "cloudflare", "arista", "juniper", "palo alto", "fortinet", "zero trust", "sase", "5g", "6g", "ethernet", "fiber", "wlc", "nac", "siem", "soc", "ransomware", "botnet", "ddos"];
/* The handful of queries actually sent to Algolia for the Networking
   view — broad terms that catch the rest via client-side filtering. */
var NEWS_NET_QUERIES = ["network", "Cisco", "firewall", "BGP", "SD-WAN", "Wi-Fi", "CVE"];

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
   rest of the vault. */
function renderHnStory(s) {
  return '<article class="news-item">' +
    '<h3><a href="' + newsEsc(s.url) + '" target="_blank" rel="noopener">' + newsEsc(s.title) + "</a></h3>" +
    '<p class="news-meta">' + s.points + " points &bull; " + s.comments + " comments &bull; by " + newsEsc(s.author) +
    " &bull; " + timeAgo(s.created) +
    ' &bull; <a href="' + newsEsc(s.hnUrl) + '" target="_blank" rel="noopener">discuss on HN &nearr;</a></p>' +
    "</article>";
}
function renderHnList(stories) {
  return (stories || []).map(renderHnStory).join("\n");
}

/* Curated vendor security-advisory pages — LINKS ONLY, verified live
   2026-12-09. These are not fetched (RSS would need a proxy); the HN
   feed above is the live part of this page. */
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
var newsView = "front"; /* front | network | search */
var newsQuery = "";
var newsCache = { front: null, network: null };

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
function newsFetchJson(url) {
  return fetch(url).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  });
}
function newsLoadFront() {
  if (newsCache.front) { newsShowList(newsCache.front); return Promise.resolve(); }
  newsSetStatus("Loading Hacker News front page…");
  return newsFetchJson(hnFrontPageUrl()).then(function (data) {
    var stories = (data.hits || []).map(normalizeHnHit);
    newsCache.front = stories;
    newsShowList(stories);
    newsSetStatus(stories.length ? "" : "Front page came back empty — try Refresh.");
    newsSetUpdated();
  }).catch(function () {
    newsSetStatus("Could not reach Hacker News — check your connection and hit Refresh.", true);
  });
}
function newsLoadNetwork() {
  if (newsCache.network) { newsShowList(newsCache.network); return Promise.resolve(); }
  newsSetStatus("Loading networking stories…");
  return Promise.all(NEWS_NET_QUERIES.map(function (q) {
    return newsFetchJson(hnNetworkUrl(q)).then(function (d) { return d.hits || []; }).catch(function () { return []; });
  })).then(function (parts) {
    var stories = mergeHnHits(parts);
    newsCache.network = stories;
    newsShowList(stories);
    newsSetStatus(stories.length ? "" : "No networking stories found right now — try Refresh.");
    newsSetUpdated();
  }).catch(function () {
    newsSetStatus("Could not reach Hacker News — check your connection and hit Refresh.", true);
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
  if (newsView === "front") { newsCache.front = null; return newsLoadFront(); }
  if (newsView === "network") { newsCache.network = null; return newsLoadNetwork(); }
  return newsQuery ? newsLoadSearch(newsQuery) : newsLoadFront();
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
  if (view === "front") newsLoadFront();
  else if (view === "network") newsLoadNetwork();
  else if (view === "search") {
    var q = newsEl("newsSearchInput") ? newsEl("newsSearchInput").value.trim() : "";
    if (q) newsLoadSearch(q);
    else newsSetStatus("Type a search term above, or pick Front Page / Networking.");
  }
}
function initNews() {
  if (!newsEl("news")) return; // not the news page — no-op
  var saved = null;
  try { saved = localStorage.getItem("vv_news_view"); } catch (e) { /* private mode */ }
  if (saved === "network" || saved === "search" || saved === "front") newsView = saved;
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
    newsSetStatus("Your browser could not reach the live feed (fetch unavailable) — the advisory links below still work.", true);
    return;
  }
  newsSetView(newsView);
}
document.addEventListener("DOMContentLoaded", initNews);
