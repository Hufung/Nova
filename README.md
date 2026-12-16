# Nova

A local-first block workspace — Notion-style editor, in three flavours: **Web** (Vercel), **Windows** (Electron portable .exe), **Android** (signed APK).

> **Scope, honestly:** Nova implements the Notion *core* — nested pages, block editor, to-dos, headings, quotes, code, callouts, slash menu, search, favorites, Markdown import/export, and offline persistence. It does **not** replicate Notion's cloud sync, real-time collaboration, AI, permissions/SSO, or its proprietary backend. Everything here is local and open.

## Live demo

**https://nova-hufung.vercel.app** (live, anonymous access, installable PWA)

## Downloads

| Platform | Artifact | Notes |
|---|---|---|
| Web | live URL above | Installable PWA (offline via service worker) |
| Windows x64 | `Nova-Windows-v3.0.0-x64.zip` (release asset) | Unzip → run `Nova.exe`. Portable, no installer. |
| Android | `Nova-v3.0.0.apk` (release asset) | Signed, minSdk 24, 77 MB (bundles Vosk model). Sideload with `pm install`. |

## v3.2 — UI/UX polish

- **Undo for deletions**: deleting a page or a block raises a toast with an Undo button (6 s window),
  restoring the previous workspace snapshot; toasts are `role="status" aria-live="polite"` and longer
  lived when they carry an action.
- **Search rebuilt**: result rows now show the page icon (previously the raw icon key, e.g. "sparkles",
  leaked into the heading), query matching is highlighted with `<mark>`, the input autofocuses, ↑/↓
  move the selection, Enter opens it, and opening a block result jumps to the block, scrolls it into
  view and flashes it. Result count shown.
- **Keyboard shortcuts dialog**: `?` opens it (also in the page ⋯ menu) — Ctrl/⌘K, Ctrl+Shift+R,
  Enter, Tab, Shift+Tab, /, ? and Esc.
- **Accessibility**: every icon button now has an accessible name (0 unnamed buttons in a full DOM
  audit), `aria-current` on active nav/tree items, `aria-pressed` on toggle buttons, `<main>` landmark
  on the content column, keyboard-reachable sidebar tree rows, and `:focus-visible` rings.
- **Save state**: the topbar shows Saving… → Saved (or Not saved when storage fails) instead of a
  static label; document title follows the open page (`<page> — Nova`).
- **Home & sidebar**: page count + New page button in Home, keyboard-operable cards, clearer sidebar
  section copy (FAVORITES / PAGES) with a helpful empty state.
- Skip-link styling so "Skip to workspace" is hidden until focused.

## v3.1 — model UX

- **Qwen3 model ladder** instead of one tier: **Lite 0.6B** (1.4 GB VRAM), **Fast 1.7B** (2.0 GB),
  **Balanced 4B** (3.4 GB, default), **Best 8B** (5.6 GB). Each chip shows its VRAM need; the
  choice persists in localStorage.
- **Real model-load progress**: WebLLM init progress is parsed into a 0–100% bar (AI Studio and
  the result dialog) instead of a toast per progress line. `Load now` warms the model up front;
  failures show a `Try again` action and fall back to offline rules.
- **AI Studio results** can be inserted straight into the page as a new block (previously AI
  Studio results were copy-only), and the dialog labels the engine (`Qwen3 4B · GPU` vs
  `offline rules`), plus an amber note when GPU generation failed and rules were used.
- **Dictation now finishes on its own**: the worker stops after ~1.5 s of silence (or 20 s max),
  transcribes and returns — the previous code waited for a `stop` message nothing ever sent.
- Generation timeout is cleared on settle; ai-core tests cover the model ladder and the
  loading → ready → run → switch-model state machine (11 tests).

## v3.0 — Rust/WASM core + Qwen3-4B

- **The model core is now Rust** (`rust-core/`, ~1,400 lines) compiled to `wasm32-unknown-unknown`
  and shipped as `nova_core.wasm` (199 KB, embedded as base64 in `core-wasm.js` so it loads
  over `file://` in Electron and Android WebView).
- **What lives in Rust**: pages, nested blocks (add/update/remove/move/indent), Markdown
  encode + decode, rich-text runs (`plainText`, `runFromBlock`, `setRunFormat`, `mergeRuns`),
  search, breadcrumbs, page cascade delete, storage sanitising, tables, and the markdown
  shortcuts. ABI: `nova_call(ptr, len)` with a JSON envelope `{m, a}` → `{ok, v}`.
