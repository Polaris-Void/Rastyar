// Rastyar — Google search, right-anchored (beta module).
//
// A Persian search should read from the right edge, the way Google's own
// Persian UI already does. Google, however, serves a Persian search to a
// non-Persian browser locale as an LTR page: the results column hangs
// centered on the left half, the tab strip reads from the left, and a
// page that is otherwise Persian reads from the wrong edge.
//
// This module re-anchors that page in the extension's own spirit — the
// layout is never flipped on a plain results page:
//
//   • the SERP keeps Google's own LTR skeleton exactly: the logo, the
//     search bar and the account / Google-apps / share cluster stay
//     precisely where Google drew them (top-left logo, top-right tools);
//   • the content rail moves to the right edge: the results column,
//     which Google centers with auto margins, is re-anchored flush right
//     (google.css), the tab strip (All / Images / Videos …) and the
//     filter-chip strip re-order from the right edge of their strips,
//     and the search-bar wrapper slides toward the right (stopping
//     short of the tools corner, never colliding with it);
//   • TEXT alignment stays the paragraph engine's job: Persian
//     paragraphs right-align, English paragraphs keep Google's own
//     left alignment — on the very same page (a Latin query with
//     Persian results is the canonical case: "zoomit.ir");
//   • the search box follows its OWN query: a Persian query anchors its
//     text at the right edge of the box; a Latin query keeps the box
//     exactly as Google drew it.
//
// Language-aware, three signals (whichever speaks first):
//   1. a submitted query (the q= parameter) — the page's truth; on the
//      homepage the live search box decides, so typing Persian anchors
//      the page before submitting;
//   2. the ORGANIC RESULTS themselves — a Latin query can still carry
//      Persian results ("zoomit.ir"); the results' own text votes with
//      the same first-strong rule the engine applies to prose;
//   3. a page the browser TRANSLATED into Persian (Chrome's built-in
//      translate — see content/translate.js): a translated-Persian page
//      is as Persian as a Persian query.
// An English page (English query, English results) stays untouched.
// The per-site toggle (Alt+R / popup) is the master switch: site off →
// never anchored.
//
// Pages that keep the classic FULL mirror (document flip, as before):
// the homepage and the AI Mode / immersive views (udm=…) — their chat
// columns and centered designs are anchored by the flip exactly as
// always; a Google UI that already ships dir="rtl" is a strict no-op.
//
// Scope: bare/www google.* search pages only (/search, /, /webhp) —
// never the app subdomains (mail, drive, maps, accounts, consent…),
// never iframes, never any other site.
(() => {
  const RS = globalThis.RASTYAR_SETTINGS;
  if (!RS || !chrome || !chrome.storage) return;

  // The translation bridge (content/translate.js): a page the browser
  // translated INTO Persian is treated as Persian by this gate exactly
  // like a Persian query. Absent on builds without the bridge — the gate
  // then relies on the query and the results alone.
  const TRT = globalThis.RASTYAR_TRANSLATE;

  // Google web-search hosts, exact: www.google.com / google.de /
  // google.co.uk / google.com.tr … — app and service subdomains (mail,
  // drive, maps, consent, accounts, …) never match and are never touched.
  const SEARCH_HOST_RE = /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/;

  const host = location.hostname;
  if (!SEARCH_HOST_RE.test(host)) return;

  // Search pages: /search?q=…  |  homepage: /  or /webhp
  const path = location.pathname;
  const isSearch = path.startsWith("/search") || path === "/" || path.startsWith("/webhp");
  if (!isSearch) return;

  // Only the top frame; embedded google frames keep their own layout.
  try {
    if (window.self !== window.top) return;
  } catch {
    return;
  }

  // Google's own RTL UIs (hl=fa, hl=ar …) ship dir="rtl" in the source:
  // Google already mirrored the page exactly as intended. This module is
  // a STRICT no-op there: no class, no CSS, no observers — never distort
  // a page Google got right.
  if (document.documentElement && document.documentElement.getAttribute("dir") === "rtl") return;

  // ── Page variants ────────────────────────────────────────────────────
  // A plain results page ("/search" without a udm= view) is re-anchored
  // with margins and row order alone — the document itself never flips.
  // The homepage and the udm views (AI Mode / immersive) keep the
  // classic document flip. Recomputed live: a soft navigation can move
  // the page between the two families.
  function serpNow() {
    return location.pathname.startsWith("/search") && !/[?&]udm=/.test(location.search);
  }

  // ── Is the text Persian? ──────────────────────────────────────────────
  // Arabic-script letters vs Latin/Greek/Cyrillic… — digits and
  // punctuation are neutral and never vote (the engine's first-strong
  // rule, by count).
  const RTL_RE = /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LTR_RE = /[A-Za-z\u00C0-\u024F\u0370-\u04FF\u0900-\u109F\u1100-\u137F\u13A0-\u1FFF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF21-\uFF3A\uFF41-\uFF5A]/;

  function textDir(text) {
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

  // Signal 1 — the live query: a submitted query (the q= URL parameter)
  // is the page's truth — the box was pre-filled from it. Without one
  // (the homepage) the live search box is the signal, so typing anchors
  // the page before the query is even submitted.
  function liveQueryDir() {
    try {
      if (/[?&]q=/.test(location.search)) {
        return textDir(new URLSearchParams(location.search).get("q"));
      }
    } catch {
      // fall through to the live box
    }
    try {
      const boxes = document.querySelectorAll('textarea[name="q"], input[name="q"]');
      for (const b of boxes) {
        if ((b.type || "").toLowerCase() === "hidden") continue;
        if (!b.getClientRects().length) continue;
        const d = textDir(b.value);
        if (d) return d;
      }
    } catch {
      // very early DOM — nothing readable yet
    }
    return null;
  }

  // Signal 2 — the organic results themselves: a Latin query can still
  // carry Persian results. The results column's own text votes with the
  // same first-strong rule; a sample that has not rendered yet (or is
  // too thin to judge) returns null and keeps the page untouched until
  // the results arrive.
  function resultsDir() {
    if (!document.body) return { dir: null, len: 0 };
    let root = null;
    try {
      root = document.querySelector("#rso, #search, #center_col");
    } catch {
      return { dir: null, len: 0 };
    }
    if (!root) return { dir: null, len: 0 };
    let text = "";
    try {
      text = root.textContent || "";
    } catch {
      return { dir: null, len: 0 };
    }
    const len = text.replace(/\s+/g, " ").trim().length;
    if (len < 120) return { dir: null, len }; // nothing judge-able yet
    return { dir: textDir(text.slice(0, 4000)), len };
  }

  let prevDir = null;   // dir attribute value before we first touched it
  let enabled = false;  // live state

  function desiredOn(res) {
    res = res || {};
    const alwaysOn = res.alwaysOn !== undefined ? res.alwaysOn : true;
    if (!RS.effectiveRtl(res.siteStates, host, alwaysOn)) return false;
    const qd = liveQueryDir();
    if (qd === "rtl") return true; // a Persian query is the page's truth
    // a page the browser translated into Persian is just as Persian
    if (TRT && TRT.isTranslatedPersian && TRT.isTranslatedPersian()) return true;
    // otherwise the organic results may still vote — a Latin query with
    // Persian results ("zoomit.ir") anchors right; the homepage has no
    // results to vote and stays untouched until a query exists.
    if (path.startsWith("/search")) return resultsDir().dir === "rtl";
    return false;
  }

  // Markers on <html>:
  //   rastyar-g    — the anchor is active (drives google.css)
  //   rastyar-serp — a plain results page (the search-bar slide applies)
  //   rastyar-gq   — the live query itself is RTL (the search box and
  //                  the suggestions anchor their text right)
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
      const flip = !serpNow();
      if (flip) html.setAttribute("dir", "rtl");
      html.classList.add("rastyar-g");
      html.classList.toggle("rastyar-serp", serpNow());
      html.classList.toggle("rastyar-gq", liveQueryDir() === "rtl");
      enabled = true;
    } else if (html.classList.contains("rastyar-g")) {
      const flip = !serpNow();
      if (flip && prevDir == null) html.removeAttribute("dir");
      else if (flip) html.setAttribute("dir", prevDir);
      html.classList.remove("rastyar-g", "rastyar-serp", "rastyar-gq");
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

  // Google's own boot script may (re)set dir after us — re-assert the
  // flip whenever it changes away from rtl while the flip is active
  // (plain SERPs never carry a dir — serpNow() keeps the observer from
  // ever writing one onto them). Setting dir again does not loop: the
  // observer only fires on an actual change.
  const guard = new MutationObserver(() => {
    if (!enabled || !serpNow()) return;
    const html = document.documentElement;
    if (html && html.getAttribute("dir") !== "rtl") {
      html.setAttribute("dir", "rtl");
    }
  });

  // ── The results watcher + soft-navigation poll ────────────────────────
  // Google streams results in after load and rewrites the URL on soft
  // navigations (new query, filters) without reloading the document. A
  // cheap 800ms tick covers both: the URL change re-runs the whole gate,
  // and — while a results verdict is still pending — the results text
  // is re-sampled until it is long enough to judge and agrees with
  // itself on two consecutive ticks.
  let lastHref = location.href;
  let resultsArmed = serpNow();
  let pendingDir = null;
  let ticks = 0;

  setInterval(() => {
    try {
      if (location.href !== lastHref) {
        lastHref = location.href;
        resultsArmed = serpNow();
        pendingDir = null;
        ticks = 0;
        refresh();
        return;
      }
      if (!resultsArmed) return;
      ticks++;
      const r = resultsDir();
      if (r.len >= 400 && r.dir !== null && r.dir === pendingDir) {
        resultsArmed = false;
        refresh();
      } else if (r.dir !== null) {
        pendingDir = r.dir;
      }
      if (ticks > 40) resultsArmed = false; // ~32s cap — stop watching
    } catch {
      // never let the poll throw
    }
  }, 800);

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

  // Live typing: re-judge the language as the query is edited, so the
  // page re-anchors between LTR and RTL while the user types — before
  // submitting.
  let revalTimer = null;
  document.addEventListener("input", (ev) => {
    const t = ev && ev.target;
    if (!t || !t.getAttribute || t.getAttribute("name") !== "q") return;
    if (revalTimer) clearTimeout(revalTimer);
    revalTimer = setTimeout(refresh, 200);
  }, true);

  // Popup per-site controls and Alt+R write chrome.storage — the anchor
  // follows the same source of truth as the paragraph engine.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if ("alwaysOn" in changes || "siteStates" in changes) refresh();
  });

  if (document.documentElement) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
