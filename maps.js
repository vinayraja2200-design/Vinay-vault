/* Vinay Vault — Network Maps topology builder (SVG canvas), Visio-like.
   Loaded BEFORE script.js (see index.html). All names are plain
   globals so script.js (init, palette, note rendering) calls them
   unchanged: renderMapsList(), initMapCanvas(), openMap(), saveMap(),
   newMap(), exportCurrentMapJSON/PNG(), mapUrl(), openMapInNewTab().
   A map is stored as ONE Supabase note (category "Network Maps").
   Split out of script.js — pure relocation, no logic changed — because
   the single script.js (120 KB) exceeded the Cloudflare Pages
   assets-upload size limit (HTTP 500, error code 1101); each JS file
   now stays well under 100 KB.

   VISIO-LIKE BUILDER (Dec 2026): the canvas now has a stencil panel
   (16 device types, drag or tap to place), snap-to-grid + alignment
   guides, zoom/pan/fit, orthogonal elbow connectors with media colours
   (copper / fiber / wireless / VPN / internet), a properties panel
   (name, IP, model, notes per device; label, speed, media per link),
   one-click starter templates, SVG export + print, multi-select,
   duplicate, and undo/redo (Ctrl+Z / Ctrl+Y, Delete key).
   All of that UI is injected from this file at init — the maps page
   HTML is untouched, so regenerating pages cannot clobber it.
   Save format is backward compatible: a map is still
   {"__vinayVaultMap": true, "name": ..., "nodes": [{id,type,x,y,name}],
    "links": [{id,from,to,label}]} — nodes may also carry ip/model/notes
   and links may carry media/speed; old rows without those fields load
   with sensible defaults and render exactly as before. */

/* ---------------- NETWORK MAPS ----------------
   Topology builder on an SVG canvas. A map is stored as ONE Supabase note:
   category "Network Maps", content = JSON. Saving an edited map inserts
   a new row — the same version rule as notes. Maps never appear in the
   Knowledge Base grid. Interaction is tap-first so it works on a phone:
   tap a device to select it, tap a stencil chip to place one, switch to
   Connect and tap two devices to link them. Dragging to move works with
   mouse and touch (pointer events). */
const MAP_DEVICE_TYPES = [
  { type: "Router", glyph: "RT", color: "#00e5ff", shape: "rect" },
  { type: "L3 Switch", glyph: "L3", color: "#00ff41", shape: "l3" },
  { type: "L2 Switch", glyph: "L2", color: "#7dffa0", shape: "l2" },
  { type: "Firewall", glyph: "FW", color: "#ff3b5c", shape: "rect" },
  { type: "Load Balancer", glyph: "LB", color: "#ffb000", shape: "diamond" },
  { type: "Server", glyph: "SV", color: "#ffb000", shape: "rect" },
  { type: "Workstation", glyph: "WS", color: "#d6ffd9", shape: "rect" },
  { type: "Access Point", glyph: "AP", color: "#7dffa0", shape: "rect" },
  { type: "WLC", glyph: "WLC", color: "#00e5ff", shape: "wlc" },
  { type: "Cloud", glyph: "CL", color: "#00e5ff", shape: "rect" },
  { type: "Internet / WAN", glyph: "WAN", color: "#ff8a65", shape: "globe" },
  { type: "Database", glyph: "DB", color: "#c792ea", shape: "cylinder" },
  { type: "VPN Gateway", glyph: "VPN", color: "#80cbc4", shape: "vpn" },
  { type: "IDS / IPS", glyph: "IDS", color: "#ff7043", shape: "hexagon" },
  { type: "Printer", glyph: "PRN", color: "#b0bec5", shape: "printer" },
  { type: "Phone", glyph: "PH", color: "#ffd54f", shape: "phone" },
  /* Legacy types below: kept so maps saved before the Visio upgrade
     (which used "Switch", "Storage", "Other") still render. They are
     not in the stencil, only in the device-type select. */
  { type: "Switch", glyph: "SW", color: "#00ff41", shape: "rect" },
  { type: "Storage", glyph: "ST", color: "#ffb000", shape: "rect" },
  { type: "Other", glyph: "??", color: "#8fbf96", shape: "rect" }
];
const MAP_STENCIL_TYPES = MAP_DEVICE_TYPES.slice(0, 16).map(d => d.type);
function deviceStyle(type) {
  const found = MAP_DEVICE_TYPES.find(d => d.type === type);
  return found || MAP_DEVICE_TYPES[MAP_DEVICE_TYPES.length - 1];
}
/* Link media: colour + dash per medium. Copper keeps the original link
   colour (#2f5c39) so maps saved before media existed render unchanged. */
const MAP_MEDIA = {
  copper: { label: "Copper", color: "#2f5c39", dash: "" },
  fiber: { label: "Fiber", color: "#00e5ff", dash: "" },
  wireless: { label: "Wireless", color: "#ffb000", dash: "7 5" },
  vpn: { label: "VPN", color: "#c792ea", dash: "3 4" },
  internet: { label: "Internet", color: "#ff3b5c", dash: "" }
};
function mediaStyle(media) { return MAP_MEDIA[media] || MAP_MEDIA.copper; }
const MAP_GRID = 20; // snap-to-grid step, px (world units)
const MAP_WORLD = { minX: 60, maxX: 840, minY: 32, maxY: 488 }; // node clamp
let currentMap = { name: "", nodes: [], links: [] };
let mapMode = "select"; // "select" | "connect"
let mapSelected = null; // {kind: "node"|"link", id} or null
let mapSelSet = new Set(); // multi-selected node ids (shift-click)
let mapPendingFrom = null;
let editingMapRowId = null;
let mapDrag = null;
let mapView = { zoom: 1, cx: 450, cy: 260 }; // viewBox centre + zoom
let mapSnap = true;
let mapGrid = true;
let mapGuides = { v: null, h: null };
let mapGridRectEl = null, mapGuidesEl = null, mapLayersReady = false;
let mapHistory = [], mapHistoryIndex = -1;
let mapVisioReady = false;

function parseMapRow(row) {
  try {
    const o = JSON.parse(row.content || "");
    if (!o || o.__vinayVaultMap !== true) return null;
    return {
      name: o.name || row.title || "Untitled map",
      nodes: Array.isArray(o.nodes) ? o.nodes.map(normalizeMapNode) : [],
      links: Array.isArray(o.links) ? o.links.map(normalizeMapLink).filter(l => l.from && l.to) : []
    };
  } catch (e) { return null; }
}
/* Additive normalisation: old rows lack ip/model/notes/media/speed —
   they default to empty / copper, so old maps load unchanged. */
function normalizeMapNode(n) {
  return {
    id: String(n.id || ("n" + Date.now() + Math.floor(Math.random() * 999))),
    type: String(n.type || "Other"),
    x: (typeof n.x === "number" && isFinite(n.x)) ? n.x : (parseFloat(n.x) || 0),
    y: (typeof n.y === "number" && isFinite(n.y)) ? n.y : (parseFloat(n.y) || 0),
    name: String(n.name || n.type || ""),
    ip: String(n.ip || ""),
    model: String(n.model || ""),
    notes: String(n.notes || "")
  };
}
function normalizeMapLink(l) {
  return {
    id: String(l.id || ("l" + Date.now() + Math.floor(Math.random() * 999))),
    from: l.from, to: l.to,
    label: String(l.label || ""),
    media: MAP_MEDIA[l.media] ? l.media : "copper",
    speed: String(l.speed || "")
  };
}
function setMapStatus(msg, isError) {
  const el = $("mapStatus");
  if (!el) return; // only the Maps page has a status line
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
}
function mapNodeById(id) { return currentMap.nodes.find(n => n.id === id); }

/* ---------------- undo / redo ----------------
   History holds post-change snapshots; index points at the current
   state. Push AFTER a change; undo/redo walk the list. */