- **What stays in JS** (`web/core.js`, ~250 lines): JSON marshal across the wasm boundary,
  object-identity reconciliation so React keeps references, and the per-keystroke page clone
  (`editPage`) — a wasm round-trip costs ~0.4 ms per edit through serde whereas the JS deep
  copy is ~0.014 ms.
- **Build**: `web/build-wasm.sh` (cargo + base64 embed). Requires `rustup target add
  wasm32-unknown-unknown`.
- **AI model is now Qwen3-4B** (`Qwen3-4B-q4f16_1-MLC`, ~3.4 GB VRAM, WebGPU): the previous
  three Qwen2.5 tiers (0.5B/1.5B/3B) are replaced by a single Qwen3 4B tier in `ai-engine.js`,
  `ai-worker-entry.js` and the AI Studio copy.
- Tests: core 6, stability 9, perf (15×), pressure 10, markdown 5, richtext 6, ai-core 9 — all
  pass against the Rust core. Browser-verified: the app boots, `NovaCore.createInitial()`
  returns the seed page over the wasm boundary.


## v2.0 — local AI writing (no server, no API key)

- **AI Studio** in the sidebar: pick a local Qwen model, paste text, and run **Continue / Summarise / Rewrite / Fix grammar / Dictate**. Every result lands in a preview with **Insert / Replace / Copy / Retry** — nothing is written without your approval.
- **Three Qwen tiers** via WebLLM (WebGPU): `Qwen2.5-0.5B-Instruct` (~945 MB VRAM, fast), `Qwen2.5-1.5B-Instruct` (~1.63 GB, default), `Qwen2.5-3B-Instruct` (~2.5 GB, power). The chosen tier persists in localStorage. Weights download from HuggingFace once, then run locally.
- **Offline fallback**: no WebGPU? Grammar, summary, and continue still work instantly via pure rule-based logic (`web/ai-core.js`), a JS port of MathKey's on-device `Grammar.java`. The UI shows which engine produced each result.
- **Dictation**: Android app bundles Vosk (`libvosk.so` + 40 MB model, 21 asset files) for fully offline speech-to-text via the `NovaAndroid` JS bridge. Desktop/Chrome uses Whisper-tiny through Transformers.js in the worker.
- **Performance**: WebLLM + Whisper live only in the lazy Web Worker (`ai-worker.js`, 6.7 MB); the main app bundle stays at 451 KB.
- Math-aware grammar: single-letter variables (`x`, `v`, `u`) and equations are preserved.
- Tests: core 6, stability 9, perf, pressure 10, markdown 5, richtext 6, ai-core 9 — all pass. Browser-verified AI Studio, Qwen chips, offline grammar path and preview; WebGPU inference needs a manual GPU-device check.

## v1.9 — read-only document view

- **Read mode**: topbar `Read` / `Edit` toggle (or `Ctrl/Cmd+Shift+R`). Renders the page as a clean, book-like document: large title, typographic headings, styled paragraphs with inline formatting, to-do lists, bullets, callouts, blockquotes, code blocks, dividers, image figures, bookmark cards, and proper tables.
- **Zero editing surface** in read mode: no contenteditable elements, no insert bar, no block handles — verified in the browser (edit mode 13 contenteditable → read mode 0).
- Reading controls: serif/sans font toggle, small/medium/large text size, word count, and an `Edit` button to return.
- Breadcrumbs now use SVG icons too (no raw emoji).

## v1.8 — all SVG, zero emoji

- Every visible icon is now inline SVG: page icons (19-icon picker), sidebar tree, favourites, insert bar, format bar, links, bookmarks, breadcrumbs, export, settings, theme, drag handles — 58 SVG elements in the app shell, **zero emoji characters** in rendered text.
- Legacy workspaces with emoji page icons still render: old emoji values map to the nearest SVG icon on load.
- Markdown export/import markers changed from `💡`/`🔗` to plain `[!]` / `[@ title](url)` so exported files stay emoji-free and round-trip correctly.
- Landing page icons and the SEO title/meta are SVG/text only. Unused legacy `app.js` removed from all shipped bundles.

## v1.7 — no-Markdown UI, inline formatting, PDF export

