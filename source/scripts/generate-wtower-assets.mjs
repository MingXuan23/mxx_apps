import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../apps/w-tower/assets');
fs.mkdirSync(OUT_DIR, { recursive: true });

// ── Minimal Pure-Node PNG Encoder (RGBA 8-bit) ───────────────────────────────
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function hexToRgba(hex, alpha = 255) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
    alpha,
  ];
}

class PixelBuffer {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = Buffer.alloc(w * h * 4);
  }
  set(x, y, hex, alpha = 255) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const [r, g, b, a] = hexToRgba(hex, alpha);
    const idx = (iy * this.w + ix) * 4;
    if (a >= 255 || this.data[idx + 3] === 0) {
      this.data[idx] = r;
      this.data[idx + 1] = g;
      this.data[idx + 2] = b;
      this.data[idx + 3] = a;
    } else {
      const sa = a / 255;
      const da = this.data[idx + 3] / 255;
      const oa = sa + da * (1 - sa);
      this.data[idx] = Math.round((r * sa + this.data[idx] * da * (1 - sa)) / oa);
      this.data[idx + 1] = Math.round((g * sa + this.data[idx + 1] * da * (1 - sa)) / oa);
      this.data[idx + 2] = Math.round((b * sa + this.data[idx + 2] * da * (1 - sa)) / oa);
      this.data[idx + 3] = Math.round(oa * 255);
    }
  }
  rect(x, y, w, h, hex, alpha = 255) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) this.set(x + dx, y + dy, hex, alpha);
    }
  }
  ellipse(cx, cy, rx, ry, hex, alpha = 255) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        if (nx * nx + ny * ny <= 1) this.set(x, y, hex, alpha);
      }
    }
  }
  line(x0, y0, x1, y1, hex, thickness = 1, alpha = 255) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const r = Math.max(0, (thickness - 1) / 2);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      if (r <= 0.2) this.set(Math.round(px), Math.round(py), hex, alpha);
      else this.ellipse(px, py, r + 0.4, r + 0.4, hex, alpha);
    }
  }
  polygon(pts, hex, alpha = 255) {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of pts) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const nodes = [];
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if ((yi < y + 0.5 && yj >= y + 0.5) || (yj < y + 0.5 && yi >= y + 0.5)) {
          nodes.push(xi + ((y + 0.5 - yi) / (yj - yi)) * (xj - xi));
        }
      }
      nodes.sort((a, b) => a - b);
      for (let k = 0; k < nodes.length; k += 2) {
        if (nodes[k + 1] === undefined) break;
        for (let x = Math.ceil(nodes[k]); x <= Math.floor(nodes[k + 1]); x++) {
          this.set(x, y, hex, alpha);
        }
      }
    }
  }
  stamp(ox, oy, pattern, palette) {
    for (let y = 0; y < pattern.length; y++) {
      const row = pattern[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch !== '.' && palette[ch]) this.set(ox + x, oy + y, palette[ch]);
      }
    }
  }
  applyOutline(ox, oy, w, h, outlineHex) {
    const toPaint = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = ((oy + y) * this.w + (ox + x)) * 4;
        if (this.data[idx + 3] !== 0) continue;
        const n = [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ];
        if (
          n.some(([nx, ny]) => {
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) return false;
            return this.data[((oy + ny) * this.w + (ox + nx)) * 4 + 3] > 0;
          })
        ) {
          toPaint.push([ox + x, oy + y]);
        }
      }
    }
    for (const [px, py] of toPaint) this.set(px, py, outlineHex);
  }
  save(filename) {
    const out = path.join(OUT_DIR, filename);
    fs.writeFileSync(out, encodePng(this.w, this.h, this.data));
    return { width: this.w, height: this.h, bytes: fs.statSync(out).size };
  }
}

const atlas = { sheets: {}, sprites: {} };
function reg(sheet, name, x, y, w, h) {
  atlas.sprites[name] = { sheet, x, y, w, h };
}