function mapSnapshot() {
  return JSON.stringify({ name: currentMap.name, nodes: currentMap.nodes, links: currentMap.links });
}
function mapAfterChange() {
  mapHistory = mapHistory.slice(0, mapHistoryIndex + 1);
  mapHistory.push(mapSnapshot());
  if (mapHistory.length > 50) mapHistory.shift();
  mapHistoryIndex = mapHistory.length - 1;
  updateUndoRedoButtons();
}
function resetMapHistory() {
  mapHistory = [mapSnapshot()];
  mapHistoryIndex = 0;
  updateUndoRedoButtons();
}
function restoreMapSnapshot(s) {
  try {
    const o = JSON.parse(s);
    currentMap = { name: o.name || "", nodes: (o.nodes || []).map(normalizeMapNode), links: (o.links || []).map(normalizeMapLink) };
  } catch (e) { return; }
  mapSelected = null; mapSelSet = new Set(); mapPendingFrom = null;
  const mn = $("mapName"); if (mn) mn.value = currentMap.name;
  renderMap();
}
function undoMap() {
  if (mapHistoryIndex <= 0) return;
  mapHistoryIndex--;
  restoreMapSnapshot(mapHistory[mapHistoryIndex]);
  updateUndoRedoButtons();
  setMapStatus("[<] Undone.");
}
function redoMap() {
  if (mapHistoryIndex >= mapHistory.length - 1) return;
  mapHistoryIndex++;
  restoreMapSnapshot(mapHistory[mapHistoryIndex]);
  updateUndoRedoButtons();
  setMapStatus("[>] Redone.");
}
function updateUndoRedoButtons() {
  const u = $("mapUndoBtn"); if (u) { u.disabled = mapHistoryIndex <= 0; u.classList.toggle("is-disabled", mapHistoryIndex <= 0); }
  const r = $("mapRedoBtn"); if (r) { r.disabled = mapHistoryIndex >= mapHistory.length - 1; r.classList.toggle("is-disabled", mapHistoryIndex >= mapHistory.length - 1); }
}

/* ---------------- shapes, ports, elbow routing ---------------- */
function mapNodeBodySVG(n, st, strokeW, dashAttr) {
  const c = st.color;
  const open = '<rect x="-55" y="-28" width="110" height="56" rx="10" fill="#081009" stroke="' + c + '" stroke-width="' + strokeW + '"' + dashAttr + ' />';
  switch (st.shape) {
    case "l3": // L3 switch: card + routing chevrons at the edges
      return open +
        '<path d="M -44 -14 L -34 -4 L -44 6" fill="none" stroke="' + c + '" stroke-width="2" />' +
        '<path d="M 44 -14 L 34 -4 L 44 6" fill="none" stroke="' + c + '" stroke-width="2" />';
    case "l2": // L2 switch: card + port lines
      return open +
        '<line x1="-38" y1="-20" x2="38" y2="-20" stroke="' + c + '" stroke-width="2" />' +
        '<line x1="-38" y1="-12" x2="38" y2="-12" stroke="' + c + '" stroke-width="1" opacity="0.6" />';
    case "diamond": // load balancer
      return '<path d="M 0 -27 L 52 0 L 0 27 L -52 0 Z" fill="#081009" stroke="' + c + '" stroke-width="' + strokeW + '"' + dashAttr + ' />';
    case "wlc": // WLC: card + broadcast arcs above the glyph
      return open +
        '<path d="M -24 -18 Q 0 -32 24 -18" fill="none" stroke="' + c + '" stroke-width="2" />' +
        '<path d="M -15 -13 Q 0 -22 15 -13" fill="none" stroke="' + c + '" stroke-width="1.5" opacity="0.7" />';
    case "globe": // internet / WAN: globe
      return '<circle cx="0" cy="-2" r="26" fill="#081009" stroke="' + c + '" stroke-width="' + strokeW + '"' + dashAttr + ' />' +
        '<ellipse cx="0" cy="-2" rx="12" ry="26" fill="none" stroke="' + c + '" stroke-width="1" opacity="0.6" />' +
        '<line x1="-26" y1="-2" x2="26" y2="-2" stroke="' + c + '" stroke-width="1" opacity="0.6" />';
    case "cylinder": // database: cylinder
      return '<path d="M -32 -16 A 32 9 0 0 0 32 -16 L 32 14 A 32 9 0 0 1 -32 14 Z" fill="#081009" stroke="' + c + '" stroke-width="' + strokeW + '"' + dashAttr + ' />' +
        '<ellipse cx="0" cy="-16" rx="32" ry="9" fill="none" stroke="' + c + '" stroke-width="1.5" />';
    case "vpn": // VPN gateway: card + keyhole in the corner
      return open +
        '<circle cx="38" cy="-18" r="4" fill="none" stroke="' + c + '" stroke-width="1.5" />' +
        '<path d="M 38 -14 L 38 -8" stroke="' + c + '" stroke-width="1.5" />';
    case "hexagon": // IDS / IPS: hexagon
      return '<path d="M 0 -27 L 48 -14 L 48 14 L 0 27 L -48 14 L -48 -14 Z" fill="#081009" stroke="' + c + '" stroke-width="' + strokeW + '"' + dashAttr + ' />';
    case "printer": // printer: card + paper sheet on top
      return open +
        '<rect x="-18" y="-26" width="36" height="14" fill="#d6ffd9" stroke="' + c + '" stroke-width="1" />';
    case "phone": // phone: card + handset arc
      return open +
        '<path d="M -38 -20 Q -48 -4 -38 10 Q -30 16 -26 8 Q -34 0 -30 -12 Q -28 -18 -38 -20 Z" fill="none" stroke="' + c + '" stroke-width="1.5" />';
    default: // legacy types (Router, Firewall, Server, Workstation, Access
      // Point, Cloud, Switch, Storage, Other): the original plain card,
      // so maps saved before the Visio upgrade render pixel-identical.
      return open;
  }
}
/* Connection points: N/E/S/W midpoints of the 110x56 node box. */
function mapNodePorts(n) {
  return {
    n: { x: n.x, y: n.y - 28 }, s: { x: n.x, y: n.y + 28 },
    e: { x: n.x + 55, y: n.y }, w: { x: n.x - 55, y: n.y }
  };
}
function mapLinkPorts(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const pa = mapNodePorts(a), pb = mapNodePorts(b);
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) return { ax: pa.e.x, ay: pa.e.y, bx: pb.w.x, by: pb.w.y, horiz: true };
    return { ax: pa.w.x, ay: pa.w.y, bx: pb.e.x, by: pb.e.y, horiz: true };
  }
  if (dy >= 0) return { ax: pa.s.x, ay: pa.s.y, bx: pb.n.x, by: pb.n.y, horiz: false };
  return { ax: pa.n.x, ay: pa.n.y, bx: pb.s.x, by: pb.s.y, horiz: false };
}
/* Orthogonal elbow path. When the two ports share an axis the middle
   segment has zero length, so aligned links still draw as straight
   lines — exactly like the old renderer. */