- **Visible Insert bar** above the page: 11 labelled buttons (Text, Heading, To-do, Bullet, Quote, Code, Table, Image, Web link, Link text, Divider) — adding rich blocks needs zero Markdown knowledge. Browser-verified: Table button inserts a real editable 2×2 table.
- **Inline formatting toolbar** appears when you select text: bold, italic, underline, strikethrough, 4 text colours, 3 highlight colours, and link. Implemented with pure selection offsets + `Core.setRunFormat` (no `document.execCommand`, so it works in Brave/Chrome/Safari and headless engines). Runs persist in `block.meta.inline`, render back to styled HTML, and survive clone/sanitize. Browser-verified: selecting 6 chars + Bold produces `[{t:'A loca',b:true},…]` and `<b>A loca</b>`.
- **PDF export** (`Export · PDF` in sidebar and the ⋯ menu): jsPDF + autoTable bundled offline (`pdf-vendor.js`, 833 KB). Exports the current page with headings, to-dos, quotes, and real Markdown tables to A4 PDF. Browser-verified: generated a real 3,165-byte PDF arraybuffer.
- Markdown guide now explains the button-based workflow first; shortcuts remain optional.
- PDF note: the bundled jsPDF standard fonts are Latin-only, so CJK/emoji characters are stripped from the PDF text (the on-screen app and Markdown export keep them). Adding a CJK font would require bundling a ~10 MB TTF.

## v1.6 — Markdown guide, tables, images, URLs, links

- **Markdown input shortcuts** — typing `# `, `## `, `### `, `- `, `[] `, `1. `, `> `, three backticks, `---` at the start of a text block converts it to the matching block instantly. Pure `Core.markdownShortcut()` with 5 unit tests.
- **Editable table block** (`/table`) — 2×2 grid, click any cell to edit, `＋ row` / `＋ column` to grow; exports to standard Markdown table syntax and imports back with cell values intact.
- **Image block** (`/image`) — paste an image URL, embedded with live preview.
- **Web bookmark block** (`/url`) — editable title + URL with an open-in-new-tab button; exports to `[🔗 title](url)`.
- **Inline link block** (`/link`) — label + URL fields with open button; exports to `[label](url)`.
- **Markdown guide view** (sidebar, labelled `M↓`) — 16-row cheat sheet covering every shortcut plus the new blocks, with tips for table/image/link.
- `[text](url)` and `![](url)` in imported Markdown become link/image blocks.

## v1.5 — mobile text-overlap fix (Brave screenshot)

Root causes and fixes:
- **contentEditable children rewritten by React on every keystroke** reset the caret and duplicated lines on mobile browsers. Blocks are now uncontrolled: text is written via a ref effect only while the element is unfocused, and `onInput` guards against echo writes. Verified in-browser: after two edits + reload, `"edited twice"` appears exactly once and the four blocks keep their sequential order.
- **Mobile block handle was `position:absolute; left:0`** over the text. On touch it is now a real flex column (`position:static`, fixed 30px width) so content flows beside it; desktop keeps the hover/focus gutter.
- **`100vh` with mobile browser chrome** → `100dvh` with a `100vh` fallback; added `min-height:0` on the scroll container and `gap` on the block list to prevent flex collapse/reflow glitches.
- Viewport meta (`width=device-width, initial-scale=1`) was already present; retained.
- Pressure suite added (`tests/pressure.test.js`): 50,407 blocks / 500 pages — 10/10 pass; 100k uids, 50k-block search/export/import all far under limits.

## v1.4 — mobile layout & UX fixes

From a mobile screenshot audit: removed the stray `0` rendered by `kids.length && …` in the sidebar tree; block controls now live in a proper left gutter (hover/focus on desktop, single ⋮ dropdown on touch) instead of overlapping text; closed mobile drawer slides fully off-canvas and only casts a shadow when open; header/breadcrumb/page actions now switch with the active view (no more `Getting Started / Saved ☆` on Home/Search/Quick Capture); `⌘K` hint hidden on touch devices; Inbox replaced by a working Quick Capture view; Home dates read “Edited today / Edited yesterday / Edited Dec 6, 2026”; Search shows recent pages before typing; Export labelled “Export · Markdown”; first-run respects `prefers-color-scheme: dark`.

## v1.3 — SEO landing, SSG, social metadata, non-JS fallback

