// Rastyar — Google mirror (beta module).
//
// A Persian search should read as a fully RTL page — the way Google's own
// Persian UI already does (an html dir="rtl" document). While the query is
// Persian this module turns the page into exactly that: logo, search bar, tab
// strip (All / Images / Videos / News …), filter chips, results and
// suggestions all anchor to the right edge — and the results column, which
// Google centers with auto margins, is re-anchored flush right instead of
// hanging in the middle of the page (see google.css).
//
// Language-aware: the mirror follows the query — a submitted query (the
// q= parameter) is the page's truth; on the homepage the live search box
// decides, so typing Persian flips the whole page before submitting. The
// first strong letter decides (a Persian letter before the first Latin
// one), or Persian letters strictly outnumbering Latin ones — the same
// first-strong rule the paragraph engine applies to prose. An English
// query keeps the page exactly as Google drew it — UNLESS the browser
// translated the page into Persian (Chrome's built-in translate): a
// translated-Persian page is as Persian as a Persian query, and it is
// mirrored too, then un-mirrored when the user reverts the translation.
// The per-site toggle (Alt+R / popup) is the master switch: site off →
// never mirrored.
//
// Scope: bare/www google.* search pages only (/search, /, /webhp —
// including AI Mode's /search?…&udm=50) — never the app subdomains (mail,
// drive, maps, accounts, consent…), never iframes, never any other site.
// Pages Google itself already serves RTL are a strict no-op (see below).
(() => {
  const RS = globalThis.RASTYAR_SETTINGS;
  if (!RS || !chrome || !chrome.storage) return;

  // The translation bridge (content/translate.js): a page the browser
  // translated INTO Persian is treated as Persian by this gate exactly
  // like a Persian query. Absent on builds without the bridge — the gate
  // then relies on the query alone.
  const TRT = globalThis.RASTYAR_TRANSLATE;

  // Google web-search hosts, exact: www.google.com / google.de /
  // google.co.uk / google.com.tr … — app and service subdomains (mail,
  // drive, maps, consent, accounts, …) never match and are never mirrored.
  const SEARCH_HOST_RE = /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/;

  const host = location.hostname;
  if (!SEARCH_HOST_RE.test(host)) return;

  // Search pages: /search?q=…  |  homepage: /  or /webhp
  const path = location.pathname;
  const isSearch = path.startsWith("/search") || path === "/" || path.startsWith("/webhp");
  if (!isSearch) return;

  // Only the top frame mirrors; embedded google frames keep their own layout.
  try {
    if (window.self !== window.top) return;
  } catch {
    return;
  }

  // Google's own RTL UIs (hl=fa, hl=ar …) ship dir="rtl" in the source:
  // Google already mirrored the page exactly as intended — knowledge panel,
  // column geometry, everything. This module is a STRICT no-op there: no
  // class, no CSS, no observers — never distort a page Google got right.
  if (document.documentElement && document.documentElement.getAttribute("dir") === "rtl") return;

  // ── Is the query Persian? ─────────────────────────────────────────────
  // Arabic-script letters vs Latin/Greek/Cyrillic… — digits and punctuation
  // are neutral and never vote (the engine's own first-strong rule).
  const RTL_RE = /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LTR_RE = /[A-Za-z\u00C0-\u024F\u0370-\u04FF\u0900-\u109F\u1100-\u137F\u13A0-\u1FFF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF21-\uFF3A\uFF41-\uFF5A]/;

  function queryDir(text) {
    const s = String(text || "");
    let first = null, rtl = 0, ltr = 0;
    for (const ch of s) {
      if (RTL_RE.test(ch)) { if (!first) first = "rtl"; rtl++; }
      else if (LTR_RE.test(ch)) { if (!first) first = "ltr"; ltr++; }
    }
    if (first === "rtl" || rtl > ltr) return "rtl";
    if (ltr > 0) return "ltr";
    return null; // digits/punctuation only — no language signal
  }

  // Live signal: a submitted query (the q= URL parameter) is the page's
  // truth — the box was pre-filled from it. Without one (the homepage) the
  // live search box is the signal, so typing flips the page before the
  // query is even submitted.
  function liveQueryDir() {
    try {
      if (/[?&]q=/.test(location.search)) {
        return queryDir(new URLSearchParams(location.search).get("q"));
      }
    } catch {
      // fall through to the live box
    }
    try {
      const boxes = document.querySelectorAll('textarea[name="q"], input[name="q"]');
      for (const b of boxes) {
        if ((b.type || "").toLowerCase() === "hidden") continue;
        if (!b.getClientRects().length) continue;
        const d = queryDir(b.value);
        if (d) return d;
      }
    } catch {
      // very early DOM — nothing readable yet
    }
    return null;
  }

  let prevDir = null;   // dir attribute value before we first touched it
  let enabled = false;  // live state

  function desiredOn(res) {
    res = res || {};
    const alwaysOn = res.alwaysOn !== undefined ? res.alwaysOn : true;
    if (!RS.effectiveRtl(res.siteStates, host, alwaysOn)) return false;
    // Persian query — or a page the browser translated into Persian.
    return (
      liveQueryDir() === "rtl" ||
      Boolean(TRT && TRT.isTranslatedPersian && TRT.isTranslatedPersian())
    );
  }

  function setOn(on) {
    const html = document.documentElement;
    if (!html) return;
    if (on) {
      // A page that carries dir="rtl" we did NOT set (Google's own RTL
      // UI, possibly assigned by its boot script after load) is already
      // mirrored by Google itself — leave it pixel-exactly as drawn.
      const owned = html.classList.contains("rastyar-g");
      if (html.getAttribute("dir") === "rtl" && !owned) {
        enabled = false;
        return;
      }
      // Record the page's own dir exactly once, before the first flip —
      // whatever it was (ltr, absent) is restored verbatim on revert.
      if (!owned) prevDir = html.getAttribute("dir");
      html.setAttribute("dir", "rtl");
      html.classList.add("rastyar-g");
      enabled = true;
    } else if (html.classList.contains("rastyar-g")) {
      if (prevDir == null) html.removeAttribute("dir");
      else html.setAttribute("dir", prevDir);
      html.classList.remove("rastyar-g");
      enabled = false;
    } else {
      enabled = false;
    }
  }

  function refresh() {
    try {
      chrome.storage.sync.get(["alwaysOn", "siteStates"], (res) => {
        if (chrome.runtime.lastError) return;
        setOn(desiredOn(res));
      });
    } catch {
      // Restricted context — leave the page untouched.
    }
  }

  // Google's own boot script may (re)set dir after us — re-assert the mirror
  // whenever it changes away from rtl while the mirror is active. Setting
  // dir again does not loop: the observer only fires on an actual change.
  const guard = new MutationObserver(() => {
    if (!enabled) return;
    const html = document.documentElement;
    if (html && html.getAttribute("dir") !== "rtl") {
      html.setAttribute("dir", "rtl");
    }
  });

  function start() {
    const html = document.documentElement;
    if (!html) return;
    guard.observe(html, { attributes: true, attributeFilter: ["dir"] });
    // Translation flips arrive from the bridge (page translated / reverted).
    if (TRT && typeof TRT.onPersianChange === "function") {
      TRT.onPersianChange(() => refresh());
    }
    refresh();
  }

  // Live typing: re-judge the language as the query is edited, so the page
  // flips between LTR and RTL while the user types — before submitting.
  let revalTimer = null;
  document.addEventListener("input", (ev) => {
    const t = ev && ev.target;
    if (!t || !t.getAttribute || t.getAttribute("name") !== "q") return;
    if (revalTimer) clearTimeout(revalTimer);
    revalTimer = setTimeout(refresh, 200);
  }, true);

  // Popup per-site controls and Alt+R write chrome.storage — the mirror
  // follows the same source of truth as the paragraph engine.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if ("alwaysOn" in changes || "siteStates" in changes) refresh();
  });

  if (document.documentElement) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
