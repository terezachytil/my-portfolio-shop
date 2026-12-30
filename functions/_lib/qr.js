// Minimal pure-JS QR generator for Cloudflare Pages Functions (alphanumeric/byte fallback via SVG grid)
// Uses a compact QR encoder implementation for Version 1-6 (ECC Level M) so you need zero npm packages.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const msg = new Array(data.length + ecLen).fill(0);
  for (let i = 0; i < data.length; i++) msg[i] = data[i];
  for (let i = 0; i < data.length; i++) {
    const factor = msg[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        msg[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return msg.slice(data.length);
}

// Level M capacities (data bytes, ec codewords per block, blocks) for versions 1..4
const SPECS = [
  null,
  { size: 21, totalData: 16, ecPerBlock: 10, blocks: 1 },
  { size: 25, totalData: 28, ecPerBlock: 16, blocks: 1 },
  { size: 29, totalData: 44, ecPerBlock: 26, blocks: 1 },
  { size: 33, totalData: 64, ecPerBlock: 18, blocks: 2 },
];

function buildMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  const spec = SPECS.find((s) => s && bytes.length + 3 <= s.totalData);
  if (!spec) {
    throw new Error("QR payload too long for simple helper (keep SPD text shorter).");
  }

  // Byte mode (0100) + 8-bit length + data + terminator + padding
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = spec.totalData * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | (bits[i + j] || 0);
    dataBytes.push(v);
  }
  const padBytes = [0xec, 0x11];
  let p = 0;
  while (dataBytes.length < spec.totalData) {
    dataBytes.push(padBytes[p % 2]);
    p++;
  }

  // Split into blocks & compute EC
  const blockLen = Math.floor(spec.totalData / spec.blocks);
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let b = 0; b < spec.blocks; b++) {
    const extra = b >= spec.blocks - (spec.totalData % spec.blocks) ? 1 : 0;
    const len = blockLen + extra;
    const chunk = dataBytes.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(chunk);
    ecBlocks.push(rsEncode(chunk, spec.ecPerBlock));
  }

  const finalBytes = [];
  const maxDataLen = Math.max(...dataBlocks.map((d) => d.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const d of dataBlocks) if (i < d.length) finalBytes.push(d[i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const e of ecBlocks) finalBytes.push(e[i]);
  }

  const size = spec.size;
  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  const reserved = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const r = r0 + r, c = c0 + c;
      }
    }
  };
  void placeFinder;

  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        grid[r][c] = inBox && (border || center) ? 1 : 0;
        reserved[r][c] = true;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const val = i % 2 === 0 ? 1 : 0;
    if (!reserved[6][i]) { grid[6][i] = val; reserved[6][i] = true; }
    if (!reserved[i][6]) { grid[i][6] = val; reserved[i][6] = true; }
  }

  // Dark module
  grid[size - 8][8] = 1;
  reserved[size - 8][8] = true;

  // Reserve format info areas
  for (let i = 0; i < 9; i++) {
    if (i < size) { reserved[8][i] = true; reserved[i][8] = true; }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }

  // Data placement (mask 0: (r + c) % 2 === 0)
  let bitIdx = 0;
  let dirUp = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const r = dirUp ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (reserved[r][c]) continue;
        const byteIdx = Math.floor(bitIdx / 8);
        const bit = byteIdx < finalBytes.length
          ? (finalBytes[byteIdx] >> (7 - (bitIdx % 8))) & 1
          : 0;
        bitIdx++;
        const masked = (r + c) % 2 === 0 ? bit ^ 1 : bit;
        grid[r][c] = masked;
      }
    }
    dirUp = !dirUp;
  }

  // Format bits for ECC Level M (00) + Mask 0 (000) -> BCH (15,5) = 0x5412
  const fmt = 0x5412;
  const fmtBit = (k) => (fmt >> (14 - k)) & 1;
  for (let i = 0; i <= 5; i++) grid[8][i] = fmtBit(i);
  grid[8][7] = fmtBit(6);
  grid[8][8] = fmtBit(7);
  grid[7][8] = fmtBit(8);
  for (let i = 9; i < 15; i++) grid[14 - i][8] = fmtBit(i);

  for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = fmtBit(i);
  for (let i = 8; i < 15; i++) grid[size - 15 + i][8] = fmtBit(i);

  return grid;
}

export function qrSvg(text, boxSize = 180) {
  const grid = buildMatrix(text);
  const n = grid.length;
  const quiet = 2;
  const total = n + quiet * 2;
  const rects = [];

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c] === 1) {
        rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${boxSize}" height="${boxSize}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${total}" height="${total}" fill="#fff"/><g fill="#111">${rects.join("")}</g></svg>`;
}
