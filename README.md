# Rastyar (راستیار)

[فارسی](README.FA.md) | **English**

> A Chrome (MV3) extension that fixes RTL/LTR text direction **paragraph-by-paragraph** on any web page — with 10 bundled Persian fonts (Vazirmatn by default), a smart per-page detector, and a glass-style popup that follows your system theme.

*Rastyar* (راستیار) = راست (*râst*, "right") + یار (*yâr*, "companion") — a companion for right-to-left text on the web.

## Why not just force the whole page RTL?

Persian text on an LTR-designed page starts from the wrong side, punctuation lands at the wrong end, and mixed Persian/English paragraphs become hard to read. But a blanket RTL switch breaks everything that was designed for LTR:

| Approach | Persian paragraphs | English paragraphs | Code, menus, layouts |
| :--- | :--- | :--- | :--- |
| Leave the page as-is | Broken on LTR sites | Fine | Fine |
| Force whole-page RTL | Fixed | **Broken** | **Broken** |
| **Rastyar** | Fixed, per paragraph | Kept LTR | Untouched |

Rastyar reads each text block, detects its dominant script, and only corrects what is actually wrong. Blocks that are already correct are not touched at all — not even a class is added.

## Features

- **Paragraph-level bidi engine** — every block is judged by its own text: strong letters vote, digits/punctuation stay neutral, ties fall back to the first strong letter (Unicode-style first-strong)
- **Smart auto mode** — samples the page and enables itself only on pages that are genuinely Persian (≥ 25% Persian letters)
- **Always-on master switch** — runs the smart engine on every site, from the first paint, with no waiting
- **Per-site memory** — your explicit on/off choice for each domain is remembered forever and synced via `chrome.storage.sync`
- **10 bundled Persian fonts** — fully offline `woff2` (Regular + Bold), Vazirmatn by default, with icon-font and code-block protection
- **Design-safe** — keeps deliberate `center`/`justify` alignment, never re-flows flex/grid/table containers, skips code editors, navigation/menus and `[data-rastyar-ignore]` subtrees
- **SPA-ready** — `MutationObserver` + `requestAnimationFrame` batching with a per-frame budget; hidden tabs/modals are fixed in the frame they become visible (`IntersectionObserver`)
- **Rebindable keyboard shortcut** — default `Alt + R`, record any combination in the popup, with an on-page toast
- **4 transition animations** — fade, blur (default), wave, glitch, or none; only user-triggered toggles animate, the first paint is silent
- **Glass-style Persian popup** — dark / light / auto themes and a live `ON` badge on the toolbar icon
- **Private by design** — no analytics, no telemetry, no remote code, no network requests; fonts load from the extension package itself

## Install

### Option A — release package (recommended)

