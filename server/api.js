import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { all, get, run, IMAGE_DIR } from './db.js';
import {
  hashPassword,
  verifyPassword,
  signSession,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  createLimiter,
  publicUser,
} from './auth.js';
import { renderHiddenQr, normalizeSettings, scanImageBuffer } from './qrEngine.js';
import { SAMPLES, getSampleBuffer, getSampleThumb, isSampleId } from './samples.js';

export const api = express.Router();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const badRequest = (message) => new HttpError(400, message);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|jpg|png|webp)$/i.test(file.mimetype)) return cb(null, true);
    cb(new HttpError(400, 'Only JPG, JPEG, PNG and WebP images are supported.'));
  },
});

const authLimiter = createLimiter({ windowMs: 60_000, max: 25, message: 'Too many attempts. Please wait a minute and try again.' });
const generateLimiter = createLimiter({ windowMs: 60_000, max: 24, message: 'Generation limit reached. Please wait a minute.' });
const contactLimiter = createLimiter({ windowMs: 60_000, max: 8, message: 'Too many messages sent. Please wait a minute.' });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (['localhost', 'localhost.localdomain', 'metadata.google.internal'].includes(host)) return true;
  if (host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) return true;
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!v4) return false;
  const [a, b] = [Number(v4[1]), Number(v4[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function normalizeUrl(input) {
  if (typeof input !== 'string') return null;
  let value = input.trim();
  if (!value || value.length > 2048) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value}`;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  if (!url.hostname || !url.hostname.includes('.')) return null;
  if (isPrivateHost(url.hostname)) return null;
  if (url.username || url.password) return null;
  return url.toString();
}

async function inspectImage(buffer) {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: 60_000_000 }).metadata();
  } catch {
    throw badRequest('That file could not be read as an image.');
  }
  if (!['jpeg', 'png', 'webp'].includes(meta.format)) {
    throw badRequest('Only JPG, JPEG, PNG and WebP images are supported.');
  }
  if (!meta.width || !meta.height) throw badRequest('That image looks empty.');
  if (meta.width < 64 || meta.height < 64) throw badRequest('Please use an image at least 64 × 64 pixels.');
  return meta;
}

function serializeImage(row) {
  if (!row) return null;
  let settings = {};
  try {
    settings = JSON.parse(row.settings);
  } catch {
    settings = {};
  }
  return {
    id: row.id,
    url: row.url,
    title: row.title,
    settings,
    width: row.width,
    height: row.height,
    sizeBytes: row.size_bytes,
    format: row.format,
    scannable: Boolean(row.scannable),
    decodedUrl: row.decoded_url,
    attempts: row.attempts,
    downloads: row.downloads,
    createdAt: row.created_at,
    saved: row.user_id != null,
    imageUrl: `/api/images/${row.id}/file`,
    sourceUrl: row.source_path ? `/api/images/${row.id}/source` : null,
    downloadUrl: `/api/images/${row.id}/download`,
  };
}

function hostTitle(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host.charAt(0).toUpperCase() + host.slice(1);
  } catch {
    return 'Hidden QR artwork';
  }
}

function imageRowForUser(id, user) {
  const row = get('SELECT * FROM images WHERE id = ?', [id]);
  if (!row) throw new HttpError(404, 'That image no longer exists.');
  if (row.user_id != null && (!user || row.user_id !== user.id)) {
    throw new HttpError(403, 'You do not have access to this image.');
  }
  return row;
}

/* ---------------------------------- health --------------------------------- */

api.get('/health', (_req, res) => {
  res.json({ status: 'ok', ok: true, service: 'hiddenart-qr', time: new Date().toISOString() });
});

/* ----------------------------------- auth ---------------------------------- */

api.post('/auth/register', authLimiter, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (name.length < 2 || name.length > 80) throw badRequest('Please enter your name (2–80 characters).');
  if (!EMAIL_RE.test(email)) throw badRequest('Please enter a valid email address.');
  if (password.length < 8) throw badRequest('Password must be at least 8 characters.');
  if (get('SELECT id FROM users WHERE email = ?', [email])) {
    throw new HttpError(409, 'An account with that email already exists. Try signing in instead.');
  }
  const passwordHash = await hashPassword(password);
  const createdAt = new Date().toISOString();
  const { lastId } = run(
    'INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)',
    [name, email, passwordHash, createdAt],
  );
  const user = get('SELECT * FROM users WHERE id = ?', [lastId]);
  setSessionCookie(req, res, signSession(user));
  res.status(201).json({ user: publicUser(user) });
});

api.post('/auth/login', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!EMAIL_RE.test(email) || !password) throw badRequest('Enter your email and password.');
  const user = get('SELECT * FROM users WHERE email = ?', [email]);
  const ok = user ? await verifyPassword(password, user.password_hash) : false;
  if (!ok) throw new HttpError(401, 'Email or password is incorrect.');
  setSessionCookie(req, res, signSession(user));
  res.json({ user: publicUser(user) });
});

api.post('/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

api.get('/auth/me', (req, res) => {
  res.json({ user: publicUser(req.user) });
});

api.post('/auth/forgot', authLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw badRequest('Please enter a valid email address.');
  const user = get('SELECT * FROM users WHERE email = ?', [email]);
  let resetUrl = null;
  if (user) {
    const token = crypto.randomBytes(24).toString('hex');
    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    run('UPDATE users SET reset_token = ?, reset_expires = ? WHERE id = ?', [token, expires, user.id]);
    resetUrl = `/reset-password?token=${token}`;
  }
  res.json({
    ok: true,
    message: 'If that email has an account, a reset link is ready.',
    resetUrl,
    delivery: 'manual',
    note: resetUrl
      ? 'Email delivery is not configured on this deployment, so the secure reset link is shown here. Open it to set a new password.'
      : null,
  });
});

api.post('/auth/reset', authLimiter, async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const password = String(req.body?.password || '');
  if (!token) throw badRequest('This reset link is incomplete.');
  if (password.length < 8) throw badRequest('Password must be at least 8 characters.');
  const user = get('SELECT * FROM users WHERE reset_token = ?', [token]);
  if (!user || !user.reset_expires || new Date(user.reset_expires).getTime() < Date.now()) {
    throw new HttpError(400, 'This reset link has expired. Please request a new one.');
  }
  const passwordHash = await hashPassword(password);
  run('UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires = NULL WHERE id = ?', [passwordHash, user.id]);
  res.json({ ok: true });
});

api.patch('/auth/profile', requireAuth, async (req, res) => {
  const name = req.body?.name != null ? String(req.body.name).trim() : req.user.name;
  const email = req.body?.email != null ? String(req.body.email).trim().toLowerCase() : req.user.email;
  const currentPassword = req.body?.currentPassword ? String(req.body.currentPassword) : '';
  const newPassword = req.body?.newPassword ? String(req.body.newPassword) : '';
  if (name.length < 2 || name.length > 80) throw badRequest('Please enter your name (2–80 characters).');
  if (!EMAIL_RE.test(email)) throw badRequest('Please enter a valid email address.');
  const emailTaken = get('SELECT id FROM users WHERE email = ? AND id != ?', [email, req.user.id]);
  if (emailTaken) throw new HttpError(409, 'That email is already used by another account.');
  if (newPassword && newPassword.length < 8) throw badRequest('New password must be at least 8 characters.');
  if (newPassword || email !== req.user.email) {
    const ok = await verifyPassword(currentPassword, req.user.password_hash);
    if (!ok) throw new HttpError(401, 'Enter your current password to change your email or password.');
  }
  let passwordHash = req.user.password_hash;
  if (newPassword) passwordHash = await hashPassword(newPassword);
  run('UPDATE users SET name = ?, email = ?, password_hash = ? WHERE id = ?', [name, email, passwordHash, req.user.id]);
  res.json({ user: publicUser(get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
});

/* --------------------------------- samples --------------------------------- */

api.get('/samples', (_req, res) => {
  res.json({
    samples: SAMPLES.map((s) => ({
      ...s,
      imageUrl: `/api/samples/${s.id}`,
      thumbUrl: `/api/samples/${s.id}/thumb`,
    })),
  });
});

api.get('/samples/:id/thumb', async (req, res) => {
  const thumb = await getSampleThumb(req.params.id);
  if (!thumb) throw new HttpError(404, 'Sample not found.');
  res.set('Cache-Control', 'public, max-age=86400');
  res.type('image/jpeg').send(thumb);
});

api.get('/samples/:id', async (req, res) => {
  const full = await getSampleBuffer(req.params.id);
  if (!full) throw new HttpError(404, 'Sample not found.');
  res.set('Cache-Control', 'public, max-age=86400');
  res.type('image/jpeg').send(full);
});

/* -------------------------------- generate --------------------------------- */

api.post('/generate', generateLimiter, upload.single('image'), async (req, res) => {
  const url = normalizeUrl(req.body?.url);
  if (!url) throw badRequest('Enter a valid http:// or https:// link with a real domain name.');

  let rawSettings = {};
  if (req.body?.settings) {
    try {
      rawSettings = typeof req.body.settings === 'string' ? JSON.parse(req.body.settings) : req.body.settings;
    } catch {
      throw badRequest('Those design settings could not be read.');
    }
  }
  const settings = normalizeSettings(rawSettings);

  let sourceBuffer = null;
  let sourceExt = 'jpg';
  if (req.file) {
    const meta = await inspectImage(req.file.buffer);
    sourceBuffer = req.file.buffer;
    sourceExt = meta.format === 'jpeg' ? 'jpg' : meta.format;
  } else if (req.body?.sampleId && isSampleId(req.body.sampleId)) {
    sourceBuffer = await getSampleBuffer(req.body.sampleId);
    sourceExt = 'jpg';
  }
  if (!sourceBuffer) throw badRequest('Upload an image or choose one of the sample images.');

  const rendered = await renderHiddenQr({ sourceBuffer, url, settings });
  const id = crypto.randomUUID();
  const imagePath = path.join(IMAGE_DIR, `${id}.png`);
  const sourcePath = path.join(IMAGE_DIR, `${id}-source.${sourceExt}`);
  fs.writeFileSync(imagePath, rendered.buffer);
  fs.writeFileSync(sourcePath, sourceBuffer);

  const createdAt = new Date().toISOString();
  run(
    `INSERT INTO images (id, user_id, url, title, settings, source_path, source_ext, image_path, format, width, height, size_bytes, scannable, decoded_url, attempts, downloads, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      id,
      req.user ? req.user.id : null,
      url,
      hostTitle(url),
      JSON.stringify(rendered.settings),
      sourcePath,
      sourceExt,
      imagePath,
      'png',
      rendered.width,
      rendered.height,
      rendered.buffer.length,
      rendered.scannable ? 1 : 0,
      rendered.decodedUrl || null,
      rendered.attempts,
      createdAt,
    ],
  );

  const row = get('SELECT * FROM images WHERE id = ?', [id]);
  res.status(201).json({
    image: serializeImage(row),
    saved: row.user_id != null,
    scannable: rendered.scannable,
    attempts: rendered.attempts,
    decodedUrl: rendered.decodedUrl,
  });
});

