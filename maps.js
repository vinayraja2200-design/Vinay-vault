/* Vinay Vault — Network Maps topology builder (SVG canvas).
   Loaded BEFORE script.js (see index.html). All names are plain
   globals so script.js (init, palette, note rendering) calls them
   unchanged: renderMapsList(), initMapCanvas(), openMap(), saveMap(),
   newMap(), exportCurrentMapJSON/PNG(), mapUrl(), openMapInNewTab().
   A map is stored as ONE Supabase note (category "Network Maps").
   Split out of script.js — pure relocation, no logic changed — because
   the single script.js (120 KB) exceeded the Cloudflare Pages
   assets-upload size limit (HTTP 500, error code 1101); each JS file
   now stays well under 100 KB. */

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
  if (!el) return; // only the Maps page has a status line
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}
function mapNodeById(id) { return currentMap.nodes.find(n => n.id === id); }

function renderMap() {
  const linksLayer = $("mapLinksLayer");
  const nodesLayer = $("mapNodesLayer");
  if (!linksLayer || !nodesLayer) return; // only the Maps page has a canvas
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
  if (!box) return; // only the Maps page has an inspector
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
  if (!nodesLayer) return;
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
  if (!svg) return; // only the Maps page has a canvas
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
  const mn = $("mapName");
  if (mn) mn.value = "";
  setMapStatus("");
  renderMap();
  logActivity("[>] new blank map started");
}
function openMap(row) {
  const parsed = parseMapRow(row);
  if (!parsed) { setMapStatus("[!] That map row could not be read.", true); return; }
  if (!$("mapName")) { location.replace(mapUrl(row.id)); return; } // no builder on this page — the map lives on its own page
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
  if (typeof isNewMapMode === "function" && isNewMapMode() && data && data[0]) {
    /* Saved from the #map-new tab: this tab now shows the saved map —
       the hash change exits new-map mode and loads it into the builder. */
    location.hash = "map-" + Number(data[0].id);
  }
}
/* A map's own link: maps.html#map-<id> opens it in the builder, in any tab. */
function mapUrl(id) {
  return pageUrl("maps.html", "#map-" + id); // pageUrl lives in script.js, loaded after this file — only called at runtime
}
function openMapInNewTab(id) {
  if (!id) return;
  window.open(mapUrl(id), "_blank");
}
function renderMapsList() {
  const list = $("mapsList");
  if (!list) return; // only the Maps page has a saved-maps list
  const maps = latestMaps();
  const count = $("mapsCount");
  if (count) count.textContent = maps.length ? "(" + maps.length + " saved)" : "";
  const empty = $("mapsEmpty");
  if (empty) empty.hidden = maps.length !== 0;
  list.innerHTML = maps.map(row => {
    const parsed = parseMapRow(row);
    const nodes = parsed ? parsed.nodes.length : 0;
    const links = parsed ? parsed.links.length : 0;
    const versions = mapVersionsOf(row).length;
    return '<article class="map-card" data-id="' + esc(row.id) + '" tabindex="0" role="button" aria-label="Open map in a new tab: ' + esc(row.title || "Untitled map") + '">' +
      '<h3>' + esc(row.title || "Untitled map") + "</h3>" +
      '<p>' + nodes + " device" + (nodes === 1 ? "" : "s") + " &bull; " + links + " link" + (links === 1 ? "" : "s") +
      " &bull; " + esc(fmtDate(row.created_at)) + (versions > 1 ? " &bull; v" + versions : "") + "</p>" +
      '<div class="actions">' +
      '<button type="button" class="link-btn" data-map-tab="' + esc(row.id) + '">&#8599; New tab</button>' +
      '<button type="button" class="link-btn" data-export-map="' + esc(row.id) + '">Export JSON</button>' +
      '<button type="button" class="link-btn danger" data-del-map="' + esc(row.id) + '">Delete</button>' +
      "</div></article>";
  }).join("");
  /* Every way to open a map opens it in a NEW browser tab as its own page,
     where it loads into the builder in that tab. Buttons stop propagation. */
  list.querySelectorAll(".map-card").forEach(card => {
    const openNew = () => openMapInNewTab(Number(card.dataset.id));
    card.addEventListener("click", openNew);
    card.addEventListener("keydown", e => {
      if (e.target !== card) return; // a button inside the card handles its own keys
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openNew(); }
    });
  });
  list.querySelectorAll("[data-map-tab]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    openMapInNewTab(Number(b.dataset.mapTab));
  }));
  list.querySelectorAll("[data-export-map]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const row = allPosts.find(x => Number(x.id) === Number(b.dataset.exportMap));
    if (!row) return;
    downloadFile("vinay-vault-map-" + (row.title || "map").replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".json",
      JSON.stringify(parseMapRow(row) || {}, null, 2), "application/json");
    logActivity("[+] exported map as JSON: " + (row.title || "Untitled map"));
  }));
  list.querySelectorAll("[data-del-map]").forEach(b => b.addEventListener("click", e => {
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
    if (!svg) return;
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

