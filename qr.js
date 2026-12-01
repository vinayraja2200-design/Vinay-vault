/* Vinay Vault — QR encoder (offline, no dependencies).
   Loaded BEFORE script.js (see index.html). All names are plain
   globals so the lock-setup code in script.js calls them unchanged:
   encodeQRMatrix(text) -> { version, size, mask, modules, ... },
   drawQrToCanvas(canvas, text) renders the matrix to a <canvas>.
   Byte mode, error-correction level M, versions 1-10, best of 8 masks
   by the spec penalty rules. Split out of script.js because the single
   script.js (120 KB) exceeded the Cloudflare Pages assets-upload size
   limit (HTTP 500, error code 1101); each file now stays well under
   100 KB. */

/* ---- QR encoder (offline, no dependencies) ----
   Byte mode, error-correction level M, versions 1-10, best of 8 masks
   by the spec penalty rules. Verified against independent decoders
   (OpenCV, zxing-cpp) for versions 1-10 including otpauth:// URLs;
   see README.md. */
/* ---- GF(256) tables, primitive polynomial 0x11D ---- */
const QR_EXP = new Uint8Array(512);
const QR_LOG = new Uint8Array(256);
(function qrInitGf() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    QR_EXP[i] = x;
    QR_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) QR_EXP[i] = QR_EXP[i - 255];
})();
function qrGfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return QR_EXP[QR_LOG[a] + QR_LOG[b]];
}
/* Reed-Solomon divisor polynomial of the given degree (Nayuki's algorithm). */
function qrRsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = qrGfMul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = qrGfMul(root, 0x02);
  }
  return result;
}
function qrRsRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift();
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= qrGfMul(coef, factor); });
  }
  return result;
}

/* ---- Version table, EC level M only ----
   Blocks are listed explicitly: some versions have two block groups of
   different lengths (e.g. V8: two 38-byte blocks + two 39-byte blocks).
   Totals cross-checked against the QR spec capacity table AND segno. */
const QR_VERSIONS = [
  null,
  { total: 26, ecc: 10, blocks: [16], align: [] },
  { total: 44, ecc: 16, blocks: [28], align: [6, 18] },
  { total: 70, ecc: 26, blocks: [44], align: [6, 22] },
  { total: 100, ecc: 18, blocks: [32, 32], align: [6, 26] },
  { total: 134, ecc: 24, blocks: [43, 43], align: [6, 30] },
  { total: 172, ecc: 16, blocks: [27, 27, 27, 27], align: [6, 34] },
  { total: 196, ecc: 18, blocks: [31, 31, 31, 31], align: [6, 22, 38] },
  { total: 242, ecc: 22, blocks: [38, 38, 39, 39], align: [6, 24, 42] },
  { total: 292, ecc: 22, blocks: [36, 36, 36, 37, 37], align: [6, 26, 46] },
  { total: 346, ecc: 26, blocks: [43, 43, 43, 43, 44], align: [6, 28, 50] },
];
function qrDataCodewords(v) {
  return QR_VERSIONS[v].blocks.reduce((a, b) => a + b, 0);
}
function qrCharCountBits(v) { return v < 10 ? 8 : 16; }

