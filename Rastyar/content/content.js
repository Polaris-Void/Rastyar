// Rastyar — the pure-alignment paragraph engine.
//
// A word processor keeps two independent attributes on every paragraph:
// a WRITING DIRECTION (the order its letters read in) and an ALIGNMENT
// (the edge its lines hang from). Rastyar mirrors that separation
// exactly, and it is the whole contract of this engine:
//
//   • ALIGNMENT is the only thing the engine ever writes. A paragraph
//     whose text is Persian and that the site left-aligned is re-anchored
//     to the right edge with `text-align: right` — the word processor's
//     "right-align" button. Deliberate design is preserved: centered
//     paragraphs stay centered, justified paragraphs stay justified (only
//     their final line is re-anchored right, like an RTL paragraph in a
//     word processor), and blocks the site already right-aligned are not
//     touched.
//
//   • DIRECTION is never written — on any element, in any circumstance.
//     Flow direction belongs to the page: flipping it reorders flex rows,
//     table columns and chat bubbles, which is precisely what must never
//     happen (a user's message bubble has to stay exactly where the site
//     put it). Instead, each marked paragraph carries
//     `unicode-bidi: plaintext`, so the browser reads the paragraph's own
//     first strong letter — the same rule as dir="auto" and word
//     processors' "auto" paragraphs — to order its inner runs. "من از
//     PS4 استفاده می‌کنم." therefore reads in the correct word order
//     while the block's layout stays byte-for-byte the site's own.
//
// A block is only ever marked when every safety gate holds:
//
//   • it owns visible text — leaf blocks are judged by their full text,
//     containers only by the text they hold directly (nested blocks
//     speak for themselves), fields by their value or placeholder;
//   • that text is Persian — the first strong letter is Persian, or, in
//     a sentence that merely opens with a Latin brand name, Persian
//     letters actually outnumber the Latin ones. English paragraphs,
//     numbers and bare symbols are never touched;
//   • the block is a paragraph, not a layout: flex/grid/table/contents
//     and inline-level boxes are skipped, so alignment can never
//     reorder or nudge a single box on the page;
//   • every element child is inline-level ("pure" paragraph), so the
//     alignment can never leak into a nested block. A container with
//     block children simply isn't marked; its children are judged on
//     their own.
//
// Verdicts are computed in two phases — every read happens before the
// first write — so no block is judged against a style an earlier verdict
// changed, and the browser recalculates styles once, not per block.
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
  //   alignment: alwaysOn            ↼ siteStates[host].rtl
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

  // Leaf blocks — judged by their full text.
  const BLOCK_TAGS = new Set([
    "P", "H1", "H2", "H3", "H4", "H5", "H6",
    "LI", "BLOCKQUOTE", "FIGCAPTION", "DT", "DD",
    "TD", "TH", "CAPTION", "LABEL", "SUMMARY", "TEXTAREA",
    "ADDRESS", "LEGEND", "A"
  ]);

  // Containers — judged only by the text they hold DIRECTLY (a DIV with
  // stray text around nested blocks never speaks for those blocks).
  const CONTAINER_TEXT_TAGS = new Set([
    "DIV", "SPAN", "SECTION", "ARTICLE", "MAIN", "ASIDE",
    "NAV", "HEADER", "FOOTER", "FORM"
  ]);

  // Nearest block a text change belongs to (re-judged after mutations).
  const LEAF_BLOCK_SELECTOR =
    "p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dt, dd, td, th, caption, label, summary, textarea, address, legend, a, div, [contenteditable]";

  // Non-textual or must-never-touch subtrees. Code is prose's opposite —
  // PRE/CODE/kbd keep the site's monospace layout untouched, always.
  const SKIP_TAGS = new Set([
    "PRE", "CODE", "KBD", "SAMP", "VAR",
    "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "CANVAS",
    "MATH", "VIDEO", "AUDIO", "IFRAME", "IMG", "PICTURE", "EMBED",
    "OBJECT", "MAP", "AREA", "TRACK", "SOURCE", "SELECT", "OPTION",
    "DATALIST", "DIALOG", "BUTTON"
  ]);

  const INPUT_TEXT_TYPES = new Set([
    "text", "search", "email", "url", "tel", ""
  ]);

  // Structural HTML tags: an element carrying any of these as a child is
  // NOT a paragraph — the alignment class must never reach a nested block.
  const BLOCK_CHILD_TAGS = new Set([
    "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "CENTER", "DD", "DETAILS",
    "DIR", "DIV", "DL", "DT", "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER",
    "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HGROUP", "HR",
    "LI", "MAIN", "MENU", "NAV", "OL", "P", "PRE", "SECTION", "SUMMARY",
    "TABLE", "UL", "LEGEND", "FIELDSET"
  ]);

  // Only the top frame drives the toolbar badge and the popup's live mirror;
  // iframe engines stay silent so they never fight over the same tab id.
  const IS_TOP_FRAME = (() => {
    try {
      return window.self === window.top;
    } catch {
      return false;
    }
  })();

  // Code editors and explicit opt-outs — the whole subtree is out of scope.
  const SKIP_ANCESTOR_SELECTOR =
    "pre, code, kbd, samp, svg, .CodeMirror, .monaco-editor, .ace_editor, [data-rastyar-ignore]";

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
  // punctuation, combining marks, emoji, symbols) is neutral. "rtl" means
  // "this is a Persian paragraph": either the first strong letter is
  // Persian, or Persian letters strictly outnumber Latin ones (a Persian
  // sentence that merely opens with a Latin brand name — "PS4 هک شد…").
  // A lone Persian word inside an English sentence never qualifies.

  // Hebrew, Arabic, Syriac, Thaana, Nko, Samaritan, Mandaic + presentation forms
  const RTL_RANGES = [
    [0x0590, 0x08ff],
    [0xfb50, 0xfdff],
    [0xfe70, 0xfeff]
  ];

  // Latin, Greek, Cyrillic, Indic, CJK — the strong LTR mirror of the RTL
  // ranges (sorted, no overlap with the Arabic-script blocks).
  const LTR_RANGES = [
    [0x41, 0x5a], [0x61, 0x7a],
    [0x00c0, 0x024f], [0x0370, 0x04ff],
    [0x0900, 0x109f], [0x1100, 0x137f], [0x13a0, 0x1fff],
    [0x3040, 0x30ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff],
    [0xac00, 0xd7af], [0xf900, 0xfaff],
    [0xff21, 0xff3a], [0xff41, 0xff5a]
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

  // 1 = strong LTR letter, 0 = neutral or non-LTR
  function isStrongLtr(c) {
    if (c < 0x41) return false;
    return inRanges(c, LTR_RANGES);
  }

  // "rtl" | "ltr" | null.
  function detectBlockDir(text) {
    if (!text) return null;
    // Native pre-filters: no strong character of either kind → untouched.
    if (!RTL_HINT_RE.test(text) && !LTR_HINT_RE.test(text)) return null;
    const max = Math.min(text.length, MAX_DETECT_CHARS);
    let latinFirst = false;
    let rtl = 0;
    let ltr = 0;
    for (let i = 0; i < max; i++) {
      const c = text.charCodeAt(i);
      if (isStrongRtl(c)) {
        if (!latinFirst) return "rtl"; // Persian leads → RTL, done
        rtl++;
      } else if (isStrongLtr(c)) {
        if (!latinFirst) latinFirst = true;
        ltr++;
      }
    }
    if (latinFirst) {
      return rtl > ltr ? "rtl" : "ltr";
    }
    // Strong RTL letters existed but never hit the early exit — impossible
    // in practice; treat as RTL to stay safe.
    return rtl > 0 ? "rtl" : null;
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
    if (CONTAINER_TEXT_TAGS.has(tag)) {
      let direct = "";
      for (let i = 0; i < el.childNodes.length; i++) {
        const node = el.childNodes[i];
        if (node.nodeType === Node.TEXT_NODE) direct += node.nodeValue;
      }
      return direct;
    }
    if (el.isContentEditable) {
      // Editable regions hold their prose in nested paragraphs; the region
      // itself only speaks for text it owns directly.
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
    const rules = [
      `@font-face { font-family: '${family}'; font-style: normal; font-weight: 400; font-display: swap; src: url('${regularUrl}') format('woff2'); }`,
      `@font-face { font-family: '${family}'; font-style: normal; font-weight: 700; font-display: swap; src: url('${boldUrl}') format('woff2'); }`,
      `html { font-family: '${family}', ${FONT_FALLBACK} !important; }`,
      `html body, html body *${nots} { font-family: '${family}', ${FONT_FALLBACK} !important; }`,
      // Placeholders keep the site's font unless they are explicitly excluded.
      `html body *${nots}::placeholder { font-family: '${family}', ${FONT_FALLBACK} !important; }`
    ];
    // Calligraphic hands (Nastaliq) draw far below and above the em box —
    // a site's tight leading clips the descenders. Prose containers get an
    // airy line height so the strokes stay whole; UI chrome (buttons, nav,
    // form controls) keeps the site's own spacing.
    if (def.flow === "airy") {
      rules.push(
        `html body :is(p, li, blockquote, dd, dt, figcaption, summary, h1, h2, h3, h4, h5, h6, td, th, caption)${nots} { line-height: 2.2 !important; }`
      );
    }
    return rules.join("\n");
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
    // Only the top frame drives the badge/popup — iframe engines never
    // fight over the tab's shared state surface.
    if (!IS_TOP_FRAME) return;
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

  // Three classes, one contract:
  //   .rastyar-block  → unicode-bidi: plaintext  (per-paragraph reading order,
  //                     dir="auto" semantics — the direction PROPERTY is
  //                     never written, so no box on the page can ever move)
  //   .rastyar-align  → text-align: right        (the word processor's
  //                     right-align button, only for left-aligned paragraphs)
  //   .rastyar-last   → text-align-last: right   (justified paragraphs keep
  //                     their justification; the final line hangs right)
  const MARKER_CLASS = "rastyar-block";
  const ALIGN_CLASS = "rastyar-align";
  const LAST_CLASS = "rastyar-last";
  const BIDI_CLASSES = [MARKER_CLASS, ALIGN_CLASS, LAST_CLASS];

  // Light, O(1) self-check — ancestors are guaranteed clean inside the walker
  // because skipped subtrees are pruned with FILTER_REJECT.
  function isSkippedElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    if (el.id === "rastyar-toast") return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.hasAttribute("data-rastyar-ignore")) return true;
    return false;
  }

  // Walker-level check: reject (and prune) skipped subtrees.
  function isSkippedSubtreeRoot(el) {
    return isSkippedElement(el);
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
  // editable regions and containers that may own text directly.
  function isCandidateTag(el) {
    const tag = el.tagName;
    if (BLOCK_TAGS.has(tag) || CONTAINER_TEXT_TAGS.has(tag)) return true;
    if (tag === "INPUT") {
      return INPUT_TEXT_TYPES.has((el.getAttribute("type") || "").toLowerCase());
    }
    return el.isContentEditable === true;
  }

  // A non-space text node held directly by the element — catches custom
  // elements and any structure the tag sets above don't know about.
  function hasDirectText(el) {
    for (let i = 0; i < el.childNodes.length; i++) {
      const n = el.childNodes[i];
      if (n.nodeType === Node.TEXT_NODE && n.nodeValue.trim()) return true;
    }
    return false;
  }

  // Layout boxes the alignment classes must never touch: anything that
  // reorders children (flex/grid/table) or is not a block container of its
  // own (inline-level boxes, display:contents). Text inside such boxes is
  // still reached — their descendants are judged individually.
  function isUnsafeLayout(disp) {
    if (!disp) return true;
    if (disp === "contents") return true;
    if (disp === "inline") return true;
    if (disp.startsWith("inline-")) return true; // inline-block / inline-flex / inline-grid
    if (disp.includes("flex")) return true;
    if (disp.includes("grid")) return true;
    if (disp === "table" || disp === "inline-table") return true;
    if (disp === "ruby" || disp.startsWith("ruby-")) return true;
    return false;
  }

  // Rendered = has a layout box. Content hidden by display:none (here or in
  // an ancestor) is deferred; it is judged the moment it becomes visible.
  function isRendered(el, disp) {
    if (disp === "none") return false;
    return typeof el.checkVisibility !== "function" || el.checkVisibility();
  }

  // Resolved alignment ("left" | "right" | "center" | "justify" | …):
  // start/end/match-parent are resolved against the block's own (or its
  // parent's) direction — the direction the SITE gave it, which is exactly
  // the direction the site drew its text against.
  function resolveAlign(el, style) {
    const a = style.textAlign;
    if (a === "start" || a === "end") {
      const rtl = style.direction === "rtl";
      if (a === "start") return rtl ? "right" : "left";
      return rtl ? "left" : "right";
    }
    if (a === "match-parent") {
      const p = el.parentElement;
      let pd = "ltr";
      try {
        if (p) pd = window.getComputedStyle(p).direction;
      } catch {
        // Detached parent — keep the LTR default.
      }
      return pd === "rtl" ? "right" : "left";
    }
    return a;
  }

  const LEFTISH = new Set(["left", "-webkit-left"]);

  // "Pure paragraph": every element child is inline-level, so a text-align
  // on this block can only ever move its own lines — never a nested block.
  // Structural tags fail instantly; unknown/custom tags and text-carrying
  // inline tags get one computed-display read each.
  function isParagraphPure(el) {
    const kids = el.children;
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      const tag = k.tagName;
      // Replaced / non-textual elements carry no text to leak into.
      if (SKIP_TAGS.has(tag)) continue;
      if (tag === "BR" || tag === "WBR") continue;
      // A structural child disqualifies the block outright.
      if (BLOCK_CHILD_TAGS.has(tag)) return false;
      let disp = "";
      try {
        disp = window.getComputedStyle(k).display || "";
      } catch {
        return false;
      }
      if (disp === "inline" || disp === "ruby" || disp.startsWith("ruby-")) continue;
      return false; // block / inline-block / flex / grid / table … child
    }
    return true;
  }

  // ───────────────────────── Alignment engine ─────────────────────────

  // Verdict for one block. Everything is read-only here — the caller applies
  // the writes in a second phase, after every read has happened.
  //
  //   { el, align, last } — mark the block (align/last flag the two
  //                         companion classes)
  //   { el, remove }      — strip our classes
  //   null                — nothing to do (stable / not eligible)
  function analyzeBlock(el, forceVisible = false) {
    const marked = el.classList.contains(MARKER_CLASS);
    const tag = el.tagName;
    const isField = tag === "INPUT" || tag === "TEXTAREA";

    const text = elementText(el);
    if (!text || !text.trim()) {
      return marked ? { el, remove: true } : null;
    }
    if (detectBlockDir(text) !== "rtl") {
      return marked ? { el, remove: true } : null;
    }

    // A block that already carries our verdict is stripped FIRST, so the
    // computed style below tells the site's own alignment — never the one
    // we painted on it earlier (otherwise every re-judge would read "right",
    // call the block stable and strip the alignment, then flap it back on
    // the next edit). The strip is safe to do mid-walk: a marked block is
    // always a pure paragraph, so no other block's computed alignment
    // depends on it; and phase 2 re-applies the fresh verdict in the same
    // synchronous turn, before the browser can paint anything.
    if (marked) el.classList.remove(MARKER_CLASS, ALIGN_CLASS, LAST_CLASS);

    // Persian paragraph. Fields are always safe targets (text-align on an
    // input can only move its own text); every other block must be a
    // paragraph-shaped box, not a layout.
    const style = window.getComputedStyle(el);
    const disp = style.display || "";
    if (!isField && isUnsafeLayout(disp)) {
      // Layout box (flex/grid/table/inline) — stays clean; its descendants
      // are judged on their own.
      return null;
    }
    if (!forceVisible && !isRendered(el, disp)) {
      // Hidden content is deferred; it is judged the moment it becomes
      // visible. (The strip above already left this block clean, so the
      // visibility pass will judge it from scratch.)
      trackHidden(el);
      return null;
    }
    if (!isField && !isParagraphPure(el)) {
      // Container with block children — its children speak for themselves.
      return null;
    }

    const resolved = resolveAlign(el, style);
    const wantAlign = LEFTISH.has(resolved);
    const wantLast = resolved === "justify" || resolved === "justify-all";

    return { el, align: wantAlign, last: wantLast };
  }

  function applyAction(action, animate) {
    const el = action.el;
    if (action.remove) {
      removeBlockLayout(el, animate);
      return;
    }
    el.classList.add(MARKER_CLASS);
    el.classList.toggle(ALIGN_CLASS, action.align);
    el.classList.toggle(LAST_CLASS, action.last);
    if (animate) triggerAnimation(el);
  }

  function applyBidiLayout(root = document.body, animate = true, forceVisible = false) {
    if (!root) return;
    // Shadow roots are valid walk roots (DocumentFragment); their host was
    // already checked by whoever discovered them.
    const isFragment = root.nodeType === Node.DOCUMENT_FRAGMENT_NODE;
    if (!isFragment) {
      if (root.nodeType !== Node.ELEMENT_NODE || isInSkippedContext(root)) return;
    }

    // Phase 1 — reads only. The root itself counts only if it is a candidate
    // (never judge <body> or an added wrapper by the text of its subtree).
    const actions = [];
    const shadows = [];
    const collect = (el) => {
      const action = analyzeBlock(el, forceVisible);
      if (action) actions.push(action);
    };
    if (!isFragment && isCandidateTag(root)) collect(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        // Open shadow roots are discovered on the way and processed after
        // the light tree (closed roots are unreachable by design).
        if (node.shadowRoot) shadows.push(node.shadowRoot);
        if (isSkippedSubtreeRoot(node)) return NodeFilter.FILTER_REJECT;
        return isCandidateTag(node) || hasDirectText(node)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      }
    });
    let node = walker.nextNode();
    while (node) {
      collect(node);
      node = walker.nextNode();
    }

    // Phase 2 — writes. Marking a block never changes what its descendants
    // inherit (direction is untouched, and a pure paragraph has no block
    // descendants), so no re-walk is needed.
    for (let i = 0; i < actions.length; i++) {
      applyAction(actions[i], animate);
    }

    // Phase 3 — shadow roots found along the way: observe + fix inside them.
    for (let i = 0; i < shadows.length; i++) {
      ensureShadowRoot(shadows[i]);
      applyBidiLayout(shadows[i], false, forceVisible);
    }
  }

  // Judges one element on its own (mutation path).
  function applyBlock(el, animate) {
    if (!el.isConnected || isSkippedElement(el)) return;
    const action = analyzeBlock(el);
    if (action) applyAction(action, animate);
  }

  function removeBlockLayout(el, animate) {
    el.classList.remove(...BIDI_CLASSES);
    if (animate) triggerAnimation(el);
  }

  function removeBidiLayout(animate = true) {
    const sweep = (scope) => {
      scope.querySelectorAll("." + MARKER_CLASS).forEach((el) => {
        removeBlockLayout(el, animate);
      });
    };
    sweep(document);
    // Shadow trees are not reached by document.querySelectorAll.
    for (const root of shadowObservers.keys()) {
      if (root.isConnected) sweep(root);
    }
  }

  // ───────────────────────── Shadow DOM ─────────────────────────
  //
  // Web Components' shadow trees are invisible to document-level observers
  // and immune to the content-script stylesheet, so every discovered open
  // shadow root gets its own MutationObserver and a clone of the engine CSS.

  const shadowObservers = new Map(); // ShadowRoot -> MutationObserver
  let bidiCssCache = null;

  function bidiCssText() {
    if (bidiCssCache !== null) return bidiCssCache;
    try {
      bidiCssCache = fetch(chrome.runtime.getURL("content/content.css"))
        .then((r) => (r.ok ? r.text() : ""))
        .catch(() => "");
    } catch {
      bidiCssCache = Promise.resolve("");
    }
    return bidiCssCache;
  }

  function ensureShadowRoot(root) {
    if (shadowObservers.has(root)) return;
    const mo = new MutationObserver((mutations) => {
      if (!isEnabled) return;
      for (let i = 0; i < mutations.length; i++) pendingMutations.push(mutations[i]);
      if (!mutationTimer) mutationTimer = requestAnimationFrame(processMutations);
    });
    mo.observe(root, { childList: true, characterData: true, subtree: true });
    shadowObservers.set(root, mo);
    // The content-script stylesheet does not cross shadow boundaries — inject
    // a copy so the applied classes actually style the shadow content.
    bidiCssText().then((css) => {
      if (!css || !root.isConnected) return;
      if (root.querySelector("style[data-rastyar-bidi]")) return;
      const style = document.createElement("style");
      style.setAttribute("data-rastyar-bidi", "true");
      style.textContent = css;
      root.appendChild(style);
    });
  }

  // Hosts dropped by SPA re-renders must not stay observed forever.
  function pruneShadowRoots() {
    if (shadowObservers.size === 0) return;
    for (const [root, mo] of shadowObservers) {
      if (!root.isConnected) {
        mo.disconnect();
        shadowObservers.delete(root);
      }
    }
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

    if (++batchCount % 40 === 0) {
      pruneHidden();
      pruneShadowRoots();
    }
  }

  function collectRejudge(el, blocks) {
    if (!el.isConnected || isInSkippedContext(el)) return;
    if (isCandidateTag(el) || hasDirectText(el)) blocks.add(el);
    const leaf = el.closest(LEAF_BLOCK_SELECTOR);
    if (leaf) blocks.add(leaf);
  }

  // ───────────────────────── Typing fields ─────────────────────────
  //
  // A field's .value never fires a MutationObserver, so typing Persian into
  // a chat box would otherwise stay left-aligned until reload. One passive
  // capture-phase listener re-judges the field on the next animation frame —
  // the moment the first Persian letter lands, the text hangs from the right
  // edge; clear it, or switch to English, and the field returns to the
  // site's own alignment.

  const pendingFields = new Set();
  let fieldTimer = 0;

  function flushFields() {
    fieldTimer = 0;
    const fields = Array.from(pendingFields);
    pendingFields.clear();
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!f.isConnected) continue;
      const action = analyzeBlock(f, true); // typing implies visible
      if (action) applyAction(action, false);
    }
  }

  function onFieldInput(e) {
    if (!isEnabled) return;
    const t = e.target;
    if (!t || t.nodeType !== Node.ELEMENT_NODE) return;
    const tag = t.tagName;
    if (tag === "TEXTAREA") {
      // fall through
    } else if (tag === "INPUT") {
      if (!INPUT_TEXT_TYPES.has((t.getAttribute("type") || "").toLowerCase())) return;
    } else {
      return;
    }
    pendingFields.add(t);
    if (!fieldTimer) fieldTimer = requestAnimationFrame(flushFields);
  }

  document.addEventListener("input", onFieldInput, { capture: true, passive: true });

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

  // ───────────────────────── Printing ─────────────────────────

  // The print layout can reveal content that is display:none on screen
  // (collapsed sections, print-only blocks). Judge the whole document once
  // before the print dialog renders it, ignoring on-screen visibility, so a
  // printed selection stays right-aligned exactly like the page.
  window.addEventListener("beforeprint", () => {
    if (!isEnabled || !document.body) return;
    applyBidiLayout(document.body, false, true);
  });

  // Stylesheets can land after the first pass (the engine boots as soon as
  // <body> exists, often while <link rel=stylesheet> is still in flight),
  // and a late stylesheet can change what "the site's own alignment" means.
  // Strip every verdict and re-judge the page once the DOM is parsed and
  // again when all resources are in — silent, synchronous, no flash when
  // the verdicts agree (the common case).
  function realignMarkedBlocks() {
    if (!isEnabled || !document.body) return;
    removeBidiLayout(false);
    applyBidiLayout(document.body, false);
  }

  document.addEventListener("DOMContentLoaded", realignMarkedBlocks, { once: true });
  window.addEventListener("load", realignMarkedBlocks, { once: true });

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
