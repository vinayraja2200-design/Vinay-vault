/* Vinay Vault — CLI Cheat Sheets (Cisco IOS/NX-OS, Palo Alto PAN-OS,
   Fortinet FortiOS, Juniper Junos). Loaded BEFORE script.js (see
   gen-pages.mjs). All names are plain globals with a cheat* prefix so
   nothing collides with script.js/tools.js. 100% client-side: the
   command reference ships in this file, search/filter/copy run in the
   browser, nothing is sent anywhere. Pure functions (filterCheatCommands,
   cheatCounts) are testable in isolation; initCheatSheets() wires the
   page's DOM on DOMContentLoaded and no-ops on every other page.
   Split out of script.js like tools.js/news.js — each JS file stays
   well under 100 KB. */

/* ---------- vendors + categories ---------- */
var CHEAT_VENDORS = [
  { id: "all", name: "All vendors" },
  { id: "cisco", name: "Cisco IOS / NX-OS" },
  { id: "paloalto", name: "Palo Alto PAN-OS" },
  { id: "fortinet", name: "Fortinet FortiOS" },
  { id: "juniper", name: "Juniper Junos" }
];
var CHEAT_CATEGORIES = ["Routing", "Switching", "Firewall & Policy", "VPN", "Troubleshooting", "Debug & Capture", "System & Config"];

/* ---------- the reference ----------
   Row: [vendor, category, command, what it does].
   Placeholders in <angle brackets> are yours to fill in. */