function mapElbowPath(p) {
  if (p.horiz) {
    const mx = Math.round((p.ax + p.bx) / 2);
    return "M" + p.ax + " " + p.ay + " H" + mx + " V" + p.by + " H" + p.bx;
  }
  const my = Math.round((p.ay + p.by) / 2);
  return "M" + p.ax + " " + p.ay + " V" + my + " H" + p.bx + " V" + p.by;
}
function mapLinkLabelPos(p) {
  if (p.horiz) return { x: Math.round((p.ax + p.bx) / 2), y: Math.round((p.ay + p.by) / 2) - 6 };
  return { x: Math.round((p.ax + p.bx) / 2), y: Math.round((p.ay + p.by) / 2) - 6 };
}
function mapLinkText(l) { return l.label || l.speed || ""; }
function mapLinkSVG(l) {
  const a = mapNodeById(l.from), b = mapNodeById(l.to);
  if (!a || !b) return "";
  const p = mapLinkPorts(a, b);
  const d = mapElbowPath(p);
  const lp = mapLinkLabelPos(p);
  const ms = mediaStyle(l.media);
  const sel = mapSelected && mapSelected.kind === "link" && mapSelected.id === l.id;
  const color = sel ? "#00ff41" : ms.color;
  const dash = ms.dash ? ' stroke-dasharray="' + ms.dash + '"' : "";
  const w = sel ? 3 : 2;
  return '<g class="map-link' + (sel ? " selected" : "") + '" data-link-id="' + esc(l.id) + '">' +
    '<path d="' + d + '" fill="none" stroke="transparent" stroke-width="14" pointer-events="stroke" />' +
    '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + w + '"' + dash + ' />' +
    '<text class="map-link-label" x="' + lp.x + '" y="' + lp.y + '" fill="#00e5ff" font-size="12" font-family="monospace" text-anchor="middle" paint-order="stroke" stroke="#020503" stroke-width="4">' + esc(mapLinkText(l)) + "</text>" +
    "</g>";
}
function mapNodeSVG(n) {
  const st = deviceStyle(n.type);
  const sel = mapSelected && mapSelected.kind === "node" && mapSelected.id === n.id;
  const multi = mapSelSet.has(n.id);
  const pending = mapPendingFrom === n.id;
  const strokeW = (sel || pending) ? 3 : 2;
  const dashAttr = pending ? ' stroke-dasharray="6 4"' : (multi && !sel ? ' stroke-dasharray="3 3"' : "");
  const showPorts = mapMode === "connect" || sel || pending;
  const ports = showPorts
    ? '<circle class="map-port" cx="0" cy="-28" r="4" /><circle class="map-port" cx="0" cy="28" r="4" />' +
      '<circle class="map-port" cx="-55" cy="0" r="4" /><circle class="map-port" cx="55" cy="0" r="4" />'
    : "";
  return '<g class="map-node' + (sel ? " selected" : "") + (multi ? " multi" : "") + (pending ? " pending" : "") + '" data-node-id="' + esc(n.id) + '" transform="translate(' + n.x + "," + n.y + ')">' +
    mapNodeBodySVG(n, st, strokeW, dashAttr) +
    '<text y="-4" fill="' + st.color + '" font-size="16" font-weight="800" font-family="monospace" text-anchor="middle">' + esc(st.glyph) + "</text>" +
    '<text y="16" fill="#d6ffd9" font-size="11" font-family="monospace" text-anchor="middle">' + esc(n.name || n.type) + "</text>" +
    ports +
    "</g>";
}

