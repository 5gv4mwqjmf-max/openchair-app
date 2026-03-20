/**
 * generate-assets.js
 * Generates app icon (1024x1024) and splash screen (1284x2778) as PNG files
 * using only Node.js built-ins — no image library required.
 *
 * Usage: node scripts/generate-assets.js
 */

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

// ─── Minimal PNG encoder ──────────────────────────────────────────────────────

function crc32(buf) {
  const table = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[i] = c;
    }
    return t;
  })();
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u32be(n) {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const dataBytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const len = u32be(dataBytes.length);
  const crcInput = Buffer.concat([typeBytes, dataBytes]);
  const crcBytes = u32be(crc32(crcInput));
  return Buffer.concat([Buffer.from(len), typeBytes, dataBytes, Buffer.from(crcBytes)]);
}

/**
 * Encode RGBA pixel data into a valid PNG buffer.
 * @param {Uint8Array} pixels  RGBA bytes, row-major
 * @param {number} width
 * @param {number} height
 */
function encodePNG(pixels, width, height) {
  // Build raw image data with filter byte 0x00 (None) per row
  const rowBytes = width * 4;
  const raw = Buffer.alloc(height * (1 + rowBytes));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + rowBytes)] = 0; // filter type: None
    for (let x = 0; x < rowBytes; x++) {
      raw[y * (1 + rowBytes) + 1 + x] = pixels[y * rowBytes + x];
    }
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = chunk("IHDR", Buffer.from([
    ...u32be(width), ...u32be(height),
    8,    // bit depth
    6,    // color type: RGBA
    0, 0, 0,  // compression, filter, interlace
  ]));
  const idat = chunk("IDAT", compressed);
  const iend = chunk("IEND", Buffer.alloc(0));

  return Buffer.concat([sig, ihdr, idat, iend]);
}

// ─── Drawing helpers ──────────────────────────────────────────────────────────

/** Fill entire canvas with a solid RGBA color */
function fill(pixels, w, h, r, g, b, a = 255) {
  for (let i = 0; i < w * h; i++) {
    pixels[i * 4]     = r;
    pixels[i * 4 + 1] = g;
    pixels[i * 4 + 2] = b;
    pixels[i * 4 + 3] = a;
  }
}

/** Blend a pixel (alpha-over compositing) */
function blendPixel(pixels, w, x, y, r, g, b, a) {
  if (x < 0 || x >= w || y < 0 || y >= pixels.length / (w * 4)) return;
  const i = (y * w + x) * 4;
  const srcA = a / 255;
  const dstA = pixels[i + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA === 0) return;
  pixels[i]     = Math.round((r * srcA + pixels[i]     * dstA * (1 - srcA)) / outA);
  pixels[i + 1] = Math.round((g * srcA + pixels[i + 1] * dstA * (1 - srcA)) / outA);
  pixels[i + 2] = Math.round((b * srcA + pixels[i + 2] * dstA * (1 - srcA)) / outA);
  pixels[i + 3] = Math.round(outA * 255);
}

/** Draw a filled circle */
function fillCircle(pixels, w, h, cx, cy, radius, r, g, b, a = 255) {
  const r2 = radius * radius;
  for (let y = Math.max(0, cy - radius); y <= Math.min(h - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(w - 1, cx + radius); x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r2) blendPixel(pixels, w, x, y, r, g, b, a);
    }
  }
}

/** Draw a filled rectangle */
function fillRect(pixels, w, h, x0, y0, rw, rh, r, g, b, a = 255) {
  for (let y = Math.max(0, y0); y < Math.min(h, y0 + rh); y++) {
    for (let x = Math.max(0, x0); x < Math.min(w, x0 + rw); x++) {
      blendPixel(pixels, w, x, y, r, g, b, a);
    }
  }
}

/** Rounded-corner rectangle mask (paints where alpha > 0) */
function fillRoundRect(pixels, w, h, x0, y0, rw, rh, radius, r, g, b, a = 255) {
  // fill body
  fillRect(pixels, w, h, x0 + radius, y0, rw - 2 * radius, rh, r, g, b, a);
  fillRect(pixels, w, h, x0, y0 + radius, rw, rh - 2 * radius, r, g, b, a);
  // corners
  fillCircle(pixels, w, h, x0 + radius,       y0 + radius,       radius, r, g, b, a);
  fillCircle(pixels, w, h, x0 + rw - radius,  y0 + radius,       radius, r, g, b, a);
  fillCircle(pixels, w, h, x0 + radius,       y0 + rh - radius,  radius, r, g, b, a);
  fillCircle(pixels, w, h, x0 + rw - radius,  y0 + rh - radius,  radius, r, g, b, a);
}

/** Draw a line with given thickness */
function drawLine(pixels, w, h, x0, y0, x1, y1, thickness, r, g, b, a = 255) {
  const halfT = thickness / 2;
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return;
  const nx = -dy / len, ny = dx / len; // normal

  const steps = Math.ceil(len * 2);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = x0 + dx * t, cy = y0 + dy * t;
    for (let p = -halfT; p <= halfT; p++) {
      const px = Math.round(cx + nx * p);
      const py = Math.round(cy + ny * p);
      blendPixel(pixels, w, px, py, r, g, b, a);
    }
  }
}