- `/` is now a **static, fully-readable landing page** (7.5 KB of real HTML: headings, feature list, download links, JSON-LD `SoftwareApplication`, Open Graph / Twitter cards, canonical URL). No JavaScript required to understand what Nova is — fixes FCP and crawler/link-preview blindness.
- The interactive workspace moved to `/app`, with a `<noscript>` explanation, `role="application"` landmark, skip link, and its own description/canonical.
- Added `sitemap.xml`, `robots.txt`, a generated 1200×630 `og-image.png`, and PWA icons (192/512).
- `public/` is Vercel's served root; `.vercelignore` keeps source/build inputs out of the upload. Shell builds (Android/Windows) use `app/shell.html` with relative asset paths for `file://`.

## v1.2 — stability, efficiency, logic

- **`editPage` immutable store update** — typing/editing clones only the active page; other pages keep object identity. Benchmark: 2,000 edits on a 40-page × 30-block workspace went from **175 ms → 27 ms (6.5× faster)** (`tests/perf.test.js`).
- **`sanitizeState` on boot** — corrupt or outdated localStorage is validated/repaired instead of crashing the app; verified in-browser by injecting `{pages:"CORRUPT"}` and reloading (clean boot, no crash).
- **`ensurePage`** — empty workspaces and dangling `activeId` are repaired automatically.
- **Markdown round-trip fixed** — checked to-dos, nested children, callout, multi-line code, image and divider now survive export→import (`tests/stability.test.js`, 9 tests).
- **Unique IDs** — monotonic counter added to `uid()` to eliminate collisions in tight creation loops (20,000 IDs verified unique).

## v1.1 — Radix UI redesign

The UI is rebuilt with **Radix Themes** (`@radix-ui/themes` 3.3.0 + React 19), bundled as a classic script (`radix-app.js` 410 KB + `radix-theme.css` 685 KB) so it still works offline and under `file://` in Electron and Android WebView — no ESM, no CDN, no network. New affordances: Radix Button/IconButton/Tooltip/DropdownMenu/Dialog/AlertDialog/Tabs/Switch/ScrollArea/Card/Badge/Kbd, a themed slash command palette with live filtering, icon picker dialog, to-dos with checkboxes, and a redesigned sidebar/Home/Search/Settings.

## Features

- **Block editor** — 13 block types (text, H1–H3, to-do, bullet, numbered, quote, code, divider, toggle/callout, image, table). `Enter` new block, `Tab`/`Shift+Tab` nest/outdent, `↑/↓` at line start reorder, `Backspace` on empty deletes.
- **Slash menu** — type `/` at the start of a block for a searchable-type command palette (arrow keys + Enter).
- **Nested pages** — unlimited depth, breadcrumbs, favorites, sub-page creation from the tree.
- **Search** — `⌘K` / `Ctrl+K` across every page title and block text, with jump-to-block.
- **Home grid**, **Settings** (light/dark theme), **Markdown import/export**.
- **Offline first** — localStorage persistence, service-worker cache, no account, no telemetry.

## Repo layout

```
web/        static app (index.html, style.css, core.js [pure model], app.js [UI], sw.js)
tests/      node unit tests for the pure model
android/    WebView shell (Java) + build.sh (aapt + d8 + apksigner toolchain)
win/app/    Electron main process + package.json (portable packaging)
```

## Build & test

```bash
# model unit tests (no browser needed)
node tests/core.test.js          # 6 pass / 0 fail

# web: any static server, e.g.
python3 -m http.server 8777 --directory web

# android (needs the host's aapt/d8/keystore paths configured in android/build.sh)
cd android && ./build.sh          # -> deliver/Nova-v1.0.apk

# windows portable
# unzip electron win32-x64 release into a folder; copy win/app/* into resources/app/
# and web/* into resources/app/web/; rename electron.exe -> Nova.exe
```

## Architecture

`web/core.js` is a DOM-free state model (pages, blocks, traversal, search, Markdown codec) exported both as a browser global (`NovaCore`) and a CommonJS module, so the exact same logic runs in node tests, the browser, the Electron window, and the Android WebView. The three shells differ only in how they load `web/index.html`.

## Honest gaps (vs. real Notion)

Cloud sync / multi-device, real-time collaboration, database views beyond a table block, AI, comments/mentions, granular permissions, SSO, native mobile UI, and the public API are **not implemented**. Data stays on the device where it was written.

## Licence

Own project, MIT. Built for hufung.
