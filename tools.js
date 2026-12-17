/* Vinay Vault — Lab Tools (senior kit).
   Loaded BEFORE script.js (see index.html). All names are plain
   globals. The tools are 100% client-side: no network calls, no
   Supabase, nothing leaves the browser — safe to use on a live
   engagement. Pure functions (calcSubnet, planVlsm, aggregateSupernet,
   calcIPv6, identifyHash, md5Hex, hashText, decodeJwt, buildNmapCmd,
   genPassword, genPassphrase, testRegex, lookupPort) are testable in
   isolation; initTools() wires the page's DOM on DOMContentLoaded and
   no-ops on every other page. Split out of script.js like maps.js /
   tasks.js — script.js is already at the Cloudflare Pages asset-upload
   size limit, and each JS file now stays well under 100 KB. */

/* ---------- small helpers (no TextEncoder/btoa — pure JS, so the
   vm harness can run these too) ---------- */
function utf8Encode(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
      const lo = str.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) { cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00); i++; }
    }
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return new Uint8Array(bytes);
}
function utf8Decode(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length;) {
    const b0 = bytes[i];
    let cp, n;
    if (b0 < 0x80) { cp = b0; n = 1; }
    else if ((b0 & 0xe0) === 0xc0) { cp = b0 & 0x1f; n = 2; }
    else if ((b0 & 0xf0) === 0xe0) { cp = b0 & 0x0f; n = 3; }
    else if ((b0 & 0xf8) === 0xf0) { cp = b0 & 0x07; n = 4; }
    else throw new Error("Invalid UTF-8");
    for (let j = 1; j < n; j++) {
      if (i + j >= bytes.length || (bytes[i + j] & 0xc0) !== 0x80) throw new Error("Invalid UTF-8");
      cp = (cp << 6) | (bytes[i + j] & 0x3f);
    }
    if (cp >= 0x10000) { cp -= 0x10000; out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)); }
    else out += String.fromCharCode(cp);
    i += n;
  }
  return out;
}
const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64EncodeBytes(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_ALPHABET[b0 >> 2];
    out += B64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    out += i + 2 < bytes.length ? B64_ALPHABET[b2 & 63] : "=";
  }
  return out;
}
function b64DecodeBytes(str) {
  const clean = String(str).replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) throw new Error("Not valid Base64 — check padding and characters");
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64_ALPHABET.indexOf(clean[i]) << 18) | (B64_ALPHABET.indexOf(clean[i + 1]) << 12)
      | ((clean[i + 2] === "=" ? 0 : B64_ALPHABET.indexOf(clean[i + 2])) << 6)
      | (clean[i + 3] === "=" ? 0 : B64_ALPHABET.indexOf(clean[i + 3]));
    bytes.push((n >> 16) & 255);
    if (clean[i + 2] !== "=") bytes.push((n >> 8) & 255);
    if (clean[i + 3] !== "=") bytes.push(n & 255);
  }
  return new Uint8Array(bytes);
}
function b64UrlDecodeBytes(str) {
  const std = String(str).replace(/-/g, "+").replace(/_/g, "/");
  return b64DecodeBytes(std + "=".repeat((4 - (std.length % 4)) % 4));
}
function escHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function commaNum(s) { return String(s).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

/* ---------- IPv4 ---------- */
function ipv4ToInt(s) {
  if (typeof s !== "string") return null;
  const parts = s.trim().split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p) || (p.length > 1 && p[0] === "0")) return null; // leading zeros = octal ambiguity
    const v = Number(p);
    if (v < 0 || v > 255) return null;
    n = n * 256 + v;
  }
  return n >>> 0;
}
function intToIp(n) {
  n = n >>> 0;
  return ((n >>> 24) & 255) + "." + ((n >>> 16) & 255) + "." + ((n >>> 8) & 255) + "." + (n & 255);
}
function prefixToMask(p) {
  if (p === 0) return 0;
  return ((0xFFFFFFFF << (32 - p)) >>> 0);
}
function maskToPrefix(maskStr) {
  const m = ipv4ToInt(maskStr);
  if (m === null) return null;
  let p = 0, seenZero = false;
  for (let i = 31; i >= 0; i--) {
    const bit = (m >>> i) & 1;
    if (bit === 1) { if (seenZero) return null; p++; } else seenZero = true;
  }
  return p;
}
function ipClass(firstOctet) {
  if (firstOctet >= 1 && firstOctet <= 126) return "A";
  if (firstOctet === 127) return "A (loopback)";
  if (firstOctet <= 191) return "B";
  if (firstOctet <= 223) return "C";
  if (firstOctet <= 239) return "D (multicast)";
  return "E (experimental)";
}
function calcSubnet(ipStr, prefix) {
  const ip = ipv4ToInt(ipStr);
  if (ip === null) return { error: "Not a valid IPv4 address — four octets, 0–255, e.g. 192.168.1.10" };
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return { error: "Prefix must be a whole number, 0–32" };
  const mask = prefixToMask(prefix);
  const network = (ip & mask) >>> 0;
  const broadcast = (network | ((~mask) >>> 0)) >>> 0;
  const total = 2 ** (32 - prefix);
  const usable = prefix >= 31 ? 0 : total - 2;
  const r = {
    ip: intToIp(ip), prefix, cidr: intToIp(network) + "/" + prefix,
    network: intToIp(network), broadcast: intToIp(broadcast),
    first: prefix >= 31 ? "—" : intToIp(network + 1),
    last: prefix >= 31 ? "—" : intToIp(broadcast - 1),
    usable, total, netmask: intToIp(mask), wildcard: intToIp((~mask) >>> 0),
    ipClass: ipClass((ip >>> 24) & 255), note: null,
  };
  if (prefix === 31) r.note = "RFC 3021: a /31 has 2 usable addresses on point-to-point links.";
  if (prefix === 32) r.note = "Host route — a single address.";
  return r;
}
/* VLSM: carve a base network into subnets sized to each host count.
   Largest first (best fit), each subnet aligned to its own boundary. */
function planVlsm(baseIpStr, basePrefix, needs) {
  const base = calcSubnet(baseIpStr, basePrefix);
  if (base.error) return { error: base.error };
  const sorted = (needs || []).filter(n => Number.isInteger(n) && n > 0).sort((a, b) => b - a);
  if (!sorted.length) return { error: "Enter at least one host count, e.g. 100, 50, 25" };
  const baseNet = ipv4ToInt(base.network), baseBcast = ipv4ToInt(base.broadcast);
  let cursor = baseNet;
  const subnets = [];
  for (const need of sorted) {
    const hostBits = Math.ceil(Math.log2(need + 2));
    const pref = 32 - hostBits;
    if (pref < basePrefix) return { error: "Need " + need + " hosts, but that takes a /" + pref + " — bigger than the base /" + basePrefix };
    const size = 2 ** (32 - pref);
    if (cursor + size - 1 > baseBcast) return { error: "Out of space after " + subnets.length + " subnet(s) — " + need + " more hosts do not fit in " + base.cidr };
    const net = intToIp(cursor), bcast = intToIp(cursor + size - 1);
    subnets.push({ required: need, prefix: pref, network: net + "/" + pref, range: net + " – " + bcast, usable: size - 2 });
    cursor += size;
  }
  const remaining = cursor <= baseBcast ? intToIp(cursor) + " – " + intToIp(baseBcast) : "none — fully allocated";
  return { base: base.cidr, subnets, remaining };
}
/* Supernet / CIDR aggregation: the smallest single network covering
   every network in the list (common prefix of the lowest and highest
   address). Reports how much unlisted space the supernet also covers. */
