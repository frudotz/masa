# R-03 Research Report: UI Framework, Bundle Budget, Routing & PWA PoC

- **Work package:** R-03 (Phase 0 — UI framework and bundle PoC)
- **Date:** 2026-12-28
- **Branch:** `research/R-03-ui`
- **PoC package:** `experiments/r03-ui/`
- **Spec references:** `docs/MASTER_PLAN.md` §3.2, §3.4, §7, §9.1, §10.2
- **Evidence labels:** Every claim below is tagged **MEASURED** (command + environment + sample size), **SOURCED** (official URL + access date), or **ASSUMED**; untested environments are explicitly marked **BLOCKED**.

---

## 1. Executive Summary & Go/No-Go Assessment

**Recommendation: GO with Svelte 5 + Vite 8 + TypeScript 6.0.3 (strict) + History routing + static-shell-only Service Worker.**

- **Bundle headroom (MEASURED):** Initial route JS is **29.80 KiB gzip / 26.76 KiB brotli** (budget `<= 180 KiB` gzip — **16.6%** of budget). Total catalogue + critical shell assets are **33.66 KiB gzip / 30.01 KiB brotli** (budget `<= 350 KiB` — **9.6%** of budget). Lazy turn-based game chunks are **4.29 KiB gzip** (`checkers` JS+CSS) and **2.26 KiB gzip** (`fleet` JS+CSS) against the `<= 150 KiB` gzip budget (**2.9%** and **1.5%** of budget).
- **Framework overhead vs vanilla baseline (MEASURED):** Compared against the framework-free vanilla TypeScript 8×8 board (`2.09 KiB` gzip JS), the full 4-screen Svelte 5 SPA shell (including i18n, router, preferences, SW client, catalogue, lobby, settings, and lazy loader) adds **+27.72 KiB gzip (+24.91 KiB brotli)** initial JS, while adding **0 ms** p50/p95 interaction latency overhead (`16 ms` p50 / `24 ms` p95 Event Timing API under 4× CPU throttling for both Svelte 5 and vanilla).
- **TypeScript + `svelte-check` compatibility finding (MEASURED):** `typescript@7.1.2` (npm `latest` on 2026-12-28) is currently flagged as **experimental** by `svelte-check@4.8.2` and fails out of the box with `SvelteCheckTs7Error` unless `@sveltejs/ts-content-mapper` is added. Pinning **`typescript@6.0.3`** works cleanly with `svelte-check@4.8.2` (**0 errors, 0 warnings**).
- **Routing & capability recommendation:** Use **History API routing** with **Cloudflare Pages SPA fallback (HTTP 200)** as the primary deployment target and a **base-prefixed `404.html` shell copy** for GitHub Pages subpath (`/masa/`) compatibility. **Do not use hash routing** if invite capabilities travel in URL fragments (`#cap=...`), because hash routes occupy the fragment and collide directly with RFC 3986 fragment semantics.
- **Blocked items:** Real physical phones (iOS Safari, Android Chrome), real assistive screen readers (VoiceOver, NVDA, TalkBack), and headless Playwright Firefox on this sandboxed macOS host are **BLOCKED** (details in Section 5).

---

## 2. Environment & Pinned Toolchain

**MEASURED** (`node -v`, `npm -v`, `sw_vers`, `experiments/r03-ui/package.json`):