// ─── Bitmap font (5×7 pixel font for ASCII 32–126) ───────────────────────────
// Each character is 5 columns × 7 rows, stored as 5 bytes (one per column, LSB = top row)
const FONT5X7 = {
  " ": [0,0,0,0,0],
  A: [0x7e,0x09,0x09,0x09,0x7e],
  B: [0x7f,0x49,0x49,0x49,0x36],
  C: [0x3e,0x41,0x41,0x41,0x22],
  D: [0x7f,0x41,0x41,0x22,0x1c],
  E: [0x7f,0x49,0x49,0x49,0x41],
  F: [0x7f,0x09,0x09,0x09,0x01],
  G: [0x3e,0x41,0x49,0x49,0x7a],
  H: [0x7f,0x08,0x08,0x08,0x7f],
  I: [0x41,0x7f,0x41,0x00,0x00],
  J: [0x20,0x40,0x41,0x3f,0x01],
  K: [0x7f,0x08,0x14,0x22,0x41],
  L: [0x7f,0x40,0x40,0x40,0x40],
  M: [0x7f,0x02,0x0c,0x02,0x7f],
  N: [0x7f,0x04,0x08,0x10,0x7f],
  O: [0x3e,0x41,0x41,0x41,0x3e],
  P: [0x7f,0x09,0x09,0x09,0x06],
  Q: [0x3e,0x41,0x51,0x21,0x5e],
  R: [0x7f,0x09,0x19,0x29,0x46],
  S: [0x46,0x49,0x49,0x49,0x31],
  T: [0x01,0x01,0x7f,0x01,0x01],
  U: [0x3f,0x40,0x40,0x40,0x3f],
  V: [0x1f,0x20,0x40,0x20,0x1f],
  W: [0x3f,0x40,0x38,0x40,0x3f],
  X: [0x63,0x14,0x08,0x14,0x63],
  Y: [0x07,0x08,0x70,0x08,0x07],
  Z: [0x61,0x51,0x49,0x45,0x43],
  a: [0x20,0x54,0x54,0x54,0x78],
  b: [0x7f,0x48,0x44,0x44,0x38],
  c: [0x38,0x44,0x44,0x44,0x20],
  d: [0x38,0x44,0x44,0x48,0x7f],
  e: [0x38,0x54,0x54,0x54,0x18],
  f: [0x08,0x7e,0x09,0x01,0x02],
  g: [0x0c,0x52,0x52,0x52,0x3e],
  h: [0x7f,0x08,0x04,0x04,0x78],
  i: [0x00,0x44,0x7d,0x40,0x00],
  j: [0x20,0x40,0x44,0x3d,0x00],
  k: [0x7f,0x10,0x28,0x44,0x00],
  l: [0x00,0x41,0x7f,0x40,0x00],
  m: [0x7c,0x04,0x18,0x04,0x78],
  n: [0x7c,0x08,0x04,0x04,0x78],
  o: [0x38,0x44,0x44,0x44,0x38],
  p: [0x7c,0x14,0x14,0x14,0x08],
  q: [0x08,0x14,0x14,0x18,0x7c],
  r: [0x7c,0x08,0x04,0x04,0x08],
  s: [0x48,0x54,0x54,0x54,0x20],
  t: [0x04,0x3f,0x44,0x40,0x20],
  u: [0x3c,0x40,0x40,0x20,0x7c],
  v: [0x1c,0x20,0x40,0x20,0x1c],
  w: [0x3c,0x40,0x30,0x40,0x3c],
  x: [0x44,0x28,0x10,0x28,0x44],
  y: [0x0c,0x50,0x50,0x50,0x3c],
  z: [0x44,0x64,0x54,0x4c,0x44],
};

/**
 * Draw text on the canvas using the 5×7 pixel font, scaled by `scale`.
 * Returns the total pixel width of the rendered text.
 */
function drawText(pixels, canvasW, canvasH, text, cx, cy, scale, r, g, b, a = 255) {
  const charW = 5 * scale;
  const charGap = 2 * scale;
  const totalW = text.length * charW + (text.length - 1) * charGap;
  let startX = cx - Math.floor(totalW / 2);
  const startY = cy - Math.floor(7 * scale / 2);

  for (const ch of text.toUpperCase()) {
    const cols = FONT5X7[ch] ?? FONT5X7[" "];
    for (let col = 0; col < 5; col++) {
      for (let row = 0; row < 7; row++) {
        if (cols[col] & (1 << row)) {
          fillRect(pixels, canvasW, canvasH,
            startX + col * scale, startY + row * scale,
            scale, scale, r, g, b, a);
        }
      }
    }
    startX += charW + charGap;
  }
  return totalW;
}

// ─── Chairlift icon (simplified geometric vector) ─────────────────────────────
/**
 * Draws a simple chairlift silhouette centered at (cx, cy), fitting in `size` pixels.
 * The design: two towers connected by a cable, with a chair hanging from center.
 */
