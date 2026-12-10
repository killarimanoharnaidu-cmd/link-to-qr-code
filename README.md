# HiddenArt QR

Turn any photo into artwork that secretly carries a working QR code. Enter a URL, upload (or pick) an image,
tune the blend, generate — then download a PNG/JPG/HD file that a phone camera can scan back to the link.

## Stack

- **Server** — Express 5, Sharp (image pipeline), `qrcode` (encoding), `jsQR` (verification and scanning)
- **Client** — React 19 + Vite 8, hand-written CSS design system with dark/light themes
- **Storage** — SQLite via `sql.js` (WASM, no native build) for users/images/messages, image files under `data/images`
- **Auth** — bcrypt password hashes, JWT sessions in signed http-only cookies, rate limiting on sensitive routes

## How the hidden QR works

1. `qrcode` encodes the destination URL into a module matrix at the chosen error-correction level.
2. The photo is cropped, resized, and adjusted for contrast/brightness.
3. Each module samples the mean colour of the pixels it covers and is painted with a slight tint of the
   QR colour, so the pattern inherits the photo's palette instead of stamping black squares on top.
4. A contrast guard measures dark/light module separation and strengthens the blend when it is too low.
5. The result is decoded again with `jsQR`; weak renders are re-rendered with progressively stronger contrast,
   and the response reports whether the image actually decoded.

Invisibility is never promised: every generated image reports its verified scan status in the UI.

## Scripts

```bash
npm install
npm run build     # build the client into dist/
npm start         # serve API + built client on 0.0.0.0:$PORT (default 3000)
npm run dev:client  # Vite dev server on :5173 proxying /api to :3000
npm test          # end-to-end smoke test (boots the server, decodes real downloads)
```

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | no | HTTP port, default `3000` |
| `DATA_DIR` | no | Directory for the SQLite file and images, default `./data` |
| `JWT_SECRET` | no | Session signing secret; a random one is generated into `DATA_DIR` when unset |

## API

`POST /api/generate` (multipart: `url`, `image` **or** `sampleId`, `settings` JSON) ·
`GET /api/images/:id/{file,source,download}` (`?format=png|jpg`, `?variant=hd`) ·
`GET /api/gallery`, `DELETE /api/images/:id` · `GET /api/dashboard` · `POST /api/scan` ·
`POST /api/auth/{register,login,logout,forgot,reset}`, `PATCH /api/auth/profile` · `POST /api/contact`