function renderMap() {
  const linksLayer = $("mapLinksLayer");
  const nodesLayer = $("mapNodesLayer");
  if (!linksLayer || !nodesLayer) return; // only the Maps page has a canvas
  // Links first (under the nodes).
  linksLayer.innerHTML = currentMap.links.map(mapLinkSVG).join("");
  nodesLayer.innerHTML = currentMap.nodes.map(mapNodeSVG).join("");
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
    const typeOptions = MAP_DEVICE_TYPES.map(d =>
      '<option value="' + esc(d.type) + '"' + (d.type === n.type ? " selected" : "") + ">" + esc(d.type) + "</option>").join("");
    box.innerHTML =
      '<p class="inspector-title">// SELECTED DEVICE — ' + esc(n.type) + "</p>" +
      '<label>Device type <select id="mapNodeType">' + typeOptions + "</select></label>" +
      '<label>Device name <input type="text" id="mapNodeName" value="' + esc(n.name || "") + '" maxlength="60" /></label>' +
      '<label>IP address <input type="text" id="mapNodeIp" value="' + esc(n.ip || "") + '" maxlength="45" placeholder="e.g. 10.0.0.1" /></label>' +
      '<label>Model <input type="text" id="mapNodeModel" value="' + esc(n.model || "") + '" maxlength="80" placeholder="e.g. Cisco Catalyst 9300" /></label>' +
      '<label>Notes <textarea id="mapNodeNotes" rows="3" maxlength="500" placeholder="Role, config hints, links...">' + esc(n.notes || "") + "</textarea></label>" +
      '<p class="hint">Drag the device on the canvas to move it. Shift-click to select several devices. Rename it here — the name updates as you type.</p>' +
      '<button type="button" class="btn ghost small" id="mapDuplicateNodeBtn">Duplicate device</button> ' +
      '<button type="button" class="btn ghost small danger-btn" id="mapDeleteNodeBtn">Delete device</button>';
    const bindText = (id, key, onInput) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", e => { n[key] = e.target.value; if (onInput) onInput(); });
      el.addEventListener("change", () => mapAfterChange());
    };
    bindText("mapNodeName", "name", renderMapNodesOnly);
    bindText("mapNodeIp", "ip");
    bindText("mapNodeModel", "model");
    bindText("mapNodeNotes", "notes");
    const typeEl = $("mapNodeType");
    if (typeEl) typeEl.addEventListener("change", e => { n.type = e.target.value; renderMap(); mapAfterChange(); });
    const dupBtn = $("mapDuplicateNodeBtn");
    if (dupBtn) dupBtn.addEventListener("click", duplicateSelectedMapItems);
    const delBtn = $("mapDeleteNodeBtn");
    if (delBtn) delBtn.addEventListener("click", () => deleteSelectedMapItem());
  } else {
    const l = currentMap.links.find(x => x.id === mapSelected.id);
    if (!l) { box.hidden = true; return; }
    const a = mapNodeById(l.from), b = mapNodeById(l.to);
    const mediaOptions = Object.keys(MAP_MEDIA).map(m =>
      '<option value="' + m + '"' + (m === (l.media || "copper") ? " selected" : "") + ">" + MAP_MEDIA[m].label + "</option>").join("");
    box.innerHTML =
      '<p class="inspector-title">// SELECTED LINK</p>' +
      '<p class="hint">' + esc(a ? (a.name || a.type) : "?") + " &harr; " + esc(b ? (b.name || b.type) : "?") + "</p>" +
      '<label>Link label <input type="text" id="mapLinkLabelEdit" value="' + esc(l.label || "") + '" maxlength="40" /></label>' +
      '<label>Speed <input type="text" id="mapLinkSpeedEdit" value="' + esc(l.speed || "") + '" maxlength="20" placeholder="e.g. 10G" /></label>' +
      '<label>Media <select id="mapLinkMediaEdit">' + mediaOptions + "</select></label>" +
      '<button type="button" class="btn ghost small danger-btn" id="mapDeleteLinkBtn">Delete link</button>';
    const labelEl = $("mapLinkLabelEdit");
    if (labelEl) {
      labelEl.addEventListener("input", e => { l.label = e.target.value; renderMapLinkLabelOnly(l.id); });
      labelEl.addEventListener("change", () => mapAfterChange());
    }
    const speedEl = $("mapLinkSpeedEdit");
    if (speedEl) {
      speedEl.addEventListener("input", e => { l.speed = e.target.value; renderMapLinkLabelOnly(l.id); });
      speedEl.addEventListener("change", () => mapAfterChange());
    }
    const mediaEl = $("mapLinkMediaEdit");
    if (mediaEl) mediaEl.addEventListener("change", e => { l.media = e.target.value; renderMap(); mapAfterChange(); });
    const delBtn = $("mapDeleteLinkBtn");
    if (delBtn) delBtn.addEventListener("click", () => deleteSelectedMapItem());
  }
}
/* Re-render only node labels while typing a device name (keeps focus in the input). */
function renderMapNodesOnly() {
  const nodesLayer = $("mapNodesLayer");
  if (!nodesLayer || !nodesLayer.querySelectorAll) return;
  currentMap.nodes.forEach(n => {
    const g = nodesLayer.querySelector('[data-node-id="' + CSS.escape(n.id) + '"]');
    if (!g) return;
    const texts = g.querySelectorAll("text");
    if (texts[1]) texts[1].textContent = n.name || n.type;
  });
}
/* Update only a link's label text while typing (keeps focus in the input). */
function renderMapLinkLabelOnly(id) {
  const linksLayer = $("mapLinksLayer");
  if (!linksLayer || !linksLayer.querySelector) return;
  const g = linksLayer.querySelector('[data-link-id="' + CSS.escape(id) + '"]');
  if (!g) return;
  const l = currentMap.links.find(x => x.id === id);
  if (!l) return;
  const t = g.querySelector("text");
  if (t) t.textContent = mapLinkText(l);
}
function selectMapItem(kind, id) {
  mapSelected = kind ? { kind: kind, id: id } : null;
  mapSelSet = (kind === "node" && id) ? new Set([id]) : new Set();
  if (kind) mapPendingFrom = null;
  renderMap();
}
function toggleMapMultiSelect(id) {
  if (mapSelSet.has(id)) mapSelSet.delete(id);
  else mapSelSet.add(id);
  if (mapSelSet.size) {
    const ids = [...mapSelSet];
    mapSelected = { kind: "node", id: ids[ids.length - 1] };
  } else mapSelected = null;
  mapPendingFrom = null;
  renderMap();
}
function deleteSelectedMapItem() {
  if (mapSelSet.size > 1) {
    const count = mapSelSet.size;
    const gone = new Set(mapSelSet);
    currentMap.links = currentMap.links.filter(l => !gone.has(l.from) && !gone.has(l.to));
    currentMap.nodes = currentMap.nodes.filter(x => !gone.has(x.id));
    mapSelected = null; mapSelSet = new Set();
    renderMap(); mapAfterChange();
    setMapStatus("[-] " + count + " devices removed (their links went too). Save the map to keep this change.");
    logActivity("[-] map devices removed: " + count);
    return;
  }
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
  mapSelected = null; mapSelSet = new Set();
  renderMap(); mapAfterChange();
}
function duplicateSelectedMapItems() {
  const ids = mapSelSet.size ? [...mapSelSet] : (mapSelected && mapSelected.kind === "node" ? [mapSelected.id] : []);
  if (!ids.length) return;
  const idMap = {};
  const clones = [];
  ids.forEach(id => {
    const n = mapNodeById(id);
    if (!n) return;
    const c = Object.assign({}, n, {
      id: "n" + Date.now() + Math.floor(Math.random() * 999) + clones.length,
      x: Math.min(MAP_WORLD.maxX, n.x + 40), y: Math.min(MAP_WORLD.maxY, n.y + 40),
      name: (n.name || n.type) + " copy"
    });
    idMap[id] = c.id;
    clones.push(c);
  });
  if (!clones.length) return;
  currentMap.nodes = currentMap.nodes.concat(clones);
  currentMap.links.forEach(l => {
    if (idMap[l.from] && idMap[l.to]) {
      currentMap.links.push(Object.assign({}, l, { id: "l" + Date.now() + Math.floor(Math.random() * 999) + currentMap.links.length, from: idMap[l.from], to: idMap[l.to] }));
    }
  });
  mapSelSet = new Set(clones.map(c => c.id));
  mapSelected = { kind: "node", id: clones[clones.length - 1].id };
  renderMap(); mapAfterChange();
  setMapStatus("[+] Duplicated " + clones.length + " device" + (clones.length === 1 ? "" : "s") + ". Save the map to keep this change.");
  logActivity("[+] map device duplicated");
}
function mapNextNodeName(type) {
  const st = deviceStyle(type);
  const count = currentMap.nodes.filter(n => n.type === type).length + 1;
  return st.glyph + "-" + String(count).padStart(2, "0");
}
function addMapDeviceAt(type, x, y) {
  const node = {
    id: "n" + Date.now() + Math.floor(Math.random() * 999),
    type: type,
    name: mapNextNodeName(type),
    x: Math.round(Math.max(MAP_WORLD.minX, Math.min(MAP_WORLD.maxX, x))),
    y: Math.round(Math.max(MAP_WORLD.minY, Math.min(MAP_WORLD.maxY, y))),
    ip: "", model: "", notes: ""
  };
  currentMap.nodes.push(node);
  selectMapItem("node", node.id);
  renderMap(); mapAfterChange();
  setMapStatus("[+] " + type + " added as \"" + node.name + "\" — rename it in the panel below the canvas, drag it into place.");
  logActivity("[+] map device added: " + type);
  return node;
}
function addMapDevice() {
  const sel = $("mapDeviceType");
  const type = sel ? sel.value : "Switch";
  const x = 450 + ((currentMap.nodes.length % 5) - 2) * 60;
  const y = 110 + Math.floor(currentMap.nodes.length / 5) * 100;
  addMapDeviceAt(type, x, y);
}
function setMapMode(mode) {
  mapMode = mode;
  mapPendingFrom = null;
  const s = $("mapModeSelectBtn"), c = $("mapModeConnectBtn");
  if (s) { s.classList.toggle("mode-active", mode === "select"); s.setAttribute("aria-pressed", mode === "select" ? "true" : "false"); }
  if (c) { c.classList.toggle("mode-active", mode === "connect"); c.setAttribute("aria-pressed", mode === "connect" ? "true" : "false"); }
  const h = $("mapHint");
  if (h) h.textContent = mode === "connect"
    ? "CONNECT mode: tap one device, then tap a second device to link them. The link uses the label in the box above."
    : "Tap a device to select it. Drag it to move it. Shift-click to select several. Switch to Connect and tap two devices to link them.";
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
  const labelEl = $("mapLinkLabel");
  const label = ((labelEl ? labelEl.value : "") || "1G").trim() || "1G";
  const mediaEl = $("mapLinkMedia");
  const media = mediaEl && MAP_MEDIA[mediaEl.value] ? mediaEl.value : "copper";
  currentMap.links.push({ id: "l" + Date.now() + Math.floor(Math.random() * 999), from: mapPendingFrom, to: id, label: label, media: media, speed: label });
  mapPendingFrom = null;
  renderMap(); mapAfterChange();
  setMapStatus("[+] Link created: " + label + " (" + MAP_MEDIA[media].label + "). Save the map to keep it.");
  logActivity("[+] map link added: " + label);
}

/* ---------------- view: zoom / pan / grid / snap ---------------- */
function applyMapView() {
  const svg = $("mapCanvas");
  if (!svg) return;
  const w = 900 / mapView.zoom, h = 520 / mapView.zoom;
  svg.setAttribute("viewBox",
    (mapView.cx - w / 2) + " " + (mapView.cy - h / 2) + " " + w + " " + h);
  const zl = $("mapZoomLabel");
  if (zl) zl.textContent = Math.round(mapView.zoom * 100) + "%";
}
function zoomMap(factor, wx, wy) {
  const old = mapView.zoom;
  const nz = Math.max(0.25, Math.min(3, old * factor));
  if (nz === old) return;
  if (typeof wx === "number" && typeof wy === "number") {
    // Keep the world point under the cursor fixed while zooming.
    const s = nz / old;
    mapView.cx = wx - (wx - mapView.cx) / s;
    mapView.cy = wy - (wy - mapView.cy) / s;
  }
  mapView.zoom = nz;
  applyMapView();
}
function fitMapView() {
  mapView = { zoom: 1, cx: 450, cy: 260 };
  applyMapView();
}
function setMapGrid(on) {
  mapGrid = !!on;
  if (mapGridRectEl) mapGridRectEl.style.display = mapGrid ? "" : "none";
  const b = $("mapGridBtn");
  if (b) { b.setAttribute("aria-pressed", mapGrid ? "true" : "false"); b.classList.toggle("mode-active", mapGrid); }
  try { localStorage.setItem("vv_map_prefs", JSON.stringify({ grid: mapGrid, snap: mapSnap })); } catch (e) {}
}
function setMapSnap(on) {
  mapSnap = !!on;
  const b = $("mapSnapBtn");
  if (b) { b.setAttribute("aria-pressed", mapSnap ? "true" : "false"); b.classList.toggle("mode-active", mapSnap); }
  try { localStorage.setItem("vv_map_prefs", JSON.stringify({ grid: mapGrid, snap: mapSnap })); } catch (e) {}
}
function updateMapGuides() {
  if (!mapGuidesEl) return;
  let s = "";
  if (mapGuides.v !== null) s += '<line x1="' + mapGuides.v + '" y1="-1000" x2="' + mapGuides.v + '" y2="2000" class="map-guide" />';
  if (mapGuides.h !== null) s += '<line x1="-1000" y1="' + mapGuides.h + '" x2="2000" y2="' + mapGuides.h + '" class="map-guide" />';
  mapGuidesEl.innerHTML = s;
}
function snapCoord(v) { return mapSnap ? Math.round(v / MAP_GRID) * MAP_GRID : Math.round(v); }

