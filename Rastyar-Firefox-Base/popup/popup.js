const DEFAULT_SHORTCUT = {
  key: "KeyR",
  display: "Alt + R",
  altKey: true,
  ctrlKey: false,
  shiftKey: false,
  metaKey: false
};

const DEFAULT_ANIMATION = "fade";

const RS = globalThis.RASTYAR_SETTINGS;
const FONT_CATALOG = (globalThis.RASTYAR_FONTS && globalThis.RASTYAR_FONTS.FONTS) || {};
const FALLBACK_FAMILY = (RS && RS.DEFAULT_FAMILY) || "vazirmatn";

// A family key is usable only when the bundled catalog knows it.
function isKnownFamily(key) {
  return typeof key === "string" && key in FONT_CATALOG;
}

function fontLabel(key) {
  const def = FONT_CATALOG[key];
  return (def && def.label) || key;
}

const MODIFIER_CODES = new Set([
  "ControlLeft", "ControlRight",
  "AltLeft", "AltRight",
  "ShiftLeft", "ShiftRight",
  "MetaLeft", "MetaRight"
]);

const SETTINGS_KEYS = ["alwaysOn", "fontsEnabled", "fontScope", "animation", "shortcut", "theme", "siteStates", "defaultFont"];

// Default theme is dark; user can cycle dark → light → auto.
const THEME_CYCLE = ["dark", "light", "auto"];
const DEFAULT_THEME = "dark";
const THEME_ARIA = {
  dark: "حالت تیره",
  light: "حالت روشن",
  auto: "هماهنگ با سیستم"
};

const HINT_UNSUPPORTED = "در صفحهٔ سیستمی، فونت این سایت قابل تغییر نیست";

