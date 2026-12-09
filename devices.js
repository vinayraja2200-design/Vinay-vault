/* Vinay Vault — Devices (the encyclopedia + architecture planner).
   Loaded BEFORE script.js (see gen-pages.mjs). All names are plain
   globals. 100% client-side: the device data ships in this file, the
   planner keeps its stacks on this device, and exports either save a
   vault note (insertNote, from script.js) or hand a map to the Network
   Maps page via localStorage. Pure functions (filterDevices,
   compareTable, stackToMarkdown, stackToMap) are testable in
   isolation; initDevices() wires the page's DOM on DOMContentLoaded
   and no-ops on every other page. Split out of script.js like
   tools.js — script.js is already at the Cloudflare Pages
   asset-upload size limit, and each JS file now stays well under
   100 KB.

   DATA RULE: every model in DEVICES was verified against its vendor's
   own datasheet or official product page (see
   ~/workspace/research_notes/devices-news-20261209/). ver: 1 means
   every field on that row was verified; ver: 0 means at least one
   field could not be verified and is marked "unverified" in the UI —
   never guessed.

   USER-ADDED DEVICES: Vinay can add his own models with the "+ Add a
   device" form. Those live in Supabase, NOT in this file: one row per
   device in the notes table, category "Devices", title "<Vendor>
   <Model>", content = JSON with __vinayVaultDevice: true plus every
   field (see devDeviceToRow). The vault's version rule applies —
   editing inserts a new row with the same title+category (newest
   wins), deleting inserts a tombstone row (same title+category, see
   script.js softDeleteRow) so the device lands in Trash and can be
   restored. mergeUserDevices() (called from script.js fetchPosts after
   every sync) loads the newest live device row per title, merges them
   over the shipped encyclopedia — a user copy of a built-in model
   replaces it in the grid/planner/compare, badged "Added by you" —
   and deletes the shadow when its tombstone is the newest row. User
   rows are never "verified" (ver is always 0); the badge is what
   tells them apart. Device rows are stripped from the Knowledge Base
   by script.js latestNotes() via isDeviceRow(). */

/* ---------- analyst reports (vendor tags) ---------- */
var DEV_REPORTS = {
  lan: "Gartner LAN MQ 2025",
  hmf: "Gartner Hybrid Mesh FW 2025",
  dc: "Forrester DC Wave Q3 2026",
  named: "Vinay's pick"
};

/* ---------- vendors: the union of the three reports + Vinay's picks ---------- */
var VENDORS = [
  { id: "cisco", name: "Cisco", reports: ["lan", "hmf", "dc"], focus: "Switching, routing, wireless, security — largest DC share" },
  { id: "arista", name: "Arista", reports: ["lan", "dc"], focus: "Data-centre switching, EOS, CloudVision" },
  { id: "juniper", name: "Juniper Networks", reports: ["lan"], focus: "Routing, switching, Mist AI WLAN, SRX firewalls" },
  { id: "hpe", name: "HPE Aruba", reports: ["lan", "hmf", "dc"], focus: "Aruba CX switching + WLAN; Juniper routing (acquired)" },
  { id: "huawei", name: "Huawei", reports: ["lan", "hmf", "dc"], focus: "Switching, routing, WLAN, firewalls" },
  { id: "fortinet", name: "Fortinet", reports: ["lan", "hmf"], focus: "FortiGate NGFW, FortiSwitch, FortiAP — Security Fabric" },
  { id: "extreme", name: "Extreme Networks", reports: ["lan", "dc"], focus: "Switching, WLAN, cloud-managed" },
  { id: "meter", name: "Meter", reports: ["lan"], focus: "NaaS — cloud-managed networking as a service" },
  { id: "nile", name: "Nile", reports: ["lan"], focus: "NaaS — campus network as a service" },
  { id: "ale", name: "Alcatel-Lucent Enterprise", reports: ["lan", "dc"], focus: "OmniSwitch, Stellar WLAN" },
  { id: "allied", name: "Allied Telesis", reports: ["lan"], focus: "Switching, AlliedWare Plus" },
  { id: "ruckus", name: "CommScope RUCKUS", reports: ["lan"], focus: "RUCKUS WLAN + ICX switching" },
  { id: "h3c", name: "H3C", reports: ["lan", "hmf", "dc"], focus: "Switching, routing, WLAN" },
  { id: "joindigital", name: "Join Digital", reports: ["lan"], focus: "NaaS newcomer" },
  { id: "tplink", name: "TP-Link", reports: ["lan"], focus: "Omada SMB switching + WLAN" },
  { id: "paloalto", name: "Palo Alto Networks", reports: ["hmf"], focus: "NGFW, Prisma, PAN-OS" },
  { id: "checkpoint", name: "Check Point", reports: ["hmf"], focus: "Quantum gateways, Gaia OS" },
  { id: "forcepoint", name: "Forcepoint", reports: ["hmf"], focus: "NGFW, DLP" },
  { id: "sangfor", name: "Sangfor", reports: ["hmf"], focus: "NGFW, HCI" },
  { id: "sonicwall", name: "SonicWall", reports: ["hmf", "named"], focus: "TZ / NSa firewalls" },
  { id: "sophos", name: "Sophos", reports: ["hmf"], focus: "XGS firewalls, SFOS" },
  { id: "watchguard", name: "WatchGuard", reports: ["hmf"], focus: "Firebox firewalls" },
  { id: "nokia", name: "Nokia", reports: ["dc"], focus: "DC switching, SR Linux, routers" },
  { id: "dell", name: "Dell Technologies", reports: ["dc"], focus: "PowerSwitch, OS10" },
  { id: "nvidia", name: "NVIDIA", reports: ["dc"], focus: "Spectrum switches, BlueField DPUs" },
  { id: "zte", name: "ZTE", reports: ["dc"], focus: "Switching, routing" },
  { id: "motorola", name: "Motorola Solutions", reports: ["named"], focus: "WLAN, video, access — enterprise edge" }
];

/* ---------- devices (verified against vendor datasheets; see header) ----------
   type: switch | router | firewall | wireless | dpu | video | naas
   role: wan | core | distribution | access | dc-leaf | dc-spine | firewall | wlan | radio | video
   ver: 1 = every field verified, 0 = at least one field unverified */