/* ---------------- templates ----------------
   One-click starter topologies. Each build() returns fresh nodes/links
   with fresh ids; positions are on the 20px grid, inside the canvas. */
function mapTplNode(type, x, y, name, ip) {
  return { id: "n" + Date.now() + Math.floor(Math.random() * 999) + "-" + name.replace(/[^a-z0-9]+/gi, ""),
    type: type, x: x, y: y, name: name, ip: ip || "", model: "", notes: "" };
}
function mapTplLink(a, b, label, media) {
  return { id: "l" + Date.now() + Math.floor(Math.random() * 999) + "-" + a.name + "-" + b.name,
    from: a.id, to: b.id, label: label, media: media || "copper", speed: label };
}
const MAP_TEMPLATES = {
  wan: {
    name: "Enterprise WAN",
    build: function () {
      const inet = mapTplNode("Internet / WAN", 450, 60, "Internet");
      const fw = mapTplNode("Firewall", 450, 160, "Edge-FW");
      const hq = mapTplNode("Router", 450, 260, "HQ-RTR", "10.0.0.1");
      const core = mapTplNode("L3 Switch", 450, 360, "Core-SW", "10.0.1.1");
      const fs = mapTplNode("Server", 300, 460, "File-SRV", "10.0.1.10");
      const app = mapTplNode("Server", 600, 460, "App-SRV", "10.0.1.11");
      const b1 = mapTplNode("Router", 140, 260, "BR-1");
      const b2 = mapTplNode("Router", 760, 260, "BR-2");
      return {
        nodes: [inet, fw, hq, core, fs, app, b1, b2],
        links: [
          mapTplLink(inet, fw, "ISP 1G", "internet"),
          mapTplLink(fw, hq, "10G", "fiber"),
          mapTplLink(hq, core, "10G", "fiber"),
          mapTplLink(core, fs, "1G", "copper"),
          mapTplLink(core, app, "1G", "copper"),
          mapTplLink(hq, b1, "VPN", "vpn"),
          mapTplLink(hq, b2, "VPN", "vpn")
        ]
      };
    }
  },
  spine: {
    name: "Data-Center Leaf-Spine",
    build: function () {
      const s1 = mapTplNode("L3 Switch", 300, 80, "Spine-1", "10.1.0.1");
      const s2 = mapTplNode("L3 Switch", 600, 80, "Spine-2", "10.1.0.2");
      const l1 = mapTplNode("L2 Switch", 140, 220, "Leaf-1", "10.1.1.1");
      const l2 = mapTplNode("L2 Switch", 450, 220, "Leaf-2", "10.1.1.2");
      const l3 = mapTplNode("L2 Switch", 760, 220, "Leaf-3", "10.1.1.3");
      const w1 = mapTplNode("Server", 140, 360, "Web-01", "10.1.2.10");
      const a1 = mapTplNode("Server", 450, 360, "App-01", "10.1.2.11");
      const d1 = mapTplNode("Database", 760, 360, "DB-01", "10.1.2.12");
      const fw = mapTplNode("Firewall", 450, 460, "Edge-FW");
      return {
        nodes: [s1, s2, l1, l2, l3, w1, a1, d1, fw],
        links: [
          mapTplLink(s1, l1, "40G", "fiber"), mapTplLink(s1, l2, "40G", "fiber"), mapTplLink(s1, l3, "40G", "fiber"),
          mapTplLink(s2, l1, "40G", "fiber"), mapTplLink(s2, l2, "40G", "fiber"), mapTplLink(s2, l3, "40G", "fiber"),
          mapTplLink(l1, w1, "10G", "copper"), mapTplLink(l2, a1, "10G", "copper"), mapTplLink(l3, d1, "10G", "copper"),
          mapTplLink(l2, fw, "10G", "fiber")
        ]
      };
    }
  },
  branch: {
    name: "Branch Office",
    build: function () {
      const isp = mapTplNode("Internet / WAN", 450, 60, "ISP");
      const r = mapTplNode("Router", 450, 160, "BR-RTR", "192.168.1.1");
      const fw = mapTplNode("Firewall", 450, 260, "Branch-FW");
      const sw = mapTplNode("L2 Switch", 450, 360, "Access-SW", "192.168.1.2");
      const fs = mapTplNode("Server", 220, 460, "File-SRV", "192.168.1.10");
      const ws = mapTplNode("Workstation", 450, 460, "WS-01");
      const pr = mapTplNode("Printer", 680, 460, "Printer");
      const ap = mapTplNode("Access Point", 680, 360, "AP-01");
      return {
        nodes: [isp, r, fw, sw, fs, ws, pr, ap],
        links: [
          mapTplLink(isp, r, "ISP", "internet"),
          mapTplLink(r, fw, "1G", "fiber"),
          mapTplLink(fw, sw, "1G", "copper"),
          mapTplLink(sw, fs, "1G", "copper"),
          mapTplLink(sw, ws, "1G", "copper"),
          mapTplLink(sw, pr, "1G", "copper"),
          mapTplLink(sw, ap, "WiFi", "wireless")
        ]
      };
    }
  },
  homelab: {
    name: "Home Lab",
    build: function () {
      const isp = mapTplNode("Internet / WAN", 450, 60, "ISP");
      const r = mapTplNode("Router", 450, 160, "Edge-RTR", "192.168.0.1");
      const sw = mapTplNode("L2 Switch", 450, 260, "Lab-SW", "192.168.0.2");
      const px = mapTplNode("Server", 220, 380, "Proxmox", "192.168.0.10");
      const nas = mapTplNode("Server", 450, 380, "NAS", "192.168.0.11");
      const ws = mapTplNode("Workstation", 680, 380, "Desktop");
      const ap = mapTplNode("Access Point", 680, 260, "WiFi-AP");
      return {
        nodes: [isp, r, sw, px, nas, ws, ap],
        links: [
          mapTplLink(isp, r, "ISP", "internet"),
          mapTplLink(r, sw, "1G", "fiber"),
          mapTplLink(sw, px, "10G", "copper"),
          mapTplLink(sw, nas, "10G", "copper"),
          mapTplLink(sw, ws, "1G", "copper"),
          mapTplLink(sw, ap, "WiFi", "wireless")
        ]
      };
    }
  },
  dmz: {
    name: "DMZ — Three-Tier",
    build: function () {
      const inet = mapTplNode("Internet / WAN", 450, 60, "Internet");
      const efw = mapTplNode("Firewall", 450, 160, "Edge-FW");
      const dmz = mapTplNode("L2 Switch", 220, 280, "DMZ-SW");
      const w1 = mapTplNode("Server", 140, 400, "Web-01", "172.16.0.10");
      const w2 = mapTplNode("Server", 320, 400, "Web-02", "172.16.0.11");
      const ifw = mapTplNode("Firewall", 660, 280, "Internal-FW");
      const app = mapTplNode("Server", 660, 400, "App-01", "10.0.0.10");
      const db = mapTplNode("Database", 800, 400, "DB-01", "10.0.0.20");
      return {
        nodes: [inet, efw, dmz, w1, w2, ifw, app, db],
        links: [
          mapTplLink(inet, efw, "ISP", "internet"),
          mapTplLink(efw, dmz, "1G", "fiber"),
          mapTplLink(dmz, w1, "1G", "copper"),
          mapTplLink(dmz, w2, "1G", "copper"),
          mapTplLink(efw, ifw, "1G", "fiber"),
          mapTplLink(ifw, app, "1G", "copper"),
          mapTplLink(app, db, "1G", "copper")
        ]
      };
    }
  }
};
function applyMapTemplate(key) {
  const t = MAP_TEMPLATES[key];
  if (!t) return;
  if (currentMap.nodes.length && !confirm("Load the \"" + t.name + "\" template? Your current map on screen will be replaced — save it first if you want to keep it.")) return;
  const built = t.build();
  currentMap = { name: t.name, nodes: built.nodes, links: built.links };
  mapSelected = null; mapSelSet = new Set(); mapPendingFrom = null;
  const mn = $("mapName"); if (mn) mn.value = t.name;
  fitMapView();
  renderMap(); mapAfterChange();
  setMapStatus("[+] Template loaded: \"" + t.name + "\" — edit it, then Save map.");
  logActivity("[+] map template loaded: " + t.name);
}

