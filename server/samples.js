import sharp from 'sharp';

export const SAMPLES = [
  { id: 'aurora', name: 'Aurora Peaks', description: 'Teal aurora over dark mountain ridges' },
  { id: 'dunes', name: 'Neon Dunes', description: 'Sunset gradient desert dunes' },
  { id: 'bloom', name: 'Studio Bloom', description: 'Soft pastel bokeh backdrop' },
  { id: 'city', name: 'Midnight City', description: 'Bokeh lights after dark' },
];

const W = 1400;
const H = 1000;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const lerp = (a, b, t) => a + (b - a) * t;

function canvas(w = W, h = H) {
  return new Float32Array(w * h * 3);
}

function fillGradient(buf, w, h, stops) {
  for (let y = 0; y < h; y += 1) {
    const t = y / (h - 1);
    let i = 0;
    while (i < stops.length - 2 && t > stops[i + 1][0]) i += 1;
    const [p0, c0] = stops[i];
    const [p1, c1] = stops[i + 1];
    const local = p1 === p0 ? 0 : (t - p0) / (p1 - p0);
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 3;
      buf[idx] = lerp(c0[0], c1[0], local);
      buf[idx + 1] = lerp(c0[1], c1[1], local);
      buf[idx + 2] = lerp(c0[2], c1[2], local);
    }
  }
}

function glow(buf, w, h, cx, cy, radius, color, strength = 1) {
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(w - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(h - 1, Math.ceil(cy + radius));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const dx = (x - cx) / radius;
      const dy = (y - cy) / radius;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      const a = Math.exp(-d2 * 2.6) * strength;
      const idx = (y * w + x) * 3;
      buf[idx] = lerp(buf[idx], color[0], a);
      buf[idx + 1] = lerp(buf[idx + 1], color[1], a);
      buf[idx + 2] = lerp(buf[idx + 2], color[2], a);
    }
  }
}

function noise(buf, w, h, amount, seed) {
  const rand = mulberry32(seed);
  for (let i = 0; i < w * h * 3; i += 1) {
    buf[i] = clamp255(buf[i] + (rand() - 0.5) * amount);
  }
}

function toJpeg(buf, w = W, h = H) {
  const raw = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h * 3; i += 1) raw[i] = clamp255(buf[i]);
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
}

function aurora() {
  const buf = canvas();
  fillGradient(buf, W, H, [
    [0, [4, 6, 18]],
    [0.45, [10, 20, 44]],
    [0.75, [12, 38, 58]],
    [1, [5, 8, 20]],
  ]);
  for (let x = 0; x < W; x += 1) {
    const y = H * 0.34 + Math.sin(x * 0.0055) * H * 0.11 + Math.sin(x * 0.013 + 1.4) * H * 0.05;
    glow(buf, W, H, x, y, 120, [6, 182, 212], 0.16);
    glow(buf, W, H, x, y + 70, 100, [124, 58, 237], 0.12);
    glow(buf, W, H, x * 0.8 + 120, y + 150, 80, [163, 230, 53], 0.05);
  }
  for (let i = 0; i < 260; i += 1) {
    const rand = mulberry32(900 + i);
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * H * 0.55);
    glow(buf, W, H, x, y, 2 + rand() * 3, [235, 245, 255], 0.55);
  }
  // Mountain silhouettes
  const ridges = [
    { base: 0.68, amp: 0.06, color: [10, 16, 34] },
    { base: 0.78, amp: 0.045, color: [7, 11, 24] },
    { base: 0.9, amp: 0.03, color: [4, 6, 14] },
  ];
  for (const ridge of ridges) {
    for (let x = 0; x < W; x += 1) {
      const y = H * ridge.base + Math.sin(x * 0.006 + ridge.base * 9) * H * ridge.amp + Math.sin(x * 0.021) * H * 0.012;
      for (let yy = Math.floor(y); yy < H; yy += 1) {
        const idx = (yy * W + x) * 3;
        buf[idx] = ridge.color[0];
        buf[idx + 1] = ridge.color[1];
        buf[idx + 2] = ridge.color[2];
      }
    }
  }
  noise(buf, W, H, 8, 42);
  return toJpeg(buf);
}

