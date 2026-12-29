// Rastyar — the paragraph direction & alignment engine.
//
// A word processor keeps two independent attributes on every paragraph:
// a WRITING DIRECTION (the order its letters read in) and an ALIGNMENT
// (the edge its lines hang from). Rastyar applies that model exactly:
//
//   • DIRECTION — every paragraph judged Persian gets direction:rtl,
//     whatever its alignment. Left-aligned, centered, right-aligned or
//     justified, a Persian paragraph reads right-to-left, like an RTL
//     paragraph in Word. unicode-bidi:isolate keeps its runs from
//     leaking into the surrounding line. The direction is written on
//     the paragraph itself only — never on <html>, <body> or a layout
//     container — so the page skeleton, flex rows, table columns and
//     chat-bubble positions stay exactly where the site put them.
//
//   • ALIGNMENT — corrected only where the site's own alignment
//     resolved to the left edge: that paragraph is re-anchored right
//     (the word processor's right-align button). Centered paragraphs
//     stay centered, right-aligned ones stay right, and justified
//     ones keep their justification with only the final line hanging
//     right. Logical start/end alignments are pinned to the physical
//     edge they resolved to, so flipping the paragraph direction can
//     never swing a right-aligned line to the left.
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
//     containers are skipped (their descendants are judged on their
//     own), while semantic controls (button, label, summary) and
//     standalone inline text receive the direction their Persian
//     content calls for;
//   • every element child is inline-level ("pure" paragraph), so the
//     verdict can never leak into a nested block. A container with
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
  const DEFAULT_FAMILY = (RS && RS.DEFAULT_FAMILY) || "vazirmatn";

  const FONT_STYLE_ID = "rastyar-font-style";
  const FONT_FALLBACK = "Tahoma, 'Segoe UI', system-ui, -apple-system, sans-serif";

  // Class-name heuristics for popular icon fonts — these elements keep their own font.
  const ICON_CLASS_HEURISTICS = ["icon", "Icon", "fa-", "mdi", "glyph", "ligature"];

  const SITE_KEY = RS.siteKey(location.hostname);

  // ───────────────────────── Settings (chrome.storage.sync) ─────────────────────────
  //
  // Two independent axes, each "global switch + per-site exceptions".
  // The family follows the same shape: a user-chosen defaultFont for
  // every site, unless this site carries its own exception.
  //   alignment: alwaysOn            ↼ siteStates[host].rtl
  //   fonts:     fontsEnabled        ↼ siteStates[host].font
  //   family:    defaultFont        ↼ siteStates[host].fontFamily
  let alwaysOn = true;
  let fontsEnabled = true;
  let siteStates = {};
  let currentAnimation = "fade";
  let fontScope = "persian"; // "persian" = font only on Persian text, "page" = whole page
  let defaultFont = DEFAULT_FAMILY;
  let currentShortcut = {
    key: "KeyR",
    display: "Alt + R",
    altKey: true,
    ctrlKey: false,
    shiftKey: false,
    metaKey: false
  };

  let isEnabled = false; // live: direction/alignment verdicts are applied
  let scanActive = false; // live: the scanner runs (RTL on, or Persian-only font)
  let bodyApplied = false; // the verdict pass has run against a real <body>
  let toastTimer = null;
  let settingsLoaded = false; // real settings absorbed (font preload gate)
  let fontPrimedFamily = null; // family already preloaded once

  // Leaf blocks — judged by their full text.
  const BLOCK_TAGS = new Set([
    "P", "H1", "H2", "H3", "H4", "H5", "H6",
    "LI", "BLOCKQUOTE", "FIGCAPTION", "DT", "DD",
    "TD", "TH", "CAPTION", "LABEL", "SUMMARY", "TEXTAREA",
    "ADDRESS", "LEGEND", "A", "BUTTON", "SELECT"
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
    "OBJECT", "MAP", "AREA", "TRACK", "SOURCE", "OPTION",
    "DATALIST", "DIALOG"
  ]);

  const INPUT_TEXT_TYPES = new Set([
    "text", "search", "email", "url", "tel", "password", ""
  ]);

  // Standalone inline text (a Persian chip label inside an LTR toolbar, a
  // quoted phrase inside an English sentence) receives direction alone —
  // alignment belongs to its paragraph.
  const INLINE_TEXT_TAGS = new Set([
    "SPAN", "A", "B", "STRONG", "EM", "I", "SMALL", "MARK", "ABBR",
    "CITE", "Q", "TIME", "DATA", "DFN", "SUB", "SUP", "U", "S"
  ]);

  // Semantic controls whose inner order is part of reading the control:
  // a Persian button/label reads right-to-left even when the site laid
  // it out as a flex row (icon + text).
  const CONTROL_TAGS = new Set(["BUTTON", "LABEL", "SUMMARY", "SELECT"]);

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
    "rastyar-anim-blur",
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

  // Arabic script only — Persian, Arabic, Urdu (+ presentation forms).
  // Hebrew and the other RTL scripts are not Persian and never take the
  // Persian font or verdict.
  const RTL_RANGES = [
    [0x0600, 0x06ff],
    [0x0750, 0x077f],
    [0x08a0, 0x08ff],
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
  const RTL_HINT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LTR_HINT_RE = /[A-Za-z\u00C0-\u024F\u0370-\u04FF\u0900-\u109F\u1100-\u137F\u13A0-\u1FFF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF21-\uFF3A\uFF41-\uFF5A]/;

  // Generous cap — effectively scans whole blocks, only bounding huge pages.
  const MAX_DETECT_CHARS = 4000;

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
    if (c < 0x0600) return false;
    if (!inRanges(c, RTL_RANGES)) return false;
    return !inRanges(c, ARABIC_NEUTRAL_RANGES);
  }

  // 1 = strong LTR letter, 0 = neutral or non-LTR
  function isStrongLtr(c) {
    if (c < 0x41) return false;
    return inRanges(c, LTR_RANGES);
  }

  // "rtl" | "ltr" | null. Short text follows its first strong letter.
  // Longer text votes by share over a bounded sample, so an English
  // article that merely opens with a Persian greeting stays English,
  // while a Persian paragraph carrying Latin brand names (first letter
  // Latin, Persian letters in the majority) still reads Persian.
  function detectBlockDir(text) {
    if (!text) return null;
    if (!RTL_HINT_RE.test(text) && !LTR_HINT_RE.test(text)) return null;
    const max = Math.min(text.length, 1200);
    let first = null;
    let rtl = 0;
    let ltr = 0;
    for (let i = 0; i < max; i++) {
      const c = text.charCodeAt(i);
      if (isStrongRtl(c)) {
        if (!first) first = "rtl";
        rtl++;
      } else if (isStrongLtr(c)) {
        if (!first) first = "ltr";
        ltr++;
      }
    }
    if (!first) return null;
    if (rtl === 0) return "ltr";
    if (ltr === 0) return "rtl";
    if (first === "rtl") return rtl / (rtl + ltr) >= 0.35 ? "rtl" : "ltr";
    return rtl > ltr ? "rtl" : "ltr";
  }

  // Text of a leaf block without the source of inline scripts/styles, which
  // would otherwise outvote the visible text on script-heavy pages.
  const NON_TEXT_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
  const NON_TEXT_SELECTOR = "script, style, noscript, template";

  // Iterative (explicit stack): a pathologically deep DOM must never
  // overflow the call stack while being judged.
  function visibleText(node) {
    let out = "";
    const stack = [];
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
    while (stack.length) {
      const child = stack.pop();
      if (child.nodeType === Node.TEXT_NODE) {
        out += child.nodeValue;
      } else if (child.nodeType === Node.ELEMENT_NODE && !NON_TEXT_TAGS.has(child.tagName)) {
        for (let i = child.childNodes.length - 1; i >= 0; i--) stack.push(child.childNodes[i]);
      }
    }
    return out;
  }

  // Bounded variant for the deep path — a huge wrapper must never force the
  // engine to materialise megabytes of text before it can say "not Persian".
  function cappedVisibleText(node, cap) {
    let out = "";
    const stack = [];
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
    while (stack.length && out.length < cap) {
      const child = stack.pop();
      if (child.nodeType === Node.TEXT_NODE) {
        out += child.nodeValue;
      } else if (child.nodeType === Node.ELEMENT_NODE && !NON_TEXT_TAGS.has(child.tagName)) {
        for (let i = child.childNodes.length - 1; i >= 0; i--) stack.push(child.childNodes[i]);
      }
    }
    return out;
  }

  // The text an element holds directly (its own text nodes only).
  function directTextOf(el) {
    let direct = "";
    for (let i = 0; i < el.childNodes.length; i++) {
      const node = el.childNodes[i];
      if (node.nodeType === Node.TEXT_NODE) direct += node.nodeValue;
    }
    return direct;
  }

  // The editable REGION is the element that carries the attribute itself.
  // Every descendant inside it (p, span, custom nodes…) is ordinary prose
  // structure, judged by the normal leaf/container rules — a rich editor
  // wraps every run in spans, and those paragraphs must be read by their
  // full text or they would look "empty" to the engine for ever.
  function isEditableRoot(el) {
    return el.isContentEditable === true && el.hasAttribute("contenteditable");
  }

  // The text a block is judged by: fields vote with their value or
  // placeholder, the editable region and containers with the text they own
  // directly (nested blocks vote for themselves), and every other block —
  // leaf tags, custom elements, anything inside an editable region — with
  // its full text.
  function elementText(el) {
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") {
      return String(el.value || el.placeholder || "");
    }
    if (tag === "SELECT") {
      const opt = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null;
      return String((opt && opt.text) || "");
    }
    if (CONTAINER_TEXT_TAGS.has(tag) || isEditableRoot(el)) {
      return directTextOf(el);
    }
    // Fast path: no inline code inside → textContent is exact.
    if (el.childElementCount === 0) return el.textContent || "";
    return el.querySelector(NON_TEXT_SELECTOR) ? visibleText(el) : (el.textContent || "");
  }

  // ── Wrapped-prose eligibility (the deep path) ──
  // Modern frameworks wrap every run of text in an inline element —
  // <div class="msg"><span>سلام</span></div> is how chat messages and
  // composer paragraphs actually ship. Component frameworks go further:
  // the paragraph itself is a custom element and every run of text an
  // inline one (some AI chat apps render markdown exactly that way —
  // ms-cmark-node paragraph > ms-cmark-node text). Such a block owns no
  // direct text, yet it IS the paragraph. It is judged by its full text in
  // a second, bounded pass; the paragraph-purity gate in analyzeBlock
  // still rejects any container with block children, so the verdict can
  // never leak into a nested block. Only small, prose-shaped element
  // counts are scanned — a wrapper with dozens of children is a list, and
  // one holding buttons, selects or embeds is UI chrome, not a paragraph.
  const DEEP_CHILD_LIMIT = 16;

  const PROSE_INLINE_TAGS = new Set([
    "A", "ABBR", "B", "BDI", "BDO", "BR", "CITE", "CODE", "DATA", "DFN", "EM",
    "I", "KBD", "MARK", "Q", "RP", "RT", "RUBY", "S", "SAMP", "SMALL", "SPAN",
    "STRONG", "SUB", "SUP", "TIME", "U", "VAR", "WBR", "IMG", "SVG", "PICTURE", "SOURCE"
  ]);

  function deepTextCandidate(el, isField) {
    if (isField) return false;
    if (!CONTAINER_TEXT_TAGS.has(el.tagName) && !isEditableRoot(el)) return false;
    return proseShaped(el);
  }

  // Walk-level pre-filter for unknown/custom tags: an element whose children
  // are all prose-level inline boxes may hold wrapped prose and is worth a
  // visit. (DIV/SPAN etc. are already candidates; this catches custom
  // elements — the Angular/Polymer pattern where every paragraph is an
  // <ms-cmark-node> and every run of text an inline custom element.)
  //
  // Known inline tags pass by name; a known structural/block child fails it
  // immediately (cheap, no style read); an UNKNOWN tag — a custom element —
  // gets exactly one computed-display read: inline (or ruby) is prose, and
  // display:contents is transparent, so its own children are checked instead
  // (bounded recursion — a wrapper chain is never a reason to stop looking,
  // but a block anywhere under it still disqualifies). This is the same rule
  // isParagraphPure applies to the blocks it marks.
  function proseShaped(el) {
    return proseShapedDepth(el, 0);
  }

  function proseShapedDepth(el, depth) {
    const kids = el.children;
    if (kids.length === 0 || kids.length > DEEP_CHILD_LIMIT) return false;
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      const tag = k.tagName;
      if (PROSE_INLINE_TAGS.has(tag)) continue;
      if (BLOCK_CHILD_TAGS.has(tag)) return false;
      if (SKIP_TAGS.has(tag)) return false;
      let disp = "";
      try {
        disp = window.getComputedStyle(k).display || "";
      } catch {
        return false;
      }
      if (disp === "inline" || disp === "ruby" || disp.startsWith("ruby-")) continue;
      if (disp === "contents" && depth < 2 && proseShapedDepth(k, depth + 1)) continue;
      return false;
    }
    return true;
  }

  // The walker-facing name for proseShaped — an unknown/custom element that
  // may hold wrapped prose is worth a visit even without direct text.
  function mayHoldProse(el) {
    return proseShaped(el);
  }

  // ───────────────────────── Font override ─────────────────────────

  // Icon fonts and code blocks always keep their own typeface — this is a
  // permanent engine guarantee, not a preference. One :not() carrying a
  // selector list (Chrome 88+) — a single compound selector instead of a
  // long chain of :not() pseudo-classes, which is cheaper for the style
  // engine on large pages.
  function fontExclusionSelector() {
    // The exclusion covers DESCENDANTS too: a span inside <code> is code,
    // and a glyph span inside an icon font is an icon — the Persian
    // family must never land on either (compound selectors inside :not
    // are supported by every engine this extension targets).
    const roots = [
      "svg", "pre", "code", "kbd", "samp", "var",
      ".material-icons", ".material-symbols-outlined", ".glyphicon",
      "[data-lucide]", ".CodeMirror", ".monaco-editor", ".ace_editor"
    ];
    const nots = [];
    for (const r of roots) nots.push(r, r + " *");
    for (const hint of ICON_CLASS_HEURISTICS) {
      nots.push(`[class*="${hint}"]`, `[class*="${hint}"] *`);
    }
    return `:not(${nots.join(", ")})`;
  }

  const fontCssCache = new Map();

  function buildFontCSS(familyKey) {
    const cacheKey = familyKey + "|" + fontScope;
    if (fontCssCache.has(cacheKey)) return fontCssCache.get(cacheKey);
    const css = buildFontCSSUncached(familyKey);
    if (fontCssCache.size > 8) fontCssCache.clear();
    fontCssCache.set(cacheKey, css);
    return css;
  }

  function buildFontCSSUncached(familyKey) {
    const def = FONT_CATALOG[familyKey];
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
    const nots = fontExclusionSelector();
    const rules = [
      `@font-face { font-family: '${family}'; font-style: normal; font-weight: 400; font-display: swap; src: url('${regularUrl}') format('woff2'); }`,
      `@font-face { font-family: '${family}'; font-style: normal; font-weight: 700; font-display: swap; src: url('${boldUrl}') format('woff2'); }`
    ];
    if (fontScope === "page") {
      // Whole-page scope (the v5 behaviour, kept as a choice): every
      // element takes the family, icon fonts and code excepted.
      rules.push(
        `html { font-family: '${family}', ${FONT_FALLBACK} !important; }`,
        `html body, html body *${nots} { font-family: '${family}', ${FONT_FALLBACK} !important; }`,
        `html body *${nots}::placeholder { font-family: '${family}', ${FONT_FALLBACK} !important; }`
      );
    } else {
      // Persian-only scope (default): the family lands exactly on the
      // blocks the engine judged Persian — an English page downloads
      // nothing and keeps its own typography byte-for-byte.
      rules.push(
        `.rastyar-block, .rastyar-block *${nots} { font-family: '${family}', ${FONT_FALLBACK} !important; }`,
        `.rastyar-block::placeholder { font-family: '${family}', ${FONT_FALLBACK} !important; }`
      );
    }
    return rules.join("\n");
  }

  // Per-site exception → user default → Vazirmatn. Unknown keys (a
  // retired family, another device, an older version) degrade safely.
  function resolvedFontFamily() {
    return RS.effectiveFamily(siteStates, SITE_KEY, defaultFont, FONT_CATALOG);
  }

  // The font feature is enabled on this page only when the effective font
  // state is on (per-site override, else the global switch).
  function fontActive() {
    return RS.effectiveFont(siteStates, SITE_KEY, fontsEnabled);
  }

  // The font stylesheet lives in a constructable stylesheet adopted by
  // the document: the page's CSP cannot block it, the page cannot
  // remove it, and updating it is one replaceSync — the stable,
  // standard way to inject extension styles. A plain <style> element
  // is only the fallback for engines without adoptedStyleSheets.
  let fontSheet = null;
  let fontSheetCss = null;

  function applyFont() {
    const css = fontActive() ? buildFontCSS(resolvedFontFamily()) : null;
    if (css === fontSheetCss) { updateShadowStyles(); return; }
    fontSheetCss = css;
    updateShadowStyles();

    if (typeof CSSStyleSheet === "function" && "adoptedStyleSheets" in document) {
      if (!fontSheet) fontSheet = new CSSStyleSheet();
      try {
        fontSheet.replaceSync(css || "");
        if (css && !document.adoptedStyleSheets.includes(fontSheet)) {
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, fontSheet];
        }
        if (!css) {
          document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
            (sheet) => sheet !== fontSheet
          );
        }
        return;
      } catch {
        // Fall through to the style-element path below.
      }
    }

    let styleEl = document.getElementById(FONT_STYLE_ID);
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
    if (styleEl.textContent !== css) styleEl.textContent = css;
  }


  // ───────────────────────── Smart leading (automatic line-height) ─────────────────────────
  //
  // No user setting: the extension knows. A rule database (each
  // family's `leading` ratio in shared/fonts.js) says how much air
  // Persian prose needs in that family; every judged prose block is
  // checked against its own site leading and font size:
  //   • site leading already comfortable  → untouched, byte-for-byte
  //   • too tight for Persian strokes     → raised to the family ratio
  //   • large display text                → ratio eases down
  //   • small text                        → a touch more air
  // The block's own inline value is snapshotted first, so switching
  // the font/feature off restores the page exactly.
  const PROSE_TAGS = new Set([
    "P", "LI", "BLOCKQUOTE", "DD", "DT", "FIGCAPTION", "SUMMARY",
    "TD", "TH", "CAPTION", "H1", "H2", "H3", "H4", "H5", "H6"
  ]);
  const PREV_LH_ATTR = "data-rastyar-prev-line-height";
  const LH_OURS_ATTR = "data-rastyar-line-height";
  let lastLeadingKey = null;

  function targetLeading(fontSizePx) {
    const def = FONT_CATALOG[resolvedFontFamily()];
    let ratio = (def && def.leading) || 1.9;
    if (fontSizePx >= 28) ratio = Math.min(ratio, 1.55);
    else if (fontSizePx >= 22) ratio = Math.min(ratio, 1.7);
    else if (fontSizePx > 0 && fontSizePx <= 13) ratio += 0.05;
    return ratio;
  }

  // metrics: { fontSize, lineHeight } in px, read in the read phase.
  function applySmartLeading(el, metrics) {
    if (!fontActive() || !PROSE_TAGS.has(el.tagName)) return;
    const fontSize = metrics && metrics.fontSize;
    if (!fontSize) return;
    const current = metrics.lineHeight > 0 ? metrics.lineHeight / fontSize : 1.2;
    const target = targetLeading(fontSize);
    if (current >= target - 0.02) return; // site leading is already good
    if (!el.hasAttribute(PREV_LH_ATTR)) {
      const prev = el.style.getPropertyValue("line-height");
      const imp = el.style.getPropertyPriority("line-height") === "important" ? "!" : "";
      el.setAttribute(PREV_LH_ATTR, prev + imp);
    }
    const value = String(Math.round(target * 100) / 100);
    el.setAttribute(LH_OURS_ATTR, value);
    el.style.setProperty("line-height", value, "important");
  }

  function restoreSmartLeading(el) {
    if (!el.hasAttribute(PREV_LH_ATTR)) return;
    const raw = el.getAttribute(PREV_LH_ATTR) || "";
    const ours = el.getAttribute(LH_OURS_ATTR);
    el.removeAttribute(PREV_LH_ATTR);
    el.removeAttribute(LH_OURS_ATTR);
    // Site rewrote it after us — its newer value wins.
    if (ours !== null && el.style.getPropertyValue("line-height") !== ours) return;
    if (raw === "") el.style.removeProperty("line-height");
    else el.style.setProperty("line-height", raw.replace(/!$/, ""), raw.endsWith("!") ? "important" : "");
  }

  // Family or font on/off changed: every marked prose block is
  // re-checked against the new family's rule.
  function refreshSmartLeading() {
    const key = fontActive() ? resolvedFontFamily() : "off";
    if (key === lastLeadingKey) return;
    lastLeadingKey = key;
    const blocks = [];
    try {
      document.querySelectorAll("." + MARKER_CLASS).forEach((el) => blocks.push(el));
    } catch { /* document not ready */ }
    if (typeof shadowObservers !== "undefined") {
      for (const root of shadowObservers.keys()) {
        if (root.isConnected) {
          root.querySelectorAll("." + MARKER_CLASS).forEach((el) => blocks.push(el));
        }
      }
    }
    for (const el of blocks) {
      restoreSmartLeading(el);
      if (!PROSE_TAGS.has(el.tagName)) continue;
      let style;
      try { style = window.getComputedStyle(el); } catch { continue; }
      applySmartLeading(el, {
        fontSize: parseFloat(style.fontSize) || 0,
        lineHeight: parseFloat(style.lineHeight) || 0
      });
    }
  }

  // ───────────────────────── Effective state & storage ─────────────────────────

  function rtlActive() {
    return RS.effectiveRtl(siteStates, SITE_KEY, alwaysOn);
  }

  // The scanner runs when direction verdicts are on, or when the font
  // is scoped to Persian text only (the marks are then font anchors;
  // no direction or alignment is written while RTL itself is off).
  function scanNeeded() {
    return rtlActive() || (fontActive() && fontScope === "persian");
  }


  // The same font rules, retargeted for shadow trees:
  // document selectors cannot cross the boundary, so each open root
  // carries its own copy (see injectShadowStyle).
  function shadowFontCSS() {
    let css = fontSheetCss || "";
    css = css
      .replace(/html body \*/g, "*")
      .replace(/html body/g, ":host")
      .replace(/^html \{/gm, ":host {");
    return css;
  }

  function updateShadowStyles() {
    if (typeof shadowObservers === "undefined") return;
    const css = SHADOW_CSS + "\n" + shadowFontCSS();
    for (const root of shadowObservers.keys()) {
      if (!root.isConnected) continue;
      const style = root.querySelector("style[data-rastyar-bidi]");
      if (style && style.textContent !== css) style.textContent = css;
    }
  }

  // animate: user-driven changes animate the corrected blocks; the boot
  // pass (and late storage syncs) apply silently so the first paint is final.
  function applyAll(animate = false) {
    applyFont();
    maybePrimeFont();
    refreshSmartLeading();
    const nextRtl = rtlActive();
    const nextScan = scanNeeded();
    if (nextScan !== scanActive || nextRtl !== isEnabled) {
      transitionEngine(nextScan, nextRtl, animate);
    }
  }

  // Count corrected blocks everywhere the engine runs: the main
  // document, every open shadow root it observes, and same-origin
  // iframes (recursively). Cross-origin frames run their own engine
  // and stay uncounted — the popup number is then a floor, never a lie.
  function markedCount() {
    let count = 0;
    const countIn = (doc, depth) => {
      try {
        count += doc.querySelectorAll(".rastyar-rtl").length;
      } catch {
        return;
      }
      if (depth >= 4) return;
      let frames;
      try {
        frames = doc.querySelectorAll("iframe");
      } catch {
        return;
      }
      for (const frame of frames) {
        try {
          if (frame.contentDocument) countIn(frame.contentDocument, depth + 1);
        } catch { /* cross-origin frame */ }
      }
    };
    countIn(document, 0);
    if (typeof shadowObservers !== "undefined") {
      for (const root of shadowObservers.keys()) {
        if (!root.isConnected) continue;
        try {
          count += root.querySelectorAll(".rastyar-rtl").length;
        } catch { /* detached root */ }
      }
    }
    return count;
  }

  function broadcastState() {
    // Only the top frame drives the badge/popup — iframe engines never
    // fight over the tab's shared state surface.
    if (!IS_TOP_FRAME) return;
    safeSendMessage({
      type: "RASTYAR_STATE",
      enabled: isEnabled,
      fontEnabled: fontActive(),
      count: markedCount()
    });
  }

  const STORE_KEYS = ["alwaysOn", "fontsEnabled", "fontScope", "animation", "shortcut", "siteStates", "defaultFont"];

  function absorbSettings(res) {
    if (!res) return;
    if (res.alwaysOn !== undefined) alwaysOn = Boolean(res.alwaysOn);
    if (res.fontsEnabled !== undefined) {
      fontsEnabled = Boolean(res.fontsEnabled);
    }
    if (res.animation) currentAnimation = RS.normalizeAnimation(res.animation);
    if (res.fontScope) fontScope = RS.normalizeFontScope(res.fontScope);
    if ("shortcut" in res) currentShortcut = RS.normalizeShortcut(res.shortcut);
    if (res.siteStates !== undefined) siteStates = RS.normalizeSiteStates(res.siteStates);
    if (res.defaultFont !== undefined) {
      defaultFont = RS.normalizeDefaultFont(res.defaultFont, FONT_CATALOG);
    }
  }

  function syncFromStorage(animate = false, done) {
    const apply = () => {
      settingsLoaded = true;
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
        if (!chrome.runtime.lastError) absorbSettings(res);
        apply();
      });
    } catch {
      apply();
    }
  }

  // ───────────────────────── Element targeting ─────────────────────────

  // Four classes, one contract:
  //   .rastyar-block  → state marker: a text the engine judged Persian
  //                     (also the Persian-only font anchor)
  //   .rastyar-rtl    → direction:rtl + unicode-bidi:isolate — the
  //                     paragraph's writing direction, always, whatever
  //                     its alignment (the Word RTL-paragraph button)
  //   .rastyar-align  → text-align:right, only where the site's own
  //                     alignment resolved to the left edge
  //   .rastyar-last   → text-align-last:right for justified paragraphs
  const MARKER_CLASS = "rastyar-block";
  const RTL_CLASS = "rastyar-rtl";
  const ALIGN_CLASS = "rastyar-align";
  const LAST_CLASS = "rastyar-last";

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
      if (n.nodeType === Node.TEXT_NODE && /\S/.test(n.nodeValue)) return true;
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

  // Alignment verdict for a Persian paragraph, read from the site's own
  // computed style BEFORE our direction lands:
  //   "right"   — the site's alignment resolved to the left edge
  //               (physical left, logical start in LTR, logical end in
  //               RTL), or it is a logical end in LTR that resolved
  //               right but would flip left once direction becomes
  //               RTL: pin it to the physical right edge.
  //   "justify" — keep justification; final line hangs right.
  //   null      — centered or already right: preserve exactly.
  function alignmentVerdict(style, el) {
    const a = style.textAlign;
    if (a === "left" || a === "-webkit-left") return "right";
    if (a === "justify" || a === "justify-all") return "justify";
    if (a === "start") return style.direction === "rtl" ? null : "right";
    if (a === "end") return "right"; // left in RTL; flips left in LTR once RTL lands
    if (a === "match-parent") {
      // match-parent inherits the parent's alignment as the PARENT
      // resolved it — a centered or right-aligned parent must stay
      // centered/right, never be forced to the right edge. Walk up
      // to the first ancestor with a concrete alignment.
      let node = el ? el.parentElement : null;
      for (let guard = 0; node && guard < 32; guard++, node = node.parentElement) {
        let parentStyle;
        try {
          parentStyle = window.getComputedStyle(node);
        } catch {
          break;
        }
        if (parentStyle.textAlign === "match-parent") continue;
        return alignmentVerdict(parentStyle, node);
      }
      return null;
    }
    return null; // right / center / -webkit-right / -webkit-center / …
  }

  // "Pure paragraph": every element child is inline-level, so a text-align
  // on this block can only ever move its own lines — never a nested block.
  // Structural tags fail instantly; unknown/custom tags and text-carrying
  // inline tags get one computed-display read each. A display:contents child
  // is transparent — its own children are the block's layout participants,
  // so they are checked instead (bounded recursion; a block found anywhere
  // under it still disqualifies).
  function isParagraphPure(el) {
    return isParagraphPureDepth(el, 0);
  }

  function isParagraphPureDepth(el, depth) {
    const kids = el.children;
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      const tag = k.tagName;
      // Replaced / non-textual elements carry no text to leak into.
      if (SKIP_TAGS.has(tag)) continue;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "BUTTON") continue;
      // Inline by definition in every stylesheet that matters; SPAN/A/CODE
      // can be restyled to block by utility classes, so they still read.
      if (tag !== "SPAN" && tag !== "A" && tag !== "CODE" && PROSE_INLINE_TAGS.has(tag)) continue;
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
      if (disp === "contents" && depth < 2 && isParagraphPureDepth(k, depth + 1)) continue;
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
    const isField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

    let text = elementText(el);
    let dir = text && text.trim() ? detectBlockDir(text) : null;

    // Deep path — wrapped prose: a block that owns no Persian text directly
    // may still be the paragraph itself (div > span > "متن"). Its full text
    // is read in one bounded scan; every later gate (layout, purity) still
    // applies unchanged, so nothing but a real paragraph can be marked.
    if (dir !== "rtl" && deepTextCandidate(el, isField)) {
      const full = cappedVisibleText(el, MAX_DETECT_CHARS);
      if (full.trim() && detectBlockDir(full) === "rtl") {
        dir = "rtl";
        text = full;
      }
    }

    if (dir !== "rtl") {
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
    if (marked) stripMarks(el);

    // Persian text. Fields and semantic controls are always safe
    // targets; standalone inline text takes direction alone; every
    // other block must be a paragraph-shaped box, not a layout.
    const style = window.getComputedStyle(el);
    const disp = style.display || "";
    // Vertical writing modes progress differently; direction there is
    // the site's deliberate design, never ours to flip.
    if (style.writingMode && style.writingMode !== "horizontal-tb") return null;
    const isControl = CONTROL_TAGS.has(tag) && !disp.includes("flex") && !disp.includes("grid");
    const isInlineText =
      INLINE_TEXT_TAGS.has(tag) && (disp === "inline" || disp === "inline-block");
    if (!isField && !isControl && !isInlineText && isUnsafeLayout(disp)) {
      // Layout box (flex/grid/table/inline container) — stays clean;
      // its descendants are judged on their own.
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

    const metrics = {
      fontSize: parseFloat(style.fontSize) || 0,
      lineHeight: parseFloat(style.lineHeight) || 0
    };

    // Font-only scan (RTL off, Persian-scoped font): the mark is a font
    // anchor only — no direction, no alignment is written.
    if (!isEnabled) return { el, align: false, last: false, rtl: false, metrics };

    // Inline text: direction only; alignment belongs to its paragraph.
    // (An inline-block chip is its own little paragraph, so it also
    // takes the alignment verdict — centered chips stay centered.)
    if (isInlineText && disp === "inline") {
      return { el, align: false, last: false, rtl: true };
    }

    const verdict = alignmentVerdict(style, el);
    // The block itself must not move: if logical margins/padding would
    // swap sides when direction flips (chat bubbles pinned with
    // margin-inline:auto, search fields padded for an icon), pin the
    // physical values the site drew. Text flips; the box does not.
    const pin = {};
    // Computed style resolves margin-inline:auto to pixels, so the
    // detectable signature of a logical pin is asymmetry itself.
    if (style.marginLeft !== style.marginRight) {
      pin["margin-left"] = style.marginLeft;
      pin["margin-right"] = style.marginRight;
    }
    if (style.paddingLeft !== style.paddingRight) {
      pin["padding-left"] = style.paddingLeft;
      pin["padding-right"] = style.paddingRight;
    }
    return {
      el,
      align: verdict === "right",
      last: verdict === "justify",
      rtl: true,
      pin,
      metrics
    };
  }

  function applyAction(action, animate) {
    const el = action.el;
    if (action.remove) {
      removeBlockLayout(el, animate);
      return;
    }
    maybePrimeFont(true); // a Persian block exists — font may load now
    el.classList.add(MARKER_CLASS);
    el.classList.toggle(RTL_CLASS, action.rtl);
    el.classList.toggle(ALIGN_CLASS, action.align);
    el.classList.toggle(LAST_CLASS, action.last);
    if (action.pin) {
      for (const prop of Object.keys(action.pin)) {
        pinInline(el, prop, action.pin[prop]);
      }
    }
    applySmartLeading(el, action.metrics);
    if (action.rtl || action.align || action.last) queueVerify(el);
    if (animate && action.rtl) triggerAnimation(el);
  }

  // ───────────────────────── Cascade verification & escalation ─────────────────────────
  //
  // The alignment classes carry !important, which beats every normal author
  // rule — inline styles included. A site that answers with its own
  // !important at a higher specificity, though, would still hold the block
  // left. Every right-alignment the engine applies is therefore verified on
  // the next frame: if the computed value lost, the verdict is escalated to
  // an inline !important — the strongest author origin there is — with the
  // element's own previous inline value stored, so switching the engine off
  // restores the page byte-for-byte.

  const PREV_DIR_ATTR = "data-rastyar-prev-direction";
  const PREV_ALIGN_ATTR = "data-rastyar-prev-text-align";
  const PREV_LAST_ATTR = "data-rastyar-prev-text-align-last";
  const VERIFY_BUDGET = 400; // computed-align reads per frame

  let verifyQueue = [];
  const verifyQueued = new Set();
  let verifyTimer = 0;

  function queueVerify(el) {
    if (verifyQueue.length > 5000 || verifyQueued.has(el)) return;
    verifyQueued.add(el);
    verifyQueue.push(el);
    if (!verifyTimer) verifyTimer = requestAnimationFrame(runVerify);
  }

  function escalateInline(el, prop, value, prevAttr) {
    if (!el.hasAttribute(prevAttr)) {
      const prev = el.style.getPropertyValue(prop);
      const imp = el.style.getPropertyPriority(prop) === "important" ? "!" : "";
      el.setAttribute(prevAttr, prev + imp);
    }
    el.style.setProperty(prop, value, "important");
  }

  function runVerify() {
    verifyTimer = 0;
    const batch = verifyQueue.splice(0, VERIFY_BUDGET);
    for (const el of batch) verifyQueued.delete(el);
    if (verifyQueue.length) verifyTimer = requestAnimationFrame(runVerify);
    for (let i = 0; i < batch.length; i++) {
      const el = batch[i];
      if (!el.isConnected) continue;
      const wantsRtl = el.classList.contains(RTL_CLASS);
      const wantsAlign = el.classList.contains(ALIGN_CLASS);
      const wantsLast = el.classList.contains(LAST_CLASS);
      if (!wantsRtl && !wantsAlign && !wantsLast) continue;
      let style;
      try {
        style = window.getComputedStyle(el);
      } catch {
        continue; // detached mid-flight
      }
      if (wantsRtl && style.direction !== "rtl") {
        escalateInline(el, "direction", "rtl", PREV_DIR_ATTR);
      }
      if (wantsAlign && style.textAlign !== "right") {
        escalateInline(el, "text-align", "right", PREV_ALIGN_ATTR);
      }
      if (wantsLast && style.textAlignLast !== "right") {
        escalateInline(el, "text-align-last", "right", PREV_LAST_ATTR);
      }
    }
  }

  // Removes every trace of a previous verdict: the three classes and any
  // inline escalation, restoring the element's own inline alignment value.
  const PIN_PROPS = ["margin-left", "margin-right", "padding-left", "padding-right"];
  const pinAttr = (prop) => "data-rastyar-pin-" + prop;
  const pinOursAttr = (prop) => "data-rastyar-pin-ours-" + prop;

  function pinInline(el, prop, value) {
    const attr = pinAttr(prop);
    if (!el.hasAttribute(attr)) {
      const prev = el.style.getPropertyValue(prop);
      const imp = el.style.getPropertyPriority(prop) === "important" ? "!" : "";
      el.setAttribute(attr, prev + imp);
    }
    // Remember the value WE wrote, so restore can tell our pin apart
    // from a newer value the site itself set after us.
    el.setAttribute(pinOursAttr(prop), value);
    el.style.setProperty(prop, value, "important");
  }

  function stripMarks(el) {
    el.classList.remove(MARKER_CLASS, RTL_CLASS, ALIGN_CLASS, LAST_CLASS);
    restoreInline(el, "direction", PREV_DIR_ATTR, "rtl");
    restoreInline(el, "text-align", PREV_ALIGN_ATTR, "right");
    restoreInline(el, "text-align-last", PREV_LAST_ATTR, "right");
    for (const prop of PIN_PROPS) {
      restoreInline(el, prop, pinAttr(prop), el.getAttribute(pinOursAttr(prop)));
      el.removeAttribute(pinOursAttr(prop));
    }
    restoreSmartLeading(el);
  }

  function restoreInline(el, prop, prevAttr, oursValue) {
    if (!el.hasAttribute(prevAttr)) return;
    const raw = el.getAttribute(prevAttr) || "";
    el.removeAttribute(prevAttr);
    // If the site rewrote this inline value after us, its newer value
    // wins — never restore a stale snapshot over the site's own edit.
    if (oursValue !== null && el.style.getPropertyValue(prop) !== oursValue) return;
    if (raw === "") el.style.removeProperty(prop);
    else el.style.setProperty(prop, raw.replace(/!$/, ""), raw.endsWith("!") ? "important" : "");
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
    const judged = new Set(); // ancestors already carrying a verdict
    const collect = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (judged.has(p)) return; // covered by its paragraph's verdict
      }
      if (el.parentElement && el.parentElement.closest("." + MARKER_CLASS)) return;
      const action = analyzeBlock(el, forceVisible);
      if (action) {
        actions.push(action);
        if (!action.remove) judged.add(el);
      }
    };
    if (!isFragment && isCandidateTag(root)) collect(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        // Open shadow roots are discovered on the way and processed after
        // the light tree (closed roots are unreachable by design).
        if (node.shadowRoot) shadows.push(node.shadowRoot);
        if (isSkippedSubtreeRoot(node)) return NodeFilter.FILTER_REJECT;
        return isCandidateTag(node) || hasDirectText(node) || mayHoldProse(node)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      }
    });
    let node = walker.nextNode();
    while (node) {
      collect(node);
      node = walker.nextNode();
    }

    // Phase 2 — writes. A pure paragraph has no block descendants, and
    // inline descendants were skipped above, so no re-walk is needed.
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
    if (!el.classList.contains(MARKER_CLASS)) {
      const owner = el.closest("." + MARKER_CLASS);
      if (owner && owner !== el) return; // covered by its paragraph
    }
    const action = analyzeBlock(el);
    if (action) applyAction(action, animate);
  }

  function removeBlockLayout(el, animate) {
    stripMarks(el);
    if (animate) triggerAnimation(el);
  }

  function removeBidiLayout(animate = true) {
    const sweep = (scope) => {
      scope
        .querySelectorAll(`.${MARKER_CLASS}, .${RTL_CLASS}, .${ALIGN_CLASS}, .${LAST_CLASS}`)
        .forEach((el) => removeBlockLayout(el, animate));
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
  // shadow root gets its own MutationObserver and a copy of the engine CSS.
  // The copy is embedded right here and injected synchronously — a verdict
  // applied inside a shadow tree can never race the style it depends on.

  const shadowObservers = new Map(); // ShadowRoot -> MutationObserver

  // The engine's own rules (alignment classes + transition animations),
  // kept in lockstep with content/content.css. Shadow trees never see the
  // page's print stylesheets (selectors cannot cross the boundary), so the
  // plain rules already hold in print.
  const SHADOW_CSS = [
    ".rastyar-block.rastyar-rtl{direction:rtl!important;unicode-bidi:isolate!important}",
    ".rastyar-block.rastyar-align{text-align:right!important}",
    ".rastyar-block.rastyar-last{text-align-last:right!important}",
    "@keyframes rastyarFade{0%{opacity:.15}100%{opacity:1}}",
    ".rastyar-anim-fade{animation:rastyarFade .38s cubic-bezier(.22,1,.36,1) both!important}",
    "@keyframes rastyarBlur{0%{opacity:.35;filter:blur(5px)}100%{opacity:1;filter:blur(0)}}",
    ".rastyar-anim-blur{animation:rastyarBlur .4s cubic-bezier(.22,1,.36,1) both!important}",
    "@keyframes rastyarSlide{0%{opacity:.25;transform:translateX(16px)}100%{opacity:1;transform:translateX(0)}}",
    ".rastyar-anim-slide{animation:rastyarSlide .4s cubic-bezier(.22,1,.36,1) both!important}"
  ].join("\n");

  function injectShadowStyle(root) {
    if (!root.isConnected) return;
    if (root.querySelector("style[data-rastyar-bidi]")) return;
    const style = document.createElement("style");
    style.setAttribute("data-rastyar-bidi", "true");
    style.textContent = SHADOW_CSS + "\n" + shadowFontCSS();
    root.appendChild(style);
  }

  function ensureShadowRoot(root) {
    if (shadowObservers.has(root)) return;
    const mo = new MutationObserver((mutations) => {
      if (!scanActive) return;
      pageMutatedSinceSweep = true;
      scheduleSweep();
      for (let i = 0; i < mutations.length; i++) pendingMutations.push(mutations[i]);
      if (!mutationTimer) mutationTimer = requestAnimationFrame(processMutations);
    });
    mo.observe(root, {
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["placeholder", "contenteditable", "hidden"],
      subtree: true
    });
    shadowObservers.set(root, mo);
    // The content-script stylesheet does not cross shadow boundaries — inject
    // the embedded copy so the applied classes actually style shadow content.
    injectShadowStyle(root);
  }

  // Walks the shadow-root chain from an element up to the document, making
  // sure every open root on the way is observed, styled and walked — the
  // component the user just focused must never be a blind spot.
  function ensureShadowChain(el) {
    let node = el;
    let guard = 0;
    while (node && guard++ < 32) {
      let root = null;
      try {
        root = node.getRootNode ? node.getRootNode() : null;
      } catch {
        break;
      }
      if (!root || root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) break;
      if (!shadowObservers.has(root)) {
        ensureShadowRoot(root);
        applyBidiLayout(root, false);
      }
      node = root.host;
      if (!node) break;
    }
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
      // rootMargin below: judge blocks just before they scroll in, so
      // no frame ever paints them uncorrected.
      if (!scanActive) return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        hiddenObserver.unobserve(el);
        hiddenTracked.delete(el);
        applyBidiLayout(el, false);
      }
    }, { rootMargin: "200px" });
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

  // Set by every mutation batch — tells the shadow sweep that the page is
  // alive and worth rescanning for late-attached shadow roots.
  let pageMutatedSinceSweep = false;

  let observer = null;
  let mutationTimer = null;

  function startObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver((mutations) => {
      if (!scanActive) return;
      pageMutatedSinceSweep = true;
      scheduleSweep();
      if (pendingMutations.length > 6000) {
        // Background-tab backlog: drop the records, one full resweep
        // on the next frame is cheaper than replaying thousands.
        pendingMutations.length = 0;
        pendingMutations.push({ type: "rastyar-resweep", target: document.body });
      } else {
        for (let i = 0; i < mutations.length; i++) pendingMutations.push(mutations[i]);
      }
      if (!mutationTimer) mutationTimer = requestAnimationFrame(processMutations);
    });
    observer.observe(document.body, {
      childList: true,
      characterData: true,
      // placeholder/contenteditable/hidden changes carry no text
      // mutation, yet they change the verdict. Our own writes never
      // touch these three attributes, so this cannot self-trigger.
      attributes: true,
      attributeFilter: ["placeholder", "contenteditable", "hidden"],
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
    if (!scanActive) return;
    const batch = pendingMutations.splice(0, pendingMutations.length);
    if (batch.some((m) => m.type === "rastyar-resweep")) {
      applyBidiLayout(document.body, false);
      return;
    }

    const added = new Set();
    const changed = new Set();
    let charDataCount = 0;
    for (let i = 0; i < batch.length; i++) {
      const m = batch[i];
      const target = m.target;
      if (m.type === "characterData") {
        // Text edited in place: judge the element that owns the text node.
        charDataCount++;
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

    // Fields born in this batch join the watch: a framework re-render can
    // replace the prompt box right before a transcript lands in it.
    for (const node of added) {
      if (!node.isConnected) continue;
      if (node.tagName === "TEXTAREA" || node.tagName === "INPUT") {
        rememberField(node);
      } else if (node.childElementCount > 0 && node.childElementCount <= 60) {
        const fields = node.querySelectorAll("textarea, input");
        for (let k = 0; k < fields.length && k < 4; k++) rememberField(fields[k]);
      }
    }

    // A host may gain its shadow root long after it was last walked — any
    // mutated element carrying a still-unobserved root is adopted here.
    for (const el of changed) {
      if (el.nodeType === Node.ELEMENT_NODE && el.shadowRoot && !shadowObservers.has(el.shadowRoot)) {
        ensureShadowRoot(el.shadowRoot);
        applyBidiLayout(el.shadowRoot, false);
      }
    }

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

    // Translation bridge: a one-line summary of the batch just processed —
    // how many in-place text rewrites vs how many blocks changed — enough
    // for the bridge to recognise a page-wide translation burst without
    // exposing anything else of the engine.
    if (batchListeners.length) {
      notifyBatch({ charData: charDataCount, changed: changed.size + added.size });
    }
  }

  function collectRejudge(el, blocks) {
    if (!el.isConnected || isInSkippedContext(el)) return;
    if (isCandidateTag(el) || hasDirectText(el) || mayHoldProse(el)) blocks.add(el);
    // Wrapped prose in custom elements: a streaming token lands in an inline
    // run whose owning paragraph is a custom element no leaf selector knows.
    // Climb to the nearest ancestor that could own prose — candidate tag,
    // direct text, or prose-shaped wrapper — and re-judge that one too.
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (isCandidateTag(p) || mayHoldProse(p)) {
        blocks.add(p);
        break;
      }
    }
    const leaf = el.closest(LEAF_BLOCK_SELECTOR);
    if (leaf) blocks.add(leaf);
  }

  // ───────────────────────── Typing & dictation fields ─────────────────────────
  //
  // A field's .value never fires a MutationObserver, so typing Persian into
  // a chat box would otherwise stay left-aligned until reload. Three
  // complementary, standards-based channels cover every way text can enter
  // a field:
  //
  //   1. the composed `input` event (capture phase) — every real keystroke,
  //      paste and IME commit, INCLUDING from inside open shadow trees
  //      (composedPath() pierces the boundary that retargets `e.target`);
  //   2. the field watch — a field's value is a DOM property, not
  //      an attribute: a script writing it (dictation transcripts, autofill,
  //      framework state sync) fires NO event and NO mutation record. While
  //      the engine runs, the focused field AND every field the user
  //      touched lately are sampled on a quiet timer and re-judged the
  //      frame their content changes — a mic-pasted transcript is
  //      right-aligned the instant it lands, with no keystroke required,
  //      even while focus idles on the mic button;
  //   3. `selectionchange` — caret movement often follows a programmatic
  //      insertion, and gives the watch an immediate, event-driven prod.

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

  function scheduleField(f) {
    pendingFields.add(f);
    if (!fieldTimer) fieldTimer = requestAnimationFrame(flushFields);
  }

  function onFieldInput(e) {
    if (!scanActive) return;
    // Events cross open shadow boundaries, but `target` is retargeted to the
    // host — composedPath()[0] is the real element the user typed into.
    const path = typeof e.composedPath === "function" ? e.composedPath() : null;
    const t =
      path && path.length && path[0] && path[0].nodeType === Node.ELEMENT_NODE
        ? path[0]
        : e.target;
    if (!t || t.nodeType !== Node.ELEMENT_NODE) return;
    const tag = t.tagName;
    if (tag === "TEXTAREA") {
      // fall through
    } else if (tag === "INPUT") {
      if (!INPUT_TEXT_TYPES.has((t.getAttribute("type") || "").toLowerCase())) return;
    } else if (t.isContentEditable) {
      // Rich editors live in shadow trees more often than not — make sure
      // their root chain is observed, then re-judge the edited paragraph.
      if (t.getRootNode && t.getRootNode().nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
        ensureShadowChain(t);
      }
      const scope = (t.closest && t.closest(LEAF_BLOCK_SELECTOR)) || t;
      applyBidiLayout(scope, false);
      return;
    } else {
      return;
    }
    if (t.getRootNode && t.getRootNode().nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
      ensureShadowChain(t);
    }
    rememberField(t);
    scheduleField(t);
  }

  document.addEventListener("input", onFieldInput, { capture: true, passive: true });
  document.addEventListener(
    "change",
    (e) => {
      if (!scanActive) return;
      const t = e.target;
      if (t && t.tagName === "SELECT") scheduleField(t);
    },
    { capture: true, passive: true }
  );

  // ── The field watch (dictation, autofill, silent writes) ──

  let watchTimer = 0;
  let selTimer = 0;
  const watchSnapshots = new WeakMap();

  // ── Recently-used fields ──
  // The active element is not always the field a script writes to: the
  // user clicks the mic BUTTON, and the dictation transcript lands in the
  // prompt textarea while focus sits on the button. Every input/textarea
  // the user touches — by focus, by typing, or by being freshly added to
  // the page — is kept in this small recency-ordered set and sampled by
  // the same quiet timer, so a silent value write is caught within one
  // tick wherever focus happens to be.
  const RECENT_FIELD_LIMIT = 8;
  const recentFields = new Set(); // insertion-ordered LRU
  const recentFieldSeen = new Map(); // field -> last touch/change time
  const RECENT_FIELD_TTL_MS = 5 * 60 * 1000; // untouched fields leave the watch

  function ensureWatchTimer() {
    if (scanActive && !watchTimer) watchTimer = setInterval(watchTick, 350);
  }

  function rememberField(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
    const tag = el.tagName;
    if (tag !== "TEXTAREA" && tag !== "INPUT" && tag !== "SELECT") return;
    if (tag === "INPUT" && !INPUT_TEXT_TYPES.has((el.getAttribute("type") || "").toLowerCase())) return;
    if (recentFields.has(el)) recentFields.delete(el);
    recentFields.add(el);
    recentFieldSeen.set(el, Date.now());
    while (recentFields.size > RECENT_FIELD_LIMIT) {
      const oldest = recentFields.values().next().value;
      recentFields.delete(oldest);
      recentFieldSeen.delete(oldest);
    }
    ensureWatchTimer();
  }

  document.addEventListener(
    "focusin",
    (e) => {
      if (!scanActive) return;
      const path = typeof e.composedPath === "function" ? e.composedPath() : null;
      const t =
        path && path.length && path[0] && path[0].nodeType === Node.ELEMENT_NODE
          ? path[0]
          : e.target;
      rememberField(t);
    },
    { capture: true, passive: true }
  );

  // document.activeElement stops at the host of a shadow tree; the real
  // target is one .activeElement hop further in, on every open root.
  function deepActiveElement() {
    let el = null;
    try {
      el = document.activeElement;
    } catch {
      return null;
    }
    let guard = 0;
    while (el && el.shadowRoot && el.shadowRoot.activeElement && guard++ < 16) {
      el = el.shadowRoot.activeElement;
    }
    return el;
  }

  function fieldSnapshot(el) {
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return String(el.value || "");
    // Editable region: its paragraphs are covered by the observers once the
    // shadow chain is ensured; the snapshot only needs to detect change.
    return cappedVisibleText(el, 4096);
  }

  function watchTick() {
    if (!scanActive) return;
    if (document.hidden) {
      // A hidden tab pays no standing timer; visibilitychange re-arms.
      if (watchTimer) {
        clearInterval(watchTimer);
        watchTimer = 0;
      }
      return;
    }
    // 1. The focused element — what the user is working in right now.
    const ae = deepActiveElement();
    if (ae && ae.isContentEditable === true) {
      // Rich editors are mutation-visible once their root chain is
      // ensured; the snapshot only needs to detect the change.
      if (ae.getRootNode && ae.getRootNode().nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
        ensureShadowChain(ae);
      }
      const ceSnap = fieldSnapshot(ae);
      if (watchSnapshots.get(ae) !== ceSnap) {
        watchSnapshots.set(ae, ceSnap);
        const scope = (ae.closest && ae.closest(LEAF_BLOCK_SELECTOR)) || ae;
        applyBidiLayout(scope, false);
      }
    }
    // 2. The recently-used fields — a dictation transcript lands in the
    //    prompt box while focus idles on the mic button or the STT UI;
    //    silent value writes are caught here within one tick, wherever
    //    focus currently sits.
    const candidates =
      ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT") ? [ae] : [];
    for (const f of recentFields) {
      if (!f.isConnected) {
        recentFields.delete(f);
        recentFieldSeen.delete(f);
        continue;
      }
      // A field untouched for minutes leaves the watch, so a page
      // that went still eventually has no standing timer at all.
      // The focused field is exempt while it holds focus.
      if (
        f !== ae &&
        Date.now() - (recentFieldSeen.get(f) || 0) > RECENT_FIELD_TTL_MS
      ) {
        recentFields.delete(f);
        recentFieldSeen.delete(f);
        continue;
      }
      if (candidates.indexOf(f) === -1) candidates.push(f);
    }
    if (candidates.length === 0 && !(ae && ae.isContentEditable === true)) {
      // Nothing watched any more — the interval puts itself to sleep
      // until the next field is touched (rememberField re-arms it).
      if (watchTimer) {
        clearInterval(watchTimer);
        watchTimer = 0;
      }
      return;
    }
    for (let i = 0; i < candidates.length; i++) {
      const f = candidates[i];
      // Late shadow roots are usually born exactly here: the user clicks
      // into a component whose root attached after the last walk.
      if (f.getRootNode && f.getRootNode().nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
        ensureShadowChain(f);
      }
      const snap = fieldSnapshot(f);
      if (watchSnapshots.get(f) === snap) continue;
      watchSnapshots.set(f, snap);
      recentFieldSeen.set(f, Date.now()); // live field stays watched
      scheduleField(f);
    }
  }

  // Caret movement is the most common side effect of a programmatic
  // insertion — ride it for an immediate check instead of waiting a tick.
  document.addEventListener("selectionchange", () => {
    if (!scanActive || selTimer || recentFields.size === 0) return;
    selTimer = requestAnimationFrame(() => {
      selTimer = 0;
      watchTick();
    });
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && scanActive && recentFields.size > 0) ensureWatchTimer();
  });

  function startWatchers() {
    // No standing interval: the field watch arms itself when a field is
    // touched, and the shadow sweep is scheduled by mutations.
    scheduleSweep();
  }

  function stopWatchers() {
    if (watchTimer) {
      clearInterval(watchTimer);
      watchTimer = 0;
    }
    if (selTimer) {
      cancelAnimationFrame(selTimer);
      selTimer = 0;
    }
    recentFields.clear();
    recentFieldSeen.clear();
    stopSweep();
  }

  // ───────────────────────── Shadow sweep ─────────────────────────
  //
  // Discovery safety net: a component can attach its shadow root long after
  // its host was last walked, with no light-DOM mutation ever touching the
  // host again. While the engine runs, a quiet sweep rescans the page — only
  // when something actually mutated since the previous pass, never on a
  // still page — adopts hosts whose root is still unobserved, re-injects any
  // shadow style a framework re-render may have dropped, and adapts its own
  // cadence to the measured cost of the scan.

  let sweepTimer = 0;
  let sweepInterval = 2500;

  function scheduleSweep() {
    if (sweepTimer || !scanActive) return;
    sweepTimer = setTimeout(() => {
      sweepTimer = 0;
      shadowSweep();
      // Re-arm only if the page mutated again while we swept — a still
      // page never pays for a standing timer.
      if (pageMutatedSinceSweep) scheduleSweep();
    }, sweepInterval);
  }

  function stopSweep() {
    if (sweepTimer) {
      clearTimeout(sweepTimer);
      sweepTimer = 0;
    }
  }

  function shadowSweep() {
    if (!scanActive || document.hidden || !document.body) return;
    const t0 = performance.now();
    // 1. Style re-injection + dropped roots (cheap, map-bounded).
    for (const [root, mo] of Array.from(shadowObservers)) {
      if (!root.isConnected) {
        mo.disconnect();
        shadowObservers.delete(root);
      } else {
        injectShadowStyle(root);
      }
    }
    // 2. Adopt hosts whose root attached after its last walk — a scan is
    //    only worth it when the page has actually mutated since the last one.
    if (pageMutatedSinceSweep) {
      pageMutatedSinceSweep = false;
      let found = 0;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
        acceptNode(n) {
          if (!n.shadowRoot) return NodeFilter.FILTER_SKIP;
          return shadowObservers.has(n.shadowRoot)
            ? NodeFilter.FILTER_SKIP
            : NodeFilter.FILTER_ACCEPT;
        }
      });
      let n;
      while ((n = walker.nextNode())) {
        ensureShadowRoot(n.shadowRoot);
        applyBidiLayout(n.shadowRoot, false);
        if (++found >= 24) break;
      }
    }
    // 3. Self-tuning cadence: a heavy scan backs off, a cheap one settles.
    const cost = performance.now() - t0;
    sweepInterval =
      cost > 8 ? Math.min(sweepInterval * 2, 20000) : Math.max(2500, sweepInterval / 2);
  }

  // ───────────────────────── Animations ─────────────────────────

  function getAnimClass() {
    if (!currentAnimation || currentAnimation === "none") return null;
    return `rastyar-anim-${currentAnimation}`;
  }

  const REDUCED_MOTION =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let animatingCount = 0;
  const ANIMATING_CAP = 48; // a page-wide toggle never animates 1,000 blocks

  function triggerAnimation(el) {
    if (REDUCED_MOTION || animatingCount >= ANIMATING_CAP) return;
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
    animatingCount++;
    el.addEventListener(
      "animationend",
      () => {
        el.classList.remove(animClass);
        animatingCount = Math.max(0, animatingCount - 1);
      },
      { once: true }
    );
  }

  // ───────────────────────── State application ─────────────────────────

  function showToast(message, isOff = false) {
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
      textEl.textContent = message;
    }

    toast.classList.toggle("rastyar-toast-off", Boolean(isOff));
    toast.classList.add("rastyar-toast-visible");

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("rastyar-toast-visible");
      // Leave no trace behind: the toast element removes itself.
      setTimeout(() => toast.remove(), 350);
    }, 1900);
  }

  // animate: user-initiated toggles animate the corrected blocks; the boot
  // pass applies silently so the very first paint is already final.
  function transitionEngine(nextScan, nextRtl, animate = true) {
    scanActive = Boolean(nextScan);
    isEnabled = Boolean(nextRtl);
    if (scanActive) {
      if (document.body) bodyApplied = true;
      ensureHiddenObserver();
      // Re-judge from a clean slate in the same synchronous turn: a
      // verdict painted for the previous mode (direction on/off) must
      // never survive into the next one, and nothing paints in between.
      removeBidiLayout(false);
      applyBidiLayout(document.body, animate);
      startObserver();
      startWatchers();
    } else {
      stopWatchers();
      stopObserver();
      flushHidden();
      // Any queued verification is moot — drop it before it could re-assert
      // an inline style on a block we are about to clean.
      if (verifyTimer) {
        cancelAnimationFrame(verifyTimer);
        verifyTimer = 0;
      }
      verifyQueue.length = 0;
      verifyQueued.clear();
      removeBidiLayout(animate);
      if (!fontActive()) {
        // Fully off for this site: drop the injected shadow styles
        // and observers too, so the DOM returns to the site's own.
        // (With the font still on in page scope they stay — the
        // shadow font rules live in that style element.)
        for (const [root, mo] of shadowObservers) {
          mo.disconnect();
          try {
            const style = root.querySelector("style[data-rastyar-bidi]");
            if (style) style.remove();
          } catch { /* detached root */ }
        }
        shadowObservers.clear();
      }
    }

    // Keep the extension icon's badge in sync on every state change.
    broadcastState();
  }

  // ───────────────────────── Keyboard shortcut ─────────────────────────

  // Did the storage.onChanged listener attach? In injected contexts without
  // event access the shortcut applies the change by hand instead.
  let storageEventsLive = false;

  // The shortcut TOGGLES the site's switches — both features, this site.
  // On: explicit per-site exceptions (rtl + font), even when the global keys
  // are off. Off: explicit false exceptions, so a following global ON still
  // can't resurrect the site. Existing font picks are merged, never lost.
  function toggleSiteViaShortcut() {
    const fallback = () => {
      const next = !isEnabled;
      transitionEngine(next || (fontActive() && fontScope === "persian"), next, true);
      showToast(
        next ? "راست‌چین برای این صفحه روشن شد" : "راست‌چین برای این صفحه خاموش شد",
        !next
      );
    };
    try {
      if (!(chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.sync)) {
        fallback();
        return;
      }
      chrome.storage.sync.get("siteStates", (res) => {
        if (chrome.runtime.lastError) {
          fallback();
          return;
        }
        const states = RS.normalizeSiteStates(res && res.siteStates);
        const prev = states[SITE_KEY] && typeof states[SITE_KEY] === "object" ? states[SITE_KEY] : {};
        const anyOn =
          RS.effectiveRtl(states, SITE_KEY, alwaysOn) ||
          RS.effectiveFont(states, SITE_KEY, fontsEnabled);
        const next = !anyOn;
        // An exception equal to the global value is no exception:
        // store only what differs, so the site follows future global
        // changes instead of being trapped by an invisible override.
        const entry = { ...prev };
        if (next === Boolean(alwaysOn)) delete entry.rtl;
        else entry.rtl = next;
        if (next === Boolean(fontsEnabled)) delete entry.font;
        else entry.font = next;
        if (Object.keys(entry).length > 0) states[SITE_KEY] = entry;
        else delete states[SITE_KEY];
        chrome.storage.sync.set({ siteStates: states }, () => {
          if (chrome.runtime.lastError) {
            fallback();
            return;
          }
          const message = next ? "راستیار برای این سایت روشن شد" : "راستیار برای این سایت خاموش شد";
          // With live change events the write itself re-applies everything;
          // without them (injected context) apply by hand right here.
          if (storageEventsLive) {
            showToast(message, !next);
          } else {
            syncFromStorage(true, () => showToast(message, !next));
          }
        });
      });
    } catch {
      fallback();
    }
  }

  window.addEventListener(
    "keydown",
    (e) => {
      if (!IS_TOP_FRAME || e.repeat) return;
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
        toggleSiteViaShortcut();
      }
    },
    true
  );

  // ───────────────────────── Printing ─────────────────────────

  // The print layout can reveal content that is display:none on screen
  // (collapsed sections, print-only blocks). Judge the whole document once
  // before the print dialog renders it, ignoring on-screen visibility, so a
  // printed selection stays right-aligned exactly like the page.
  let printJudged = null; // blocks judged under print visibility
  window.addEventListener("beforeprint", () => {
    if (!scanActive || !document.body) return;
    const before = new Set(document.querySelectorAll("." + MARKER_CLASS));
    applyBidiLayout(document.body, false, true);
    printJudged = new Set(before);
    document
      .querySelectorAll("." + MARKER_CLASS)
      .forEach((el) => printJudged.add(el));
  });
  window.addEventListener("afterprint", () => {
    if (!printJudged) return;
    const blocks = Array.from(printJudged).filter((el) => el.isConnected);
    printJudged = null;
    if (!scanActive) return;
    // Re-judge under screen visibility, deepest first, so a block
    // that was only visible in print never keeps a stale verdict.
    const depth = (el) => {
      let d = 0;
      for (let n = el.parentElement; n; n = n.parentElement) d++;
      return d;
    };
    blocks.sort((a, b) => depth(b) - depth(a));
    for (const el of blocks) applyBlock(el, false);
  });

  // Stylesheets can land after the first pass (the engine boots as soon
  // as <body> exists, often while <link rel=stylesheet> is still in
  // flight), and a late stylesheet can change what "the site's own
  // alignment" means. Re-judge once the DOM is parsed; at load, only
  // when new stylesheets actually arrived after that — a still page
  // never pays for a second full walk, and nothing ever flashes.
  let sheetCountAtDcl = -1;
  function realignMarkedBlocks() {
    if (!scanActive || !document.body) return;
    applyBidiLayout(document.body, false);
  }

  // ───────────────────────── Published engine surface ─────────────────────────
  //
  // A minimal, frozen bridge for the translation module (translate.js):
  // it can listen to a summary of every processed mutation batch — so a
  // translation-sized burst of in-place text rewrites can be recognised —
  // and ask for one full silent re-sweep. Nothing else of the engine is
  // exposed, and the engine itself never depends on the bridge: with no
  // listener registered the notify is a no-op comparison.
  const batchListeners = [];

  function notifyBatch(summary) {
    for (let i = 0; i < batchListeners.length; i++) {
      try {
        batchListeners[i](summary);
      } catch {
        // A listener's error must never break the engine's own flow.
      }
    }
  }

  globalThis.RASTYAR_ENGINE = Object.freeze({
    onBatch(fn) {
      if (typeof fn === "function") batchListeners.push(fn);
    },
    resweep() {
      realignMarkedBlocks();
    },
    isActive() {
      return scanActive;
    }
  });

  let resizeTimer = 0;
  window.addEventListener(
    "resize",
    () => {
      if (!scanActive || resizeTimer) return;
      resizeTimer = setTimeout(() => {
        resizeTimer = 0;
        if (!scanActive) return;
        document
          .querySelectorAll("." + MARKER_CLASS)
          .forEach((el) => applyBlock(el, false));
      }, 250);
    },
    { passive: true }
  );

  document.addEventListener(
    "DOMContentLoaded",
    () => {
      sheetCountAtDcl = document.styleSheets ? document.styleSheets.length : -1;
      realignMarkedBlocks();
    },
    { once: true }
  );
  window.addEventListener(
    "load",
    () => {
      const now = document.styleSheets ? document.styleSheets.length : -1;
      if (now !== sheetCountAtDcl) realignMarkedBlocks();
    },
    { once: true }
  );

  // ───────────────────────── Popup messaging ─────────────────────────

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !message.type) return;

    if (message.type === "RASTYAR_GET_STATE") {
      sendResponse({ enabled: isEnabled, fontEnabled: fontActive(), count: markedCount() });
      return true;
    }

    // The popup changed a setting — re-read storage and re-apply, then
    // answer with the fresh live state.
    // The popup's rescan button: one full silent re-judge of the page.
    if (message.type === "RASTYAR_RESCAN") {
      realignMarkedBlocks();
      broadcastState();
      sendResponse({ enabled: isEnabled, fontEnabled: fontActive(), count: markedCount() });
      return true;
    }

    if (message.type === "RASTYAR_REFRESH") {
      syncFromStorage(true, () => {
        sendResponse({ enabled: isEnabled, fontEnabled: fontActive(), count: markedCount() });
      });
      return true;
    }

    return false;
  });

  // Live sync: settings changed anywhere (popup, another device, migration)
  // re-apply on every open tab. The change records carry the new values,
  // so no storage re-read is needed on this hot path.
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      const res = {};
      let structural = false;
      for (const key of STORE_KEYS) {
        if (!(key in changes)) continue;
        res[key] = changes[key].newValue;
        if (key !== "animation" && key !== "shortcut") structural = true;
      }
      if (Object.keys(res).length === 0) return;
      // A removed key means "back to default", not "keep the old value".
      if ("alwaysOn" in res && res.alwaysOn === undefined) res.alwaysOn = true;
      if ("fontsEnabled" in res && res.fontsEnabled === undefined) res.fontsEnabled = true;
      if ("fontScope" in res && res.fontScope === undefined) res.fontScope = "persian";
      if ("siteStates" in res && res.siteStates === undefined) res.siteStates = {};
      if ("defaultFont" in res && res.defaultFont === undefined) res.defaultFont = DEFAULT_FAMILY;
      const before = [
        rtlActive(), fontActive(), resolvedFontFamily(),
        fontScope
      ].join("|");
      absorbSettings(res);
      const after = [
        rtlActive(), fontActive(), resolvedFontFamily(),
        fontScope
      ].join("|");
      // A change for another site (or an equal value) must not make
      // every open tab re-apply and animate.
      if (structural && before !== after) {
        applyAll(true);
        broadcastState();
      }
    });
    storageEventsLive = true;
  } catch {
    // Storage events unavailable (injected context) — the popup's
    // RASTYAR_REFRESH message still covers user-driven changes.
  }

  // ───────────────────────── Instant boot ─────────────────────────
  // No flash, no gap: three things happen in parallel with parsing.
  //   1. The font face is declared synchronously at document_start
  //      and the chosen family is preloaded as soon as the settings
  //      confirm the font is on for this site and the page shows a
  //      Persian signal, so the first Persian glyph paints in the
  //      right family — while an English page, or a site where the
  //      user disabled the font, loads no font file at all.
  //   2. Settings are fetched immediately, not after <body> exists —
  //      storage answers while the parser is still working.
  //   3. The verdict pass runs the moment <body> is inserted, and the
  //      mutation observer then keeps up chunk by chunk, ahead of
  //      paint. When the real settings land they simply re-apply.
  // Preload gate: the chosen family is preloaded only once the real
  // settings are known AND the font is on for this site AND the page
  // shows a Persian signal (or a block was just judged Persian, or
  // the scope is the whole page). An English page — or a site where
  // the user turned the font off — loads no font file at all, and a
  // user-chosen family is never preceded by a wrong-family preload.
  function pageLooksPersian() {
    try {
      const html = document.documentElement;
      const lang = (html && html.getAttribute("lang")) || "";
      if (/^(fa|ar|ur|ps|ckb)\b/i.test(lang)) return true;
      if (html && html.getAttribute("dir") === "rtl") return true;
      if (RTL_HINT_RE.test(document.title || "")) return true;
      if (document.body) {
        return RTL_HINT_RE.test(cappedVisibleText(document.body, 4000));
      }
    } catch { /* restricted context */ }
    return false;
  }

  function maybePrimeFont(confirmedPersian = false) {
    if (!settingsLoaded || !fontActive()) return;
    if (fontPrimedFamily === resolvedFontFamily()) return;
    if (!confirmedPersian && fontScope !== "page" && !pageLooksPersian()) return;
    fontPrimedFamily = resolvedFontFamily();
    primeFont();
  }

  function primeFont() {
    try {
      applyFont();
      const def = FONT_CATALOG[resolvedFontFamily()];
      if (def && chrome.runtime && chrome.runtime.getURL) {
        const link = document.createElement("link");
        link.rel = "preload";
        link.as = "font";
        link.type = "font/woff2";
        link.crossOrigin = "anonymous";
        link.href = chrome.runtime.getURL(def.files[400]);
        link.onload = link.onerror = () => link.remove();
        (document.head || document.documentElement).appendChild(link);
      }
      if (document.fonts && document.fonts.load) {
        document.fonts.load(`400 16px '${def ? def.cssFamily : "Vazirmatn"}'`).catch(() => {});
      }
    } catch {
      // Restricted context — the settings pass below still applies all.
    }
  }

  function whenBodyReady(cb) {
    if (document.body) {
      cb();
      return;
    }
    let done = false;
    const finish = () => {
      if (done || !document.body) return;
      done = true;
      mo.disconnect();
      cb();
    };
    const mo = new MutationObserver(finish);
    mo.observe(document, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", finish, { once: true });
  }

  function bootApply() {
    if (bodyApplied || !document.body) return;
    bodyApplied = true;
    if (scanActive) {
      ensureHiddenObserver();
      applyBidiLayout(document.body, false);
      startObserver();
      startWatchers();
    }
    broadcastState();
  }

  // Declare the @font-face rules at document_start (no file loads
  // until a Persian block actually uses the family); the preload
  // itself waits for settings + a Persian signal (maybePrimeFont).
  try {
    applyFont();
  } catch { /* restricted context */ }
  syncFromStorage(false, () => {
    if (document.body) bootApply();
    else whenBodyReady(bootApply);
  });
  // Settings may land after body; if the scanner was already armed by
  // the optimistic defaults, the body pass must not wait for storage.
  whenBodyReady(bootApply);
})();
