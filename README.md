<div align="center">

# Rastyar · راستیار

**A companion for right-to-left text on the web.**

Persian paragraphs become right-aligned — paragraph by paragraph, on any website — while English text, deliberate alignment, centered layouts and code stay exactly as the designer drew them. Mixed Persian/Latin sentences read in the correct order through the first-strong rule, without the writing direction of a single element — and therefore the position of a single box — ever changing; the same intelligence runs inside iframes, Shadow DOM and even the print layout.

[![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-2dd4bf?logo=googlechrome&logoColor=white)](https://github.com/Polaris-Void/Rastyar)
[![Telemetry](https://img.shields.io/badge/telemetry-none-0b7d72)](https://github.com/Polaris-Void/Rastyar)
[![Fonts](https://img.shields.io/badge/fonts-15%20%C2%B7%20OFL%201.1-8a6320)](https://github.com/Polaris-Void/Rastyar/blob/main/Rastyar/fonts/LICENSES.txt)
[![License](https://img.shields.io/badge/license-Apache%202.0-3a4964)](https://github.com/Polaris-Void/Rastyar/blob/main/LICENSE)

[فارسی](README.FA.md) · **English** · [Report an issue](https://github.com/Polaris-Void/Rastyar/issues)

</div>

---

*Rastyar* (راستیار) = راست (*râst*, "right") + یار (*yâr*, "companion") — a companion for right-to-left text on the web.

## Why not just force the whole page RTL?

Persian text on an LTR-designed page starts from the wrong side, punctuation lands at the wrong end, and mixed Persian/English paragraphs become hard to read. But a blanket RTL switch breaks everything that was designed for LTR:

| Approach | Persian paragraphs | English paragraphs | Code, menus, layouts |
| :--- | :--- | :--- | :--- |
| Leave the page as-is | Broken on LTR sites | Fine | Fine |
| Force whole-page RTL | Fixed | **Moved / broken** | **Broken** |
| **Rastyar** | Fixed, per paragraph | **Untouched** | **Untouched** |

Rastyar reads each text block, detects its script, and only corrects what is actually wrong. A block that is already correct is not touched at all — not even a class is added.

## What makes it different

- **The word-processor model, for real.** In a word processor, *writing direction* and *alignment* are two independent paragraph attributes. Rastyar implements exactly that separation: the only property the engine ever writes is `text-align` — the word processor's "right-align" button, applied to Persian paragraphs the site left-aligned. `direction` is never written, on any element, in any circumstance; direction belongs to the page, and flipping it is what throws chat bubbles, table columns and flex rows around.
- **Correct reading order without touching direction.** So that "من از PS4 استفاده می‌کنم." reads in the right word order, every marked paragraph carries `unicode-bidi: plaintext`: the browser derives each paragraph's reading direction from its own first strong letter — the same rule as `dir="auto"` — while the block's own direction and the layout around it stay untouched.
- **English alignment is sacred.** English paragraphs never receive a class; a lone Persian word never disturbs an English sentence.
- **Centered Persian stays centered.** `center` and `justify` are design decisions, not mistakes. A justified paragraph keeps its justification; only its final line hangs from the right edge, exactly like an RTL paragraph in a word processor.
- **Layout-safe, guaranteed.** Flex/grid/table containers, inline-level boxes and blocks that carry block children are never marked; table cells become right-aligned but the column order stays the site's own; your chat bubble stays exactly where the site put it.
- **Two independent axes, each on two levels.** Smart right-alignment and the Persian font each carry one global switch *and* one per-site exception, and never affect each other.

## Features

- **Paragraph-level bidi engine** — every block is judged by its own text: strong letters vote, digits/punctuation/emoji stay neutral, and a block with no letters is left exactly as the site drew it.
- **Multi-level switches** — a global switch per feature plus a real per-site on/off switch. A per-site exception survives global toggles; a small ↺ returns the site to the global setting.
- **Inherent smart behaviour** — no "auto mode" tab to configure: the detector is always on, and only Persian content is ever re-aligned.
- **Per-site memory** — your explicit on/off choices for each domain are remembered forever and synced through `chrome.storage.sync`.
- **15 bundled Persian fonts** — fully offline `woff2` (Regular + Bold), Vazirmatn by default, with icon-font and code-block protection. Every font chip in the popup is rendered in its own typeface, so the picker is a live preview — and placeholders (`::placeholder`) get the font too.
- **Design-safe** — keeps deliberate `center`/`justify`, never writes `direction` on any element, never marks flex/grid/table containers or inline boxes, skips code blocks and code editors, and honours `[data-rastyar-ignore]` subtrees.
- **SPA-ready** — `MutationObserver` + `requestAnimationFrame` batching with a per-frame budget; hidden tabs/modals are fixed in the frame they become visible (`IntersectionObserver`).
- **Every layer of the page** — the engine runs inside every iframe (`about:blank` and `srcdoc` included) and inside open Shadow DOM trees, each with its own observer and injected direction stylesheet.
- **Print-aware** — `beforeprint` re-judges the document once, including content hidden on screen, so a printed selection stays right-aligned exactly like the page.
- **Rebindable keyboard shortcut** — default `Alt + R`, record any combination in the popup, with an on-page toast. It toggles only the current page, temporarily.
- **Live field alignment** — the moment you type the first Persian letter into a chat box, the text hangs from the right edge; clear it or switch to English and the field returns to the site's own alignment.
- **5 transition animations** — Calm (fade), Clarity (blur), Wave, Glitch, Slide — or none. Only user-triggered toggles animate; the first paint is silent.
- **Glass-style Persian popup** — 356×600, dark / light / auto themes, compact enough that every control fits without scrolling, plus a live `ON` / `ف` badge on the toolbar icon.
- **Private by design** — no analytics, no telemetry, no remote code, no network requests. Fonts load from the extension package itself.

## Install

### Option A — release package (recommended)

1. Download **`Rastyar.zip`** from the repository and extract it.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the inner **`Rastyar`** folder — the one that contains `manifest.json`.

Any current Chromium-based browser works the same way through its own extensions page (`edge://extensions`, `brave://extensions`, `vivaldi://extensions`, …).

### Option B — from source

```bash
git clone https://github.com/Polaris-Void/Rastyar.git
```

Then load the `Rastyar` folder (the one with `manifest.json`) via **Load unpacked**. There is no build step and no dependency.

## Usage

Click the toolbar icon to open the popup. The top card is a two-by-two matrix — every feature × every scope:

| | **همیشه فعال** (global) | **در این سایت** (this site) |
| :--- | :--- | :--- |
| **راست‌چین هوشمند** (smart RTL) | On/off for every website | On/off for the current domain only |
| **فونت فارسی** (Persian font) | On/off for every website | On/off for the current domain only |

- The per-site switch follows its global switch until you touch it. Toggling it creates an explicit exception (gold frame + ↺ button).
- Turning a global switch **off** keeps the sites you explicitly turned on; it only switches off the sites that were following the global setting.
- The ↺ button next to a site switch deletes the exception and returns that site to the global setting.

Decision order, independently for each feature:

**explicit per-site choice → global switch → off**

The rest of the popup:

| Control | What it does |
| :--- | :--- |
| **فونت وب‌سایت‌ها** | One of 15 Persian fonts or «بدون تغییر» (no change); each chip previews its own typeface. Toggles protect icon fonts and code blocks. |
| **Alignment animation** | Calm / Clarity / Wave / Glitch / Slide / none — the motion used when blocks become right-aligned. |
| **میانبر کیبورد صفحه** | Click the box and press a new combination (`Escape` cancels); «بازنشانی» returns to `Alt + R`. |
| Theme button (header) | Cycles dark → light → auto; default is dark. |

`Alt + R` (or your custom combination) toggles the current page only — it does not change any stored setting — and shows a small toast. While you are typing, shortcuts without a modifier are ignored.

## How it works

1. **Boot before first paint.** The content script runs at `document_start`, waits for `<body>`, reads the settings, injects the selected font and applies the corrected alignment — no flash.
2. **Detection.** Only strong letters vote. A Persian-first paragraph is RTL; an English-first paragraph is only treated as Persian when its Persian letters actually outnumber the Latin ones (a Persian sentence that merely opens with a Latin brand name); a block with no strong letter (digits and punctuation only) is never touched. Digits, emoji, diacritics and Arabic-script punctuation never vote.
3. **Two-phase apply.** All reads (`getComputedStyle`) happen before the first write, then classes are applied in one pass — the browser recalculates styles once, not per block. A block that already carries a verdict is stripped before it is re-judged, so the engine always reads the site's own alignment, never the one it painted earlier.
4. **Safety rules — four gates every block must pass.**
   - **Owns text:** the block must own visible text — leaf blocks by their full text, containers only by the text they hold directly (nested blocks speak for themselves), fields by their value or placeholder.
   - **Is Persian:** first strong letter Persian, or Persian letters outnumber Latin.
   - **Is a paragraph, not a layout:** anything that orders its children (flex, grid, table, `display:contents`) and inline-level boxes are never marked — the text inside is reached through their descendants. `pre`/`code`/`kbd`/`samp`, code editors and `[data-rastyar-ignore]` subtrees are always skipped.
   - **Is a pure paragraph:** every element child must be inline-level, so the alignment can only ever reach the block's own lines and can never leak into a nested block; a container with block children is simply not marked — its children are judged on their own.
5. **Three classes, two properties.** `rastyar-block` (`unicode-bidi: plaintext` — per-paragraph reading order from the first strong letter, the `dir="auto"` rule, without writing `direction`), `rastyar-align` (`text-align: right`, only when the site itself left-aligned the Persian paragraph) and `rastyar-last` (`text-align-last: right` for justified paragraphs). Nothing else — no `direction`, no other `unicode-bidi`, no layout property whatsoever.
6. **Live updates.** A `MutationObserver` batches DOM changes with a 600-block-per-frame budget so huge SPA re-renders never block painting. Content hidden in tabs/modals is parked on an `IntersectionObserver` and fixed the moment it becomes visible. Text fields (`input`/`textarea`), whose value changes fire no mutations, are re-judged live through a lightweight listener as you type.
7. **Multi-level state.** Each feature resolves independently: explicit per-site value, else the global switch, else off. The content script listens to `chrome.storage.onChanged`, so a change made in the popup applies to every open tab — and every iframe — immediately, with no reload.
8. **Deep layers.** Every open shadow root discovered by the walker gets its own `MutationObserver` and a copy of the engine stylesheet (content-script CSS cannot cross shadow boundaries). `beforeprint` forces one final pass over the whole document so the print layout matches the screen.

### Opt out any element

```html
<div data-rastyar-ignore>
  Rastyar never touches this subtree.
</div>
```

Applied classes (for custom CSS): `rastyar-block`, `rastyar-align`, `rastyar-last`.

## Bundled fonts

All fonts are bundled locally as `woff2` (weights 400/700) and served from the extension package with `font-display: swap` — no network requests. Fallback chain: `Tahoma, 'Segoe UI', system-ui, -apple-system, sans-serif`. The font override works independently of the direction switch.

| Font | Persian label | Font | Persian label |
| :--- | :--- | :--- | :--- |
| **Vazirmatn** (default) | وزیرمتن | Gandom | گندم |
| Vazir | وزیر | Parastoo | پرستو |
| Sahel | ساحل | Estedad | استعداد |
| Samim | صمیم | Mikhak | میخک |
| Shabnam | شبنم | Tanha | تنها |
| Noto Nastaliq Urdu | نستعلیق | Noto Naskh Arabic | نوتو نسخ |
| IBM Plex Sans Arabic | پلکس | Markazi Text | مرکزی |
| Amiri | امیری | | |

Licenses: **SIL OFL 1.1** — see `Rastyar/fonts/LICENSES.txt`. “Nastaliq” is the classic Persian calligraphic hand; because its strokes reach far above and below the em box, selecting it automatically gives prose an airier line height so the letters stay whole. Icon fonts (Material Icons, Font Awesome-style classes, …) and code blocks keep their own font by default.

## Project structure

```
Rastyar/
├── Rastyar/                  # The unpacked extension — load this folder
│   ├── manifest.json         # MV3 (storage, activeTab, scripting)
│   ├── background.js         # Service worker — badge + storage migration
│   ├── content/
│   │   ├── content.js        # Alignment engine, observers, shortcut
│   │   └── content.css       # Alignment classes, 5 animations, toast
│   ├── popup/
│   │   ├── popup.html        # Glass-style Persian UI (switch matrix)
│   │   ├── popup.css         # Themes + per-font chip previews
│   │   ├── popup.js          # Multi-level settings, shortcut recorder
│   │   └── theme-boot.js     # Applies theme before first paint
│   ├── shared/
│   │   ├── fonts.js          # Shared font catalog
│   │   └── settings.js       # Shared settings model (global + per-site)
│   ├── fonts/                # 15 families × Regular/Bold .woff2 + LICENSES.txt
│   └── icons/                # icon16 / icon48 / icon128
├── README.md                 # English docs (this file)
├── README.FA.md              # Persian docs
└── LICENSE                   # Apache 2.0
```

## Privacy & permissions

Rastyar makes **no network requests** and collects nothing. Settings and per-domain choices live in `chrome.storage.sync` and follow your signed-in browser profile.

| Permission | Why it is needed |
| :--- | :--- |
| `storage` | Save settings and per-site memory |
| `activeTab` | Talk to the current tab when you use the popup |
| `scripting` | Inject on demand into tabs that were open before install/reload |
| Content script on `<all_urls>` | Fix text direction on any page — everything runs locally |

## Requirements

- A current Chromium-based browser with Manifest V3 support (Chrome, Edge, Brave, Vivaldi, Opera)
- Nothing else — no build, no dependencies, no account

## FAQ

**Does it modify page content or send any data?**
No. It only adds/removes CSS classes and one local `<style>` element for the font. Nothing leaves your browser.

**Why does the popup say the page is unsupported?**
Browser-internal pages (`chrome://`, the Web Store, other extensions' pages) are off-limits for all extensions.

**Will it break English pages or code?**
No. English blocks never receive a class and keep their alignment. Code blocks and code editors are skipped, and the font override protects them by default. Flex/grid/table containers and table column order never change, because the engine never writes `direction` on any element.

**What happens to my per-site choices when I turn a global switch off?**
Sites you explicitly turned on stay on. Sites that were simply following the global switch turn off. The ↺ button returns a site to the global setting.

**How do I exclude a specific element?**
Add `data-rastyar-ignore` to it (see above).

**Does it work on local files?**
Yes — enable **Allow access to file URLs** for Rastyar in `chrome://extensions`.

**Are my per-site choices synced?**
They are stored in `chrome.storage.sync`, so they follow your signed-in browser profile.

**How do I undo everything?**
Turn the site switch off (or press the shortcut) — all classes are removed immediately. Removing the extension restores every page completely; nothing is written into the sites themselves.

## About the author

Rastyar is built by **[Polaris-Void](https://github.com/Polaris-Void)** — the author of a family of zero-dependency Windows utilities:

- [Polaris-Kit-Pro](https://github.com/Polaris-Void/Polaris-Kit-Pro) — unified Windows administration hub and GUI
- [Win-User-Backup](https://github.com/Polaris-Void/Win-User-Backup) — user shell folder backup with dynamic registry paths
- [Win-Drv-Backup](https://github.com/Polaris-Void/Win-Drv-Backup) — OEM driver backup/restore with DISM and PnPUtil
- [Directory-Tree-Exporter](https://github.com/Polaris-Void/Directory-Tree-Exporter) — recursive visual directory tree reports

Questions, ideas and pull requests are welcome in the [issue tracker](https://github.com/Polaris-Void/Rastyar/issues).

## License

Code: **Apache 2.0** — see [LICENSE](https://github.com/Polaris-Void/Rastyar/blob/main/LICENSE).
Bundled fonts: **SIL OFL 1.1** — see [Rastyar/fonts/LICENSES.txt](https://github.com/Polaris-Void/Rastyar/blob/main/Rastyar/fonts/LICENSES.txt).