/* ---------------- export: SVG / PNG / print ---------------- */
function mapExportBg() {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue("--bg");
    if (v && v.trim()) return v.trim();
  } catch (e) {}
  return "#020503";
}
function buildMapSVGString() {
  const bg = mapExportBg();
  let s = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="520" viewBox="0 0 900 520" font-family="monospace">';
  s += '<rect x="0" y="0" width="900" height="520" fill="' + esc(bg) + '" />';
  s += '<text x="20" y="30" fill="#00e5ff" font-size="16" font-weight="800">' + esc(currentMap.name || "Untitled map") + "</text>";
  s += currentMap.links.map(mapLinkSVG).join("");
  s += currentMap.nodes.map(mapNodeSVG).join("");
  s += "</svg>";
  return s;
}
function exportCurrentMapSVG() {
  const name = (($("mapName").value || "").trim()) || "Untitled map";
  downloadFile("vinay-vault-map-" + name.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".svg",
    buildMapSVGString(), "image/svg+xml");
  setMapStatus("[+] Map exported as SVG (vector — stays sharp at any size).");
  logActivity("[+] exported current map as SVG");
}
function printCurrentMap() {
  const w = window.open("", "_blank");
  if (!w) { setMapStatus("[!] The browser blocked the print tab — allow pop-ups and try again.", true); return; }
  const svg = buildMapSVGString();
  w.document.write("<!DOCTYPE html><html><head><title>" + esc(currentMap.name || "Map") + " — Vinay Vault</title>" +
    "<style>body{margin:0;background:#fff}svg{width:100%;height:auto;display:block}</style></head>" +
    "<body>" + svg + "<script>window.onload=function(){window.print();};</" + "script></body></html>");
  w.document.close();
  setMapStatus("[+] Print view opened in a new tab.");
  logActivity("[+] opened map print view");
}
async function exportCurrentMapPNG() {
  try {
    const svg = $("mapCanvas");
    if (!svg) return;
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", "1800");
    clone.setAttribute("height", "1040");
    // Strip editing aids (grid, guides) from the export.
    const grid = clone.querySelector("#mapGridRect");
    if (grid) grid.remove();
    const guides = clone.querySelector("#mapGuidesLayer");
    if (guides) guides.remove();
    const defs = clone.querySelector("defs");
    if (defs && !defs.querySelector("*")) defs.remove();
    // Background rect sized to the current view, so the PNG is not transparent.
    const vb = (svg.getAttribute("viewBox") || "0 0 900 520").split(/\s+/).map(Number);
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("x", String(vb[0] || 0)); bg.setAttribute("y", String(vb[1] || 0));
    bg.setAttribute("width", String(vb[2] || 900)); bg.setAttribute("height", String(vb[3] || 520));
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

/* ---------------- canvas interaction ---------------- */
function mapSvgPoint(e) {
  const svg = $("mapCanvas");
  const pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}
function initMapCanvas() {
  const svg = $("mapCanvas");
  if (!svg) return; // only the Maps page has a canvas
  initMapVisio();
  checkDevicesStackImport(); // a planner stack sent from the Devices page lands here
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
      if (e.shiftKey) { toggleMapMultiSelect(node.id); return; }
      if (!mapSelSet.has(node.id)) selectMapItem("node", node.id);
      else { mapSelected = { kind: "node", id: node.id }; renderMap(); }
      const p = mapSvgPoint(e);
      const members = (mapSelSet.size ? [...mapSelSet] : [node.id])
        .map(id => mapNodeById(id)).filter(Boolean)
        .map(n => ({ id: n.id, ox: n.x - node.x, oy: n.y - node.y }));
      mapDrag = { id: node.id, dx: node.x - p.x, dy: node.y - p.y, moved: false, startX: p.x, startY: p.y, members: members, pushed: false };
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* pointer capture is best-effort */ }
      e.preventDefault();
    } else if (linkEl) {
      selectMapItem("link", linkEl.dataset.linkId);
    } else {
      // Empty canvas: a drag pans the view; a plain click deselects.
      const p = mapSvgPoint(e);
      mapDrag = { pan: true, startX: p.x, startY: p.y, cx: mapView.cx, cy: mapView.cy, moved: false };
      try { svg.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    }
  });
  svg.addEventListener("pointermove", e => {
    if (!mapDrag) return;
    const p = mapSvgPoint(e);
    if (mapDrag.pan) {
      if (Math.abs(p.x - mapDrag.startX) > 5 || Math.abs(p.y - mapDrag.startY) > 5) mapDrag.moved = true;
      if (!mapDrag.moved) return;
      mapView.cx = mapDrag.cx - (p.x - mapDrag.startX);
      mapView.cy = mapDrag.cy - (p.y - mapDrag.startY);
      applyMapView();
      return;
    }
    const node = mapNodeById(mapDrag.id);
    if (!node) return;
    if (Math.abs(p.x - mapDrag.startX) > 5 || Math.abs(p.y - mapDrag.startY) > 5) {
      if (!mapDrag.moved) { mapDrag.moved = true; }
    }
    if (!mapDrag.moved) return;
    let nx = snapCoord(p.x + mapDrag.dx);
    let ny = snapCoord(p.y + mapDrag.dy);
    // Alignment guides: snap to another node's axis when close.
    mapGuides = { v: null, h: null };
    currentMap.nodes.forEach(o => {
      if (o.id === node.id) return;
      if (Math.abs(o.x - nx) <= 5) { nx = o.x; mapGuides.v = o.x; }
      if (Math.abs(o.y - ny) <= 5) { ny = o.y; mapGuides.h = o.y; }
    });
    updateMapGuides();
    nx = Math.max(MAP_WORLD.minX, Math.min(MAP_WORLD.maxX, nx));
    ny = Math.max(MAP_WORLD.minY, Math.min(MAP_WORLD.maxY, ny));
    const dx = nx - node.x, dy = ny - node.y;
    mapDrag.members.forEach(m => {
      const n = mapNodeById(m.id);
      if (!n) return;
      n.x = Math.round(Math.max(MAP_WORLD.minX, Math.min(MAP_WORLD.maxX, n.x + dx)));
      n.y = Math.round(Math.max(MAP_WORLD.minY, Math.min(MAP_WORLD.maxY, n.y + dy)));
    });
    renderMap();
  });
  const endDrag = () => {
    if (!mapDrag) return;
    const d = mapDrag; mapDrag = null;
    mapGuides = { v: null, h: null };
    updateMapGuides();
    if (d.pan) {
      if (!d.moved) selectMapItem(null);
      return;
    }
    if (!d.moved) { selectMapItem("node", d.id); return; }
    mapAfterChange(); // drag finished — one undo step for the whole move
  };
  svg.addEventListener("pointerup", endDrag);
  svg.addEventListener("pointercancel", () => { mapDrag = null; mapGuides = { v: null, h: null }; updateMapGuides(); });
  svg.addEventListener("wheel", e => {
    e.preventDefault();
    const p = mapSvgPoint(e);
    zoomMap(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y);
  }, { passive: false });
}