function aggregateSupernet(cidrList) {
  const nets = [];
  for (const raw of cidrList) {
    const s = String(raw).trim();
    if (!s) continue;
    const m = s.match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/);
    if (!m) return { error: "Bad entry: '" + s + "' — use CIDR form, e.g. 192.168.0.0/24" };
    const ip = ipv4ToInt(m[1]), p = Number(m[2]);
    if (ip === null || p < 0 || p > 32) return { error: "Bad entry: '" + s + "'" };
    const net = (ip & prefixToMask(p)) >>> 0;
    nets.push({ net, bcast: (net | ((~prefixToMask(p)) >>> 0)) >>> 0, total: 2 ** (32 - p) });
  }
  if (!nets.length) return { error: "Enter at least one network, one per line" };
  if (nets.length === 1) return { supernet: intToIp(nets[0].net) + "/" + 32, total: nets[0].total, listedTotal: nets[0].total, extra: 0, note: "Only one network — it is already its own supernet." };
  const min = Math.min.apply(null, nets.map(n => n.net));
  const max = Math.max.apply(null, nets.map(n => n.bcast));
  const diff = (min ^ max) >>> 0;
  let common = 32;
  if (diff !== 0) { let h = 31; while (((diff >>> h) & 1) === 0) h--; common = 31 - h; }
  const superNet = (min & prefixToMask(common)) >>> 0;
  const total = 2 ** (32 - common);
  const listedTotal = nets.reduce((a, n) => a + n.total, 0);
  return {
    supernet: intToIp(superNet) + "/" + common,
    range: intToIp(superNet) + " – " + intToIp((superNet | ((~prefixToMask(common)) >>> 0)) >>> 0),
    total, listedTotal, extra: total - listedTotal,
    note: total === listedTotal ? "Exact fit — the supernet covers only the listed networks." : "The supernet also covers " + commaNum(total - listedTotal) + " unlisted addresses (gaps between your networks).",
  };
}

/* ---------- IPv6 (BigInt — a /64 alone has 2^64 addresses) ---------- */
function parseIPv6(s) {
  if (typeof s !== "string") return null;
  s = s.trim().toLowerCase();
  if (!s || s.split("::").length > 2) return null;
  let headParts = [], tailParts = [];
  if (s.indexOf("::") >= 0) {
    const halves = s.split("::");
    headParts = halves[0] ? halves[0].split(":") : [];
    tailParts = halves[1] ? halves[1].split(":") : [];
  } else headParts = s.split(":");
  function expand(parts) {
    const out = [];
    for (const p of parts) {
      if (p.indexOf(".") >= 0) {
        const v4 = ipv4ToInt(p);
        if (v4 === null) return null;
        out.push((v4 >>> 16) & 0xffff, v4 & 0xffff);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
        out.push(parseInt(p, 16));
      }
    }
    return out;
  }
  const head = expand(headParts), tail = expand(tailParts);
  if (head === null || tail === null) return null;
  const total = head.length + tail.length;
  if (s.indexOf("::") < 0 && total !== 8) return null;
  if (total > 8) return null;
  const groups = head.concat(new Array(8 - total).fill(0), tail);
  let v = 0n;
  for (const g of groups) v = (v << 16n) | BigInt(g);
  return v;
}
function bigIntToIPv6(v) {
  const groups = [];
  for (let i = 7; i >= 0; i--) groups.push(Number((v >> BigInt(i * 16)) & 0xffffn));
  // longest run of 2+ zero groups compresses to ::
  let bestStart = -1, bestLen = 0, curStart = -1, curLen = 0;
  for (let i = 0; i < 8; i++) {
    if (groups[i] === 0) { if (curStart < 0) { curStart = i; curLen = 1; } else curLen++; if (curLen > bestLen) { bestLen = curLen; bestStart = curStart; } }
    else { curStart = -1; curLen = 0; }
  }
  const hex = g => g.toString(16);
  if (bestLen < 2) return groups.map(hex).join(":");
  const left = groups.slice(0, bestStart).map(hex).join(":");
  const right = groups.slice(bestStart + bestLen).map(hex).join(":");
  return left + "::" + right;
}
function calcIPv6(addrStr, prefix) {
  const v = parseIPv6(addrStr);
  if (v === null) return { error: "Not a valid IPv6 address — e.g. 2001:db8:abcd:12::" };
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) return { error: "Prefix must be a whole number, 0–128" };
  const hostBits = 128 - prefix;
  const hostMask = hostBits === 0 ? 0n : ((1n << BigInt(hostBits)) - 1n);
  const network = v & ~hostMask & ((1n << 128n) - 1n);
  const last = network | hostMask;
  const total = 1n << BigInt(hostBits);
  return {
    network: bigIntToIPv6(network) + "/" + prefix,
    first: bigIntToIPv6(network),
    last: bigIntToIPv6(last),
    prefix, total: total.toString(), totalComma: commaNum(total.toString()),
    note: prefix === 128 ? "Host route — a single address." : prefix === 127 ? "Point-to-point link (RFC 6164)." : null,
  };
}

