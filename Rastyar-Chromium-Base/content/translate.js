// Rastyar — the translation bridge (beta module).
//
// When the browser translates the whole page into Persian — Chrome's
// built-in translate, the Google Translate extension, on-device
// TranslateKit — the DOM is rewritten in place: text nodes receive
// Persian data (characterData mutations) and <html> carries the
// classic fingerprints (class "translated-ltr"/"translated-rtl", lang
// retargeted). From the paragraph engine's point of view that is the
// same event as an author writing Persian: every translated paragraph
// must be judged and right-aligned exactly like any other Persian
// text — and a page that reverts to the original language must lose
// the marks again, byte-for-byte.
//
// This module makes that contract explicit, cheap and guaranteed:
//
//   • the engine already re-judges every text change it observes, so
//     translated paragraphs are fixed live, one by one;
//   • on top of it, a translation-shaped burst — many in-place text
//     rewrites landing within about a second — schedules ONE full
//     silent re-sweep after the stream goes quiet, a belt-and-braces
//     guarantee that not a single translated paragraph was missed
//     (batches that raced a disabled engine, hidden blocks, whatever);
//   • the page's own language is re-measured after the burst settles:
//     the share of Persian prose blocks decides whether the page
//     "is translated-Persian now". Reverting to the original language
//     drops the share and everything unwinds exactly;
//   • the Google mirror gate subscribes to that state: an English SERP
//     the browser translated into Persian is mirrored (and anchored
//     flush right) exactly like a Persian search, and un-mirrored the
//     moment the user picks "Show original".
//
// Detection is deliberately multi-channel and TEXT-AUTHORITATIVE:
// DOM markers and mutation bursts only ever *trigger* a re-measure;
// the Persian share of the page's own text is the only thing that can
// declare the page Persian. A marker without Persian text is ignored
// (no false positives), and a page that was BORN Persian never counts
// as translated — only a page that observably became Persian after a
// translation-shaped event does.
(() => {
  const RS = globalThis.RASTYAR_SETTINGS;
  const ENG = globalThis.RASTYAR_ENGINE; // published by content.js
  if (!RS || !ENG) return; // no engine surface — nothing to bridge

  // ── Language truth: first strong letter (the engine's own rule) ──
  const RTL_RE = /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LTR_RE = /[A-Za-z\u00C0-\u024F\u0370-\u04FF\u0900-\u109F\u1100-\u137F\u13A0-\u1FFF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF21-\uFF3A\uFF41-\uFF5A]/;

  function quickDir(text) {
    const s = String(text || "");
    const max = Math.min(s.length, 600);
    for (let i = 0; i < max; i++) {
      const ch = s[i];
      if (RTL_RE.test(ch)) return "rtl";
      if (LTR_RE.test(ch)) return "ltr";
    }
    return null; // digits/punctuation only — no language signal
  }

  // ── The Persian share of the page's own prose ──
  // A bounded sample over leaf prose blocks (the engine's own block
  // vocabulary); the first strong letter of each block votes. The walk
  // is capped, so a settle on a huge page still costs microseconds.
  const SHARE_BLOCK_SELECTOR =
    "p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dt, dd, " +
    "td, th, caption, label, summary, address, legend, a, button";
  const SHARE_SAMPLE_LIMIT = 200;

  function measureShare() {
    if (!document.body) return { share: 0, rtl: 0, ltr: 0 };
    let rtl = 0;
    let ltr = 0;
    let seen = 0;
    let blocks;
    try {
      blocks = document.body.querySelectorAll(SHARE_BLOCK_SELECTOR);
    } catch {
      return { share: 0, rtl: 0, ltr: 0 };
    }
    for (let i = 0; i < blocks.length && seen < SHARE_SAMPLE_LIMIT; i++) {
      const text = blocks[i].textContent || "";
      if (!text || !text.trim()) continue;
      seen++;
      const d = quickDir(text);
      if (d === "rtl") rtl++;
      else if (d === "ltr") ltr++;
    }
    const total = rtl + ltr;
    return { share: total ? rtl / total : 0, rtl, ltr };
  }

  // ── State ────────────────────────────────────────────────────────────
  let baselineShare = null; // the page's share at load, before any translation
  let markerSeen = false; // a translated-ltr/rtl fingerprint was seen on <html>
  let sawTextBurst = false; // a translation-shaped mass text rewrite happened
  let translatedPersian = false; // the live verdict consumers read
  const listeners = [];

  function recompute() {
    const m = measureShare();
    const next =
      m.rtl >= 3 &&
      m.share >= 0.6 &&
      // Born-Persian pages are NOT translations: the state requires either a
      // translation fingerprint on <html>, or a page that measurably started
      // out non-Persian and then took a mass text rewrite.
      (markerSeen || (baselineShare !== null && baselineShare < 0.35 && sawTextBurst));
    if (next === translatedPersian) return;
    translatedPersian = next;
    for (let i = 0; i < listeners.length; i++) {
      try {
        listeners[i](translatedPersian);
      } catch {
        // A consumer's error must never break the bridge.
      }
    }
  }

  // ── Burst bookkeeping (fed by the engine's own mutation stream) ──
  // A translation rewrites dozens of text nodes in place within about a
  // second — typing produces one, an SPA fetch renders elements instead.
  const BURST_WINDOW_MS = 1200;
  const BURST_CHAR_DATA = 30; // in-place text rewrites (translation signature)
  const BURST_CHANGED = 40; // mass structural edit — re-verify silently too
  let burstChars = 0;
  let lastBatchAt = 0;

  ENG.onBatch((s) => {
    if (!s) return;
    const now = performance.now();
    if (now - lastBatchAt > BURST_WINDOW_MS) burstChars = 0;
    lastBatchAt = now;
    if (s.charData) burstChars += s.charData;
    if (burstChars >= BURST_CHAR_DATA) {
      sawTextBurst = true;
      scheduleSettle();
    } else if (s.changed >= BURST_CHANGED) {
      scheduleSettle();
    }
  });

  // ── Settle: one quiet re-measure + one silent full re-sweep ──
  // Debounced on the mutation stream (runs 700ms after the last burst),
  // and capped at most once per 2s so a page that never stops mutating
  // (live captions, streaming chat) still pays at most a sweep per cadence.
  const QUIET_MS = 700;
  const MIN_INTERVAL_MS = 2000;
  let settleTimer = 0;
  let lastSettleAt = 0;

  function scheduleSettle() {
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(runSettle, QUIET_MS);
  }

  function runSettle() {
    settleTimer = 0;
    const now = performance.now();
    const wait = MIN_INTERVAL_MS - (now - lastSettleAt);
    if (wait > 0) {
      settleTimer = setTimeout(runSettle, wait);
      return;
    }
    lastSettleAt = now;
    recompute();
    // Full silent re-sweep — the engine no-ops it when the site is off,
    // so the per-site toggle stays the master switch it always was.
    ENG.resweep();
  }

  // ── <html> fingerprints: classes and lang, observed on the root only ──
  // Classic translate features stamp the root element (translated-ltr /
  // translated-rtl). The class is a trigger, never a verdict — the text
  // share decides. Newer TranslateKit builds leave no fingerprint at all,
  // which is exactly why the burst + share channel carries the decision.
  function classCarriesMarker() {
    const cls = document.documentElement && document.documentElement.classList;
    if (!cls) return false;
    return cls.contains("translated-ltr") || cls.contains("translated-rtl");
  }

  if (classCarriesMarker()) markerSeen = true;

  const htmlObserver = new MutationObserver((muts) => {
    let touched = false;
    for (let i = 0; i < muts.length; i++) {
      const m = muts[i];
      // NB: attribute mutations carry type "attributes" (plural).
      if (m.type !== "attributes") continue;
      if (m.attributeName === "class" && classCarriesMarker()) markerSeen = true;
      if (m.attributeName === "class" || m.attributeName === "lang") touched = true;
    }
    if (touched) scheduleSettle();
  });
  if (document.documentElement) {
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "lang"]
    });
  }

  // ── Baseline: the page's own share at load ──
  // Sampled once, after load (+300ms so the engine's own boot pass and
  // late stylesheets have settled), with a hard cap for SPAs whose load
  // event never fires. First reader wins; idempotent after that.
  function takeBaseline() {
    if (baselineShare !== null) return;
    baselineShare = measureShare().share;
    recompute();
  }
  if (document.readyState === "complete") {
    setTimeout(takeBaseline, 300);
  } else {
    window.addEventListener("load", () => setTimeout(takeBaseline, 300), { once: true });
  }
  setTimeout(takeBaseline, 4000); // cap: never wait forever on 'load'

  // ── The published surface ─────────────────────────────────────────────
  // Consumed by the Google mirror gate (google.js). Frozen and minimal:
  // one boolean of truth, one subscription. The gate keeps its own
  // per-site switch — a site the user turned off never mirrors, whatever
  // the translation state says.
  globalThis.RASTYAR_TRANSLATE = Object.freeze({
    isTranslatedPersian: () => translatedPersian,
    onPersianChange(fn) {
      if (typeof fn === "function") listeners.push(fn);
    }
  });
})();