// ── 1. HD STONES SHEET (32×32 cells, 8 multifaceted rune crystals) ───────────
{
  const S = 32;
  const sheet = new PixelBuffer(S * 8, S);
  const stones = [
    {
      id: 'general',
      outline: '#0f172a',
      deep: '#334155',
      dark: '#475569',
      base: '#94a3b8',
      light: '#cbd5e1',
      shine: '#f8fafc',
      sym: '#ffffff',
      symGlow: '#e2e8f0',
      drawGlyph: (ox) => {
        // Crisp 4-point arcane star
        sheet.polygon([[ox + 16, 7], [ox + 18, 14], [ox + 25, 16], [ox + 18, 18], [ox + 16, 25], [ox + 14, 18], [ox + 7, 16], [ox + 14, 14]], '#ffffff');
        sheet.ellipse(ox + 16, 16, 2.5, 2.5, '#fef08a');
      },
    },
    {
      id: 'fire',
      outline: '#2e0804',
      deep: '#7c2d12',
      dark: '#c2410c',
      base: '#f97316',
      light: '#fdba74',
      shine: '#ffedd5',
      sym: '#fef08a',
      symGlow: '#fde047',
      drawGlyph: (ox) => {
        // Multi-tongue roaring flame
        sheet.polygon([[ox + 16, 6], [ox + 22, 14], [ox + 23, 21], [ox + 19, 25], [ox + 13, 25], [ox + 9, 20], [ox + 11, 13]], '#fde047');
        sheet.polygon([[ox + 11, 11], [ox + 14, 16], [ox + 10, 19]], '#fed7aa');
        sheet.polygon([[ox + 21, 11], [ox + 22, 18], [ox + 18, 16]], '#fed7aa');
        sheet.polygon([[ox + 16, 12], [ox + 19, 18], [ox + 18, 24], [ox + 14, 24], [ox + 13, 18]], '#ffffff');
      },
    },
    {
      id: 'ice',
      outline: '#062038',
      deep: '#075985',
      dark: '#0284c7',
      base: '#38bdf8',
      light: '#bae6fd',
      shine: '#f0f9ff',
      sym: '#ffffff',
      symGlow: '#e0f2fe',
      drawGlyph: (ox) => {
        // Crystalline 6-branch snowflake
        sheet.line(ox + 16, 7, ox + 16, 25, '#ffffff', 2);
        sheet.line(ox + 8, 11, ox + 24, 21, '#ffffff', 2);
        sheet.line(ox + 8, 21, ox + 24, 11, '#ffffff', 2);
        sheet.rect(ox + 14, 9, 4, 2, '#e0f2fe');
        sheet.rect(ox + 14, 21, 4, 2, '#e0f2fe');
        sheet.ellipse(ox + 16, 16, 3, 3, '#ffffff');
      },
    },
    {
      id: 'void',
      outline: '#1f030c',
      deep: '#450a0a',
      dark: '#7f1d1d',
      base: '#dc2626',
      light: '#f87171',
      shine: '#fecaca',
      sym: '#fecdd3',
      symGlow: '#fda4af',
      drawGlyph: (ox) => {
        // Abyssal singularity eye / eclipse ring
        sheet.ellipse(ox + 16, 16, 7.5, 5.5, '#fecaca');
        sheet.ellipse(ox + 16, 16, 5, 4, '#2e050e');
        sheet.ellipse(ox + 16, 16, 2.2, 3.8, '#ff4d6d');
        sheet.set(ox + 15, 14, '#ffffff');
      },
    },
    {
      id: 'time',
      outline: '#032221',
      deep: '#115e59',
      dark: '#0d9488',
      base: '#2dd4bf',
      light: '#99f6e4',
      shine: '#fef08a',
      sym: '#fef9c3',
      symGlow: '#fde047',
      drawGlyph: (ox) => {
        // Ornate golden hourglass
        sheet.rect(ox + 10, 7, 12, 2, '#fde047');
        sheet.rect(ox + 10, 23, 12, 2, '#fde047');
        sheet.polygon([[ox + 11, 9], [ox + 21, 9], [ox + 17, 15], [ox + 15, 15]], '#fef9c3');
        sheet.polygon([[ox + 15, 17], [ox + 17, 17], [ox + 21, 23], [ox + 11, 23]], '#fef08a');
        sheet.rect(ox + 15, 15, 2, 3, '#ffffff');
      },
    },
    {
      id: 'earth',
      outline: '#132404',
      deep: '#365314',
      dark: '#4d7c0f',
      base: '#65a30d',
      light: '#bef264',
      shine: '#ecfccb',
      sym: '#f7fee7',
      symGlow: '#d9f99d',
      drawGlyph: (ox) => {
        // Bastion mountain shield crest
        sheet.polygon([[ox + 10, 9], [ox + 22, 9], [ox + 22, 17], [ox + 16, 24], [ox + 10, 17]], '#ecfccb');
        sheet.polygon([[ox + 12, 11], [ox + 20, 11], [ox + 20, 16], [ox + 16, 21], [ox + 12, 16]], '#4d7c0f');
        sheet.polygon([[ox + 16, 12], [ox + 19, 17], [ox + 13, 17]], '#f7fee7');
      },
    },
    {
      id: 'electric',
      outline: '#2b1402',
      deep: '#854d0e',
      dark: '#ca8a04',
      base: '#facc15',
      light: '#fef08a',
      shine: '#ffffff',
      sym: '#ffffff',
      symGlow: '#fef9c3',
      drawGlyph: (ox) => {
        // High-voltage jagged thunderbolt
        sheet.polygon([[ox + 18, 6], [ox + 10, 17], [ox + 16, 17], [ox + 13, 26], [ox + 22, 14], [ox + 16, 14]], '#ffffff');
      },
    },
    {
      id: 'soul',
      outline: '#1c073d',
      deep: '#4c1d95',
      dark: '#7e22ce',
      base: '#a855f7',
      light: '#d8b4fe',
      shine: '#faf5ff',
      sym: '#ffffff',
      symGlow: '#f3e8ff',
      drawGlyph: (ox) => {
        // Horned spectral skull
        sheet.ellipse(ox + 16, 14, 6, 5.5, '#faf5ff');
        sheet.rect(ox + 12, 18, 8, 5, '#e9d5ff');
        sheet.rect(ox + 12, 13, 3, 3, '#3b0764');
        sheet.rect(ox + 17, 13, 3, 3, '#3b0764');
        sheet.rect(ox + 14, 20, 1, 3, '#3b0764');
        sheet.rect(ox + 17, 20, 1, 3, '#3b0764');
      },
    },
  ];

  stones.forEach((s, i) => {
    const ox = i * S;
    // Outer faceted octagonal crystal gem
    sheet.polygon(
      [
        [ox + 11, 2],
        [ox + 21, 2],
        [ox + 29, 10],
        [ox + 29, 22],
        [ox + 21, 30],
        [ox + 11, 30],
        [ox + 3, 22],
        [ox + 3, 10],
      ],
      s.deep,
    );
    // Top-left lit bevels
    sheet.polygon([[ox + 11, 3], [ox + 21, 3], [ox + 19, 8], [ox + 12, 8]], s.light);
    sheet.polygon([[ox + 4, 10], [ox + 11, 3], [ox + 12, 8], [ox + 8, 12]], s.shine);
    sheet.polygon([[ox + 4, 10], [ox + 8, 12], [ox + 8, 20], [ox + 4, 22]], s.light);
    // Bottom-right shadow bevels
    sheet.polygon([[ox + 28, 10], [ox + 28, 22], [ox + 24, 20], [ox + 24, 12]], s.dark);
    sheet.polygon([[ox + 24, 20], [ox + 28, 22], [ox + 21, 29], [ox + 19, 24]], s.deep);
    // Rich central table facet
    sheet.polygon(
      [
        [ox + 12, 7],
        [ox + 20, 7],
        [ox + 25, 12],
        [ox + 25, 20],
        [ox + 20, 25],
        [ox + 12, 25],
        [ox + 7, 20],
        [ox + 7, 12],
      ],
      s.base,
    );
    // Specular corner sparkle
    sheet.rect(ox + 9, 8, 3, 2, s.shine);
    sheet.set(ox + 8, 10, '#ffffff');
    // Distinct inner elemental rune emblem
    s.drawGlyph(ox);
    sheet.applyOutline(ox, 0, S, S, s.outline);
    reg('stones', `stone-${s.id}`, ox, 0, S, S);
  });
  atlas.sheets.stones = sheet.save('stones.png');
}

