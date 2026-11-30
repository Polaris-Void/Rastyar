(() => {
  if (window.__rastyarLoaded) return;
  window.__rastyarLoaded = true;

  const FONT_CATALOG = (globalThis.RASTYAR_FONTS && globalThis.RASTYAR_FONTS.FONTS) || {};
  const DEFAULT_FONT = { family: "vazirmatn", skipIcons: true, skipCode: true };

  const FONT_STYLE_ID = "rastyar-font-style";
  const FONT_FALLBACK = "Tahoma, 'Segoe UI', system-ui, -apple-system, sans-serif";

  // Class-name heuristics for popular icon fonts — these elements keep their own font.
  const ICON_CLASS_HEURISTICS = ["icon", "Icon", "fa-", "mdi", "glyph", "ligature"];

  // Unicode ranges for Persian/Arabic script used by the smart detector
  const PERSIAN_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LATIN_CHAR_RE = /[A-Za-z]/;
  const DIGIT_OR_SPACE_RE = /[\s\d\u06F0-\u06F9]/;

  // Thresholds for the "smart" auto mode
  const SMART_MIN_LETTERS = 40;
  const SMART_PERSIAN_RATIO = 0.25;
  const SMART_SAMPLE_MAX_LETTERS = 4000;
  const SMART_SAMPLE_MAX_NODES = 400;
  const SMART_RECHECK_DELAY = 1500;

  // autoMode: "off" | "smart" (auto mode: off, or smart Persian detection)
  let autoMode = "off";
  let smartDecision = null; // true/false once enough text was sampled
  let smartRecheckTimer = null;

  // alwaysOn: the master switch — when true, the smart engine runs on every
  // site unconditionally (the per-site memory and the page gate are bypassed).
  let alwaysOn = false;

  let isEnabled = false;
  let currentAnimation = "blur";
  let currentShortcut = {
    key: "KeyR",
    display: "Alt + R",
    altKey: true,
    ctrlKey: false,
    shiftKey: false,
    metaKey: false
  };
  let siteStates = {};
  let currentFont = { ...DEFAULT_FONT };

  const SITE_KEY = location.hostname || "local-file";

  let observer = null;
  let mutationTimer = null;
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
    "SELECT", "OPTION"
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
    "rastyar-anim-wave"
  ];

  const SMART_TEXT_SELECTOR = "p, h1, h2, h3, h4, h5, h6, li, td, th, blockquote, figcaption, dd, dt";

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

  // ───────────────────────── Smart Persian detection ─────────────────────────
  //
  // Page-level gate of the "smart" auto mode: is this page Persian enough to
  // run the engine at all? The master switch skips it (engine everywhere).

  function samplePersianRatio() {
    if (!document.body) return -1;
    const nodes = document.body.querySelectorAll(SMART_TEXT_SELECTOR);
    let letters = 0;
    let persian = 0;
    for (let i = 0; i < nodes.length && i < SMART_SAMPLE_MAX_NODES && letters < SMART_SAMPLE_MAX_LETTERS; i++) {
      const text = (nodes[i].textContent || "").trim();
      if (!text) continue;
      for (const ch of text) {
        if (DIGIT_OR_SPACE_RE.test(ch)) continue;
        if (LATIN_CHAR_RE.test(ch)) {
          letters++;
        } else if (PERSIAN_CHAR_RE.test(ch)) {
          letters++;
          persian++;
        }
      }
    }
    if (letters < SMART_MIN_LETTERS) return -1; // not enough text to decide
    return persian / letters;
  }

  function evaluateSmartMode() {
    const ratio = samplePersianRatio();
    if (ratio < 0) {
      // Page text may still be loading — re-check once
      if (!smartRecheckTimer) {
        smartRecheckTimer = setTimeout(() => {
          smartRecheckTimer = null;
          if (autoMode === "smart" && smartDecision === null) {
            const r = samplePersianRatio();
            smartDecision = r >= 0 && r >= SMART_PERSIAN_RATIO;
            applyEffective(true);
          }
        }, SMART_RECHECK_DELAY);
      }
      return;
    }
    smartDecision = ratio >= SMART_PERSIAN_RATIO;
  }

  // ───────────────────────── Script detection ─────────────────────────
  //
  // Only strong characters vote — letters decide, everything else (digits,
  // punctuation, combining marks, emoji, symbols) is neutral. Every major
  // script is classified, so the engine knows its direction on any page.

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

  // Latin, Greek, Cyrillic, Armenian, Indic, Thai, Georgian, Ethiopic, Khmer,
  // CJK, Hangul, Kana, Bopomofo, Yi, Vai, Cherokee…
  const LTR_RANGES = [
    [0x0041, 0x005a], [0x0061, 0x007a],
    [0x00c0, 0x024f], [0x0370, 0x058f],
    [0x0900, 0x10ff], [0x1100, 0x17ff],
    [0x1e00, 0x1fff], [0x2c60, 0x2c7f],
    [0x3041, 0x30ff], [0x3105, 0x31ff],
    [0x3400, 0x4dbf], [0x4e00, 0x9fff],
    [0xa000, 0xa48f], [0xa500, 0xa62f], [0xa640, 0xa69f],
    [0xa720, 0xa7ff], [0xab30, 0xab6f], [0xac00, 0xd7af],
    [0xf900, 0xfaff], [0xfb00, 0xfb06],
    [0xff21, 0xff3a], [0xff41, 0xff5a], [0xff66, 0xff9f]
  ];

  // Ranges are sorted, so the scan stops at the first range past the value.
  function inRanges(c, ranges) {
    for (let i = 0; i < ranges.length; i++) {
      if (c < ranges[i][0]) return false;
      if (c <= ranges[i][1]) return true;
    }
    return false;
  }

  // 1 = RTL letter, -1 = LTR letter, 0 = neutral
  function strongType(c) {
    if (c < 0x0590) {
      return c >= 0x0041 && inRanges(c, LTR_RANGES) ? -1 : 0;
    }
    if (inRanges(c, RTL_RANGES)) {
      return inRanges(c, ARABIC_NEUTRAL_RANGES) ? 0 : 1;
    }
    return inRanges(c, LTR_RANGES) ? -1 : 0;
  }

  // "rtl" | "ltr" | null. The dominant script wins; a perfect tie falls back
  // to the first strong letter (Unicode's first-strong heuristic). Blocks
  // with no letters at all (numbers, symbols) are left exactly as the site
  // drew them — nothing is guessed.
  function detectTextDirection(text) {
    if (!text) return null;
    const max = Math.min(text.length, MAX_DETECT_CHARS);
    let rtl = 0;
    let ltr = 0;
    let firstStrong = 0; // 1 = first strong letter was RTL, -1 = LTR
    for (let i = 0; i < max; i++) {
      const t = strongType(text.charCodeAt(i));
      if (t === 0) continue;
      if (t < 0) {
        ltr++;
        if (firstStrong === 0) firstStrong = -1;
      } else {
        rtl++;
        if (firstStrong === 0) firstStrong = 1;
      }
    }
    if (rtl === 0 && ltr === 0) return null;
    if (rtl !== ltr) return rtl > ltr ? "rtl" : "ltr";
    return firstStrong === 1 ? "rtl" : "ltr";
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

  function fontExclusionNots(font) {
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
    return nots.map((n) => `:not(${n})`).join("");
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
    const nots = fontExclusionNots(font);
    return [
      `@font-face { font-family: '${family}'; font-style: normal; font-weight: 400; font-display: swap; src: url('${regularUrl}') format('woff2'); }`,
      `@font-face { font-family: '${family}'; font-style: normal; font-weight: 700; font-display: swap; src: url('${boldUrl}') format('woff2'); }`,
      `html { font-family: '${family}', ${FONT_FALLBACK} !important; }`,
      `html body, html body *${nots} { font-family: '${family}', ${FONT_FALLBACK} !important; }`
    ].join("\n");
  }

  function applyFont() {
    let styleEl = document.getElementById(FONT_STYLE_ID);
    const family = currentFont && currentFont.family;
    if (!family || family === "none" || !FONT_CATALOG[family]) {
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

  // ───────────────────────── State handling ─────────────────────────

  // Per-site memory: an explicit choice for this domain outlives navigation,
  // reloads and browser restarts (persisted in chrome.storage.sync).
  // With auto mode "smart", a saved "on" overrides the detector, so the
  // domain opens right-aligned with zero surprises.
  function effectiveEnabled() {
    // Master switch first: "always on" runs the smart engine on every site —
    // the page gate and per-site memory matter only while it is off.
    if (alwaysOn) return true;
    const override = Object.prototype.hasOwnProperty.call(siteStates, SITE_KEY)
      ? siteStates[SITE_KEY]
      : undefined;
    if (override === "on") return true;
    if (override === "off") return false;
    if (autoMode === "smart") return smartDecision === true;
    return false;
  }

  // animate: user-driven changes animate the corrected blocks; the boot pass
  // (and late storage syncs) apply silently so the first paint is final.
  function applyEffective(animate = false) {
    const next = effectiveEnabled();
    if (next !== isEnabled) {
      setEnabled(next, false, animate);
    }
  }

  function readStore() {
    try {
      if (chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.get(["animation", "shortcut", "mode", "siteStates", "font", "alwaysOn"], (res) => {
          if (chrome.runtime.lastError || !res) {
            applyEffective();
            return;
          }
          if (res.animation) currentAnimation = res.animation;
          if (res.shortcut) currentShortcut = res.shortcut;
          if (res.mode === "off" || res.mode === "smart") autoMode = res.mode;
          if (res.alwaysOn !== undefined) alwaysOn = Boolean(res.alwaysOn);
          if (res.siteStates && typeof res.siteStates === "object") siteStates = res.siteStates;
          if (res.font && typeof res.font === "object") {
            currentFont = { ...DEFAULT_FONT, ...res.font };
          }
          applyFont();
          // Master mode needs no page gate at all — skip the sampling.
          if (autoMode === "smart" && smartDecision === null && !alwaysOn) {
            evaluateSmartMode();
          }
          applyEffective();
        });

        chrome.storage.onChanged.addListener((changes, area) => {
          if (area !== "sync") return;
          let structureChanged = false;
          if (changes.animation && changes.animation.newValue) {
            currentAnimation = changes.animation.newValue;
          }
          if (changes.shortcut && changes.shortcut.newValue) {
            currentShortcut = changes.shortcut.newValue;
          }
          if (changes.mode) {
            const v = changes.mode.newValue;
            autoMode = v === "smart" ? v : "off";
            structureChanged = true;
            if (autoMode === "smart" && smartDecision === null && !alwaysOn) {
              evaluateSmartMode();
            }
          }
          if (changes.alwaysOn) {
            alwaysOn = Boolean(changes.alwaysOn.newValue);
            structureChanged = true;
            // Leaving master mode: the page gate may never have run yet.
            if (!alwaysOn && autoMode === "smart" && smartDecision === null) {
              evaluateSmartMode();
            }
          }
          if (changes.siteStates) {
            siteStates = changes.siteStates.newValue && typeof changes.siteStates.newValue === "object"
              ? changes.siteStates.newValue
              : {};
            structureChanged = true;
          }
          if (changes.font) {
            currentFont = changes.font.newValue && typeof changes.font.newValue === "object"
              ? { ...DEFAULT_FONT, ...changes.font.newValue }
              : { ...DEFAULT_FONT };
            applyFont();
          }
          if (structureChanged) {
            applyEffective(true);
          }
        });
      }
    } catch {
      // Ignore storage access errors
    }
  }

  // ───────────────────────── Element targeting ─────────────────────────

  const MARKER_CLASS = "rastyar-block";
  const RTL_CLASS = "rastyar-rtl";
  const LTR_CLASS = "rastyar-ltr";
  const ALIGN_CLASS = "rastyar-align";
  const BIDI_CLASSES = [MARKER_CLASS, RTL_CLASS, LTR_CLASS, ALIGN_CLASS];

  // Deliberate centering/justification is preserved; only the direction (and
  // start-alignment) of a block is ever corrected.
  const PRESERVED_ALIGNMENTS = new Set([
    "center", "justify", "justify-all", "-webkit-center", "match-parent"
  ]);

  // Generous cap — effectively scans whole blocks, only bounding huge pages.
  const MAX_DETECT_CHARS = 20000;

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
  //
  // One engine behind every activation path (master switch, smart auto mode,
  // per-site switch, keyboard shortcut). Each text block reads its own text,
  // detects its dominant script and is compared with the direction and
  // alignment the site actually gave it:
  //
  //   • already right → left completely untouched (not even a class);
  //   • Persian/RTL text → flows RTL and start-aligned, on any site;
  //   • Latin text → only corrected when its base direction is wrong, so a
  //     deliberately aligned English block keeps the designer's choice.
  //
  // The verdicts are computed in two phases — every read happens before the
  // first write — so no block is judged against a direction an earlier class
  // made it inherit, and the browser recalculates styles once, not per block.

  function analyzeBlock(el) {
    const marked = el.classList.contains(MARKER_CLASS);
    const dir = detectTextDirection(elementText(el));
    if (!dir) return marked ? { el, remove: true } : null;

    const style = window.getComputedStyle(el);
    const disp = style.display || "";
    if (isUnsafeLayout(disp)) {
      // Its display changed since it was fixed — undo rather than reflow it.
      return marked ? { el, remove: true } : null;
    }
    if (!isRendered(el, disp)) {
      if (!marked) trackHidden(el);
      return null;
    }

    const dirClass = dir === "rtl" ? RTL_CLASS : LTR_CLASS;
    if (marked) {
      return el.classList.contains(dirClass) ? null : { el, retarget: dir };
    }

    const align = style.textAlign;
    const dirMismatch = style.direction !== dir;
    const preserved = isPreservedAlign(align);
    const alignWrong = !preserved && (dir === "rtl"
      ? !isStartAligned(align, "rtl")
      : dirMismatch && !isStartAligned(align, "ltr"));
    if (!dirMismatch && !alignWrong) return null;
    return { el, dir, addAlign: alignWrong };
  }

  function applyAction(action, animate, rewalk) {
    const el = action.el;
    if (action.remove) {
      removeBlockLayout(el, animate);
      rewalk.push(el);
      return;
    }
    if (action.retarget) {
      el.classList.remove(RTL_CLASS, LTR_CLASS);
      el.classList.add(action.retarget === "rtl" ? RTL_CLASS : LTR_CLASS);
      if (animate) triggerAnimation(el);
      rewalk.push(el);
      return;
    }
    el.classList.add(MARKER_CLASS, action.dir === "rtl" ? RTL_CLASS : LTR_CLASS);
    if (action.addAlign) el.classList.add(ALIGN_CLASS);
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
    // Legacy "slide" setting (from older installs) maps to the fade animation.
    if (currentAnimation === "slide") return "rastyar-anim-fade";
    return `rastyar-anim-${currentAnimation}`;
  }

  function triggerAnimation(el) {
    const animClass = getAnimClass();
    if (!animClass) return;

    let restarting = false;
    for (let i = 0; i < ALL_ANIM_CLASSES; i++) {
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

    // Keep the extension icon's ON badge in sync on every state change.
    safeSendMessage({ type: "RASTYAR_STATE", enabled: isEnabled });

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
      sendResponse({ enabled: isEnabled });
      return true;
    }

    if (message.type === "RASTYAR_SET_STATE") {
      setEnabled(message.enabled, false);
      sendResponse({ enabled: isEnabled });
      return true;
    }

    if (message.type === "RASTYAR_TOGGLE") {
      setEnabled(!isEnabled, false);
      sendResponse({ enabled: isEnabled });
      return true;
    }

    return false;
  });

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

  // Boot: inject chosen font first (avoids visible font swap), then settings
  whenBodyReady(() => {
    applyFont();
    readStore();
  });
})();
