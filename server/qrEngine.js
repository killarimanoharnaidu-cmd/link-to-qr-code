import QRCode from 'qrcode';
import sharp from 'sharp';
import jsQR from 'jsqr';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

export const BLEND_PROFILES = {
  soft: { dark: 0.56, light: 0.34, tex: 0.66, tint: 0.34 },
  balanced: { dark: 0.8, light: 0.56, tex: 0.5, tint: 0.56 },
  bold: { dark: 0.94, light: 0.74, tex: 0.3, tint: 0.72 },
  duotone: { dark: 0.88, light: 0.66, tex: 0.42, tint: 0.9 },
};

export const POSITIONS = [
  'top-left', 'top-center', 'top-right',
  'middle-left', 'center', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right',
];
export const ECC_LEVELS = ['L', 'M', 'Q', 'H'];
export const EXPORT_WIDTHS = [900, 1200, 1600, 2400];

export const DEFAULT_SETTINGS = {
  qrColor: '#0B1020',
  qrSize: 62,
  position: 'center',
  blend: 'balanced',
  intensity: 62,
  opacity: 92,
  contrast: 100,
  brightness: 100,
  ecc: 'H',
  grain: 12,
  margin: 6,
  crop: { x: 0, y: 0, w: 1, h: 1 },
  exportWidth: 1200,
};