// ── 2. HD ENEMIES SHEET (48×48 cells, 4 families × 3 types × 2 frames) ───────
{
  const S = 48;
  const sheet = new PixelBuffer(6 * S, 4 * S);

  function drawSlime(ox, oy, body, dark, light, core, outline, isElite, frame) {
    const sq = frame === 0 ? 0 : 3;
    // Translucent outer jelly dome
    sheet.ellipse(ox + 24, oy + 32 - sq * 0.4, 16 + sq, 12 - sq * 0.6, dark);
    sheet.ellipse(ox + 24, oy + 30 - sq * 0.4, 14 + sq * 0.8, 10.5 - sq * 0.5, body);
    // Floating inner slime nucleus / core
    sheet.ellipse(ox + 25, oy + 31 - sq * 0.4, 6, 4.5, core);
    // Curved glossy specular highlight
    sheet.ellipse(ox + 17, oy + 24 - sq * 0.5, 4.5, 2.5, light);
    sheet.rect(ox + 13, oy + 27 - sq * 0.5, 2, 2, '#ffffff');
    // Expressive eyes
    sheet.rect(ox + 17, oy + 30 - sq * 0.3, 4, 5, outline);
    sheet.rect(ox + 28, oy + 30 - sq * 0.3, 4, 5, outline);
    sheet.rect(ox + 18, oy + 31 - sq * 0.3, 2, 2, '#ffffff');
    sheet.rect(ox + 29, oy + 31 - sq * 0.3, 2, 2, '#ffffff');
    if (isElite) {
      // Royal gold crown with ruby gem
      sheet.polygon([[ox + 15, oy + 19 - sq], [ox + 16, oy + 11 - sq], [ox + 20, oy + 16 - sq], [ox + 24, oy + 9 - sq], [ox + 28, oy + 16 - sq], [ox + 32, oy + 11 - sq], [ox + 33, oy + 19 - sq]], '#facc15');
      sheet.rect(ox + 16, oy + 17 - sq, 16, 3, '#eab308');
      sheet.rect(ox + 23, oy + 15 - sq, 2, 2, '#ef4444');
    }
    sheet.applyOutline(ox, oy, S, S, outline);
  }

  function drawSkeleton(ox, oy, bone, shadow, eye, armorHex, outline, hasShield, isElite, frame) {
    const bob = frame === 0 ? 0 : 2;
    if (isElite) {
      // Flowing tattered crimson-violet cape behind
      sheet.polygon([[ox + 15, oy + 21 + bob], [ox + 33, oy + 21 + bob], [ox + 37, oy + 41], [ox + 11, oy + 41]], '#581c87');
    }
    // Detailed skull & cheekbones
    sheet.ellipse(ox + 24, oy + 13 + bob, 7.5, 6.5, bone);
    sheet.rect(ox + 19, oy + 17 + bob, 10, 4, shadow);
    sheet.rect(ox + 20, oy + 18 + bob, 2, 3, bone);
    sheet.rect(ox + 23, oy + 18 + bob, 2, 3, bone);
    sheet.rect(ox + 26, oy + 18 + bob, 2, 3, bone);
    // Glowing eye sockets
    sheet.rect(ox + 19, oy + 12 + bob, 4, 3, '#09090b');
    sheet.rect(ox + 26, oy + 12 + bob, 4, 3, '#09090b');
    sheet.rect(ox + 20, oy + 13 + bob, 2, 2, eye);
    sheet.rect(ox + 27, oy + 13 + bob, 2, 2, eye);
    if (isElite) {
      // Horned death-knight crown helm
      sheet.polygon([[ox + 16, oy + 9 + bob], [ox + 11, oy + 3 + bob], [ox + 19, oy + 8 + bob]], '#facc15');
      sheet.polygon([[ox + 32, oy + 9 + bob], [ox + 37, oy + 3 + bob], [ox + 29, oy + 8 + bob]], '#facc15');
      sheet.rect(ox + 17, oy + 7 + bob, 14, 3, armorHex);
    }
    // Spine & individual ribs
    sheet.rect(ox + 23, oy + 21 + bob, 2, 12, shadow);
    for (let ry = 23; ry <= 29; ry += 3) {
      sheet.rect(ox + 18, oy + ry + bob, 12, 2, bone);
    }
    // Pelvis & marching legs
    sheet.rect(ox + 19, oy + 33 + bob, 10, 3, shadow);
    sheet.rect(ox + 19, oy + 36, 3, 8 - bob, bone);
    sheet.rect(ox + 26, oy + 36, 3, 6 + bob, bone);
    // Iron broadsword in right hand
    sheet.rect(ox + 34, oy + 14 - bob, 3, 16, '#cbd5e1');
    sheet.rect(ox + 35, oy + 14 - bob, 1, 15, '#ffffff');
    sheet.rect(ox + 32, oy + 29 - bob, 7, 2, '#f59e0b');
    if (hasShield) {
      // Riveted iron kite shield
      sheet.polygon([[ox + 7, oy + 20 + bob], [ox + 17, oy + 20 + bob], [ox + 17, oy + 32 + bob], [ox + 12, oy + 38 + bob], [ox + 7, oy + 32 + bob]], '#475569');
      sheet.polygon([[ox + 9, oy + 22 + bob], [ox + 15, oy + 22 + bob], [ox + 15, oy + 31 + bob], [ox + 12, oy + 35 + bob], [ox + 9, oy + 31 + bob]], armorHex);
    }
    sheet.applyOutline(ox, oy, S, S, outline);
  }

  function drawGoblin(ox, oy, skin, darkSkin, tunic, accent, outline, isSapper, isElite, frame) {
    const bob = frame === 0 ? 0 : 2;
    // Long jagged goblin ears + gold earring
    sheet.polygon([[ox + 16, oy + 15 + bob], [ox + 6, oy + 12 + bob], [ox + 14, oy + 20 + bob]], skin);
    sheet.polygon([[ox + 32, oy + 15 + bob], [ox + 42, oy + 12 + bob], [ox + 34, oy + 20 + bob]], skin);
    sheet.rect(ox + 9, oy + 17 + bob, 2, 2, '#facc15');
    // Head, hooked nose & fanged grin
    sheet.ellipse(ox + 24, oy + 16 + bob, 8.5, 7, skin);
    sheet.ellipse(ox + 24, oy + 19 + bob, 7, 4, darkSkin);
    sheet.rect(ox + 18, oy + 14 + bob, 4, 3, '#fef08a');
    sheet.rect(ox + 26, oy + 14 + bob, 4, 3, '#fef08a');
    sheet.rect(ox + 20, oy + 15 + bob, 2, 2, '#dc2626');
    sheet.rect(ox + 27, oy + 15 + bob, 2, 2, '#dc2626');
    sheet.set(ox + 20, oy + 20 + bob, '#ffffff');
    sheet.set(ox + 28, oy + 20 + bob, '#ffffff');
    // Stitched leather tunic & belt buckle
    sheet.rect(ox + 17, oy + 23 + bob, 14, 12, tunic);
    sheet.rect(ox + 17, oy + 31 + bob, 14, 3, '#451a03');
    sheet.rect(ox + 22, oy + 31 + bob, 4, 3, '#facc15');
    // Boots
    sheet.rect(ox + 17 + frame * 2, oy + 35, 5, 7, '#292524');
    sheet.rect(ox + 26 - frame * 2, oy + 35, 5, 7, '#292524');
    if (isSapper) {
      // Round black powder bomb with sparking fuse!
      sheet.ellipse(ox + 36, oy + 25 + bob, 5.5, 5.5, '#1e293b');
      sheet.rect(ox + 35, oy + 17 + bob, 2, 3, '#d6d3d1');
      sheet.rect(ox + 36, oy + 15 + bob, 3, 3, '#f97316');
      sheet.set(ox + 37, oy + 15 + bob, '#fef08a');
    } else {
      // Jagged raiders dagger
      sheet.polygon([[ox + 35, oy + 18 - bob], [ox + 39, oy + 28 - bob], [ox + 34, oy + 28 - bob]], '#e2e8f0');
    }
    if (isElite) {
      // Ornate war-hood & twin gilded pauldrons
      sheet.polygon([[ox + 15, oy + 12 + bob], [ox + 24, oy + 4 + bob], [ox + 33, oy + 12 + bob]], accent);
      sheet.rect(ox + 13, oy + 23 + bob, 5, 5, '#facc15');
      sheet.rect(ox + 30, oy + 23 + bob, 5, 5, '#facc15');
    }
    sheet.applyOutline(ox, oy, S, S, outline);
  }

  function drawDragon(ox, oy, scale, dark, belly, horn, outline, isElite, frame) {
    const flap = frame === 0 ? -4 : 4;
    // Bat-like veined dragon wings
    sheet.polygon([[ox + 18, oy + 22], [ox + 3, oy + 12 + flap], [ox + 5, oy + 28 + flap], [ox + 17, oy + 30]], dark);
    sheet.polygon([[ox + 30, oy + 22], [ox + 45, oy + 12 + flap], [ox + 43, oy + 28 + flap], [ox + 31, oy + 30]], dark);
    sheet.line(ox + 17, oy + 22, ox + 5, oy + 14 + flap, scale, 2);
    sheet.line(ox + 31, oy + 22, ox + 43, oy + 14 + flap, scale, 2);
    // Tail
    sheet.polygon([[ox + 22, oy + 36], [ox + 28, oy + 36], [ox + 34, oy + 44], [ox + 25, oy + 42]], dark);
    // Armored torso & ribbed golden belly plates
    sheet.ellipse(ox + 24, oy + 29, 9, 11, scale);
    sheet.ellipse(ox + 24, oy + 31, 5.5, 8, belly);
    for (let by = 26; by <= 35; by += 3) {
      sheet.line(ox + 20, oy + by, ox + 28, oy + by, dark, 1);
    }
    // Swept horns & fierce draconic snout
    sheet.polygon([[ox + 18, oy + 13], [ox + 12, oy + 4], [ox + 21, oy + 11]], horn);
    sheet.polygon([[ox + 30, oy + 13], [ox + 36, oy + 4], [ox + 27, oy + 11]], horn);
    sheet.ellipse(ox + 24, oy + 16, 7.5, 6.5, scale);
    sheet.rect(ox + 19, oy + 14, 3, 3, '#fef08a');
    sheet.rect(ox + 26, oy + 14, 3, 3, '#fef08a');
    sheet.set(ox + 20, oy + 15, '#dc2626');
    sheet.set(ox + 27, oy + 15, '#dc2626');
    if (isElite) {
      sheet.polygon([[ox + 21, oy + 9], [ox + 24, oy + 2], [ox + 27, oy + 9]], '#facc15');
    }
    sheet.applyOutline(ox, oy, S, S, outline);
  }

  for (let f = 0; f < 2; f++) {
    drawSlime(f * S, 0, '#4ade80', '#15803d', '#bbf7d0', '#166534', '#052e16', false, f);
    reg('enemies', `slime-blob-${f}`, f * S, 0, S, S);
    drawSlime((f + 2) * S, 0, '#a3e635', '#4d7c0f', '#ecfccb', '#eab308', '#1a2e05', false, f);
    reg('enemies', `slime-acid-${f}`, (f + 2) * S, 0, S, S);
    drawSlime((f + 4) * S, 0, '#2dd4bf', '#0f766e', '#ccfbf1', '#f43f5e', '#042f2e', true, f);
    reg('enemies', `slime-elite-${f}`, (f + 4) * S, 0, S, S);

    drawSkeleton(f * S, S, '#f1f5f9', '#94a3b8', '#ef4444', '#64748b', '#0f172a', false, false, f);
    reg('enemies', `skel-rusher-${f}`, f * S, S, S, S);
    drawSkeleton((f + 2) * S, S, '#e2e8f0', '#64748b', '#38bdf8', '#94a3b8', '#0f172a', true, false, f);
    reg('enemies', `skel-shield-${f}`, (f + 2) * S, S, S, S);
    drawSkeleton((f + 4) * S, S, '#ede9fe', '#7c3aed', '#facc15', '#a855f7', '#1e1b4b', true, true, f);
    reg('enemies', `skel-elite-${f}`, (f + 4) * S, S, S, S);

    drawGoblin(f * S, S * 2, '#65a30d', '#3f6212', '#78350f', '#f59e0b', '#1a2e05', false, false, f);
    reg('enemies', `gob-raider-${f}`, f * S, S * 2, S, S);
    drawGoblin((f + 2) * S, S * 2, '#84cc16', '#4d7c0f', '#991b1b', '#f97316', '#1a2e05', true, false, f);
    reg('enemies', `gob-sapper-${f}`, (f + 2) * S, S * 2, S, S);
    drawGoblin((f + 4) * S, S * 2, '#eab308', '#a16207', '#581c87', '#7e22ce', '#1e1b4b', false, true, f);
    reg('enemies', `gob-elite-${f}`, (f + 4) * S, S * 2, S, S);

    drawDragon(f * S, S * 3, '#dc2626', '#7f1d1d', '#fde68a', '#fef3c7', '#2e0505', false, f);
    reg('enemies', `drag-drake-${f}`, f * S, S * 3, S, S);
    drawDragon((f + 2) * S, S * 3, '#f97316', '#9a3412', '#fef08a', '#fffbeb', '#431407', false, f);
    reg('enemies', `drag-whelp-${f}`, (f + 2) * S, S * 3, S, S);
    drawDragon((f + 4) * S, S * 3, '#9333ea', '#4c1d95', '#facc15', '#fef08a', '#1e1b4b', true, f);
    reg('enemies', `drag-elite-${f}`, (f + 4) * S, S * 3, S, S);
  }
  atlas.sheets.enemies = sheet.save('enemies.png');
}

