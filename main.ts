// main.ts — draws a 1024x1024 PNG summing up the world news of 5 December 2026.
// Node 22 ESM, standard library only. Deterministic: both runs write identical bytes.
// Writes entry.png into $MAKEFUN_OUTPUT_DIR (default /output). Never deletes anything.

import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import path from "node:path";

// ---------- canvas ----------

const W = 1024;
const H = 1024;

function createCanvas(width, height) {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

function setPixel(c, x, y, color) {
  if (x < 0 || y < 0 || x >= c.width || y >= c.height) return;
  const [r, g, b, a] = color;
  const i = (y * c.width + x) * 4;
  const d = c.data;
  if (a >= 255) {
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    return;
  }
  const fa = a / 255, ia = 1 - fa;
  d[i] = Math.min(255, Math.round(d[i] * ia + r * fa));
  d[i + 1] = Math.min(255, Math.round(d[i + 1] * ia + g * fa));
  d[i + 2] = Math.min(255, Math.round(d[i + 2] * ia + b * fa));
  d[i + 3] = Math.min(255, Math.round(d[i + 3] + a * ia));
}

function fillRect(c, x, y, w, h, color) {
  const [r, g, b, a] = color;
  const x0 = Math.max(0, x), y0 = Math.max(0, y);
  const x1 = Math.min(c.width, x + w), y1 = Math.min(c.height, y + h);
  const d = c.data;
  if (a >= 255) {
    for (let yy = y0; yy < y1; yy++) {
      let i = (yy * c.width + x0) * 4;
      for (let xx = x0; xx < x1; xx++, i += 4) {
        d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
      }
    }
    return;
  }
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) setPixel(c, xx, yy, color);
}

function fillCircle(c, cx, cy, radius, color) {
  const r = Math.round(radius);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++)
      if (dx * dx + dy * dy <= r * r) setPixel(c, cx + dx, cy + dy, color);
}

function drawLine(c, x0, y0, x1, y1, color, thickness = 1) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  const half = thickness >> 1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    fillRect(c, x - half, y - half, thickness, thickness, color);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

// ---------- 8x8 bitmap font (5x7 glyphs, one spacing column, ASCII) ----------
// Each glyph: 8 rows top to bottom, 5 used bits, hex pair per row.

const FONT = {
  "A": "708888FF88888800",
  "B": "F08888F08888F000",
  "C": "7088808080887000",
  "D": "F08888888888F000",
  "E": "FF8080F08080FF00",
  "F": "FF8080F080808000",
  "G": "708880B888887000",
  "H": "888888FF88888800",
  "I": "7020202020207000",
  "J": "3810101010906000",
  "K": "8890A0C0A0908800",
  "L": "808080808080FF00",
  "M": "88D8A8A888888800",
  "N": "88C8A89888888800",
  "O": "7088888888887000",
  "P": "F08888F080808000",
  "Q": "70888888A8906800",
  "R": "F08888F0A0908800",
  "S": "788080700808F000",
  "T": "FF20202020202000",
  "U": "8888888888887000",
  "V": "8888888888502000",
  "W": "888888A8A8D88800",
  "X": "8888502050888800",
  "Y": "8888502020202000",
  "Z": "FF0810204080FF00",
  "0": "708898A8C8887000",
  "1": "2060202020207000",
  "2": "708808304080FF00",
  "3": "7088083008887000",
  "4": "10305090FF101000",
  "5": "FF8080F008887000",
  "6": "708080F088887000",
  "7": "FF08102040404000",
  "8": "7088887088887000",
  "9": "7088887808087000",
  " ": "0000000000000000",
  ".": "0000000000606000",
  ",": "0000000030302010",
  ":": "0060600060600000",
  ";": "0060600060602010",
  "-": "0000007000000000",
  "'": "0030204000000000",
  "!": "2020202020002020",
  "?": "7088081020002020",
  "%": "C8D0202040981800",
  "/": "0810202040408000",
  "(": "1020404040201000",
  ")": "8040202020408000",
};