var DEVICES = [
  { id: "d1", v: "cisco", fam: "Catalyst 9300", type: "switch", role: "access", model: "C9300-48P", ports: "48x 1G RJ45 + modular uplink", tput: "256 Gbps", poe: "PoE+ 30W/port, 822W default", stack: "StackWise-480, 8 members", os: "IOS XE", mgmt: "Catalyst Center / Meraki", use: "Enterprise access, phones/APs", not: "DC leaf, core, 10G access", src: "https://www.cisco.com/c/en/us/products/collateral/switches/catalyst-9300-series-switches/nb-06-cat9300-ser-data-sheet-cte-en.html", ver: 1 },
  { id: "d2", v: "cisco", fam: "Catalyst 9300", type: "switch", role: "access", model: "C9300-48UXM", ports: "36x 2.5G + 12x mGig 10G UPOE", tput: "580 Gbps", poe: "UPOE 60W/port, 490W default", stack: "StackWise-480, 8 members", os: "IOS XE", mgmt: "Catalyst Center / Meraki", use: "mGig access, Wi-Fi 6 APs", not: "DC leaf, core", src: "https://www.cisco.com/c/en/us/products/collateral/switches/catalyst-9300-series-switches/nb-06-cat9300-ser-data-sheet-cte-en.html", ver: 1 },
  { id: "d3", v: "cisco", fam: "Catalyst 9300X", type: "switch", role: "access", model: "C9300X-48HX", ports: "48x mGig 10G UPOE+", tput: "1760 Gbps", poe: "UPOE+ 90W/port, up to 3290W max", stack: "StackWise-1T 1 Tbps, 8 members", os: "IOS XE", mgmt: "Catalyst Center / Meraki", use: "Wi-Fi 7 access, 90W devices, 100G IPsec edge", not: "DC spine, small-branch budget", src: "https://www.cisco.com/c/en/us/products/collateral/switches/catalyst-9300-series-switches/nb-06-cat9300-ser-data-sheet-cte-en.html", ver: 1 },
  { id: "d4", v: "cisco", fam: "Catalyst 9200", type: "switch", role: "access", model: "C9200-48P", ports: "48x 1G PoE+ + 4x 10G uplink", tput: "unverified", poe: "PoE+ 30W/port, budget unverified", stack: "StackWise-160, 8 members", os: "IOS XE", mgmt: "Catalyst Center / Meraki", use: "Branch access, cost-sensitive closets", not: "mGig, core, DC", src: "https://www.cisco.com/c/en/us/products/collateral/switches/catalyst-9200-series-switches/nb-06-cat9200-ser-data-sheet-cte-en.html", ver: 0 },
  { id: "d5", v: "cisco", fam: "Catalyst 9500", type: "switch", role: "core", model: "C9500-32C", ports: "32x 100G QSFP28", tput: "6.4 Tbps", poe: "none", stack: "StackWise Virtual, 2 members", os: "IOS XE", mgmt: "Catalyst Center / Meraki", use: "Campus core, aggregation", not: "Access PoE, DC spine", src: "https://www.cisco.com/c/en/us/products/collateral/switches/catalyst-9500-series-switches/nb-06-cat9500-ser-data-sheet-cte-en.html", ver: 1 },
  { id: "d6", v: "cisco", fam: "Catalyst 9500X", type: "switch", role: "core", model: "Catalyst 9500X", ports: "28x 40/100G + 8x 400G QSFP-DD", tput: "12.8 Tbps", poe: "none", stack: "StackWise Virtual, 2 members", os: "IOS XE", mgmt: "Catalyst Center / Meraki", use: "Next-gen campus core, 400G edge", not: "Access PoE, small campus", src: "https://www.cisco.com/c/en/us/products/collateral/switches/catalyst-9500-series-switches/nb-06-cat9500-ser-data-sheet-cte-en.html", ver: 1 },
  { id: "d7", v: "cisco", fam: "Catalyst 9600", type: "switch", role: "core", model: "C9606R", ports: "Modular, up to 48x 100G", tput: "25.6 Tbps chassis-ready", poe: "none", stack: "StackWise Virtual", os: "IOS XE", mgmt: "Catalyst Center", use: "Modular campus core/distribution", not: "Access, DC leaf", src: "https://www.cisco.com/c/en/us/products/collateral/switches/catalyst-9600-series-switches/nb-06-cat9600-architecture-cte-en.pdf", ver: 1 },
  { id: "d8", v: "cisco", fam: "Nexus 9300", type: "switch", role: "dc-leaf", model: "N93180YC-FX3", ports: "48x 1/10/25G + 6x 40/100G", tput: "3.6 Tbps", poe: "none", stack: "none; vPC", os: "NX-OS / ACI", mgmt: "DCNM / APIC", use: "DC leaf, ToR, ACI leaf", not: "Campus access, PoE", src: "https://www.cisco.com/c/en/us/products/collateral/switches/nexus-9000-series-switches/datasheet-c78-742283.html", ver: 1 },
  { id: "d9", v: "cisco", fam: "Nexus 9500", type: "switch", role: "dc-spine", model: "N9K-C9516", ports: "Modular, up to 1024x 100G or 256x 400G", tput: "60 Tbps classic; up to 172.8 Tbps newer cards", poe: "none", stack: "none; modular chassis", os: "NX-OS / ACI", mgmt: "DCNM / APIC", use: "DC spine, aggregation, ACI spine", not: "Campus access, small DC", src: "https://www.cisco.com/c/en/us/products/collateral/switches/nexus-9000-series-switches/datasheet-c78-729404.html", ver: 1 },
  { id: "d10", v: "cisco", fam: "ISR 4000", type: "router", role: "wan", model: "ISR4451-X", ports: "4x 1G GE/SFP", tput: "1 Gbps, upgradable 2 Gbps", poe: "none", stack: "none", os: "IOS XE", mgmt: "Catalyst Center / SD-WAN", use: "Large branch WAN edge", not: "DC core, high-speed aggregation", src: "https://www.cisco.com/c/en/us/products/collateral/routers/4000-series-integrated-services-routers-isr/data_sheet-c78-732542.html", ver: 1 },
  { id: "d11", v: "cisco", fam: "ASR 1000", type: "router", role: "wan", model: "ASR1001-X", ports: "6x 1G + 2x 10G", tput: "20 Gbps max (2.5 Gbps default ESP)", poe: "none", stack: "none", os: "IOS XE", mgmt: "Catalyst Center", use: "SP/enterprise WAN edge, aggregation", not: "Branch, campus access", src: "https://www.cisco.com/c/en/us/td/docs/routers/asr1000/install/guide/1001-x/asr1hig-book/router_overview.html", ver: 1 },
  { id: "d12", v: "cisco", fam: "Secure Firewall 3100", type: "firewall", role: "firewall", model: "Secure Firewall 3110", ports: "8x 1G RJ45 + netmod slot", tput: "17 Gbps NGFW", poe: "none", stack: "Clustering up to 16", os: "FTD / ASA", mgmt: "FMC / CDO", use: "Enterprise edge, campus firewall", not: "DC 100G core, branch desktop", src: "https://www.Cisco.com/c/en/us/products/collateral/security/ngips/datasheet-c78-742472.pdf", ver: 1 },
  { id: "d13", v: "cisco", fam: "Secure Firewall 4200", type: "firewall", role: "firewall", model: "Secure Firewall 4245", ports: "8x 25G SFP28 + 2 netmod slots", tput: "140 Gbps NGFW", poe: "none", stack: "Clustering up to 16", os: "FTD / ASA", mgmt: "FMC / CDO", use: "DC/high-perf enterprise firewall", not: "Branch, small office", src: "https://www.Cisco.com/c/en/us/products/collateral/security/ngips/datasheet-c78-742472.pdf", ver: 1 },
  { id: "d14", v: "cisco", fam: "Catalyst 9800", type: "wireless", role: "wlan", model: "C9800-40", ports: "4x 10G", tput: "40 Gbps, 2000 APs / 32K clients", poe: "none", stack: "HA SSO pair", os: "IOS XE", mgmt: "Catalyst Center", use: "Mid-large campus WLAN control", not: "Small site, cloud-only WLAN", src: "https://www.cisco.com/c/en/us/td/docs/wireless/controller/technotes/8-8/b_cisco_catalyst_9800_wireless_controller_series_dg.html", ver: 1 },
  { id: "d15", v: "cisco", fam: "Catalyst 9800", type: "wireless", role: "wlan", model: "C9800-80", ports: "8x 10G", tput: "80 Gbps, 6000 APs / 64K clients", poe: "none", stack: "HA SSO pair", os: "IOS XE", mgmt: "Catalyst Center", use: "Large campus WLAN control", not: "Small site, branch", src: "https://www.cisco.com/c/en/us/td/docs/wireless/controller/technotes/8-8/b_cisco_catalyst_9800_wireless_controller_series_dg.html", ver: 1 },
  { id: "d16", v: "cisco", fam: "Catalyst 9130AX", type: "wireless", role: "wlan", model: "C9130AXI", ports: "Wi-Fi 6 8x8, 1x mGig 5G uplink", tput: "Up to 10 Gbps PHY (5 GHz)", poe: "Powered by PoE (UPOE)", stack: "none", os: "IOS XE", mgmt: "Catalyst 9800 / Center", use: "High-density Wi-Fi 6 indoor", not: "Outdoor, low-density budget", src: "https://www.cisco.com/c/en/us/products/collateral/wireless/catalyst-9100ax-access-points/nb-06-cat-9130-ser-ap-ds-cte-en.html", ver: 1 },
  { id: "d17", v: "arista", fam: "7050X4", type: "switch", role: "dc-leaf", model: "7050DX4-32S", ports: "32x 400G QSFP-DD + 2x SFP+", tput: "12.8 Tbps", poe: "none", stack: "none; MLAG", os: "EOS", mgmt: "CloudVision", use: "400G DC leaf/spine", not: "Campus access, PoE", src: "https://www.arista.com/en/products/7050x4-series", ver: 1 },
  { id: "d18", v: "arista", fam: "7050X4", type: "switch", role: "dc-leaf", model: "7050X4-48Y-4DF", ports: "48x 25G SFP28 + 4x 400G", tput: "2.8 Tbps", poe: "none", stack: "none; MLAG", os: "EOS", mgmt: "CloudVision", use: "25G server leaf", not: "400G spine, campus PoE", src: "https://www.arista.com/en/products/7050x4-series", ver: 1 },
  { id: "d19", v: "arista", fam: "7280R3A fixed", type: "switch", role: "dc-spine", model: "7280R3A", ports: "Up to 54x 400G", tput: "21.6 Tbps", poe: "none", stack: "none; MLAG", os: "EOS", mgmt: "CloudVision", use: "Deep-buffer routing, peering, DCI", not: "Campus access, PoE", src: "https://www.arista.com/assets/data/pdf/Datasheets/7280R3A-Datasheet.pdf", ver: 1 },
  { id: "d20", v: "arista", fam: "7280R3A modular", type: "switch", role: "dc-spine", model: "7280R3A modular (7289R3A)", ports: "Up to 144x 100G or 36x 400G", tput: "14.4 Tbps", poe: "none", stack: "none; modular", os: "EOS", mgmt: "CloudVision", use: "Modular SP/DC edge routing", not: "Campus access, fixed leaf", src: "https://www.arista.com/assets/data/pdf/Datasheets/7280R3A-Modular-Datasheet.pdf", ver: 1 },
  { id: "d21", v: "arista", fam: "7280R4", type: "switch", role: "dc-spine", model: "7280R4", ports: "32x 800G", tput: "25.6 Tbps", poe: "none", stack: "none; MLAG", os: "EOS", mgmt: "CloudVision", use: "800G AI/cloud spine", not: "Campus access, PoE", src: "https://www.arista.com/en/products/7800r4-series", ver: 0 },
  { id: "d22", v: "arista", fam: "7800R4", type: "switch", role: "dc-spine", model: "7816R4", ports: "Modular, up to 576x 800G", tput: "460 Tbps (920 Tbps FDX)", poe: "none", stack: "none; modular", os: "EOS", mgmt: "CloudVision", use: "AI cluster / cloud universal spine", not: "Campus, small DC", src: "https://www.arista.com/assets/data/pdf/Datasheets/7800R4-Series-Data-Center-Switch-Router.pdf", ver: 1 },
  { id: "d23", v: "arista", fam: "720XP", type: "switch", role: "access", model: "CCS-720XP-48ZC2", ports: "40x mGig 2.5G 30W + 8x mGig 5G 60W + 4x 25G + 2x 100G", tput: "880 Gbps FDX", poe: "PoE+/PoE++ 30/60W per port", stack: "none; MLAG", os: "EOS", mgmt: "CloudVision / CMP", use: "Campus PoE access, IoT", not: "DC leaf/spine", src: "https://www.arista.com/assets/data/pdf/Datasheets/CCS-720XP-Datasheet.pdf", ver: 1 },
  { id: "d24", v: "arista", fam: "720XP", type: "switch", role: "access", model: "CCS-720XP-48TXH-2C-S", ports: "48x mGig 10G 90W + 4x 25G + 2x 100G", tput: "1560 Gbps FDX", poe: "90W 802.3bt per port", stack: "none; MLAG", os: "EOS", mgmt: "CloudVision / CMP", use: "10G mGig access, Wi-Fi 7 APs", not: "DC leaf, budget access", src: "https://www.arista.com/assets/data/pdf/Datasheets/CCS-720XP-Datasheet.pdf", ver: 1 },
  { id: "d25", v: "arista", fam: "Cognitive Wi-Fi", type: "wireless", role: "wlan", model: "C-360", ports: "Wi-Fi 6E tri-band 4x4:4, 2x 10G PoE ports", tput: "Up to 4.8 Gbps per 5/6 GHz radio", poe: "Powered by PoE++", stack: "none", os: "CloudVision CUE", mgmt: "CloudVision CUE", use: "High-density Wi-Fi 6E indoor", not: "Outdoor, controller-based WLAN", src: "https://sit.www.arista.com/assets/data/pdf/Datasheets/Arista-C-360-Datasheet.pdf", ver: 1 },
  { id: "d26", v: "arista", fam: "Cognitive Wi-Fi", type: "wireless", role: "wlan", model: "C-460", ports: "Wi-Fi 7 tri-band 4x4:4, 2x 10G PoE++ ports", tput: "Up to 11.5 Gbps (6 GHz radio)", poe: "Powered by PoE++", stack: "none", os: "CloudVision CUE", mgmt: "CloudVision CUE", use: "High-density Wi-Fi 7 indoor", not: "Outdoor, controller-based WLAN", src: "https://www.dataswitchstore.co.uk/datasheets/c-460.pdf", ver: 0 },
  { id: "d27", v: "juniper", fam: "EX4300", type: "switch", role: "access", model: "EX4300-48T", ports: "48x 1G + 4x 40G QSFP+", tput: "320 Gbps Virtual Chassis backplane", poe: "none", stack: "Virtual Chassis, 10 members", os: "Junos OS", mgmt: "Mist Wired Assurance", use: "Campus/branch access, aggregation", not: "mGig, DC leaf", src: "https://dn790009.ca.archive.org/0/items/manualzilla-id-7115283/7115283.pdf", ver: 0 },
  { id: "d28", v: "juniper", fam: "EX4400", type: "switch", role: "access", model: "EX4400-48MP", ports: "12x mGig 10G + 36x 2.5G + 2x 100G VC", tput: "1020 Gbps bidir", poe: "90W 802.3bt, 2200W budget", stack: "Virtual Chassis, 10 members", os: "Junos OS", mgmt: "Mist Wired Assurance", use: "mGig campus access, Wi-Fi 7 ready", not: "DC spine, chassis core", src: "https://networkingdocs.hpe.com/documentation/us/en/hardware/ex4400/topics/topic-map/ex4400-system-overview.html", ver: 1 },
  { id: "d29", v: "juniper", fam: "EX4400", type: "switch", role: "access", model: "EX4400-48MXP", ports: "48x mGig (12x 10G + 36x 2.5G) + 2x 100G VC", tput: "1020 Gbps bidir", poe: "90W 802.3bt, 3600W budget", stack: "Virtual Chassis, 10 members", os: "Junos OS", mgmt: "Mist Wired Assurance", use: "High-power PoE access, smart building", not: "DC spine", src: "https://networkingdocs.hpe.com/documentation/us/en/hardware/ex4400/topics/topic-map/ex4400-system-overview.html", ver: 1 },
  { id: "d30", v: "juniper", fam: "QFX5120", type: "switch", role: "dc-leaf", model: "QFX5120-48Y", ports: "48x 25G + 8x 100G", tput: "4 Tbps bidir", poe: "none", stack: "Virtual Chassis, 2 members", os: "Junos OS", mgmt: "Mist / Apstra", use: "DC leaf, campus distribution", not: "Campus PoE access", src: "https://webobjects2.cdw.com/is/content/CDW/cdw/on-domain-ca/pdfs/brand/juniper/qfx5120-ethernet-switch-datasheet-aoda.pdf?cm_mmc=vanity-_-brands-_-NA-_-NA", ver: 0 },
  { id: "d31", v: "juniper", fam: "QFX5120", type: "switch", role: "dc-spine", model: "QFX5120-32C", ports: "32x 40/100G QSFP28", tput: "6.4 Tbps bidir", poe: "none", stack: "Virtual Chassis, 2 members", os: "Junos OS", mgmt: "Mist / Apstra", use: "Small-medium DC spine, aggregation", not: "Campus access, PoE", src: "https://webobjects2.cdw.com/is/content/CDW/cdw/on-domain-ca/pdfs/brand/juniper/qfx5120-ethernet-switch-datasheet-aoda.pdf?cm_mmc=vanity-_-brands-_-NA-_-NA", ver: 0 },
  { id: "d32", v: "juniper", fam: "MX", type: "router", role: "wan", model: "MX204", ports: "8x 10G SFP+ + 4x 100G QSFP28", tput: "400 Gbps", poe: "none", stack: "none; single RE", os: "Junos OS", mgmt: "Paragon Automation", use: "Compact SP/enterprise edge, peering", not: "Campus access, large core", src: "https://www.spectra.com/wp-content/uploads/mx-204-240-480-960-series-universal-routing-platforms-datasheet.pdf", ver: 0 },
  { id: "d33", v: "juniper", fam: "MX", type: "router", role: "core", model: "MX960", ports: "Modular 11 MPC slots, up to 120x 100G", tput: "12 Tbps", poe: "none", stack: "none; modular chassis", os: "Junos OS", mgmt: "Paragon Automation", use: "SP core/edge, large enterprise WAN", not: "Branch, campus access", src: "https://www.spectra.com/wp-content/uploads/mx-204-240-480-960-series-universal-routing-platforms-datasheet.pdf", ver: 0 },
  { id: "d34", v: "juniper", fam: "MX", type: "router", role: "wan", model: "MX10003", ports: "2 MPC slots, 24x 100G", tput: "unverified (conflicting 1.2T vs 2.4T claims)", poe: "none", stack: "none; modular", os: "Junos OS", mgmt: "Paragon Automation", use: "Compact high-density edge", not: "Campus access, branch", src: "https://www.scribd.com/presentation/413137350/MX10003-MX204", ver: 0 },
  { id: "d35", v: "juniper", fam: "SRX", type: "firewall", role: "firewall", model: "SRX1500", ports: "16x 1G (12 Cu + 4 SFP) + 4x 10G", tput: "9 Gbps FW (large packets)", poe: "none", stack: "Chassis cluster", os: "Junos OS", mgmt: "Security Director / Mist", use: "Campus/mid-enterprise edge firewall", not: "DC 100G, small branch", src: "https://www.slideshare.net/slideshow/securityproductscomparisonchartpdf/254938624", ver: 0 },
  { id: "d36", v: "juniper", fam: "SRX", type: "firewall", role: "firewall", model: "SRX4100", ports: "8x 1G/10G SFP+", tput: "40 Gbps FW (large packets)", poe: "none", stack: "Chassis cluster", os: "Junos OS", mgmt: "Security Director / Mist", use: "DC/large-enterprise firewall", not: "Branch, small office", src: "https://www.slideshare.net/slideshow/securityproductscomparisonchartpdf/254938624", ver: 0 },
  { id: "d37", v: "juniper", fam: "SRX", type: "firewall", role: "firewall", model: "SRX4600", ports: "8x 10G + 4x 40/100G QSFP28", tput: "95 Gbps FW (2020 DS); newer 400G IMIX claims unverified", poe: "none", stack: "Chassis cluster", os: "Junos OS", mgmt: "Security Director / Mist", use: "High-perf DC firewall", not: "Branch, campus access", src: "https://www.townsendassets.com/collections/juniper-srx", ver: 0 },
  { id: "d38", v: "juniper", fam: "Mist AP", type: "wireless", role: "wlan", model: "AP43", ports: "Wi-Fi 6 4x4:4 tri-radio", tput: "2.4 Gbps (5 GHz) + 1.148 Gbps (2.4 GHz)", poe: "Powered by PoE", stack: "none", os: "Mist cloud", mgmt: "Mist AI", use: "Enterprise Wi-Fi 6 indoor, location", not: "Outdoor, controller WLAN", src: "https://juniper.vn/public/cuploads/files/ap43-access-point-datasheet.pdf", ver: 0 },
  { id: "d39", v: "juniper", fam: "Mist AP", type: "wireless", role: "wlan", model: "AP45", ports: "Wi-Fi 6E tri-band 4x4:4 + dedicated 4th radio", tput: "unverified", poe: "Powered by PoE", stack: "none", os: "Mist cloud", mgmt: "Mist AI", use: "High-density Wi-Fi 6E indoor", not: "Outdoor, controller WLAN", src: "https://inquirecontent2.ingrammicro.com/Manufacturer-Brochure/1071829644.pdf", ver: 0 },
  { id: "d40", v: "hpe", fam: "CX 6100", type: "switch", role: "access", model: "CX 6100 48G PoE (JL675A)", ports: "48x 1G + 4x 1/10G SFP+", tput: "176 Gbps", poe: "PoE+ 30W/port, 370W budget", stack: "none; standalone", os: "AOS-CX", mgmt: "Aruba Central", use: "Entry branch/SMB access", not: "Aggregation, mGig, core", src: "https://www.hpe.com/psnow/doc/a00021859enw.html?jumpid=in_pdp-psnow-qs", ver: 1 },
  { id: "d41", v: "hpe", fam: "CX 6300", type: "switch", role: "access", model: "CX 6300M 48p Smart Rate (S0E91A)", ports: "48x Smart Rate 1/2.5/5/10G + 4x 100G QSFP28", tput: "Up to 1760 Gbps", poe: "90W 802.3bt per port", stack: "VSF, 10 members", os: "AOS-CX", mgmt: "Aruba Central", use: "Stackable access/aggregation, Wi-Fi 7", not: "DC spine, chassis core", src: "https://www.hpe.com/us/en/collaterals/collateral.a00073540enw.html", ver: 1 },
  { id: "d42", v: "hpe", fam: "CX 6400", type: "switch", role: "core", model: "CX 6405 (R0X26A)", ports: "Modular 5-slot chassis", tput: "14 Tbps", poe: "60W PoE on line cards, budget unverified", stack: "VSX, 2 chassis", os: "AOS-CX", mgmt: "Aruba Central", use: "Campus aggregation/core, modular", not: "Small branch, DC spine", src: "https://www.hpe.com/us/en/collaterals/collateral.a00073541enw.html", ver: 0 },
  { id: "d43", v: "hpe", fam: "CX 6400", type: "switch", role: "core", model: "CX 6410 (R0X27A)", ports: "Modular 10-slot chassis", tput: "Up to 28 Tbps", poe: "60W PoE on line cards, budget unverified", stack: "VSX, 2 chassis", os: "AOS-CX", mgmt: "Aruba Central", use: "Large campus core, high-density", not: "Small branch, DC leaf", src: "https://www.hpe.com/us/en/collaterals/collateral.a00073541enw.html", ver: 0 },
  { id: "d44", v: "hpe", fam: "CX 8325", type: "switch", role: "core", model: "CX 8325-48Y8C", ports: "48x 25G + 8x 40/100G", tput: "6.4 Tbps", poe: "none", stack: "VSX, 2 chassis", os: "AOS-CX", mgmt: "Aruba Central / Fabric Composer", use: "Campus core/aggregation, DC ToR", not: "Access PoE", src: "https://www.hpe.com/psnow/generateDDS/HPE%20Aruba%20Networking%20CX%208325P%2032p%20QSFP28%2040G100G%20Back-to-Front%206xFan%202xAC%20PSU%20TAA%20Bundle%20data%20sheet-PSN1014824500FREN.pdf?oid=1014824500&cc=FR&lc=EN&softroll=0&prelaunch=false&print=&section=&prelaunchSection=&softrollSection=&deepLink=&utm_source=&utm_medium=&utm_campaign=&utm_content=&utm_term=&isLinearized=false&contentDisposition=attachment", ver: 1 },
  { id: "d45", v: "hpe", fam: "CX 8325", type: "switch", role: "core", model: "CX 8325-32C", ports: "32x 40/100G QSFP28", tput: "6.4 Tbps", poe: "none", stack: "VSX, 2 chassis", os: "AOS-CX", mgmt: "Aruba Central / Fabric Composer", use: "Campus core, DC leaf/spine", not: "Access PoE", src: "https://www.hpe.com/psnow/generateDDS/HPE%20Aruba%20Networking%20CX%208325P%2032p%20QSFP28%2040G100G%20Back-to-Front%206xFan%202xAC%20PSU%20TAA%20Bundle%20data%20sheet-PSN1014824500FREN.pdf?oid=1014824500&cc=FR&lc=EN&softroll=0&prelaunch=false&print=&section=&prelaunchSection=&softrollSection=&deepLink=&utm_source=&utm_medium=&utm_campaign=&utm_content=&utm_term=&isLinearized=false&contentDisposition=attachment", ver: 1 },
  { id: "d46", v: "hpe", fam: "CX 8400", type: "switch", role: "core", model: "CX 8400", ports: "Modular 8U chassis, 1/10/25/40/100G line cards", tput: "19.2 Tbps", poe: "none", stack: "VSX, 2 chassis", os: "AOS-CX", mgmt: "Aruba Central", use: "Carrier-class campus core, DC fabric", not: "Small campus, access", src: "https://www.also.com/ec/cms5/en_1010/1010_anbieter/hpe-portal/products-and-solutions/2-3-aruba-network/2-3-2-datacentre-networking/2-3-2-1-switches/index.jsp", ver: 0 },
  { id: "d47", v: "hpe", fam: "CX 9300", type: "switch", role: "dc-spine", model: "CX 9300-32D", ports: "32x 100/200/400G QSFP-DD", tput: "25.6 Tbps", poe: "none", stack: "VSX, 2 chassis", os: "AOS-CX", mgmt: "Aruba Central / Fabric Composer", use: "High-density DC leaf/spine, AI fabric", not: "Campus access, PoE", src: "https://www.hpe.com/psnow/generateDDS/HPE%20Aruba%20Networking%20CX%209300%20Switch%20Series%20data%20sheet-PSN1014667999THEN.pdf?oid=1014667999&cc=TH&lc=EN&softroll=0&prelaunch=false&print=&section=&prelaunchSection=&softrollSection=&deepLink=&utm_source=&utm_medium=&utm_campaign=&utm_content=&utm_term=", ver: 1 },
  { id: "d48", v: "hpe", fam: "CX 10000", type: "switch", role: "dc-leaf", model: "CX 10000", ports: "48x 10/25G + 6x 40/100G", tput: "3.6 Tbps switching; 800G DPU firewall", poe: "none", stack: "VSX, 2 chassis", os: "AOS-CX", mgmt: "Aruba Central", use: "DC edge with inline firewall/segmentation", not: "Campus access, standalone NGFW", src: "https://www.hpe.com/psnow/downloadDoc/Products%20and%20solutions%20brochure—For%20enterprise%20and%20commercial%20markets-a00041557enw.pdf?id=a00041557enw&isFutureVersion=true&ver=16&form=false&preview=false&print=&hf=regular&r=§ion=&prelaunchSection=&softrollSection=&deepLink=&utm_source=&utm_medium=&utm_campaign=&utm_content=&utm_term=&originalObjectName=a00041557ese", ver: 1 },
  { id: "d49", v: "hpe", fam: "Campus AP 510", type: "wireless", role: "wlan", model: "AP-515", ports: "Wi-Fi 6 4x4 (5 GHz) / 2x2 (2.4 GHz), 2.5G + 1G uplinks", tput: "2.69 Gbps combined max", poe: "Powered by PoE+", stack: "none", os: "AOS 10 / Instant", mgmt: "Aruba Central", use: "Enterprise Wi-Fi 6 office/classroom", not: "Outdoor, Wi-Fi 6E", src: "https://www.hpe.com/psnow/generateDDS/HPE%20Aruba%20Networking%20AP-515%20(US)%20TAA%20Dual%20Radio%204x42x2%20802.11ax%20Internal%20Ants%20Unified%20Campus%20AP%20data%20sheet-PSN1011094579THEN.pdf?oid=1011094579&cc=TH&lc=EN&softroll=0&prelaunch=false&print=§ion=&prelaunchSection=&softrollSection=&deepLink=&utm_source=&utm_medium=&utm_campaign=&utm_content=&utm_term=&isLinearized=false&contentDisposition=attachment", ver: 1 },
  { id: "d50", v: "hpe", fam: "Campus AP 630", type: "wireless", role: "wlan", model: "AP-635", ports: "Wi-Fi 6E tri-band 2x2:2, 2x 2.5G uplinks", tput: "3.9 Gbps combined max", poe: "Powered by PoE (802.3at)", stack: "none", os: "AOS 10 / Instant", mgmt: "Aruba Central", use: "Wi-Fi 6E campus, high-density", not: "Outdoor, Wi-Fi 7", src: "https://www.hpe.com/psnow/downloadDoc/Products%20and%20solutions%20brochure—For%20enterprise%20and%20commercial%20markets-a00041557enw.pdf?id=a00041557enw&isFutureVersion=true&ver=16&form=false&preview=false&print=&hf=regular&r=§ion=&prelaunchSection=&softrollSection=&deepLink=&utm_source=&utm_medium=&utm_campaign=&utm_content=&utm_term=&originalObjectName=a00041557ese", ver: 1 },
  { id: "d51", v: "fortinet", fam: "FortiGate", type: "firewall", role: "firewall", model: "FortiGate 100F", ports: "12x GE RJ45 + 4x GE SFP + 2x 10GE SFP+ + 2x GE WAN", tput: "FW 20 Gbps; threat 1 Gbps", poe: "None", stack: "N/A - HA A-P/A-A", os: "FortiOS", mgmt: "FortiManager / GUI / CLI", use: "Mid-size branch / campus NGFW + SD-WAN", not: "Hyperscale DC / >1 Gbps inspected", src: "https://cadgulf.com/wp-content/uploads/2022/05/Fortinet-FortiGate-100F-FG-100F-datasheet.pdf", ver: 0 },
  { id: "d52", v: "fortinet", fam: "FortiGate", type: "firewall", role: "firewall", model: "FortiGate 1800F", ports: "16x GE RJ45 + 8x GE SFP + 12x 25GE SFP28 + 4x 100GE QSFP28", tput: "FW 198 Gbps; threat 15 Gbps", poe: "None", stack: "N/A - HA A-P/A-A", os: "FortiOS", mgmt: "FortiManager / GUI / CLI", use: "Large enterprise / DC edge NGFW", not: "Small branch / low-budget site", src: "https://fortinet.xpertbuy.com/products/fg-1800f-dc", ver: 0 },
  { id: "d53", v: "fortinet", fam: "FortiGate", type: "firewall", role: "firewall", model: "FortiGate 4200F", ports: "8x 100GE QSFP28 + 16x 25GE SFP28 + 2x HA + 2x AUX", tput: "FW 800 Gbps; threat 45 Gbps", poe: "None", stack: "N/A - HA A-P/A-A", os: "FortiOS", mgmt: "FortiManager / GUI / CLI", use: "Hyperscale DC / carrier edge NGFW", not: "Branch / campus access", src: "https://firewall.com.my/product/fortigate-4200f/", ver: 0 },
  { id: "d54", v: "fortinet", fam: "FortiSwitch Secure Access", type: "switch", role: "access", model: "FortiSwitch 148F", ports: "48x GE RJ45 + 4x 10GE SFP+", tput: "176 Gbps switching", poe: "None", stack: "FortiLink; 4-unit stack", os: "FortiSwitchOS", mgmt: "FortiGate FortiLink / GUI / CLI", use: "Campus access, no PoE needed", not: "PoE devices / DC ToR", src: "https://firewall.com.my/product/fortiswitch-148f/", ver: 0 },
  { id: "d55", v: "fortinet", fam: "FortiSwitch Secure Access", type: "switch", role: "access", model: "FortiSwitch 148F-POE", ports: "48x GE RJ45 + 4x 10GE SFP+", tput: "176 Gbps switching", poe: "PoE+ 24 ports 370W", stack: "FortiLink; 4-unit stack", os: "FortiSwitchOS", mgmt: "FortiGate FortiLink / GUI / CLI", use: "Campus access powering phones/APs/cameras", not: "10G access / DC ToR", src: "https://firewall.com.my/product/fortiswitch-148f-poe/", ver: 0 },
  { id: "d56", v: "fortinet", fam: "FortiSwitch Data Center", type: "switch", role: "dc-leaf", model: "FortiSwitch 1024D", ports: "24x GE/10GE SFP+", tput: "480 Gbps switching", poe: "None", stack: "unverified", os: "FortiSwitchOS", mgmt: "FortiGate FortiLink / GUI / CLI", use: "DC ToR / 10G server access", not: "PoE access / campus edge", src: "https://www.3sc.ae/3SC%20Solutions/FortiSwitch_Data_Center_Series.pdf", ver: 0 },
  { id: "d57", v: "fortinet", fam: "FortiAP", type: "wireless", role: "wlan", model: "FortiAP 431F", ports: "1x 2.5GbE + 1x 1GbE RJ45", tput: "Wi-Fi 6 up to 1147+2402 Mbps", poe: "802.3at PD in", stack: "N/A", os: "FortiOS / FortiAP Cloud", mgmt: "FortiGate WLAN ctrl / FortiAP Cloud", use: "High-density indoor Wi-Fi 6", not: "Outdoor / Wi-Fi 6E", src: "https://docs.fortinet.com/document/fortilan-cloud/24.2.0/fortilan-cloud-wi-fi-concept-guide/538598", ver: 1 },
  { id: "d58", v: "paloalto", fam: "PA-400 Series", type: "firewall", role: "firewall", model: "PA-440", ports: "8x 1GbE RJ45", tput: "FW 2.4 Gbps; threat 1.2 Gbps", poe: "None", stack: "N/A - HA A-P", os: "PAN-OS", mgmt: "Panorama / Web UI / CLI", use: "Small branch / retail NGFW", not: "Multi-gig / DC edge", src: "https://networkdevicesinc.com/products/pan-pa-440", ver: 0 },
  { id: "d59", v: "paloalto", fam: "PA-1400 Series", type: "firewall", role: "firewall", model: "PA-1410", ports: "8x 1GbE + 4x 1/2.5/5GbE PoE + 6x 1G SFP + 4x 10G SFP+", tput: "FW 8.5 Gbps; threat 4.5 Gbps", poe: "4 ports 151W 90W/port", stack: "N/A - HA A-P", os: "PAN-OS", mgmt: "Panorama / Web UI / CLI", use: "Branch / midsize NGFW with PoE APs", not: "DC core / 25G+ edge", src: "https://networkdevicesinc.com/products/pan-pa-1410", ver: 0 },
  { id: "d60", v: "paloalto", fam: "PA-3400 Series", type: "firewall", role: "firewall", model: "PA-3410", ports: "12x 1/2.5/5/10GbE + 10x 1/10G SFP+ + 4x 25G SFP28", tput: "FW 14 Gbps; threat 7.5 Gbps", poe: "None", stack: "N/A - HA / NGFW cluster", os: "PAN-OS", mgmt: "Panorama / Web UI / CLI", use: "Campus / high-speed internet edge", not: "Hyperscale DC / 100G core", src: "https://networkdevicesinc.com/products/pan-pa-3410", ver: 0 },
  { id: "d61", v: "paloalto", fam: "PA-5400 Series", type: "firewall", role: "firewall", model: "PA-5450", ports: "Per NC card 4x 10G Cu + 12x 1/10G SFP+ + 2x 40/100G QSFP28", tput: "FW 200 Gbps; threat 189 Gbps", poe: "None", stack: "N/A - HA / NGFW cluster", os: "PAN-OS", mgmt: "Panorama / Web UI / CLI", use: "Hyperscale DC / internet edge / segmentation", not: "Branch / small campus", src: "https://www.paloaltonetworks.com/resources/datasheets/pa-5450-series", ver: 1 },
  { id: "d62", v: "paloalto", fam: "PA-7500 Series", type: "firewall", role: "firewall", model: "PA-7500", ports: "Per NPC 8x QSFP-DD 400G + 12x SFP-DD", tput: "FW 1.5 Tbps; threat 1.44 Tbps", poe: "None", stack: "N/A - HA / clustering", os: "PAN-OS", mgmt: "Panorama / Web UI / CLI", use: "Hyperscale DC / service provider core", not: "Any branch / campus / SMB", src: "https://www.paloaltonetworks.com/network-security/hardware-firewall-innovations.html", ver: 1 },
  { id: "d63", v: "checkpoint", fam: "Quantum Spark", type: "firewall", role: "firewall", model: "Quantum Spark 1900", ports: "18x 1GbE + 2x 2.5GbE + 4x 10GbE SFP+ + WAN/DMZ 1GbE", tput: "FW 16 Gbps; threat 4 Gbps", poe: "None", stack: "N/A - HA", os: "R81", mgmt: "SmartConsole / SMB cloud mgmt", use: "Larger SMB / branch NGFW", not: "Enterprise DC / hyperscale", src: "https://www.checkpoint.com/jp/downloads/products/quantum-spark-1900-2000-datasheet.pdf", ver: 1 },
  { id: "d64", v: "checkpoint", fam: "Quantum Enterprise", type: "firewall", role: "firewall", model: "Quantum 6900", ports: "10x 1GbE base; Plus +4x 10G SFP+; 2 expansion slots", tput: "FW 37 Gbps; threat 7.4 Gbps", poe: "None", stack: "N/A - ClusterXL HA", os: "Gaia / R81", mgmt: "SmartConsole / Smart-1", use: "Enterprise campus / branch NGFW", not: "Hyperscale DC / 100G edge", src: "https://www.aquaorange.co.th/wp-content/uploads/2023/07/6900-security-gateway-datasheet.pdf", ver: 0 },
  { id: "d65", v: "checkpoint", fam: "Quantum Enterprise", type: "firewall", role: "firewall", model: "Quantum 16000", ports: "10x 1GbE base; Plus +8x 10G SFP+", tput: "FW 58 Gbps; threat 12 Gbps", poe: "None", stack: "N/A - ClusterXL / Maestro", os: "Gaia / R81", mgmt: "SmartConsole / Smart-1", use: "Enterprise DC NGFW", not: "SMB / branch / 100G core", src: "https://checkpoint.com/kr/downloads/products/16000-security-gateway-datasheet.pdf", ver: 1 },
  { id: "d66", v: "checkpoint", fam: "Quantum Lightspeed", type: "firewall", role: "firewall", model: "Quantum Lightspeed QLS650", ports: "2x 1GbE + 8x 10G SFP+ + 6x 100G QSFP28", tput: "FW 650 Gbps; NGFW 91.65 Gbps", poe: "None", stack: "N/A - ClusterXL / Maestro", os: "Gaia / R81", mgmt: "SmartConsole / Smart-1", use: "Ultra-low-latency DC / HPC firewall", not: "Branch / campus / SMB", src: "http://checkpoint.com/fr/downloads/products/qls650-lightspeed-firewall-datasheet.pdf", ver: 1 },
  { id: "d67", v: "sonicwall", fam: "TZ Series Gen 7", type: "firewall", role: "firewall", model: "TZ670", ports: "8x 1GbE + 2x 10GbE SFP+", tput: "FW 5 Gbps; threat 2.5 Gbps", poe: "None", stack: "N/A - HA", os: "SonicOS 7", mgmt: "NSM / Web UI / CLI", use: "SMB / SD-Branch desktop NGFW", not: "Large enterprise / DC", src: "https://www.sonicwall.com/resources/datasheet/datasheet-sonicwall-tz-series-gen-7", ver: 1 },
  { id: "d68", v: "sonicwall", fam: "NSa Series Gen 7", type: "firewall", role: "firewall", model: "NSa 5700", ports: "24x 1GbE + 6x 10G SFP+ + 2x 10G RJ45", tput: "FW 28 Gbps; threat 15 Gbps", poe: "None", stack: "N/A - HA A-P", os: "SonicOS 7", mgmt: "NSM / Web UI / CLI", use: "Mid-large enterprise / campus NGFW", not: "Hyperscale DC / 100G edge", src: "https://networkdevicesinc.com/products/02-ssc-4330", ver: 0 },
  { id: "d69", v: "sonicwall", fam: "NSsp Series Gen 7", type: "firewall", role: "firewall", model: "NSsp 15700", ports: "16x 10G SFP+ + 4x 40G QSFP+ + 6x 100G QSFP28", tput: "FW 105 Gbps; threat 82 Gbps", poe: "None", stack: "N/A - HA A-P", os: "SonicOSX 7", mgmt: "NSM / Web UI / CLI", use: "Large enterprise / DC / carrier NGFW", not: "SMB / branch", src: "https://assets-cms.sonicwall.com/v3/assets/blt281ecbfc2563bf9b/bltbbac451c0e2b0cdc/6adfba639a96c31d13b179b0/Gen_7_NSsp_Datasheet_SonicWall.pdf", ver: 1 },
  { id: "d70", v: "sonicwall", fam: "SonicWall Switch SW14", type: "switch", role: "access", model: "SWS14-48FPOE", ports: "48x GE RJ45 + 4x 10G SFP+", tput: "176 Gbps switching", poe: "PoE+ 48 ports 740W", stack: "Yes - stackable", os: "unverified", mgmt: "Firewall / NSM / WNM", use: "SD-Branch access powering APs/phones", not: "DC ToR / 25G access", src: "https://assets-cms.sonicwall.com/v3/assets/blt281ecbfc2563bf9b/blte3a8e08dc716328e/6aedf3e4d194d6ee02d444d0/SonicWall_SWS12-SWS14_Switches.pdf", ver: 0 },
  { id: "d71", v: "sonicwall", fam: "SonicWave 600 Series", type: "wireless", role: "wlan", model: "SonicWave 641", ports: "1x 2.5GbE RJ45", tput: "Wi-Fi 6 up to 4.8 Gbps", poe: "802.3at PD in", stack: "N/A", os: "SonicOS-managed", mgmt: "Firewall / WNM / Cloud", use: "Indoor high-density Wi-Fi 6", not: "Outdoor / Wi-Fi 6E/7", src: "https://maincdn.getuniqcli.com/products/sonicwall-inc/03-ssc-0326/docs/0.pdf", ver: 0 },
  { id: "d72", v: "huawei", fam: "NetEngine AR6000", type: "router", role: "wan", model: "NetEngine AR6140E-9G-2AC", ports: "2x GE WAN SFP + 2x GE WAN RJ45 + 2x GE SFP + 3x GE LAN", tput: "Forwarding 2 Gbps; IPsec 2 Gbps", poe: "None", stack: "N/A", os: "VRP", mgmt: "iMaster NCE / Web / CLI", use: "Enterprise HQ / branch SD-WAN edge", not: "Core / DC / 10G WAN", src: "https://e-file.huawei.com/marketingcloud/pep/asset/20000001/Material/b67ae821185b4ae68465a9494e6e3b81/M3T1A590N1245701148919390263/Huawei%20NetEngine%20AR6000%20Series%20Enterprise%20Routers%20Datasheet.pdf", ver: 1 },
  { id: "d73", v: "huawei", fam: "NetEngine AR6000", type: "router", role: "wan", model: "NetEngine AR6280", ports: "14x 10GE SFP+ + 10x GE RJ45", tput: "Forwarding 10 Gbps SRU-400H / 12 Gbps SRU-600H", poe: "None", stack: "N/A", os: "VRP", mgmt: "iMaster NCE / Web / CLI", use: "Large HQ / branch aggregation SD-WAN", not: "Core / DC spine", src: "https://e-file.huawei.com/marketingcloud/pep/asset/20000001/Material/b67ae821185b4ae68465a9494e6e3b81/M3T1A590N1245701148919390263/Huawei%20NetEngine%20AR6000%20Series%20Enterprise%20Routers%20Datasheet.pdf", ver: 1 },
  { id: "d74", v: "huawei", fam: "NetEngine 8000", type: "router", role: "core", model: "NetEngine 8000 M14", ports: "Modular 400/100/50/25/10/GE; max 6x 400GE / 36x 100GE", tput: "Switching 7.2 Tbps; port cap 3.6 Tbps", poe: "None", stack: "N/A - modular chassis", os: "VRP", mgmt: "iMaster NCE / Web / CLI", use: "Carrier / cloud core / aggregation", not: "Branch / campus access", src: "https://e.huawei.com/marketingcloud/pep/asset/20000001/Material/a973469e41cc4749b3065e0dc37cc0a8/M3T1A590N1148754128899616950/NetEngine%208000E%20M14%20Universal%20Service%20Router%20Datasheet.pdf", ver: 1 },
  { id: "d75", v: "huawei", fam: "CloudEngine S5735-L-V2", type: "switch", role: "access", model: "CloudEngine S5735-L48PN4XE-A-V2", ports: "48x 2.5GE RJ45 + 4x 10GE SFP+ + 2x 12GE stack", tput: "368 Gbps switching; 276 Mpps", poe: "PoE+ 48 ports 828W", stack: "iStack", os: "VRP", mgmt: "iMaster NCE-Campus / Web / CLI", use: "Campus access 2.5G to desktop", not: "DC ToR / core", src: "https://e-file.huawei.com/marketingcloud/pep/asset/20000001/Material/3dde65015538492bbb10a6e7afd764b9/M3T1A590N1303749625921667355/Huawei%20CloudEngine%20S5735-L-V2%20Series%202_5GE%20Switches%20Datasheet.pdf", ver: 1 },
  { id: "d76", v: "huawei", fam: "CloudEngine S6730-H", type: "switch", role: "core", model: "CloudEngine S6730-H48X6C", ports: "48x 10GE SFP+ + 6x 40/100GE QSFP28", tput: "2.16 Tbps switching; 490 Mpps", poe: "None", stack: "iStack", os: "VRP", mgmt: "iMaster NCE-Campus / Web / CLI", use: "Campus core / aggregation", not: "PoE access / DC spine", src: "https://e-file.huawei.com/marketingcloud/pep/asset/20000001/Material/4e6910a3ca27403b8220d34cebbb67e1/M3T1A590N1155534443580604607/Huawei%20CloudEngine%20S6730-H%20Series%2010GE%20Switches%20Datasheet.pdf", ver: 1 },
  { id: "d77", v: "huawei", fam: "CloudEngine 16800", type: "switch", role: "dc-spine", model: "CloudEngine 16804", ports: "Modular; series up to 576x 400GE", tput: "unverified", poe: "None", stack: "N/A - modular chassis", os: "VRP", mgmt: "iMaster NCE-Fabric / Web / CLI", use: "AI / DC core / spine", not: "Campus access / branch", src: "https://e-file.huawei.com/marketingcloud/pep/asset/20000001/Material/f79a57f59f2b4185a6da08526d1454aa/M3T1A669N1123791002891018265/CloudEngine%2016800%20Data%20Center%20Switch%20Datasheet.pdf", ver: 0 },
  { id: "d78", v: "huawei", fam: "USG6600", type: "firewall", role: "firewall", model: "USG6680", ports: "16x GE RJ45 + 8x GE SFP + 4x 10GE SFP+ + 5x WSIC slots", tput: "FW 40 Gbps; FW+IPS 15 Gbps", poe: "None", stack: "N/A - HA", os: "VRP", mgmt: "iMaster NCE / Web / CLI", use: "Small DC / large enterprise NGFW", not: "Hyperscale DC / 100G edge", src: "https://manuals.plus/m/49780c470777b08930524a2c87410338e7f7aafdaf66024e64152a5f1aad89cc.pdf", ver: 0 },
  { id: "d79", v: "huawei", fam: "AirEngine 5760", type: "wireless", role: "wlan", model: "AirEngine 5760-51", ports: "unverified", tput: "Wi-Fi 6 up to 5.375 Gbps", poe: "unverified", stack: "N/A", os: "VRP / Fat-Fit-Cloud", mgmt: "WAC / iMaster NCE-Campus", use: "High-density indoor Wi-Fi 6", not: "Outdoor / Wi-Fi 7", src: "https://e-file.huawei.com/marketingcloud/pep/asset/20000001/Material/457c0d63a92d4f01aea035a6823c10e8/M3T1A590N1055539974209556536/Huawei%20AirEngine%205760-51%20Access%20Point%20Datasheet.pdf", ver: 0 },
  { id: "d80", v: "huawei", fam: "AirEngine 5760", type: "wireless", role: "wlan", model: "AirEngine 5760-10", ports: "unverified", tput: "Wi-Fi 6 up to 1.774 Gbps", poe: "unverified", stack: "N/A", os: "VRP / Fat-Fit-Cloud", mgmt: "WAC / iMaster NCE-Campus", use: "Office / education Wi-Fi 6", not: "High-density stadium / Wi-Fi 7", src: "https://cdn.multitronic.fi/media/7/d/mmo_77335988_1605428993_4447_46089.pdf", ver: 0 },
  { id: "d81", v: "nokia", fam: "7750 SR-s", type: "router", role: "core", model: "7750 SR-1s", ports: "Fixed modular; 12x 400G / 48x 100G / 360x 10G max", tput: "4.8 Tb/s FD system", poe: "None", stack: "N/A - modular chassis", os: "SR OS", mgmt: "NSP / CLI / NETCONF", use: "IP edge / core / peering / DC gateway", not: "Access / SMB / campus", src: "https://www.nokia.com/asset/i/205421/", ver: 1 },
  { id: "d82", v: "nokia", fam: "7750 SR-s", type: "router", role: "core", model: "7750 SR-14s", ports: "Modular; 432x 400G / 1728x 100G / 4320x 10G max", tput: "57.6 Tb/s FD system", poe: "None", stack: "N/A - modular chassis", os: "SR OS", mgmt: "NSP / CLI / NETCONF", use: "Carrier core / hyperscale peering", not: "Enterprise branch / campus", src: "https://www.nokia.com/asset/i/205421/", ver: 1 },
  { id: "d83", v: "nokia", fam: "7750 SR-1x", type: "router", role: "wan", model: "7750 SR-1x-48D", ports: "48x 800G QSFP-DD", tput: "6.0 Tb/s FD system", poe: "None", stack: "N/A - fixed chassis", os: "SR OS", mgmt: "NSP / CLI / NETCONF", use: "IP edge / DC gateway / aggregation", not: "Access / SMB", src: "https://onestore.nokia.com/asset/i/212738?_ga=2.169652833.1976488143.1667934172-1259632653.1667934019", ver: 1 },
  { id: "d84", v: "nokia", fam: "7250 IXR", type: "router", role: "dc-spine", model: "7250 IXR-10", ports: "Modular IMMs; 400/100/40/25/10GE", tput: "115.2 Tb/s FD system", poe: "None", stack: "N/A - modular chassis", os: "SR Linux", mgmt: "Fabric Services / gNMI / CLI", use: "DC spine / WAN interconnect", not: "Access / campus / SMB", src: "http://onestore.nokia.com/asset/i/207603", ver: 1 },
  { id: "d85", v: "nokia", fam: "7220 IXR-D", type: "router", role: "dc-leaf", model: "7220 IXR-D3", ports: "32x 100G QSFP28 + 2x 10G SFP+", tput: "3.2 Tb/s FD system", poe: "None", stack: "N/A - fixed chassis", os: "SR Linux", mgmt: "Fabric Services / gNMI / CLI", use: "DC leaf / spine fabric", not: "Campus access / PoE / WAN edge", src: "https://www.nokia.com/asset/i/207599/", ver: 1 },
  { id: "d86", v: "nokia", fam: "7210 SAS", type: "router", role: "distribution", model: "7210 SAS-Sx 1/10GE", ports: "48x SFP 1G + 4x SFP+ 10G (48-port fiber)", tput: "88 Gb/s FD IMIX", poe: "PoE+ some variants", stack: "2 stacking ports", os: "SR OS", mgmt: "NSP / CLI", use: "Carrier Ethernet access / aggregation", not: "DC / core / high-density 100G", src: "https://onestore.nokia.com/asset/f/184551/", ver: 1 },
  { id: "d87", v: "nokia", fam: "7210 SAS", type: "router", role: "distribution", model: "7210 SAS-Sx 10/100GE", ports: "64x SFP+ 10G + 4x QSFP28 100G", tput: "1.04 Tb/s wire speed", poe: "PoE+ some variants", stack: "unverified", os: "SR OS", mgmt: "NSP / CLI", use: "Carrier Ethernet aggregation / mobile backhaul", not: "DC spine / campus access", src: "https://onestore.nokia.com/asset/f/184551/", ver: 0 },
  { id: "d88", v: "extreme", fam: "ExtremeSwitching 5520", type: "switch", role: "distribution", model: "5520-24W", ports: "24x1G RJ45 + VIM 10/25G uplinks", tput: "1080 Gbps", poe: "30/60/90W PoE bt", stack: "8-unit 160G", os: "Switch Engine / Fabric Engine", mgmt: "ExtremeCloud IQ", use: "Edge/aggregation, AP backhaul", not: "DC spine, 100G core", src: "https://reyadait.com/wp-content/uploads/2023/05/extreme-networks-5520-universal-hardware-base-data-sheet.pdf", ver: 0 },
  { id: "d89", v: "extreme", fam: "ExtremeSwitching 5420", type: "switch", role: "access", model: "5420-48T", ports: "48x1G RJ45 + VIM 10/25G uplinks", tput: "424 Gbps", poe: "30/60/90W PoE bt (PoE models)", stack: "8-unit 80G", os: "Switch Engine / Fabric Engine", mgmt: "ExtremeCloud IQ", use: "Wiring closet, campus access", not: "High-density 25G aggregation", src: "https://reyadait.com/wp-content/uploads/2023/05/extreme-networks-5520-universal-hardware-base-data-sheet.pdf", ver: 0 },
  { id: "d90", v: "extreme", fam: "ExtremeSwitching 7520", type: "switch", role: "core", model: "7520-48Y-8C", ports: "48x10/25G SFP28 + 8x40/100G QSFP28", tput: "unverified", poe: "none", stack: "8-unit 400G (Switch Engine only)", os: "Switch Engine / Fabric Engine", mgmt: "ExtremeCloud IQ / Platform ONE", use: "Aggregation/core, leaf/spine", not: "PoE access closet", src: "https://content.etilize.com/Additional-pdf2/1075767730.pdf", ver: 0 },
  { id: "d91", v: "extreme", fam: "ExtremeSwitching 4120", type: "switch", role: "access", model: "4120-48", ports: "48x1/2.5G multi-gig + 200G+ uplinks", tput: "unverified", poe: "90W PoE bt all ports", stack: "unverified", os: "Switch Engine", mgmt: "ExtremeCloud IQ", use: "Cloud-managed edge, PoE concentrator", not: "DC leaf, 25G aggregation", src: "https://www.businesswire.com/news/home/20240130533683/en/5589115/Extreme-Networks-Introduces-New-Cloud-Managed-Universal-Wi-Fi-7-Access-Point-Industry%E2%80%99s-Easiest-to-DeployProvision-Switches", ver: 0 },
  { id: "d92", v: "extreme", fam: "ExtremeSwitching 4220", type: "switch", role: "access", model: "4220-48", ports: "48x1G/multi-gig + 4xSFP+ uplinks", tput: "unverified", poe: "up to 90W PoE", stack: "unverified", os: "Switch Engine", mgmt: "ExtremeCloud IQ", use: "Flexible L2 wired edge", not: "Core, high-speed DC", src: "https://www.businesswire.com/news/home/20240130533683/en/5589115/Extreme-Networks-Introduces-New-Cloud-Managed-Universal-Wi-Fi-7-Access-Point-Industry%E2%80%99s-Easiest-to-DeployProvision-Switches", ver: 0 },
  { id: "d93", v: "extreme", fam: "ExtremeWireless AP5000", type: "wireless", role: "wlan", model: "AP5020", ports: "1x10G + 1x5G RJ45, USB", tput: "up to 20 Gbps aggregate", poe: "PoE++ in, PoE failover/out", stack: "n/a", os: "IQ Engine", mgmt: "ExtremeCloud IQ", use: "High-density Wi-Fi 7 indoor", not: "Outdoor, small low-density site", src: "https://content.etilize.com/Manufacturer-Brochure/1083095465.pdf", ver: 0 },
  { id: "d94", v: "extreme", fam: "ExtremeWireless AP4000", type: "wireless", role: "wlan", model: "AP4000", ports: "1x multi-gig RJ45", tput: "up to 3.9 Gbps", poe: "PoE+ / PoE++", stack: "n/a", os: "IQ Engine", mgmt: "ExtremeCloud IQ", use: "Wi-Fi 6E general indoor", not: "High-density Wi-Fi 7 stadium", src: "https://www.businesswire.com/news/home/20240130533683/en/5589115/Extreme-Networks-Introduces-New-Cloud-Managed-Universal-Wi-Fi-7-Access-Point-Industry%E2%80%99s-Easiest-to-DeployProvision-Switches", ver: 0 },
  { id: "d95", v: "dell", fam: "PowerSwitch S5200F-ON", type: "switch", role: "dc-leaf", model: "S5248F-ON", ports: "48x25G SFP28 + 4x100G + 2x200G QSFP-DD", tput: "4.0 Tbps full-duplex", poe: "none", stack: "VLT / stacking", os: "SmartFabric OS10 / SONiC", mgmt: "SmartFabric Manager, OpenManage", use: "High-density 25G ToR/leaf", not: "Campus PoE access", src: "https://www.dell.com/support/manuals/en-us/networking-s5232f-on/s5200-on_install_pub/introduction?guid=guid-a0e1656a-ceb0-4be8-a67c-bcc9e08125cd&lang=en-us", ver: 1 },
  { id: "d96", v: "dell", fam: "PowerSwitch S5200F-ON", type: "switch", role: "dc-spine", model: "S5232F-ON", ports: "32x100G QSFP28 + 2x10G SFP+", tput: "6.4 Tbps full-duplex", poe: "none", stack: "VLT / stacking", os: "SmartFabric OS10 / SONiC", mgmt: "SmartFabric Manager, OpenManage", use: "Spine/aggregation, 100G ToR", not: "Campus access, PoE", src: "https://www.dell.com/support/manuals/en-us/networking-s5232f-on/s5200-on_install_pub/introduction?guid=guid-a0e1656a-ceb0-4be8-a67c-bcc9e08125cd&lang=en-us", ver: 1 },
  { id: "d97", v: "dell", fam: "PowerSwitch S5200F-ON", type: "switch", role: "dc-leaf", model: "S5296F-ON", ports: "96x25G SFP28 + 8x100G QSFP28", tput: "6.4 Tbps full-duplex", poe: "none", stack: "VLT / stacking", os: "SmartFabric OS10 / SONiC", mgmt: "SmartFabric Manager, OpenManage", use: "Very high-density ToR", not: "Small closet, PoE access", src: "https://www.dell.com/support/manuals/en-us/networking-s5232f-on/s5200-on_install_pub/introduction?guid=guid-a0e1656a-ceb0-4be8-a67c-bcc9e08125cd&lang=en-us", ver: 1 },
  { id: "d98", v: "dell", fam: "PowerSwitch N3200-ON", type: "switch", role: "access", model: "N3248TE-ON", ports: "48x1G RJ45 + 4x10G SFP+ + 2x100G QSFP28", tput: "576 Gbps", poe: "none", stack: "up to 12-unit 400G (OS6 only)", os: "OS6 / OS10 / SONiC", mgmt: "OpenManage, CLI, Web", use: "Campus access/aggregation", not: "DC leaf, 25G server attach", src: "https://www.dell.com/support/manuals/en-lv/networking-e3200-series/n3200-on_e3200-on_install_pub/introduction?guid=guid-88da49e2-d1fe-4f6d-b7b8-7b2c2a12d82a&lang=en-us", ver: 1 },
  { id: "d99", v: "dell", fam: "PowerSwitch N3200-ON", type: "switch", role: "access", model: "N3248PXE-ON", ports: "48x1/2.5/5/10G multi-gig + 4x25G + 2x100G", tput: "unverified", poe: "90W PoE bt", stack: "up to 12-unit (OS6 only)", os: "OS6 / OS10 / SONiC", mgmt: "OpenManage, CLI, Web", use: "Multi-gig campus, Wi-Fi 6/7 backhaul", not: "DC spine, 100G core", src: "https://www.dell.com/support/manuals/en-lv/networking-e3200-series/n3200-on_e3200-on_install_pub/introduction?guid=guid-88da49e2-d1fe-4f6d-b7b8-7b2c2a12d82a&lang=en-us", ver: 0 },
  { id: "d100", v: "dell", fam: "PowerSwitch Z-series", type: "switch", role: "dc-spine", model: "Z9664F-ON", ports: "64x400G QSFP-DD + 2x10G SFP+", tput: "51.2 Tbps", poe: "none", stack: "none (ECMP fabric)", os: "SmartFabric OS10 / SONiC", mgmt: "SmartFabric Manager", use: "400G spine/aggregation, AI fabric", not: "Campus access, PoE", src: "https://www.dell.com/en-us/shop/ipovw/networking-z-series?hve=shop", ver: 1 },
  { id: "d101", v: "dell", fam: "PowerSwitch Z-series", type: "switch", role: "dc-spine", model: "Z9432F-ON", ports: "32x400G QSFP-DD + 2x10G SFP+", tput: "25.6 Tbps", poe: "none", stack: "none (ECMP fabric)", os: "SmartFabric OS10 / SONiC", mgmt: "SmartFabric Manager", use: "400G spine, smaller AI fabric", not: "Campus access, PoE", src: "https://www.dell.com/en-us/shop/ipovw/networking-z-series?hve=shop", ver: 1 },
  { id: "d102", v: "h3c", fam: "S6520X-EI", type: "switch", role: "distribution", model: "S6520X-54HC-EI", ports: "48x10G SFP+ + 2x100G QSFP28", tput: "2.16 Tbps", poe: "none", stack: "IRF2 up to 9", os: "Comware V7", mgmt: "IMC, CLI, Web", use: "Campus aggregation, 10G access", not: "PoE closet, DC spine", src: "https://storage.googleapis.com/b2match-as-1/K61HomVWcpViif4AXUweXBF8", ver: 0 },
  { id: "d103", v: "h3c", fam: "S6520X-EI", type: "switch", role: "distribution", model: "S6520X-30HC-EI", ports: "24x10G SFP+ + 2x100G QSFP28", tput: "1.68 Tbps", poe: "none", stack: "IRF2 up to 9", os: "Comware V7", mgmt: "IMC, CLI, Web", use: "Smaller aggregation, 10G access", not: "PoE closet, 100G core", src: "https://storage.googleapis.com/b2match-as-1/K61HomVWcpViif4AXUweXBF8", ver: 0 },
  { id: "d104", v: "h3c", fam: "S5560X-HI", type: "switch", role: "access", model: "S5560X-54F-HI", ports: "48xGE SFP + 6x10G SFP+", tput: "unverified", poe: "none", stack: "IRF2", os: "Comware V7", mgmt: "IMC, CLI, Web", use: "Fiber access, campus edge", not: "Copper PoE access", src: "https://corenet.vip/switches/h3c-s5560x-54f-hi-h3c-s5500-series-ethernet-switches-price-product-datasheet/", ver: 0 },
  { id: "d105", v: "h3c", fam: "S12500X-AF", type: "switch", role: "dc-spine", model: "S12508X-AF", ports: "Modular, up to 768x40/100G per chassis", tput: "115.2T / 516 Tbps switching", poe: "none", stack: "IRF2 2-unit", os: "Comware V7", mgmt: "IMC, CLI", use: "Cloud DC core, large campus core", not: "Small campus, PoE access", src: "https://www.h3c.com/en/Products_and_Solutions/InterConnect/Switches/Products/Data_Center/Core/S12500/H3C_S12500/", ver: 1 },
  { id: "d106", v: "h3c", fam: "CR19000", type: "router", role: "wan", model: "CR19000-16", ports: "Modular, up to 360x100G", tput: "unverified", poe: "none", stack: "Cluster up to 12 chassis", os: "Comware V7", mgmt: "IMC, CLI", use: "Carrier backbone, MAN core, DC interconnect", not: "Branch CPE, campus access", src: "https://www.h3c.com/en/Products_and_Solutions/InterConnect/Routers/Products/WAN_Routers/CR/H3C_CR19000_Core_Routers_Series/", ver: 0 },
  { id: "d107", v: "h3c", fam: "MSR", type: "router", role: "wan", model: "MSR5680-X3", ports: "unverified", tput: "unverified", poe: "none", stack: "n/a", os: "Comware V7", mgmt: "IMC, CLI", use: "Enterprise WAN edge, multi-service", not: "DC core, PoE access", src: "https://www.h3c.com/en/Products_and_Solutions/InterConnect/Routers/Products/WAN_Routers/CR/H3C_CR19000_Core_Routers_Series/", ver: 0 },
  { id: "d108", v: "h3c", fam: "WA6320", type: "wireless", role: "wlan", model: "WA6320H-HI", ports: "1x1G RJ45 PoE in + 1x1G SFP, 3x1G RJ45 PoE out", tput: "up to 2.975 Gbps", poe: "PoE in at/af, PoE out af", stack: "n/a", os: "Comware", mgmt: "WLC, cloud AP mode", use: "Wi-Fi 6 wall-plate, hotel/dorm", not: "High-density Wi-Fi 7 hall", src: "https://wwwsg.h3c.com/en/Products_and_Solutions/InterConnect/Wireless/Products/AP/Wi-Fi_6/Egypt/WA6320H-HI-EG/", ver: 1 },
  { id: "d109", v: "zte", fam: "ZXR10 5900E", type: "switch", role: "distribution", model: "ZXR10 5952E", ports: "16xGE + 4 subcard slots (8xGE each)", tput: "unverified", poe: "none", stack: "VSC2.0 cluster", os: "ROSng (ZXR10 OS)", mgmt: "NMS, CLI", use: "Carrier/campus aggregation", not: "PoE access, 10G core", src: "https://www.etd.fi/downloads/products/0/00000110/DS_ZXR10-5900E_Series_Switch.pdf", ver: 0 },
  { id: "d110", v: "zte", fam: "ZXR10 5950-L", type: "switch", role: "access", model: "ZXR10 5950-52TD-L", ports: "48xGE RJ45 + 4x10G SFP+", tput: "176 Gbps", poe: "none", stack: "VSC2.0 cluster", os: "ROSng", mgmt: "NMS, CLI", use: "Carrier/campus access", not: "10G aggregation, PoE", src: "https://www.asit.it/wp-content/uploads/2018/04/zte_ZXR10_5950-L_serie.pdf", ver: 0 },
  { id: "d111", v: "zte", fam: "ZXR10 5950-L", type: "switch", role: "access", model: "ZXR10 5950-52PD-L", ports: "48xGE RJ45 PoE+ + 4x10G SFP+", tput: "176 Gbps", poe: "PoE+ up to 1440W", stack: "VSC2.0 cluster", os: "ROSng", mgmt: "NMS, CLI", use: "PoE campus/carrier access", not: "10G/25G aggregation", src: "https://www.asit.it/wp-content/uploads/2018/04/zte_ZXR10_5950-L_serie.pdf", ver: 0 },
  { id: "d112", v: "zte", fam: "ZXR10 5960", type: "switch", role: "distribution", model: "ZXR10 5960-52TD", ports: "48x10G SFP+ + 4x40G QSFP+", tput: "1.28 Tbps", poe: "none", stack: "VSC2.0 cluster", os: "ROSng", mgmt: "NMS, CLI", use: "10G aggregation, ToR", not: "PoE access, 100G spine", src: "https://www.xponshop.com/upload/default/20261014/ZXR10%205960-52TD%20-%20Official%20Technical%20Overview%20%26%20Hardware%20Datasheet.pdf", ver: 0 },
  { id: "d113", v: "zte", fam: "ZXR10 9900", type: "switch", role: "dc-spine", model: "ZXR10 9916", ports: "Modular, up to 576x100G", tput: "up to 198 Tbps", poe: "none", stack: "VSC 3.2 Tbps", os: "ROSng", mgmt: "Zenic, NMS", use: "DC core, large cloud fabric", not: "Branch access, PoE", src: "https://sdnfv.zte.com.cn/en/products/ICT-hardware/bearer/zxr10-9900", ver: 1 },
  { id: "d114", v: "zte", fam: "ZXR10 M6000-S", type: "router", role: "wan", model: "ZXR10 M6000-8S", ports: "Modular, GE to 400GE interfaces", tput: "unverified", poe: "none", stack: "n/a", os: "ROSng", mgmt: "NMS, CLI", use: "5G-era carrier full-service router", not: "Branch CPE, campus access", src: "https://www.zte.com.cn/content/dam/zte-site/res-www-zte-com-cn/mediares/zte/bn-files/ZXR10%20M6000-S%20Series%20Datasheet.pdf", ver: 0 },
  { id: "d115", v: "zte", fam: "ZXR10 5800", type: "router", role: "wan", model: "ZXR10 5800", ports: "unverified", tput: "unverified", poe: "unverified", stack: "n/a", os: "ROSng", mgmt: "NMS, Web GUI", use: "All-in-one branch: router/switch/firewall/VPN/NAT", not: "DC core, high-density switching", src: "https://www.zte.com.cn/global/product_index/ip_network_en/68e_e/zxr10-5800/zxr10_5800.html", ver: 0 },
  { id: "d116", v: "nvidia", fam: "Spectrum SN5000", type: "switch", role: "dc-spine", model: "SN5600", ports: "64x800G OSFP + 1xSFP28 25G", tput: "51.2 Tbps", poe: "none", stack: "none (ECMP fabric)", os: "Cumulus Linux / SONiC / Onyx", mgmt: "NVUE, NetQ, ONIE", use: "800G AI fabric spine/super-spine", not: "Campus access, PoE", src: "https://networking-docs.nvidia.com/sn5000hw/introduction", ver: 1 },
  { id: "d117", v: "nvidia", fam: "Spectrum SN5000", type: "switch", role: "dc-spine", model: "SN5400", ports: "64x400G QSFP-DD + 2xSFP28 25G", tput: "25.6 Tbps", poe: "none", stack: "none (ECMP fabric)", os: "Cumulus Linux / SONiC / Onyx", mgmt: "NVUE, NetQ, ONIE", use: "400G AI/DC fabric spine", not: "Campus access, PoE", src: "https://networking-docs.nvidia.com/sn5000hw/introduction", ver: 1 },
  { id: "d118", v: "nvidia", fam: "Spectrum SN4000", type: "switch", role: "dc-spine", model: "SN4700", ports: "32x400G QSFP-DD", tput: "unverified", poe: "none", stack: "none (ECMP fabric)", os: "Cumulus Linux / SONiC / Onyx", mgmt: "NVUE, NetQ, ONIE", use: "400G spine, compact 1U", not: "Campus access, PoE", src: "https://resources.nvidia.com/en-us-accelerated-networking-resource-library/br-sn4000-series-pdf", ver: 0 },
  { id: "d119", v: "nvidia", fam: "Spectrum SN4000", type: "switch", role: "dc-leaf", model: "SN4600C", ports: "64x100G QSFP28", tput: "6.4 Tbps", poe: "none", stack: "none (ECMP fabric)", os: "Cumulus Linux / SONiC / Onyx", mgmt: "NVUE, NetQ, ONIE", use: "100G spine/leaf, virtualized DC", not: "Campus access, PoE", src: "https://resources.nvidia.com/en-us-accelerated-networking-resource-library/br-sn4000-series-pdf", ver: 1 },
  { id: "d120", v: "nvidia", fam: "Spectrum SN3000", type: "switch", role: "dc-spine", model: "SN3700", ports: "32x200G QSFP56", tput: "6.4 Tbps", poe: "none", stack: "none (ECMP fabric)", os: "Cumulus Linux / SONiC / Onyx", mgmt: "NVUE, NetQ, ONIE", use: "200G spine/super-spine", not: "Campus access, PoE", src: "https://www.scribd.com/document/962606612/sn3000", ver: 0 },
  { id: "d121", v: "nvidia", fam: "Spectrum SN3000", type: "switch", role: "dc-leaf", model: "SN3420", ports: "48x10/25G SFP28 + 12x100G QSFP28", tput: "2.4 Tbps", poe: "none", stack: "none (ECMP fabric)", os: "Cumulus Linux / SONiC / Onyx", mgmt: "NVUE, NetQ, ONIE", use: "25G ToR/leaf, 10G to 25G migration", not: "Campus PoE, WAN edge", src: "https://www.scribd.com/document/962606612/sn3000", ver: 0 },
  { id: "d122", v: "nvidia", fam: "BlueField", type: "dpu", role: "dc-leaf", model: "BlueField-3 DPU", ports: "1-2 ports up to 400GbE / NDR IB", tput: "400 Gbps", poe: "none", stack: "n/a", os: "DOCA, BlueField OS (Linux)", mgmt: "DOCA, BMC, 1G OOB", use: "Offload SDN/storage/security, Spectrum-X SuperNIC", not: "Standalone switching, campus LAN", src: "https://www.nvidia.com/content/dam/en-zz/Solutions/Data-Center/documents/datasheet-nvidia-bluefield-3-dpu.pdf", ver: 1 },
  { id: "d123", v: "ale", fam: "OmniSwitch 6900", type: "switch", role: "core", model: "OS6900-X48C6", ports: "1/10/25/40/100G, 48xSFP+ class + 6 uplinks", tput: "6.4 Tbps (family max)", poe: "none", stack: "Virtual Chassis up to 6", os: "AOS", mgmt: "OmniVista", use: "Campus core, DC ToR, low-latency", not: "PoE access closet", src: "https://shop.it1-connect.com/img/cms/omniswitch-matrix-comparison-en-2024-12.pdf", ver: 0 },
  { id: "d124", v: "ale", fam: "OmniSwitch 9900", type: "switch", role: "core", model: "OS9912", ports: "Modular chassis, 1/10/25/40/100G line cards", tput: "25.6 / 51.2 Tbps", poe: "none", stack: "n/a (chassis)", os: "AOS", mgmt: "OmniVista", use: "High-density campus/DC core", not: "Small site, PoE access", src: "https://shop.it1-connect.com/img/cms/omniswitch-matrix-comparison-en-2024-12.pdf", ver: 0 },
  { id: "d125", v: "ale", fam: "OmniSwitch 6560", type: "switch", role: "access", model: "OS6560-P48X4", ports: "48x1/2.5/5/10G multi-gig + 4x10G SFP+", tput: "324 Gbps (family max)", poe: "PoE bt up to 95W/port", stack: "Virtual Chassis up to 8", os: "AOS", mgmt: "OmniVista", use: "Multi-gig access, Wi-Fi backhaul", not: "DC spine, 100G core", src: "https://shop.it1-connect.com/img/cms/omniswitch-matrix-comparison-en-2024-12.pdf", ver: 0 },
  { id: "d126", v: "ale", fam: "OmniSwitch 6860", type: "switch", role: "distribution", model: "OS6860E-48", ports: "48x1G/multi-gig + 10G-100G uplinks", tput: "unverified", poe: "unverified", stack: "Virtual Chassis up to 8", os: "AOS", mgmt: "OmniVista", use: "Advanced campus access/distribution", not: "DC spine, PoE-only closet", src: "https://shop.it1-connect.com/img/cms/omniswitch-matrix-comparison-en-2024-12.pdf", ver: 0 },
  { id: "d127", v: "ale", fam: "OmniAccess Stellar", type: "wireless", role: "wlan", model: "Stellar 1521", ports: "1x10GbE + 1x1GbE RJ45", tput: "up to 12.2 Gbps", poe: "PoE bt in", stack: "n/a", os: "Stellar OS", mgmt: "OmniVista Cirrus", use: "Wi-Fi 7 high-density indoor", not: "Outdoor, low-density only", src: "https://www.also.com/ec/cms5/media/documents/1010_anbieter/alcatel_lucent_enterprise/portfolio-foldout-interactive-flyer-en-2026.pdf", ver: 0 },
  { id: "d128", v: "ale", fam: "OmniAccess Stellar", type: "wireless", role: "wlan", model: "Stellar 1511", ports: "1x10GbE + combo 1x10G/SFP", tput: "up to 9.328 Gbps", poe: "PoE bt/at", stack: "n/a", os: "Stellar OS", mgmt: "OmniVista Cirrus", use: "Wi-Fi 7 entry indoor, enterprise", not: "Outdoor high-density", src: "https://www.also.com/ec/cms5/media/documents/1010_anbieter/alcatel_lucent_enterprise/portfolio-foldout-interactive-flyer-en-2026.pdf", ver: 0 },
  { id: "d129", v: "meter", fam: "S-Series", type: "switch", role: "access", model: "Meter S1", ports: "24x2.5GbE + 6x25G SFP28", tput: "unverified", poe: "PoE++ 720W total, 60W/port", stack: "unverified", os: "Meter OS (single firmware)", mgmt: "Meter Cloud dashboard", use: "Wi-Fi 7 access, dense sites", not: "DC spine, 100G core", src: "https://www.meter.com/blog/nine-new-hardware-platforms", ver: 0 },
  { id: "d130", v: "meter", fam: "S-Series", type: "switch", role: "access", model: "Meter S2", ports: "48x2.5GbE + 6x25G SFP28", tput: "unverified", poe: "PoE++ (budget unverified)", stack: "unverified", os: "Meter OS", mgmt: "Meter Cloud dashboard", use: "High-density multi-gig access", not: "DC spine, WAN routing", src: "https://www.meter.com/blog/nine-new-hardware-platforms", ver: 0 },
  { id: "d131", v: "meter", fam: "S-Series", type: "switch", role: "core", model: "Meter S3", ports: "6x25G SFP28 + 6x10G SFP+", tput: "unverified", poe: "none", stack: "unverified", os: "Meter OS", mgmt: "Meter Cloud dashboard", use: "Compact silent core switch", not: "PoE access, 100G spine", src: "https://www.meter.com/blog/nine-new-hardware-platforms", ver: 0 },
  { id: "d132", v: "meter", fam: "F-Series", type: "firewall", role: "wan", model: "Meter F1", ports: "4x50G SFP56 + 4x1G SFP + 4x2.5GbE", tput: "50+ Gbps stateful, 13+ Gbps IDS/IPS", poe: "PoE+ port for G1 gateway", stack: "Built-in HA", os: "Meter OS", mgmt: "Meter Cloud dashboard", use: "High-throughput site firewall", not: "DC core switching, PoE access", src: "https://www.meter.com/blog/nine-new-hardware-platforms", ver: 1 },
  { id: "d133", v: "meter", fam: "A-Series", type: "wireless", role: "wlan", model: "Meter A1", ports: "1x2.5GbE uplink", tput: "2.5 Gbps", poe: "PoE in (unverified)", stack: "n/a", os: "Meter OS", mgmt: "Meter Cloud dashboard", use: "Wi-Fi 7 premium indoor", not: "Outdoor, standalone unmanaged", src: "https://www.meter.com/blog/nine-new-hardware-platforms", ver: 0 },
  { id: "d134", v: "meter", fam: "G-Series", type: "router", role: "wan", model: "Meter G1", ports: "2x2.5GbE PoE ports", tput: "1.2+ Gbps (5G)", poe: "PoE out to gateway", stack: "n/a", os: "Meter OS", mgmt: "Meter Cloud dashboard", use: "5G failover, OOB management", not: "Primary high-throughput WAN", src: "https://www.meter.com/blog/nine-new-hardware-platforms", ver: 1 },
  { id: "d135", v: "nile", fam: "Secure Switch", type: "switch", role: "distribution", model: "NSW1500", ports: "28x10/25G SFP28 + 3x25/40/100G + 4x1/10G + 1x40G QSFP+", tput: "unverified", poe: "none", stack: "unverified", os: "Nile Zero Trust Fabric OS", mgmt: "Nile Portal, Services Cloud", use: "Campus distribution/aggregation", not: "PoE access, standalone LAN", src: "https://nilesecure.com/wp-content/uploads/2026/04/NSW-1500-Datasheet.pdf", ver: 0 },
  { id: "d136", v: "nile", fam: "Secure Switch", type: "switch", role: "access", model: "NSW1000", ports: "48x100M-5G multi-gig + 4x10/25G + 2x100G", tput: "unverified", poe: "PoE up to 60W all ports", stack: "Ring stacking 200 Gbps", os: "Nile Zero Trust Fabric OS", mgmt: "Nile Portal, Services Cloud", use: "Multi-gig access, AP backhaul", not: "DC spine, 100G core", src: "https://nilesecure.com/wp-content/uploads/2026/03/Nile-Secure-Switch-Family.pdf", ver: 0 },
  { id: "d137", v: "nile", fam: "Secure Switch", type: "switch", role: "access", model: "NSW200", ports: "48x1G RJ45 + 6x10G uplinks", tput: "unverified", poe: "PoE 30/90W, 850/1850W budget", stack: "unverified", os: "Nile Zero Trust Fabric OS", mgmt: "Nile Portal, Services Cloud", use: "Gigabit access, cameras/phones/APs", not: "Multi-gig/25G access, DC", src: "https://nilesecure.com/wp-content/uploads/2026/04/NSW-200-Datasheet.pdf", ver: 0 },
  { id: "d138", v: "nile", fam: "Secure Access Point", type: "wireless", role: "wlan", model: "NWA1000", ports: "2x5G mGig Ethernet ports", tput: "unverified", poe: "PoE bt in", stack: "n/a", os: "Nile Zero Trust Fabric OS", mgmt: "Nile Portal, Services Cloud", use: "Wi-Fi 6 indoor, high-density office", not: "Wi-Fi 7, outdoor", src: "https://nilesecure.com/wp-content/uploads/2026/03/Nile-Secure-Access-Point-Portfolio.pdf", ver: 0 },
  { id: "d139", v: "nile", fam: "Secure Access Point", type: "wireless", role: "wlan", model: "NWA1050", ports: "1x1/2.5/5GbE RJ45", tput: "unverified", poe: "PoE (unverified)", stack: "n/a", os: "Nile Zero Trust Fabric OS", mgmt: "Nile Portal, Services Cloud", use: "Wi-Fi 6 outdoor, IP67 harsh sites", not: "Wi-Fi 7, indoor-only use", src: "https://nilesecure.com/wp-content/uploads/2026/03/Nile-Secure-Access-Point-Portfolio.pdf", ver: 0 },
  { id: "d140", v: "motorola", fam: "APX", type: "wireless", role: "radio", model: "APX 8000XE", ports: "All-band VHF/UHF/700/800 MHz radio, Wi-Fi b/g/n", tput: "n/a (voice radio)", poe: "none", stack: "n/a", os: "APX firmware", mgmt: "Radio Management", use: "P25 public-safety voice, fire/rescue", not: "Enterprise LAN switching, Wi-Fi data", src: "https://www.motorolasolutions.com/content/dam/msi/docs/products/apx/apx8000xe_datasheet.pdf", ver: 1 },
  { id: "d141", v: "motorola", fam: "MOTOTRBO", type: "wireless", role: "radio", model: "MOTOTRBO Ion", ports: "DMR UHF 400-527 MHz + LTE + Wi-Fi a/b/g/n/ac", tput: "unverified", poe: "none", stack: "n/a", os: "Android + MOTOTRBO firmware", mgmt: "RadioCentral", use: "DMR/LTE PTT, Android apps, video", not: "Enterprise LAN/WLAN infrastructure", src: "https://www.motorolasolutions.com/en_us/products/two-way-radios/mototrbo/portable-radios/mototrbo-ion-radio.html", ver: 0 },
  { id: "d142", v: "motorola", fam: "Avigilon Unity / Alta", type: "video", role: "video", model: "Avigilon Unity (platform)", ports: "IP cameras + VMS, model unverified", tput: "unverified", poe: "PoE (camera-dependent, unverified)", stack: "n/a", os: "Avigilon Unity VMS", mgmt: "Avigilon Unity / Alta cloud", use: "Video security, analytics, access control", not: "Ethernet switching/routing, WLAN", src: "https://www.motorolasolutions.com/en_us/products/two-way-radios/mototrbo/portable-radios/mototrbo-ion-radio.html", ver: 0 },
  { id: "d143", v: "allied", fam: "x930", type: "switch", role: "core", model: "x930-28GPX", ports: "24x1G RJ45, 4xSFP+", tput: "288 Gbps, 214.3 Mpps", poe: "24x PoE+", stack: "VCStack up to 8, 160 Gbps", os: "AlliedWare Plus", mgmt: "AMF Plus, Vista Manager EX", use: "Campus core/distribution, resilient L3", not: "Small edge, DC leaf/spine at 25/100G", src: "https://www.alliedtelesis.com/us/en/products/switches/x930-series", ver: 1 },
  { id: "d144", v: "allied", fam: "x930", type: "switch", role: "core", model: "x930-52GPX", ports: "48x1G RJ45, 4xSFP+", tput: "336 Gbps, 250 Mpps", poe: "48x PoE+", stack: "VCStack up to 8, 160 Gbps", os: "AlliedWare Plus", mgmt: "AMF Plus, Vista Manager EX", use: "High-density core/distribution", not: "Small edge, 25/100G DC", src: "https://www.alliedtelesis.com/us/en/products/switches/x930-series", ver: 1 },
  { id: "d145", v: "allied", fam: "x530", type: "switch", role: "distribution", model: "x530-52GPXm", ports: "40x1G + 8x2.5/5G RJ45, 4xSFP+", tput: "240 Gbps, 179 Mpps", poe: "48x PoE+/PoE++ up to 90W", stack: "VCStack up to 8", os: "AlliedWare Plus", mgmt: "AMF Plus, Vista Manager EX", use: "Multi-Gig distribution, Wi-Fi 6 AP aggregation", not: "25/100G core, DC spine", src: "https://www.alliedtelesis.com/us/en/products/switches/x530-series", ver: 1 },
  { id: "d146", v: "allied", fam: "x530L", type: "switch", role: "access", model: "x530L-28GPX", ports: "24x1G RJ45, 4xSFP+", tput: "128 Gbps, 95.2 Mpps", poe: "24x PoE+", stack: "VCStack up to 8", os: "AlliedWare Plus", mgmt: "AMF Plus", use: "Gigabit access, PoE endpoints", not: "Multi-Gig APs, 10G access", src: "https://www.alliedtelesis.com/us/en/products/switches/x530l-series", ver: 1 },
  { id: "d147", v: "allied", fam: "x230", type: "switch", role: "access", model: "x230-28GP", ports: "24x1G RJ45, 4xSFP", tput: "56 Gbps, 41.7 Mpps", poe: "24x PoE+ 370W", stack: "unverified", os: "AlliedWare Plus", mgmt: "AMF Plus, Device GUI", use: "Small edge/access, cameras, APs", not: "Distribution/core, stacking scale", src: "https://www.alliedtelesis.com/us/en/products/switches/x230-series", ver: 0 },
  { id: "d148", v: "allied", fam: "AR UTM", type: "firewall", role: "wan", model: "AR4050S", ports: "unverified (1G UTM)", tput: "FW 1.9 Gbps, IPS 750 Mbps, VPN 1 Gbps", poe: "n/a", stack: "n/a (HA clustering)", os: "AlliedWare Plus", mgmt: "Device GUI, AMF", use: "Branch/enterprise gateway, UTM + SD-WAN", not: "High-throughput DC edge, 10G WAN", src: "https://www.alliedtelesis.com/us/en/products/security-appliances/utm-firewalls/1gbe-utm-firewalls", ver: 0 },
  { id: "d149", v: "allied", fam: "AR UTM", type: "firewall", role: "wan", model: "AR3050S", ports: "unverified (1G UTM)", tput: "FW 750 Mbps, IPS 220 Mbps, VPN 400 Mbps", poe: "n/a", stack: "n/a (HA clustering)", os: "AlliedWare Plus", mgmt: "Device GUI, AMF", use: "Small branch gateway, UTM", not: "Large office, gigabit inspected traffic", src: "https://www.alliedtelesis.com/us/en/products/security-appliances/utm-firewalls/1gbe-utm-firewalls", ver: 0 },
  { id: "d150", v: "allied", fam: "TQ6000 GEN2", type: "wireless", role: "wlan", model: "TQ6702 GEN2", ports: "2x multi-Gig RJ45 PoE-in", tput: "Wi-Fi 6, 4.8 Gbps aggregate", poe: "PoE-in", stack: "n/a", os: "unverified", mgmt: "Vista Manager EX, AWC, standalone GUI", use: "High-density indoor Wi-Fi 6", not: "Wi-Fi 7, outdoor, routing", src: "https://www.alliedtelesis.com/wp-content/uploads/2026/05/ati-tq6000-gen2-ds.pdf", ver: 0 },
  { id: "d151", v: "allied", fam: "TQ6702 GEN2-R", type: "wireless", role: "wlan", model: "TQ6702 GEN2-R", ports: "2x multi-Gig RJ45 PoE-in", tput: "Wi-Fi 6 4.8 Gbps, FW 2.7 Gbps", poe: "PoE-in", stack: "n/a", os: "unverified", mgmt: "Device GUI, embedded controller", use: "Small business all-in-one AP + VPN router", not: "Large campus, high-throughput firewall", src: "https://www.alliedtelesis.com/wp-content/uploads/2026/05/ati-tq6702-gen2-r-ds.pdf", ver: 0 },
  { id: "d152", v: "ruckus", fam: "ICX 7850", type: "switch", role: "core", model: "ICX 7850-32Q", ports: "32x40/100G QSFP28", tput: "6.4 Tbps", poe: "No", stack: "Up to 12, 1.6 Tbps per switch", os: "FastIron", mgmt: "unverified", use: "Campus core, DC spine, 100G aggregation", not: "PoE access, small campus", src: "https://www.alternetivo.cz/img.asp?attid=4097635", ver: 0 },
  { id: "d153", v: "ruckus", fam: "ICX 7850", type: "switch", role: "core", model: "ICX 7850-48C", ports: "48x10GBase-T, 8x40/100G QSFP28", tput: "4.0 Tbps (vendor product page)", poe: "No", stack: "Up to 12, 9.6 Tbps aggregate", os: "FastIron", mgmt: "unverified", use: "Core/aggregation, copper 10G leaf", not: "PoE access, 25G server leaf", src: "https://productresources.commscope.com/admin/ImageServer.php?ID=16d588cb1a6d9b0afb2f6951694d08b4d91fba32586000173d128c836e4814aa:154332@pjk349&class=Mamfile&rand=a209466a850a78abbfeb56e0b1f98439&omitPreview=true&downloadname=P360_ICX7850-48C_external.pdf", ver: 0 },
  { id: "d154", v: "ruckus", fam: "ICX 8200", type: "switch", role: "access", model: "ICX 8200-48P", ports: "48x1G RJ45, 4x1G SFP, 4x10G SFP+, 4x25G SFP28", tput: "296 Gbps", poe: "PoE+ 370W", stack: "Up to 12, 1.2 Tbps aggregate", os: "FastIron", mgmt: "unverified", use: "Wi-Fi-first/IoT campus access", not: "10G access, DC leaf", src: "https://productresources.commscope.com/admin/ImageServer.php?ID=89540a154352@pjk349&class=Mamfile&rand=ae99fe43f017578b80d04dac81be04bf&omitPreview=true&downloadname=P360_ICX8200-48P_external.pdf", ver: 0 },
  { id: "d155", v: "ruckus", fam: "ICX 8200", type: "switch", role: "access", model: "ICX 8200-C08PFV", ports: "8x1G RJ45, 2x1G SFP, 2x10G SFP+, 4x25G SFP28", tput: "56 Gbps", poe: "PoE+ 124W", stack: "Up to 12, 240 Gbps aggregate", os: "FastIron", mgmt: "unverified", use: "Compact/remote access, FttR", not: "High-density access, 10G edge", src: "https://productresources.commscope.com/admin/ImageServer.php?ID=8d07ca154355@pjk349&class=Mamfile&rand=772c90516ba2b44e0a516a74e988e34a&omitPreview=true&downloadname=P360_ICX8200-C08PFV_external.pdf", ver: 0 },
  { id: "d156", v: "ruckus", fam: "ICX 7450", type: "switch", role: "access", model: "ICX 7450-48P", ports: "unverified", tput: "unverified", poe: "PoE+ up to 1500W budget", stack: "Up to 12, 960 Gbps stacking", os: "FastIron", mgmt: "unverified", use: "Enterprise GbE access, small aggregation", not: "25/100G core, multi-Gig AP backhaul", src: "https://www.scribd.com/document/785410271/5-Ruckus-ICX-7450-24-L2S", ver: 0 },
  { id: "d157", v: "ruckus", fam: "R770", type: "wireless", role: "wlan", model: "R770", ports: "1x10G PoE++ RJ45, 1x1G RJ45", tput: "Wi-Fi 7, 12.22 Gbps combined", poe: "PoE++ in (802.3bt)", stack: "n/a", os: "unverified", mgmt: "RUCKUS One, SmartZone, Unleashed", use: "High-density indoor Wi-Fi 7", not: "Outdoor, small-office budget Wi-Fi", src: "https://www.purdi.com/wp-content/uploads/2025/11/DS-RUCKUS-R770-en.pdf", ver: 0 },
  { id: "d158", v: "joindigital", fam: "Graphite AI", type: "naas", role: "wlan", model: "Graphite AI platform", ports: "No proprietary hardware", tput: "unverified (service, not device)", poe: "n/a", stack: "n/a", os: "Graphite (cloud-native)", mgmt: "Graphite cloud, OpsIQ AIOps", use: "Managed campus LAN, NaaS, multi-site", not: "Buyers wanting own hardware/OS, CLI switch control", src: "https://joindigital.com/naas/wifi-ethernet-internet", ver: 0 },
  { id: "d159", v: "joindigital", fam: "Graphite AI", type: "wireless", role: "wlan", model: "Open-standard Wi-Fi 7 AP (partner hardware)", ports: "unverified", tput: "unverified", poe: "unverified", stack: "n/a", os: "unverified", mgmt: "Graphite cloud", use: "Wi-Fi via NaaS, open-standard APs", not: "Spec-sheet comparison vs named APs", src: "https://joindigital.com/about/our-story", ver: 0 },
  { id: "d160", v: "joindigital", fam: "Graphite AI", type: "switch", role: "access", model: "Open-standard multi-Gig switch (partner hardware)", ports: "unverified", tput: "unverified", poe: "unverified", stack: "unverified", os: "unverified", mgmt: "Graphite cloud", use: "Wired access via NaaS, open-standard switches", not: "Spec-sheet comparison vs named switches", src: "https://joindigital.com/naas/wifi-ethernet-internet", ver: 0 },
  { id: "d161", v: "tplink", fam: "Omada Pro S7500", type: "switch", role: "core", model: "S7500-48XF4C", ports: "48x10G SFP+, 4x100G QSFP28", tput: "1760 Gbps, 600 Mpps", poe: "No", stack: "Up to 12, 800 Gbps", os: "unverified", mgmt: "Omada Pro SDN controller", use: "Campus aggregation/core, 100G uplinks", not: "PoE access, small branch", src: "https://test.tp-link.com/en/business-networking/omada-pro-switch-l3-managed/s7500-48xf4c/", ver: 0 },
  { id: "d162", v: "tplink", fam: "Omada Pro S6500", type: "switch", role: "access", model: "S6500-48M6Y", ports: "48x2.5G RJ45, 6x25G SFP28", tput: "540 Gbps, 401.7 Mpps", poe: "No", stack: "Up to 12, 300 Gbps", os: "unverified", mgmt: "Omada Pro SDN controller", use: "Multi-Gig access/distribution, 25G uplinks", not: "PoE access, 100G core", src: "https://static.tp-link.com/upload/product-overview/2026/202609/20260923/S6500-48M6Y(UN)1.0_datasheet.pdf", ver: 0 },
  { id: "d163", v: "tplink", fam: "Omada Campus SG6654", type: "switch", role: "access", model: "SG6654XHP", ports: "48x1G PoE+ RJ45, 6x10G SFP+", tput: "216 Gbps", poe: "PoE+ 1440W", stack: "Physical stacking", os: "unverified", mgmt: "Omada SDN controller, web GUI, CLI", use: "SMB/enterprise PoE access, L3", not: "25/100G core, multi-Gig APs", src: "https://www.omadanetworks.com/en/business-networking/omada-switch-campus/sg6654xhp/", ver: 0 },
  { id: "d164", v: "tplink", fam: "Omada Gateway", type: "router", role: "wan", model: "ER8411", ports: "2x10G SFP+, 1x1G SFP, 8x1G RJ45", tput: "NAT 9.4 Gbps, IPsec ~2.9 Gbps", poe: "No", stack: "n/a", os: "unverified", mgmt: "Omada SDN controller", use: "10G multi-WAN VPN gateway, SMB/enterprise", not: "NGFW inspection, PoE switching", src: "https://static.tp-link.com/upload/product-overview/2026/202611/20261106/ER8411(UN)1.20_Datasheet.pdf", ver: 0 },
  { id: "d165", v: "tplink", fam: "Omada Gateway", type: "router", role: "wan", model: "ER707-M2", ports: "2x2.5G RJ45, 1x1G SFP, 4x1G RJ45", tput: "NAT 2.36 Gbps, IPsec ~650 Mbps", poe: "No", stack: "n/a", os: "unverified", mgmt: "Omada SDN controller", use: "Small-business multi-Gig VPN router", not: "10G WAN, heavy inspection", src: "https://static.tp-link.com/upload/product-overview/2024/202408/20240821/ER707-M2(UN)1.0_Datasheet.pdf", ver: 0 },
  { id: "d166", v: "tplink", fam: "Omada EAP", type: "wireless", role: "wlan", model: "EAP783", ports: "2x10G Ethernet", tput: "Wi-Fi 7 BE22000, 21.5 Gbps combined", poe: "PoE++ in (802.3bt)", stack: "n/a", os: "unverified", mgmt: "Omada SDN controller", use: "High-density indoor Wi-Fi 7", not: "Outdoor, budget Wi-Fi 6", src: "https://www.tp-link.com/sg/business-networking/omada-wifi-wifi7/eap783/(us)%20v1/?app=deco", ver: 0 },
  { id: "d167", v: "tplink", fam: "Omada EAP", type: "wireless", role: "wlan", model: "EAP772", ports: "1x2.5G Ethernet", tput: "Wi-Fi 7 BE11000, 11 Gbps combined", poe: "PoE+ in (802.3at)", stack: "n/a", os: "unverified", mgmt: "Omada SDN controller", use: "Mid-density indoor Wi-Fi 7", not: "10G backhaul, highest-density venues", src: "https://www.omadanetworks.com/en/business-networking/all-omada-wifi/?filterby=6324%7C6487%7C6823%7C6323%7C6095%7C5877%7C5787%7C5872%2C5885%7C5884", ver: 0 },
  { id: "d168", v: "forcepoint", fam: "NGFW 3500", type: "firewall", role: "firewall", model: "N3510", ports: "2x1G RJ45 fixed, modular to 66 ports, up to 100G", tput: "FW 600 Gbps, NGFW 140 Gbps", poe: "n/a", stack: "HA clustering", os: "unverified", mgmt: "SMC / Secure SD-WAN Manager", use: "Large enterprise, campus, DC edge", not: "Branch/small office, low cost", src: "https://www.forcepoint.com/sites/default/files/resources/datasheets/datasheet-forcepoint-ngfw-3500-series-appliance-en.pdf", ver: 0 },
  { id: "d169", v: "forcepoint", fam: "NGFW 3500", type: "firewall", role: "firewall", model: "N3505", ports: "2x1G RJ45 fixed, modular to 66 ports, up to 100G", tput: "FW 400 Gbps, NGFW 80 Gbps", poe: "n/a", stack: "HA clustering", os: "unverified", mgmt: "SMC / Secure SD-WAN Manager", use: "Campus/DC, lower-cost 3500 tier", not: "Small branch, 600 Gbps edge", src: "https://test.forcepoint.com/sites/default/files/2025-07/datasheet-forcepoint-3500-series-appliance-en.pdf", ver: 0 },
  { id: "d170", v: "forcepoint", fam: "NGFW 2300", type: "firewall", role: "firewall", model: "N2310", ports: "Up to 20x10G + 8x25G (modular)", tput: "FW 145 Gbps, NGFW 37 Gbps", poe: "n/a", stack: "HA clustering", os: "unverified", mgmt: "SMC", use: "Mid/large office, small DC", not: "Branch desktop, 100G DC", src: "https://www.forcepoint.com/es/resources/datasheets/forcepoint-network-security-platform-2300-series", ver: 0 },
  { id: "d171", v: "forcepoint", fam: "NGFW 2200", type: "firewall", role: "firewall", model: "N2210", ports: "unverified (modular 1U)", tput: "FW 120 Gbps, NGFW 13.5 Gbps", poe: "n/a", stack: "HA clustering", os: "unverified", mgmt: "SMC", use: "Mid/large office NGFW + SD-WAN", not: "Small branch, DC core", src: "https://www.forcepoint.com/pt-br/resources/datasheets/forcepoint-network-security-2200-series-appliance", ver: 0 },
  { id: "d172", v: "forcepoint", fam: "NGFW 120", type: "firewall", role: "firewall", model: "N120 (120W)", ports: "unverified (compact desktop, Wi-Fi option)", tput: "FW 4 Gbps, NGFW 450 Mbps", poe: "2x PoE+ ports", stack: "HA clustering", os: "unverified", mgmt: "SMC", use: "Remote/branch office, SD-WAN, Wi-Fi", not: "Large office, gigabit inspection", src: "https://www.forcepoint.com/resources/datasheets/forcepoint-network-security-120-series-appliance", ver: 0 },
  { id: "d173", v: "forcepoint", fam: "NGFW 60", type: "firewall", role: "firewall", model: "N61", ports: "unverified (compact desktop, 4x2.5G)", tput: "FW 4 Gbps, NGFW 700 Mbps", poe: "n/a", stack: "HA clustering", os: "unverified", mgmt: "SMC", use: "Smallest branch/store, SD-WAN", not: "Mid/large office, high inspection", src: "https://www.forcepoint.com/resources/datasheets/forcepoint-network-security-60-series-appliance", ver: 0 },
  { id: "d174", v: "sangfor", fam: "Athena NGFW", type: "firewall", role: "firewall", model: "NSF-7500A-I", ports: "8xGE RJ45, 8xGE SFP, 8x10G SFP+, 2 NIC slots", tput: "FW 170 Gbps, NGFW 60 Gbps (2025 datasheet)", poe: "n/a", stack: "unverified", os: "unverified", mgmt: "unverified", use: "Large enterprise/DC NGFW + WAF", not: "Small branch, low cost", src: "https://live-sangfor.pantheonsite.io/sites/default/files/2025-06/network_secure_datasheet_ds_p_nsf-7500a-i_20250618.pdf", ver: 0 },
  { id: "d175", v: "sangfor", fam: "Athena NGFW", type: "firewall", role: "firewall", model: "NSF-3400A-I", ports: "4xGE RJ45, 4xGE SFP, 8x10G SFP+, 2 NIC slots", tput: "FW 55 Gbps, NGFW 14 Gbps", poe: "n/a", stack: "unverified", os: "unverified", mgmt: "unverified", use: "Campus/enterprise NGFW + WAF", not: "Small branch, 100G DC", src: "https://live-sangfor.pantheonsite.io/sites/default/files/2026-05/Athena-NGFW-Datasheet-NSF-3400A-I.pdf", ver: 0 },
  { id: "d176", v: "sangfor", fam: "Athena NGFW", type: "firewall", role: "firewall", model: "NSF-3100A-I", ports: "unverified", tput: "FW 30 Gbps, NGFW 7 Gbps", poe: "n/a", stack: "unverified", os: "unverified", mgmt: "unverified", use: "Mid-size office NGFW", not: "Large campus, high inspection", src: "https://www.sangfor.com/sites/default/files/2026-07/sangfor-athena-ngfw-brochure.pdf", ver: 0 },
  { id: "d177", v: "sangfor", fam: "Athena NGFW", type: "firewall", role: "firewall", model: "NSF-1100A-I", ports: "8xGE RJ45, 2x10G SFP+, 1 NIC slot", tput: "FW 20 Gbps, NGFW 3 Gbps", poe: "n/a", stack: "unverified", os: "unverified", mgmt: "unverified", use: "Mid-size branch NGFW", not: "Large enterprise, 10G inspected", src: "https://www.sangfor.com/sites/default/files/2024-09/Network-Secure-Datasheet_DS_P_NSF-1100A-I_20240709.pdf", ver: 0 },
  { id: "d178", v: "sangfor", fam: "Athena NGFW", type: "firewall", role: "firewall", model: "NSF-1060A-I", ports: "8xGE RJ45, 2x10G SFP+", tput: "FW 20 Gbps, NGFW 2.6 Gbps", poe: "n/a", stack: "unverified", os: "unverified", mgmt: "unverified", use: "Small branch/desktop NGFW", not: "Rackmount HA, large office", src: "https://live-sangfor.pantheonsite.io/sites/default/files/2026-05/Athena-NGFW-Datasheet-NSF-1060A-I.pdf", ver: 0 },
  { id: "d179", v: "sangfor", fam: "Athena NGFW", type: "firewall", role: "firewall", model: "NSF-1030A-I", ports: "6xGE RJ45, 2x1G SFP", tput: "FW 2 Gbps, NGFW 1 Gbps", poe: "n/a", stack: "unverified", os: "unverified", mgmt: "unverified", use: "Smallest branch/desktop NGFW", not: "Mid/large office, WAF-heavy", src: "https://www.sangfor.com/sites/default/files/2026-07/sangfor-athena-ngfw-brochure.pdf", ver: 0 },
  { id: "d180", v: "sophos", fam: "XGS 2U", type: "firewall", role: "firewall", model: "XGS 8500", ports: "8xGE, 12x10G SFP+, 2xQSFP28 to 100G", tput: "FW 190 Gbps, Threat 92.5 Gbps", poe: "n/a", stack: "HA (unverified)", os: "SFOS", mgmt: "Sophos Central/Fusion", use: "Enterprise/campus/DC edge, flagship", not: "SMB, branch desktop", src: "https://assets.sophos.com/X24WTUEQ/at/7wf85vbnnqf939bbhtxgfk/sophos-firewall-br.pdf", ver: 0 },
  { id: "d181", v: "sophos", fam: "XGS 2U", type: "firewall", role: "firewall", model: "XGS 5500", ports: "8xGE, 8x10G SFP+, Flexi Port bays", tput: "FW 110 Gbps, Threat 46 Gbps", poe: "n/a", stack: "HA (unverified)", os: "SFOS", mgmt: "Sophos Central/Fusion", use: "Enterprise edge, 2U", not: "SMB, branch", src: "https://assets.sophos.com/X24WTUEQ/at/7wf85vbnnqf939bbhtxgfk/sophos-firewall-br.pdf", ver: 0 },
  { id: "d182", v: "sophos", fam: "XGS 1U", type: "firewall", role: "firewall", model: "XGS 3300", ports: "12 ports, 1 Flexi Port bay, to 20 max", tput: "FW 58 Gbps, Threat 12 Gbps", poe: "PoE+ on Flexi module only", stack: "HA (unverified)", os: "SFOS", mgmt: "Sophos Central/Fusion", use: "Large single site, distributed edge", not: "DC core, 100G edge", src: "https://assets.sophos.com/X24WTUEQ/at/7wf85vbnnqf939bbhtxgfk/sophos-firewall-br.pdf", ver: 0 },
  { id: "d183", v: "sophos", fam: "XGS 1U", type: "firewall", role: "firewall", model: "XGS 2100", ports: "10 ports, 1 Flexi Port bay, to 18 max", tput: "FW 30 Gbps, Threat 5.6 Gbps", poe: "PoE+ on Flexi module only", stack: "HA (unverified)", os: "SFOS", mgmt: "Sophos Central/Fusion", use: "Mid-market entry rackmount", not: "Large campus, heavy TLS", src: "https://assets.sophos.com/X24WTUEQ/at/7wf85vbnnqf939bbhtxgfk/sophos-firewall-br.pdf", ver: 0 },
  { id: "d184", v: "sophos", fam: "XGS Desktop Gen2", type: "firewall", role: "firewall", model: "XGS 138", ports: "8 ports incl 2x10G SFP+, 1 expansion slot", tput: "FW 19.1 Gbps, Threat 5.4 Gbps", poe: "2x PoE ports", stack: "n/a", os: "SFOS", mgmt: "Sophos Central/Fusion", use: "SMB needing PoE + 10G", not: "Large enterprise, 25G WAN", src: "https://assets.sophos.com/X24WTUEQ/at/7wf85vbnnqf939bbhtxgfk/sophos-firewall-br.pdf", ver: 1 },
  { id: "d185", v: "sophos", fam: "XGS Desktop Gen2", type: "firewall", role: "firewall", model: "XGS 118", ports: "10 ports, 1 expansion slot", tput: "FW 15.5 Gbps, Threat 3.25 Gbps", poe: "No", stack: "n/a", os: "SFOS", mgmt: "Sophos Central/Fusion", use: "Growing SMB, 5G-ready", not: "Large site, heavy inspection", src: "https://assets.sophos.com/X24WTUEQ/at/7wf85vbnnqf939bbhtxgfk/sophos-firewall-br.pdf", ver: 1 },
  { id: "d186", v: "sophos", fam: "Sophos Switch CS110", type: "switch", role: "access", model: "CS110-48FP", ports: "48x1G RJ45, 4x10G SFP+", tput: "unverified (switching capacity not in docs found)", poe: "PoE+ 740W", stack: "No", os: "unverified", mgmt: "Sophos Central/Fusion", use: "SMB access, PoE APs/phones", not: "Stacking, L3 routing, 2.5G", src: "https://maincdn.getuniqcli.com/products/sophos-plc/ls22fz60zzpcus/docs/1.pdf", ver: 0 },
  { id: "d187", v: "sophos", fam: "Sophos Switch CS210", type: "switch", role: "access", model: "CS210-48FP", ports: "32x1G + 16x2.5G RJ45, 4x10G SFP+", tput: "unverified (switching capacity not in docs found)", poe: "PoE+ 740W", stack: "No", os: "unverified", mgmt: "Sophos Central/Fusion", use: "Multi-Gig AP backhaul, SMB access", not: "Stacking, 10G access, DC", src: "https://maincdn.getuniqcli.com/products/sophos-plc/ls22fz60zzpcus/docs/1.pdf", ver: 0 },
  { id: "d188", v: "sophos", fam: "AP6", type: "wireless", role: "wlan", model: "AP6 840E", ports: "2x2.5G (1x PoE++ in)", tput: "Wi-Fi 6E, 8.35 Gbps combined", poe: "PoE++ in (802.3bt)", stack: "n/a", os: "unverified", mgmt: "Sophos Central/Fusion", use: "High-density indoor Wi-Fi 6E", not: "Wi-Fi 7, outdoor", src: "https://www.neweggbusiness.com/product/product.aspx?item=9b33-208-335", ver: 0 },
  { id: "d189", v: "sophos", fam: "AP6", type: "wireless", role: "wlan", model: "AP6 420", ports: "1x1G PoE+", tput: "Wi-Fi 6, 2.88 Gbps combined", poe: "PoE+ in (802.3at)", stack: "n/a", os: "unverified", mgmt: "Sophos Central/Fusion", use: "Small indoor Wi-Fi 6", not: "High-density, 6 GHz, 2.5G", src: "https://www.neweggbusiness.com/product/product.aspx?item=9b33-208-338", ver: 0 },
  { id: "d190", v: "watchguard", fam: "Firebox M", type: "firewall", role: "firewall", model: "M5850", ports: "8x1G RJ45, 6x1G SFP, 8x10G SFP+, 4x25G SFP28", tput: "FW 79 Gbps, UTM 27 Gbps", poe: "n/a", stack: "HA (unverified)", os: "unverified", mgmt: "unverified", use: "Large enterprise, 7500 users", not: "Small branch, low cost", src: "https://embed.widencdn.net/download/watchguard/opaidq4yox/Matrix_Product.pdf?u=kcaunj", ver: 0 },
  { id: "d191", v: "watchguard", fam: "Firebox M", type: "firewall", role: "firewall", model: "M595", ports: "12x2.5G RJ45, 2x10G RJ45, 2x1G SFP, 4x10G SFP+", tput: "FW 43 Gbps, UTM 7.2 Gbps", poe: "n/a", stack: "HA (unverified)", os: "unverified", mgmt: "unverified", use: "Mid/large office, 850 users", not: "Small branch, DC core", src: "https://www.watchguard.com/wgrd-products/rack-mount?acuuid_param_name=acuuid&acuuid=4376a50a-2f3f-4393-bfe2-a0d63d1d730e&sharedid=4376a50a-2f3f-4393-bfe2-a0d63d1d730e", ver: 0 },
  { id: "d192", v: "watchguard", fam: "Firebox M", type: "firewall", role: "firewall", model: "M395", ports: "12x2.5G RJ45, 2x1G SFP, 2x10G SFP+", tput: "FW 20 Gbps, UTM 3.85 Gbps", poe: "n/a", stack: "HA (unverified)", os: "unverified", mgmt: "unverified", use: "Mid-size office, 250 users", not: "Small branch, 25G edge", src: "https://www.watchguard.com/wgrd-products/rack-mount?acuuid_param_name=acuuid&acuuid=4376a50a-2f3f-4393-bfe2-a0d63d1d730e&sharedid=4376a50a-2f3f-4393-bfe2-a0d63d1d730e", ver: 0 },
  { id: "d193", v: "watchguard", fam: "Firebox T", type: "firewall", role: "firewall", model: "T175", ports: "2x2.5G, 4x1G, 2x10G SFP+", tput: "FW 10 Gbps, UTM 2.3 Gbps", poe: "No", stack: "n/a", os: "unverified", mgmt: "unverified", use: "Larger branch, 100 users", not: "Large office, 25G WAN", src: "https://embed.widencdn.net/download/watchguard/opaidq4yox/Matrix_Product.pdf?u=kcaunj", ver: 0 },
  { id: "d194", v: "watchguard", fam: "Firebox T", type: "firewall", role: "firewall", model: "T145", ports: "1x2.5G, 4x1G, 1xSFP+", tput: "FW 3.9 Gbps, UTM 710 Mbps", poe: "No", stack: "n/a", os: "unverified", mgmt: "unverified", use: "Small office/branch, 50 users, Wi-Fi 7 option", not: "Larger branch, gigabit UTM", src: "https://embed.widencdn.net/download/watchguard/opaidq4yox/Matrix_Product.pdf?u=kcaunj", ver: 0 },
  { id: "d195", v: "watchguard", fam: "Firebox T", type: "firewall", role: "firewall", model: "T125", ports: "1x2.5G, 4x1G", tput: "FW 3.06 Gbps, UTM 510 Mbps", poe: "No", stack: "n/a", os: "unverified", mgmt: "unverified", use: "Small office, 25 users", not: "Branch with 10G uplink, heavy UTM", src: "https://embed.widencdn.net/download/watchguard/opaidq4yox/Matrix_Product.pdf?u=kcaunj", ver: 0 },
  { id: "d196", v: "watchguard", fam: "AP330/AP340", type: "wireless", role: "wlan", model: "AP340", ports: "1x10G PoE+", tput: "Wi-Fi 7 tri-band, 9.3 Gbps combined", poe: "PoE+ in", stack: "n/a", os: "unverified", mgmt: "WatchGuard Cloud", use: "High-density indoor Wi-Fi 7", not: "Outdoor, budget Wi-Fi 6", src: "https://www.guardsite.com/wireless-series.asp", ver: 0 },
  { id: "d197", v: "watchguard", fam: "AP430CR", type: "wireless", role: "wlan", model: "AP430CR", ports: "1x5G PoE+, 1x1G", tput: "Wi-Fi 6, 2.4 Gbps (5G) + 574 Mbps (2.4G)", poe: "PoE+ in (802.3at)", stack: "n/a", os: "unverified", mgmt: "WatchGuard Cloud", use: "Rugged outdoor high-density Wi-Fi 6", not: "Indoor ceiling, Wi-Fi 7", src: "https://www.purdi.com/wp-content/uploads/2023/10/WatchGuard_Datasheet_Outdoor_AP430CR.pdf", ver: 0 },
];

