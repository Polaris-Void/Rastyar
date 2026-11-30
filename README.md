# Rastyar | راستیار

**Rastyar** is a Chrome (MV3) extension that fixes the *reading direction* of mixed Persian/English text, paragraph by paragraph, on any website — with 10 bundled, subsetted Persian fonts, **Vazirmatn by default** since v1.3.1.

**Current release: [v1.3.1](https://github.com/Polaris-Void/Rastyar/releases/latest)** · راهنمای فارسی: [README.FA.md](README.FA.md)

This repository is intentionally minimal: the installable package, two READMEs and the Apache-2.0 license — nothing else.

## Why

Persian (RTL) sentences that end up inside left-to-right pages — comments, forums, webmail, CMS editors, chat apps — render scrambled: punctuation jumps to the wrong side, mixed English words break the line order, and alignment follows the page instead of the text. Rastyar fixes each paragraph independently instead of forcing the whole page.

## What it does

- **Per-paragraph RTL/LTR detection** — the dominant script of each text block is measured with a strong-letter vote across the Unicode Arabic/Hebrew ranges, then direction *and* alignment are applied to that block only. It fixes what's wrong and leaves everything else untouched.
- **Bidirectional** — Persian paragraphs inside English pages *and* English paragraphs inside Persian pages.
- **Layout-safe** — flex/grid/table structures and elements the site deliberately aligned are skipped (`PRESERVED_ALIGNMENTS`); the site's own layout is never rewritten.
- **Fast & quiet** — boots at `document_start`, judges off-screen text lazily via `IntersectionObserver`, and batches DOM mutations per `requestAnimationFrame` with a re-judge budget.
- **Four activation paths, one engine** — the «Always-on» master switch, Smart auto mode, a per-site switch with permanent memory, and a configurable keyboard shortcut.
- **Fonts** — 10 bundled Persian families (وزیرمتن، وزیر، ساحل، صمیم، شبنم، تنها، گندم، پرستو، استعداد، میخک) in Regular/Bold woff2; pick one in the popup, or keep «بدون فونت» to preserve the site's own font. Default: **Vazirmatn 400/700**.
- **Interface** — adaptive liquid-glass popup with dark/light/auto themes, four direction-change animations (fade, glitch, blur, wave) and toast feedback.

## Install (Chrome / Edge / Brave)

1. Download [`Rastyar-v1.3.1.zip`](Rastyar-v1.3.1.zip) — it sits in this repository's file list and in the [latest release](https://github.com/Polaris-Void/Rastyar/releases/latest).
2. Unzip it — you get a `Rastyar/` folder.
3. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select that folder.

## Privacy

Rastyar has no servers and no telemetry. Nothing leaves your browser: no analytics, no remote fonts, no account. The only browser APIs used are `storage`, `activeTab` and `scripting`, and settings live in `chrome.storage.sync`. Font files and icons are bundled offline.

## License

The code is released under the [Apache License 2.0](LICENSE). The bundled fonts keep their original licenses — the complete license texts ship inside the package at `Rastyar/fonts/LICENSES.txt`.