const GLYPH_BYTES = {};
for (const [ch, hex] of Object.entries(FONT)) {
  GLYPH_BYTES[ch] = Array.from({ length: 8 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

const GLYPH_W = 5, GLYPH_H = 8, GLYPH_STEP = 6;

function drawChar(c, ch, x, y, scale, color) {
  const glyph = GLYPH_BYTES[ch];
  if (!glyph) return;
  for (let row = 0; row < GLYPH_H; row++) {
    const bits = glyph[row];
    for (let col = 0; col < GLYPH_W; col++) {
      if (bits & (0x80 >> col)) fillRect(c, x + col * scale, y + row * scale, scale, scale, color);
    }
  }
}

function drawText(c, text, x, y, scale, color) {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    drawChar(c, ch, cx, y, scale, color);
    cx += GLYPH_STEP * scale;
  }
}

function textWidth(text, scale) {
  return text.length ? text.length * GLYPH_STEP * scale - scale : 0;
}

// ---------- PNG encoder (RGBA, 8-bit, filter 0, zlib deflate) ----------

const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c | 0;
}

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePng(c) {
  const sig = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(c.width, 0);
  ihdr.writeUInt32BE(c.height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const stride = c.width * 4;
  const raw = Buffer.alloc((stride + 1) * c.height);
  for (let y = 0; y < c.height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(c.data.buffer, y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]);
}

// ---------- colors ----------

const COLOR = {
  paper: [246, 240, 226, 255],
  paper2: [233, 225, 205, 255],
  ink: [28, 26, 24, 255],
  red: [178, 38, 30, 255],
  blue: [31, 78, 121, 255],
  grey: [122, 118, 110, 255],
  cream: [190, 205, 225, 255],
  gold: [222, 178, 60, 255],
};

// ---------- pictograms (each drawn in a 130x130 box at x,y) ----------

function drawKremlin(c, x, y) {
  fillRect(c, x + 5, y + 118, 120, 6, COLOR.grey);
  fillRect(c, x + 10, y + 70, 110, 48, COLOR.red);
  for (let i = 0; i < 6; i++) fillRect(c, x + 10 + i * 18, y + 58, 10, 12, COLOR.red);
  fillRect(c, x + 55, y + 28, 20, 42, COLOR.red);
  fillCircle(c, x + 65, y + 26, 15, COLOR.red);
  fillRect(c, x + 63, y + 6, 4, 8, COLOR.red);
  fillCircle(c, x + 65, y + 92, 9, COLOR.ink);
  fillRect(c, x + 56, y + 92, 18, 26, COLOR.ink);
}

function drawSatellite(c, x, y) {
  fillRect(c, x + 73, y + 8, 10, 8, COLOR.ink);
  fillRect(c, x + 71, y + 16, 14, 10, COLOR.ink);
  fillRect(c, x + 69, y + 26, 18, 44, COLOR.ink);
  fillRect(c, x + 61, y + 62, 8, 14, COLOR.ink);
  fillRect(c, x + 87, y + 62, 8, 14, COLOR.ink);
  fillRect(c, x + 73, y + 72, 10, 8, COLOR.gold);
  fillRect(c, x + 75, y + 80, 6, 6, COLOR.red);
  fillRect(c, x + 20, y + 74, 32, 20, COLOR.grey);
  fillRect(c, x + 4, y + 77, 14, 14, COLOR.blue);
  fillRect(c, x + 54, y + 77, 14, 14, COLOR.blue);
  drawLine(c, x + 36, y + 74, x + 36, y + 62, COLOR.ink, 2);
  fillCircle(c, x + 36, y + 58, 4, COLOR.red);
  fillCircle(c, x + 62, y + 50, 3, COLOR.red);
  fillCircle(c, x + 68, y + 42, 3, COLOR.red);
}

function drawCarrier(c, x, y) {
  fillRect(c, x + 5, y + 96, 120, 24, COLOR.blue);
  drawLine(c, x + 14, y + 104, x + 34, y + 104, COLOR.paper, 2);
  drawLine(c, x + 60, y + 112, x + 84, y + 112, COLOR.paper, 2);
  fillRect(c, x + 18, y + 82, 96, 14, COLOR.ink);
  fillRect(c, x + 12, y + 76, 108, 6, COLOR.ink);
  fillRect(c, x + 86, y + 58, 16, 18, COLOR.ink);
  drawLine(c, x + 94, y + 58, x + 94, y + 48, COLOR.ink, 2);
  fillRect(c, x + 30, y + 68, 24, 5, COLOR.red);
  fillRect(c, x + 28, y + 61, 4, 8, COLOR.red);
}

function drawFighter(c, x, y) {
  fillRect(c, x + 24, y + 24, 6, 12, COLOR.ink);
  fillRect(c, x + 24, y + 34, 58, 9, COLOR.ink);
  fillRect(c, x + 82, y + 35, 10, 7, COLOR.ink);
  fillRect(c, x + 44, y + 42, 26, 5, COLOR.ink);
  fillRect(c, x + 42, y + 30, 10, 4, COLOR.blue);
  fillRect(c, x + 5, y + 104, 120, 16, COLOR.blue);
  drawLine(c, x + 16, y + 112, x + 40, y + 112, COLOR.paper, 2);
  drawLine(c, x + 76, y + 116, x + 104, y + 116, COLOR.paper, 2);
  fillRect(c, x + 42, y + 94, 44, 9, COLOR.ink);
  drawLine(c, x + 76, y + 94, x + 76, y + 86, COLOR.ink, 2);
  fillCircle(c, x + 76, y + 83, 3, COLOR.red);
  fillCircle(c, x + 56, y + 85, 4, COLOR.ink);
  fillRect(c, x + 53, y + 88, 7, 6, COLOR.ink);
}

function drawCourt(c, x, y) {
  fillRect(c, x + 33, y + 2, 64, 8, COLOR.ink);
  fillRect(c, x + 23, y + 10, 84, 8, COLOR.ink);
  fillRect(c, x + 13, y + 18, 104, 8, COLOR.ink);
  for (let i = 0; i < 4; i++) {
    const cx = x + 22 + i * 26;
    fillRect(c, cx - 2, y + 26, 16, 5, COLOR.ink);
    fillRect(c, cx, y + 31, 12, 59, COLOR.ink);
    fillRect(c, cx - 2, y + 90, 16, 5, COLOR.ink);
  }
  fillRect(c, x + 13, y + 95, 104, 6, COLOR.ink);
  fillRect(c, x + 5, y + 101, 120, 6, COLOR.ink);
  fillCircle(c, x + 65, y + 46, 4, COLOR.red);
  fillRect(c, x + 40, y + 48, 50, 4, COLOR.red);
  fillRect(c, x + 62, y + 50, 6, 40, COLOR.red);
  drawLine(c, x + 44, y + 52, x + 38, y + 64, COLOR.red, 2);
  drawLine(c, x + 44, y + 52, x + 50, y + 64, COLOR.red, 2);
  fillRect(c, x + 30, y + 64, 22, 4, COLOR.red);
  drawLine(c, x + 86, y + 52, x + 80, y + 64, COLOR.red, 2);
  drawLine(c, x + 86, y + 52, x + 92, y + 64, COLOR.red, 2);
  fillRect(c, x + 78, y + 64, 22, 4, COLOR.red);
}

// ---------- render ----------

function drawHeader(c) {
  const HH = 130;
  fillRect(c, 0, 0, W, HH, COLOR.blue);
  const date = "5 DECEMBER 2026";
  drawText(c, date, Math.round((W - textWidth(date, 5)) / 2), 28, 5, COLOR.paper);
  const sub = "THE WORLD IN ONE DAY - SATURDAY";
  drawText(c, sub, Math.round((W - textWidth(sub, 2)) / 2), 96, 2, COLOR.cream);
  fillRect(c, 0, HH - 4, W, 4, COLOR.ink);
}

const PANEL_H = 172;
const PANEL_Y0 = 130;

function drawPanel(c, index, title, line1, line2, picto) {
  const py = PANEL_Y0 + index * PANEL_H;
  fillRect(c, 0, py, W, PANEL_H, index % 2 === 0 ? COLOR.paper : COLOR.paper2);
  drawLine(c, 0, py + 1, W, py + 1, COLOR.grey, 2);
  picto(c, 40, py + 21);
  const tx = 210;
  drawText(c, (index + 1) + " " + title, tx, py + 38, 4, COLOR.ink);
  drawText(c, line1, tx, py + 90, 2, COLOR.ink);
  drawText(c, line2, tx, py + 116, 2, COLOR.ink);
}

function drawFooter(c) {
  const y = PANEL_Y0 + 5 * PANEL_H;
  fillRect(c, 0, y, W, H - y, COLOR.blue);
  const t = "ONE DAY - FIVE STORIES - DRAWN BY CODE";
  drawText(c, t, Math.round((W - textWidth(t, 2)) / 2), y + 9, 2, COLOR.paper);
}

function render() {
  const c = createCanvas(W, H);
  fillRect(c, 0, 0, W, H, COLOR.paper);
  drawHeader(c);
  const panels = [
    ["CIA: NO DEAL TILL SPRING", "RATCLIFFE: PUTIN UNLIKELY TO END", "UKRAINE WAR BEFORE SPRING", drawKremlin],
    ["CHINA SPACE WEAPON", "CHINA FIRED A SATELLITE", "WEAPON AT A MISSILE IN TEST", drawSatellite],
    ["US CARRIERS TO MIDEAST", "THIRD US CARRIER SAILS", "AS TRUMP WEIGHS IRAN STRIKES", drawCarrier],
    ["F-16 DOWN NEAR IRAN", "F-16 DOWN NEAR HORMUZ,", "PILOT SAVED BY DRONE BOAT", drawFighter],
    ["MANGIONE: NOT A HERO", "MANGIONE APOLOGIZES FOR", "CEO KILLING: NOT A HERO", drawCourt],
  ];
  for (let i = 0; i < panels.length; i++)
    drawPanel(c, i, panels[i][0], panels[i][1], panels[i][2], panels[i][3]);
  drawFooter(c);
  return encodePng(c);
}

// ---------- main ----------

function main() {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  mkdirSync(outDir, { recursive: true });
  const png = render();
  const outPath = path.join(outDir, "entry.png");
  writeFileSync(outPath, png);
  console.log(`entry.png: ${outPath} (${png.length} bytes)`);
}

main();