| Component | Version / Value |
|---|---|
| Host OS | macOS 27.2.1 (`BuildVersion 26B131`, `darwin arm64`) |
| Runtime | Node `v24.24.0`, npm `11.21.3` |
| Framework | `svelte@5.63.0`, `@sveltejs/vite-plugin-svelte@7.4.0`, `vite@8.4.6` |
| Typechecking | `typescript@6.0.3` (strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`), `svelte-check@4.8.2` |
| Testing | `@playwright/test@1.66.1`, `@axe-core/playwright@4.14.1`, `axe-core@4.14.1` |
| Browser binaries | Chromium `161.0.8219.4` (`chromium-1260`), WebKit `27.2` (`webkit-2413`), Firefox `162.0.1` (`firefox-1589` — launch blocked, see §5) |

### TypeScript + `svelte-check` Compatibility Verification (MEASURED)

1. `typescript@7.1.2` + `svelte-check@4.8.2` (`cd experiments/r03-ui && npm run check`): **FAILED** with:
   > `svelte-check: experimental TypeScript 7 support, with TypeScript 7.1.2`  
   > `SvelteCheckTs7Error: No Svelte file is part of the TypeScript program ... and it doesn't have a "contentMappers" entry`
2. `typescript@6.0.3` + `svelte-check@4.8.2` (`cd experiments/r03-ui && npm run check`): **PASSED** — `svelte-check found 0 errors and 0 warnings` (run with `--threshold warning`).
3. **Note on Svelte 5.63 runes deprecations (MEASURED):** `svelte-check@4.8.2` warns on legacy `{@const}` and `class:` directives in runes mode (`const_tag_deprecated`, `class_directive_deprecated`). All templates in `experiments/r03-ui` use direct expressions and array-syntax `class={[...]}` for zero warnings.

---

## 3. Bundle Size Measurements vs §10.2 Budget

**MEASURED** via `cd experiments/r03-ui && npm run build && npm run measure:bundles` (Node `v24.24.0`, `node:zlib` `gzipSync({ level: 9 })` and `brotliCompressSync({ quality: 11 })`, `N=1` deterministic production build of `dist/root-history` and `dist/baseline`).

| Asset / Chunk | Raw (KiB) | Gzip-9 (KiB) | Brotli-11 (KiB) | §10.2 Budget (Gzip) | Status |
|---|---:|---:|---:|---:|---|
| Initial Route JS (Svelte 5 SPA) | 84.54 | **29.80** | **26.76** | `<= 180 KiB` | **PASS** |
| Initial Route CSS (Svelte 5 SPA) | 11.26 | 2.77 | 2.39 | — | INFO |
| Catalogue + Critical Shell Assets (HTML+JS+CSS+manifest+SVG icons) | 98.08 | **33.66** | **30.01** | `<= 350 KiB` | **PASS** |
| Service Worker (`sw.js`, not render-blocking) | 2.26 | 0.92 | 0.75 | — | INFO |
| Lazy Chunk: `checkers` (JS) | 8.31 | 3.35 | 3.01 | `<= 150 KiB` | **PASS** |
| Lazy Chunk: `checkers` (CSS) | 2.99 | 0.94 | 0.74 | — | INFO |
| Lazy Chunk: `checkers` (JS + CSS total) | 11.30 | **4.29** | **3.75** | `<= 150 KiB` | **PASS** |
| Lazy Chunk: `fleet` (JS) | 3.99 | 1.71 | 1.52 | `<= 150 KiB` | **PASS** |
| Lazy Chunk: `fleet` (CSS) | 1.44 | 0.54 | 0.44 | — | INFO |
| Lazy Chunk: `fleet` (JS + CSS total) | 5.43 | **2.26** | **1.96** | `<= 150 KiB` | **PASS** |
| Lazy Chunk: `race-board` (JS + CSS total) | 0.59 | **0.44** | **0.36** | `<= 150 KiB` | **PASS** |
| Vanilla Baseline (JS — same 8×8 board engine) | 5.23 | **2.09** | **1.85** | — | INFO |
| Vanilla Baseline (CSS) | 5.96 | 1.89 | 1.58 | — | INFO |
| Vanilla Baseline (Total Shell) | 11.80 | 4.35 | 3.67 | — | INFO |

**Key bundle takeaways (MEASURED):**
- **Svelte 5 shell overhead vs single-board vanilla baseline:** `+27.72 KiB` gzip (`+24.91 KiB` brotli) for the entire 4-screen SPA runtime, router, i18n, theme store, SW client, and lazy loader.
- **Per-game incremental cost:** Adding a complete interactive 8×8 board module (`checkers`) adds only **4.29 KiB gzip** (`3.75 KiB` brotli), and a second independent 8×8 game (`fleet`) adds **2.26 KiB gzip** (`1.96 KiB` brotli), with zero cross-game imports.
- **External assets:** `0` external font/CSS/JS/image requests (system font stack + inline SVG markers + `0.4 KB` SVG PWA icons).
- **Subpath vs root builds:** `dist/subpath-history` differs by `< 0.05 KiB` gzip (`30.96 kB` Vite gzip vs `30.92 kB` for root) due solely to `/masa/` prefix strings.

---

## 4. Lab Performance Measurements (LCP & Interaction Latency)

**MEASURED (lab numbers — NOT real-device field data)** via `cd experiments/r03-ui && npm run measure:perf`.

### Lab Throttling Profile
- **Browser:** Chromium `161.0.8219.4` (Playwright headless, `darwin arm64`)
- **Viewport:** `390 × 844` CSS px
- **CPU throttling:** `4×` slowdown (`Emulation.setCPUThrottlingRate({ rate: 4 })`)
- **Network throttling (LCP runs):** Slow 4G / Fast 3G profile (`150 ms` RTT, `1.6 Mbps` = `209,715 B/s` down, `750 Kbps` = `96,000 B/s` up, cold cache, SW blocked to measure cold first visit)
- **Sample sizes:** `N = 12` cold contexts per LCP target; `N = 15` trusted CDP clicks (`page.locator(...).click()`) per interaction latency target

### Largest Contentful Paint (LCP, lab, `N = 12`)

| Target | Min (ms) | p50 (ms) | p95 (ms) | Max (ms) | Mean (ms) | §10.2 Target | Status (lab) |
|---|---:|---:|---:|---:|---:|---:|---|
| Svelte 5 Catalogue (`/`) | 820 | **824** | **836** | 836 | 826.33 | `<= 2500 ms` | **PASS (lab)** |
| Svelte 5 Game Table (`/play/checkers`, incl. lazy chunk) | 1032 | **1044** | **1060** | 1060 | 1043.67 | `<= 2500 ms` | **PASS (lab)** |
| Vanilla Baseline 8×8 Board (`/`) | 396 | **396** | **416** | 416 | 401.33 | — | INFO (baseline) |

### Interaction Latency (4× CPU throttling, trusted CDP clicks, `N = 15`)

| Target | Metric | n | Min (ms) | p50 (ms) | p95 (ms) | Max (ms) | Mean (ms) | §10.2 Target | Status (lab) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| Svelte 5 8×8 Board | Event Timing API (`INP` primitive) | 15 | 16.0 | **16.0** | **24.0** | 24.0 | 17.60 | `<= 200 ms` | **PASS (lab)** |
| Svelte 5 8×8 Board | Click-to-paint (`pointerdown` → 2× `rAF`) | 15 | 23.2 | **32.2** | **36.0** | 36.0 | 31.58 | — | INFO |
| Vanilla Baseline Board | Event Timing API (`INP` primitive) | 14 | 16.0 | **16.0** | **24.0** | 24.0 | 16.57 | `<= 200 ms` | **PASS (lab)** |
| Vanilla Baseline Board | Click-to-paint (`pointerdown` → 2× `rAF`) | 15 | 24.1 | **32.4** | **37.7** | 37.7 | 32.13 | — | INFO |

**Takeaway:** Under 4× CPU throttling, Svelte 5's fine-grained reactivity matches the framework-free vanilla board (`16 ms` p50 / `24 ms` p95 Event Timing; `32.2 ms` vs `32.4 ms` p50 click-to-paint). Note that cold-start LCP on the Svelte board (`1044 ms` p50) reflects one extra sequential network round-trip on the `150 ms` RTT link to fetch the lazy `checkers` chunk after the entry bundle executes; for Catalogue (`/`) LCP is `824 ms` p50.

---

## 5. Verification Matrix (PASS / FAIL / BLOCKED)

Commands:
- `cd experiments/r03-ui && npm run check` (PASS)
- `cd experiments/r03-ui && npm run build` (PASS)
- `cd experiments/r03-ui && npx playwright test --project=chromium --project=webkit` (10/10 PASS)
- `cd experiments/r03-ui && npx playwright test --project=firefox` (BLOCKED at browser launch)

| Area / Check | Chromium `161` | WebKit `27.2` | Firefox `162` | Real Devices / AT | Notes & Measured Evidence |
|---|---|---|---|---|---|
| 4 screens (Catalogue, Mock Lobby, Game Table, Settings), dark/light/AMOLED themes, EN+TR, reduced motion | **PASS** | **PASS** | **BLOCKED** | **BLOCKED** | Zero external requests verified (`0` non-local URLs). `--motion-duration` resolves to `0s`/`0ms`. |
| Manifest-driven catalogue + unsupported modes hidden | **PASS** | **PASS** | **BLOCKED** | — | `fleet` omits hotseat button; `race-board` omits bot button. |
| Lazy chunk splitting (initial `/` fetches 0 game chunks) | **PASS** | **PASS** | **BLOCKED** | — | Verified via Playwright network log: `checkers` fetched only on `/play/checkers`; `fleet` fetched only on `/play/fleet`. |
| Responsive zero horizontal overflow (`320`, `390`, `768`, `1440` px × EN & TR × 4 screens) | **PASS** | **PASS** | **BLOCKED** | **BLOCKED** | `scrollWidth <= innerWidth` across all 32 viewport×locale×screen combinations per browser. |
| axe-core scan (`@axe-core/playwright@4.14.1`) across 4 screens × 3 themes + vanilla baseline | **PASS** | **PASS** | **BLOCKED** | — | `0` violations across dark, light, and AMOLED themes after moving coordinate labels out of `<button>`. |
| 8×8 board keyboard roving tabindex (`Arrow*`, `Home`/`End`, `Enter`/`Space`, `Escape`) | **PASS** | **PASS** | **BLOCKED** | **BLOCKED** | Exactly 1 square with `tabindex="0"` and 63 with `tabindex="-1"` verified. |
| 8×8 board touch/tap select → move + cancel + live region + non-color markers | **PASS** | **PASS** | **BLOCKED** | **BLOCKED** | Disc vs diamond piece shapes, dashed-ring valid move markers, `aria-live="polite"` announcements verified. |
| 8×8 board square cell size (`>= 44 px` where width permits) | **PASS** | **PASS** | **BLOCKED** | **BLOCKED** | **MEASURED** (exact 1:1 squares in both browsers): **320 px → `37.75 × 37.75 px`**; **390 px → `45.50 × 45.50 px`** (`>= 44`); **768 px → `59.75 × 59.75 px`**; **1440 px → `59.75 × 59.75 px`**. |
| Routing: `root-history` on SPA fallback (HTTP 200) | **PASS** | **PASS** | **BLOCKED** | — | Deep link, reload, `#cap=` consumed & stripped from address bar, asset paths HTTP 200. |
| Routing: `root-history` on GitHub Pages (`404.html`, HTTP 404) | **PASS** | **PASS** | **BLOCKED** | — | Deep link returns HTTP 404 with SPA shell; app boots, `#cap=` consumed & stripped, reload & assets work. |
| Routing: `subpath-history` (`/masa/`) on SPA fallback (200) & GH Pages (404) | **PASS** | **PASS** | **BLOCKED** | — | Both server modes pass deep link, refresh, `#cap=` strip, and `/masa/assets/*` resolution. |
| Routing: `root-hash` & `subpath-hash` (`/masa/`) on GH Pages (200) | **PASS** | **PASS** | **BLOCKED** | — | Works with `#/room/Z9Q4?cap=...` and `#/room/M4P8#cap=...`, but exhibits fragment conflict (see §7). |
| Service Worker: static shell cache only (lazy chunks excluded) | **PASS** | **PASS** | **BLOCKED** | **BLOCKED** | Cache Storage inspected: contains shell only (`index.html`, entry JS/CSS, manifest, icons); zero `checkers`/`fleet` chunks cached. |
| Service Worker: API paths (`/v1/rooms`, `/api/ping`) never cached | **PASS** | **PASS** | **BLOCKED** | — | Online fetches return monotonic `seq: 1, 2, 3`; 0 API keys in Cache Storage; offline `/v1/rooms` rejects. |
| Service Worker: offline start + no forced reload + on-demand update (`r03-v1` → `r03-v2`) | **PASS** | **PASS** | **BLOCKED** | **BLOCKED** | Offline reload renders catalogue + offline banner; `r03-v2` pauses in `waiting` without reloading active session; clicking "Update now" activates `r03-v2`. |
| **Real phones** (iOS Safari, Android Chrome: touch ergonomics, safe areas, PWA backgrounding, iOS SW quirks) | — | — | — | **BLOCKED** | No physical iOS/Android hardware accessible in this environment. Playwright WebKit is **not** real iOS Safari evidence. |
| **Real screen readers** (VoiceOver, NVDA, TalkBack) | — | — | — | **BLOCKED** | Automated axe-core + DOM assertions do not substitute for manual screen-reader verification. |
| **Playwright Firefox (`firefox-1589`, v162.0.1)** | — | — | **BLOCKED** | — | Binary exits immediately on launch with `Could not find profile folder.` (`ProfilesDatastoreService.sys.mjs` `NS_ERROR_FAILURE`) under macOS 27.2.1 sandboxed execution; must be verified in un-sandboxed CI (Linux/macOS runner). |

---

## 6. Visual Review & Defects Found and Fixed

During Playwright screenshot inspection and axe-core auditing, **three real defects** were caught and fixed before final sign-off:

1. **Non-square empty middle rows on the 8×8 board (caught via screenshot review + bounding-box measurement):** Initial CSS set `grid-template-columns: repeat(8, minmax(0, 1fr))` and `aspect-ratio: 1 / 1` without `grid-template-rows: repeat(8, minmax(0, 1fr))`. Empty rows 4 and 5 collapsed vertically while occupied rows stretched to `37.75 × 45.11 px` at 320 px (`59.75 × 71.41 px` at 1440 px). Adding `grid-template-rows: repeat(8, minmax(0, 1fr))` and `overflow: hidden` fixed all 64 cells to exact 1:1 squares across Chromium and WebKit.
2. **axe-core WCAG 2.5.3 `label-content-name-mismatch` violation (caught by axe-core 4.14):** Placing `<span aria-hidden="true">8</span>` coordinate labels inside `<button aria-label="A8, empty">` triggered `label-content-name-mismatch`. Moving rank (`8`–`1`) and file (`A`–`H`) labels into a `pointer-events: none` `aria-hidden="true"` sibling overlay inside `.board-frame` resolved all axe violations (`0` across all screens and themes) without reducing the 320 px / 390 px cell width.
3. **Clipped Turkish placeholder at 320 px (caught via `catalogue-tr-320.png` inspection):** `"Oda kodu (örn. K7M2)"` clipped inside the narrow join input beside `"Odayı aç"`. Shortening the placeholder to `"K7M2"` eliminated truncation.

### Curated Screenshots (`docs/research/assets/r03/`)

- Desktop dark anthracite catalogue (1440 px): `docs/research/assets/r03/catalogue-1440.png`
- Mobile Turkish catalogue (320 px, zero overflow): `docs/research/assets/r03/catalogue-tr-320.png`
- Mobile mock room lobby (390 px): `docs/research/assets/r03/lobby-390.png`
- Mobile 8×8 board with selection & non-color dashed valid-move markers (390 px, `45.5 × 45.5 px` cells): `docs/research/assets/r03/game-selected-390.png`
- Desktop light theme 8×8 board (1440 px): `docs/research/assets/r03/game-light-1440.png`

---

## 7. Routing & Fragment-Capability Analysis and Recommendation

### The Conflict Between Hash Routing and Fragment Capabilities

Section 4.2 of `docs/MASTER_PLAN.md` requires invite links to carry high-entropy capabilities in the URL fragment (so browsers never transmit them to CDN/server access logs or `Referer` headers) and strip them from the address bar immediately after reading:

- **With History routing:** `https://app.example/room/Z9Q4#cap=<token>` (or `https://user.github.io/masa/room/Z9Q4#cap=<token>`).
  - The path (`/room/Z9Q4`) and the fragment (`#cap=<token>`) are orthogonal per RFC 3986 (**SOURCED:** https://datatracker.ietf.org/doc/html/rfc3986#section-3.5, accessed 2026-12-28).
  - Stripping the capability is a single atomic `history.replaceState(state, '', pathname + search)`, leaving a clean route URL with zero risk of corrupting the route or leaking `cap` into server requests.
- **With Hash routing:** `https://user.github.io/masa/#/room/Z9Q4`.
  - The `#` fragment is **already occupied by the client-side route**.
  - Carrying a capability requires inventing a non-standard encoding inside the hash — either a pseudo-query (`#/room/Z9Q4?cap=<token>`) or a double-hash (`#/room/Z9Q4#cap=<token>`).
  - Both workarounds create real engineering and security pitfalls:
    1. Standard `new URL(href).hash` and `URLSearchParams` cannot parse `#/room/Z9Q4?cap=...` directly; every link generator, router, and share-sheet normalizer must implement custom parsing.
    2. Some mobile chat apps and link previewers truncate or percent-encode a second `#` (`#cap=...`), breaking invite links on share (**ASSUMED** — real messaging apps not tested in R-03).
    3. Naive route state or analytics/error reporters that serialize `location.hash` as the "current screen" can inadvertently log the capability token before stripping.
    4. Anchor navigation (`#main-content` skip link!) conflicts with hash routing because clicking `<a href="#main-content">` mutates `location.hash` and triggers `hashchange`, accidentally navigating the SPA to a `404` route unless intercepted!

### Static Hosting Trade-off: Cloudflare Pages vs GitHub Pages

| Aspect | Cloudflare Pages (SPA fallback, HTTP 200) | GitHub Pages (`404.html` shell copy, HTTP 404) | GitHub Pages (Hash routing, HTTP 200) |
|---|---|---|---|
| Deep link HTTP status | `200 OK` (**SOURCED:** https://developers.cloudflare.com/pages/configuration/serving-pages/, accessed 2026-12-28) | `404 Not Found` (serves `404.html` body; **SOURCED:** https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-custom-404-page-for-your-github-pages-site, accessed 2026-12-28) | `200 OK` |
| Fragment `#cap=...` compatibility | Clean, native RFC 3986 fragment | Clean, native RFC 3986 fragment (no redirect needed when `404.html` is a copy of `index.html` with base-prefixed assets) | **Conflicts** with `#/route` and `#main-content` skip links |
| Custom security headers (CSP, `Referrer-Policy`) | Supported via `_headers` (**SOURCED:** https://developers.cloudflare.com/pages/configuration/headers/, accessed 2026-12-28) | Not supported (meta CSP only, cannot set `frame-ancestors` or `X-Content-Type-Options`) | Not supported |
| Subpath (`/masa/`) asset paths | Works via Vite `base` | Works via Vite `base` (verified in Playwright) | Works via Vite `base` |

### Recommendation

1. **Adopt History API routing everywhere**, with `base` parameterized at build time (`/` for Cloudflare Pages root, `/masa/` for GitHub project Pages).
2. **Primary production host: Cloudflare Pages** (clean HTTP 200 SPA fallback + full security response headers `_headers`).
3. **GitHub Pages fallback: emit `404.html` as a direct copy of the built `index.html`** (all `<script>`, `<link>`, manifest, and icon URLs prefixed with Vite `base`). Do **not** use a redirect-script `404.html` that moves paths into query parameters, as that adds a round-trip and risks leaking fragments. Accept the HTTP 404 status on uncached GitHub Pages deep links as an acceptable fallback-only quirk (private room links should not be crawler-indexed anyway).

---

## 8. PWA & Service Worker Recommendation

1. **Static shell cache only in `install`:** Precache only `index.html`, entry JS/CSS, `manifest.webmanifest`, and SVG icons. Do **not** precache lazy game chunks during `install` (preserves fast initial install and keeps unused game bundles out of storage).
2. **Never auto-call `skipWaiting()`:** New SW versions wait in `waiting` state while a match is active. Present a quiet, non-blocking "Update ready" prompt (in header/lobby/settings) that sends `{ type: 'SKIP_WAITING' }` and reloads **only on explicit user action**.
3. **Strict API bypass:** The `fetch` handler returns immediately (network-only, no cache read/write) for all non-GET requests, cross-origin requests, and any `/v1/*`, `/api/*`, or `/health` path. Never cache tokens, tickets, TURN credentials, room rosters, or private game state.
4. **Honest offline UX:** When `navigator.onLine === false`, display a clear status strip explaining that the cached shell is active and online rooms are unavailable. If a user tries to open an uncached lazy game module offline, show an explicit error rather than hanging. (In Phase 1, optional on-demand offline caching for explicitly launched local-playable games can be evaluated separately.)
5. **Documented iOS/Safari limitation (SOURCED):** Safari/WebKit suspends backgrounded PWA tabs and WebRTC connections and can evict script-writable storage under storage pressure; never promise uninterrupted background online sessions on iOS (**SOURCED:** https://webkit.org/blog/14403/updates-to-storage-policy/, accessed 2026-12-28).

---

## 9. Open Risks for Phase 1

1. **320 px 8×8 board touch target constraint (MEASURED):** On a 320 CSS px viewport, an 8-column grid mathematically cannot exceed `40 px` per square (`37.75 × 37.75 px` measured with 8 px horizontal padding and 1 px border). At `>= 390 px` cells reach `45.50 × 45.50 px` (`>= 44 px`). Mitigation already proven in R-03: tap-to-select + tap-to-move with explicit cancel prevents mis-tap moves, and Phase 1 can optionally evaluate horizontal scroll/zoom only for denser boards (`> 8` columns such as Okey racks or Mahjong tables).
2. **Playwright Firefox blocked in local sandbox (MEASURED):** Firefox `162.0.1` (`firefox-1589`) failed to launch on macOS 27.2.1 inside the agent sandbox. Phase 1 CI (`P-01`) must run Chromium, Firefox, and WebKit on un-sandboxed Linux runners so Firefox is continuously verified.
3. **Real-device & screen-reader verification gap (BLOCKED):** Touch ergonomics (iOS Safari rubber-band overscroll, dynamic viewport height with soft keyboard, Android Chrome address bar collapse) and VoiceOver/NVDA/TalkBack live-region verbosity remain unverified until `Q-01` / Phase 1 real-device QA.
4. **TypeScript 7 migration watch:** `typescript@7.1.2` is now npm `latest`, but `svelte-check@4.8.2` treats TS 7 as experimental and requires `@sveltejs/ts-content-mapper`. Phase 1 (`P-01`) should pin `typescript@6.0.3` until `svelte-check` declares TS 7 support stable.
5. **Skip-link interaction on hash builds:** If hash routing is ever revisited, `<a href="#main-content">` would overwrite `location.hash`; sticking to History routing avoids this conflict entirely.
