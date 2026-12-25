# ny2027-gift

A 45-second personalized New Year 2027 animated show, built with Vite + React 19 + TypeScript.

## Editing guests

Edit `guests.private.json` with the guest data, then run:

```
npm run guests
```

This regenerates `src/guests.generated.json` (committed, encrypted). Aliases are normalized: accents stripped, lowercase. Names can be Arabic.

Do not commit `guests.private.json` — it is gitignored.

## Running locally

```
npm install
npm run dev
```

The dev server runs at `http://localhost:5173`. Web Crypto requires HTTPS or localhost; `localhost` is exempt so local development works without a certificate.

## Deploying to Vercel

Connect the repository to Vercel via the dashboard, or deploy from the CLI:

```
npx vercel
```

No environment variables are needed. The guest data is bundled at build time (encrypted).

## Phone testing

Open the Vercel preview URL on your phone. Do not use an IP address (`http://192.168.x.x`) — the browser will block Web Crypto on plain HTTP. `localhost` is not reachable from a phone.

## Build verification

After building, confirm no plaintext guest data is in the output:

```
npm run build
grep -r "yourGuestName" dist/
```

Expected: zero matches. If any appear, the encryption pipeline in `scripts/build-guests.ts` should be investigated.