function dunes() {
  const buf = canvas();
  fillGradient(buf, W, H, [
    [0, [42, 12, 70]],
    [0.35, [124, 30, 120]],
    [0.62, [232, 84, 104]],
    [0.82, [250, 148, 92]],
    [1, [253, 205, 130]],
  ]);
  glow(buf, W, H, W * 0.72, H * 0.3, 260, [255, 214, 132], 0.85);
  glow(buf, W, H, W * 0.72, H * 0.3, 110, [255, 246, 214], 0.9);
  const layers = [
    { base: 0.6, amp: 0.05, color: [124, 58, 237] },
    { base: 0.71, amp: 0.06, color: [196, 62, 158] },
    { base: 0.82, amp: 0.05, color: [236, 96, 120] },
    { base: 0.92, amp: 0.035, color: [250, 158, 110] },
  ];
  layers.forEach((layer, index) => {
    for (let x = 0; x < W; x += 1) {
      const y = H * layer.base + Math.sin(x * (0.004 + index * 0.001) + index * 2.1) * H * layer.amp;
      for (let yy = Math.floor(y); yy < H; yy += 1) {
        const idx = (yy * W + x) * 3;
        const shade = 1 - ((yy - y) / H) * 0.25;
        buf[idx] = lerp(buf[idx], layer.color[0] * shade, 0.72);
        buf[idx + 1] = lerp(buf[idx + 1], layer.color[1] * shade, 0.72);
        buf[idx + 2] = lerp(buf[idx + 2], layer.color[2] * shade, 0.72);
      }
    }
  });
  noise(buf, W, H, 7, 77);
  return toJpeg(buf);
}

function bloom() {
  const buf = canvas();
  fillGradient(buf, W, H, [
    [0, [255, 249, 243]],
    [0.5, [255, 231, 236]],
    [1, [244, 225, 255]],
  ]);
  const palette = [
    [255, 255, 255],
    [255, 205, 220],
    [226, 205, 255],
    [255, 231, 196],
  ];
  for (let i = 0; i < 70; i += 1) {
    const rand = mulberry32(1300 + i * 17);
    const cx = rand() * W;
    const cy = rand() * H;
    const radius = 30 + rand() * 150;
    glow(buf, W, H, cx, cy, radius, palette[i % palette.length], 0.24 + rand() * 0.2);
  }
  glow(buf, W, H, W * 0.22, H * 0.2, 420, [255, 255, 255], 0.4);
  noise(buf, W, H, 5, 11);
  return toJpeg(buf);
}

function city() {
  const buf = canvas();
  fillGradient(buf, W, H, [
    [0, [3, 7, 18]],
    [0.55, [9, 18, 42]],
    [1, [4, 8, 22]],
  ]);
  const palette = [
    [6, 182, 212],
    [124, 58, 237],
    [163, 230, 53],
    [251, 191, 36],
    [244, 114, 182],
  ];
  for (let i = 0; i < 90; i += 1) {
    const rand = mulberry32(4400 + i * 29);
    const cx = rand() * W;
    const cy = rand() * H;
    const radius = 14 + rand() * 90;
    glow(buf, W, H, cx, cy, radius, palette[i % palette.length], 0.22 + rand() * 0.3);
  }
  for (let x = 0; x < W; x += 1) {
    const y = H * 0.86 + Math.sin(x * 0.02) * 6;
    for (let yy = Math.floor(y); yy < H; yy += 1) {
      const idx = (yy * W + x) * 3;
      buf[idx] = 3;
      buf[idx + 1] = 6;
      buf[idx + 2] = 16;
    }
  }
  noise(buf, W, H, 9, 63);
  return toJpeg(buf);
}

const builders = { aurora, dunes, bloom, city };
const cache = new Map();

export function isSampleId(id) {
  return Boolean(builders[id]);
}

export async function getSampleBuffer(id) {
  if (!builders[id]) return null;
  if (!cache.has(id)) {
    cache.set(id, builders[id]());
  }
  return cache.get(id);
}

export async function getSampleThumb(id) {
  const full = await getSampleBuffer(id);
  if (!full) return null;
  return sharp(full).resize(560, 400, { fit: 'cover' }).jpeg({ quality: 78 }).toBuffer();
}
