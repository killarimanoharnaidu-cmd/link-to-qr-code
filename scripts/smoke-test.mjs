/**
 * End-to-end smoke test for HiddenArt QR.
 * Boots the real server on a temp data dir, then exercises the real workflows:
 * guest + user generation, decoding the downloaded file, gallery, dashboard,
 * scanner, contact, and the whole auth lifecycle.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import jsQR from 'jsqr';

const PORT = Number(process.env.TEST_PORT || 4319);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hiddenart-test-'));
const TARGET_URL = 'https://example.com/hiddenart?ref=smoke-test&n=1';

let cookie = '';
let failures = 0;

function assert(condition, label, detail) {
  if (condition) {
    console.log(`  ok   ${label}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function storeCookie(response) {
  const raw = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie')].filter(Boolean);
  for (const entry of raw) {
    const match = /^([^=]+=[^;]*)/.exec(entry);
    if (match && !/^[^=]+=;/.test(match[1])) cookie = match[1];
  }
}

async function call(route, { method = 'GET', body, form, raw = false } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${BASE}${route}`, { method, headers, body: payload, redirect: 'manual' });
  storeCookie(response);
  if (raw) return response;
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, json, text, headers: response.headers };
}

async function decodeBuffer(buffer) {
  const { data, info } = await sharp(buffer)
    .resize(1200, 1200, { fit: 'inside' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const result = jsQR(new Uint8ClampedArray(data), info.width, info.height, {
    inversionAttempts: 'attemptBoth',
  });
  return result?.data || null;
}

async function waitForServer(timeoutMs = 40000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return;
    } catch {
      /* keep waiting */
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('Server did not become ready in time');
}

const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR, NODE_ENV: 'production' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const serverLog = [];
server.stdout.on('data', (chunk) => serverLog.push(String(chunk)));
server.stderr.on('data', (chunk) => serverLog.push(String(chunk)));

function cleanup(code) {
  try {
    server.kill('SIGTERM');
  } catch {
    /* ignore */
  }
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  if (code) console.error(serverLog.join(''));
  process.exit(code);
}

