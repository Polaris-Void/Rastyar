// Rastyar — the translation bridge.
//
// When the browser translates the whole page into Persian, the DOM is
// rewritten in place: dozens of text nodes receive Persian data within
// about a second, with no events. The paragraph engine already
// re-judges every text change it observes, so translated paragraphs
// are fixed live, one by one. This bridge is the guarantee on top: a
// translation-shaped burst (many in-place text rewrites landing close
// together, or the classic translated-* fingerprint appearing on
// <html>) schedules ONE silent full re-sweep after the stream goes
// quiet, so no translated paragraph can slip through — and reverting
// to the original language strips every mark again the same way.
// Ordinary SPA churn never triggers it: structural edits alone do not
// count, only mass in-place text rewrites do.
(() => {
  // Re-injection from the popup must not register a second listener.
  if (window.__rastyarTranslateLoaded) return;
  const ENG = globalThis.RASTYAR_ENGINE; // published by content.js
  if (!ENG) return;
  window.__rastyarTranslateLoaded = true;

  const BURST_WINDOW_MS = 1200;
  const BURST_CHAR_DATA = 30; // in-place text rewrites = translation signature
  const QUIET_MS = 700;
  const MIN_INTERVAL_MS = 2000;

  let burstChars = 0;
  let lastBatchAt = 0;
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
    // The engine no-ops this when the scanner is off, so the per-site
    // toggle stays the master switch it always was.
    ENG.resweep();
  }

  ENG.onBatch((summary) => {
    if (!summary || !summary.charData) return;
    const now = performance.now();
    if (now - lastBatchAt > BURST_WINDOW_MS) burstChars = 0;
    lastBatchAt = now;
    burstChars += summary.charData;
    if (burstChars >= BURST_CHAR_DATA) scheduleSettle();
  });

  // Classic translate features stamp <html> with translated-ltr/rtl.
  // The fingerprint is only a trigger — the re-sweep judges the text
  // itself, so a marker without Persian text changes nothing.
  function classCarriesMarker() {
    const cls = document.documentElement && document.documentElement.classList;
    return Boolean(cls && (cls.contains("translated-ltr") || cls.contains("translated-rtl")));
  }

  let markerSeen = classCarriesMarker();
  if (document.documentElement) {
    const htmlObserver = new MutationObserver(() => {
      const seen = classCarriesMarker();
      if (seen !== markerSeen) {
        markerSeen = seen;
        scheduleSettle();
      }
    });
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"]
    });
  }
})();
