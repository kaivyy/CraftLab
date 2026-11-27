# Deploying CraftLab to Vercel

CraftLab builds as a static single-page WebGL engineering application (`dist/`) powered by Vite, React, Three.js, Web Workers, and client-side IndexedDB persistence. Zero backend server is required at runtime.

---

## 1. Quick Deployment Options

### Option A: Git Integration (Recommended)

1. Push the repository to GitHub, GitLab, or Bitbucket.
2. Import the repository inside the [Vercel Dashboard](https://vercel.com/new).
3. Keep the detected configuration (automatically read from [`vercel.json`](../../vercel.json)):
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Node.js Version:** `22.x` (configured via `"engines": { "node": ">=22.12.0" }` in [`package.json`](../../package.json))
4. Click **Deploy**.

### Option B: Vercel CLI

```bash
npm i -g vercel
vercel
# For production rollout:
vercel --prod
```

---

## 2. Included Vercel Configuration

[`vercel.json`](../../vercel.json) is preconfigured for production SPA routing and 3D CAD asset delivery:

- **SPA Fallback Rewrite:** Routes application URLs to `/index.html` while keeping `/assets/*`, `/models/*`, `/favicon.ico`, and `/robots.txt` served directly so missing binary CAD files return real `404` responses rather than HTML.
- **Immutable Bundle Caching:** `/assets/*` bundles receive `Cache-Control: public, max-age=31536000, immutable`.
- **3D Model Delivery Headers:**
  - `/models/*.glb` served with `Content-Type: model/gltf-binary` and SWR caching (`max-age=86400, stale-while-revalidate=604800`).
  - `/models/*.stl` served with `Content-Type: model/stl` and SWR caching.
- **Security Headers:** Applies `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: strict-origin-when-cross-origin`.

[`package.json`](../../package.json) declares `"engines": { "node": ">=22.12.0" }` to match Vite and Vitest Node runtime requirements on Vercel builders, and [`.vercelignore`](../../.vercelignore) excludes E2E specs, screenshots, Playwright artifacts, and local graph indexes from deployment uploads.

---

## 3. Verifying Production Parity Locally

Before pushing a release, verify the exact build that Vercel executes:

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npx vite preview --host 127.0.0.1 --port 4173
```

Open `http://127.0.0.1:4173` and verify that WebGL viewports, GLB/STL assets under `public/models/`, and Web Worker simulations load with zero 404 or console errors.