/* ---------------------------------- images --------------------------------- */

api.get('/images/:id/file', (req, res) => {
  const row = imageRowForUser(req.params.id, req.user);
  if (!fs.existsSync(row.image_path)) throw new HttpError(410, 'That image file is no longer available.');
  res.set('Cache-Control', 'private, max-age=300');
  res.type('image/png').sendFile(row.image_path);
});

api.get('/images/:id/source', (req, res) => {
  const row = imageRowForUser(req.params.id, req.user);
  if (!row.source_path || !fs.existsSync(row.source_path)) throw new HttpError(410, 'The original image is no longer available.');
  res.set('Cache-Control', 'private, max-age=300');
  res.type(row.source_ext === 'png' ? 'image/png' : row.source_ext === 'webp' ? 'image/webp' : 'image/jpeg').sendFile(row.source_path);
});

api.get('/images/:id/download', async (req, res) => {
  const row = imageRowForUser(req.params.id, req.user);
  const format = String(req.query.format || 'png').toLowerCase() === 'jpg' ? 'jpg' : 'png';
  const hd = String(req.query.variant || '') === 'hd';

  let filePath = row.image_path;
  let width = row.width;
  if (hd) {
    if (!row.source_path || !fs.existsSync(row.source_path)) {
      throw new HttpError(410, 'The original image is needed for an HD export and is no longer available.');
    }
    const cachePath = path.join(IMAGE_DIR, `${row.id}-hd-${format}.${format}`);
    if (!fs.existsSync(cachePath)) {
      const sourceBuffer = fs.readFileSync(row.source_path);
      const rendered = await renderHiddenQr({
        sourceBuffer,
        url: row.url,
        settings: JSON.parse(row.settings),
        targetWidth: 2400,
      });
      const encoded = format === 'jpg'
        ? await sharp(rendered.buffer).jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toBuffer()
        : rendered.buffer;
      fs.writeFileSync(cachePath, encoded);
      width = rendered.width;
    }
    filePath = cachePath;
  } else if (format === 'jpg') {
    const cachePath = path.join(IMAGE_DIR, `${row.id}-std.jpg`);
    if (!fs.existsSync(cachePath)) {
      const encoded = await sharp(row.image_path).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
      fs.writeFileSync(cachePath, encoded);
    }
    filePath = cachePath;
  }

  run('UPDATE images SET downloads = downloads + 1 WHERE id = ?', [row.id]);
  const slug = hostTitle(row.url).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hidden-qr';
  const filename = `hiddenart-qr-${slug}${hd ? '-hd' : ''}.${format}`;
  res.set('Cache-Control', 'no-store');
  res.download(filePath, filename, { headers: { 'Content-Type': format === 'jpg' ? 'image/jpeg' : 'image/png' } });
});