// ── 3. HD BOSSES SHEET (96×96 cells, 8 bosses × 2 frames) ────────────────────
{
  const S = 96;
  const bosses = [
    { id: 'king-gelatin', body: '#22c55e', dark: '#14532d', light: '#bbf7d0', accent: '#facc15', outline: '#052e16', shape: 'blob' },
    { id: 'acid-matriarch', body: '#84cc16', dark: '#365314', light: '#ecfccb', accent: '#c084fc', outline: '#1a2e05', shape: 'blob' },
    { id: 'bone-general', body: '#f1f5f9', dark: '#475569', light: '#ffffff', accent: '#ef4444', outline: '#0f172a', shape: 'knight' },
    { id: 'lich-overseer', body: '#c4b5fd', dark: '#3b0764', light: '#f5f3ff', accent: '#2dd4bf', outline: '#1e1b4b', shape: 'lich' },
    { id: 'goblin-alchemist', body: '#65a30d', dark: '#365314', light: '#d9f99d', accent: '#38bdf8', outline: '#1a2e05', shape: 'goblin' },
    { id: 'scrap-bombardier', body: '#f59e0b', dark: '#78350f', light: '#fef08a', accent: '#ef4444', outline: '#451a03', shape: 'mech' },
    { id: 'elder-drake', body: '#dc2626', dark: '#7f1d1d', light: '#fecaca', accent: '#fbbf24', outline: '#2e0505', shape: 'dragon' },
    { id: 'storm-wyrm', body: '#3b82f6', dark: '#1e3a8a', light: '#dbeafe', accent: '#fde047', outline: '#0f172a', shape: 'dragon' },
  ];
  const sheet = new PixelBuffer(S * 2, S * bosses.length);
  bosses.forEach((b, row) => {
    for (let f = 0; f < 2; f++) {
      const ox = f * S;
      const oy = row * S;
      const bob = f === 0 ? 0 : 3;
      if (b.shape === 'blob') {
        sheet.ellipse(ox + 48, oy + 60 + bob, 35, 24 - bob, b.dark);
        sheet.ellipse(ox + 48, oy + 57 + bob, 32, 21 - bob, b.body);
        sheet.ellipse(ox + 48, oy + 60 + bob, 16, 11, b.dark);
        sheet.ellipse(ox + 33, oy + 45 + bob, 11, 6, b.light);
        // Jeweled Sovereign Crown
        sheet.polygon([[ox + 30, oy + 35 + bob], [ox + 30, oy + 16 + bob], [ox + 39, oy + 26 + bob], [ox + 48, oy + 12 + bob], [ox + 57, oy + 26 + bob], [ox + 66, oy + 16 + bob], [ox + 66, oy + 35 + bob]], b.accent);
        sheet.rect(ox + 46, oy + 24 + bob, 4, 4, '#ef4444');
        // Fierce eyes
        sheet.ellipse(ox + 36, oy + 54 + bob, 5, 4, b.outline);
        sheet.ellipse(ox + 60, oy + 54 + bob, 5, 4, b.outline);
        sheet.rect(ox + 35, oy + 53 + bob, 3, 3, '#fef08a');
        sheet.rect(ox + 59, oy + 53 + bob, 3, 3, '#fef08a');
      } else if (b.shape === 'knight' || b.shape === 'lich') {
        // Royal tattered cloak
        sheet.polygon([[ox + 20, oy + 34 + bob], [ox + 76, oy + 34 + bob], [ox + 84, oy + 86], [ox + 12, oy + 86]], b.dark);
        // Armored chestplate & ribs
        sheet.rect(ox + 28, oy + 38 + bob, 40, 38, b.body);
        for (let ry = 44; ry <= 64; ry += 6) sheet.rect(ox + 33, oy + ry + bob, 30, 3, b.dark);
        // Spiked shoulder pauldrons
        sheet.polygon([[ox + 10, oy + 42 + bob], [ox + 24, oy + 30 + bob], [ox + 30, oy + 48 + bob]], b.accent);
        sheet.polygon([[ox + 86, oy + 42 + bob], [ox + 72, oy + 30 + bob], [ox + 66, oy + 48 + bob]], b.accent);
        // Crowned skull visage
        sheet.ellipse(ox + 48, oy + 25 + bob, 14, 12, b.light);
        sheet.rect(ox + 38, oy + 23 + bob, 6, 5, b.outline);
        sheet.rect(ox + 52, oy + 23 + bob, 6, 5, b.outline);
        sheet.rect(ox + 40, oy + 24 + bob, 3, 3, b.accent);
        sheet.rect(ox + 53, oy + 24 + bob, 3, 3, b.accent);
        // Arcane Halberd / Phylactery Staff
        sheet.rect(ox + 78, oy + 12 - bob, 4, 70, '#cbd5e1');
        sheet.ellipse(ox + 80, oy + 14 - bob, 7, 7, b.accent);
        sheet.ellipse(ox + 80, oy + 14 - bob, 3.5, 3.5, '#ffffff');
      } else if (b.shape === 'goblin' || b.shape === 'mech') {
        // War-mech / alchemist chassis
        sheet.rect(ox + 20, oy + 34 + bob, 56, 46, b.dark);
        sheet.rect(ox + 24, oy + 38 + bob, 48, 38, b.body);
        sheet.ellipse(ox + 48, oy + 56 + bob, 13, 13, b.accent);
        sheet.ellipse(ox + 48, oy + 56 + bob, 7, 7, '#fef08a');
        // Head & ears + brass goggles
        sheet.polygon([[ox + 26, oy + 22 + bob], [ox + 8, oy + 16 + bob], [ox + 24, oy + 30 + bob]], b.body);
        sheet.polygon([[ox + 70, oy + 22 + bob], [ox + 88, oy + 16 + bob], [ox + 72, oy + 30 + bob]], b.body);
        sheet.ellipse(ox + 48, oy + 24 + bob, 18, 13, b.light);
        sheet.ellipse(ox + 39, oy + 22 + bob, 6, 5, b.accent);
        sheet.ellipse(ox + 57, oy + 22 + bob, 6, 5, b.accent);
        // Shoulder cannons / potion flasks
        sheet.rect(ox + 12, oy + 24 - bob, 10, 18, '#475569');
        sheet.rect(ox + 74, oy + 24 - bob, 10, 18, '#475569');
      } else {
        // Colossal Elder Dragon / Wyrm
        const flap = f === 0 ? -6 : 6;
        sheet.polygon([[ox + 34, oy + 40], [ox + 4, oy + 16 + flap], [ox + 8, oy + 58 + flap], [ox + 32, oy + 56]], b.dark);
        sheet.polygon([[ox + 62, oy + 40], [ox + 92, oy + 16 + flap], [ox + 88, oy + 58 + flap], [ox + 64, oy + 56]], b.dark);
        sheet.line(ox + 34, oy + 38, ox + 7, oy + 20 + flap, b.body, 3);
        sheet.line(ox + 62, oy + 38, ox + 89, oy + 20 + flap, b.body, 3);
        sheet.ellipse(ox + 48, oy + 56 + bob, 22, 26, b.body);
        sheet.ellipse(ox + 48, oy + 60 + bob, 13, 18, b.accent);
        for (let py = 48; py <= 72; py += 5) sheet.line(ox + 37, oy + py + bob, ox + 59, oy + py + bob, b.dark, 1.5);
        // Horns & Maw
        sheet.polygon([[ox + 36, oy + 20 + bob], [ox + 22, oy + 4 + bob], [ox + 42, oy + 18 + bob]], b.light);
        sheet.polygon([[ox + 60, oy + 20 + bob], [ox + 74, oy + 4 + bob], [ox + 54, oy + 18 + bob]], b.light);
        sheet.ellipse(ox + 48, oy + 26 + bob, 15, 12, b.body);
        sheet.rect(ox + 39, oy + 23 + bob, 5, 4, '#fef08a');
        sheet.rect(ox + 52, oy + 23 + bob, 5, 4, '#fef08a');
      }
      sheet.applyOutline(ox, oy, S, S, b.outline);
      reg('bosses', `boss-${b.id}-${f}`, ox, oy, S, S);
    }
  });
  atlas.sheets.bosses = sheet.save('bosses.png');
}