var CHEAT_COMMANDS = [
  /* ===== Cisco IOS / NX-OS — Routing ===== */
  ["cisco", "Routing", "show ip route", "Full IPv4 routing table with protocol codes and next hops"],
  ["cisco", "Routing", "show ip route <prefix>", "Longest-match lookup for one prefix — which route actually wins"],
  ["cisco", "Routing", "show ip bgp summary", "BGP neighbours, AS, state, prefixes received — first stop for a down peer"],
  ["cisco", "Routing", "show ip bgp neighbors <ip> received-routes", "Routes a peer sent you, before your inbound policy (needs soft-reconfiguration or route-refresh)"],
  ["cisco", "Routing", "show ip bgp neighbors <ip> advertised-routes", "Routes you are advertising to that peer"],
  ["cisco", "Routing", "show ip bgp <prefix>", "Every path for a prefix, best path marked, attributes compared"],
  ["cisco", "Routing", "clear ip bgp <ip> soft in", "Re-apply inbound policy without dropping the session"],
  ["cisco", "Routing", "show ip ospf neighbor", "OSPF adjacencies and states — FULL is healthy, stuck in EXSTART/2-WAY is not"],
  ["cisco", "Routing", "show ip ospf database", "LSA database — check both sides agree on the topology"],
  ["cisco", "Routing", "show ip ospf interface brief", "OSPF interfaces, area, cost, neighbour count at a glance"],
  ["cisco", "Routing", "show ip eigrp neighbors", "EIGRP adjacencies, SRTT and queue counts"],
  ["cisco", "Routing", "show ip protocols", "Every routing protocol running, networks advertised, redistribution"],
  ["cisco", "Routing", "show route-map <name>", "Route-map clauses and hit counters — did the policy actually match?"],
  ["cisco", "Routing", "show ip prefix-list <name>", "Prefix-list entries with sequence numbers"],
  ["cisco", "Routing", "show ip cef <prefix>", "CEF forwarding entry — the hardware truth behind the RIB"],
  ["cisco", "Routing", "show ipv6 route", "IPv6 routing table"],
  ["cisco", "Routing", "show bfd neighbors", "BFD sessions — sub-second failure detection state for BGP/OSPF"],
  /* ===== Cisco — Switching ===== */
  ["cisco", "Switching", "show vlan brief", "VLANs and which ports belong to each"],
  ["cisco", "Switching", "show interfaces trunk", "Trunk ports, allowed VLANs, native VLAN mismatches"],
  ["cisco", "Switching", "show spanning-tree vlan <id>", "STP root, port roles/states for one VLAN"],
  ["cisco", "Switching", "show spanning-tree summary", "STP mode, root bridge per VLAN, portfast/BPDU-guard totals"],
  ["cisco", "Switching", "show mac address-table address <mac>", "Which port a MAC was learned on — trace a host through the fabric"],
  ["cisco", "Switching", "show etherchannel summary", "Port-channel members, LACP state, bundled or suspended"],
  ["cisco", "Switching", "show vpc", "NX-OS vPC domain, peer link, consistency status"],
  ["cisco", "Switching", "show interface <int> status", "Link state, speed/duplex, VLAN — err-disabled shows here"],
  ["cisco", "Switching", "show interface <int> counters errors", "CRC, giants, runts — physical-layer problem detector"],
  ["cisco", "Switching", "show power inline", "PoE budget, per-port draw, ports denied power"],
  ["cisco", "Switching", "show ip arp", "ARP table — IP to MAC, incomplete entries mean no answer"],
  ["cisco", "Switching", "show ip dhcp binding", "DHCP leases handed out by this device"],
  ["cisco", "Switching", "show ip dhcp snooping binding", "DHCP snooping table — the truth DAI and IP Source Guard enforce"],
  ["cisco", "Switching", "show port-security interface <int>", "Port-security state, violations, sticky MACs"],
  ["cisco", "Switching", "show authentication sessions interface <int>", "802.1X / MAB session state on a port (IBNS 2.0)"],
  ["cisco", "Switching", "show dot1x all summary", "802.1X supplicant/authenticator summary across ports"],
  ["cisco", "Switching", "show cdp neighbors detail", "Cisco neighbours with IP, platform, port — map the cabling"],
  ["cisco", "Switching", "show lldp neighbors detail", "Vendor-neutral neighbour discovery, same idea as CDP"],
  /* ===== Cisco — Firewall & Policy ===== */
  ["cisco", "Firewall & Policy", "show access-lists", "ACLs with per-line hit counters — zero hits = rule never matched"],
  ["cisco", "Firewall & Policy", "show ip access-lists <name>", "One ACL in detail with match counts"],
  ["cisco", "Firewall & Policy", "show policy-map interface <int>", "QoS policy applied to an interface, class counters, drops"],
  ["cisco", "Firewall & Policy", "show class-map", "QoS class definitions"],
  ["cisco", "Firewall & Policy", "show ip nat translations", "Live NAT table — inside/outside mappings right now"],
  ["cisco", "Firewall & Policy", "show ip nat statistics", "NAT hits, misses, pool exhaustion"],
  ["cisco", "Firewall & Policy", "clear ip nat translation *", "Flush NAT table (careful: breaks live sessions)"],
  ["cisco", "Firewall & Policy", "show zone security", "ZBFW zones (IOS zone-based firewall)"],
  ["cisco", "Firewall & Policy", "show policy-map type inspect zone-pair", "ZBFW zone-pair policies and session counters"],
  /* ===== Cisco — VPN ===== */
  ["cisco", "VPN", "show crypto isakmp sa", "IKEv1 Phase 1 SAs — QM_IDLE means up"],
  ["cisco", "VPN", "show crypto ipsec sa", "IPsec Phase 2 SAs, encrypt/decrypt counters — one-way counters = one-way tunnel"],
  ["cisco", "VPN", "show crypto ikev2 sa", "IKEv2 SAs and state"],
  ["cisco", "VPN", "show crypto session", "Crypto session summary per tunnel"],
  ["cisco", "VPN", "show dmvpn", "DMVPN hub/spoke NHRP registrations"],
  ["cisco", "VPN", "show ip nhrp", "NHRP cache — spoke-to-spoke shortcut state"],
  /* ===== Cisco — Troubleshooting ===== */
  ["cisco", "Troubleshooting", "show ip interface brief", "Every interface, IP, up/down — the classic first command"],
  ["cisco", "Troubleshooting", "show interfaces <int>", "Full interface detail: errors, drops, queueing, last flap"],
  ["cisco", "Troubleshooting", "show logging | include <text>", "Filter the log buffer — faster than scrolling"],
  ["cisco", "Troubleshooting", "show processes cpu sorted", "Top CPU processes — find the runaway"],
  ["cisco", "Troubleshooting", "show processes memory sorted", "Top memory consumers"],
  ["cisco", "Troubleshooting", "show environment all", "Power supplies, fans, temperature (platform dependent)"],
  ["cisco", "Troubleshooting", "ping <ip> source <int> repeat 100", "Extended ping from a chosen source — test the return path too"],
  ["cisco", "Troubleshooting", "traceroute <ip> source <int>", "Path trace from a chosen source interface"],
  ["cisco", "Troubleshooting", "show tcp brief", "TCP sessions the device itself holds (BGP, SSH, AAA)"],
  ["cisco", "Troubleshooting", "show users", "Who is logged in, from where"],
  ["cisco", "Troubleshooting", "show aaa sessions", "AAA session state — TACACS+/RADIUS auth debugging"],
  ["cisco", "Troubleshooting", "test aaa group tacacs+ <user> <pass> new-code", "Test TACACS+ credentials without logging out"],
  /* ===== Cisco — Debug & Capture ===== */
  ["cisco", "Debug & Capture", "debug ip packet detail", "Per-packet debug — CPU heavy, use with an ACL filter only"],
  ["cisco", "Debug & Capture", "debug ip icmp", "ICMP echo/reply and unreachable debugging"],
  ["cisco", "Debug & Capture", "debug ip ospf adj", "OSPF adjacency formation, step by step"],
  ["cisco", "Debug & Capture", "debug ip bgp updates", "BGP UPDATE messages in/out"],
  ["cisco", "Debug & Capture", "debug dot1x all", "802.1X state machine debugging"],
  ["cisco", "Debug & Capture", "debug radius", "RADIUS request/response debugging"],
  ["cisco", "Debug & Capture", "monitor capture CAP interface <int> both", "Embedded packet capture (EPC) on IOS-XE"],
  ["cisco", "Debug & Capture", "monitor capture CAP export flash:cap.pcap", "Export the capture as pcap for Wireshark"],
  ["cisco", "Debug & Capture", "undebug all", "Kill every debug — the panic button (u all)"],
  /* ===== Cisco — System & Config ===== */
  ["cisco", "System & Config", "show version", "IOS version, uptime, hardware, licence level"],
  ["cisco", "System & Config", "show running-config | section <text>", "One config section only — e.g. section router bgp"],
  ["cisco", "System & Config", "show running-config | include <text>", "Grep the config"],
  ["cisco", "System & Config", "show archive config differences", "Diff running vs startup config (needs archive enabled)"],
  ["cisco", "System & Config", "show inventory", "Chassis, modules, serial numbers — RMA gold"],
  ["cisco", "System & Config", "show license summary", "Smart Licensing state (IOS-XE)"],
  ["cisco", "System & Config", "copy running-config startup-config", "Save the config (wr mem)"],
  ["cisco", "System & Config", "reload in <minutes>", "Scheduled reload — the safety net before a risky change"],
  ["cisco", "System & Config", "reload cancel", "Cancel the scheduled reload once the change works"],
  ["cisco", "System & Config", "configure terminal", "Enter global config (conf t)"],
  ["cisco", "System & Config", "show clock detail", "Clock source — NTP sync state hides here"],

  /* ===== Palo Alto PAN-OS — Firewall & Policy ===== */
  ["paloalto", "Firewall & Policy", "show running security-policy", "Active security rulebase as the dataplane sees it"],
  ["paloalto", "Firewall & Policy", "test security-policy-match from <zone> to <zone> source <ip> destination <ip> protocol 6 destination-port <port>", "Which rule would this flow hit? Policy test without sending traffic"],
  ["paloalto", "Firewall & Policy", "show rule-hit-count vsys vsys1 rule-base security rules all", "Hit counts per security rule — find dead rules"],
  ["paloalto", "Firewall & Policy", "show session all filter source <ip>", "Live sessions from one source"],
  ["paloalto", "Firewall & Policy", "show session id <id>", "One session in full: rule, NAT, app, bytes, state"],
  ["paloalto", "Firewall & Policy", "show session info", "Session table capacity and throughput"],
  ["paloalto", "Firewall & Policy", "clear session all filter source <ip>", "Kill sessions from one source (forces re-evaluation)"],
  ["paloalto", "Firewall & Policy", "show running nat-policy", "Active NAT rulebase"],
  ["paloalto", "Firewall & Policy", "test nat-policy-match from <zone> to <zone> source <ip> destination <ip> protocol 6 destination-port <port>", "Which NAT rule applies to this flow"],
  ["paloalto", "Firewall & Policy", "show arp all", "ARP table per interface"],
  ["paloalto", "Firewall & Policy", "show mac all", "MAC table (Layer 2 / vwire deployments)"],
  ["paloalto", "Firewall & Policy", "show threat vault", "Threat log summary on-box"],
  ["paloalto", "Firewall & Policy", "show log traffic direction equal backward", "Recent traffic logs from the CLI"],
  ["paloalto", "Firewall & Policy", "show user ip-user-mapping all", "User-ID IP-to-user mappings currently known"],
  ["paloalto", "Firewall & Policy", "show user group-mapping state all", "Group mapping state from AD/LDAP"],
  ["paloalto", "Firewall & Policy", "debug user-id refresh group-mapping all", "Force a group-mapping refresh after AD changes"],
  /* ===== Palo Alto — Routing ===== */
  ["paloalto", "Routing", "show routing route", "Routing table (default virtual router)"],
  ["paloalto", "Routing", "show routing route destination <prefix>", "Route lookup for one destination"],
  ["paloalto", "Routing", "show routing protocol bgp summary", "BGP peers, state, prefixes"],
  ["paloalto", "Routing", "show routing protocol bgp peer <name>", "One BGP peer in detail"],
  ["paloalto", "Routing", "show routing protocol ospf neighbor", "OSPF neighbours and state"],
  ["paloalto", "Routing", "show routing fib", "Forwarding table — what the dataplane actually uses"],
  ["paloalto", "Routing", "show interface all", "Interfaces, zones, IPs, link state"],
  ["paloalto", "Routing", "show interface ethernet1/1", "One interface: counters, errors, speed/duplex"],
  /* ===== Palo Alto — VPN ===== */
  ["paloalto", "VPN", "show vpn ike-sa", "IKE SAs — Phase 1 state per gateway"],
  ["paloalto", "VPN", "show vpn ipsec-sa", "IPsec SAs with encrypt/decrypt counters"],
  ["paloalto", "VPN", "show vpn tunnel", "Tunnel interfaces and their state"],
  ["paloalto", "VPN", "show global-protect-gateway current-user", "Connected GlobalProtect users right now"],
  ["paloalto", "VPN", "show global-protect-gateway statistics", "GP gateway session statistics"],
  ["paloalto", "VPN", "test vpn ike-sa gateway <name>", "Force IKE negotiation for one gateway"],
  ["paloalto", "VPN", "test vpn ipsec-sa tunnel <name>", "Force IPsec SA negotiation for one tunnel"],
  /* ===== Palo Alto — Troubleshooting ===== */
  ["paloalto", "Troubleshooting", "show system info", "Model, PAN-OS version, serial, uptime"],
  ["paloalto", "Troubleshooting", "show system resources", "Management-plane CPU/memory, top processes"],
  ["paloalto", "Troubleshooting", "show running resource-monitor", "Dataplane CPU per core, packet buffers, session setup rate"],
  ["paloalto", "Troubleshooting", "show counter global filter delta yes", "Global counters since last read — drops, errors, reasons"],
  ["paloalto", "Troubleshooting", "show counter interface ethernet1/1", "Per-interface packet counters"],
  ["paloalto", "Troubleshooting", "ping host <ip> source <ip>", "Ping from a chosen source IP"],
  ["paloalto", "Troubleshooting", "traceroute host <ip> source <ip>", "Traceroute from a chosen source"],
  ["paloalto", "Troubleshooting", "show high-availability state", "HA pair state, sync, preemption"],
  ["paloalto", "Troubleshooting", "show high-availability all", "Full HA detail including link monitoring"],
  ["paloalto", "Troubleshooting", "request high-availability state suspend", "Suspend this unit to force failover (maintenance)"],
  ["paloalto", "Troubleshooting", "show jobs all", "Commit/download jobs and their results"],
  ["paloalto", "Troubleshooting", "show jobs id <id>", "One job's full output — why a commit failed"],
  /* ===== Palo Alto — Debug & Capture ===== */
  ["paloalto", "Debug & Capture", "debug dataplane packet-diag set filter match source <ip>", "Packet-diag filter for flow debugging"],
  ["paloalto", "Debug & Capture", "debug dataplane packet-diag set log feature flow basic", "Enable flow-basic packet diagnostics"],
  ["paloalto", "Debug & Capture", "debug dataplane packet-diag aggregate-logs", "Collect packet-diag logs after reproducing"],
  ["paloalto", "Debug & Capture", "debug dataplane packet-diag clear all", "Clear packet-diag filters/logs — always clean up"],
  ["paloalto", "Debug & Capture", "tcpdump filter \"host <ip>\" snaplen 0", "Management-plane tcpdump"],
  ["paloalto", "Debug & Capture", "view-pcap mgmt-pcap mgmt.pcap", "View a management-plane capture on-box"],
  /* ===== Palo Alto — System & Config ===== */
  ["paloalto", "System & Config", "configure", "Enter configuration mode"],
  ["paloalto", "System & Config", "commit", "Commit candidate config"],
  ["paloalto", "System & Config", "commit force", "Force commit (clears a stuck commit lock)"],
  ["paloalto", "System & Config", "show config running", "Running config in set/XML form"],
  ["paloalto", "System & Config", "show config candidate", "Uncommitted candidate config"],
  ["paloalto", "System & Config", "save config to <name>", "Save a named config snapshot"],
  ["paloalto", "System & Config", "load config from <name>", "Load a saved snapshot into candidate"],
  ["paloalto", "System & Config", "request system software check", "Check for PAN-OS updates"],
  ["paloalto", "System & Config", "request content upgrade check", "Check for content (App-ID/threat) updates"],
  ["paloalto", "System & Config", "show system disk-space", "Disk usage — full disks break logging and commits"],
  ["paloalto", "System & Config", "show panorama-status", "Panorama connection state (managed firewalls)"],

  /* ===== Fortinet FortiOS — Firewall & Policy ===== */
  ["fortinet", "Firewall & Policy", "show firewall policy", "Security policies in order"],
  ["fortinet", "Firewall & Policy", "diagnose firewall iprope list", "Policy table as the kernel sees it, with hit counters"],
  ["fortinet", "Firewall & Policy", "diagnose sys session list", "Live session table"],
  ["fortinet", "Firewall & Policy", "diagnose sys session filter src <ip>", "Filter session list to one source (then: diagnose sys session list)"],
  ["fortinet", "Firewall & Policy", "diagnose sys session clear", "Clear sessions matching the current filter"],
  ["fortinet", "Firewall & Policy", "get firewall policy", "Policy summary with UUIDs and counters"],
  ["fortinet", "Firewall & Policy", "show firewall vip", "Virtual IPs (DNAT)"],
  ["fortinet", "Firewall & Policy", "show firewall ippool", "IP pools used for SNAT"],
  ["fortinet", "Firewall & Policy", "diagnose firewall auth list", "Authenticated users (captive portal / FSSO)"],
  ["fortinet", "Firewall & Policy", "diagnose user fsso list", "FSSO logon table from AD"],
  /* ===== Fortinet — Routing ===== */
  ["fortinet", "Routing", "get router info routing-table all", "Full routing table"],
  ["fortinet", "Routing", "get router info routing-table details <prefix>", "Route lookup detail for one prefix"],
  ["fortinet", "Routing", "get router info bgp summary", "BGP neighbours and prefix counts"],
  ["fortinet", "Routing", "get router info bgp neighbors <ip> routes", "Routes received from a BGP neighbour"],
  ["fortinet", "Routing", "get router info ospf neighbor", "OSPF neighbours and state"],
  ["fortinet", "Routing", "get router info ospf database", "OSPF LSDB"],
  ["fortinet", "Routing", "diagnose ip route list", "Kernel routing table (what actually forwards)"],
  ["fortinet", "Routing", "get system interface physical", "Physical interfaces, link, speed"],
  /* ===== Fortinet — VPN ===== */
  ["fortinet", "VPN", "diagnose vpn ike gateway list", "IKE gateways and Phase 1 state"],
  ["fortinet", "VPN", "diagnose vpn tunnel list", "IPsec tunnels, selectors, byte counters"],
  ["fortinet", "VPN", "diagnose vpn tunnel stat", "Tunnel statistics summary"],
  ["fortinet", "VPN", "get vpn ssl monitor", "SSL-VPN connected users"],
  ["fortinet", "VPN", "diagnose vpn ssl list", "SSL-VPN sessions in detail"],
  ["fortinet", "VPN", "diagnose debug application ike -1", "IKE debug (with diagnose debug enable)"],
  /* ===== Fortinet — Troubleshooting ===== */
  ["fortinet", "Troubleshooting", "get system status", "Model, FortiOS version, serial, HA mode"],
  ["fortinet", "Troubleshooting", "get system performance status", "CPU, memory, session count, throughput"],
  ["fortinet", "Troubleshooting", "diagnose sys top", "Top processes by CPU/memory (like top)"],
  ["fortinet", "Troubleshooting", "diagnose hardware sysinfo memory", "Memory detail — conserve mode starts here"],
  ["fortinet", "Troubleshooting", "get system ha status", "HA cluster state, sync, heartbeat"],
  ["fortinet", "Troubleshooting", "diagnose sys ha checksum cluster", "Config checksum compare across HA members"],
  ["fortinet", "Troubleshooting", "execute ping <ip>", "Ping from the FortiGate"],
  ["fortinet", "Troubleshooting", "execute ping-options source <ip>", "Set ping source before execute ping"],
  ["fortinet", "Troubleshooting", "execute traceroute <ip>", "Traceroute from the FortiGate"],
  ["fortinet", "Troubleshooting", "get system arp", "ARP table"],
  ["fortinet", "Troubleshooting", "diagnose ip arp list", "Kernel ARP table with interface"],
  ["fortinet", "Troubleshooting", "execute dhcp lease-list", "DHCP leases served by the FortiGate"],
  /* ===== Fortinet — Debug & Capture ===== */
  ["fortinet", "Debug & Capture", "diagnose debug flow filter addr <ip>", "Flow debug filter for one host"],
  ["fortinet", "Debug & Capture", "diagnose debug flow trace start 100", "Trace next 100 packets through policy/NAT/routing decisions"],
  ["fortinet", "Debug & Capture", "diagnose debug enable", "Turn debug output on (flow/ike/etc.)"],
  ["fortinet", "Debug & Capture", "diagnose debug disable", "Turn debug output off — always clean up"],
  ["fortinet", "Debug & Capture", "diagnose debug reset", "Reset all debug filters and settings"],
  ["fortinet", "Debug & Capture", "diagnose sniffer packet any \"host <ip>\" 4 0 l", "Packet sniffer, all interfaces, with timestamps"],
  ["fortinet", "Debug & Capture", "diagnose debug application sslvpn -1", "SSL-VPN daemon debug"],
  ["fortinet", "Debug & Capture", "diagnose test application fnbamd 1", "FNBAMD (auth daemon) status — RADIUS/LDAP/FSSO"],
  /* ===== Fortinet — System & Config ===== */
  ["fortinet", "System & Config", "show full-configuration", "Entire config including defaults"],
  ["fortinet", "System & Config", "show system interface", "Interface configuration"],
  ["fortinet", "System & Config", "execute backup config flash <name>", "Back up config to flash"],
  ["fortinet", "System & Config", "execute restore config flash <name>", "Restore a flash config backup"],
  ["fortinet", "System & Config", "get system fortiguard-service status", "FortiGuard service connectivity"],
  ["fortinet", "System & Config", "execute update-now", "Force FortiGuard signature update"],
  ["fortinet", "System & Config", "diagnose autoupdate status", "Auto-update schedule and last result"],
  ["fortinet", "System & Config", "execute reboot", "Reboot the FortiGate"],

  /* ===== Juniper Junos — Routing ===== */
  ["juniper", "Routing", "show route", "Routing table (inet.0)"],
  ["juniper", "Routing", "show route <prefix> detail", "One prefix: protocol, preference, next hops, communities"],
  ["juniper", "Routing", "show route summary", "Route counts per table/protocol"],
  ["juniper", "Routing", "show bgp summary", "BGP peers, state, prefixes active/received"],
  ["juniper", "Routing", "show route receive-protocol bgp <peer>", "Routes a peer sent, before import policy"],
  ["juniper", "Routing", "show route advertising-protocol bgp <peer>", "Routes you advertise to that peer"],
  ["juniper", "Routing", "show ospf neighbor", "OSPF adjacencies and state"],
  ["juniper", "Routing", "show ospf database", "OSPF LSDB"],
  ["juniper", "Routing", "show isis adjacency", "IS-IS adjacencies"],
  ["juniper", "Routing", "show route forwarding-table", "Forwarding table — what the PFE actually uses"],
  ["juniper", "Routing", "show bfd session", "BFD sessions and state"],
  ["juniper", "Routing", "clear bgp neighbor <peer> soft-inbound", "Soft-clear a BGP peer (re-run import policy)"],
  /* ===== Juniper — Switching ===== */
  ["juniper", "Switching", "show vlans", "VLANs and member ports"],
  ["juniper", "Switching", "show ethernet-switching table", "MAC table with VLAN and interface"],
  ["juniper", "Switching", "show ethernet-switching interfaces", "Switching interface state, STP role"],
  ["juniper", "Switching", "show spanning-tree bridge", "STP root bridge and topology-change count"],
  ["juniper", "Switching", "show spanning-tree interface", "Per-port STP state/role"],
  ["juniper", "Switching", "show lacp interfaces", "LACP aggregates and partner state"],
  ["juniper", "Switching", "show interfaces terse", "Every interface, admin/link state, addresses — Junos ip int brief"],
  ["juniper", "Switching", "show interfaces <int> extensive", "Full interface counters and errors"],
  ["juniper", "Switching", "show arp", "ARP table"],
  ["juniper", "Switching", "show lldp neighbors", "LLDP neighbours"],
  ["juniper", "Switching", "show poe interface", "PoE status and draw per port (EX)"],
  ["juniper", "Switching", "show dot1x interface", "802.1X authenticator state per port (EX)"],
  /* ===== Juniper — Firewall & Policy (SRX) ===== */
  ["juniper", "Firewall & Policy", "show security policies", "SRX security policies by zone pair"],
  ["juniper", "Firewall & Policy", "show security policies hit-count", "Policy hit counts — find dead rules"],
  ["juniper", "Firewall & Policy", "show security flow session", "Live SRX sessions"],
  ["juniper", "Firewall & Policy", "show security flow session source-prefix <ip>", "Sessions from one source"],
  ["juniper", "Firewall & Policy", "clear security flow session source-prefix <ip>", "Clear sessions from one source"],
  ["juniper", "Firewall & Policy", "show security nat source summary", "Source NAT pools and usage"],
  ["juniper", "Firewall & Policy", "show security nat destination summary", "Destination NAT rule hits"],
  ["juniper", "Firewall & Policy", "show security zones", "Security zones and bound interfaces"],
  ["juniper", "Firewall & Policy", "show firewall filter <name>", "Stateless firewall filter counters (routers/EX)"],
  /* ===== Juniper — VPN ===== */
  ["juniper", "VPN", "show security ike security-associations", "IKE Phase 1 SAs (SRX)"],
  ["juniper", "VPN", "show security ipsec security-associations", "IPsec Phase 2 SAs and counters"],
  ["juniper", "VPN", "show security ipsec inactive-tunnels", "Tunnels down and why"],
  ["juniper", "VPN", "show services ipsec-vpn ike security-associations", "IKE SAs on MX/MS-MPC style VPN"],
  /* ===== Juniper — Troubleshooting ===== */
  ["juniper", "Troubleshooting", "show version", "Junos version, model, uptime"],
  ["juniper", "Troubleshooting", "show chassis hardware", "Hardware inventory with serials"],
  ["juniper", "Troubleshooting", "show chassis routing-engine", "RE CPU, memory, temperature, uptime"],
  ["juniper", "Troubleshooting", "show system processes extensive", "Top processes (like top)"],
  ["juniper", "Troubleshooting", "show log messages | match <text>", "Grep the messages log"],
  ["juniper", "Troubleshooting", "show system alarms", "Active chassis/system alarms"],
  ["juniper", "Troubleshooting", "ping <ip> source <ip> count 100", "Ping from a chosen source"],
  ["juniper", "Troubleshooting", "traceroute <ip> source <ip>", "Traceroute from a chosen source"],
  ["juniper", "Troubleshooting", "show chassis cluster status", "SRX HA cluster state"],
  ["juniper", "Troubleshooting", "show virtual-chassis status", "EX/QFX Virtual Chassis members and roles"],
  /* ===== Juniper — Debug & Capture ===== */
  ["juniper", "Debug & Capture", "monitor traffic interface <int> matching \"host <ip>\"", "Live packet monitor on an interface (tcpdump-style)"],
  ["juniper", "Debug & Capture", "monitor traffic interface <int> write-file /var/tmp/cap.pcap", "Capture to pcap for Wireshark"],
  ["juniper", "Debug & Capture", "monitor start messages", "Tail the messages log live"],
  ["juniper", "Debug & Capture", "set security flow traceoptions file flow.log", "SRX flow traceoptions (config mode)"],
  ["juniper", "Debug & Capture", "show log flow.log", "Read the flow trace after reproducing"],
  /* ===== Juniper — System & Config ===== */
  ["juniper", "System & Config", "configure", "Enter configuration mode"],
  ["juniper", "System & Config", "show | compare", "Diff candidate vs active config (config mode)"],
  ["juniper", "System & Config", "commit check", "Validate candidate config without applying"],
  ["juniper", "System & Config", "commit confirmed 5", "Commit with auto-rollback in 5 minutes unless confirmed — change safety net"],
  ["juniper", "System & Config", "commit", "Commit candidate config"],
  ["juniper", "System & Config", "rollback 1", "Load previous committed config into candidate"],
  ["juniper", "System & Config", "show configuration | display set", "Config in set-command form"],
  ["juniper", "System & Config", "show system commit", "Commit history — who changed what, when"],
  ["juniper", "System & Config", "request system snapshot", "Snapshot config+software to alternate media"],
  ["juniper", "System & Config", "request system reboot", "Reboot the device"]
];