try {
  await waitForServer();
  console.log('\nHiddenArt QR end-to-end check');

  /* ------------------------------ guest flow ------------------------------ */
  const samples = await call('/api/samples');
  assert(samples.status === 200 && samples.json.samples.length >= 4, 'sample artwork listed');

  const guestForm = new FormData();
  guestForm.set('url', TARGET_URL);
  guestForm.set('sampleId', 'aurora');
  guestForm.set('settings', JSON.stringify({ blend: 'balanced', size: 34, errorCorrection: 'H' }));
  const guest = await call('/api/generate', { method: 'POST', form: guestForm });
  assert(guest.status === 201, 'guest can generate without an account', guest.text?.slice(0, 160));
  assert(guest.json?.image?.url === TARGET_URL, 'generated image stores the exact URL');
  assert(guest.json?.scannable === true, 'server decoded the rendered QR', JSON.stringify(guest.json?.attempts));
  assert(guest.json?.decodedUrl === TARGET_URL, 'decoded payload matches the URL', guest.json?.decodedUrl);
  assert(guest.json?.saved === false, 'guest result is not saved to a gallery');

  const guestPng = await call(`/api/images/${guest.json.image.id}/download?format=png`, { raw: true });
  const guestPngBuffer = Buffer.from(await guestPng.arrayBuffer());
  assert(guestPng.status === 200 && guestPngBuffer.length > 5000, 'PNG download returns image bytes');
  assert(await decodeBuffer(guestPngBuffer) === TARGET_URL, 'downloaded PNG decodes to the URL');

  const guestJpg = await call(`/api/images/${guest.json.image.id}/download?format=jpg`, { raw: true });
  const guestJpgBuffer = Buffer.from(await guestJpg.arrayBuffer());
  assert(guestJpg.status === 200 && guestJpgBuffer.subarray(0, 2).toString('hex') === 'ffd8', 'JPG download is a JPEG');
  assert(await decodeBuffer(guestJpgBuffer) === TARGET_URL, 'downloaded JPG decodes to the URL');

  const hd = await call(`/api/images/${guest.json.image.id}/download?format=png&variant=hd`, { raw: true });
  const hdMeta = await sharp(Buffer.from(await hd.arrayBuffer())).metadata();
  assert(hd.status === 200 && hdMeta.width >= 2000, 'HD export is high resolution', `${hdMeta.width}px`);

  const badUrl = new FormData();
  badUrl.set('url', 'javascript:alert(1)');
  badUrl.set('sampleId', 'aurora');
  const rejected = await call('/api/generate', { method: 'POST', form: badUrl });
  assert(rejected.status === 400, 'unsafe URL scheme is rejected', rejected.text?.slice(0, 120));

  /* ------------------------------- account ------------------------------- */
  const email = `smoke${Date.now()}@example.com`;
  const registered = await call('/api/auth/register', {
    method: 'POST',
    body: { name: 'Smoke Tester', email, password: 'initialPass123' },
  });
  assert(registered.status === 201 && registered.json.user.email === email, 'registration signs the user in');
  assert(!('passwordHash' in registered.json.user) && !('password_hash' in registered.json.user), 'no password hash leaked');

  const userForm = new FormData();
  userForm.set('url', 'https://hiddenart.example.org/gallery/demo');
  userForm.set('sampleId', 'dunes');
  userForm.set('settings', JSON.stringify({ blend: 'soft', size: 30, errorCorrection: 'M', opacity: 0.9 }));
  const created = await call('/api/generate', { method: 'POST', form: userForm });
  assert(created.status === 201 && created.json.saved === true, 'signed-in generation is saved', created.text?.slice(0, 160));
  assert(created.json.scannable === true, 'soft blend still verified scannable', JSON.stringify(created.json.attempts));

  const uploadForm = new FormData();
  const uploadPng = await sharp({
    create: { width: 1000, height: 750, channels: 3, background: { r: 34, g: 120, b: 160 } },
  })
    .composite([
      {
        input: Buffer.from(
          '<svg width="1000" height="750"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8b500"/><stop offset="1" stop-color="#5b2be0"/></linearGradient></defs><rect width="1000" height="750" fill="url(#g)"/><circle cx="300" cy="250" r="180" fill="#ffffff" opacity="0.55"/></svg>',
        ),
        top: 0,
        left: 0,
      },
    ])
    .png()
    .toBuffer();
  uploadForm.set('url', 'https://upload.example.net/photo');
  uploadForm.set('image', new Blob([uploadPng], { type: 'image/png' }), 'art.png');
  uploadForm.set('settings', JSON.stringify({ blend: 'bold', size: 32, errorCorrection: 'H' }));
  const uploaded = await call('/api/generate', { method: 'POST', form: uploadForm });
  assert(uploaded.status === 201 && uploaded.json.scannable === true, 'uploaded PNG generates a scannable image', uploaded.text?.slice(0, 160));
  assert(uploaded.json.decodedUrl === 'https://upload.example.net/photo', 'uploaded flow encodes the exact URL');

  const gallery = await call('/api/gallery');
  assert(gallery.status === 200 && gallery.json.images.length === 2, 'gallery lists only this user images', String(gallery.json?.images?.length));
  const search = await call('/api/gallery?q=hiddenart.example.org');
  assert(
    search.json.images.length === 1 && search.json.images[0].id === created.json.image.id,
    'gallery search filters by destination URL',
    JSON.stringify(search.json?.images?.map((image) => image.url)),
  );
  const noMatch = await call('/api/gallery?q=does-not-exist-anywhere');
  assert(noMatch.json.images.length === 0, 'gallery search excludes non-matching links');

  const dashboard = await call('/api/dashboard');
  assert(dashboard.status === 200 && dashboard.json.stats.total === 2, 'dashboard counts generated images');
  assert(dashboard.json.stats.downloads >= 0, 'dashboard exposes download totals');

  const scanForm = new FormData();
  scanForm.set('image', new Blob([guestPngBuffer], { type: 'image/png' }), 'scan.png');
  const scanned = await call('/api/scan', { method: 'POST', form: scanForm });
  assert(scanned.status === 200 && scanned.json.found === true, 'scanner decodes an uploaded image');
  assert(scanned.json.url === TARGET_URL, 'scanner reports the destination URL', scanned.json.url);

  const contact = await call('/api/contact', {
    method: 'POST',
    body: { name: 'Smoke Tester', email, message: 'Automated smoke test message.' },
  });
  assert(contact.status === 201, 'contact form stores a message');

  const removed = await call(`/api/images/${created.json.image.id}`, { method: 'DELETE' });
  assert(removed.status === 200, 'gallery delete works');
  const afterDelete = await call('/api/gallery');
  assert(afterDelete.json.images.length === 1, 'deleted image leaves the gallery');

  /* -------------------------------- auth lifecycle -------------------------------- */
  await call('/api/auth/logout', { method: 'POST' });
  const anonymous = await call('/api/auth/me');
  assert(anonymous.json.user === null, 'logout clears the session');

  const guard = await call('/api/gallery');
  assert(guard.status === 401, 'gallery is protected for guests');

  const wrong = await call('/api/auth/login', { method: 'POST', body: { email, password: 'wrongPassword1' } });
  assert(wrong.status === 401, 'wrong password is rejected');

  const login = await call('/api/auth/login', { method: 'POST', body: { email, password: 'initialPass123' } });
  assert(login.status === 200 && login.json.user.email === email, 'login succeeds with correct password');

  const forgot = await call('/api/auth/forgot', { method: 'POST', body: { email } });
  assert(forgot.status === 200 && typeof forgot.json.resetUrl === 'string', 'forgot password issues a reset link');

  const resetToken = new URL(`http://x${forgot.json.resetUrl}`).searchParams.get('token');
  const reset = await call('/api/auth/reset', { method: 'POST', body: { token: resetToken, password: 'brandNewPass456' } });
  assert(reset.status === 200, 'password reset succeeds', reset.text?.slice(0, 120));
  const reused = await call('/api/auth/reset', { method: 'POST', body: { token: resetToken, password: 'anotherPass789' } });
  assert(reused.status === 400, 'reset token cannot be reused');

  await call('/api/auth/logout', { method: 'POST' });
  const oldPassword = await call('/api/auth/login', { method: 'POST', body: { email, password: 'initialPass123' } });
  assert(oldPassword.status === 401, 'old password stops working after reset');
  const newPassword = await call('/api/auth/login', { method: 'POST', body: { email, password: 'brandNewPass456' } });
  assert(newPassword.status === 200, 'new password works after reset');

  const profile = await call('/api/auth/profile', { method: 'PATCH', body: { name: 'Renamed Tester' } });
  assert(profile.status === 200 && profile.json.user.name === 'Renamed Tester', 'profile update persists');

  const root = await fetch(`${BASE}/`);
  assert(
    root.status === 200 && (await root.text()).includes('<div id="root">'),
    'root route serves the built client',
    `status ${root.status}`,
  );

  const spa = await fetch(`${BASE}/create`);
  assert(spa.status === 200 && (await spa.text()).includes('<div id="root">'), 'SPA routes are served for deep links');

  const health = await call('/api/health');
  assert(health.status === 200 && health.json.status === 'ok', 'health endpoint responds');
} catch (error) {
  failures += 1;
  console.error('  FAIL unexpected error —', error.message);
} finally {
  if (failures) {
    console.error(`\n${failures} check(s) failed.\n`);
    cleanup(1);
  } else {
    console.log('\nAll HiddenArt QR checks passed.\n');
    cleanup(0);
  }
}
