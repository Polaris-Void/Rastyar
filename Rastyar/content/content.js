// Rastyar — smart bidirectional layout engine.
//
// Every activation path (global always-on, per-site override, keyboard
// shortcut) runs the same paragraph-level engine:
//
//   • a block containing ANY strong Persian/RTL letter flows RTL — mixed
//     Persian + English text is therefore RTL;
//   • a block with no Persian letters keeps the site's own alignment — the
//     engine never overrides text-align of English text, so a deliberately
//     right-aligned English block stays exactly as the designer drew it;
//   • centered/justified Persian keeps its alignment; only the base
//     direction (and start-alignment of left-aligned Persian) is corrected;
//   • blocks with no strong letters (numbers, symbols) are never touched.
//
// Verdicts are computed in two phases — every read happens before the first
// write — so no block is judged against a direction an earlier class made it
// inherit, and the browser recalculates styles once, not per block.
(() => {
  if (window.__rastyarLoaded) return;
  window.__rastyarLoaded = true;

  const RS = globalThis.RASTYAR_SETTINGS;
  const FONT_CATALOG = (globalThis.RASTYAR_FONTS && globalThis.RASTYAR_FONTS.FONTS) || {};
  const DEFAULT_FONT = { family: "vazirmatn", skipIcons: true, skipCode: true };

  const FONT_STYLE_ID = "rastyar-font-style";
  const FONT_FALLBACK = "Tahoma, 'Segoe UI', system-ui, -apple-system, sans-serif";

  // Class-name heuristics for popular icon fonts — these elements keep their own font.
  const ICON_CLASS_HEURISTICS = ["icon", "Icon", "fa-", "mdi", "glyph", "ligature"];

  const SITE_KEY = RS.siteKey(location.hostname);

  // ───────────────────────── Settings (chrome.storage.sync) ─────────────────────────
  //
  // Two independent axes, each "global switch + per-site exceptions":
  //   direction: alwaysOn            ↼ siteStates[host].rtl
  //   fonts:     fontsEnabled        ↼ siteStates[host].font
  let alwaysOn = true;
  let fontsEnabled = true;
  let siteStates = {};
  let currentAnimation = "blur";
  let currentShortcut = {
    key: "KeyR",
    display: "Alt + R",
    altKey: true,
    ctrlKey: false,
    shiftKey: false,
    metaKey: false
  };
  let currentFont = { ...DEFAULT_FONT };

  let isEnabled = false; // live: the smart engine is running on this page
  let toastTimer = null;

  const BLOCK_TAGS = new Set([
    "P", "H1", "H2", "H3", "H4", "H5", "H6",
    "LI", "BLOCKQUOTE", "FIGCAPTION", "DT", "DD",
    "TD", "TH", "CAPTION", "LABEL", "SUMMARY", "TEXTAREA",
    "ADDRESS", "LEGEND"
  ]);

  const CONTAINER_TEXT_TAGS = new Set([
    "DIV", "SPAN", "SECTION", "ARTICLE", "MAIN", "ASIDE"
  ]);

  // Nearest block a text change belongs to (re-judged after mutations).
  const LEAF_BLOCK_SELECTOR =
    "p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dt, dd, td, th, caption, label, summary, textarea, address, legend, [contenteditable]";

  const SKIP_TAGS = new Set([
    "PRE", "CODE", "KBD", "SAMP", "VAR",
    "SCRIPT", "STYLE", "NOSCRIPT", "SVG", "CANVAS",
    "MATH", "VIDEO", "AUDIO", "IFRAME", "IMG", "BUTTON",
    "SELECT", "OPTION",
    // Navigation landmarks hold link lists, not prose — and the ancestor
    // selector already exempts them for outside-root nodes, so the walker
    // must prune them too for the same rule everywhere.
    "NAV"
  ]);

  const INPUT_TEXT_TYPES = new Set([
    "text", "search", "email", "url", "tel", ""
  ]);

  // ARIA roles that mark regions whose text must never be re-flowed.
  const SKIP_ROLES = new Set(["navigation", "menubar", "menu", "toolbar", "statusbar"]);

  // Ancestor selector used ONCE per applyBidiLayout call for the root node only —
  // the TreeWalker prunes skipped subtrees, so descendants never need a
  // closest() walk.
  const SKIP_ANCESTOR_SELECTOR =
    "pre, code, kbd, samp, svg, nav, [role='navigation'], [role='menubar'], [role='menu'], [role='toolbar'], .CodeMirror, .monaco-editor, .ace_editor, [data-rastyar-ignore]";

  const ALL_ANIM_CLASSES = [
    "rastyar-anim-fade",
    "rastyar-anim-glitch",
    "rastyar-anim-blur",
    "rastyar-anim-wave",
    "rastyar-anim-slide"
  ];

  function safeSendMessage(msg) {
    try {
      if (!chrome.runtime || !chrome.runtime.id) return;
      chrome.runtime.sendMessage(msg, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore invalidated extension context
    }
  }

  // ───────────────────────── Script detection ─────────────────────────
  //
  // Only strong characters vote — letters decide, everything else (digits,
  // punctuation, combining marks, emoji, symbols) is neutral. A single
  // strong RTL letter anywhere in the block makes it RTL (mixed
  // Persian + English text is RTL by definition).

  // Hebrew, Arabic, Syriac, Thaana, Nko, Samaritan, Mandaic + presentation forms
  const RTL_RANGES = [
    [0x0590, 0x08ff],
    [0xfb50, 0xfdff],
    [0xfe70, 0xfeff]
  ];

  // Arabic-script punctuation, signs, digits and combining marks — neutral
  // in the Unicode Bidirectional Algorithm, so they must not vote.
  const ARABIC_NEUTRAL_RANGES = [
    [0x0600, 0x0605], [0x060c, 0x060d], [0x061b, 0x061f],
    [0x064b, 0x065f], [0x0660, 0x066d], [0x0670, 0x0670],
    [0x06d6, 0x06d8], [0x06dd, 0x06ed], [0x06f0, 0x06f9],
    [0x0890, 0x0891], [0x08e2, 0x08ff]
  ];

  // Native pre-filters: a block with no Arabic-script character can never be
  // RTL; one with no letters at all is left exactly as the site drew it.
  const RTL_HINT_RE = /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LTR_HINT_RE = /[A-Za-z\u00C0-\u024F\u0370-\u04FF\u0900-\u109F\u1100-\u137F\u13A0-\u1FFF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF21-\uFF3A\uFF41-\uFF5A]/;

  // Generous cap — effectively scans whole blocks, only bounding huge pages.
  const MAX_DETECT_CHARS = 20000;

  // Ranges are sorted, so the scan stops at the first range past the value.
  function inRanges(c, ranges) {
    for (let i = 0; i < ranges.length; i++) {
      if (c < ranges[i][0]) return false;
      if (c <= ranges[i][1]) return true;
    }
    return false;
  }

  // 1 = strong RTL letter, 0 = neutral or non-RTL
  function isStrongRtl(c) {
    if (c < 0x0590) return false;
    if (!inRanges(c, RTL_RANGES)) return false;
    return !inRanges(c, ARABIC_NEUTRAL_RANGES);
  }

  // "rtl" | "ltr" | null. RTL wins on the FIRST strong Persian/Arabic letter
  // (early exit); otherwise any strong LTR letter makes the block LTR; blocks
  // with no letters at all return null and are never touched.
  function detectBlockDir(text) {
    if (!text) return null;
    if (RTL_HINT_RE.test(text)) {
      const max = Math.min(text.length, MAX_DETECT_CHARS);
      for (let i = 0; i < max; i++) {
        if (isStrongRtl(text.charCodeAt(i))) return "rtl";
      }
    }
    return LTR_HINT_RE.test(text) ? "ltr" : null;
  }

  // Text of a leaf block without the source of inline scripts/styles, which
  // would otherwise outvote the visible text on script-heavy pages.
  const NON_TEXT_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
  const NON_TEXT_SELECTOR = "script, style, noscript, template";

  function visibleText(node) {
    let out = "";
    for (let i = 0; i < node.childNodes.length; i++) {
      const child = node.childNodes[i];
      if (child.nodeType === Node.TEXT_NODE) {
        out += child.nodeValue;
      } else if (child.nodeType === Node.ELEMENT_NODE && !NON_TEXT_TAGS.has(child.tagName)) {
        out += visibleText(child);
      }
    }
    return out;
  }

  // The text a block is judged by: containers vote with the text they own
  // directly (nested blocks vote for themselves), leaf blocks with their full
  // text, inputs with their value or placeholder.
  function elementText(el) {
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") {
      return String(el.value || el.placeholder || "");
    }
    if (el.isContentEditable) return el.textContent || "";
    if (CONTAINER_TEXT_TAGS.has(tag)) {
      let direct = "";
      for (let i = 0; i < el.childNodes.length; i++) {
        const node = el.childNodes[i];
        if (node.nodeType === Node.TEXT_NODE) direct += node.nodeValue;
      }
      return direct;
    }
    // Fast path: no inline code inside → textContent is exact.
    return el.querySelector(NON_TEXT_SELECTOR) ? visibleText(el) : (el.textContent || "");
  }

  // ───────────────────────── Font override ─────────────────────────

  // One :not() carrying a selector list (Chrome 88+) — a single compound
  // selector instead of a long chain of :not() pseudo-classes, which is
  // cheaper for the style engine on large pages.
  function fontExclusionSelector(font) {
    const nots = ["svg", "path", "use"];
    if (font.skipIcons) {
      nots.push(
        ".material-icons",
        ".material-symbols-outlined",
        ".glyphicon",
        "[data-lucide]"
      );
      for (const hint of ICON_CLASS_HEURISTICS) {
        nots.push(`[class*="${hint}"]`);
      }
    }
    if (font.skipCode) {
      nots.push("pre", "code", "kbd", "samp", "var");
      nots.push(".CodeMirror", ".monaco-editor", ".ace_editor");
    }
    return `:not(${nots.join(", ")})`;
  }

  function buildFontCSS(font) {
    const def = FONT_CATALOG[font.family];
    if (!def) return null;
    let regularUrl;
    let boldUrl;
    try {
      regularUrl = chrome.runtime.getURL(def.files[400]);
      boldUrl = chrome.runtime.getURL(def.files[700]);
    } catch {
      return null;
    }
    const family = def.cssFamily;
    const nots = fontExclusionSelector(font);
    return [
      `@font-face { font-family: '${family}'; font-style: normal; font-weight: 400; font-display: swap; src: url('${regularUrl}') format('woff2'); }`,
      `@font-face { font-family: '${family}'; font-style: normal; font-weight: 700; font-display: swap; src: url('${boldUrl}') format('woff2'); }`,
      `html { font-family: '${family}', ${FONT_FALLBACK} !important; }`,
      `html body, html body *${nots} { font-family: '${family}', ${FONT_FALLBACK} !important; }`
    ].join("\n");
  }

  // The font feature is enabled on this page only when the effective font
  // state is on (per-site override, else the global switch) AND a real font
  // family is selected.
  function fontActive() {
    const family = currentFont && currentFont.family;
    if (!family || family === "none" || !FONT_CATALOG[family]) return false;
    return RS.effectiveFont(siteStates, SITE_KEY, fontsEnabled);
  }

  function applyFont() {
    let styleEl = document.getElementById(FONT_STYLE_ID);
    if (!fontActive()) {
      if (styleEl) styleEl.remove();
      return;
    }
    const css = buildFontCSS(currentFont);
    if (!css) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = FONT_STYLE_ID;
      styleEl.setAttribute("data-rastyar-font", "true");
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = css;
  }

  // ───────────────────────── Effective state & storage ─────────────────────────

  function rtlActive() {
    return RS.effectiveRtl(siteStates, SITE_KEY, alwaysOn);
  }

  // animate: user-driven changes animate the corrected blocks; the boot pass
  // (and late storage syncs) apply silently so the first paint is final.
  function applyAll(animate = false) {
    applyFont();
    const next = rtlActive();
    if (next !== isEnabled) {
      setEnabled(next, false, animate);
    }
  }

  function broadcastState() {
    safeSendMessage({
      type: "RASTYAR_STATE",
      enabled: isEnabled,
      fontEnabled: fontActive()
    });
  }

  const STORE_KEYS = ["alwaysOn", "fontsEnabled", "animation", "shortcut", "siteStates", "font"];

  function syncFromStorage(animate = false, done) {
    const apply = () => {
      applyAll(animate);
      broadcastState();
      if (done) done();
    };
    try {
      if (!(chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.sync)) {
        apply();
        return;
      }
      chrome.storage.sync.get(STORE_KEYS, (res) => {
        if (!chrome.runtime.lastError && res) {
          if (res.alwaysOn !== undefined) alwaysOn = Boolean(res.alwaysOn);
          if (res.fontsEnabled !== undefined) fontsEnabled = Boolean(res.fontsEnabled);
          if (res.animation) currentAnimation = res.animation;
          if (res.shortcut) currentShortcut = res.shortcut;
          siteStates = RS.normalizeSiteStates(res.siteStates);
          if (res.font && typeof res.font === "object") {
            currentFont = { ...DEFAULT_FONT, ...res.font };
          }
        }
        apply();
      });
    } catch {
      apply();
    }
  }

  // ───────────────────────── Element targeting ─────────────────────────

  const MARKER_CLASS = "rastyar-block";
  const RTL_CLASS = "rastyar-rtl";
  const LTR_CLASS = "rastyar-ltr";
  const ALIGN_CLASS = "rastyar-align";
  // Pin the site's *resolved* alignment when a direction flip would otherwise
  // move a start/end-aligned Latin block (start follows direction).
  const ALIGN_RIGHT_CLASS = "rastyar-align-right";
  const ALIGN_LEFT_CLASS = "rastyar-align-left";
  const BIDI_CLASSES = [
    MARKER_CLASS, RTL_CLASS, LTR_CLASS, ALIGN_CLASS, ALIGN_RIGHT_CLASS, ALIGN_LEFT_CLASS
  ];

  // Deliberate centering/justification is preserved; only the direction (and
  // start-alignment) of a Persian block is ever corrected.
  const PRESERVED_ALIGNMENTS = new Set([
    "center", "justify", "justify-all", "-webkit-center", "match-parent"
  ]);

  // Light, O(1) self-check — ancestors are guaranteed clean inside the walker
  // because skipped subtrees are pruned with FILTER_REJECT.
  function isSkippedElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    if (el.id === "rastyar-toast") return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.hasAttribute("data-rastyar-ignore")) return true;
    return false;
  }

  // Walker-level check: reject (and prune) skipped subtrees and ARIA regions.
  function isSkippedSubtreeRoot(el) {
    if (isSkippedElement(el)) return true;
    const role = el.getAttribute("role");
    return role ? SKIP_ROLES.has(role) : false;
  }

  // Full check for a node handed in from the outside (body / mutation target),
  // whose ancestors were never visited by the walker.
  function isInSkippedContext(el) {
    if (isSkippedElement(el)) return true;
    try {
      return Boolean(el.closest(SKIP_ANCESTOR_SELECTOR));
    } catch {
      return false;
    }
  }

  // Tag-level candidacy — cheap, no layout access. Leaf blocks, text inputs,
  // editable regions and containers that own text directly.
  function isCandidateTag(el) {
    const tag = el.tagName;
    if (BLOCK_TAGS.has(tag) || CONTAINER_TEXT_TAGS.has(tag)) return true;
    if (tag === "INPUT") {
      return INPUT_TEXT_TYPES.has((el.getAttribute("type") || "").toLowerCase());
    }
    return el.isContentEditable === true;
  }

  // Layout containers must never be re-flowed: direction would reorder their
  // flex items / grid cells / table rows.
  function isUnsafeLayout(disp) {
    return (
      !disp ||
      disp === "contents" ||
      disp.includes("flex") ||
      disp.includes("grid") ||
      disp === "table" ||
      disp === "inline-table"
    );
  }

  // Rendered = has a layout box. Content hidden by display:none (here or in
  // an ancestor) is deferred; it is judged the moment it becomes visible.
  function isRendered(el, disp) {
    if (disp === "none") return false;
    return typeof el.checkVisibility !== "function" || el.checkVisibility();
  }

  // Alignments that are direction-agnostic design choices — never overridden.
  function isPreservedAlign(align) {
    return PRESERVED_ALIGNMENTS.has(align);
  }

  // true when the computed alignment already means "start" for that direction.
  function isStartAligned(align, dir) {
    if (align === "start") return true;
    return dir === "rtl"
      ? align === "right" || align === "-webkit-right"
      : align === "left" || align === "-webkit-left";
  }

  // ───────────────────────── Bidirectional layout engine ─────────────────────────

  // Style-based verdict for a block WITHOUT our classes on it (never marked,
  // or freshly stripped so the computed style tells the site's truth).
  function judgeUnmarked(el, dir) {
    const style = window.getComputedStyle(el);
    const disp = style.display || "";
    const align = style.textAlign;
    // Layout containers must never be re-flowed — undo rather than reflow.
    if (isUnsafeLayout(disp)) return null;
    // Hidden content is deferred; it is judged the moment it becomes visible.
    if (!isRendered(el, disp)) {
      trackHidden(el);
      return null;
    }
    if (dir === "rtl") {
      // Persian block: flow RTL. Its alignment is only corrected when the
      // site left-aligned it; center/justify/start/right are kept as-is.
      const dirOk = style.direction === "rtl";
      const alignOk = isPreservedAlign(align) || isStartAligned(align, "rtl");
      if (dirOk && alignOk) return null; // already right → completely untouched
      return { el, dir, addAlign: !alignOk };
    }
    // Latin block: ONLY the base direction is corrected (punctuation and
    // mixed runs) — the site's text-align is never touched, so deliberately
    // right-aligned English stays right-aligned.
    if (style.direction === "ltr") return null;
    // start/end follow the direction: flipping it would move the text, so the
    // site's *resolved* alignment is pinned in place instead.
    let keepAlign = null;
    if (align === "start") keepAlign = ALIGN_RIGHT_CLASS;
    else if (align === "end") keepAlign = ALIGN_LEFT_CLASS;
    return { el, dir, addAlign: false, keepAlign };
  }

  function analyzeBlock(el) {
    const marked = el.classList.contains(MARKER_CLASS);
    const dir = detectBlockDir(elementText(el));
    if (!dir) return marked ? { el, remove: true } : null;

    if (marked) {
      if (dir === "rtl" && el.classList.contains(RTL_CLASS)) {
        // Stable RTL marking — only make sure the element is still safe to
        // keep flowing RTL (its display may have changed to flex/grid/table).
        const safeStyle = window.getComputedStyle(el);
        return isUnsafeLayout(safeStyle.display || "") ? { el, remove: true } : null;
      }
      // The script flipped (or the block was LTR-marked): judge it exactly
      // like an unmarked block. Our classes are stripped first, so the
      // computed style reflects the site's own layout — and if the verdict
      // is null, the element simply ends up clean (identical to a block
      // that was never touched).
      el.classList.remove(...BIDI_CLASSES);
      const action = judgeUnmarked(el, dir);
      if (action) action.reflow = true; // direction may flip vs. the walk so far
      return action;
    }

    return judgeUnmarked(el, dir);
  }

  function applyAction(action, animate, rewalk) {
    const el = action.el;
    if (action.remove) {
      removeBlockLayout(el, animate);
      rewalk.push(el);
      return;
    }
    el.classList.add(MARKER_CLASS, action.dir === "rtl" ? RTL_CLASS : LTR_CLASS);
    if (action.addAlign) el.classList.add(ALIGN_CLASS);
    if (action.keepAlign) el.classList.add(action.keepAlign);
    // A block whose fix flipped the direction its descendants inherit is
    // re-judged as a subtree.
    if (action.reflow) rewalk.push(el);
    if (animate) triggerAnimation(el);
  }

  function applyBidiLayout(root = document.body, animate = true) {
    if (!root || root.nodeType !== Node.ELEMENT_NODE || isInSkippedContext(root)) return;

    // Phase 1 — reads only. The root itself counts only if it is a candidate
    // (never judge <body> or an added wrapper by the text of its subtree).
    const actions = [];
    const collect = (el) => {
      const action = analyzeBlock(el);
      if (action) actions.push(action);
    };
    if (isCandidateTag(root)) collect(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (isSkippedSubtreeRoot(node)) return NodeFilter.FILTER_REJECT;
        return isCandidateTag(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    let node = walker.nextNode();
    while (node) {
      collect(node);
      node = walker.nextNode();
    }

    // Phase 2 — writes.
    const rewalk = [];
    for (let i = 0; i < actions.length; i++) {
      applyAction(actions[i], animate, rewalk);
    }
    // A block that lost or changed its fix altered what its descendants
    // inherit — re-judge that subtree.
    for (let i = 0; i < rewalk.length; i++) {
      applyBidiLayout(rewalk[i], false);
    }
  }

  // Judges one element on its own (mutation path).
  function applyBlock(el, animate) {
    if (!isCandidateTag(el)) return;
    const rewalk = [];
    const action = analyzeBlock(el);
    if (action) {
      applyAction(action, animate, rewalk);
      for (let i = 0; i < rewalk.length; i++) applyBidiLayout(rewalk[i], false);
    }
  }

  function removeBlockLayout(el, animate) {
    el.classList.remove(...BIDI_CLASSES);
    if (animate) triggerAnimation(el);
  }

  function removeBidiLayout(animate = true) {
    document.querySelectorAll("." + MARKER_CLASS).forEach((el) => {
      removeBlockLayout(el, animate);
    });
  }

  // ───────────────────────── Deferred (hidden) content ─────────────────────────
  //
  // Blocks inside hidden panels, tabs, modals and dropdowns cannot be judged
  // yet. They are parked on an IntersectionObserver and fixed in the very
  // frame they first become visible — no flash, no polling.

  let hiddenObserver = null;
  const hiddenTracked = new Set();

  function ensureHiddenObserver() {
    if (hiddenObserver || typeof IntersectionObserver !== "function") return;
    hiddenObserver = new IntersectionObserver((entries) => {
      if (!isEnabled) return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        hiddenObserver.unobserve(el);
        hiddenTracked.delete(el);
        applyBidiLayout(el, false);
      }
    });
  }

  function trackHidden(el) {
    if (!hiddenObserver || hiddenTracked.has(el)) return;
    hiddenTracked.add(el);
    hiddenObserver.observe(el);
  }

  function flushHidden() {
    if (!hiddenObserver) return;
    for (const el of hiddenTracked) hiddenObserver.unobserve(el);
    hiddenTracked.clear();
  }

  // Elements dropped by SPA re-renders must not stay observed forever.
  function pruneHidden() {
    if (!hiddenObserver || hiddenTracked.size === 0) return;
    for (const el of hiddenTracked) {
      if (!el.isConnected) {
        hiddenObserver.unobserve(el);
        hiddenTracked.delete(el);
      }
    }
  }

  // ───────────────────────── Live updates ─────────────────────────

  const pendingMutations = [];
  const carryRejudge = [];
  let batchCount = 0;
  // Upper bound of re-judged blocks per frame; the rest roll over to the
  // next frame so a huge SPA re-render never blocks painting.
  const REJUDGE_BUDGET = 600;

  let observer = null;
  let mutationTimer = null;

  function startObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver((mutations) => {
      if (!isEnabled) return;
      for (let i = 0; i < mutations.length; i++) pendingMutations.push(mutations[i]);
      if (!mutationTimer) mutationTimer = requestAnimationFrame(processMutations);
    });
    observer.observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }

  function stopObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    pendingMutations.length = 0;
    carryRejudge.length = 0;
    if (mutationTimer) {
      cancelAnimationFrame(mutationTimer);
      mutationTimer = null;
    }
  }

  function processMutations() {
    mutationTimer = null;
    if (!isEnabled) return;
    const batch = pendingMutations.splice(0, pendingMutations.length);

    const added = new Set();
    const changed = new Set();
    for (let i = 0; i < batch.length; i++) {
      const m = batch[i];
      const target = m.target;
      if (m.type === "characterData") {
        // Text edited in place: judge the element that owns the text node.
        if (target.parentElement) changed.add(target.parentElement);
      } else if (target.nodeType === Node.ELEMENT_NODE) {
        changed.add(target);
        const nodes = m.addedNodes;
        for (let j = 0; j < nodes.length; j++) {
          if (nodes[j].nodeType === Node.ELEMENT_NODE) added.add(nodes[j]);
        }
      }
    }

    // New subtrees: walk only the outermost added nodes.
    for (const node of added) {
      if (!node.isConnected) {
        added.delete(node);
        continue;
      }
      for (let p = node.parentElement; p; p = p.parentElement) {
        if (added.has(p)) {
          added.delete(node);
          break;
        }
      }
    }
    for (const node of added) applyBidiLayout(node, false);

    // Changed text: judge the element itself and its nearest text block.
    const blocks = new Set();
    for (const el of changed) collectRejudge(el, blocks);
    const queue = carryRejudge.splice(0, carryRejudge.length);
    for (const el of blocks) queue.push(el);
    let i = 0;
    for (; i < queue.length && i < REJUDGE_BUDGET; i++) applyBlock(queue[i], false);
    if (i < queue.length) {
      for (; i < queue.length; i++) carryRejudge.push(queue[i]);
      mutationTimer = requestAnimationFrame(processMutations);
    }

    if (++batchCount % 40 === 0) pruneHidden();
  }

  function collectRejudge(el, blocks) {
    if (!el.isConnected || isInSkippedContext(el)) return;
    if (isCandidateTag(el)) blocks.add(el);
    const leaf = el.closest(LEAF_BLOCK_SELECTOR);
    if (leaf) blocks.add(leaf);
  }

  // ───────────────────────── Animations ─────────────────────────

  function getAnimClass() {
    if (!currentAnimation || currentAnimation === "none") return null;
    return `rastyar-anim-${currentAnimation}`;
  }

  function triggerAnimation(el) {
    const animClass = getAnimClass();
    if (!animClass) return;

    let restarting = false;
    for (let i = 0; i < ALL_ANIM_CLASSES.length; i++) {
      if (el.classList.contains(ALL_ANIM_CLASSES[i])) {
        restarting = true;
        break;
      }
    }
    el.classList.remove(...ALL_ANIM_CLASSES);
    // A forced reflow is only needed to restart an animation already in
    // flight — never on first application (that would throttle large pages).
    if (restarting) void el.offsetWidth;
    el.classList.add(animClass);

    const onEnd = () => {
      el.classList.remove(animClass);
      el.removeEventListener("animationend", onEnd);
    };
    el.addEventListener("animationend", onEnd);

    // Fallback cleanup in case animationend doesn't fire
    setTimeout(() => {
      el.classList.remove(animClass);
    }, 550);
  }

  // ───────────────────────── State application ─────────────────────────

  function showToast(enabled) {
    let toast = document.getElementById("rastyar-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "rastyar-toast";

      const dot = document.createElement("span");
      dot.className = "rastyar-toast-dot";

      const textSpan = document.createElement("span");
      textSpan.className = "rastyar-toast-text";

      toast.appendChild(dot);
      toast.appendChild(textSpan);
      document.documentElement.appendChild(toast);
    }

    const textEl = toast.querySelector(".rastyar-toast-text");
    if (textEl) {
      textEl.textContent = enabled
        ? "راستیار: راست‌چین فعال شد"
        : "راستیار: راست‌چین غیرفعال شد";
    }

    toast.classList.toggle("rastyar-toast-off", !enabled);
    toast.classList.add("rastyar-toast-visible");

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("rastyar-toast-visible");
    }, 1900);
  }

  // animate: user-initiated toggles animate the corrected blocks; the boot
  // pass applies silently so the very first paint is already final.
  function setEnabled(nextState, fromShortcut = false, animate = true) {
    isEnabled = Boolean(nextState);
    if (isEnabled) {
      ensureHiddenObserver();
      applyBidiLayout(document.body, animate);
      startObserver();
    } else {
      stopObserver();
      flushHidden();
      removeBidiLayout(animate);
    }

    // Keep the extension icon's badge in sync on every state change.
    broadcastState();

    if (fromShortcut) {
      showToast(isEnabled);
    }
  }

  // ───────────────────────── Keyboard shortcut ─────────────────────────

  window.addEventListener(
    "keydown",
    (e) => {
      if (!currentShortcut || !currentShortcut.key) return;

      // Avoid triggering on plain single keys while typing in an input
      const activeTag = document.activeElement ? document.activeElement.tagName : "";
      const isTyping =
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        (document.activeElement && document.activeElement.isContentEditable);

      const hasModifier =
        currentShortcut.altKey ||
        currentShortcut.ctrlKey ||
        currentShortcut.shiftKey ||
        currentShortcut.metaKey;

      if (isTyping && !hasModifier) return;

      if (
        e.code === currentShortcut.key &&
        e.altKey === Boolean(currentShortcut.altKey) &&
        e.ctrlKey === Boolean(currentShortcut.ctrlKey) &&
        e.shiftKey === Boolean(currentShortcut.shiftKey) &&
        e.metaKey === Boolean(currentShortcut.metaKey)
      ) {
        e.preventDefault();
        e.stopPropagation();
        setEnabled(!isEnabled, true);
      }
    },
    true
  );

  // ───────────────────────── Popup messaging ─────────────────────────

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !message.type) return;

    if (message.type === "RASTYAR_GET_STATE") {
      sendResponse({ enabled: isEnabled, fontEnabled: fontActive() });
      return true;
    }

    // The popup changed a setting — re-read storage and re-apply, then
    // answer with the fresh live state.
    if (message.type === "RASTYAR_REFRESH") {
      syncFromStorage(true, () => {
        sendResponse({ enabled: isEnabled, fontEnabled: fontActive() });
      });
      return true;
    }

    if (message.type === "RASTYAR_TOGGLE") {
      setEnabled(!isEnabled, false);
      sendResponse({ enabled: isEnabled, fontEnabled: fontActive() });
      return true;
    }

    return false;
  });

  // Live sync: settings changed anywhere (popup, another device, migration)
  // re-apply on every open tab.
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      const structural =
        changes.alwaysOn || changes.fontsEnabled || changes.siteStates;
      if (structural) {
        syncFromStorage(true);
        return;
      }
      if (changes.animation && changes.animation.newValue) {
        currentAnimation = changes.animation.newValue;
      }
      if (changes.shortcut && changes.shortcut.newValue) {
        currentShortcut = changes.shortcut.newValue;
      }
      if (changes.font) {
        currentFont = changes.font.newValue && typeof changes.font.newValue === "object"
          ? { ...DEFAULT_FONT, ...changes.font.newValue }
          : { ...DEFAULT_FONT };
        applyFont();
        broadcastState();
      }
    });
  } catch {
    // Storage events unavailable (injected context) — the popup's
    // RASTYAR_REFRESH message still covers user-driven changes.
  }

  // Content scripts may start at document_start — before the parser has
  // created any element. Boot the moment <body> exists, so the first paint
  // already carries the corrected layout (no flash, no waiting).
  function whenBodyReady(cb) {
    if (document.body) {
      cb();
      return;
    }
    let done = false;
    const mo = new MutationObserver(() => {
      if (done || !document.body) return;
      done = true;
      mo.disconnect();
      cb();
    });
    mo.observe(document, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", () => {
      if (done || !document.body) return;
      done = true;
      mo.disconnect();
      cb();
    }, { once: true });
  }

  // Boot: read settings once, then apply font + smart layout together.
  whenBodyReady(() => {
    syncFromStorage(false);
  });
})();