/* ---------- small helpers ---------- */
function devEsc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function vendorById(id) {
  for (var i = 0; i < VENDORS.length; i++) if (VENDORS[i].id === id) return VENDORS[i];
  if (devUserVendors && devUserVendors[id]) return devUserVendors[id];
  return null;
}
function deviceById(id) {
  var list = devAllDevices();
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}
var DEV_TYPE_LABELS = { switch: "Switch", router: "Router", firewall: "Firewall", wireless: "Wireless", dpu: "DPU / SmartNIC", video: "Video / access", naas: "NaaS platform" };
var DEV_ROLE_LABELS = { wan: "WAN edge", core: "Core", distribution: "Distribution", access: "Access", "dc-leaf": "DC leaf", "dc-spine": "DC spine", firewall: "Firewall", wlan: "WLAN", radio: "Mission-critical radio", video: "Video security" };
function devTypeLabel(t) { return DEV_TYPE_LABELS[t] || t; }
function devRoleLabel(r) { return DEV_ROLE_LABELS[r] || r; }
function devReportLabels(vendor) {
  return (vendor.reports || []).map(function (r) { return DEV_REPORTS[r] || r; }).join(" · ");
}

/* ---------- filtering (pure) ---------- */
function filterDevices(list, f) {
  f = f || {};
  var q = (f.q || "").trim().toLowerCase();
  return (list || []).filter(function (d) {
    if (f.vendor && d.v !== f.vendor) return false;
    if (f.type && d.type !== f.type) return false;
    if (f.role && d.role !== f.role) return false;
    if (f.report) {
      var v = vendorById(d.v);
      if (!v || (v.reports || []).indexOf(f.report) < 0) return false;
    }
    if (q) {
      var hay = [d.model, d.fam, d.v, (vendorById(d.v) || {}).name, d.os, d.mgmt, d.use, d.ports, d.tput, d.speed || "", d.notes || ""].join(" ").toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  });
}

/* ---------- rendering (pure HTML strings) ---------- */
function renderDeviceCard(d) {
  var v = vendorById(d.v);
  var verBadge = d.user ? '<span class="dev-ver you">Added by you</span>'
    : (d.ver ? '<span class="dev-ver ok">verified</span>' : '<span class="dev-ver warn">unverified</span>');
  var spec = devEsc(d.ports) + " &bull; " + devEsc(d.tput);
  if (d.speed) spec += " &bull; " + devEsc(d.speed);
  return '<article class="device-card" data-id="' + devEsc(d.id) + '">' +
    '<h3>' + devEsc(d.model) + " " + verBadge + "</h3>" +
    '<p class="dev-sub">' + devEsc(v ? v.name : d.v) + " &bull; " + devEsc(d.fam) + "</p>" +
    '<p class="dev-meta">' + devEsc(devTypeLabel(d.type)) + " &bull; " + devEsc(devRoleLabel(d.role)) + "</p>" +
    '<p class="dev-spec">' + spec + "</p>" +
    '<p class="dev-use">' + devEsc(d.use) + "</p>" +
    '<div class="dev-actions">' +
    '<button type="button" class="btn ghost small" data-dev-detail="' + devEsc(d.id) + '">Details</button>' +
    '<button type="button" class="btn ghost small" data-dev-compare="' + devEsc(d.id) + '">Compare</button>' +
    '<button type="button" class="btn secondary small" data-dev-add="' + devEsc(d.id) + '">+ Planner</button>' +
    "</div></article>";
}
function renderDeviceDetail(d) {
  var v = vendorById(d.v);
  var rows = [
    ["Vendor", v ? v.name : d.v], ["Family", d.fam], ["Type", devTypeLabel(d.type)],
    ["Role", devRoleLabel(d.role)], ["Ports", d.ports]
  ];
  if (d.speed) rows.push(["Port speed", d.speed]);
  rows.push(["Throughput", d.tput],
    ["PoE", d.poe || "—"], ["Stacking", d.stack || "—"], ["OS", d.os], ["Management", d.mgmt]);
  var badge = d.user ? ' <span class="dev-ver you">Added by you</span>'
    : (d.ver ? ' <span class="dev-ver ok">verified vs datasheet</span>' : ' <span class="dev-ver warn">partly unverified — see note</span>');
  var html = '<h3>' + devEsc(d.model) + badge + "</h3>" +
    '<table class="tool-table"><tbody>' +
    rows.map(function (r) { return "<tr><th>" + devEsc(r[0]) + "</th><td>" + devEsc(r[1]) + "</td></tr>"; }).join("") +
    "</tbody></table>" +
    '<p><strong>Use it for:</strong> ' + devEsc(d.use) + "</p>" +
    '<p><strong>Not for:</strong> ' + devEsc(d.not) + "</p>";
  if (d.notes) html += '<p><strong>Your notes:</strong> ' + devEsc(d.notes) + "</p>";
  if (d.src) html += '<p><a href="' + devEsc(d.src) + '" target="_blank" rel="noopener">Vendor datasheet / product page &nearr;</a></p>';
  if (!d.ver && !d.user) html += '<p class="hint">[!] At least one field on this model could not be verified against the vendor datasheet — treat the unverified fields as a starting point and confirm before you buy.</p>';
  if (d.user) {
    html += '<p class="dev-you-note">Added by you — saved in the vault (Supabase, category Devices). Editing saves a new version; Delete moves it to Trash like a note, and you can restore it from there.</p>' +
      '<div class="dev-actions">' +
      '<button type="button" class="btn secondary small" data-dev-edit="' + devEsc(d.id) + '">Edit this device</button>' +
      '<button type="button" class="btn ghost small danger-btn" data-dev-delete="' + devEsc(d.id) + '">Delete</button>' +
      "</div>";
  }
  return html;
}
/* Compare 2–3 models side by side. */
function compareTable(devices) {
  if (!devices || !devices.length) return "";
  var fields = [
    ["Model", function (d) { return d.model; }],
    ["Vendor", function (d) { var v = vendorById(d.v); return v ? v.name : d.v; }],
    ["Family", function (d) { return d.fam; }],
    ["Type", function (d) { return devTypeLabel(d.type); }],
    ["Role", function (d) { return devRoleLabel(d.role); }],
    ["Ports", function (d) { return d.ports; }],
    ["Port speed", function (d) { return d.speed || "—"; }],
    ["Throughput", function (d) { return d.tput; }],
    ["PoE", function (d) { return d.poe || "—"; }],
    ["Stacking", function (d) { return d.stack || "—"; }],
    ["OS", function (d) { return d.os; }],
    ["Management", function (d) { return d.mgmt; }],
    ["Use for", function (d) { return d.use; }],
    ["Not for", function (d) { return d.not; }]
  ];
  var html = '<table class="tool-table dev-compare-table"><thead><tr><th></th>' +
    devices.map(function (d) { return "<th>" + devEsc(d.model) + "</th>"; }).join("") + "</tr></thead><tbody>";
  fields.forEach(function (f) {
    html += "<tr><th>" + devEsc(f[0]) + "</th>" + devices.map(function (d) { return "<td>" + devEsc(f[1](d)) + "</td>"; }).join("") + "</tr>";
  });
  return html + "</tbody></table>";
}

/* ---------- planner (pure builders) ---------- */
/* Planner stacks: { branch: [deviceId], campus: [deviceId], dc: [deviceId] } */
function stackToMarkdown(name, stacks) {
  var lines = ["# " + (name || "Architecture stack"), ""];
  var order = [["branch", "Branch"], ["campus", "Campus"], ["dc", "Data centre"]];
  order.forEach(function (pair) {
    var ids = stacks[pair[0]] || [];
    lines.push("## " + pair[1]);
    if (!ids.length) { lines.push("- _(none yet)_", ""); return; }
    ids.forEach(function (id) {
      var d = deviceById(id);
      if (!d) return;
      var v = vendorById(d.v);
      lines.push("- **" + d.model + "** (" + (v ? v.name : d.v) + " " + d.fam + ") — " + devRoleLabel(d.role) + ", " + d.ports + ", " + d.tput + (d.ver ? "" : " [unverified]"));
    });
    lines.push("");
  });
  lines.push("_Planned in the Vinay Vault Devices tab._");
  return lines.join("\n");
}
/* Map node type for the Network Maps builder. */
function mapTypeFor(d) {
  if (d.type === "router") return "Router";
  if (d.type === "firewall") return "Firewall";
  if (d.type === "wireless") return "Access Point";
  if (d.type === "dpu") return "Server"; /* server-side accelerator card */
  if (d.type === "naas") return "Cloud"; /* a cloud service, not a box */
  if (d.type === "video") return "Other"; /* no camera stencil in Maps */
  if (d.role === "core" || d.role === "distribution" || d.role === "dc-leaf" || d.role === "dc-spine") return "L3 Switch";
  return "L2 Switch";
}
/* Stack -> a Network Maps JSON payload ({__vinayVaultMap, name, nodes, links}).
   Columns: branch x=120, campus x=420, DC x=720; chained links per stack. */
function stackToMap(name, stacks) {
  var cols = { branch: 120, campus: 420, dc: 720 };
  var nodes = [];
  var links = [];
  var n = 0;
  ["branch", "campus", "dc"].forEach(function (key) {
    var ids = stacks[key] || [];
    var prevId = null;
    ids.forEach(function (id, i) {
      var d = deviceById(id);
      if (!d) return;
      n++;
      var nodeId = "dev-" + n;
      nodes.push({
        id: nodeId, type: mapTypeFor(d), x: cols[key], y: 80 + i * 110,
        name: d.model, ip: "", model: d.model,
        notes: (vendorById(d.v) || {}).name + " " + d.fam + " — " + devRoleLabel(d.role)
      });
      if (prevId) {
        links.push({ id: "dev-l" + n, from: prevId, to: nodeId, label: "uplink", media: key === "dc" ? "fiber" : "copper", speed: "" });
      }
      prevId = nodeId;
    });
  });
  return { __vinayVaultMap: true, name: name || "Architecture stack", nodes: nodes, links: links };
}

/* ---------- user-added devices (Supabase, category "Devices") ----------
   One row per device: title "<Vendor> <Model>", content = JSON with
   __vinayVaultDevice: true plus every field (see devDeviceToRow).
   Version-based like notes: edit inserts a new row with the same
   title+category (newest wins), delete inserts a tombstone row (the
   vault's softDeleteRow) so the device lands in Trash and restores.
   mergeUserDevices() runs from script.js fetchPosts() after every
   sync and rebuilds the merged list; user rows override built-ins
   with the same vendor+model key and are badged "Added by you". */
var DEVICE_CATEGORY = "Devices";
var devUserDevices = [];   /* parsed user device objects (user: true) */
var devUserVendors = {};   /* id -> { id, name, reports: [], focus } for custom vendors */
var devEditingId = null;   /* id of the user device being edited, or null */
var devEditingDevice = null;
var devAddDupConfirmed = false;
var devDetailId = null;    /* id shown in the detail panel, or null */

function isDeviceRow(p) {
  if ((p.category || "") !== DEVICE_CATEGORY) return false;
  try { var o = JSON.parse(p.content || ""); return !!o && o.__vinayVaultDevice === true; } catch (e) { return false; }
}
function devIsTombstoneContent(content) {
  try { var o = JSON.parse(content || ""); return !!o && o.__vinayVaultDeleted === true; } catch (e) { return false; }
}
function devVendorSlug(name) {
  return String(name || "").toLowerCase().replace(/&/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "vendor";
}
/* A typed vendor name that matches a built-in vendor (any case) uses
   that vendor's id; anything else becomes a custom "u-<slug>" vendor. */
function devResolveVendorId(name) {
  var n = String(name || "").trim();
  if (!n) return "";
  for (var i = 0; i < VENDORS.length; i++) if (VENDORS[i].name.toLowerCase() === n.toLowerCase()) return VENDORS[i].id;
  return "u-" + devVendorSlug(n);
}
function devDeviceKey(d) {
  return (d.v || "") + "\u0000" + String(d.model || "").trim().toLowerCase();
}
function devUserDeviceById(id) {
  for (var i = 0; i < devUserDevices.length; i++) if (devUserDevices[i].id === id) return devUserDevices[i];
  return null;
}
/* Merged encyclopedia: shipped models in order, user rows replacing a
   built-in with the same vendor+model key, brand-new user models
   appended. Read fresh on every call so harness DEVICES swaps work. */
function devAllDevices() {
  var out = DEVICES.slice();
  var index = {};
  out.forEach(function (d, i) { index[devDeviceKey(d)] = i; });
  devUserDevices.forEach(function (d) {
    var k = devDeviceKey(d);
    if (k in index) out[index[k]] = d;
    else { index[k] = out.length; out.push(d); }
  });
  return out;
}
function devAllVendors() {
  var out = VENDORS.slice();
  Object.keys(devUserVendors).forEach(function (id) { out.push(devUserVendors[id]); });
  return out;
}
/* Parse one Supabase row into a device object. Returns null for
   non-device rows, tombstones (handled by the caller) and malformed
   content. Every field is normalised to a string so renderers never
   see undefined. */
function parseUserDeviceRow(p) {
  var o;
  try { o = JSON.parse(p.content || ""); } catch (e) { return null; }
  if (!o || o.__vinayVaultDevice !== true) return null;
  if (!o.model || !o.v) return null;
  var s = function (x) { return String(x == null ? "" : x).trim(); };
  return {
    id: "u" + Number(p.id), rowId: Number(p.id), title: p.title || "",
    v: s(o.v), vendorName: s(o.vendorName) || s(o.v), fam: s(o.fam) || s(o.model),
    type: s(o.type) || "switch", role: s(o.role) || "access", model: s(o.model),
    ports: s(o.ports), speed: s(o.speed), tput: s(o.tput), poe: s(o.poe), stack: s(o.stack),
    os: s(o.os), mgmt: s(o.mgmt), use: s(o.use), not: s(o.not), src: s(o.src), notes: s(o.notes),
    ver: 0, user: true, updatedAt: s(o.updatedAt) || (p.created_at || "")
  };
}
function devDeviceTitle(v) {
  return ((v.vendorName || v.v || "").trim() + " " + (v.model || "").trim()).trim();
}
function devDeviceSummary(v) {
  var s = [v.vendorName || v.v || "", v.model].filter(Boolean).join(" ") +
    " — " + devTypeLabel(v.type) + ", " + devRoleLabel(v.role);
  if (v.ports) s += " — " + v.ports;
  if (v.tput) s += " · " + v.tput;
  return s;
}
/* A form value set -> the Supabase row { title, content } to insert.
   ver is always 0 for user rows: never claimed verified. */
function devDeviceToRow(v) {
  var content = {
    __vinayVaultDevice: true, v: v.v, vendorName: v.vendorName, fam: v.fam || v.model,
    type: v.type, role: v.role, model: v.model, ports: v.ports || "", speed: v.speed || "",
    tput: v.tput || "", poe: v.poe || "", stack: v.stack || "", os: v.os || "", mgmt: v.mgmt || "",
    use: v.use || "", not: v.not || "", src: v.src || "", notes: v.notes || "",
    summary: devDeviceSummary(v), ver: 0, user: true, updatedAt: new Date().toISOString()
  };
  return { title: devDeviceTitle(v), content: JSON.stringify(content) };
}
/* Load the user's devices from allPosts (the vault sync): newest live
   row per (title, "Devices") group wins; a group whose newest row is a
   tombstone stays deleted. Rebuilds the merged list, registers custom
   vendors, drops planner/compare entries that no longer exist, and
   re-renders the page when on it. Called from script.js fetchPosts()
   after every sync, and defensively from initDevices(). */
function mergeUserDevices() {
  if (typeof allPosts === "undefined" || !allPosts) return;
  var sorted = allPosts.slice().sort(function (a, b) {
    return (b.created_at || "").localeCompare(a.created_at || "") || Number(b.id) - Number(a.id);
  });
  var seen = {};
  var rows = [];
  sorted.forEach(function (p) {
    if ((p.category || "") !== DEVICE_CATEGORY) return;
    var k = ((p.title || "").trim().toLowerCase()) + "\u0000" + (p.category || "General");
    if (seen[k]) return; /* older version of a group already taken */
    seen[k] = true;
    if (devIsTombstoneContent(p.content)) return; /* deleted group */
    var d = parseUserDeviceRow(p);
    if (d) rows.push(d);
  });
  devUserDevices = rows;
  devUserVendors = {};
  rows.forEach(function (d) {
    if (!devUserVendors[d.v] && !vendorById(d.v) && d.vendorName) {
      devUserVendors[d.v] = { id: d.v, name: d.vendorName, reports: [], focus: "Added by you" };
    }
  });
  /* Prune planner/compare entries that vanished (deleted user device). */
  devCompare = devCompare.filter(function (id) { return !!deviceById(id); });
  ["branch", "campus", "dc"].forEach(function (k) {
    devPlanner[k] = devPlanner[k].filter(function (id) { return !!deviceById(id); });
  });
  if (!devEl("devices")) return;
  devFillFilterVendorSelect();
  devRenderChips();
  devRenderGrid();
  devRenderCompare();
  devRenderPlanner();
  if (devDetailId) {
    if (deviceById(devDetailId)) devShowDetail(devDetailId);
    else { var panel = devEl("devDetail"); if (panel) panel.hidden = true; devDetailId = null; }
  }
}

/* ---------- add-a-device form (pure parts: validation, duplicates) ---------- */
function devAddFormValues() {
  var sel = devEl("devAddVendor");
  var vendorSel = sel ? sel.value : "";
  var vendorName = "";
  var vendorId = "";
  if (vendorSel === "__other") {
    vendorName = (devEl("devAddVendorOther") ? devEl("devAddVendorOther").value : "").trim();
    vendorId = devResolveVendorId(vendorName);
  } else if (vendorSel) {
    var vb = vendorById(vendorSel);
    vendorId = vendorSel;
    vendorName = vb ? vb.name : vendorSel;
  }
  var val = function (id) { var el = devEl(id); return el ? el.value.trim() : ""; };
  return {
    v: vendorId, vendorName: vendorName,
    model: val("devAddModel"), fam: val("devAddFam") || val("devAddModel"),
    type: val("devAddType") || "switch", role: val("devAddRole") || "access",
    ports: val("devAddPorts"), speed: val("devAddSpeed"), tput: val("devAddTput"),
    poe: val("devAddPoe"), stack: val("devAddStack"), os: val("devAddOs"), mgmt: val("devAddMgmt"),
    use: val("devAddUse"), not: val("devAddNot"), src: val("devAddSrc"), notes: val("devAddNotes")
  };
}
/* Vendor + model are required. The source URL must be http(s) when
   given. The spec fields are free text in the encyclopedia ("256 Gbps",
   "PoE+ 30W/port"), so the numeric check is light: a port speed,
   throughput or PoE budget that is given must contain a number, unless
   it is one of the plain words the data uses (none / n/a / unverified). */
function devValidateAddForm(v) {
  var errs = [];
  if (!v.vendorName) errs.push("Vendor is required.");
  if (!v.model) errs.push("Model is required.");
  if (v.src && !/^https?:\/\//i.test(v.src)) errs.push("Source URL must start with http:// or https://.");
  if (v.speed && !/\d/.test(v.speed)) errs.push("Port speed should include a number (e.g. 10G, 25G).");
  if (v.tput && !/\d/.test(v.tput) && !/^(n\/a|unverified)$/i.test(v.tput)) errs.push("Throughput should include a number (e.g. 256 Gbps) or be “n/a”.");
  if (v.poe && !/\d/.test(v.poe) && !/^(none|n\/a|unverified)$/i.test(v.poe)) errs.push("PoE budget should include a number (e.g. 370W) or be “none”.");
  return errs;
}
/* Duplicate = same vendor id + same model (case-insensitive). User
   copies are reported first; excludeId skips the device being edited —
   including the built-in it shadows, so editing your own copy never
   trips the encyclopedia warning. */
function devFindDuplicate(v, excludeId) {
  var key = devDeviceKey(v);
  var excludeKey = null;
  if (excludeId) {
    var ex = devUserDeviceById(excludeId);
    if (ex) excludeKey = devDeviceKey(ex);
  }
  for (var i = 0; i < devUserDevices.length; i++) {
    if (excludeId && devUserDevices[i].id === excludeId) continue;
    if (devDeviceKey(devUserDevices[i]) === key) return { kind: "user", device: devUserDevices[i] };
  }
  for (var j = 0; j < DEVICES.length; j++) {
    if (excludeKey && devDeviceKey(DEVICES[j]) === excludeKey) continue;
    if (devDeviceKey(DEVICES[j]) === key) return { kind: "builtin", device: DEVICES[j] };
  }
  return null;
}

/* ---------- add-a-device form (DOM wiring) ---------- */
function devAddSetStatus(msg, isError) {
  var el = devEl("devAddStatus");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("error", !!isError);
}
function devFillAddVendorSelect() {
  var sel = devEl("devAddVendor");
  if (!sel) return;
  var cur = sel.value;
  sel.innerHTML = devAllVendors().map(function (v) {
    return '<option value="' + devEsc(v.id) + '">' + devEsc(v.name) + "</option>";
  }).join("") + '<option value="__other">Other — type a vendor…</option>';
  if (cur) sel.value = cur;
}
function devFillFilterVendorSelect() {
  var sel = devEl("devVendor");
  if (!sel) return;
  var cur = sel.value;
  sel.innerHTML = '<option value="">All vendors</option>' + devAllVendors().map(function (v) {
    return '<option value="' + devEsc(v.id) + '">' + devEsc(v.name) + "</option>";
  }).join("");
  sel.value = cur || "";
}
function devShowAddForm(show) {
  var panel = devEl("devAddPanel");
  var btn = devEl("devAddBtn");
  if (!panel) return;
  panel.hidden = !show;
  if (btn) btn.textContent = show ? "− Add a device" : "+ Add a device";
  if (show) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function devResetAddForm() {
  ["devAddVendorOther", "devAddModel", "devAddFam", "devAddPorts", "devAddSpeed", "devAddTput",
   "devAddPoe", "devAddStack", "devAddOs", "devAddMgmt", "devAddUse", "devAddNot", "devAddSrc",
   "devAddNotes"].forEach(function (id) { var el = devEl(id); if (el) el.value = ""; });
  var vsel = devEl("devAddVendor");
  if (vsel) { vsel.value = ""; vsel.disabled = false; }
  var msel = devEl("devAddModel");
  if (msel) msel.disabled = false;
  var wrap = devEl("devAddVendorOtherWrap");
  if (wrap) wrap.hidden = true;
  var hint = devEl("devAddEditHint");
  if (hint) hint.hidden = true;
  var title = devEl("devAddTitle");
  if (title) title.innerHTML = 'Add a device <span class="hint">// saved to the vault — Supabase, category Devices</span>';
  var saveBtn = devEl("devAddSaveBtn");
  if (saveBtn) saveBtn.textContent = "Save device";
  var dup = devEl("devAddDup");
  if (dup) dup.hidden = true;
  devEditingId = null;
  devEditingDevice = null;
  devAddDupConfirmed = false;
  devAddSetStatus("");
}
function devOpenAddForm() {
  devResetAddForm();
  devShowAddForm(true);
  var m = devEl("devAddModel");
  if (m) setTimeout(function () { m.focus(); }, 350);
}
function devShowDupPanel(dup) {
  var panel = devEl("devAddDup");
  var msg = devEl("devAddDupMsg");
  var editBtn = devEl("devAddDupEditBtn");
  var saveBtn = devEl("devAddDupSaveBtn");
  if (!panel || !msg) return;
  if (dup.kind === "user") {
    msg.textContent = "You already added “" + dup.device.model + "” — edit your existing entry instead, or save over it as a new version.";
    if (editBtn) editBtn.hidden = false;
    if (saveBtn) saveBtn.textContent = "Save as new version";
  } else {
    msg.textContent = "“" + dup.device.model + "” is already in the encyclopedia — save it as your own copy anyway?";
    if (editBtn) editBtn.hidden = true;
    if (saveBtn) saveBtn.textContent = "Save as my copy";
  }
  panel.hidden = false;
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function devEditUserDevice(id) {
  var d = devUserDeviceById(id);
  if (!d) return;
  devResetAddForm();
  devEditingId = d.id;
  devEditingDevice = d;
  var set = function (elId, val) { var el = devEl(elId); if (el) el.value = val || ""; };
  devFillAddVendorSelect();
  var vsel = devEl("devAddVendor");
  if (vsel) { vsel.value = d.v; vsel.disabled = true; }
  var wrap = devEl("devAddVendorOtherWrap");
  if (wrap) wrap.hidden = true;
  var msel = devEl("devAddModel");
  if (msel) { msel.value = d.model; msel.disabled = true; }
  set("devAddFam", d.fam);
  set("devAddType", d.type);
  set("devAddRole", d.role);
  set("devAddPorts", d.ports);
  set("devAddSpeed", d.speed);
  set("devAddTput", d.tput);
  set("devAddPoe", d.poe);
  set("devAddStack", d.stack);
  set("devAddOs", d.os);
  set("devAddMgmt", d.mgmt);
  set("devAddUse", d.use);
  set("devAddNot", d.not);
  set("devAddSrc", d.src);
  set("devAddNotes", d.notes);
  var hint = devEl("devAddEditHint");
  if (hint) hint.hidden = false;
  var title = devEl("devAddTitle");
  if (title) title.innerHTML = "Edit device — " + devEsc(d.model) + ' <span class="hint">// saving creates a new version</span>';
  var saveBtn = devEl("devAddSaveBtn");
  if (saveBtn) saveBtn.textContent = "Save changes";
  devShowAddForm(true);
}
function devDeleteUserDevice(id) {
  var d = devUserDeviceById(id);
  if (!d) return;
  var panel = devEl("devDetail");
  if (panel && devDetailId === id) { panel.hidden = true; devDetailId = null; }
  /* The vault's own delete: tombstone row, Trash, restore — same path
     as deleting a note (script.js softDeleteRow). */
  if (typeof allPosts !== "undefined" && typeof softDeleteRow === "function") {
    var row = null;
    for (var i = 0; i < allPosts.length; i++) if (Number(allPosts[i].id) === d.rowId) { row = allPosts[i]; break; }
    if (row) { softDeleteRow(row); return; }
  }
  /* Fallback when the vault delete is unavailable: tombstone directly. */
  if (typeof insertNote === "function" && typeof tombstoneContent === "function") {
    insertNote(devDeviceTitle(d), tombstoneContent(d.rowId), DEVICE_CATEGORY).then(function () {
      if (typeof fetchPosts === "function") fetchPosts(); else mergeUserDevices();
    });
  } else {
    devSetStatus("Vault delete is not available on this page load.", true);
  }
}
/* Save the form. Returns { ok: true } on success, { ok: false, error }
   on a validation/Supabase failure, or { ok: false, duplicate } when
   the duplicate panel was shown and the user must choose first. */
async function devSaveUserDevice() {
  var v = devAddFormValues();
  if (devEditingDevice) { /* identity is locked while editing */
    v.v = devEditingDevice.v;
    v.vendorName = devEditingDevice.vendorName;
    v.model = devEditingDevice.model;
  }
  var errs = devValidateAddForm(v);
  if (errs.length) { devAddSetStatus(errs.join(" "), true); return { ok: false, error: errs.join(" ") }; }
  var dup = devFindDuplicate(v, devEditingId);
  if (dup && !devAddDupConfirmed) {
    devShowDupPanel(dup);
    devAddSetStatus("That model already exists — choose below.", true);
    return { ok: false, duplicate: dup };
  }
  if (typeof insertNote !== "function") {
    devAddSetStatus("Vault note saving is not available on this page load.", true);
    return { ok: false, error: "insertNote unavailable" };
  }
  var row = devDeviceToRow(v);
  devAddSetStatus("Saving device to the vault…");
  var res;
  try { res = await insertNote(row.title, row.content, DEVICE_CATEGORY); }
  catch (e) { res = { error: e }; }
  if (res && res.error) {
    devAddSetStatus("Could not save the device: " + (res.error.message || "Supabase error"), true);
    return { ok: false, error: res.error.message || "Supabase error" };
  }
  var savedModel = v.model;
  var wasEdit = !!devEditingId;
  devResetAddForm();
  devShowAddForm(false);
  devSetStatus((wasEdit ? "Saved changes to “" : "Added “") + savedModel + "” to the Devices tab.");
  if (typeof fetchPosts === "function") await fetchPosts();
  else mergeUserDevices();
  return { ok: true };
}

/* ---------- DOM wiring (initDevices) ---------- */
function devEl(id) { return document.getElementById(id); }
var devPlanner = { branch: [], campus: [], dc: [] };
var devCompare = [];
var devFilters = { q: "", vendor: "", type: "", role: "", report: "" };

function devSetStatus(msg, isError) {
  var el = devEl("devStatus");
  if (!el) return;
  el.textContent = msg || "";
  el.classList.toggle("error", !!isError);
}
function devRenderChips() {
  var wrap = devEl("devVendorChips");
  if (!wrap) return;
  wrap.innerHTML = devAllVendors().map(function (v) {
    var on = devFilters.vendor === v.id;
    return '<button type="button" class="dev-chip' + (on ? " active" : "") + '" data-vendor="' + devEsc(v.id) + '" title="' + devEsc(v.focus) + " — " + devEsc(devReportLabels(v)) + '">' + devEsc(v.name) + "</button>";
  }).join("");
  wrap.querySelectorAll("[data-vendor]").forEach(function (b) {
    b.addEventListener("click", function () {
      devFilters.vendor = devFilters.vendor === b.getAttribute("data-vendor") ? "" : b.getAttribute("data-vendor");
      var sel = devEl("devVendor");
      if (sel) sel.value = devFilters.vendor;
      devRenderChips();
      devRenderGrid();
    });
  });
}
function devRenderGrid() {
  var grid = devEl("devGrid");
  var count = devEl("devCount");
  var empty = devEl("devEmpty");
  if (!grid) return;
  var list = filterDevices(devAllDevices(), devFilters);
  grid.innerHTML = list.map(renderDeviceCard).join("");
  if (count) count.textContent = list.length + " device" + (list.length === 1 ? "" : "s") + " — " + devAllVendors().length + " vendors";
  if (empty) empty.hidden = list.length !== 0;
  grid.querySelectorAll("[data-dev-detail]").forEach(function (b) {
    b.addEventListener("click", function () { devShowDetail(b.getAttribute("data-dev-detail")); });
  });
  grid.querySelectorAll("[data-dev-compare]").forEach(function (b) {
    b.addEventListener("click", function () { devToggleCompare(b.getAttribute("data-dev-compare")); });
  });
  grid.querySelectorAll("[data-dev-add]").forEach(function (b) {
    b.addEventListener("click", function () { devAddToPlanner(b.getAttribute("data-dev-add")); });
  });
}
function devShowDetail(id) {
  var d = deviceById(id);
  var panel = devEl("devDetail");
  if (!d || !panel) return;
  panel.innerHTML = renderDeviceDetail(d);
  panel.hidden = false;
  devDetailId = id;
  panel.querySelectorAll("[data-dev-edit]").forEach(function (b) {
    b.addEventListener("click", function () { devEditUserDevice(b.getAttribute("data-dev-edit")); });
  });
  panel.querySelectorAll("[data-dev-delete]").forEach(function (b) {
    b.addEventListener("click", function () { devDeleteUserDevice(b.getAttribute("data-dev-delete")); });
  });
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function devToggleCompare(id) {
  var i = devCompare.indexOf(id);
  if (i >= 0) devCompare.splice(i, 1);
  else {
    if (devCompare.length >= 3) { devSetStatus("Compare holds 3 devices — remove one first.", true); return; }
    devCompare.push(id);
  }
  devRenderCompare();
}
function devRenderCompare() {
  var wrap = devEl("devCompare");
  var empty = devEl("devCompareEmpty");
  if (!wrap) return;
  var devices = devCompare.map(deviceById).filter(Boolean);
  wrap.innerHTML = compareTable(devices);
  if (empty) empty.hidden = devices.length !== 0;
}
function devAddToPlanner(id) {
  var d = deviceById(id);
  if (!d) return;
  var stack = d.role === "wan" || d.role === "access" || d.role === "wlan" || d.role === "radio" || d.role === "video" ? "branch"
    : (d.role === "dc-leaf" || d.role === "dc-spine" ? "dc" : "campus");
  if (devPlanner[stack].indexOf(id) >= 0) { devSetStatus(d.model + " is already in the " + stack + " stack.", true); return; }
  devPlanner[stack].push(id);
  devRenderPlanner();
  devSetStatus(d.model + " added to the " + stack + " stack.");
}
function devRenderPlanner() {
  ["branch", "campus", "dc"].forEach(function (key) {
    var ul = devEl("devStack" + key.charAt(0).toUpperCase() + key.slice(1));
    if (!ul) return;
    ul.innerHTML = devPlanner[key].map(function (id) {
      var d = deviceById(id);
      if (!d) return "";
      return '<li>' + devEsc(d.model) + ' <span class="hint">' + devEsc(devRoleLabel(d.role)) + '</span> <button type="button" class="link-btn danger" data-dev-remove="' + devEsc(id) + '" data-stack="' + key + '">remove</button></li>';
    }).join("") || '<li class="hint">Empty — add devices from the grid above.</li>';
    ul.querySelectorAll("[data-dev-remove]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-stack");
        var id = b.getAttribute("data-dev-remove");
        devPlanner[k] = devPlanner[k].filter(function (x) { return x !== id; });
        devRenderPlanner();
      });
    });
  });
}
function devStackName() {
  var el = devEl("devStackName");
  return el ? el.value.trim() : "";
}
function devPlannerEmpty() {
  return !devPlanner.branch.length && !devPlanner.campus.length && !devPlanner.dc.length;
}
function initDevices() {
  if (!devEl("devices")) return; // not the devices page — no-op
  devFillFilterVendorSelect();
  devFillAddVendorSelect();
  var on = function (id, ev, fn) { var el = devEl(id); if (el) el.addEventListener(ev, fn); };
  on("devAddBtn", "click", function () {
    var p = devEl("devAddPanel");
    if (p) devShowAddForm(p.hidden);
  });
  on("devAddVendor", "change", function (e) {
    var wrap = devEl("devAddVendorOtherWrap");
    if (wrap) wrap.hidden = e.target.value !== "__other";
  });
  on("devAddCancelBtn", "click", function () { devResetAddForm(); devShowAddForm(false); });
  on("devAddSaveBtn", "click", function () { devSaveUserDevice(); });
  on("devAddDupSaveBtn", "click", function () {
    devAddDupConfirmed = true;
    var p = devEl("devAddDup");
    if (p) p.hidden = true;
    devSaveUserDevice();
  });
  on("devAddDupEditBtn", "click", function () {
    var dup = devFindDuplicate(devAddFormValues(), devEditingId);
    var p = devEl("devAddDup");
    if (p) p.hidden = true;
    if (dup && dup.kind === "user") devEditUserDevice(dup.device.id);
  });
  devResetAddForm(); /* fresh form; the panel stays hidden until opened */
  if ((location.hash || "") === "#add-device") devOpenAddForm();
  mergeUserDevices(); /* defensive: Supabase rows may already be in allPosts */
  devRenderChips();
  on("devSearch", "input", function (e) { devFilters.q = e.target.value; devRenderGrid(); });
  on("devVendor", "change", function (e) { devFilters.vendor = e.target.value; devRenderChips(); devRenderGrid(); });
  on("devType", "change", function (e) { devFilters.type = e.target.value; devRenderGrid(); });
  on("devRole", "change", function (e) { devFilters.role = e.target.value; devRenderGrid(); });
  on("devReport", "change", function (e) { devFilters.report = e.target.value; devRenderGrid(); });
  on("devSaveNoteBtn", "click", function () {
    if (devPlannerEmpty()) { devSetStatus("Planner is empty — add a device first.", true); return; }
    if (typeof insertNote !== "function") { devSetStatus("Vault note saving is not available on this page load.", true); return; }
    var name = devStackName() || "Architecture stack";
    devSetStatus("Saving stack as a vault note…");
    insertNote(name, stackToMarkdown(name, devPlanner), "Networking").then(function (res) {
      if (res && res.error) devSetStatus("Could not save the note: " + (res.error.message || "Supabase error"), true);
      else devSetStatus("Saved “" + name + "” as a Networking note in the vault.");
    }).catch(function (e) { devSetStatus("Could not save the note: " + (e && e.message ? e.message : e), true); });
  });
  on("devSendMapBtn", "click", function () {
    if (devPlannerEmpty()) { devSetStatus("Planner is empty — add a device first.", true); return; }
    var name = devStackName() || "Architecture stack";
    var map = stackToMap(name, devPlanner);
    try { localStorage.setItem("vv_devices_stack", JSON.stringify(map)); } catch (e) { devSetStatus("Could not hand the stack to Maps (storage blocked).", true); return; }
    var url = (typeof pageUrl === "function") ? pageUrl("maps.html") : "maps.html";
    window.open(url, "_blank");
    devSetStatus("Stack sent to Network Maps — it opens in a new tab. Hit Save map there to keep it.");
  });
  on("devExportJsonBtn", "click", function () {
    if (devPlannerEmpty()) { devSetStatus("Planner is empty — add a device first.", true); return; }
    var name = devStackName() || "Architecture stack";
    var payload = { name: name, stacks: devPlanner, devices: devPlanner.branch.concat(devPlanner.campus, devPlanner.dc).map(deviceById).filter(Boolean) };
    if (typeof downloadFile === "function") downloadFile("vinay-vault-stack-" + name.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() + ".json", JSON.stringify(payload, null, 2), "application/json");
    devSetStatus("Stack exported as JSON.");
  });
  on("devClearBtn", "click", function () {
    devPlanner = { branch: [], campus: [], dc: [] };
    devRenderPlanner();
    devSetStatus("Planner cleared.");
  });
  devRenderChips();
  devRenderGrid();
  devRenderCompare();
  devRenderPlanner();
}
document.addEventListener("DOMContentLoaded", initDevices);