/* ---------------- Visio UI: injected at init ----------------
   The maps page HTML is generated from index.source.html, which another
   agent is editing right now — so every new control is built here in
   JS and injected into the existing DOM. Nothing in index.source.html,
   gen-pages.mjs or the shared nav is touched. */
const MAP_VISIO_CSS = [
  ".map-visio{margin-bottom:12px}",
  ".map-stencil-row{display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap;margin-bottom:10px}",
  ".map-stencil-label,.map-ctl-label{font-size:11px;font-weight:800;letter-spacing:.08em;color:var(--faint);padding-top:10px;white-space:nowrap}",
  ".map-stencil{display:flex;gap:6px;flex-wrap:wrap}",
  ".map-chip{display:flex;flex-direction:column;align-items:center;gap:2px;background:var(--panel);border:var(--border-w) solid var(--line);border-radius:var(--field-radius);padding:6px 4px 4px;min-width:66px;cursor:grab;color:var(--ink);font-size:11px;font-weight:700;touch-action:none;user-select:none}",
  ".map-chip:hover{border-color:var(--cyan)}",
  ".map-chip:active{cursor:grabbing}",
  ".map-canvas-controls{display:flex;gap:6px;flex-wrap:wrap;align-items:center}",
  ".map-canvas-controls .btn.is-disabled{opacity:.45;pointer-events:none}",
  ".map-ctl-sep{width:1px;height:22px;background:var(--line-bright);margin:0 4px}",
  ".map-zoom-label{font-size:12px;color:var(--muted);min-width:46px;text-align:center;font-weight:700}",
  ".map-port{fill:var(--panel);stroke:var(--cyan);stroke-width:1.5}",
  ".map-guide{stroke:var(--cyan);stroke-width:1;stroke-dasharray:4 4;opacity:.8}",
  ".map-node.multi rect{stroke-dasharray:3 3}",
  ".map-inspector select,.map-inspector textarea{margin-bottom:10px}",
  ".map-inspector textarea{width:100%}"
].join("\n");
function mapChipSVG(type) {
  const st = deviceStyle(type);
  return '<svg viewBox="-55 -28 110 56" width="46" height="24" aria-hidden="true">' +
    mapNodeBodySVG({ type: type }, st, 2, "") +
    '<text y="-4" fill="' + st.color + '" font-size="16" font-weight="800" font-family="monospace" text-anchor="middle">' + esc(st.glyph) + "</text>" +
    "</svg>";
}
function initMapVisio() {
  if (mapVisioReady) return;
  mapVisioReady = true;
  try {
    const prefs = JSON.parse(localStorage.getItem("vv_map_prefs") || "{}");
    if (typeof prefs.grid === "boolean") mapGrid = prefs.grid;
    if (typeof prefs.snap === "boolean") mapSnap = prefs.snap;
  } catch (e) {}
  // Theme-token CSS for the injected controls.
  try {
    if (document.head) {
      const st = document.createElement("style");
      st.id = "mapVisioStyles";
      st.textContent = MAP_VISIO_CSS;
      document.head.appendChild(st);
    }
  } catch (e) {}
  // Grid pattern + guides layer inside the SVG (under links/nodes).
  try { ensureMapLayers(); } catch (e) {}
  // Device-type select: the full stencil list (was 9 types in HTML).
  const sel = $("mapDeviceType");
  if (sel) {
    const cur = sel.value;
    sel.innerHTML = MAP_DEVICE_TYPES.map(d =>
      '<option value="' + esc(d.type) + '"' + (d.type === cur ? " selected" : "") + ">" + esc(d.type) + "</option>").join("");
  }
  // Link media select, next to the link-label box.
  const tools = document.querySelector ? document.querySelector(".map-tools") : null;
  if (tools && !$("mapLinkMedia")) {
    const lab = document.createElement("label");
    lab.className = "map-link-label";
    lab.innerHTML = 'Media <select id="mapLinkMedia" aria-label="Link media">' +
      Object.keys(MAP_MEDIA).map(m => '<option value="' + m + '">' + MAP_MEDIA[m].label + "</option>").join("") + "</select>";
    tools.appendChild(lab);
  }
  // Export SVG + Print buttons, next to the existing export buttons.
  const toolbar = document.querySelector ? document.querySelector(".map-toolbar") : null;
  if (toolbar && !$("mapExportSvgBtn")) {
    const b1 = document.createElement("button");
    b1.type = "button"; b1.id = "mapExportSvgBtn"; b1.className = "btn ghost small";
    b1.textContent = "⬇ Export SVG";
    b1.addEventListener("click", exportCurrentMapSVG);
    toolbar.appendChild(b1);
    const b2 = document.createElement("button");
    b2.type = "button"; b2.id = "mapPrintBtn"; b2.className = "btn ghost small";
    b2.textContent = "⎙ Print";
    b2.addEventListener("click", printCurrentMap);
    toolbar.appendChild(b2);
  }
  // Stencil panel + canvas controls, between .map-tools and the canvas.
  const wrap = document.querySelector ? document.querySelector(".map-canvas-wrap") : null;
  if (wrap && wrap.parentNode && !$("mapVisioBar")) {
    const bar = document.createElement("div");
    bar.className = "map-visio";
    bar.id = "mapVisioBar";
    const chips = MAP_STENCIL_TYPES.map(t =>
      '<button type="button" class="map-chip" data-stencil="' + esc(t) + '" title="Add ' + esc(t) + '">' +
      mapChipSVG(t) + "<span>" + esc(t) + "</span></button>").join("");
    const tplBtns = Object.keys(MAP_TEMPLATES).map(k =>
      '<button type="button" class="btn ghost small" data-template="' + k + '">' + esc(MAP_TEMPLATES[k].name) + "</button>").join("");
    bar.innerHTML =
      '<div class="map-stencil-row"><span class="map-stencil-label">STENCILS</span><div class="map-stencil">' + chips + "</div></div>" +
      '<div class="map-canvas-controls">' +
      '<span class="map-ctl-label">TEMPLATE</span>' + tplBtns +
      '<span class="map-ctl-sep"></span>' +
      '<button type="button" class="btn ghost small" data-map-action="zoom-out" title="Zoom out">−</button>' +
      '<span class="map-zoom-label" id="mapZoomLabel">100%</span>' +
      '<button type="button" class="btn ghost small" data-map-action="zoom-in" title="Zoom in">+</button>' +
      '<button type="button" class="btn ghost small" data-map-action="zoom-fit" title="Fit whole map">Fit</button>' +
      '<button type="button" class="btn ghost small" id="mapGridBtn" data-map-action="grid" aria-pressed="true" title="Show grid">Grid</button>' +
      '<button type="button" class="btn ghost small" id="mapSnapBtn" data-map-action="snap" aria-pressed="true" title="Snap to grid">Snap</button>' +
      '<span class="map-ctl-sep"></span>' +
      '<button type="button" class="btn ghost small" id="mapUndoBtn" data-map-action="undo" title="Undo (Ctrl+Z)">Undo</button>' +
      '<button type="button" class="btn ghost small" id="mapRedoBtn" data-map-action="redo" title="Redo (Ctrl+Y)">Redo</button>' +
      '<button type="button" class="btn ghost small" data-map-action="duplicate" title="Duplicate selected (Ctrl+D)">Duplicate</button>' +
      "</div>";
    wrap.parentNode.insertBefore(bar, wrap);
    bar.addEventListener("click", e => {
      const tpl = e.target && e.target.closest ? e.target.closest("[data-template]") : null;
      if (tpl) { applyMapTemplate(tpl.dataset.template); return; }
      const act = e.target && e.target.closest ? e.target.closest("[data-map-action]") : null;
      if (!act) return;
      const a = act.dataset.mapAction;
      if (a === "zoom-in") zoomMap(1.25);
      else if (a === "zoom-out") zoomMap(1 / 1.25);
      else if (a === "zoom-fit") fitMapView();
      else if (a === "grid") setMapGrid(!mapGrid);
      else if (a === "snap") setMapSnap(!mapSnap);
      else if (a === "undo") undoMap();
      else if (a === "redo") redoMap();
      else if (a === "duplicate") duplicateSelectedMapItems();
    });
    // Stencil drag (or tap) to place: pointerdown on a chip, pointerup
    // over the canvas drops the device there; a plain tap adds it at a
    // free spot near the top of the canvas.
    bar.addEventListener("pointerdown", e => {
      const chip = e.target && e.target.closest ? e.target.closest("[data-stencil]") : null;
      if (!chip) return;
      e.preventDefault();
      const type = chip.dataset.stencil;
      const startX = e.clientX, startY = e.clientY;
      let moved = false;
      const onMove = ev => {
        if (Math.abs(ev.clientX - startX) > 8 || Math.abs(ev.clientY - startY) > 8) moved = true;
      };
      const onUp = ev => {
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", onUp);
        if (moved) {
          try {
            const p = mapSvgPoint(ev);
            if (p.x >= 0 && p.x <= 900 && p.y >= 0 && p.y <= 520) {
              addMapDeviceAt(type, snapCoord(p.x), snapCoord(p.y));
              return;
            }
          } catch (err) {}
          return; // dragged off-canvas: drop nothing
        }
        addMapDeviceAt(type, 450, 110);
      };
      document.addEventListener("pointermove", onMove);
      document.addEventListener("pointerup", onUp);
    });
  }
  // Restore prefs + view, seed the undo history.
  setMapGrid(mapGrid);
  setMapSnap(mapSnap);
  applyMapView();
  resetMapHistory();
  updateUndoRedoButtons();
  // Keyboard: Delete removes the selection, Ctrl+Z / Ctrl+Y undo/redo,
  // Ctrl+D duplicates. Never while typing in a field.
  document.addEventListener("keydown", e => {
    if (!$("mapCanvas")) return; // only the Maps page has a canvas
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === "z" || e.key === "Z") && !e.shiftKey) { e.preventDefault(); undoMap(); }
    else if (mod && (e.key === "y" || (e.key === "Z" && e.shiftKey))) { e.preventDefault(); redoMap(); }
    else if (mod && (e.key === "d" || e.key === "D")) { e.preventDefault(); duplicateSelectedMapItems(); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSelectedMapItem(); }
  });
}
function ensureMapLayers() {
  const svg = $("mapCanvas");
  if (!svg || mapLayersReady) return;
  const NS = "http://www.w3.org/2000/svg";
  const defs = document.createElementNS(NS, "defs");
  const pat = document.createElementNS(NS, "pattern");
  pat.setAttribute("id", "mapGridPattern");
  pat.setAttribute("width", String(MAP_GRID));
  pat.setAttribute("height", String(MAP_GRID));
  pat.setAttribute("patternUnits", "userSpaceOnUse");
  const pp = document.createElementNS(NS, "path");
  pp.setAttribute("d", "M " + MAP_GRID + " 0 H 0 V " + MAP_GRID);
  pp.setAttribute("fill", "none");
  pp.setAttribute("stroke", "rgba(0,255,65,0.10)");
  pp.setAttribute("stroke-width", "0.5");
  pat.appendChild(pp);
  defs.appendChild(pat);
  svg.insertBefore(defs, svg.firstChild);
  const rect = document.createElementNS(NS, "rect");
  rect.setAttribute("id", "mapGridRect");
  rect.setAttribute("x", "-1000"); rect.setAttribute("y", "-1000");
  rect.setAttribute("width", "3000"); rect.setAttribute("height", "3000");
  rect.setAttribute("fill", "url(#mapGridPattern)");
  rect.setAttribute("pointer-events", "none");
  svg.insertBefore(rect, svg.firstChild);
  mapGridRectEl = rect;
  const guides = document.createElementNS(NS, "g");
  guides.setAttribute("id", "mapGuidesLayer");
  guides.setAttribute("pointer-events", "none");
  const links = $("mapLinksLayer");
  if (links) svg.insertBefore(guides, links);
  else svg.appendChild(guides);
  mapGuidesEl = guides;
  mapLayersReady = true;
}

