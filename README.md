# Rastyar | راستیار

**Fix the reading direction of mixed Persian / English text, paragraph by paragraph, on any website.**

[[Release](https://img.shields.io/github/v/release/Polaris-Void/Rastyar)](https://github.com/Polaris-Void/Rastyar/releases)
[[License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[[Chrome MV3](https://img.shields.io/badge/Chrome-MV3-green.svg)](https://developer.chrome.com/docs/extensions/mv3/)
[[No Telemetry](https://img.shields.io/badge/Telemetry-None-brightgreen.svg)](#privacy)

[فارسی](README.FA.md) | **English**

**Current release: v1.3.1**

Rastyar is a Chrome (MV3) extension that fixes the *reading direction* of mixed Persian/English text, paragraph by paragraph, on any website. It ships with 10 bundled, subsetted Persian fonts. **Vazirmatn is the default since v1.3.1.**

This repository is intentionally minimal: the installable package, two READMEs, and the Apache-2.0 license. Nothing else.

## Table of Contents

- [Why](#why)
- [What It Does](#what-it-does)
- [Example](#example)
- [Install](#install-chrome--edge--brave)
- [Quick Start](#quick-start)
- [Popup Guide](#popup-guide)
- [Modes](#modes)
- [Fonts](#fonts)
- [How It Works](#how-it-works)
- [Permissions](#permissions)
- [Privacy](#privacy)
- [Project Structure](#project-structure)
- [Development](#development)
- [FAQ](#faq)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [License](#license)

## Why

Persian (RTL) sentences that end up inside left-to-right pages render scrambled: punctuation jumps to the wrong side, mixed English words break the line order, and alignment follows the page instead of the text.

This happens everywhere: comments, forums, webmail, CMS editors, chat apps, issue trackers, documentation sites. The page is English, but the paragraph is Persian, or the other way around.

Most tools try to fix this by forcing the whole page to RTL or LTR. That breaks layout. Rastyar fixes each paragraph independently instead of forcing the whole page.

## What It Does

- **Per-paragraph RTL/LTR detection.** The dominant script of each text block is measured, then direction *and* alignment are applied to that block only. It fixes what is wrong and leaves everything else untouched.
- **Bidirectional.** Persian paragraphs inside English pages *and* English paragraphs inside Persian pages.
- **Layout-safe.** Flex, grid, and table structures and elements the site deliberately aligned are skipped (`PRESERVED_ALIGNMENTS`). The site's own layout is never rewritten.
- **Fast and quiet.** Boots at `document_start`, judges off-screen text lazily via `IntersectionObserver`, and batches DOM mutations per `requestAnimationFrame` with a re-judge budget.
- **Four activation paths, one engine.** The Always-on master switch, Smart auto mode, a per-site switch with permanent memory, and a configurable keyboard shortcut.
- **Fonts.** 10 bundled Persian families in Regular/Bold woff2. Pick one in the popup, or keep «بدون فونت» to preserve the site's own font. Default: **Vazirmatn 400/700**.
- **Interface.** Adaptive liquid-glass popup with dark/light/auto themes, four direction-change animations (fade, glitch, blur, wave) and toast feedback.

## Example

Before Rastyar, on an English page:

> .سلام دنیا! This is a test? من دارم فارسی مینویسم

After Rastyar, the same paragraph is judged as Persian, so direction and alignment follow the text, not the page. Punctuation stays on the correct side and English words inside the sentence keep their order.

The same logic works in reverse: an English paragraph inside a Persian page is kept LTR.

## Install (Chrome / Edge / Brave)

1. Download `Rastyar-v1.3.1.zip` from [Releases](https://github.com/Polaris-Void/Rastyar/releases) or from this repository's file list.
2. Unzip it. You get a `Rastyar/` folder.
3. Open `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`), enable **Developer mode**, click **Load unpacked** and select that folder.
4. Pin Rastyar in the toolbar so you can reach the popup quickly.

No store install, no account, no build step. The zip *is* the extension.

## Quick Start

1. Open any page with mixed Persian/English text.
2. Click the Rastyar icon.
3. Turn on **Always-on** or **Smart**.
4. Pick a font, or leave it on «بدون فونت» if you like the site's own font.
5. Reload the page if it was already open before install.

That is it. Rastyar remembers your choice per site.

## Popup Guide

The popup is the only UI. Everything lives there:

- **Master switch:** Turn Rastyar on or off globally.
- **Mode:** Choose between Always-on and Smart. See [Modes](#modes).
- **Per-site switch:** Enable or disable Rastyar for the current site only. This is remembered permanently.
- **Font picker:** Choose one of the 10 bundled fonts, or «بدون فونت».
- **Theme:** Dark, Light, or Auto (follows your system).
- **Animation:** How a paragraph animates when its direction changes: fade, glitch, blur, or wave. Purely visual, you can turn it off by picking the calmest option.
- **Toast:** Short confirmation after you change a setting, so you know it applied.

No options page, no dashboard, no extra tabs.

## Modes

| Mode | What it does | Best for |
| --- | --- | --- |
| **Always-on** | Applies direction fix to every paragraph on every page | You read Persian everywhere |
| **Smart** | Auto mode, applies the fix only where it is needed | Mixed browsing, minimal interference |
| **Per-site** | Overrides the global mode for one domain, remembered permanently | A forum that needs it, a site that does not |
| **Keyboard shortcut** | Toggles Rastyar quickly without opening the popup | Power users, quick on/off |

You can combine them: for example, keep Smart globally, but force Always-on for one forum, and use the shortcut to toggle on the fly.

### Keyboard Shortcut

The shortcut is configurable in Chrome:

1. Open `chrome://extensions/shortcuts`
2. Find Rastyar
3. Set your preferred shortcut

Chrome does not allow extensions to claim a global shortcut by default, so you set it once and it stays.

## Fonts

All fonts are bundled offline as subsetted woff2, Regular/Bold. No remote fonts, no download on first use.

| # | Font | Persian Name | Notes |
| --- | --- | --- | --- |
| 1 | Vazirmatn | وزیرمتن | **Default.** Best for UI and long text |
| 2 | Vazir | وزیر | Classic, clean |
| 3 | Sahel | ساحل | Rounded, friendly |
| 4 | Samim | صمیم | Warm, readable |
| 5 | Shabnam | شبنم | Modern, light |
| 6 | Tanha | تنها | Minimal |
| 7 | Gandum | گندم | Serif-like, editorial |
| 8 | Parastoo | پرستو | Elegant |
| 9 | Estedad | استعداد | Contemporary |
| 10 | Mikhak | میخک | Distinctive display |

Choose «بدون فونت» if you want Rastyar to fix direction only and leave the site's font untouched. This is useful on sites with a strong brand font or a custom type system.

## How It Works

Rastyar does not rewrite the page. It judges text, then touches only what needs fixing.

1. **Boot at `document_start`.** The content script loads early so the fix applies before you start reading, not after a flash of scrambled text.
2. **Collect text blocks.** Paragraphs and text containers are collected, not the whole `body`. Scripts, styles, inputs, and non-text elements are ignored.
3. **Strong-letter vote.** For each block, strong letters are counted across the Unicode Arabic/Hebrew ranges versus Latin strong letters. The dominant script wins. This is more reliable than checking the first character, because mixed paragraphs often start with a number, emoji, or an English word.
4. **Apply to that block only.** `dir` and `text-align` are set on that block. Parent layout, flex/grid/table containers, and deliberately aligned elements are left alone.
5. **Lazy judging.** Off-screen text is judged lazily via `IntersectionObserver`. You do not pay for paragraphs you never scroll to.
6. **Batched mutations.** DOM writes are batched per `requestAnimationFrame` with a re-judge budget, so long pages and infinite scroll stay smooth.
7. **Preserved alignments.** Elements in `PRESERVED_ALIGNMENTS` are skipped. If a site deliberately aligned something, Rastyar respects it.

In short: measure the text, fix the paragraph, leave the layout alone.

## Permissions

Rastyar uses the minimum APIs it needs. Nothing more.

| Permission | Why it is needed |
| --- | --- |
| `storage` | Save your settings, mode, font, theme, and per-site memory |
| `activeTab` | Run on the tab you are on when you click the extension |
| `scripting` | Inject the direction fix into the page |

No host permission to read your history, no access to passwords or form data, no background tracking.

## Privacy

Rastyar has no servers and no telemetry. Nothing leaves your browser: no analytics, no remote fonts, no account.

Settings live in `chrome.storage.sync`, so they sync with your Chrome profile if you use Chrome Sync. Font files and icons are bundled offline.

What Rastyar never does:

- Send text to a server
- Track pages you visit
- Read passwords, cookies, or form data
- Show ads or inject affiliate links

## Project Structure

```
Rastyar/
  manifest.json        # MV3 manifest
  popup/               # Liquid-glass popup UI
  content/             # Direction detection + fix engine
  fonts/               # 10 bundled Persian fonts (woff2)
    LICENSES.txt       # Original font licenses
  icons/               # Extension icons
```

The repo root holds only `Rastyar/`, `README.md`, `README.FA.md`, and `LICENSE`. The zip in Releases is a zip of the `Rastyar/` folder.

## Development

No build step, no bundler, no dependencies.

1. Clone this repo.
2. Open `chrome://extensions`, enable Developer mode.
3. Click **Load unpacked** and select the `Rastyar/` folder.
4. Edit code, then click **Reload** on the extension card in `chrome://extensions`.
5. Reload the test page.

To test a change to the popup, close and reopen the popup after reload. To test a change to the content script, reload the test page.

## FAQ

**Does it work on every site?**
Yes, on normal web pages. It does not run on `chrome://`, `edge://`, `brave://`, or the Chrome Web Store, because Chrome blocks extensions there. It also does not run inside PDFs.

**Does it change the site's design?**
No. It only changes direction and alignment of text blocks that need it. Layout, colors, fonts (unless you pick a font), and spacing stay as the site designed them.

**Does it work for Arabic, Hebrew, or Urdu?**
The detection uses the Arabic/Hebrew Unicode ranges, so RTL detection covers those scripts too. The bundled fonts are Persian fonts, so typography is optimized for Persian.

**Will it slow down pages?**
It is built not to. Lazy judging, batched mutations, and a re-judge budget keep long pages and infinite scroll smooth.

**Do I need internet for fonts?**
No. All fonts are bundled offline. Rastyar works fully offline.

**Does it work on Firefox?**
This build is MV3 for Chromium (Chrome / Edge / Brave). A Firefox build is not shipped in this repo.

## Troubleshooting

**Extension installed but nothing changes:**
Reload the page. Content scripts only apply to pages loaded after install. Then check the popup: is the master switch on, and is the current site disabled?

**Some paragraphs are fixed, others are not:**
That is by design. Rastyar only touches blocks where the dominant script disagrees with the page. If a paragraph is already correct, it leaves it alone. Scroll down: off-screen paragraphs are judged when they become visible.

**A site looks broken after enabling:**
Turn off Rastyar for that site with the per-site switch, reload, and open an issue with the site URL and a screenshot. Some sites use unusual layout tricks that need to be added to `PRESERVED_ALIGNMENTS`.

**Popup looks empty or does not open:**
Reload the extension in `chrome://extensions`, then reload the page and try again.

**Shortcut does not work:**
Set it in `chrome://extensions/shortcuts`. Chrome does not assign a default shortcut for this extension.

## Contributing

Issues and pull requests are welcome. Keep it in the spirit of this repo: minimal, fast, no dependencies, no telemetry.

- For a bug: include Chrome version, site URL (if public), a screenshot, and what you expected.
- For a layout issue: include the site URL and which element broke.
- For a new font: it must be OFL or a similarly permissive license, and it must ship as subsetted woff2 with its license in `fonts/LICENSES.txt`.

## License

The code is released under the [Apache License 2.0](LICENSE). The bundled fonts keep their original licenses. The complete license texts ship inside the package at `Rastyar/fonts/LICENSES.txt`.