api.get('/images/:id', (req, res) => {
  const row = imageRowForUser(req.params.id, req.user);
  res.json({ image: serializeImage(row) });
});

api.get('/gallery', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim();
  const sort = String(req.query.sort || 'newest');
  const scannable = String(req.query.scannable || '');
  const from = String(req.query.from || '');
  const to = String(req.query.to || '');
  const clauses = ['user_id = ?'];
  const params = [req.user.id];
  if (q) {
    clauses.push('(url LIKE ? OR title LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }  if (scannable === 'yes') clauses.push('scannable = 1');
  if (scannable === 'no') clauses.push('scannable = 0');
  if (from) {
    clauses.push('created_at >= ?');
    params.push(new Date(from).toISOString());
  }
  if (to) {
    clauses.push('created_at <= ?');
    params.push(new Date(`${to}T23:59:59.999Z`).toISOString());
  }
  const order = sort === 'oldest' ? 'created_at ASC' : sort === 'downloads' ? 'downloads DESC, created_at DESC' : 'created_at DESC';
  const rows = all(`SELECT * FROM images WHERE ${clauses.join(' AND ')} ORDER BY ${order} LIMIT 200`, params);
  res.json({ images: rows.map(serializeImage), total: rows.length });
});

api.delete('/images/:id', requireAuth, (req, res) => {
  const row = get('SELECT * FROM images WHERE id = ?', [req.params.id]);
  if (!row || row.user_id !== req.user.id) throw new HttpError(404, 'That image was not found in your gallery.');
  for (const candidate of [row.image_path, row.source_path, path.join(IMAGE_DIR, `${row.id}-hd-png.png`), path.join(IMAGE_DIR, `${row.id}-hd-jpg.jpg`), path.join(IMAGE_DIR, `${row.id}-std.jpg`)]) {
    if (candidate && fs.existsSync(candidate)) {
      try {
        fs.unlinkSync(candidate);
      } catch {
        /* ignore */
      }
    }
  }
  run('DELETE FROM images WHERE id = ?', [row.id]);
  res.json({ ok: true });
});

/* -------------------------------- dashboard -------------------------------- */

api.get('/dashboard', requireAuth, (req, res) => {
  const uid = req.user.id;
  const stats = get(
    `SELECT COUNT(*) AS total, COALESCE(SUM(downloads), 0) AS downloads, COALESCE(SUM(size_bytes), 0) AS bytes,
            COALESCE(SUM(CASE WHEN scannable = 1 THEN 1 ELSE 0 END), 0) AS verified
     FROM images WHERE user_id = ?`,
    [uid],
  ) || { total: 0, downloads: 0, bytes: 0, verified: 0 };
  const recent = all('SELECT * FROM images WHERE user_id = ? ORDER BY created_at DESC LIMIT 6', [uid]).map(serializeImage);
  const days = [];
  for (let i = 13; i >= 0; i -= 1) {
    const day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const count = get('SELECT COUNT(*) AS c FROM images WHERE user_id = ? AND substr(created_at, 1, 10) = ?', [uid, day]);
    days.push({ day, count: count ? count.c : 0 });
  }
  const topLinks = all(
    'SELECT url, COUNT(*) AS c FROM images WHERE user_id = ? GROUP BY url ORDER BY c DESC LIMIT 5',
    [uid],
  );
  res.json({
    stats: {
      total: stats.total,
      downloads: stats.downloads,
      bytes: stats.bytes,
      verified: stats.verified,
      saved: stats.total,
      scannableRate: stats.total ? Math.round((stats.verified / stats.total) * 100) : 0,
    },
    recent,
    activity: days,
    topLinks,
    user: publicUser(req.user),
  });
});

/* ---------------------------------- scanner -------------------------------- */

api.post('/scan', createLimiter({ windowMs: 60_000, max: 40 }), upload.single('image'), async (req, res) => {
  if (!req.file) throw badRequest('Choose a QR image to scan.');
  await inspectImage(req.file.buffer);
  const result = await scanImageBuffer(req.file.buffer);
  res.json({ found: result.found, data: result.data, url: result.found && /^https?:\/\//i.test(result.data) ? result.data : null });
});

/* ---------------------------------- contact -------------------------------- */

api.post('/contact', contactLimiter, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const message = String(req.body?.message || '').trim();
  if (name.length < 2 || name.length > 80) throw badRequest('Please enter your name (2–80 characters).');
  if (!EMAIL_RE.test(email)) throw badRequest('Please enter a valid email address.');
  if (message.length < 10 || message.length > 4000) throw badRequest('Please write a message between 10 and 4000 characters.');
  run('INSERT INTO messages (name, email, subject, message, created_at) VALUES (?, ?, ?, ?, ?)', [
    name,
    email,
    subject || null,
    message,
    new Date().toISOString(),
  ]);
  res.status(201).json({ ok: true, message: 'Thanks! Your message was received. We usually reply within two business days.' });
});

api.use((_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});