document.addEventListener("DOMContentLoaded", async () => {
  // ── Global switches (always-on column) ──
  const alwaysRtlToggle = document.getElementById("toggle-always-rtl");
  const alwaysFontToggle = document.getElementById("toggle-always-font");

  // ── Per-site switches (this-site column) ──
  const siteRtlToggle = document.getElementById("toggle-site-rtl");
  const siteFontToggle = document.getElementById("toggle-site-font");

  // ── Font card: one grid, two levels (this site / default) ──
  const fontGrid = document.getElementById("font-grid");
  const fontHint = document.getElementById("font-hint");
  const fontTabSite = document.getElementById("font-tab-site");
  const fontTabDefault = document.getElementById("font-tab-default");
  const githubBtn = document.getElementById("github-btn");
  const fontScopePersianBtn = document.getElementById("font-scope-persian");
  const fontScopePageBtn = document.getElementById("font-scope-page");
  const pageStatus = document.getElementById("page-status");
  const resetSiteBtn = document.getElementById("reset-site");
  const excRtl = document.getElementById("exc-rtl");
  const excFont = document.getElementById("exc-font");

  // One grid generated from the shared catalog — the popup can never
  // drift from the families the engine actually bundles. The same
  // grid serves both tabs: this site's exception and the default
  // family for every site. Vazirmatn is the initial default.
  for (const [key, def] of Object.entries(FONT_CATALOG)) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.dataset.font = key;
    chip.textContent = def.label;
    chip.style.fontFamily = `"${def.cssFamily}", "Vazirmatn", Tahoma, sans-serif`;
    chip.setAttribute("aria-pressed", "false");
    fontGrid.appendChild(chip);
  }
  const fontButtons = fontGrid.querySelectorAll(".chip");

  // ── Shared controls ──
  const pageDomain = document.getElementById("page-domain");
  const unsupportedNotice = document.getElementById("unsupported-notice");
  const animButtons = document.querySelectorAll("#anim-grid .chip");
  const themeToggle = document.getElementById("theme-toggle");
  const shortcutBox = document.getElementById("shortcut-box");
  const shortcutHint = document.getElementById("shortcut-hint");
  const shortcutDisplay = document.getElementById("shortcut-display");
  const resetShortcutBtn = document.getElementById("reset-shortcut");
  const popupScroll = document.getElementById("popup-scroll");

  let activeTabId = null;
  let activeHost = null;      // normalized site key of the active tab
  let isWebPage = false;
  let pageSupported = false;  // content script reachable
  let isRecording = false;
  let alwaysOn = true;
  let fontsEnabled = true;
  let siteStates = {};
  let liveEnabled = null;      // live direction state reported by the page
  let liveFontEnabled = null;   // live font state reported by the page
  let pageCount = null;        // Persian texts corrected on this page
  let fontScope = "persian";
  let defaultFont = FALLBACK_FAMILY;
  let fontTab = "default"; // opens on the default-font tab
  let storedShortcutDisplay = DEFAULT_SHORTCUT.display;

  // ── Theme: dark by default, manual cycle via button ──
  function applyThemeMode(mode) {
    document.documentElement.dataset.themeMode = mode;
    if (mode === "auto") {
      document.documentElement.dataset.theme =
        window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } else {
      document.documentElement.dataset.theme = mode;
    }
    try {
      localStorage.setItem("rastyar-theme", mode);
    } catch (e) {
      // Ignore private-mode storage errors
    }
    themeToggle.setAttribute("aria-label", `تم پاپ‌آپ: ${THEME_ARIA[mode]}`);
    themeToggle.title = `تم: ${THEME_ARIA[mode]} — برای تغییر کلیک کنید`;
  }

  themeToggle.addEventListener("click", async () => {
    const current = document.documentElement.dataset.themeMode || DEFAULT_THEME;
    const next = THEME_CYCLE[(THEME_CYCLE.indexOf(current) + 1) % THEME_CYCLE.length];
    applyThemeMode(next);
    await safeSet({ theme: next });
  });

  // Keep "auto" live while the popup is open
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (document.documentElement.dataset.themeMode === "auto") {
      applyThemeMode("auto");
    }
  });


  // ── UI helpers ──
  function setAnimUI(selectedAnim) {
    animButtons.forEach((btn) => {
      const selected = btn.dataset.anim === selectedAnim;
      btn.classList.toggle("selected", selected);
      btn.setAttribute("aria-pressed", String(selected));
    });
  }

  // The family this site actually uses: its stored exception when it
  // names a bundled family, otherwise the user's default family.
  function siteFontPick() {
    return RS.effectiveFamily(siteStates, activeHost, defaultFont, FONT_CATALOG);
  }
  function siteHasFamilyException() {
    const entry = activeHost ? siteStates[activeHost] : null;
    return Boolean(entry && isKnownFamily(entry.fontFamily));
  }

  // Editing a site's stored settings only needs its domain; inspecting
  // the live page (count, rescan) additionally needs the content script.
  function canEditSite() { return Boolean(activeHost) && isWebPage; }
  function canInspectPage() { return canEditSite() && pageSupported; }

  function fontHintText() {
    if (fontTab === "default") {
      return `${fontLabel(defaultFont)} فونت پیش‌فرض همهٔ سایت‌هاست؛ فونت خاص هر سایت بر آن مقدم است`;
    }
    if (!canEditSite()) return HINT_UNSUPPORTED;
    if (!effFont()) return "فونت برای این سایت خاموش است؛ انتخاب فونت آن را روشن می‌کند";
    return siteHasFamilyException()
      ? `${fontLabel(siteFontPick())} فقط برای همین سایت است؛ انتخاب فونت پیش‌فرض (${fontLabel(defaultFont)}) آن را پاک می‌کند`
      : `این سایت از فونت پیش‌فرض (${fontLabel(defaultFont)}) پیروی می‌کند`;
  }

  // Paints the grid, the dim state and the hint line — one source of
  // truth for the whole font card.
  function renderFont() {
    const onDefaultTab = fontTab === "default";
    const pick = onDefaultTab ? defaultFont : siteFontPick();
    const usable = onDefaultTab || canEditSite();
    fontTabSite.classList.toggle("is-active", !onDefaultTab);
    fontTabDefault.classList.toggle("is-active", onDefaultTab);
    fontTabSite.setAttribute("aria-selected", String(!onDefaultTab));
    fontTabDefault.setAttribute("aria-selected", String(onDefaultTab));
    fontButtons.forEach((btn) => {
      const selected = btn.dataset.font === pick;
      btn.classList.toggle("selected", selected);
      btn.setAttribute("aria-pressed", String(selected));
      btn.disabled = !usable;
      btn.title = !onDefaultTab && btn.dataset.font === defaultFont
        ? "فونت پیش‌فرض؛ انتخابش استثنای این سایت را پاک می‌کند" : "";
    });
    fontGrid.classList.toggle("is-dim", !usable || (!onDefaultTab && !effFont()));
    fontScopePersianBtn.classList.toggle("is-active", fontScope === "persian");
    fontScopePageBtn.classList.toggle("is-active", fontScope === "page");
    fontScopePersianBtn.setAttribute("aria-pressed", String(fontScope === "persian"));
    fontScopePageBtn.setAttribute("aria-pressed", String(fontScope === "page"));
    fontHint.textContent = fontHintText();
  }

  function renderShortcutReset() {
    resetShortcutBtn.classList.toggle(
      "is-hidden",
      shortcutDisplay.textContent.trim() === DEFAULT_SHORTCUT.display
    );
  }

  function renderStatus() {
    if (!canInspectPage()) {
      pageStatus.textContent = canEditSite()
        ? "تنظیم این سایت قابل تغییر است؛ وضعیت زندهٔ صفحه در دسترس نیست."
        : "این صفحه پشتیبانی نمی‌شود.";
      return;
    }
    if (liveEnabled === false) {
      pageStatus.textContent = effFontLive()
        ? "راست‌چین خاموش است؛ فونت فارسی روشن است."
        : "راست‌چین و فونت فارسی در این سایت خاموش‌اند.";
      return;
    }
    if (pageCount === null) {
      pageStatus.textContent = "راست‌چین هوشمند در این صفحه فعال است.";
      return;
    }
    pageStatus.textContent =
      pageCount === 0
        ? "متن فارسی‌ای در این صفحه پیدا نشد."
        : `${pageCount.toLocaleString("fa-IR")} متن فارسی در این صفحه راست‌چین شد.`;
  }

  // Effective (configured) state for the active site: explicit override,
  // else the global switch.
  function effRtl() {
    return RS.effectiveRtl(siteStates, activeHost, alwaysOn);
  }

  function effFont() {
    return RS.effectiveFont(siteStates, activeHost, fontsEnabled);
  }

  // The page's live font state (kept fresh by RASTYAR_STATE broadcasts —
  // covers the keyboard shortcut) wins over the local storage copy.
  function effFontLive() {
    return liveFontEnabled !== null ? liveFontEnabled : effFont();
  }

  function renderGlobals() {
    alwaysRtlToggle.checked = alwaysOn;
    alwaysFontToggle.checked = fontsEnabled;
  }

  function renderSite() {
    const usable = canEditSite();
    siteRtlToggle.disabled = !usable;
    siteFontToggle.disabled = !usable;

    const entry = activeHost ? siteStates[activeHost] : null;
    const hasException = Boolean(
      entry && ("rtl" in entry || "font" in entry || "fontFamily" in entry)
    );
    excRtl.classList.toggle("is-hidden", !(entry && "rtl" in entry));
    excFont.classList.toggle(
      "is-hidden",
      !(entry && ("font" in entry || "fontFamily" in entry))
    );
    excFont.textContent =
      entry && "font" in entry && "fontFamily" in entry
        ? "استثنا + فونت خاص"
        : entry && "fontFamily" in entry
          ? "فونت خاص"
          : "استثنا";
    resetSiteBtn.classList.toggle("is-hidden", !usable || !hasException);

    if (!usable) {
      siteRtlToggle.checked = false;
      siteFontToggle.checked = false;
      renderFont();
      renderStatus();
      return;
    }

    // Switches render from configured state (the single source of
    // truth); live page state drives only the status line and badge,
    // so a slow refresh can never flip a switch back under the user.
    siteRtlToggle.checked = effRtl();
    siteFontToggle.checked = effFont();

    renderFont();
    renderStatus();
  }

  function showNotice(text) {
    unsupportedNotice.textContent = text;
    unsupportedNotice.classList.remove("hidden");
  }

  async function safeSet(patch) {
    try {
      await chrome.storage.sync.set(patch);
      return true;
    } catch {
      showNotice("ذخیرهٔ تنظیمات انجام نشد؛ فضای همگام‌سازی مرورگر پر است.");
      return false;
    }
  }

  function formatKeyCode(code) {
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    if (code.startsWith("Numpad")) return "Num" + code.slice(6);
    if (code === "Space") return "Space";
    if (code === "Backquote") return "`";
    if (code === "BracketLeft") return "[";
    if (code === "BracketRight") return "]";
    if (code === "Semicolon") return ";";
    if (code === "Quote") return "'";
    if (code === "Comma") return ",";
    if (code === "Period") return ".";
    if (code === "Slash") return "/";
    if (code === "Minus") return "-";
    if (code === "Equal") return "=";
    return code;
  }

  async function sendTabMessage(tabId, payload) {
    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tabId, payload, (res) => {
        if (chrome.runtime.lastError || !res) {
          resolve(null);
        } else {
          resolve(res);
        }
      });
    });
  }

  async function ensureContentScriptAndGetState(tabId) {
    const res = await sendTabMessage(tabId, { type: "RASTYAR_GET_STATE" });
    if (res) return res;

    // Tab was likely open before extension install/reload — inject on demand.
    // The full content-script bundle (manifest order), so an already-open
    // tab gets the exact same behaviour a freshly loaded one would have.
    try {
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ["content/content.css"]
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [
          "shared/fonts.js",
          "shared/settings.js",
          "content/content.js",
          "content/translate.js"
        ]
      });
      return await sendTabMessage(tabId, { type: "RASTYAR_GET_STATE" });
    } catch {
      return null;
    }
  }

  // Persists a per-site exception. A value equal to the global switch
  // is not an exception at all: the entry is removed so the site
  // follows the global setting again (no invisible permanent traps).
  async function persistSiteOverride(key, value) {
    if (!activeHost) return;
    const globalValue = key === "rtl" ? alwaysOn : fontsEnabled;
    const states = { ...siteStates };
    const entry = {
      ...(states[activeHost] && typeof states[activeHost] === "object"
        ? states[activeHost]
        : {})
    };
    if (value === null || Boolean(value) === Boolean(globalValue)) {
      delete entry[key];
    } else {
      entry[key] = Boolean(value);
    }
    if (Object.keys(entry).length > 0) states[activeHost] = entry;
    else delete states[activeHost];
    const previous = siteStates;
    siteStates = states;
    if (!(await safeSet({ siteStates: states }))) {
      siteStates = previous;
      renderSite();
    }
  }

  // Asks the page to re-read storage and re-apply, then mirrors its live state.
  async function refreshTab() {
    if (!activeTabId || !isWebPage || !pageSupported) return null;
    const res = await sendTabMessage(activeTabId, { type: "RASTYAR_REFRESH" });
    if (res) {
      liveEnabled = res.enabled != null ? Boolean(res.enabled) : null;
      liveFontEnabled = res.fontEnabled != null ? Boolean(res.fontEnabled) : null;
      if (res.count != null) pageCount = Number(res.count);
    }
    renderSite();
    // Keep the toolbar badge in sync with the page's new state.
    try {
      chrome.runtime.sendMessage({ type: "RASTYAR_BADGE_REFRESH" }, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // Extension context may be gone
    }
    return res;
  }

  // ── 1. Load saved settings ──
  const settings = await chrome.storage.sync.get(SETTINGS_KEYS);
  alwaysOn = settings.alwaysOn !== undefined ? Boolean(settings.alwaysOn) : true;
  fontsEnabled = settings.fontsEnabled !== undefined ? Boolean(settings.fontsEnabled) : true;
  siteStates = RS.normalizeSiteStates(settings.siteStates);
  defaultFont = RS.normalizeDefaultFont(settings.defaultFont, FONT_CATALOG);

  fontScope = RS.normalizeFontScope(settings.fontScope);
  setAnimUI(RS.normalizeAnimation(settings.animation || DEFAULT_ANIMATION));
  shortcutDisplay.textContent = RS.normalizeShortcut(settings.shortcut).display;
  storedShortcutDisplay = shortcutDisplay.textContent;
  renderShortcutReset();
  renderFont();

  const storedTheme = THEME_CYCLE.includes(settings.theme) ? settings.theme : DEFAULT_THEME;
  applyThemeMode(storedTheme);
  renderGlobals();

  // ── 2. Query active tab state ──
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id) {
    activeTabId = tab.id;
    try {
      const url = new URL(tab.url || "");
      isWebPage =
        url.protocol === "http:" ||
        url.protocol === "https:" ||
        url.protocol === "file:";

      if (isWebPage) {
        activeHost = RS.siteKey(url.hostname);
        pageDomain.textContent = url.hostname || "فایل محلی";
        pageDomain.title = url.hostname || "فایل محلی";
        const stateRes = await ensureContentScriptAndGetState(activeTabId);
        if (!stateRes) {
          // Firefox MV3 lets the user revoke host access after install;
          // name that exact cause instead of a generic refusal.
          let hostAccessRevoked = false;
          try {
            hostAccessRevoked =
              chrome.permissions &&
              (await chrome.permissions.contains({ origins: ["<all_urls>"] })) === false;
          } catch { /* permissions API unavailable — generic notice below */ }
          showNotice(
            hostAccessRevoked
              ? "دسترسی افزونه به سایت‌ها لغو شده است؛ از تنظیمات افزونه در مرورگر، دسترسی به همهٔ سایت‌ها را دوباره فعال کنید."
              : "مرورگر اجازه اجرای افزونه روی این صفحه را نمی‌دهد."
          );
        } else {
          pageSupported = true;
          liveEnabled = Boolean(stateRes.enabled);
          liveFontEnabled =
            stateRes.fontEnabled != null ? Boolean(stateRes.fontEnabled) : null;
          if (stateRes.count != null) pageCount = Number(stateRes.count);
        }
      } else {
        pageDomain.textContent = "صفحه سیستمی";
        pageDomain.title = "صفحه سیستمی";
        showNotice("این صفحه سیستمی است و افزونه روی آن اجرا نمی‌شود.");
      }
    } catch {
      pageDomain.textContent = "صفحه نامشخص";
      pageDomain.title = "صفحه نامشخص";
      showNotice("این صفحه سیستمی است و افزونه روی آن اجرا نمی‌شود.");
    }
  }
  renderSite();

  // ── 3. Global switches — every site without an exception follows ──
  alwaysRtlToggle.addEventListener("change", async () => {
    alwaysOn = alwaysRtlToggle.checked;
    renderGlobals();
    renderSite(); // per-site switches flip along, unless exempted
    await safeSet({ alwaysOn });
    await refreshTab();
  });

  alwaysFontToggle.addEventListener("change", async () => {
    fontsEnabled = alwaysFontToggle.checked;
    renderGlobals();
    renderSite();
    await safeSet({ fontsEnabled });
    await refreshTab();
  });

  // ── 4. Per-site switches — explicit exceptions, remembered forever ──
  siteRtlToggle.addEventListener("change", async () => {
    if (!canEditSite()) return;
    await persistSiteOverride("rtl", siteRtlToggle.checked);
    renderSite();
    await refreshTab();
  });

  siteFontToggle.addEventListener("change", async () => {
    if (!canEditSite()) return;
    await persistSiteOverride("font", siteFontToggle.checked);
    renderSite();
    await refreshTab();
  });

  // ── 5. Animation selection ──
  animButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const anim = btn.dataset.anim;
      setAnimUI(anim);
      await safeSet({ animation: anim });
    });
  });

  // ── 6. Font selection — two levels, one grid.
  // Default tab: stores defaultFont for every site without an
  // exception (and drops exceptions that now equal the default).
  // Site tab: stores this site's exception; picking the default
  // family clears the exception so the site follows the default.
  // Picking any family implies the font feature at that level. ──
  fontTabSite.addEventListener("click", () => { fontTab = "site"; renderFont(); });
  fontTabDefault.addEventListener("click", () => { fontTab = "default"; renderFont(); });
  if (githubBtn) githubBtn.addEventListener("click", () => {
    const url = (chrome.runtime.getManifest() || {}).homepage_url;
    if (url) chrome.tabs.create({ url });
  });
  fontButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const family = btn.dataset.font;
      if (!isKnownFamily(family)) return;
      if (fontTab === "default") {
        const previousDefault = defaultFont;
        const previousStates = siteStates;
        const previousFontsEnabled = fontsEnabled;
        defaultFont = family;
        fontsEnabled = true;
        const states = { ...siteStates };
        for (const host of Object.keys(states)) {
          const entry = { ...states[host] };
          if (entry.fontFamily === family) {
            delete entry.fontFamily;
            if (Object.keys(entry).length > 0) states[host] = entry;
            else delete states[host];
          }
        }
        siteStates = states;
        renderGlobals();
        renderSite();
        if (!(await safeSet({ defaultFont: family, fontsEnabled: true, siteStates: states }))) {
          defaultFont = previousDefault;
          siteStates = previousStates;
          fontsEnabled = previousFontsEnabled;
          renderGlobals();
          renderSite();
          return;
        }
        await refreshTab();
        return;
      }
      if (!canEditSite()) return;
      const states = { ...siteStates };
      const entry = {
        ...(states[activeHost] && typeof states[activeHost] === "object" ? states[activeHost] : {})
      };
      if (family === defaultFont) delete entry.fontFamily;
      else entry.fontFamily = family;
      if (!RS.effectiveFont(states, activeHost, fontsEnabled)) {
        // Turn the feature on for this site without inventing an
        // exception when the global switch is already on.
        if (fontsEnabled) delete entry.font;
        else entry.font = true;
      }
      if (Object.keys(entry).length > 0) states[activeHost] = entry;
      else delete states[activeHost];
      const previous = siteStates;
      siteStates = states;
      if (!(await safeSet({ siteStates: states }))) siteStates = previous;
      renderSite();
      await refreshTab();
    });
  });

  // Font scope: Persian text only (default) or the whole page.
  async function setFontScope(scope) {
    if (fontScope === scope) return;
    fontScope = scope;
    renderFont();
    await safeSet({ fontScope });
    await refreshTab();
  }
  fontScopePersianBtn.addEventListener("click", () => setFontScope("persian"));
  fontScopePageBtn.addEventListener("click", () => setFontScope("page"));

  // Line-height rhythm for Persian prose.

  // Reset this site to follow the global settings exactly.
  resetSiteBtn.addEventListener("click", async () => {
    if (!activeHost) return;
    const states = { ...siteStates };
    delete states[activeHost];
    const previous = siteStates;
    siteStates = states;
    liveEnabled = null;
    liveFontEnabled = null;
    if (!(await safeSet({ siteStates: states }))) siteStates = previous;
    renderSite();
    await refreshTab();
  });

  // ── 7. Custom Shortcut Recorder ──
  function stopRecording() {
    isRecording = false;
    shortcutBox.classList.remove("recording");
    shortcutDisplay.textContent = storedShortcutDisplay;
    renderShortcutReset();
    shortcutHint.textContent = "تعریف همگانی؛ اثر روی این سایت";
  }

  shortcutBox.addEventListener("click", () => {
    if (isRecording) {
      stopRecording();
      return;
    }
    isRecording = true;
    shortcutBox.classList.add("recording");
    shortcutHint.textContent = "کلیدهای جدید را فشار دهید…";
  });

  window.addEventListener("keydown", async (e) => {
    if (!isRecording) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.code === "Escape") {
      stopRecording();
      return;
    }

    if (!e.ctrlKey && !e.altKey && !e.metaKey) {
      // A bare key would hijack typing on every page; a modifier is required.
      shortcutHint.textContent = "یک کلید ترکیبی لازم است؛ مثل Alt + R";
      return;
    }

    if (MODIFIER_CODES.has(e.code)) {
      // Live preview: the keycap mirrors the held modifiers while recording,
      // so the user sees the combo build up before the final key lands.
      const held = [];
      if (e.ctrlKey) held.push("Ctrl");
      if (e.altKey) held.push("Alt");
      if (e.shiftKey) held.push("Shift");
      if (e.metaKey) held.push("Meta");
      shortcutDisplay.textContent = held.length ? held.join(" + ") + " + …" : "…";
      return;
    }

    const parts = [];
    if (e.ctrlKey) parts.push("Ctrl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    if (e.metaKey) parts.push("Meta");
    parts.push(formatKeyCode(e.code));

    const newShortcut = {
      key: e.code,
      display: parts.join(" + "),
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey
    };

    shortcutDisplay.textContent = newShortcut.display;
    storedShortcutDisplay = newShortcut.display;
    renderShortcutReset();
    await safeSet({ shortcut: newShortcut });
    stopRecording();
  });

  resetShortcutBtn.addEventListener("click", async () => {
    stopRecording();
    shortcutDisplay.textContent = DEFAULT_SHORTCUT.display;
    storedShortcutDisplay = DEFAULT_SHORTCUT.display;
    renderShortcutReset();
    await safeSet({ shortcut: DEFAULT_SHORTCUT });
  });

  // ── 8. Wheel navigation inside the dedicated scroller only ──
  popupScroll.addEventListener("wheel", (e) => {
    if (popupScroll.scrollHeight <= popupScroll.clientHeight) return;
    const atTop = popupScroll.scrollTop === 0 && e.deltaY < 0;
    const atBottom =
      popupScroll.scrollTop + popupScroll.clientHeight >= popupScroll.scrollHeight - 1 &&
      e.deltaY > 0;
    if (atTop || atBottom) {
      e.preventDefault();
    }
  }, { passive: false });

  // ── 9. Live mirror of settings and page ──
  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      if ("alwaysOn" in changes) alwaysOn = Boolean(changes.alwaysOn.newValue ?? true);
      if ("fontsEnabled" in changes) fontsEnabled = Boolean(changes.fontsEnabled.newValue ?? true);
      if ("siteStates" in changes) siteStates = RS.normalizeSiteStates(changes.siteStates.newValue);
      if ("defaultFont" in changes) defaultFont = RS.normalizeDefaultFont(changes.defaultFont.newValue, FONT_CATALOG);
      if ("fontScope" in changes) fontScope = RS.normalizeFontScope(changes.fontScope.newValue);
      if ("animation" in changes) setAnimUI(RS.normalizeAnimation(changes.animation.newValue));
      if ("shortcut" in changes) {
        storedShortcutDisplay = RS.normalizeShortcut(changes.shortcut.newValue).display;
        if (!isRecording) shortcutDisplay.textContent = storedShortcutDisplay;
        renderShortcutReset();
      }
      renderGlobals();
          renderSite();
    });
  }
  // The content script broadcasts every state change (including the keyboard
  // shortcut's temporary toggle), so an open popup never shows a stale switch.
  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender) => {
      if (!message || message.type !== "RASTYAR_STATE") return;
      if (!sender.tab || sender.tab.id !== activeTabId) return;
      liveEnabled = Boolean(message.enabled);
      if (message.fontEnabled !== undefined) {
        liveFontEnabled = Boolean(message.fontEnabled);
      }
      if (message.count !== undefined) pageCount = Number(message.count);
      renderSite();
    });
  }
});