1. Download `Rastyar.zip` from the [latest release](https://github.com/Polaris-Void/Rastyar/releases/latest) and extract it.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the inner `Rastyar` folder — the one that contains `manifest.json`.

Optional integrity check (PowerShell):

```powershell
Get-FileHash .\Rastyar.zip -Algorithm SHA256
```

Compare the result with the SHA-256 published on the release page.

### Option B — from source

```powershell
git clone https://github.com/Polaris-Void/Rastyar.git
```

Then load `Rastyar/Rastyar` (the folder with `manifest.json`) via **Load unpacked**. There is no build step and no dependency.

Any current Chromium-based browser works the same way through its own extensions page (`edge://extensions`, `brave://extensions`, …).

## Usage

Click the toolbar icon to open the popup (Persian UI):

| Popup control | What it does |
| :--- | :--- |
| **همیشه فعال** (Always on) | Smart engine on every site from page load; overrides per-site memory |
| **حالت خودکار** (Auto mode) | `off` — manual only; `smart` — auto-enable on Persian pages |
| **راست‌چین در این سایت** (This site) | Explicit on/off for the current domain, remembered forever |
| **فونت وب‌سایت‌ها** (Website font) | One of 10 Persian fonts or «بدون تغییر» (no change); toggles to protect icon fonts and code blocks |
| **انیمیشن تغییر جهت** (Animation) | fade / blur / wave / glitch / none |
| **میانبر کیبورد صفحه** (Shortcut) | Click the box and press a new combination (`Escape` cancels); reset returns to `Alt + R` |
| Theme button (header) | Cycles dark → light → auto; default is dark |

Decision order: **Always on → per-site memory → smart detection → off.**

`Alt + R` (or your custom combo) toggles the current page and shows a small toast. While you are typing, shortcuts without a modifier are ignored.

## How it works

1. **Boot before first paint.** The content script runs at `document_start`, waits for `<body>`, injects the chosen font first, then applies the corrected layout — no flash of wrong direction.
2. **Detection.** For each text block, only strong letters vote (Persian/Arabic/Hebrew/… → RTL; Latin/Cyrillic/CJK/… → LTR). Digits, punctuation, emoji and Arabic diacritics are neutral. A perfect tie falls back to the first strong letter; blocks without letters are left exactly as the site drew them.
3. **Two-phase apply.** All reads (`getComputedStyle`) happen before the first write, then classes are applied in one pass — the browser recalculates styles once, not per block.
4. **Safety rules.**
   - `pre`, `code`, `kbd`, `samp`, `var`, editors (`.CodeMirror`, `.monaco-editor`, `.ace_editor`), SVG, media, buttons and selects are skipped.
   - `navigation`, `menubar`, `menu`, `toolbar`, `statusbar` ARIA regions are skipped.
   - Flex/grid/table layout containers are never re-flowed — direction would reorder their items.
   - Deliberate `center` / `justify` alignment is preserved; only direction and start-alignment are corrected.
5. **Live updates.** A `MutationObserver` batches DOM changes into animation frames with a budget of 600 re-judged blocks per frame, so huge SPA re-renders never block painting. Content hidden in tabs/modals is parked on an `IntersectionObserver` and fixed the moment it becomes visible.
6. **Smart page gate.** Up to 400 text nodes / 4000 letters are sampled; with at least 40 letters and a Persian ratio ≥ 0.25 the page is treated as Persian. Slow-loading pages get one re-check after 1.5 s.

### Opt out any element

```html
<div data-rastyar-ignore>
  Rastyar never touches this subtree.
</div>
```

Applied classes (for custom CSS): `rastyar-block`, `rastyar-rtl`, `rastyar-ltr`, `rastyar-align`.

## Bundled fonts

All fonts are bundled locally as `woff2` (weights 400/700) and served from the extension package with `font-display: swap` — no network requests. Fallback chain: `Tahoma, 'Segoe UI', system-ui, -apple-system, sans-serif`. The font override works independently of the direction toggle.

| Font | Persian label |
| :--- | :--- |
| **Vazirmatn** (default) | وزیرمتن |
| Vazir | وزیر |
| Sahel | ساحل |
| Samim | صمیم |
| Shabnam | شبنم |
| Tanha | تنها |
| Gandom | گندم |
| Parastoo | پرستو |
| Estedad | استعداد |
| Mikhak | میخک |

Licenses: **SIL OFL 1.1** — see `Rastyar/fonts/LICENSES.txt`. Icon fonts (Material Icons, Font Awesome-style classes, …) and code blocks keep their own font by default.

## Project structure

```
Rastyar/
├── Rastyar/                  # The unpacked extension — load this folder
│   ├── manifest.json         # MV3 manifest (storage, activeTab, scripting)
│   ├── background.js         # Service worker — keeps the ON badge in sync
│   ├── content/
│   │   ├── content.js        # Bidi engine, smart detector, observers, shortcut
│   │   └── content.css       # Direction classes, animations, toast
│   ├── popup/
│   │   ├── popup.html        # Glass-style Persian UI
│   │   ├── popup.css
│   │   ├── popup.js          # Settings, per-site memory, shortcut recorder
│   │   └── theme-boot.js     # Applies theme before first paint (no flash)
│   ├── shared/
│   │   └── fonts.js          # Shared font catalog (content + popup)
│   ├── fonts/                # 10 families × Regular/Bold .woff2 + LICENSES.txt
│   └── icons/                # icon16 / icon48 / icon128
├── README.md                 # English docs (this file)
├── README-FA.md              # Persian docs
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
English blocks stay LTR; a Latin block is only corrected when its base direction is actually wrong. Code blocks and editors are skipped, and the font override protects them by default.

**How do I exclude a specific element?**
Add `data-rastyar-ignore` to it (see above).

**Does it work on local files?**
Yes — enable **Allow access to file URLs** for Rastyar in `chrome://extensions`.

**Are my per-site choices synced?**
They are stored in `chrome.storage.sync`, so they follow your signed-in browser profile.

**How do I undo everything?**
Toggle the site off (or press the shortcut) — all classes are removed immediately. Removing the extension restores every page completely; nothing is written into the sites themselves.

## License

- Code: **Apache 2.0** — see [LICENSE](LICENSE).
- Bundled fonts: **SIL OFL 1.1** — see `Rastyar/fonts/LICENSES.txt`.

## Author

**Polaris-Void** — https://github.com/Polaris-Void