/* ---------- hashes ---------- */
/* Pure-JS MD5 (SubtleCrypto has no MD5). Standard RFC 1321. */
function md5Hex(input) {
  const bytes = utf8Encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const msg = new Uint8Array(paddedLen);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(paddedLen - 8, bitLen >>> 0, true);
  dv.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = [0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391];
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let off = 0; off < paddedLen; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++) M.push(dv.getUint32(off + i * 4, true));
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      B = (B + (((F << S[i]) | (F >>> (32 - S[i]))) | 0)) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  const wordHex = n => { let s = ""; for (let i = 0; i < 4; i++) s += ("0" + ((n >>> (i * 8)) & 0xff).toString(16)).slice(-2); return s; };
  return wordHex(a0) + wordHex(b0) + wordHex(c0) + wordHex(d0);
}
async function hashText(algo, str) {
  if (algo === "MD5") return md5Hex(str);
  const subtle = (typeof crypto !== "undefined" && crypto.subtle) || (typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.subtle);
  if (!subtle) throw new Error("SubtleCrypto is not available here (needs a secure context) — MD5 still works.");
  const buf = await subtle.digest(algo, utf8Encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}
/* Hash identification — every candidate carries its hashcat mode.
   Modes verified against hashcat's own docs / BHIS cheatsheet, Dec 2026:
   7500 is Kerberos 5 AS-REQ Pre-Auth (NOT AS-REP — AS-REP etype 23 is
   18200). Argon2 is 34000 (hashcat 7+). A bare 32-hex digest is
   ambiguous: MD5, NTLM and LM are all 32 hex chars. */
function identifyHash(input) {
  const s = String(input || "").trim();
  if (!s) return { error: "Paste a hash first" };
  const cands = [];
  const add = (type, mode, note) => cands.push({ type, mode, note, cmd: "hashcat -m " + mode + " hashes.txt rockyou.txt" });
  const hex = /^[0-9a-f]+$/i.test(s) ? s.length : 0;
  if (hex === 32) {
    add("MD5", 0, "Raw MD5 digest — fast, GPU-crackable in seconds for weak passwords.");
    add("NTLM", 1000, "Same length: NTLM is MD4 of the UTF-16LE password. SAM / NTDS.dit = NTLM; a web hash = MD5.");
    add("LM", 3000, "Same length. Empty LM is always aad3b435b51404eeaad3b435b51404ee.");
    add("MD4", 900, "Same length; rarer — mostly old Windows / NTLM-adjacent.");
  } else if (hex === 40) {
    add("SHA1", 100, "Raw SHA-1 digest.");
  } else if (hex === 56) {
    add("SHA-224", 1300, "Raw SHA-2/224 digest.");
  } else if (hex === 64) {
    add("SHA-256", 1400, "Raw SHA-2/256 digest.");
    add("SHA3-256", 5000, "Same length — Keccak-based SHA-3, different algorithm.");
  } else if (hex === 96) {
    add("SHA-384", 10800, "Raw SHA-2/384 digest.");
  } else if (hex === 128) {
    add("SHA-512", 1700, "Raw SHA-2/512 digest.");
  }
  if (/^\$2[aby]\$\d{2}\$[\.\/A-Za-z0-9]{53}$/.test(s)) add("bcrypt", 3200, "Blowfish-based, cost factor in the string ($2b$12$…). Slow by design.");
  if (/^\$1\$[^$]{1,8}\$[\.\/A-Za-z0-9]{22}$/.test(s)) add("md5crypt", 500, "Unix MD5 crypt ($1$), e.g. old /etc/shadow.");
  if (/^\$5\$(rounds=\d+\$)?[^$]{1,16}\$[\.\/A-Za-z0-9]{43}$/.test(s)) add("sha256crypt", 7400, "Unix SHA-256 crypt ($5$).");
  if (/^\$6\$(rounds=\d+\$)?[^$]{1,16}\$[\.\/A-Za-z0-9]{86}$/.test(s)) add("sha512crypt", 1800, "Unix SHA-512 crypt ($6$), default on most modern Linux.");
  if (/^\$7\$[^$]+\$[\.\/A-Za-z0-9]+$/.test(s)) add("scrypt", 8900, "Memory-hard KDF ($7$).");
  if (/^\$argon2(i|d|id)\$/.test(s)) add("Argon2", 34000, "Memory-hard KDF ($argon2i$ / $argon2id$). Hashcat 7+ only — older builds can't do it.");
  if (/^\$krb5tgs\$23\$/.test(s)) add("Kerberos 5 TGS-REP, etype 23 (RC4)", 13100, "Kerberoasting — service ticket, RC4. The classic kerberoast target.");
  if (/^\$krb5tgs\$18\$/.test(s)) add("Kerberos 5 TGS-REP, etype 18 (AES256)", 19700, "Kerberoasting, AES256 ticket.");
  if (/^\$krb5tgs\$17\$/.test(s)) add("Kerberos 5 TGS-REP, etype 17 (AES128)", 19600, "Kerberoasting, AES128 ticket.");
  if (/^\$krb5asrep\$23\$/.test(s)) add("Kerberos 5 AS-REP, etype 23 (RC4)", 18200, "AS-REP roasting — no pre-auth required on the account.");
  if (/^\$krb5asrep\$18\$/.test(s)) add("Kerberos 5 AS-REP, etype 18 (AES256)", 32200, "AS-REP roasting, AES256.");
  if (/^\$krb5asrep\$17\$/.test(s)) add("Kerberos 5 AS-REP, etype 17 (AES128)", 32100, "AS-REP roasting, AES128.");
  if (/^\$krb5pa\$23\$/.test(s)) add("Kerberos 5 AS-REQ Pre-Auth, etype 23 (RC4)", 7500, "Sniffed pre-auth timestamp — NOT AS-REP. Mode 7500 is often mislabelled as AS-REP; AS-REP is 18200.");
  if (/^\$krb5pa\$18\$/.test(s)) add("Kerberos 5 AS-REQ Pre-Auth, etype 18 (AES256)", 19900, "Sniffed pre-auth, AES256.");
  if (/^\$krb5pa\$17\$/.test(s)) add("Kerberos 5 AS-REQ Pre-Auth, etype 17 (AES128)", 19800, "Sniffed pre-auth, AES128.");
  if (/^[^:\s]+::[^:\s]+:[0-9a-f]{16}:[0-9a-f]{32}:[0-9a-f]+$/i.test(s)) add("NetNTLMv2", 5600, "Captured NTLMv2 challenge/response (Responder / coerced auth). Format: user::domain:challenge:NTproof:blob.");
  if (/^[^:\s]+::[^:\s]+:[0-9a-f]{48}:[0-9a-f]{48}:[0-9a-f]{16}$/i.test(s)) add("NetNTLMv1", 5500, "Captured NTLMv1 challenge/response — DES-based, weak; crackable down to the NT hash.");
  if (!cands.length) return { error: "No known pattern matched. Check for stray spaces, or a salted format (hash:salt) that needs its own mode." };
  return { input: s, candidates: cands };
}

/* ---------- encode / decode ---------- */
function b64EncodeText(s) { return b64EncodeBytes(utf8Encode(s)); }
function b64DecodeText(s) { return utf8Decode(b64DecodeBytes(s)); }
function hexEncodeText(s) { return Array.from(utf8Encode(s)).map(b => b.toString(16).padStart(2, "0")).join(""); }
function hexDecodeText(s) {
  const clean = String(s).replace(/[\s:]/g, "");
  if (!/^[0-9a-fA-F]*$/.test(clean) || clean.length % 2 !== 0 || !clean.length) throw new Error("Not valid hex — even number of hex digits expected");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
  return utf8Decode(bytes);
}
function urlEncodeText(s) { return encodeURIComponent(s); }
function urlDecodeText(s) { return decodeURIComponent(s.replace(/\+/g, "%20")); }

/* ---------- JWT decoder (decode-only; never verifies a signature) ---------- */
function decodeJwt(token) {
  const parts = String(token || "").trim().split(".");
  if (parts.length !== 3) return { error: "A JWT has three dot-separated parts: header.payload.signature" };
  let header, payload;
  try { header = JSON.parse(utf8Decode(b64UrlDecodeBytes(parts[0]))); }
  catch (e) { return { error: "Header is not valid Base64URL JSON: " + e.message }; }
  try { payload = JSON.parse(utf8Decode(b64UrlDecodeBytes(parts[1]))); }
  catch (e) { return { error: "Payload is not valid Base64URL JSON: " + e.message }; }
  const warnings = [];
  const alg = header.alg || "(missing)";
  if (alg === "none") warnings.push({ level: "CRITICAL", text: "alg=none — this token carries NO signature. Any server that accepts it is wide open to forgery." });
  else if (/^HS/.test(alg)) warnings.push({ level: "info", text: alg + " is a symmetric HMAC — the signature cannot be verified here (no secret). Decode-only." });
  else warnings.push({ level: "info", text: "Algorithm " + alg + " — signature not verified here; this tool only decodes." });
  if (payload.exp) {
    const expMs = payload.exp * 1000;
    if (expMs < Date.now()) warnings.push({ level: "warn", text: "Token EXPIRED on " + new Date(expMs).toISOString() + "." });
    else warnings.push({ level: "info", text: "Expires " + new Date(expMs).toISOString() + "." });
  }
  if (payload.iat) warnings.push({ level: "info", text: "Issued " + new Date(payload.iat * 1000).toISOString() + "." });
  return { header, payload, signature: parts[2], alg, warnings };
}

/* ---------- port lookup ----------
   nmapNote = what `nmap -sV` typically reports / the script worth
   running. Ports a network/security engineer actually meets. */
const PORTS = [
  { port: 20, proto: "TCP", service: "FTP-data", desc: "FTP data transfer", nmap: "Runs with 21 — check for anonymous FTP and writable dirs." },
  { port: 21, proto: "TCP", service: "FTP", desc: "File Transfer Protocol (cleartext creds)", nmap: "vsftpd / ProFTPD — try ftp-anon, ftp-bounce." },
  { port: 22, proto: "TCP", service: "SSH", desc: "Secure Shell — remote admin", nmap: "OpenSSH <version> — old versions = CVE hunting; try ssh-auth-methods, ssh-hostkey." },
  { port: 23, proto: "TCP", service: "Telnet", desc: "Telnet (cleartext — flag it on sight)", nmap: "Any Telnet banner is a finding. Try telnet-brute only with scope." },
  { port: 25, proto: "TCP", service: "SMTP", desc: "Mail relay / submission", nmap: "Postfix / Exim — try smtp-open-relay, smtp-enum-users." },
  { port: 53, proto: "TCP/UDP", service: "DNS", desc: "Domain Name System", nmap: "BIND / dnsmasq — try dns-zone-transfer, dns-recursion." },
  { port: 67, proto: "UDP", service: "DHCP", desc: "DHCP server", nmap: "Rarely bannered — dhcp-discover script." },
  { port: 68, proto: "UDP", service: "DHCP", desc: "DHCP client", nmap: "Client-side port; seeing it open on a server is odd." },
  { port: 69, proto: "UDP", service: "TFTP", desc: "Trivial FTP — config/boot files", nmap: "Try tftp-enum — often serves configs with no auth." },
  { port: 80, proto: "TCP", service: "HTTP", desc: "Web — the port everything hides behind", nmap: "Apache / nginx — run http-enum, http-title, http-vuln-*." },
  { port: 88, proto: "TCP/UDP", service: "Kerberos", desc: "Kerberos auth (AD)", nmap: "krb5-enum-users; AS-REQ pre-auth / Kerberoasting target." },
  { port: 110, proto: "TCP", service: "POP3", desc: "Mail retrieval (cleartext)", nmap: "Dovecot / Exchange — try pop3-brute, pop3-capabilities." },
  { port: 111, proto: "TCP/UDP", service: "RPCbind", desc: "ONC RPC portmapper", nmap: "rpcinfo / rpc-grind — maps to NFS, NIS." },
  { port: 123, proto: "UDP", service: "NTP", desc: "Network Time Protocol", nmap: "ntpd — try ntp-info, ntp-monlist (amplification)." },
  { port: 135, proto: "TCP", service: "MSRPC", desc: "Microsoft RPC endpoint mapper", nmap: "msrpc-enum — lists available RPC interfaces." },
  { port: 139, proto: "TCP", service: "NetBIOS-SSN", desc: "NetBIOS session service (SMB over NetBIOS)", nmap: "Samba — try smb-os-discovery, nbstat." },
  { port: 143, proto: "TCP", service: "IMAP", desc: "Mail retrieval", nmap: "Dovecot / Exchange — try imap-capabilities, imap-brute." },
  { port: 161, proto: "UDP", service: "SNMP", desc: "Simple Network Management Protocol", nmap: "Try snmp-brute / snmp-info — 'public' community still shows up." },
  { port: 162, proto: "UDP", service: "SNMP-trap", desc: "SNMP trap receiver", nmap: "Trap listener — inbound traps, rarely useful to scan." },
  { port: 179, proto: "TCP", service: "BGP", desc: "Border Gateway Protocol (routers peer here)", nmap: "Open BGP on an edge router is a big deal — check MD5 auth." },
  { port: 389, proto: "TCP/UDP", service: "LDAP", desc: "Directory services (AD / OpenLDAP)", nmap: "ldap-search, ldap-rootdse — null binds leak the whole tree." },
  { port: 443, proto: "TCP", service: "HTTPS", desc: "HTTP over TLS", nmap: "ssl-enum-ciphers, ssl-cert, tls-alpn — weak ciphers / expired certs." },
  { port: 445, proto: "TCP", service: "SMB", desc: "Microsoft-DS / Samba file sharing", nmap: "smb-vuln-ms17-010 (EternalBlue), smb-enum-shares, smb-protocols." },
  { port: 464, proto: "TCP/UDP", service: "Kerberos", desc: "Kerberos password change (kpasswd)", nmap: "AD kpasswd — rarely scanned, confirms AD." },
  { port: 500, proto: "UDP", service: "IKE", desc: "IPsec ISAKMP key exchange", nmap: "ike-version — aggressive mode can leak the PSK hash (mode 5300/5400)." },
  { port: 514, proto: "UDP", service: "Syslog", desc: "Log shipping (UDP, unauthenticated)", nmap: "Syslog accepts anything — spoofed logs are a classic." },
  { port: 587, proto: "TCP", service: "SMTP-submission", desc: "Mail submission (STARTTLS)", nmap: "smtp-commands, smtp-open-relay." },
  { port: 636, proto: "TCP", service: "LDAPS", desc: "LDAP over TLS", nmap: "ldap-rootdse over TLS — same null-bind risk as 389." },
  { port: 993, proto: "TCP", service: "IMAPS", desc: "IMAP over TLS", nmap: "ssl-cert, imap-capabilities." },
  { port: 995, proto: "TCP", service: "POP3S", desc: "POP3 over TLS", nmap: "ssl-cert, pop3-capabilities." },
  { port: 1080, proto: "TCP", service: "SOCKS", desc: "SOCKS proxy", nmap: "Open SOCKS = free egress proxy. Try socks-brute." },
  { port: 1433, proto: "TCP", service: "MSSQL", desc: "Microsoft SQL Server", nmap: "ms-sql-info, ms-sql-empty-password, ms-sql-brute." },
  { port: 1434, proto: "UDP", service: "MSSQL-monitor", desc: "SQL Server Browser", nmap: "ms-sql-discover — lists instances." },
  { port: 1521, proto: "TCP", service: "Oracle", desc: "Oracle Database listener", nmap: "oracle-sid-brute, oracle-enum-users." },
  { port: 1701, proto: "UDP", service: "L2TP", desc: "Layer 2 Tunneling Protocol (VPN)", nmap: "L2TP without IPsec is cleartext — check the pairing." },
  { port: 1723, proto: "TCP", service: "PPTP", desc: "Point-to-Point Tunneling (VPN, broken crypto)", nmap: "PPTP = MS-CHAPv2 — crackable. Flag it." },
  { port: 1812, proto: "UDP", service: "RADIUS-auth", desc: "RADIUS authentication (802.1X, VPN)", nmap: "radius-brute — shared secret is often 'testing123'." },
  { port: 1813, proto: "UDP", service: "RADIUS-acct", desc: "RADIUS accounting", nmap: "Accounting port — pairs with 1812." },
  { port: 2049, proto: "TCP/UDP", service: "NFS", desc: "Network File System", nmap: "nfs-showmount, nfs-ls — world-readable exports are common." },
  { port: 3128, proto: "TCP", service: "Squid", desc: "Squid HTTP proxy", nmap: "Open proxy? Try http-open-proxy." },
  { port: 3268, proto: "TCP", service: "Global Catalog", desc: "AD Global Catalog (LDAP)", nmap: "ldap-rootdse — same null-bind risk as 389." },
  { port: 3269, proto: "TCP", service: "Global Catalog SSL", desc: "AD Global Catalog over TLS", nmap: "ldap-rootdse over TLS." },
  { port: 3306, proto: "TCP", service: "MySQL", desc: "MySQL / MariaDB", nmap: "mysql-info, mysql-empty-password, mysql-enum." },
  { port: 3389, proto: "TCP", service: "RDP", desc: "Remote Desktop Protocol", nmap: "rdp-vuln-ms12-020, rdp-enum-encryption — BlueKeep (CVE-2019-0708) lives here." },
  { port: 4500, proto: "UDP", service: "IPsec NAT-T", desc: "IPsec NAT traversal (UDP-encapsulated ESP)", nmap: "Pairs with 500 — ike-version." },
  { port: 5060, proto: "TCP/UDP", service: "SIP", desc: "Session Initiation Protocol (VoIP)", nmap: "sip-methods, sip-brute — toll fraud target." },
  { port: 5432, proto: "TCP", service: "PostgreSQL", desc: "PostgreSQL database", nmap: "pgsql-brute — default postgres/postgres still happens." },
  { port: 5900, proto: "TCP", service: "VNC", desc: "Virtual Network Computing (remote desktop)", nmap: "vnc-info, vnc-brute — often no password at all." },
  { port: 5985, proto: "TCP", service: "WinRM-HTTP", desc: "Windows Remote Management (HTTP)", nmap: "wsman / WinRM — try http-auth-finder; Evil-WinRM target." },
  { port: 5986, proto: "TCP", service: "WinRM-HTTPS", desc: "Windows Remote Management (HTTPS)", nmap: "Same as 5985, over TLS." },
  { port: 6379, proto: "TCP", service: "Redis", desc: "Redis in-memory store", nmap: "Often NO auth — try redis-info; unauthenticated RCE via CONFIG." },
  { port: 8000, proto: "TCP", service: "HTTP-alt", desc: "Alt web — dev servers, proxies", nmap: "http-title, http-enum." },
  { port: 8080, proto: "TCP", service: "HTTP-proxy", desc: "Alt web / proxy / Tomcat", nmap: "http-title — Tomcat? try http-tomcat-enum." },
  { port: 8443, proto: "TCP", service: "HTTPS-alt", desc: "Alt TLS web — admin panels, APIs", nmap: "ssl-enum-ciphers, http-title." },
  { port: 8888, proto: "TCP", service: "HTTP-alt", desc: "Alt web — Jupyter, proxies", nmap: "http-title — Jupyter without a token is a shell." },
  { port: 9200, proto: "TCP", service: "Elasticsearch", desc: "Elasticsearch REST API", nmap: "Often unauthenticated — GET / lists indices and data." },
  { port: 27017, proto: "TCP", service: "MongoDB", desc: "MongoDB database", nmap: "mongodb-info — unauthenticated instances still leak whole DBs." },
  { port: 1194, proto: "UDP", service: "OpenVPN", desc: "OpenVPN tunnel", nmap: "openvpn-info — confirms the VPN endpoint." },
];
function lookupPort(q) {
  const query = String(q || "").trim().toLowerCase();
  if (!query) return { error: "Enter a port number (22) or a service name (ssh)" };
  if (/^\d+$/.test(query)) {
    const n = Number(query);
    if (n < 1 || n > 65535) return { error: "Ports run 1–65535" };
    const hit = PORTS.filter(p => p.port === n);
    if (!hit.length) return { error: "Port " + n + " is not in the well-known list — try nmap -sV against it, or look it up at iana.org." };
    return { results: hit };
  }
  const hits = PORTS.filter(p => p.service.toLowerCase().indexOf(query) >= 0 || p.desc.toLowerCase().indexOf(query) >= 0);
  if (!hits.length) return { error: "No service matching '" + query + "' in the list — try a port number, or nmap -sV on the target." };
  return { results: hits };
}

/* ---------- password & passphrase ---------- */
function randomIndex(max) {
  const range = 0x100000000;
  const limit = range - (range % max); // rejection sampling — no modulo bias
  const arr = new Uint32Array(1);
  for (;;) {
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(arr);
    else arr[0] = Math.floor(Math.random() * range);
    if (arr[0] < limit) return arr[0] % max;
  }
}
function entropyBits(len, charsetSize) { return len * (Math.log(charsetSize) / Math.log(2)); }
function genPassword(len, opts) {
  let charset = "";
  if (opts.lower) charset += "abcdefghijklmnopqrstuvwxyz";
  if (opts.upper) charset += "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (opts.digits) charset += "0123456789";
  if (opts.symbols) charset += "!@#$%^&*()-_=+[]{};:,.<>?";
  if (opts.excludeAmbiguous) charset = charset.replace(/[Il1O0`'"|]/g, "");
  if (!charset) return { error: "Pick at least one character set" };
  if (!Number.isInteger(len) || len < 4 || len > 128) return { error: "Length must be 4–128" };
  let out = "";
  for (let i = 0; i < len; i++) out += charset[randomIndex(charset.length)];
  return { password: out, entropy: entropyBits(len, charset.length), charsetSize: charset.length };
}
/* Diceware-style wordlist — 512 words, 9 bits each. Entropy is always
   computed from WORDLIST.length, so it stays honest if the list grows. */
const WORDLIST = `
  able acid aged also area army away baby
  back ball band bank bare bark base bath
  beam bear beat beef beer bell belt bend
  best bill bird bite blow blue boat body
  boil bold bolt bond bone book boot bore
  born boss both bout bowl bulk bull bump
  burn bury bush busy cabin cable cage cake
  call calm came camp cane cape card care
  carp cart case cash cast cats cave cell
  chap char chat chef chew chin chip chop
  city clam clan clap claw clay clip club
  clue coal coat code coil coin cold colt
  comb come cone cook cool cope copy cord
  core cork corn cost cozy crab crew crib
  crop crow cube cuff cult cup cure curl
  curve cute dale damp dare dark dart dash
  data date dawn daze deal dear debt deck
  deed deem deep deer dell demo dent deny
  desk dial dice died diet dig dim dine
  dirt disc dish dive dock does dog doll
  dome done door dose dot dove down drag
  draw drew drip drop drum dry duck dude
  due dull dump dune dust duty each earl
  earn earth ease east easy eat echo edge
  edit eel egg ego elder elect elite elm
  else email ember empty end enemy energy engine
  enjoy enter entry envy epic equal equip era
  error essay estate even ever every exact exam
  excel exit face fact fade fail fair faith
  fall false fame fancy far farm fast fate
  fault favor fear feast feat fed fee feel
  feet fell felt fence fern ferry fever few
  fiber fiction field fierce fiery fifth fifty fight
  figure file fill film final find fine finger
  finish fire firm first fish fit five fix
  flag flame flash flat flavor flee fleet flesh
  flex flight flip float flood floor flour flow
  fluent fly foam fog fold folk follow food
  fool foot for force ford forest forget form
  fort forth fortune forum forward found frame free
  freeze fresh friend frog from front frost fruit
  fuel full fun fund funny fur gain gala
  game gap garden garlic gas gate gave gaze
  gear gem gender gentle get ghost giant gift
  girl give glad glance glass glide global glory
  glove glow goal goat god gold golf gone
  good goose got govern grab grace grade grain
  grand grant grape graph grasp grass grave gray
  great green greet grew grid grief grin grip
  grocery ground group grow growth guard guess guest
  guide guild guilt guitar gun guy habit hair
  half hall hand handle hang happy harbor hard
  harm harvest hat hate have hawk hay head
  heal health hear heart heat heavy hedge heel
  height hello help hen her herb herd here
  hero hid high hike hill hint hip hire
  his hit hobby hockey hold hole holiday hollow
  home honest honey honor hope horizon horn horse
  host hot hotel hour house how huge human
  humor hunt hurry hurt ice icon idea ideal
  idle ill image imagine impact import inch income
  indeed index indoor infant info ink inner input
  insect inside insist inspect inspire install instant instead
  intact intake integer intend intense interest into invent
`.trim().split(/\s+/);
function genPassphrase(n, sep) {
  if (!Number.isInteger(n) || n < 3 || n > 12) return { error: "Word count must be 3–12" };
  const words = [];
  for (let i = 0; i < n; i++) words.push(WORDLIST[randomIndex(WORDLIST.length)]);
  return { phrase: words.join(sep || "-"), entropy: n * (Math.log(WORDLIST.length) / Math.log(2)), wordsPer: Math.log(WORDLIST.length) / Math.log(2) };
}
function strengthLabel(bits) {
  if (bits < 40) return "Weak — crackable offline in hours";
  if (bits < 60) return "Fair — OK for low-value accounts";
  if (bits < 80) return "Strong — good for most accounts";
  if (bits < 100) return "Very strong — fine for privileged accounts";
  return "Excellent — overkill for a password";
}

/* ---------- nmap command builder ---------- */
const NMAP_TIMING = {
  T0: "Paranoid — one probe every 5 minutes; IDS evasion, very slow.",
  T1: "Sneaky — slow, for IDS evasion.",
  T2: "Polite — slow, easy on the network.",
  T3: "Normal — the default.",
  T4: "Aggressive — fast; fine on a LAN or a host you own.",
  T5: "Insane — fastest; may miss hosts or flood the network.",
};
function buildNmapCmd(o) {
  const target = String((o && o.target) || "").trim();
  if (!target) return { error: "Enter a target — an IP, a hostname, or a range like 10.0.0.0/24" };
  const parts = ["nmap"], expl = [];
  const scan = (o && o.scanType) || "syn";
  if (scan === "syn") { parts.push("-sS"); expl.push(["-sS", "SYN scan — half-open, fast and quiet; needs root/admin."]); }
  else if (scan === "connect") { parts.push("-sT"); expl.push(["-sT", "TCP connect scan — full handshake, no root needed, noisier in logs."]); }
  else if (scan === "udp") { parts.push("-sU"); expl.push(["-sU", "UDP scan — slow, but finds DNS / SNMP / NTP services TCP scans miss."]); }
  if (o.version) { parts.push("-sV"); expl.push(["-sV", "Version detection — probes open ports and reports the service and version."]); }
  if (o.scripts) { parts.push("-sC"); expl.push(["-sC", "Default NSE scripts — safe checks like banner grabs and known-vuln probes."]); }
  if (o.os) { parts.push("-O"); expl.push(["-O", "OS detection — guesses the OS from TCP/IP stack fingerprints; needs root."]); }
  if (o.aggressive) { parts.push("-A"); expl.push(["-A", "Aggressive — turns on -sV, -sC, -O and traceroute in one flag."]); }
  if (o.noPing) { parts.push("-Pn"); expl.push(["-Pn", "Skip host discovery — treats the target as up; use when ICMP is blocked."]); }
  const timing = (o && o.timing) || "T3";
  parts.push("-" + timing);
  expl.push(["-" + timing, NMAP_TIMING[timing] || NMAP_TIMING.T3]);
  const ports = String((o && o.ports) || "").trim();
  if (ports) { parts.push("-p", ports); expl.push(["-p " + ports, "Only these ports — otherwise nmap scans the top 1,000."]); }
  else expl.push(["(no -p)", "No ports given — nmap scans the top 1,000 ports by default."]);
  parts.push(target);
  expl.push([target, "The target — IP, hostname, or CIDR range."]);
  return { cmd: parts.join(" "), explanations: expl };
}

/* ---------- regex tester (log / SIEM parsing) ---------- */
const REGEX_PRESETS = {
  ipv4: { label: "IPv4 address", pattern: "\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b", flags: "g" },
  ipv6: { label: "IPv6 address", pattern: "([0-9a-fA-F]{1,4}:){2,7}[0-9a-fA-F]{1,4}", flags: "g" },
  timestamp: { label: "ISO 8601 timestamp", pattern: "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:?\\d{2})?", flags: "g" },
  mac: { label: "MAC address", pattern: "(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}", flags: "g" },
  email: { label: "Email address", pattern: "[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}", flags: "g" },
  url: { label: "URL", pattern: "https?://[^\\s\"'<>]+", flags: "g" },
  username: { label: "Username (AD-style)", pattern: "\\b[A-Za-z][A-Za-z0-9._-]{2,31}\\b", flags: "g" },
  cve: { label: "CVE id", pattern: "CVE-\\d{4}-\\d{4,7}", flags: "gi" },
};
function testRegex(pattern, flags, sample) {
  if (!pattern) return { error: "Enter a pattern" };
  let re;
  try { re = new RegExp(pattern, (flags || "").indexOf("g") >= 0 ? flags : flags + "g"); }
  catch (e) { return { error: "Invalid pattern: " + e.message }; }
  const lines = String(sample || "").split("\n");
  let total = 0;
  const results = lines.map(line => {
    const matches = [];
    let m;
    re.lastIndex = 0;
    let guard = 0;
    while ((m = re.exec(line)) !== null && guard++ < 100) {
      matches.push({ text: m[0], index: m.index, groups: Array.prototype.slice.call(m, 1) });
      total++;
      if (m[0] === "") re.lastIndex++;
    }
    return { line, matches };
  });
  return { results, total };
}

/* ---------- 8. Wireshark display-filter builder ---------- */
/* Pure: opts {protocol, port, src, dst, text, synOnly, errorsOnly}
   -> {filter} or {error}. IPs are validated as dotted quads. */
function buildWiresharkFilter(opts) {
  const o = opts || {};
  const parts = [];
  const proto = String(o.protocol || "").trim().toLowerCase();
  if (proto) parts.push(proto);
  const ipOk = s => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split(".").every(n => Number(n) <= 255);
  const srcIp = String(o.src || "").trim();
  const dstIp = String(o.dst || "").trim();
  if (srcIp && !ipOk(srcIp)) return { error: "Source IP is not a valid IPv4 address." };
  if (dstIp && !ipOk(dstIp)) return { error: "Destination IP is not a valid IPv4 address." };
  if (srcIp) parts.push("ip.src == " + srcIp);
  if (dstIp) parts.push("ip.dst == " + dstIp);
  const port = String(o.port || "").trim();
  if (port) {
    const n = Number(port);
    if (!Number.isInteger(n) || n < 1 || n > 65535) return { error: "Port must be a whole number between 1 and 65535." };
    const layer = proto === "udp" || proto === "dns" || proto === "dhcp" ? "udp" : "tcp";
    parts.push(layer + ".port == " + n);
  }
  if (o.synOnly) parts.push("tcp.flags.syn == 1 && tcp.flags.ack == 0");
  if (o.errorsOnly) parts.push("(tcp.analysis.retransmission || tcp.flags.reset == 1)");
  const text = String(o.text || "").trim();
  if (text) parts.push('frame contains "' + text.replace(/"/g, "") + '"');
  if (!parts.length) return { error: "Pick at least one field — protocol, IP, port or text." };
  return { filter: parts.join(" && ") };
}

/* ---------- DOM wiring (initTools) ---------- */
function toolEl(id) { return document.getElementById(id); }
function toolVal(id) { const el = toolEl(id); return el ? el.value : ""; }
function toolChecked(id) { const el = toolEl(id); return !!(el && el.checked); }
function setResult(id, html) { const el = toolEl(id); if (el) el.innerHTML = html; }
function setError(id, msg) { const el = toolEl(id); if (el) el.textContent = msg || ""; }
function showRows(id, rows) {
  // rows: array of [label, value] — rendered as a definition list
  setResult(id, rows.map(r => "<div class=\"tool-row-line\"><span class=\"tool-key\">" + escHtml(r[0]) + "</span><span class=\"tool-val\">" + escHtml(String(r[1])) + "</span></div>").join(""));
}
function copyText(text, btn) {
  const done = () => {
    if (!btn) return;
    const old = btn.textContent;
    btn.textContent = "Copied ✓";
    setTimeout(() => { btn.textContent = old; }, 1200);
  };
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
      return;
    }
  } catch (e) { /* fall through */ }
  fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    if (document.execCommand) document.execCommand("copy");
    document.body.removeChild(ta);
    done();
  } catch (e) { /* clipboard unavailable — user can select manually */ }
}
function on(id, evt, fn) {
  const el = toolEl(id);
  if (el && el.addEventListener) el.addEventListener(evt, fn);
}
function renderPortTable(filter) {
  const body = toolEl("portTableBody");
  if (!body) return;
  const q = String(filter || "").trim().toLowerCase();
  const rows = PORTS.filter(p => !q || String(p.port).indexOf(q) === 0 || p.service.toLowerCase().indexOf(q) >= 0 || p.desc.toLowerCase().indexOf(q) >= 0);
  body.innerHTML = rows.map(p =>
    "<tr><td><strong>" + p.port + "</strong></td><td>" + escHtml(p.proto) + "</td><td>" + escHtml(p.service) + "</td><td>" + escHtml(p.desc) + "</td><td>" + escHtml(p.nmap) + "</td></tr>"
  ).join("") || "<tr><td colspan=\"5\">No ports match that filter.</td></tr>";
}
function renderPortResult(r) {
  if (r.error) return "<p class=\"form-status error\">" + escHtml(r.error) + "</p>";
  return r.results.map(p =>
    "<div class=\"tool-row-line\"><span class=\"tool-key\">" + p.port + " / " + escHtml(p.proto) + " — " + escHtml(p.service) + "</span>" +
    "<span class=\"tool-val\">" + escHtml(p.desc) + "<br><span class=\"muted\">nmap -sV: " + escHtml(p.nmap) + "</span></span></div>"
  ).join("");
}
function initTools() {
  if (!toolEl("tools")) return; // not the tools page — no-op
  /* copy buttons: data-copy="<element id>" copies that element's text */
  const copyBtns = document.querySelectorAll ? document.querySelectorAll(".tool-copy") : [];
  for (let i = 0; i < copyBtns.length; i++) {
    copyBtns[i].addEventListener("click", function () {
      const target = toolEl(this.getAttribute("data-copy"));
      if (target) copyText(target.textContent || target.innerText || "", this);
    });
  }
  /* 1a — subnet calculator */
  on("subnetCalcBtn", "click", () => {
    setError("subnetErr", "");
    const ip = toolVal("subnetIp").trim();
    const maskStr = toolVal("subnetMask").trim();
    let prefix = parseInt(toolVal("subnetPrefix"), 10);
    if (maskStr) {
      const mp = maskToPrefix(maskStr);
      if (mp === null) { setError("subnetErr", "Netmask is not valid — it must be contiguous 1s then 0s, e.g. 255.255.255.0"); return; }
      prefix = mp;
    }
    const r = calcSubnet(ip, prefix);
    if (r.error) { setError("subnetErr", r.error); setResult("subnetResult", ""); return; }
    showRows("subnetResult", [
      ["Network", r.cidr], ["Broadcast", r.broadcast], ["First usable", r.first], ["Last usable", r.last],
      ["Usable hosts", r.usable + " of " + r.total + " addresses"], ["Netmask", r.netmask],
      ["Wildcard mask", r.wildcard], ["IP class", r.ipClass],
    ]);
    if (r.note) setResult("subnetResult", toolEl("subnetResult").innerHTML + "<p class=\"hint\">" + escHtml(r.note) + "</p>");
  });
  /* 1b — VLSM planner */
  on("vlsmCalcBtn", "click", () => {
    setError("vlsmErr", "");
    const base = toolVal("vlsmBase").trim();
    const m = base.match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/);
    if (!m) { setError("vlsmErr", "Base network must be CIDR, e.g. 192.168.0.0/24"); return; }
    const needs = toolVal("vlsmNeeds").split(/[,\s]+/).filter(Boolean).map(x => parseInt(x, 10));
    if (needs.some(n => !Number.isInteger(n) || n < 1)) { setError("vlsmErr", "Host counts must be whole numbers above 0, e.g. 100, 50, 25"); return; }
    const r = planVlsm(m[1], Number(m[2]), needs);
    if (r.error) { setError("vlsmErr", r.error); setResult("vlsmResult", ""); return; }
    const rows = r.subnets.map((s, i) =>
      "<div class=\"tool-row-line\"><span class=\"tool-key\">#" + (i + 1) + " — needs " + s.required + "</span>" +
      "<span class=\"tool-val\">" + escHtml(s.network) + " &nbsp;·&nbsp; " + escHtml(s.range) + " &nbsp;·&nbsp; " + s.usable + " usable</span></div>"
    ).join("");
    setResult("vlsmResult", rows + "<p class=\"hint\">Remaining space: " + escHtml(r.remaining) + "</p>");
  });
  /* 1c — supernet aggregation */
  on("superCalcBtn", "click", () => {
    setError("superErr", "");
    const r = aggregateSupernet(toolVal("superInput").split("\n"));
    if (r.error) { setError("superErr", r.error); setResult("superResult", ""); return; }
    showRows("superResult", [
      ["Supernet", r.supernet], ["Range", r.range],
      ["Addresses covered", commaNum(r.total)], ["Listed networks total", commaNum(r.listedTotal)],
      ["Unlisted space inside", commaNum(r.extra)],
    ]);
    if (r.note) setResult("superResult", toolEl("superResult").innerHTML + "<p class=\"hint\">" + escHtml(r.note) + "</p>");
  });
  /* 1d — IPv6 calculator */
  on("v6CalcBtn", "click", () => {
    setError("v6Err", "");
    const r = calcIPv6(toolVal("v6Addr").trim(), parseInt(toolVal("v6Prefix"), 10));
    if (r.error) { setError("v6Err", r.error); setResult("v6Result", ""); return; }
    showRows("v6Result", [
      ["Network", r.network], ["First address", r.first], ["Last address", r.last],
      ["Total addresses", r.totalComma],
    ]);
    if (r.note) setResult("v6Result", toolEl("v6Result").innerHTML + "<p class=\"hint\">" + escHtml(r.note) + "</p>");
  });
  /* 2 — port lookup + searchable table */
  renderPortTable("");
  on("portLookupBtn", "click", () => setResult("portResult", renderPortResult(lookupPort(toolVal("portQuery")))));
  on("portQuery", "keydown", e => { if (e.key === "Enter") setResult("portResult", renderPortResult(lookupPort(toolVal("portQuery")))); });
  on("portFilter", "input", () => renderPortTable(toolVal("portFilter")));
  /* 3 — hash identifier + generator */
  on("hashIdBtn", "click", () => {
    const r = identifyHash(toolVal("hashInput"));
    if (r.error) { setResult("hashIdResult", "<p class=\"form-status error\">" + escHtml(r.error) + "</p>"); return; }
    setResult("hashIdResult", r.candidates.map(c =>
      "<div class=\"tool-row-line\"><span class=\"tool-key\">" + escHtml(c.type) + " — hashcat -m " + c.mode + "</span>" +
      "<span class=\"tool-val\">" + escHtml(c.note) + "<br><code>" + escHtml(c.cmd) + "</code></span></div>"
    ).join(""));
  });
  on("hashGenBtn", "click", async () => {
    const algo = toolVal("hashAlgo") || "SHA-256";
    const text = toolVal("hashText");
    setError("hashGenErr", "");
    try {
      const hex = await hashText(algo, text);
      setResult("hashGenResult", escHtml(algo) + ": " + escHtml(hex));
    } catch (e) { setError("hashGenErr", e.message); }
  });
  /* 4a — encode / decode */
  const encModes = { b64: [b64EncodeText, b64DecodeText], hex: [hexEncodeText, hexDecodeText], url: [urlEncodeText, urlDecodeText] };
  on("encBtn", "click", () => {
    const mode = toolVal("encMode") || "b64";
    const dir = toolVal("encDir") || "encode";
    setError("encErr", "");
    try {
      const fn = encModes[mode][dir === "encode" ? 0 : 1];
      setResult("encResult", escHtml(fn(toolVal("encInput"))));
    } catch (e) { setError("encErr", e.message); setResult("encResult", ""); }
  });
  /* 4b — JWT decoder */
  on("jwtBtn", "click", () => {
    const r = decodeJwt(toolVal("jwtInput"));
    if (r.error) { setError("jwtErr", r.error); setResult("jwtResult", ""); return; }
    setError("jwtErr", "");
    const warnHtml = r.warnings.map(w =>
      "<p class=\"form-status " + (w.level === "CRITICAL" ? "error" : "") + "\">" + escHtml(w.level + ": " + w.text) + "</p>"
    ).join("");
    setResult("jwtResult",
      warnHtml +
      "<p><strong>Header</strong> (alg: " + escHtml(r.alg) + ")</p><pre class=\"tool-code\">" + escHtml(JSON.stringify(r.header, null, 2)) + "</pre>" +
      "<p><strong>Payload</strong></p><pre class=\"tool-code\">" + escHtml(JSON.stringify(r.payload, null, 2)) + "</pre>" +
      "<p class=\"hint\">Signature (" + r.signature.length + " chars, base64url): " + escHtml(r.signature.slice(0, 24)) + "… — not verified here.</p>");
  });
  /* 5 — password + passphrase */
  const pwLen = toolEl("pwLen");
  const pwLenOut = toolEl("pwLenOut");
  if (pwLen && pwLenOut) {
    const sync = () => { pwLenOut.textContent = pwLen.value + " chars"; };
    pwLen.addEventListener("input", sync); sync();
  }
  on("pwGenBtn", "click", () => {
    const r = genPassword(parseInt(toolVal("pwLen"), 10), {
      lower: toolChecked("pwLower"), upper: toolChecked("pwUpper"),
      digits: toolChecked("pwDigits"), symbols: toolChecked("pwSymbols"),
      excludeAmbiguous: toolChecked("pwNoAmbiguous"),
    });
    if (r.error) { setError("pwErr", r.error); setResult("pwResult", ""); return; }
    setError("pwErr", "");
    setResult("pwResult", escHtml(r.password));
    setResult("pwMeta", "Entropy: " + r.entropy.toFixed(1) + " bits (charset " + r.charsetSize + ") — " + strengthLabel(r.entropy));
  });
  on("phraseGenBtn", "click", () => {
    const r = genPassphrase(parseInt(toolVal("phraseWords"), 10), toolVal("phraseSep") || "-");
    if (r.error) { setError("pwErr", r.error); setResult("phraseResult", ""); return; }
    setError("pwErr", "");
    setResult("phraseResult", escHtml(r.phrase));
    setResult("phraseMeta", "Entropy: " + r.entropy.toFixed(1) + " bits (" + r.wordsPer.toFixed(2) + " bits/word, " + WORDLIST.length + "-word list) — " + strengthLabel(r.entropy));
  });
  /* 6 — nmap command builder */
  on("nmapBuildBtn", "click", () => {
    const scan = document.querySelector ? (document.querySelector("input[name=\"nmapScan\"]:checked") || {}).value || "syn" : "syn";
    const r = buildNmapCmd({
      target: toolVal("nmapTarget"), scanType: scan, timing: toolVal("nmapTiming") || "T3",
      ports: toolVal("nmapPorts"), version: toolChecked("nmapVersion"), scripts: toolChecked("nmapScripts"),
      os: toolChecked("nmapOs"), aggressive: toolChecked("nmapAggressive"), noPing: toolChecked("nmapNoPing"),
    });
    if (r.error) { setError("nmapErr", r.error); setResult("nmapResult", ""); setResult("nmapExpl", ""); return; }
    setError("nmapErr", "");
    setResult("nmapResult", escHtml(r.cmd));
    setResult("nmapExpl", r.explanations.map(e =>
      "<div class=\"tool-row-line\"><span class=\"tool-key\">" + escHtml(e[0]) + "</span><span class=\"tool-val\">" + escHtml(e[1]) + "</span></div>"
    ).join(""));
  });
  /* 7 — regex tester */
  const presetSel = toolEl("regexPreset");
  if (presetSel) {
    for (const key in REGEX_PRESETS) {
      const opt = document.createElement("option");
      opt.value = key; opt.textContent = REGEX_PRESETS[key].label;
      presetSel.appendChild(opt);
    }
  }
  on("regexPreset", "change", () => {
    const p = REGEX_PRESETS[toolVal("regexPreset")];
    if (p) { const pat = toolEl("regexPattern"); if (pat) pat.value = p.pattern; }
  });
  on("regexTestBtn", "click", () => {
    const pattern = toolVal("regexPattern");
    const flags = (toolChecked("regexFlagI") ? "i" : "") + (toolChecked("regexFlagM") ? "m" : "") + (toolChecked("regexFlagS") ? "s" : "");
    const r = testRegex(pattern, flags, toolVal("regexSample"));
    if (r.error) { setError("regexErr", r.error); setResult("regexResult", ""); return; }
    setError("regexErr", "");
    const html = r.results.map(row => {
      if (!row.matches.length) return "<div class=\"tool-code-line\">" + escHtml(row.line) + "</div>";
      let out = "", last = 0;
      for (const m of row.matches) {
        out += escHtml(row.line.slice(last, m.index)) + "<mark>" + escHtml(m.text) + "</mark>";
        last = m.index + m.text.length;
      }
      out += escHtml(row.line.slice(last));
      return "<div class=\"tool-code-line\">" + out + "</div>";
    }).join("");
    setResult("regexResult", html + "<p class=\"hint\">" + r.total + " match" + (r.total === 1 ? "" : "es") + " across " + r.results.length + " line(s).</p>");
  });
  /* 8 — Wireshark display-filter builder */
  on("wsBuildBtn", "click", () => {
    setError("wsErr", "");
    const r = buildWiresharkFilter({
      protocol: toolVal("wsProtocol"), port: toolVal("wsPort"),
      src: toolVal("wsSrc"), dst: toolVal("wsDst"), text: toolVal("wsText"),
      synOnly: toolChecked("wsSynOnly"), errorsOnly: toolChecked("wsErrors"),
    });
    if (r.error) { setError("wsErr", r.error); setResult("wsResult", ""); return; }
    setResult("wsResult", escHtml(r.filter));
  });
}
document.addEventListener("DOMContentLoaded", initTools);