// ── 4. HD WIZARDS, TOWERS & STONE WALL SHEET (64×64 cells) ───────────────────
{
  const S = 64;
  const sheet = new PixelBuffer(S * 6, S);

  // 3 Detailed Wizard + Arcane Turret states: 0 idle, 1 cast, 2 stun
  for (let s = 0; s < 3; s++) {
    const ox = s * S;
    const isCast = s === 1;
    const isStun = s === 2;

    // 1. Stone Turret Pedestal (y: 34..62) with beveled masonry blocks
    sheet.polygon([[ox + 14, 62], [ox + 50, 62], [ox + 46, 36], [ox + 18, 36]], '#334155');
    sheet.polygon([[ox + 17, 61], [ox + 46, 61], [ox + 43, 37], [ox + 20, 37]], '#64748b');
    sheet.polygon([[ox + 18, 61], [ox + 27, 61], [ox + 26, 37], [ox + 20, 37]], '#94a3b8'); // left rim light
    // Brick mortar lines
    for (let by = 42; by <= 56; by += 6) {
      sheet.line(ox + 18, by, ox + 46, by, '#1e293b', 1);
    }
    // Turret Crenellations / Battlement Balcony (y: 31..37)
    sheet.rect(ox + 14, 33, 36, 5, '#475569');
    sheet.rect(ox + 14, 31, 7, 4, '#cbd5e1');
    sheet.rect(ox + 24, 31, 7, 4, '#94a3b8');
    sheet.rect(ox + 34, 31, 7, 4, '#94a3b8');
    sheet.rect(ox + 43, 31, 7, 4, '#64748b');
    // Glowing Arched Rune Window on Tower
    const winColor = isCast ? '#fde047' : isStun ? '#475569' : '#38bdf8';
    sheet.ellipse(ox + 32, 48, 5, 6, '#0f172a');
    sheet.ellipse(ox + 32, 48, 3.5, 4.5, winColor);

    // 2. Detailed Pixel Archmage Standing on the Balcony (y: 4..33)
    const tilt = isStun ? 2 : 0;
    const robeBase = isStun ? '#475569' : '#4338ca';
    const robeLight = isStun ? '#94a3b8' : '#6366f1';
    const robeTrim = '#facc15';

    // Flowing Wizard Robes & Gold Trim
    sheet.polygon([[ox + 22 + tilt, 32], [ox + 42 + tilt, 32], [ox + 38 + tilt, 19], [ox + 26 + tilt, 19]], robeBase);
    sheet.polygon([[ox + 23 + tilt, 32], [ox + 31 + tilt, 32], [ox + 30 + tilt, 19], [ox + 26 + tilt, 19]], robeLight);
    sheet.rect(ox + 31 + tilt, 20, 2, 12, robeTrim);

    // Face, Glowing Eyes & Flowing White Beard
    sheet.ellipse(ox + 32 + tilt, 17, 5.5, 4.5, '#fed7aa');
    sheet.polygon([[ox + 27 + tilt, 18], [ox + 37 + tilt, 18], [ox + 32 + tilt, 27]], '#f8fafc');
    sheet.polygon([[ox + 30 + tilt, 19], [ox + 35 + tilt, 19], [ox + 32 + tilt, 26]], '#cbd5e1');
    sheet.rect(ox + 29 + tilt, 15, 2, 2, isCast ? '#fef08a' : '#0f172a');
    sheet.rect(ox + 34 + tilt, 15, 2, 2, isCast ? '#fef08a' : '#0f172a');

    // Iconic Curved Pointed Wizard Hat + Gold Buckle Band
    const hatBase = isCast ? '#7c3aed' : isStun ? '#64748b' : '#312e81';
    const hatMid = isCast ? '#a855f7' : isStun ? '#94a3b8' : '#4f46e5';
    sheet.ellipse(ox + 32 + tilt, 13, 11, 2.5, hatBase);
    sheet.polygon([[ox + 24 + tilt, 13], [ox + 40 + tilt, 13], [ox + 33 + tilt, 3], [ox + 27 + tilt, 5]], hatMid);
    sheet.polygon([[ox + 27 + tilt, 5], [ox + 33 + tilt, 3], [ox + 38 + tilt, 2]], hatMid); // curved tip!
    sheet.rect(ox + 25 + tilt, 11, 14, 2, '#f59e0b');
    sheet.rect(ox + 31 + tilt, 10, 3, 3, '#fef08a');

    // Crystal-Topped Wooden Wizard Staff (raised when casting!)
    const staffX = ox + 45;
    const staffTopY = isCast ? 6 : 12;
    sheet.line(staffX, staffTopY + 4, staffX - 1, 32, '#92400e', 2.2);
    sheet.ellipse(staffX, staffTopY + 2, isCast ? 5 : 3.5, isCast ? 5 : 3.5, isCast ? '#fde047' : '#38bdf8');
    sheet.ellipse(staffX, staffTopY + 2, 2, 2, '#ffffff');

    sheet.applyOutline(ox, 0, S, S, '#09090b');
    reg('towers', `tower-${s === 0 ? 'idle' : s === 1 ? 'cast' : 'stun'}`, ox, 0, S, S);
  }

  // 3 Detailed Stone Wall damage states (64×64 seamless tiles): pristine, cracked, crumbling
  for (let d = 0; d < 3; d++) {
    const ox = (3 + d) * S;
    sheet.rect(ox, 16, S, 40, '#1e293b');
    sheet.rect(ox, 18, S, 34, '#64748b');
    sheet.rect(ox, 18, S, 5, '#cbd5e1'); // sunlit top walkway
    sheet.rect(ox, 46, S, 6, '#475569'); // shaded base

    // Detailed staggered stone blocks + highlights
    for (let row = 0; row < 4; row++) {
      const by = 23 + row * 7;
      sheet.rect(ox, by, S, 1, '#334155');
      const offset = row % 2 === 0 ? 0 : 16;
      for (let bx = offset; bx < S; bx += 32) {
        sheet.rect(ox + bx, by, 2, 7, '#334155');
        sheet.rect(ox + bx + 3, by + 1, 10, 1, '#94a3b8');
      }
    }
    // Crenellations / Merlons
    for (const mx of [4, 24, 44]) {
      if (d === 2 && mx === 24) continue; // broken middle merlon when crumbling!
      sheet.rect(ox + mx, 10, 14, 8, '#94a3b8');
      sheet.rect(ox + mx + 1, 10, 12, 2, '#e2e8f0');
    }
    // Subtle moss accents on pristine/cracked
    if (d <= 1) {
      sheet.rect(ox + 8, 44, 7, 3, '#3f6212');
      sheet.rect(ox + 46, 23, 6, 2, '#4d7c0f');
    }
    if (d >= 1) {
      sheet.line(ox + 20, 19, ox + 26, 36, '#09090b', 2);
      sheet.line(ox + 26, 36, ox + 22, 48, '#09090b', 2);
      sheet.line(ox + 48, 24, ox + 53, 38, '#09090b', 2);
    }
    if (d >= 2) {
      sheet.ellipse(ox + 30, 22, 10, 8, '#09090b');
      sheet.ellipse(ox + 14, 40, 8, 6, '#0f172a');
      sheet.rect(ox + 28, 25, 3, 2, '#f97316'); // smoldering ember
    }
    reg('towers', `wall-${d === 0 ? 'pristine' : d === 1 ? 'cracked' : 'crumbling'}`, ox, 0, S, S);
  }
  atlas.sheets.towers = sheet.save('towers-wall.png');
}

