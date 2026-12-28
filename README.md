<div align="center">

<img src="PREVIEW.png" alt="Rastyar — the extension popup in light and dark themes" width="100%">

English | [فارسی](README.FA.md)

**The Persian text-alignment companion for the web — Chrome & Firefox.**

Persian paragraphs become right-aligned, paragraph by paragraph, on every website — exactly like a word processor's right-align button — while the page's direction, English text, deliberate design, centered layouts and code blocks stay exactly as the designer drew them. The same intelligence runs inside chat bubbles, rich editors, component frameworks' custom elements (Google AI Studio included), iframes, shadow DOM, mic-dictated text, browser-translated pages, and even the print layout. A Persian Google search reads from the right edge — results column flush right, tabs from the right, Persian results right-aligned and English ones left-aligned on the very same page — even when the query itself is Latin (searching "zoomit.ir" still right-anchors the Persian results it returns); a page the browser translates into Persian is treated like a page that was born Persian.

**v5 · 15 offline fonts · Chromium 111+ / Firefox 142+ · ≈1.46 MiB per package**

[![release](https://img.shields.io/github/v/release/Polaris-Void/Rastyar?color=2ea44f)](https://github.com/Polaris-Void/Rastyar/releases)
[![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-2dd4bf?logo=googlechrome&logoColor=white)](#install-chromium)
[![Firefox MV3](https://img.shields.io/badge/Firefox-MV3-ff7139?logo=firefox&logoColor=white)](#install-firefox)
[![offline 100%](https://img.shields.io/badge/offline-100%25-0b7d72)](#privacy--permissions)
[![telemetry](https://img.shields.io/badge/telemetry-none-0b7d72)](#privacy--permissions)
[![fonts](https://img.shields.io/badge/fonts-15%20%C2%B7%20offline-8a6320)](#bundled-fonts)
[![zero dependencies](https://img.shields.io/badge/dependencies-0-2ea44f)](#how-it-works)
[![Apache 2.0 license](https://img.shields.io/badge/license-Apache--2.0-blue)](#license)

**⬇ [Download for Chromium (v5)](https://github.com/Polaris-Void/Rastyar/releases/download/v5/Rastyar-Chromium-Base.zip)** · **⬇ [Download for Firefox (v5)](https://github.com/Polaris-Void/Rastyar/releases/download/v5/Rastyar-Firefox-Base.zip)** · [Install](#install) · [Features](#features) · [Fonts](#bundled-fonts)

</div>

---

"Rastyar" = راست (right) + یار (companion).


## Dark & light

Both themes, side by side — your choice, remembered.

<p align="center"><img src="PREVIEW-THEMES.png" alt="Dark and light themes" width="100%"></p>

## Why not flip the whole page?

Persian text in a left-aligned page hangs from the wrong edge, and mixed Persian/English paragraphs become unreadable. But right-aligning the whole page (flipping `direction`) breaks everything designed for LTR: flex rows reorder, table columns swap, chat bubbles jump to the other side.

<table width="100%">
<thead><tr><th align="left">Approach</th><th align="left">Persian paragraph</th><th align="left">English paragraph</th><th align="left">Layout, menus, chat bubbles</th></tr></thead>
<tbody>
<tr><td align="left">Do nothing</td><td align="left">wrong edge</td><td align="left">fine</td><td align="left">fine</td></tr>
<tr><td align="left">Flip page direction</td><td align="left">fixed</td><td align="left"><strong>scrambled / broken</strong></td><td align="left"><strong>broken</strong></td></tr>
<tr><td align="left"><strong>Rastyar (word-processor model)</strong></td><td align="left">fixed, paragraph by paragraph</td><td align="left"><strong>untouched</strong></td><td align="left"><strong>untouched — not a single box moves</strong></td></tr>
</tbody></table>

## The word-processor model

A word processor keeps two independent attributes on every paragraph: the **writing direction** (the order its letters read in) and the **alignment** (the edge its lines hang from). Rastyar mirrors that separation exactly:

- **Alignment is the only thing the paragraph engine ever writes.** A left-hanging Persian paragraph is re-anchored to the right edge with `text-align: right` — the word processor's right-align button. Deliberate design is preserved: centered paragraphs stay centered, justified paragraphs stay justified (only their final line is re-anchored right), and blocks the site already right-aligned are never touched.
- **The engine never writes direction — on any element, in any circumstance.** Flow direction belongs to the page; flipping it reorders flex rows, table columns and chat bubbles, which is precisely what must never happen. Instead, a paragraph the site did **not** already give an RTL direction carries `unicode-bidi: plaintext`, so the browser reads it by its own first strong letter — the same rule as `dir="auto"` — while the block's layout stays byte-for-byte the site's own. "من از PS4 استفاده می‌کنم." reads in the correct word order. On a page that already flows RTL the paragraph keeps the site's own direction: re-deriving it there could only flip a row that merely opens with a Latin name ("IDM Backup Manager تهیه پشتیبان…") and yank its leading icon across the row — so native RTL pages render pixel-identically with the engine on or off. (The one deliberate exception lives in the separate Google module: Google's homepage and AI Mode views flip the document while the query is Persian — see the FAQ.)
- **Switching off is a perfect restore.** Everything the engine ever wrote (classes, and in rare cases a verified inline style) is taken back instantly and completely by one switch.

## What makes it different

- **Chat bubbles and rich editors are no longer blind.** Modern frameworks wrap every run of text in a span (`<div class="msg"><span>سلام</span></div>`) and rich editors hold prose in nested paragraphs. A deep path detects this "wrapped prose": a container that is itself the paragraph is judged by its full text — AI-chat message bubbles, composer boxes and sent messages align the moment they land.
- **Component-framework prose is no longer invisible.** Angular-style apps ship every paragraph as a custom element and every run of text as an inline one — Google AI Studio renders its markdown exactly that way (`ms-cmark-node` paragraphs around inline text runs). The engine reads the resolved display of unknown tags — inline runs, `display:contents` wrappers — so a custom-element paragraph is judged and aligned exactly like a `<p>`, and text that streams in token by token is re-judged as it grows. Code blocks inside those components stay untouched.
- **Voice-to-text, zero keystrokes.** A field's `.value` is not a DOM attribute: when a script writes it (a mic transcript, autofill, framework state sync) no `input` event fires and no mutation record appears. Rastyar quietly samples the focused field **and every field you touched lately** — clicking the mic button moves focus away, but the prompt box stays watched — and re-judges it the frame the dictated text lands. A framework re-render that swaps the composer node mid-dictation is adopted the same way.
- **Persian wins by presence.** A paragraph whose first strong letter is Persian is right-aligned; a sentence that merely opens with a Latin brand name still qualifies when its Persian letters outnumber the Latin ones. English-only blocks are never touched, and a lone Persian word inside an English sentence is not enough.
- **It wins the cascade war too.** Every applied right-alignment is verified on the next frame; if a site fights back with a higher-specificity `!important`, the verdict escalates to an inline `!important` (the strongest author origin), with the element's own previous inline value stored — switching off restores the page byte-for-byte.
- **Shadow DOM, even late-attached.** Every open shadow root gets its own observer and an embedded copy of the engine's styles; roots born after load are adopted through the focus chain, mutation signals and a self-tuning sweep. Input events cross the shadow boundary via `composedPath()`, so typing inside components is corrected instantly.
- **Google Search, right-anchored for Persian.** The results page reads from the right edge — results column flush right, tab strip and filter chips from the right — while the page's own chrome (logo, search bar, account / Google-apps / share cluster) stays exactly where Google drew it. A Persian query anchors the search box right too; a Latin query with Persian results ("zoomit.ir") anchors the page by the results' own language; non-Persian pages stay completely untouched, and one switch restores the page exactly. Pages Google already serves RTL are a strict no-op.
- **Translation-aware.** When the browser's built-in translator rewrites a page into Persian, that page is treated exactly like a page that was born Persian — paragraphs right-aligned, a Persian Google search mirrored — and reverting to the original language unwinds everything.
- **Two independent axes, each at two levels.** Smart alignment and Persian font each have a global master switch *and* a per-site exception, and never affect each other; the font family itself resolves on two levels too: one global default and one per-site pick.

## Features

- **Paragraph-level alignment engine** — every block is judged by its own text: strong letters vote, digits/punctuation/emoji/diacritics stay neutral, and a letterless block stays exactly as the site drew it.
- **Multi-level switches** — a global key per feature plus a real on/off switch per site. A site's explicit exception survives global toggles and keeps its value from then on.
- **15 bundled Persian fonts** — fully offline `woff2`, Vazirmatn by default, Nastaliq included with calligraphy-friendly line spacing. Every font chip in the popup renders in its own font, and icon fonts and code blocks always keep their own typeface.
- **Fonts at two levels** — the "Default font" tab picks the family for every website; the "Font" tab picks a dedicated family for just this site (the "Default" chip means "inherit the default"). A site's pick stays until you change it yourself.
- **Google Search anchor** *(beta module)* — while the submitted query (or the live search box, while typing) is Persian — or the results themselves are Persian — the SERP is right-anchored: the centered results column re-anchored flush right, the tab strip (All / Images / Videos …) and filter chips re-ordered from the right edge of their strips, the search-bar wrapper sliding toward the right (stopping short of the tools corner, never colliding with it), and the knowledge panel taking the left side — while the page's skeleton (logo, search bar, account / apps / share) stays exactly as drawn, the document itself never flips on a results page, and the paragraph engine keeps Persian right / English left on one page. The search box follows its own query language: a Persian query anchors right, a Latin one keeps Google's drawing. Soft navigations (new query without reload) are followed live; non-Persian pages keep the page as drawn; Google's own RTL pages are never touched.
- **Browser-translation bridge** *(beta module)* — a page translated into Persian by the browser is right-aligned paragraph by paragraph and (on Google Search) mirrored; reverting to the original language strips every mark again. Born-Persian pages never count as translated.
- **Design-safe** — deliberate `center`/`justify` preserved, flex/grid/table containers and inline boxes never re-flowed, `pre`/`code` and code editors skipped, plus `[data-rastyar-ignore]` subtrees.
- **SPA-ready** — a `MutationObserver` batches DOM changes with `requestAnimationFrame` and a 600-blocks-per-frame budget; hidden tabs/modals are parked on an `IntersectionObserver` and fixed the frame they become visible.
- **Every layer of the page** — all iframes (including `about:blank`), open shadow trees, and input events that cross the shadow boundary.
- **Print-aware** — `beforeprint` re-judges the whole document (hidden content included) and the rules are re-asserted inside `@media print`; what you see right-aligned prints right-aligned.
- **Customizable shortcut** — `Alt + R` by default, record any combination in the popup, with an on-page toast. The shortcut toggles both features for the current site (on ⇄ off) — even when the global keys are off — and saves that site's choice.
- **5 alignment animations** — Fade, Blur, Wave, Glitch, Slide — or none. Only user-driven changes animate; the first paint is silent.
- **Glassy Persian popup** — dark/light/auto themes (dark by default), compact enough that every control fits without scrolling, with a live `ON` / `ف` badge on the toolbar icon.
- **Privacy by design** — no analytics, no telemetry, no remote code, no network requests of any kind; fonts load from the extension bundle itself.

## Releases — one project, two packages

The **v5** release on this repository's [Releases](https://github.com/Polaris-Void/Rastyar/releases) page carries **two archives** — one per browser engine, built from the same source tree and behaviorally identical in features:

<table width="100%">
<thead><tr><th align="left">Archive</th><th align="left">For</th><th align="left">How it loads</th><th align="left">Extras</th></tr></thead>
<tbody>
<tr><td align="left"><code>Rastyar-Chromium-Base.zip</code></td><td align="left">Chrome, Edge, Brave, Vivaldi, Opera, Arc…</td><td align="left">extract, then <strong>Load unpacked</strong> the folder containing <code>manifest.json</code></td><td align="left">declares <code>minimum_chrome_version: 111</code></td></tr>
<tr><td align="left"><code>Rastyar-Firefox-Base.zip</code></td><td align="left">Firefox</td><td align="left">extract, then load its <code>manifest.json</code> (see below); for an AMO submission, zip the folder's <em>contents</em> so the manifest sits at the archive root</td><td align="left">AMO-ready: <code>browser_specific_settings.gecko</code> (stable add-on id, Firefox 142+), zero-data-collection declaration</td></tr>
</tbody></table>

Both archives contain the complete extension (engine, Google anchor, translation bridge, popup, 15 offline fonts) plus the Apache-2.0 `LICENSE`, and carry **no version in their names** — the extension itself is version 5.

## Install

<a name="install-chromium"></a>
### Chromium — Chrome, Edge, Brave, Vivaldi, Opera

1. Download **[`Rastyar-Chromium-Base.zip`](https://github.com/Polaris-Void/Rastyar/releases/download/v5/Rastyar-Chromium-Base.zip)** from the [v5 release](https://github.com/Polaris-Void/Rastyar/releases) and extract it.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and pick the extracted folder containing `manifest.json`.

Any up-to-date Chromium-based browser works the same way from its own extensions page (`edge://extensions`, `brave://extensions`, …).

<details>
<summary>From source (the repo itself)</summary>

```bash
git clone https://github.com/Polaris-Void/Rastyar.git
```

Then load the repo's `Rastyar-Chromium-Base` folder (the one with `manifest.json`) via **Load unpacked**. No build, no dependencies.
</details>

<a name="install-firefox"></a>
### Firefox

Until the add-on is listed on [addons.mozilla.org](https://addons.mozilla.org/) (submission planned — see the [roadmap](#roadmap)), load the Firefox archive as a temporary add-on:

1. Download **[`Rastyar-Firefox-Base.zip`](https://github.com/Polaris-Void/Rastyar/releases/download/v5/Rastyar-Firefox-Base.zip)** from the [v5 release](https://github.com/Polaris-Void/Rastyar/releases) and extract it.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select the extracted folder's **`manifest.json`**.

The add-on then runs fully — engine, fonts, anchor, popup — until the browser is restarted; re-loading it afterwards is one click. Once listed on AMO, installing from the store becomes the permanent one-click path (for that submission, re-zip the *contents* of the extracted folder so `manifest.json` sits at the archive root — exactly what AMO expects). Firefox 142 or newer is required (the manifest carries Firefox's built-in zero-data-collection declaration, which needs it; the code itself runs on much older Firefox too).

<details>
<summary>From source (the repo itself)</summary>

```bash
git clone https://github.com/Polaris-Void/Rastyar.git
```

Then load `Rastyar-Firefox-Base/manifest.json` as a temporary add-on, as above. No build, no dependencies.
</details>

## Usage

Click the toolbar icon to open the popup. The top card is a matrix — every feature × every level:

<table width="100%">
<tr><th align="center">Dark theme</th><th align="center">Light theme</th></tr>
<tr>
<td align="center"><img src="POPUP-PREVIEW-DARK.png" alt="Rastyar popup in dark theme" width="100%"></td>
<td align="center"><img src="POPUP-PREVIEW-LIGHT.png" alt="Rastyar popup in light theme" width="100%"></td>
</tr>
</table>

<table width="100%">
<thead><tr><th align="left"></th><th align="left"><strong>Always on</strong> (global)</th><th align="left"><strong>On this site</strong> (this domain)</th></tr></thead>
<tbody>
<tr><td align="left"><strong>Smart right-align</strong></td><td align="left">on/off for every website</td><td align="left">on/off for the current domain only</td></tr>
<tr><td align="left"><strong>Persian font</strong></td><td align="left">on/off for every website</td><td align="left">on/off for the current domain only</td></tr>
</tbody></table>

- The "On this site" switch follows the global key until you touch it. Changing it creates an explicit exception and that site keeps its value from then on.
- Turning a global key off keeps the sites you explicitly enabled on; only the following sites go off.

Fonts live on two levels: the "Font" tab chooses for this site only, and the "Default font" tab chooses the family every site without its own pick inherits. Picking the "Default" chip in the "Font" tab clears the site's dedicated pick.

The decision order, separately per feature: **an explicit site choice wins; otherwise the global key decides.**

The rest of the popup:

<table width="100%">
<thead><tr><th align="left">Control</th><th align="left">What it does</th></tr></thead>
<tbody>
<tr><td align="left"><strong>Font / Default font</strong></td><td align="left">"Font" tab: this site's family (the "Default" chip = inherit the default). "Default font" tab: the family for every website. Every chip previews its own font.</td></tr>
<tr><td align="left"><strong>Alignment animation</strong></td><td align="left">Fade / Blur / Wave / Glitch / Slide / none — the motion seen as blocks are right-aligned.</td></tr>
<tr><td align="left"><strong>Page keyboard shortcut</strong></td><td align="left">Click the box and press a new combination (<code>Escape</code> cancels); "reset" returns to <code>Alt + R</code>.</td></tr>
<tr><td align="left">Theme button (header)</td><td align="left">Cycles dark → light → auto; dark by default.</td></tr>
<tr><td align="left">GitHub button (header)</td><td align="left">Opens the project page on GitHub.</td></tr>
</tbody></table>

`Alt + R` (or your custom combination) toggles both features for the current site (on ⇄ off) — the site's explicit exception is saved — and shows a small toast. Modifier-less shortcuts are ignored while typing.

## How it works

Rastyar operates through complementary, standards-based layers — each paying only for what it needs:

1. **Runs before the first paint.** The content script starts at `document_start`, waits for `<body>`, reads settings, injects the chosen font and applies the corrected alignment — no wrong-alignment flash. Stylesheets that arrive late are compensated by re-judging at `DOMContentLoaded` and `load`.
2. **Detection.** Only strong letters vote. A paragraph whose first strong letter is Persian/Arabic is RTL; a Latin-led sentence qualifies only if its Persian letters outnumber the Latin ones. Letterless and Latin-only blocks are untouched. Digits, punctuation, emoji and Arabic diacritics never vote.
3. **Wrapped prose (the deep path).** Containers and the editable region's root are judged by the text they hold directly, but when they hold none — the common framework pattern — a bounded scan of their full text runs; if it is Persian and the container is a *pure paragraph* (all element children inline), the container itself is right-aligned. Otherwise its children are judged on their own. The same path sees through custom elements: an unknown tag is judged by its resolved display — a custom-element paragraph is treated like a `<p>`, inline custom runs are left to the block that lays out the line, and `display:contents` wrappers are transparent — which is exactly what component frameworks (AI Studio's `ms-cmark-node` markdown among them) need.
4. **Two-phase application.** Every read (`getComputedStyle`) happens before the first write, and classes are applied in one pass — the browser recalculates styles once, not per block.
5. **Safety gates.**
   - `pre`, `code`, `kbd`, `samp`, `var`, code editors (`.CodeMirror`, `.monaco-editor`, `.ace_editor`), SVG, media, buttons and selects are skipped.
   - Flex/grid/table containers and any inline box are never aligned — aligning such boxes could move layout; their inner text is corrected through the text blocks inside them.
   - Only a *pure paragraph* (all element children inline) is marked, so an alignment can never leak into a nested block.
   - Deliberate `center` is preserved; `justify` only gets its last line re-anchored (`text-align-last: right`); a block the site already right-aligned (including `start`/`end` that resolve to the right edge) is never touched.
6. **Live updates.** A `MutationObserver` batches DOM changes with a 600-blocks-per-frame budget so huge SPA re-renders never block painting. Hidden content is parked on an `IntersectionObserver` and fixed the moment it becomes visible.
7. **Typing and dictation fields.** A field's `.value` produces no mutation, so three complementary channels cover it: the composed `input` event in the capture phase (typing, paste and IME — even from inside shadow trees, via `composedPath()`), the field watch (quiet sampling + `selectionchange` over the focused field **and a small recency-ordered set of the fields you touched lately**, so an event-less scripted write — a mic transcript landing while focus sits on the mic button — is caught within one tick), and the mutation path for DOM changes.
8. **Shadow DOM.** Every open shadow root the walker discovers gets a `MutationObserver` and an embedded copy of the engine's styles (the content-script stylesheet cannot cross the shadow boundary). Late roots are adopted through the focus chain, mutation signals and a self-tuning sweep that only spends time on pages that are actually mutating.
9. **Cascade verification & escalation.** Every applied right-alignment is verified with `getComputedStyle` on the next frame; if a higher-specificity `!important` won, the verdict escalates to an inline `!important` and the element's previous inline value is stored in a data attribute — switching off restores everything exactly.
10. **Multi-level state.** Each feature resolves independently: a site's explicit value, else the global key. The content script listens to `chrome.storage.onChanged`, so popup changes apply instantly, without refresh, on every tab and iframe.
11. **Printing.** `beforeprint` runs one final pass over the whole document (hidden content included), and the rules are re-asserted inside `@media print`.
12. **Google Search anchor** *(beta)*. While a submitted query is Persian (the `q=` parameter — or the live box while typing, before submitting) — or the results themselves are Persian, voted by their own text with the same first-strong rule — the results page is re-anchored right WITHOUT ever flipping the document: the centered results column re-anchors flush right (margin-only overrides), the tab strip and filter chips re-order from the right edge of their strips, the search-bar wrapper slides toward the right with a guaranteed gap before the tools corner, and the knowledge panel takes the left side. Google's own skeleton — logo, search bar, the account / Google-apps / share cluster — never moves a pixel, Persian result cards keep their native RTL reading, English cards and prose keep Google's left alignment, and the search box follows its own query language. A soft navigation to a new query re-runs the whole gate live. The homepage and the udm views (AI Mode) keep the classic document flip instead — and a MutationObserver re-asserts it if Google's boot script resets `dir`. The anchor is scoped strictly to bare google.* search pages (`/search`, `/`, `/webhp`) — never mail, drive, maps or other app subdomains, and never any other website. Pages Google already serves RTL are a strict no-op.
13. **Translation bridge** *(beta)*. The browser's built-in translator rewrites the DOM in place — in-place text rewrites and replaced nodes, with no events. A bridge recognizes that burst, measures the page's own text, and treats a page translated into Persian exactly like a Persian page (right-aligned by the paragraph engine, mirrored on Google Search); reverting to the original language unwinds everything. A born-Persian page never counts as translated — DOM markers alone never decide anything.

### Excluding any element

```html
<div data-rastyar-ignore>
  Rastyar never touches this subtree.
</div>
```

Applied classes (for custom CSS): `rastyar-block` (state marker), `rastyar-plain` (per-paragraph first-strong reading, only where the site did not already give the paragraph an RTL direction), `rastyar-align` (right-aligned), `rastyar-last` (final line of justified paragraphs). The Google anchor's markers are `rastyar-g` (+ `rastyar-serp` / `rastyar-gq` variants) on `<html>`.

## Bundled fonts

All fonts ship locally as `woff2` and are served from the extension itself with `font-display: swap` — zero network requests. Most families carry separate Regular/Bold (400/700) files; the three variable families (Nastaliq, Noto Naskh Arabic, Markazi Text) ship one file covering both declared weights, and Vazirmatn adds a Black (900) file for the popup — 28 font files in all. Fallback chain: `Tahoma, 'Segoe UI', system-ui, -apple-system, sans-serif`. Font changes are independent of the alignment switch. All 15 families are released by their authors under the SIL Open Font License 1.1 — the full license texts ship inside the bundle ([`Rastyar-Chromium-Base/fonts/LICENSES.txt`](Rastyar-Chromium-Base/fonts/LICENSES.txt)).

<table width="100%">
<thead><tr><th align="left">Font</th><th align="left">Label</th><th align="left">Font</th><th align="left">Label</th></tr></thead>
<tbody>
<tr><td align="left"><strong>Vazirmatn</strong> (default)</td><td align="left">وزیرمتن</td><td align="left">Gandom</td><td align="left">گندم</td></tr>
<tr><td align="left">Vazir</td><td align="left">وزیر</td><td align="left">Parastoo</td><td align="left">پرستو</td></tr>
<tr><td align="left">Sahel</td><td align="left">ساحل</td><td align="left">Estedad</td><td align="left">استعداد</td></tr>
<tr><td align="left">Samim</td><td align="left">صمیم</td><td align="left">Mikhak</td><td align="left">میخک</td></tr>
<tr><td align="left">Shabnam</td><td align="left">شبنم</td><td align="left"><strong>Noto Nastaliq Urdu</strong></td><td align="left">نستعلیق</td></tr>
<tr><td align="left">Tanha</td><td align="left">تنها</td><td align="left">Noto Naskh Arabic</td><td align="left">نوتو نسخ</td></tr>
<tr><td align="left">IBM Plex Sans Arabic</td><td align="left">پلکس</td><td align="left">Markazi Text</td><td align="left">مرکزی</td></tr>
<tr><td align="left">Amiri</td><td align="left">امیری</td><td align="left"></td><td align="left"></td></tr>
</tbody></table>

Nastaliq is a hand that draws far outside the em box; prose paragraphs automatically get an airier line height so the strokes stay whole, while UI chrome (buttons, nav, form controls) keeps the site's own spacing. Icon fonts (Material Icons, Font Awesome-style classes, …) and code blocks keep their own font by default.

## Project structure

```
Rastyar/
├── Rastyar-Chromium-Base/      ← Chromium build — Load unpacked this folder
│   ├── manifest.json           # MV3 manifest (storage, activeTab, scripting)
│   ├── background.js           # service worker — badge + settings migration
│   ├── content/
│   │   ├── content.js          # alignment engine, detection layers, observers, shortcut
│   │   ├── content.css         # alignment classes, 5 animations, toast, print layer
│   │   ├── google.js           # Google Search right-anchor (beta)
│   │   ├── google.css          # anchor styles (flush-right column, tab rows, box slide)
│   │   └── translate.js        # browser-translation bridge (beta)
│   ├── popup/
│   │   ├── popup.html          # glassy Persian UI (switch matrix)
│   │   ├── popup.css           # themes + per-font chip previews
│   │   ├── popup.js            # multi-level settings logic, shortcut recording
│   │   └── theme-boot.js       # theme applied before first paint
│   ├── shared/
│   │   ├── fonts.js            # shared font catalog (15 families)
│   │   └── settings.js         # shared settings model (global + per-site)
│   ├── fonts/                  # 15 families, 28 .woff2 files — SIL OFL 1.1
│   ├── icons/                  # icon16 / icon48 / icon128
│   └── LICENSE                 # Apache License 2.0
├── Rastyar-Firefox-Base/       ← Firefox build — same tree, three deltas (below)
├── README.md                   ← this file (English)
├── README.FA.md                ← its Persian twin
├── PREVIEW.png                 ← hero image — popup, light & dark
├── POPUP-PREVIEW-DARK.png      ← popup in dark theme
├── POPUP-PREVIEW-LIGHT.png     ← popup in light theme
├── LICENSE                     ← Apache License 2.0
└── SECURITY.md                 ← security policy & legal disclaimer
```

The **Firefox build** is the same tree with three deliberate deltas: `background.scripts` (an event page) instead of `background.service_worker`, an `importScripts()` guard in `background.js`, and `browser_specific_settings.gecko` (id `rastyar@polaris-void.github.io`, Firefox 142+, zero-data-collection declaration). Everything else — engine, modules, popup, fonts — is shared between the two builds.

## Privacy & permissions

Rastyar makes **no network requests** and collects no data. Settings and per-site choices live in `chrome.storage.sync` and stay synced with your signed-in browser profile (a Firefox Account on Firefox).

<table width="100%">
<thead><tr><th align="left">Permission</th><th align="left">Why it's needed</th></tr></thead>
<tbody>
<tr><td align="left"><code>storage</code></td><td align="left">storing settings and the per-site memory</td></tr>
<tr><td align="left"><code>activeTab</code></td><td align="left">talking to the current tab while using the popup</td></tr>
<tr><td align="left"><code>scripting</code></td><td align="left">on-demand injection into tabs opened before install/reload</td></tr>
<tr><td align="left">Content script on <code>&lt;all_urls&gt;</code></td><td align="left">aligning text on every page — everything runs locally</td></tr>
</tbody></table>

Firefox specifics: the Firefox build declares **no host permissions at all** — the content-script match pattern is the only page access, granted at install; and its manifest carries Firefox's built-in **zero-data-collection declaration** (`data_collection_permissions: none`), which also sets the 142 minimum version.

*(The badges at the top of this README are images served by shields.io when you read it on GitHub; the extension itself loads nothing.)*

## Requirements

- **Chromium-based:** Chrome/Edge/Brave/Vivaldi/Opera **111 or newer** (declared in the manifest) — Manifest V3
- **Firefox:** **142 or newer** — Manifest V3 event-page background
- Nothing else — no build, no dependencies, no account

## FAQ

**Does it modify page content or send data?**
No. It only adds/removes classes, in rare cases writes one verified inline style, and creates a local `<style>` for fonts. Nothing ever leaves your browser.

**Does it change the page's direction or move chat bubbles?**
The paragraph engine never does — it only writes `text-align`; `direction` is never written, so no box, flex row, table column or message bubble can ever move. Correct reading order inside the paragraph comes from `unicode-bidi: plaintext` (the same logic as `dir="auto"`). The one deliberate exception is Google's own homepage and AI Mode views, where the Google module flips the document (`dir="rtl"`) **only** while the query is Persian, restoring the original attribute verbatim otherwise. A plain results page never flips at all — it is re-anchored with margins and row order alone, so even there the logo, the search bar and the account/apps/share cluster stay pixel-exact where Google drew them.

**Is mic-dictated text right-aligned automatically too?**
Yes — the focused-field watch sees event-less scripted writes the moment they happen; you never need to type an extra character.

**Why does the popup say a page is unsupported?**
Browser-internal pages (`chrome://`, the Web Store, other extensions' pages) are off-limits to all extensions.

**Does it work on Google AI Studio?**
Yes — AI Studio renders every markdown paragraph as a custom element (`ms-cmark-node`) with inline text runs, which the engine reads by resolved display: Persian paragraphs, headings and list items align right while they stream in, English paragraphs and code blocks stay untouched, and the app's own layout never flips.

**What if I search a Latin term that returns Persian results (zoomit.ir)?**
Exactly the case the anchor handles best: the results' own text votes with the same first-strong rule, so the page right-anchors — results column flush right, tabs from the right — while the Latin query keeps the search box exactly as Google drew it and English result cards stay left-aligned. An English query with English results leaves the page completely untouched.

**And when Chrome's built-in translator turns a page into Persian?**
Translated paragraphs are detected and treated exactly like native Persian — including Google Search, which mirrors while translated — and reverting to the original language unwinds everything.

**Does it work on Firefox?**
Yes — the same feature set ships as a separate Firefox archive in the same release. Load it as a temporary add-on (see [Install](#install-firefox)) until it is listed on AMO; on Firefox, settings sync through your Firefox Account.

**Why does Firefox need version 142?**
Only because of Firefox's built-in zero-data-collection manifest declaration, which that version introduced — it is a privacy statement, not a functional need. The code itself runs on much older Firefox (Manifest V3 APIs, since 109).

**Doesn't it break English pages or code?**
No. English blocks never have their alignment changed; code blocks and editors are skipped, and the font feature protects them by default.

**What happens to per-site choices when I turn a global key off?**
Sites you explicitly enabled stay on. Sites that were merely following go off. For fonts, picking the "Default" chip in the "Font" tab returns the site to the default family.

**How do I exclude a specific element?**
Add `data-rastyar-ignore` to it (see above).

**Does it work on local files?**
Yes — enable **Allow access to file URLs** for Rastyar in `chrome://extensions`.

**Are my per-site choices synced?**
They live in `chrome.storage.sync` and follow your signed-in browser profile (Chrome profile or Firefox Account).

**How do I revert everything?**
Turn the site switch off — every engine class and inline style is taken back instantly and completely, and any element's own inline value returns to its original state. Removing the extension restores every page fully; nothing is ever written to the websites themselves.

## Roadmap

The paragraph engine, the Google Search mirror, translation-awareness and custom-element prose support all ship in the current release, for Chromium and Firefox alike. Nothing is promised beyond it — the honest list of ideas: publishing to the Chrome Web Store and to [addons.mozilla.org](https://addons.mozilla.org/) so both browsers get one-click installs, per-site polish for pages you report, and whatever lands in [Issues](https://github.com/Polaris-Void/Rastyar/issues).

## Security

To report a security vulnerability or unintended behavior, please open a report in the [Issues](https://github.com/Polaris-Void/Rastyar/issues) tab with clear reproduction steps. The full policy and legal disclaimer live in [SECURITY.md](SECURITY.md).

## Acknowledgements

The bundled typefaces belong to their respective authors and ship under the SIL Open Font License 1.1 — the complete license texts, with each family's copyright and source, live in [Rastyar-Chromium-Base/fonts/LICENSES.txt](Rastyar-Chromium-Base/fonts/LICENSES.txt). **Vazirmatn** (the default) is by [Saber Rastikerdar](https://github.com/rastikerdar).

## License

Code and documentation are released under the [Apache License 2.0](LICENSE). The bundled font files are distributed under the SIL Open Font License 1.1 — see [Rastyar-Chromium-Base/fonts/LICENSES.txt](Rastyar-Chromium-Base/fonts/LICENSES.txt).
