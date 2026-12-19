<div align="center">

<img src="preview.png" alt="Rastyar — the extension popup in dark and light themes" width="100%">

**The Persian text-alignment companion for the web — Chrome & Firefox.**

Persian paragraphs become right-aligned, paragraph by paragraph, on every website — exactly like a word processor's right-align button — while the page's direction, English text, deliberate design, centered layouts and code blocks stay exactly as the designer drew them. The same intelligence runs inside chat bubbles, rich editors, component frameworks' custom elements (Google AI Studio included), iframes, shadow DOM, mic-dictated text, browser-translated pages, and even the print layout. A Persian Google search reads from the right edge — results column flush right, tabs from the right, Persian results right-aligned and English ones left-aligned on the very same page — even when the query itself is Latin (searching "zoomit.ir" still right-anchors the Persian results it returns); a page the browser translates into Persian is treated like a page that was born Persian.

[![release](https://img.shields.io/github/v/release/Polaris-Void/Rastyar?color=2ea44f)](https://github.com/Polaris-Void/Rastyar/releases)
[![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-2dd4bf?logo=googlechrome&logoColor=white)](#install-chromium)
[![Firefox MV3](https://img.shields.io/badge/Firefox-MV3-ff7139?logo=firefox&logoColor=white)](#install-firefox)
[![telemetry](https://img.shields.io/badge/telemetry-none-0b7d72)](#privacy--permissions)
[![fonts](https://img.shields.io/badge/fonts-15%20%C2%B7%20offline-8a6320)](#bundled-fonts)

English | [فارسی](README.FA.md)

</div>

---

"Rastyar" = راست (right) + یار (companion).

## Why not flip the whole page?

Persian text in a left-aligned page hangs from the wrong edge, and mixed Persian/English paragraphs become unreadable. But right-aligning the whole page (flipping `direction`) breaks everything designed for LTR: flex rows reorder, table columns swap, chat bubbles jump to the other side.

| Approach | Persian paragraph | English paragraph | Layout, menus, chat bubbles |
| :--- | :--- | :--- | :--- |
| Do nothing | wrong edge | fine | fine |
| Flip page direction | fixed | **scrambled / broken** | **broken** |
| **Rastyar (word-processor model)** | fixed, paragraph by paragraph | **untouched** | **untouched — not a single box moves** |

## The word-processor model

A word processor keeps two independent attributes on every paragraph: the **writing direction** (the order its letters read in) and the **alignment** (the edge its lines hang from). Rastyar mirrors that separation exactly:

- **Alignment is the only thing the engine ever writes.** A left-hanging Persian paragraph is re-anchored to the right edge with `text-align: right` — the word processor's right-align button. Deliberate design is preserved: centered paragraphs stay centered, justified paragraphs stay justified (only their final line is re-anchored right), and blocks the site already right-aligned are never touched.
- **Direction is never written — on any element, in any circumstance.** Flow direction belongs to the page; flipping it reorders flex rows, table columns and chat bubbles, which is precisely what must never happen. Instead, a paragraph the site did **not** already give an RTL direction carries `unicode-bidi: plaintext`, so the browser reads it by its own first strong letter — the same rule as `dir="auto"` — while the block's layout stays byte-for-byte the site's own. "من از PS4 استفاده می‌کنم." reads in the correct word order. On a page that already flows RTL the paragraph keeps the site's own direction: re-deriving it there could only flip a row that merely opens with a Latin name ("IDM Backup Manager تهیه پشتیبان…") and yank its leading icon across the row — so native RTL pages render pixel-identically with the engine on or off.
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
- **Google Search anchor** — while the submitted query (or the live search box, while typing) is Persian — or the results themselves are Persian — the SERP is right-anchored: the centered results column re-anchored flush right, the tab strip (All / Images / Videos …) and filter chips re-ordered from the right edge of their strips, the search-bar wrapper sliding toward the right (stopping short of the tools corner, never colliding with it), and the knowledge panel taking the left side — while the page's skeleton (logo, search bar, account / apps / share) stays exactly as drawn, the document itself never flips, and the paragraph engine keeps Persian right / English left on one page. The search box follows its own query language: a Persian query anchors right, a Latin one keeps Google's drawing. Soft navigations (new query without reload) are followed live; non-Persian pages keep the page as drawn; Google's own RTL pages are never touched.
- **Browser-translation bridge** — a page translated into Persian by the browser is right-aligned paragraph by paragraph and (on Google Search) mirrored; reverting to the original language strips every mark again. Born-Persian pages never count as translated.
- **Design-safe** — deliberate `center`/`justify` preserved, flex/grid/table containers and inline boxes never re-flowed, `pre`/`code` and code editors skipped, plus `[data-rastyar-ignore]` subtrees.
- **SPA-ready** — a `MutationObserver` batches DOM changes with `requestAnimationFrame` and a 600-blocks-per-frame budget; hidden tabs/modals are parked on an `IntersectionObserver` and fixed the frame they become visible.
- **Every layer of the page** — all iframes (including `about:blank`), open shadow trees, and input events that cross the shadow boundary.
- **Print-aware** — `beforeprint` re-judges the whole document (hidden content included) and the rules are re-asserted inside `@media print`; what you see right-aligned prints right-aligned.
- **Customizable shortcut** — `Alt + R` by default, record any combination in the popup, with an on-page toast. The shortcut toggles both features for the current site (on ← off ← on) — even when the global keys are off — and saves that site's choice.
- **5 alignment animations** — Fade, Blur, Wave, Glitch, Slide — or none. Only user-driven changes animate; the first paint is silent.
- **Glassy Persian popup** — 400×555, dark/light/auto themes, compact enough that every control fits without scrolling, with a live `ON` / `ف` badge on the toolbar icon.
- **Privacy by design** — no analytics, no telemetry, no remote code, no network requests of any kind; fonts load from the extension bundle itself.

## Releases — one project, two packages

Rastyar ships as **two separate release archives** on this repository's [Releases](https://github.com/Polaris-Void/Rastyar/releases) page — one per browser engine, built from the same source tree and behaviorally identical in features:

| Archive | For | Layout inside the archive | Extras |
| :--- | :--- | :--- | :--- |
| `RASTYAR-CHROMIUM-BASE.zip` | Chrome, Edge, Brave, Vivaldi, Opera, Arc… | one root folder, `RASTYAR-CHROMIUM-BASE/` — extract, then **Load unpacked** that folder | declares `minimum_chrome_version: 111` |
| `RASTYAR-FIREFOX-BASE.zip` | Firefox & Firefox for Android | one root folder, `RASTYAR-FIREFOX-BASE/` — extract, then load its `manifest.json` (see below); for an AMO submission, zip the folder's *contents* so the manifest sits at the archive root | AMO-ready: `browser_specific_settings.gecko` (stable add-on id, Firefox 142+), zero-data-collection declaration |

Both archives contain the complete extension (engine, Google anchor, translation bridge, popup, 15 offline fonts) plus the Apache-2.0 `LICENSE`, and carry **no version in their names** — the extension itself is version 5. The Chromium archive passed its full automated end-to-end suite in a real browser against the shipped artifact — including the 82-check Google SERP run (anchor geometry, tools-cluster pinning, mixed-language results, soft navigation, AI Mode, own-RTL no-op) — and the Firefox archive passes **`web-ext lint` with 0 errors, 0 notices, 0 warnings**.

## Install

<a name="install-chromium"></a>
### Chromium — Chrome, Edge, Brave, Vivaldi, Opera

1. Download **`RASTYAR-CHROMIUM-BASE.zip`** from the Chromium release on the [releases](https://github.com/Polaris-Void/Rastyar/releases) page and extract it.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and pick the extracted **`RASTYAR-CHROMIUM-BASE`** folder — the one containing `manifest.json`.

Any up-to-date Chromium-based browser works the same way from its own extensions page (`edge://extensions`, `brave://extensions`, …).

<details>
<summary>From source (the repo itself)</summary>

```bash
git clone https://github.com/Polaris-Void/Rastyar.git
```

Then load the repo's `Rastyar` folder (the one with `manifest.json`) via **Load unpacked**. No build, no dependencies.
</details>

<a name="install-firefox"></a>
### Firefox — Firefox for desktop & Android

Until the add-on is listed on [addons.mozilla.org](https://addons.mozilla.org/) (submission planned — see the [roadmap](#roadmap)), load the Firefox archive as a temporary add-on:

1. Download **`RASTYAR-FIREFOX-BASE.zip`** from the Firefox release on the [releases](https://github.com/Polaris-Void/Rastyar/releases) page and extract it.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select the extracted folder's **`manifest.json`** (`RASTYAR-FIREFOX-BASE/manifest.json`).

The add-on then runs fully — engine, fonts, anchor, popup — until the browser is restarted; re-loading it afterwards is one click. Once listed on AMO, installing from the store becomes the permanent one-click path (for that submission, re-zip the *contents* of the extracted folder so `manifest.json` sits at the archive root — exactly what AMO expects). Firefox 142 or newer is required (the manifest carries Firefox's built-in zero-data-collection declaration, which needs it; the code itself runs on much older Firefox too).

## Usage

Click the toolbar icon to open the popup. The top card is a matrix — every feature × every level:

| Dark theme | Light theme |
| :---: | :---: |
| ![Rastyar popup in dark theme](popup-preview-dark.png) | ![Rastyar popup in light theme](popup-preview-light.png) |

| | **Always on** (global) | **On this site** (this domain) |
| :--- | :--- | :--- |
| **Smart right-align** | on/off for every website | on/off for the current domain only |
| **Persian font** | on/off for every website | on/off for the current domain only |

- The "On this site" switch follows the global key until you touch it. Changing it creates an explicit exception and that site keeps its value from then on.
- Turning a global key off keeps the sites you explicitly enabled on; only the following sites go off.

Fonts live on two levels: the "Font" tab chooses for this site only, and the "Default font" tab chooses the family every site without its own pick inherits. Picking the "Default" chip in the "Font" tab clears the site's dedicated pick.

The decision order, separately per feature:

**explicit site choice ← global key ← off**

The rest of the popup:

| Control | What it does |
| :--- | :--- |
| **Font / Default font** | "Font" tab: this site's family (the "Default" chip = inherit the default). "Default font" tab: the family for every website. Every chip previews its own font. |
| **Alignment animation** | Fade / Blur / Wave / Glitch / Slide / none — the motion seen as blocks are right-aligned. |
| **Page keyboard shortcut** | Click the box and press a new combination (`Escape` cancels); "reset" returns to `Alt + R`. |
| Theme button (header) | Cycles dark → light → auto; dark by default. |
| GitHub button (header) | Opens the project page on GitHub. |

`Alt + R` (or your custom combination) toggles both features for the current site (on ← off ← on) — the site's explicit exception is saved — and shows a small toast. Modifier-less shortcuts are ignored while typing.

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
12. **Google Search anchor.** While a submitted query is Persian (the `q=` parameter — or the live box while typing, before submitting) — or the results themselves are Persian, voted by their own text with the same first-strong rule — the results page is re-anchored right WITHOUT ever flipping the document: the centered results column re-anchors flush right (margin-only overrides), the tab strip and filter chips re-order from the right edge of their strips, the search-bar wrapper slides toward the right with a guaranteed gap before the tools corner, and the knowledge panel takes the left side. Google's own skeleton — logo, search bar, the account / Google-apps / share cluster — never moves a pixel, Persian result cards keep their native RTL reading, English cards and prose keep Google's left alignment, and the search box follows its own query language. A soft navigation to a new query re-runs the whole gate live. The homepage and the udm views (AI Mode) keep the classic document flip instead — and a MutationObserver re-asserts it if Google's boot script resets `dir`. The anchor is scoped strictly to bare google.* search pages (`/search`, `/`, `/webhp`) — never mail, drive, maps or other app subdomains, and never any other website. Pages Google already serves RTL are a strict no-op.
13. **Translation bridge.** The browser's built-in translator rewrites the DOM in place — in-place text rewrites and replaced nodes, with no events. A bridge recognizes that burst, measures the page's own text, and treats a page translated into Persian exactly like a Persian page (right-aligned by the paragraph engine, mirrored on Google Search); reverting to the original language unwinds everything. A born-Persian page never counts as translated — DOM markers alone never decide anything.

### Excluding any element

```html
<div data-rastyar-ignore>
  Rastyar never touches this subtree.
</div>
```

Applied classes (for custom CSS): `rastyar-block` (state marker), `rastyar-plain` (per-paragraph first-strong reading, only where the site did not already give the paragraph an RTL direction), `rastyar-align` (right-aligned), `rastyar-last` (final line of justified paragraphs). The Google anchor's markers are `rastyar-g` (+ `rastyar-serp` / `rastyar-gq` variants) on `<html>`.

## Bundled fonts

All fonts ship locally as `woff2` (400/700 weights) and are served from the extension itself with `font-display: swap` — zero network requests. Fallback chain: `Tahoma, 'Segoe UI', system-ui, -apple-system, sans-serif`. Font changes are independent of the alignment switch. All 15 families are released by their authors under the SIL Open Font License 1.1 — the full license texts ship inside the bundle (`Rastyar/fonts/LICENSES.txt`).

| Font | Label | Font | Label |
| :--- | :--- | :--- | :--- |
| **Vazirmatn** (default) | وزیرمتن | Gandom | گندم |
| Vazir | وزیر | Parastoo | پرستو |
| Sahel | ساحل | Estedad | استعداد |
| Samim | صمیم | Mikhak | میخک |
| Shabnam | شبنم | **Noto Nastaliq Urdu** | نستعلیق |
| Tanha | تنها | Noto Naskh Arabic | نوتو نسخ |
| IBM Plex Sans Arabic | پلکس | Markazi Text | مرکزی |
| Amiri | امیری | | |

Nastaliq is a hand that draws far outside the em box; prose paragraphs automatically get an airier line height so the strokes stay whole, while UI chrome (buttons, nav, form controls) keeps the site's own spacing. Icon fonts (Material Icons, Font Awesome-style classes, …) and code blocks keep their own font by default.

## Project structure

```
Rastyar/                        # the extension folder — Load unpacked this one
├── manifest.json               # MV3 manifest (storage, activeTab, scripting)
├── background.js               # service worker — badge + settings migration
├── content/
│   ├── content.js              # alignment engine, detection layers, observers, shortcut
│   ├── content.css             # alignment classes, 5 animations, toast, print layer
│   ├── google.js               # Google Search right-anchor (query + results vote)
│   ├── google.css              # anchor styles (flush-right column, tab rows, box slide)
│   └── translate.js            # browser-translation bridge
├── popup/
│   ├── popup.html              # glassy Persian UI (switch matrix)
│   ├── popup.css               # themes + per-font chip previews
│   ├── popup.js                # multi-level settings logic, shortcut recording
│   └── theme-boot.js           # theme applied before first paint
├── shared/
│   ├── fonts.js                # shared font catalog
│   └── settings.js             # shared settings model (global + per-site)
├── fonts/                      # 15 families × Regular/Bold .woff2 — SIL OFL 1.1
└── icons/                      # icon16 / icon48 / icon128
```

The repository root carries `LICENSE` (Apache-2.0), `SECURITY.md`, the preview images and this documentation. The **Firefox build variant** is the same tree with three deliberate deltas: `background.scripts` (an event page) instead of `background.service_worker`, an `importScripts()` guard in `background.js`, and `browser_specific_settings.gecko` (id `rastyar@polaris-void.github.io`, Firefox 142+, zero-data-collection declaration). Everything else — engine, modules, popup, fonts — is byte-identical between the two releases.

## Privacy & permissions

Rastyar makes **no network requests** and collects no data. Settings and per-site choices live in `chrome.storage.sync` and stay synced with your signed-in browser profile (a Firefox Account on Firefox).

| Permission | Why it's needed |
| :--- | :--- |
| `storage` | storing settings and the per-site memory |
| `activeTab` | talking to the current tab while using the popup |
| `scripting` | on-demand injection into tabs opened before install/reload |
| Content script on `<all_urls>` | aligning text on every page — everything runs locally |

Firefox specifics: the Firefox build declares **no host permissions at all** — the content-script match pattern is the only page access, granted at install; and its manifest carries Firefox's built-in **zero-data-collection declaration** (`data_collection_permissions: none`), which also sets the 142 minimum version.

## Requirements

- **Chromium-based:** Chrome/Edge/Brave/Vivaldi/Opera **111 or newer** (declared in the manifest) — Manifest V3
- **Firefox:** **142 or newer**, desktop or Android — Manifest V3 event-page background
- Nothing else — no build, no dependencies, no account

## FAQ

**Does it modify page content or send data?**
No. It only adds/removes classes, in rare cases writes one verified inline style, and creates a local `<style>` for fonts. Nothing ever leaves your browser.

**Does it change the page's direction or move chat bubbles?**
Never — with one deliberate exception: on its homepage and AI Mode views Google flips the document (`dir="rtl"`) **only** while the query is Persian, restoring the original attribute verbatim otherwise. A plain results page never flips at all — it is re-anchored with margins and row order alone, so even there no box can ever move: the logo, the search bar and the account/apps/share cluster stay pixel-exact where Google drew them. Everywhere else the engine only writes `text-align`; `direction` is never written — so no box, flex row, table column or message bubble can ever move. Correct reading order inside the paragraph comes from `unicode-bidi: plaintext` (the same logic as `dir="auto"`).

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
Yes — the same feature set ships as a separate Firefox archive. Load it as a temporary add-on (see [Install](#firefox--firefox-for-android)) until it is listed on AMO; on Firefox, settings sync through your Firefox Account.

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

The bundled typefaces belong to their respective authors and ship under the SIL Open Font License 1.1 — the complete license texts live in [Rastyar/fonts/LICENSES.txt](Rastyar/fonts/LICENSES.txt). **Vazirmatn** (the default) and eight other families are by [Saber Rastikerdar](https://github.com/rastikerdar); **Estedad** and **Mikhak** by [Amin Abedi](https://github.com/aminabedi68); Nastaliq and Naskh come from Google's Noto family; **IBM Plex Sans Arabic** from IBM; and **Amiri** and **Markazi Text** from their own open-source projects.

## License

Code and documentation are released under the [Apache License 2.0](LICENSE). The bundled font files are distributed under the SIL Open Font License 1.1 — see [Rastyar/fonts/LICENSES.txt](Rastyar/fonts/LICENSES.txt).