// ── 5. HD TILES, SUMMONS & RIFT SHEET (32×32 cells) ──────────────────────────
{
  const S = 32;
  const sheet = new PixelBuffer(S * 6, S);

  // 0 & 1: Detailed Courtyard Flagstone Tiles (32×32)
  for (let variant = 0; variant < 2; variant++) {
    const ox = variant * S;
    sheet.rect(ox, 0, S, S, variant === 0 ? '#25293c' : '#282d42');
    // Sub-tile 2×2 chiseled stone slabs
    sheet.rect(ox, 15, S, 2, '#171a28');
    sheet.rect(ox + 15, 0, 2, 16, '#171a28');
    sheet.rect(ox + 7, 16, 2, 16, '#171a28');
    // Bevel highlights
    sheet.rect(ox + 1, 1, 13, 1, '#363c57');
    sheet.rect(ox + 18, 1, 12, 1, '#363c57');
    sheet.rect(ox + 10, 18, 19, 1, '#363c57');
    if (variant === 1) {
      // Moss & subtle rune crack
      sheet.rect(ox + 3, 12, 4, 2, '#224034');
      sheet.rect(ox + 22, 26, 5, 2, '#224034');
      sheet.line(ox + 19, 4, ox + 23, 10, '#171a28', 1);
    }
    reg('tiles', variant === 0 ? 'flagstone-a' : 'flagstone-b', ox, 0, S, S);
  }

  // 2: Allied Skeleton Soldier (32×32)
  {
    const ox = S * 2;
    sheet.ellipse(ox + 16, 9, 5, 4.5, '#e2e8f0');
    sheet.rect(ox + 13, 8, 2, 2, '#38bdf8');
    sheet.rect(ox + 17, 8, 2, 2, '#38bdf8');
    sheet.rect(ox + 12, 14, 8, 9, '#38bdf8'); // allied azure tabard
    sheet.rect(ox + 13, 23, 2, 6, '#cbd5e1');
    sheet.rect(ox + 17, 23, 2, 6, '#cbd5e1');
    sheet.rect(ox + 22, 8, 2, 13, '#f8fafc');
    sheet.applyOutline(ox, 0, S, S, '#0f172a');
    reg('tiles', 'summon-skeleton', ox, 0, S, S);
  }

  // 3: Allied Citadel Knight (32×32)
  {
    const ox = S * 3;
    sheet.rect(ox + 11, 5, 10, 8, '#cbd5e1');
    sheet.rect(ox + 13, 8, 6, 2, '#fde047'); // golden visor
    sheet.polygon([[ox + 14, 2], [ox + 18, 2], [ox + 16, 6]], '#a855f7'); // plume
    sheet.rect(ox + 9, 13, 14, 11, '#7c3aed');
    sheet.rect(ox + 13, 15, 6, 7, '#facc15');
    sheet.rect(ox + 11, 24, 3, 6, '#94a3b8');
    sheet.rect(ox + 18, 24, 3, 6, '#94a3b8');
    sheet.rect(ox + 24, 6, 3, 16, '#f8fafc');
    sheet.applyOutline(ox, 0, S, S, '#1e1b4b');
    reg('tiles', 'summon-knight', ox, 0, S, S);
  }

  // 4: Allied Spectral Wraith (32×32)
  {
    const ox = S * 4;
    sheet.polygon([[ox + 16, 4], [ox + 25, 14], [ox + 23, 28], [ox + 18, 24], [ox + 16, 29], [ox + 13, 24], [ox + 9, 28], [ox + 7, 14]], '#9333ea');
    sheet.ellipse(ox + 16, 13, 5, 5, '#581c87');
    sheet.rect(ox + 13, 12, 2, 2, '#fef08a');
    sheet.rect(ox + 17, 12, 2, 2, '#fef08a');
    sheet.applyOutline(ox, 0, S, S, '#1e1b4b');
    reg('tiles', 'summon-wraith', ox, 0, S, S);
  }

  // 5: Dimensional Rift Vortex Core (32×32)
  {
    const ox = S * 5;
    sheet.ellipse(ox + 16, 16, 14, 11, '#3b0764');
    sheet.ellipse(ox + 16, 16, 11, 8, '#6d28d9');
    sheet.ellipse(ox + 16, 16, 7, 5, '#a855f7');
    sheet.ellipse(ox + 16, 16, 3.5, 2.5, '#f3e8ff');
    reg('tiles', 'rift-core', ox, 0, S, S);
  }

  atlas.sheets.tiles = sheet.save('tiles-vfx.png');
}

fs.writeFileSync(path.join(OUT_DIR, 'atlas.json'), JSON.stringify(atlas, null, 2));
console.log('Generated HD 2x W Tower assets:', atlas.sheets);