/* ---- Format info (15 bits): data = (ecLevelBits << 3) | mask; M = 0b00 ---- */
function qrFormatBits(mask) {
  const data = mask; // ec level M = 00
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
/* ---- Version info (18 bits), only for version >= 7 ---- */
function qrVersionBits(version) {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

/* ---- Main encoder: text -> { version, size, modules (rows of 0/1) } ---- */
function encodeQRMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  // Pick the smallest version that fits.
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    if (4 + qrCharCountBits(v) + bytes.length * 8 <= qrDataCodewords(v) * 8) { version = v; break; }
  }
  if (!version) throw new Error("QR: text too long for version 10, level M");
  const info = QR_VERSIONS[version];
  const dataLen = qrDataCodewords(version);

  // Build the data bit stream.
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  pushBits(0x4, 4); // byte mode
  pushBits(bytes.length, qrCharCountBits(version));
  for (const b of bytes) pushBits(b, 8);
  const capBits = dataLen * 8;
  const termLen = Math.min(4, capBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  // Pad bits to a byte boundary. Like the reference encoder (segno), add a
  // full zero byte when the stream is already byte-aligned after the
  // terminator: some decoders (notably OpenCV's) are sensitive to the pad
  // region, and this makes our stream byte-identical to segno's. If the
  // extra byte overflows the capacity it is dropped by the block split.
  const padBits = 8 - (bits.length % 8);
  for (let i = 0; i < padBits; i++) bits.push(0);
  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    dataBytes.push(b);
  }
  const padBytes = [0xec, 0x11];
  const padStart = dataBytes.length;
  for (let i = dataBytes.length; i < dataLen; i++) dataBytes.push(padBytes[(i - padStart) % 2]);
  if (dataBytes.length > dataLen) dataBytes.length = dataLen; // drop overflow pad byte

  // Split into blocks per the version's block-length list and interleave
  // data + ECC (zip order: first byte of each block, then second, ...).
  const blockLens = info.blocks;
  const blocks = [];
  let off = 0;
  for (const len of blockLens) {
    blocks.push(dataBytes.slice(off, off + len));
    off += len;
  }
  const divisor = qrRsDivisor(info.ecc);
  const eccBlocks = blocks.map(bl => qrRsRemainder(bl, divisor));
  const finalBytes = [];
  const maxDataLen = Math.max(...blocks.map(bl => bl.length));
  for (let i = 0; i < maxDataLen; i++)
    for (const bl of blocks) if (i < bl.length) finalBytes.push(bl[i]);
  for (let i = 0; i < info.ecc; i++)
    for (const bl of eccBlocks) finalBytes.push(bl[i]);

  // Draw the matrix.
  const size = 17 + 4 * version;
  const modules = Array.from({ length: size }, () => new Array(size).fill(-1));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFunc = (x, y, val) => { modules[y][x] = val ? 1 : 0; isFunc[y][x] = true; };
  const bitAt = (x, i) => ((x >>> i) & 1) !== 0;

  // Finder patterns + separators.
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunc(x, y, dist !== 2 && dist !== 4);
      }
    }
  };
  // Timing patterns FIRST: the finder patterns drawn next overwrite the
  // overlapping timing modules (col/row 6 inside the finder squares).
  for (let i = 0; i < size; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  // Alignment patterns.
  for (const a of info.align) {
    for (const b of info.align) {
      if ((a === 6 && b === 6) || (a === 6 && b === size - 7) || (a === size - 7 && b === 6)) continue;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          setFunc(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  // Format info cells [x, y, bitIndex]: written per mask trial below.
  // First copy (around the top-left finder), then second copy.
  const formatCells = [];
  for (let i = 0; i <= 5; i++) formatCells.push([8, i, i]);
  formatCells.push([8, 7, 6], [8, 8, 7], [7, 8, 8]);
  for (let i = 9; i < 15; i++) formatCells.push([14 - i, 8, i]);
  for (let i = 0; i < 8; i++) formatCells.push([size - 1 - i, 8, i]);
  for (let i = 8; i < 15; i++) formatCells.push([8, size - 15 + i, i]);
  for (const [x, y] of formatCells) isFunc[y][x] = true; // reserve; values set per mask
  setFunc(8, size - 8, 1); // dark module: column 8, row 4*version+9 (= size-8)
  // Version info for version >= 7.
  if (version >= 7) {
    const vb = qrVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = bitAt(vb, i);
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }
  // Data bits, zigzag from bottom-right, placed unmasked; the mask is
  // chosen by penalty score below (best of 8 masks, per the spec).
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunc[y][x] && bitIdx < finalBytes.length * 8) {
          modules[y][x] = bitAt(finalBytes[bitIdx >>> 3], 7 - (bitIdx & 7)) ? 1 : 0;
          bitIdx++;
        }
      }
    }
  }
  // Try all 8 masks, score each with the spec's penalty rules, keep the best.
  let bestModules = null, bestMask = 0, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const trial = modules.map(r => r.slice());
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (!isFunc[y][x] && qrMaskCondition(mask, x, y)) trial[y][x] ^= 1;
    const fmt = qrFormatBits(mask);
    for (const [x, y, bi] of formatCells) trial[y][x] = bitAt(fmt, bi) ? 1 : 0;
    const score = qrPenalty(trial);
    if (score < bestScore) { bestScore = score; bestMask = mask; bestModules = trial; }
  }
  return { version, size, mask: bestMask, modules: bestModules.map(r => r.map(v => (v === 1 ? 1 : 0))), finalBytes, dataBytes };
}
/* Mask conditions (ISO/IEC 18004 §7.8.2). x = column, y = row. */
function qrMaskCondition(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2 + (x * y) % 3) === 0;
    case 6: return (((x * y) % 2 + (x * y) % 3) % 2) === 0;
    case 7: return (((x + y) % 2 + (x * y) % 3) % 2) === 0;
  }
  return false;
}
/* Penalty score (ISO/IEC 18004 §7.8.3): runs >= 5 (N1), 2x2 blocks (N2),
   finder-like patterns (N3), dark-module proportion (N4). Lower is better. */
function qrPenalty(m) {
  const size = m.length;
  let score = 0;
  const pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let isRow = 0; isRow < 2; isRow++) {
    for (let i = 0; i < size; i++) {
      let runColor = -1, runLen = 0;
      const line = [];
      for (let j = 0; j < size; j++) {
        const v = isRow ? m[i][j] : m[j][i];
        line.push(v);
        if (v === runColor) runLen++;
        else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = v; runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
      for (let j = 0; j + 10 < size; j++) {
        let p1 = true, p2 = true;
        for (let k = 0; k < 11; k++) {
          if (line[j + k] !== pat1[k]) p1 = false;
          if (line[j + k] !== pat2[k]) p2 = false;
        }
        if (p1 || p2) score += 40;
      }
    }
  }
  for (let y = 0; y < size - 1; y++)
    for (let x = 0; x < size - 1; x++) {
      const v = m[y][x];
      if (v === m[y][x + 1] && v === m[y + 1][x] && v === m[y + 1][x + 1]) score += 3;
    }
  let dark = 0;
  for (const row of m) for (const v of row) dark += v;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  score += k * 10;
  return score;
}

/* ---- QR rendering (offline, uses the encoder above) ---- */
function drawQrToCanvas(canvas, text) {
  const m = encodeQRMatrix(text);
  const quiet = 4;
  const scale = 6;
  const total = m.size + quiet * 2;
  canvas.width = total * scale;
  canvas.height = total * scale;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000000";
  for (let y = 0; y < m.size; y++) {
    for (let x = 0; x < m.size; x++) {
      if (m.modules[y][x]) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    }
  }
}