/* ---------- pure helpers (harness-testable) ---------- */
function cheatEsc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function cheatVendorName(id) {
  for (var i = 0; i < CHEAT_VENDORS.length; i++) if (CHEAT_VENDORS[i].id === id) return CHEAT_VENDORS[i].name;
  return id;
}
/* Filter by vendor tab, category select and free-text query. Query
   matches command, description, category and vendor name. */
function filterCheatCommands(vendor, category, query) {
  var q = String(query || "").trim().toLowerCase();
  return CHEAT_COMMANDS.filter(function (r) {
    if (vendor && vendor !== "all" && r[0] !== vendor) return false;
    if (category && category !== "all" && r[1] !== category) return false;
    if (!q) return true;
    var hay = (r[2] + " " + r[3] + " " + r[1] + " " + cheatVendorName(r[0])).toLowerCase();
    return q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
  });
}
function cheatCounts() {
  var byVendor = {}, byCategory = {};
  CHEAT_COMMANDS.forEach(function (r) {
    byVendor[r[0]] = (byVendor[r[0]] || 0) + 1;
    byCategory[r[1]] = (byCategory[r[1]] || 0) + 1;
  });
  return { total: CHEAT_COMMANDS.length, byVendor: byVendor, byCategory: byCategory };
}
function renderCheatList(rows) {
  if (!rows.length) return '<p class="empty-state">No commands match — try a shorter search, e.g. "bgp", "session", "nat".</p>';
  return rows.map(function (r, i) {
    return '<article class="cheat-item">' +
      '<div class="cheat-main">' +
        '<code class="cheat-cmd">' + cheatEsc(r[2]) + '</code>' +
        '<p class="cheat-desc">' + cheatEsc(r[3]) + '</p>' +
      '</div>' +
      '<div class="cheat-side">' +
        '<span class="cheat-vendor cheat-v-' + cheatEsc(r[0]) + '">' + cheatEsc(cheatVendorName(r[0])) + '</span>' +
        '<span class="cheat-cat">' + cheatEsc(r[1]) + '</span>' +
        '<button type="button" class="btn ghost small cheat-copy" data-cheat-copy="' + i + '" title="Copy command">⧉ Copy</button>' +
      '</div>' +
    '</article>';
  }).join("");
}