/* Devices planner handoff: the Devices page stores a stack as a map
   under localStorage "vv_devices_stack" and opens this page in a new
   tab. If the key is present, load it as a fresh unsaved map (the user
   hits Save map to keep it) and clear the key so a refresh does not
   re-import it. Nothing happens when the key is absent. */
function checkDevicesStackImport() {
  let raw = null;
  try { raw = localStorage.getItem("vv_devices_stack"); } catch (e) { return; }
  if (!raw) return;
  try { localStorage.removeItem("vv_devices_stack"); } catch (e) { /* keep going */ }
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (e) { return; }
  if (!parsed || parsed.__vinayVaultMap !== true || !Array.isArray(parsed.nodes)) return;
  currentMap = {
    name: parsed.name || "Architecture stack",
    nodes: parsed.nodes.map(normalizeMapNode),
    links: (parsed.links || []).map(normalizeMapLink)
  };
  editingMapRowId = null;
  mapSelected = null; mapSelSet = new Set();
  mapPendingFrom = null;
  const nameEl = $("mapName");
  if (nameEl) nameEl.value = currentMap.name;
  fitMapView();
  renderMap();
  resetMapHistory();
  setMapStatus("Imported \"" + currentMap.name + "\" from the Devices planner (" + currentMap.nodes.length + " devices). Edit it, then Save map.");
  logActivity("[>] imported Devices planner stack as a map: " + currentMap.name);
}

function newMap() {
  currentMap = { name: "", nodes: [], links: [] };
  editingMapRowId = null;
  mapSelected = null; mapSelSet = new Set();
  mapPendingFrom = null;
  const mn = $("mapName");
  if (mn) mn.value = "";
  setMapStatus("");
  fitMapView();
  renderMap();
  resetMapHistory();
  logActivity("[>] new blank map started");
}
function openMap(row) {
  const parsed = parseMapRow(row);
  if (!parsed) { setMapStatus("[!] That map row could not be read.", true); return; }
  if (!$("mapName")) { location.replace(mapUrl(row.id)); return; } // no builder on this page — the map lives on its own page
  currentMap = { name: parsed.name, nodes: parsed.nodes, links: parsed.links };
  editingMapRowId = Number(row.id);
  mapSelected = null; mapSelSet = new Set();
  mapPendingFrom = null;
  $("mapName").value = parsed.name;
  const versions = mapVersionsOf(row).length;
  setMapStatus("Opened \"" + parsed.name + "\"" + (versions > 1 ? " — v" + versions + " (latest). Saving creates a new version." : ".") + " Edit it, then Save map.");
  fitMapView();
  renderMap();
  resetMapHistory();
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