function num(value, fallback, min, max) {
  const n = typeof value === 'string' ? Number.parseFloat(value) : value;
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

function hexToRgb(hex) {
  const clean = String(hex || '').trim().replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return { r: 11, g: 16, b: 32 };
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

export function normalizeSettings(raw = {}) {
  const s = { ...DEFAULT_SETTINGS, ...(raw || {}) };
  const crop = s.crop && typeof s.crop === 'object' ? s.crop : {};
  return {
    qrColor: /^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(String(s.qrColor)) ? String(s.qrColor) : DEFAULT_SETTINGS.qrColor,
    qrSize: num(s.qrSize, DEFAULT_SETTINGS.qrSize, 20, 92),
    position: POSITIONS.includes(s.position) ? s.position : DEFAULT_SETTINGS.position,
    blend: Object.keys(BLEND_PROFILES).includes(s.blend) ? s.blend : DEFAULT_SETTINGS.blend,
    intensity: num(s.intensity, DEFAULT_SETTINGS.intensity, 0, 100),
    opacity: num(s.opacity, DEFAULT_SETTINGS.opacity, 0, 100),
    contrast: num(s.contrast, DEFAULT_SETTINGS.contrast, 50, 200),
    brightness: num(s.brightness, DEFAULT_SETTINGS.brightness, 50, 200),
    ecc: ECC_LEVELS.includes(String(s.ecc).toUpperCase()) ? String(s.ecc).toUpperCase() : DEFAULT_SETTINGS.ecc,
    grain: num(s.grain, DEFAULT_SETTINGS.grain, 0, 100),
    margin: num(s.margin, DEFAULT_SETTINGS.margin, 0, 40),
    exportWidth: EXPORT_WIDTHS.includes(Number(s.exportWidth)) ? Number(s.exportWidth) : DEFAULT_SETTINGS.exportWidth,
    crop: {
      x: num(crop.x, 0, 0, 0.95),
      y: num(crop.y, 0, 0, 0.95),
      w: num(crop.w, 1, 0.05, 1),
      h: num(crop.h, 1, 0.05, 1),
    },
  };
}

function positionToAlign(position) {
  const [v, h] = String(position).split('-');
  const map = { top: 0, middle: 0.5, center: 0.5, bottom: 1, left: 0, right: 1 };
  return [map[v] ?? 0.5, map[h] ?? 0.5];
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function prepareBase(sourceBuffer, settings, width) {
  // Normalise orientation first so crop coordinates match what the user sees.
  const rotated = await sharp(sourceBuffer).rotate().toBuffer({ resolveWithObject: true });
  const W = rotated.info.width;
  const H = rotated.info.height;
  const { crop } = settings;
  const cw = Math.max(32, Math.round(W * crop.w));
  const ch = Math.max(32, Math.round(H * crop.h));
  const cx = clamp(Math.round(W * crop.x), 0, Math.max(0, W - cw));
  const cy = clamp(Math.round(H * crop.y), 0, Math.max(0, H - ch));
  const outW = clamp(Math.round(width), 400, 2600);
  const outH = clamp(Math.round(outW * (ch / cw)), 200, 2600);

  let pipeline = sharp(rotated.data).extract({ left: cx, top: cy, width: cw, height: ch });
  pipeline = pipeline.resize(outW, outH, { fit: 'fill', kernel: 'lanczos3' });
  if (settings.brightness !== 100) pipeline = pipeline.modulate({ brightness: settings.brightness / 100 });
  const c = settings.contrast / 100;
  if (c !== 1) pipeline = pipeline.linear(c, 128 * (1 - c));

  const { data, info } = await pipeline.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function decodePixels(data, width, height) {
  const pixels = new Uint8ClampedArray(data.length);
  pixels.set(data);
  const result = jsQR(pixels, width, height, { inversionAttempts: 'attemptBoth' });
  return result && result.data ? result.data : null;
}

export async function decodeQrBuffer(buffer) {
  const attempts = [
    { width: 1400, height: 1400 },
    { width: 900, height: 900 },
    { width: 600, height: 600 },
  ];
  for (const attempt of attempts) {
    const { data, info } = await sharp(buffer)
      .resize({ width: attempt.width, height: attempt.height, fit: 'inside', withoutEnlargement: false })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const decoded = decodePixels(data, info.width, info.height);
    if (decoded) return decoded;
  }
  // Try a high-contrast normalisation pass for low-contrast blends.
  const { data, info } = await sharp(buffer)
    .resize({ width: 1200, height: 1200, fit: 'inside' })
    .ensureAlpha()
    .normalise()
    .sharpen()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return decodePixels(data, info.width, info.height);
}

export async function scanImageBuffer(buffer) {
  const decoded = await decodeQrBuffer(buffer);
  if (decoded) return { found: true, data: decoded };
  for (const angle of [90, 180, 270]) {
    const rotated = await sharp(buffer).rotate(angle).png().toBuffer();
    const alt = await decodeQrBuffer(rotated);
    if (alt) return { found: true, data: alt };
  }
  return { found: false, data: null };
}

function sameUrl(a, b) {
  const normalise = (value) => {
    try {
      const u = new URL(value);
      const path = u.pathname.replace(/\/+$/, '');
      return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
    } catch {
      return String(value || '').trim();
    }
  };
  return normalise(a) === normalise(b);
}

async function renderOnce({ sourceBuffer, url, settings, width }) {
  const base = await prepareBase(sourceBuffer, settings, width);
  const qr = QRCode.create(url, { errorCorrectionLevel: settings.ecc });
  const matrix = qr.modules;
  const moduleCount = matrix.size;
  const quiet = 4;
  const total = moduleCount + quiet * 2;
  const minDim = Math.min(base.width, base.height);
  const boxTarget = Math.round(minDim * (settings.qrSize / 100));
  const modulePx = Math.max(2, Math.floor(boxTarget / total));
  const boxPx = modulePx * total;
  const freeW = Math.max(0, base.width - boxPx);
  const freeH = Math.max(0, base.height - boxPx);
  const marginPx = Math.round(minDim * (settings.margin / 100));
  const [vAlign, hAlign] = positionToAlign(settings.position);
  const left = clamp(Math.round(marginPx + (freeW - marginPx * 2) * hAlign), 0, freeW);
  const top = clamp(Math.round(marginPx + (freeH - marginPx * 2) * vAlign), 0, freeH);

  const out = Buffer.alloc(base.width * base.height * 3);
  base.data.copy(out);

  const profile = BLEND_PROFILES[settings.blend];
  const intensity = 0.7 + (settings.intensity / 100) * 0.6;
  const td = clamp(profile.dark * intensity, 0.24, 0.97);
  const tl = clamp(profile.light * intensity, 0.18, 0.95);
  const tex = profile.tex;
  const tint = clamp(profile.tint * (0.6 + (settings.intensity / 100) * 0.5), 0, 0.95);
  const alpha = clamp(0.42 + (settings.opacity / 100) * 0.58, 0.4, 1);
  const darkRgb = hexToRgb(settings.qrColor);
  const grainAmount = (settings.grain / 100) * 26;
  const random = mulberry32(0x51f0a3 + moduleCount);

  const moduleMeans = new Float32Array(total * total * 3);
  for (let my = 0; my < total; my += 1) {
    const y0 = top + my * modulePx;
    for (let mx = 0; mx < total; mx += 1) {
      const x0 = left + mx * modulePx;
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let y = y0; y < y0 + modulePx; y += 1) {
        if (y < 0 || y >= base.height) continue;
        for (let x = x0; x < x0 + modulePx; x += 1) {
          if (x < 0 || x >= base.width) continue;
          const i = (y * base.width + x) * 3;
          r += out[i];
          g += out[i + 1];
          b += out[i + 2];
          count += 1;
        }
      }
      const mi = (my * total + mx) * 3;
      if (count) {
        moduleMeans[mi] = r / count;
        moduleMeans[mi + 1] = g / count;
        moduleMeans[mi + 2] = b / count;
      }
    }
  }

  const targets = new Float32Array(total * total * 3);
  for (let my = 0; my < total; my += 1) {
    const isCodeRow = my >= quiet && my < quiet + moduleCount;
    for (let mx = 0; mx < total; mx += 1) {
      const mi = (my * total + mx) * 3;
      const isCodeCol = mx >= quiet && mx < quiet + moduleCount;
      const isDark = isCodeRow && isCodeCol && matrix.data[(my - quiet) * moduleCount + (mx - quiet)] === 1;
      const mR = moduleMeans[mi];
      const mG = moduleMeans[mi + 1];
      const mB = moduleMeans[mi + 2];
      const mL = lum(mR, mG, mB);
      let r;
      let g;
      let b;
      if (isDark) {
        r = mR * (1 - td) + darkRgb.r * td;
        g = mG * (1 - td) + darkRgb.g * td;
        b = mB * (1 - td) + darkRgb.b * td;
        // Guarantee the dark module really is darker than its local surroundings.
        const maxL = mL * (1 - 0.45 * intensity);
        const currentL = lum(r, g, b);
        if (currentL > maxL && currentL > 1) {
          const k = maxL / currentL;
          r *= k;
          g *= k;
          b *= k;
        }
      } else {
        const quietBoost = isCodeRow && isCodeCol ? tl : tl * 0.55;
        r = mR * (1 - quietBoost) + 255 * quietBoost;
        g = mG * (1 - quietBoost) + 255 * quietBoost;
        b = mB * (1 - quietBoost) + 255 * quietBoost;
        const minL = mL + (255 - mL) * (isCodeRow && isCodeCol ? tl * 0.8 : tl * 0.42);
        const currentL = lum(r, g, b);
        if (currentL < minL && currentL < 254) {
          const k = Math.min(255 / Math.max(currentL, 1), minL / Math.max(currentL, 1));
          r = clamp255(r * k);
          g = clamp255(g * k);
          b = clamp255(b * k);
        }
      }
      // Colour adaptation: pull the module towards the chosen QR ink / white.
      if (isDark && tint > 0) {
        r = r * (1 - tint * 0.5) + darkRgb.r * tint * 0.5;
        g = g * (1 - tint * 0.5) + darkRgb.g * tint * 0.5;
        b = b * (1 - tint * 0.5) + darkRgb.b * tint * 0.5;
      }
      targets[mi] = clamp255(r);
      targets[mi + 1] = clamp255(g);
      targets[mi + 2] = clamp255(b);
    }
  }

  const featherPx = Math.max(2, Math.round(boxPx * 0.035));
  for (let y = top; y < top + boxPx; y += 1) {
    if (y < 0 || y >= base.height) continue;
    const my = Math.min(total - 1, Math.floor((y - top) / modulePx));
    const rowBase = my * total;
    const distY = Math.min(y - top, top + boxPx - 1 - y);
    for (let x = left; x < left + boxPx; x += 1) {
      if (x < 0 || x >= base.width) continue;
      const mx = Math.min(total - 1, Math.floor((x - left) / modulePx));
      const mi = (rowBase + mx) * 3;
      const idx = (y * base.width + x) * 3;
      const oR = out[idx];
      const oG = out[idx + 1];
      const oB = out[idx + 2];
      const detailR = oR - moduleMeans[mi];
      const detailG = oG - moduleMeans[mi + 1];
      const detailB = oB - moduleMeans[mi + 2];
      let r = targets[mi] + detailR * tex;
      let g = targets[mi + 1] + detailG * tex;
      let b = targets[mi + 2] + detailB * tex;
      if (grainAmount > 0) {
        const noise = (random() - 0.5) * grainAmount;
        r += noise;
        g += noise;
        b += noise;
      }
      const distX = Math.min(x - left, left + boxPx - 1 - x);
      const feather = Math.min(1, Math.min(distX, distY) / featherPx);
      const a = alpha * (0.35 + 0.65 * feather);
      out[idx] = clamp255(oR * (1 - a) + r * a);
      out[idx + 1] = clamp255(oG * (1 - a) + g * a);
      out[idx + 2] = clamp255(oB * (1 - a) + b * a);
    }
  }

  const png = await sharp(out, { raw: { width: base.width, height: base.height, channels: 3 } })
    .png({ compressionLevel: 9 })
    .toBuffer();

  return {
    buffer: png,
    width: base.width,
    height: base.height,
    moduleCount,
    box: { left, top, size: boxPx },
    settings,
  };
}

function escalate(settings, step) {
  const order = ['soft', 'balanced', 'bold'];
  const current = order.indexOf(settings.blend === 'duotone' ? 'balanced' : settings.blend);
  const blend = order[Math.min(order.length - 1, Math.max(0, current) + step)];
  return {
    ...settings,
    blend,
    intensity: clamp(settings.intensity + step * 12, 0, 100),
    opacity: clamp(settings.opacity + step * 7, 0, 100),
    grain: step >= 2 ? 0 : settings.grain,
    contrast: clamp(settings.contrast + step * 5, 50, 200),
  };
}

/**
 * Render an artistic image with an embedded QR code for `url`.
 * The result is decoded with jsQR; if the first attempt is not readable the
 * blend is escalated until it scans (or the attempts run out).
 */
export async function renderHiddenQr({ sourceBuffer, url, settings: rawSettings, targetWidth }) {
  const settings = normalizeSettings({ ...(rawSettings || {}), ...(targetWidth ? { exportWidth: targetWidth } : {}) });
  const width = settings.exportWidth;
  let last = null;
  let attempts = 0;
  for (let step = 0; step < 4; step += 1) {
    const tuned = step === 0 ? settings : escalate(settings, step);
    const rendered = await renderOnce({ sourceBuffer, url, settings: tuned, width });
    attempts += 1;
    last = rendered;
    const decoded = await decodeQrBuffer(rendered.buffer);
    if (decoded && sameUrl(decoded, url)) {
      return {
        ...rendered,
        attempts,
        scannable: true,
        decodedUrl: decoded,
        verifiedUrl: url,
      };
    }
  }
  const decoded = await decodeQrBuffer(last.buffer);
  return {
    ...last,
    attempts,
    scannable: Boolean(decoded && sameUrl(decoded, url)),
    decodedUrl: decoded,
    verifiedUrl: url,
  };
}