/* ---------- DOM wiring (initCheatSheets) ---------- */
var cheatState = { vendor: "all", category: "all", query: "", rows: [] };
function cheatEl(id) { return document.getElementById(id); }
function cheatCopyText(text, btn) {
  var done = function () {
    if (!btn) return;
    var old = btn.textContent;
    btn.textContent = "Copied ✓";
    setTimeout(function () { btn.textContent = old; }, 1200);
  };
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { cheatFallbackCopy(text, done); });
      return;
    }
  } catch (e) { /* fall through */ }
  cheatFallbackCopy(text, done);
}
function cheatFallbackCopy(text, done) {
  try {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    if (document.execCommand) document.execCommand("copy");
    document.body.removeChild(ta);
    done();
  } catch (e) { /* clipboard unavailable — select manually */ }
}
function cheatRender() {
  var list = cheatEl("cheatList");
  if (!list) return;
  cheatState.rows = filterCheatCommands(cheatState.vendor, cheatState.category, cheatState.query);
  list.innerHTML = renderCheatList(cheatState.rows);
  var count = cheatEl("cheatCount");
  if (count) count.textContent = cheatState.rows.length + " of " + CHEAT_COMMANDS.length + " commands";
  var btns = list.querySelectorAll ? list.querySelectorAll("[data-cheat-copy]") : [];
  for (var i = 0; i < btns.length; i++) {
    btns[i].addEventListener("click", function () {
      var row = cheatState.rows[Number(this.getAttribute("data-cheat-copy"))];
      if (row) cheatCopyText(row[2], this);
    });
  }
}
function initCheatSheets() {
  if (!cheatEl("cheatsheets")) return; // not the cheat sheets page — no-op
  var tabs = cheatEl("cheatVendorTabs");
  if (tabs) {
    var counts = cheatCounts();
    tabs.innerHTML = CHEAT_VENDORS.map(function (v) {
      var n = v.id === "all" ? counts.total : (counts.byVendor[v.id] || 0);
      return '<button type="button" class="btn small cheat-vendor-btn' + (v.id === "all" ? " mode-active" : "") +
        '" data-cheat-vendor="' + v.id + '" aria-pressed="' + (v.id === "all") + '">' +
        cheatEsc(v.name) + ' <span class="cheat-tab-count">' + n + '</span></button>';
    }).join("");
    var tbtns = tabs.querySelectorAll ? tabs.querySelectorAll("[data-cheat-vendor]") : [];
    for (var i = 0; i < tbtns.length; i++) {
      tbtns[i].addEventListener("click", function () {
        cheatState.vendor = this.getAttribute("data-cheat-vendor");
        var all = tabs.querySelectorAll("[data-cheat-vendor]");
        for (var j = 0; j < all.length; j++) {
          var on = all[j] === this;
          all[j].classList.toggle("mode-active", on);
          all[j].setAttribute("aria-pressed", String(on));
        }
        cheatRender();
      });
    }
  }
  var cat = cheatEl("cheatCategory");
  if (cat) {
    cat.innerHTML = '<option value="all">All categories</option>' + CHEAT_CATEGORIES.map(function (c) {
      return '<option value="' + cheatEsc(c) + '">' + cheatEsc(c) + '</option>';
    }).join("");
    cat.addEventListener("change", function () { cheatState.category = cat.value; cheatRender(); });
  }
  var search = cheatEl("cheatSearch");
  if (search) search.addEventListener("input", function () { cheatState.query = search.value; cheatRender(); });
  cheatRender();
}
document.addEventListener("DOMContentLoaded", initCheatSheets);