function drawChairliftIcon(pixels, W, H, cx, cy, size, r, g, b) {
  const s = size / 200; // scale factor (design space = 200×200)
  const t = Math.max(2, Math.round(4 * s)); // line thickness

  // ── Cable (horizontal line across) ─────────────────────────────────────────
  const cableY = cy - 40 * s;
  const cableX0 = cx - 80 * s;
  const cableX1 = cx + 80 * s;
  drawLine(pixels, W, H, cableX0, cableY, cableX1, cableY, t, r, g, b);

  // ── Left tower ──────────────────────────────────────────────────────────────
  const ltx = cx - 70 * s;
  const towerTop = cy - 40 * s;
  const towerBot = cy + 60 * s;
  const towerW = Math.max(4, Math.round(10 * s));
  fillRect(pixels, W, H,
    Math.round(ltx - towerW / 2), Math.round(towerTop),
    towerW, Math.round(towerBot - towerTop), r, g, b);

  // ── Right tower ─────────────────────────────────────────────────────────────
  const rtx = cx + 70 * s;
  fillRect(pixels, W, H,
    Math.round(rtx - towerW / 2), Math.round(towerTop),
    towerW, Math.round(towerBot - towerTop), r, g, b);

  // ── Chair hang cable (vertical drop from cable midpoint) ────────────────────
  const hangX = cx;
  const hangTop = cableY;
  const hangBot = cy + 10 * s;
  drawLine(pixels, W, H, hangX, Math.round(hangTop), hangX, Math.round(hangBot), t, r, g, b);

  // ── Chair seat ──────────────────────────────────────────────────────────────
  const seatW = Math.round(60 * s);
  const seatH = Math.max(4, Math.round(8 * s));
  const seatX = Math.round(cx - seatW / 2);
  const seatY = Math.round(cy + 10 * s);
  fillRect(pixels, W, H, seatX, seatY, seatW, seatH, r, g, b);

  // ── Chair back ──────────────────────────────────────────────────────────────
  const backW = Math.max(4, Math.round(8 * s));
  const backH = Math.round(32 * s);
  fillRect(pixels, W, H,
    Math.round(cx - seatW / 2), Math.round(seatY - backH),
    backW, backH, r, g, b);

  // ── Chair armrests ──────────────────────────────────────────────────────────
  const armH = Math.max(3, Math.round(6 * s));
  const armW = Math.round(18 * s);
  fillRect(pixels, W, H,
    Math.round(cx - seatW / 2), Math.round(seatY - armH),
    armW, armH, r, g, b);
  fillRect(pixels, W, H,
    Math.round(cx + seatW / 2 - armW), Math.round(seatY - armH),
    armW, armH, r, g, b);
}

// ─── Generate app icon (1024×1024) ───────────────────────────────────────────

function generateIcon() {
  const W = 1024, H = 1024;
  const pixels = new Uint8Array(W * H * 4);

  // Transparent background first
  fill(pixels, W, H, 0, 0, 0, 0);

  // Rounded-corner background: pastel blue #7EB6D9
  const radius = Math.round(W * 0.18);
  fillRoundRect(pixels, W, H, 0, 0, W, H, radius, 0x7e, 0xb6, 0xd9, 255);

  // White chairlift icon centered, ~65% of canvas height
  drawChairliftIcon(pixels, W, H, W / 2, H / 2, W * 0.65, 255, 255, 255);

  return encodePNG(pixels, W, H);
}

// ─── Generate splash screen (1284×2778) ──────────────────────────────────────

function generateSplash() {
  const W = 1284, H = 2778;
  const pixels = new Uint8Array(W * H * 4);

  // Off-white background #F8F9FA
  fill(pixels, W, H, 0xf8, 0xf9, 0xfa, 255);

  // Pastel blue circle accent behind text
  const circleR = Math.round(W * 0.38);
  fillCircle(pixels, W, H, W / 2, H / 2, circleR, 0x7e, 0xb6, 0xd9, 40);

  // Small chairlift icon above text
  const iconSize = W * 0.30;
  drawChairliftIcon(pixels, W, H, W / 2, H / 2 - W * 0.18, iconSize, 0x7e, 0xb6, 0xd9);

  // "OPENCHAIR" text — scale so it's ~70% of canvas width
  // Each char is 5*scale wide + 2*scale gap; 9 chars → width = 9*(5s+2s)-2s = 61s
  // Target 70% of W: 61s = 0.70 * W → s = round(0.70*W/61)
  const textScale = Math.round((W * 0.70) / 61);
  drawText(pixels, W, H,
    "OpenChair",
    W / 2, H / 2 + W * 0.08,
    textScale,
    0x4a, 0x90, 0xb8, 255);

  return encodePNG(pixels, W, H);
}

// ─── Write files ──────────────────────────────────────────────────────────────

const outDir = path.join(__dirname, "..", "assets", "images");

fs.writeFileSync(path.join(outDir, "icon.png"), generateIcon());
console.log("✓  assets/images/icon.png  (1024×1024)");

fs.writeFileSync(path.join(outDir, "splash.png"), generateSplash());
console.log("✓  assets/images/splash.png  (1284×2778)");
