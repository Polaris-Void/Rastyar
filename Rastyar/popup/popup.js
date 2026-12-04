const DEFAULT_SHORTCUT = {
  key: "KeyR",
  display: "Alt + R",
  altKey: true,
  ctrlKey: false,
  shiftKey: false,
  metaKey: false
};

const DEFAULT_ANIMATION = "blur";

const FONT_DEFAULTS = (globalThis.RASTYAR_FONTS && globalThis.RASTYAR_FONTS.DEFAULT_FONT) || {
  family: "vazirmatn",
  skipIcons: true,
  skipCode: true
};

const RS = globalThis.RASTYAR_SETTINGS;

const MODIFIER_CODES = new Set([
  "ControlLeft", "ControlRight",
  "AltLeft", "AltRight",
  "ShiftLeft", "ShiftRight",
  "MetaLeft", "MetaRight"
]);

const SETTINGS_KEYS = ["alwaysOn", "fontsEnabled", "animation", "shortcut", "theme", "font", "siteStates"];

// Default theme is dark; user can cycle dark → light → auto.
const THEME_CYCLE = ["dark", "light", "auto"];
const DEFAULT_THEME = "dark";
const THEME_ARIA = {
  dark: "حالت تیره",
  light: "حالت روشن",
  auto: "هماهنگ با سیستم"
};

const HINT_NO_FONT = "فونتی انتخاب نشده است";
const HINT_UNSUPPORTED = "این صفحه پشتیبانی نمی‌شود";
const HINT_FONT_LIST = "۱۵ فونت فارسی، آفلاین";

document.addEventListener("DOMContentLoaded", async () => {
  // ── Global switches (always-on column) ──
  const alwaysRtlToggle = document.getElementById("toggle-always-rtl");
  const alwaysFontToggle = document.getElementById("toggle-always-font");

  // ── Per-site switches (this-site column) ──
  const siteCard = document.getElementById("site-card");
  const siteHostHint = document.getElementById("site-host-hint");
  const siteRtlToggle = document.getElementById("toggle-site-rtl");
  const siteFontToggle = document.getElementById("toggle-site-font");
  const resetSiteRtl = document.getElementById("reset-site-rtl");
  const resetSiteFont = document.getElementById("reset-site-font");

  // ── Shared controls ──
  const pageDomain = document.getElementById("page-domain");
  const unsupportedNotice = document.getElementById("unsupported-notice");
  const animButtons = document.querySelectorAll("#anim-grid .chip");
  const fontButtons = document.querySelectorAll("#font-grid .chip");
  const fontCard = document.getElementById("font-card");
  const fontHint = document.getElementById("font-hint");
  const fontSkipIcons = document.getElementById("font-skip-icons");
  const fontSkipCode = document.getElementById("font-skip-code");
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
  let currentFont = { ...FONT_DEFAULTS };
  let alwaysOn = true;
  let fontsEnabled = true;
  let siteStates = {};
  let liveEnabled = null;     // live direction state reported by the page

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
    themeToggle.setAttribute("aria-label", THEME_ARIA[mode]);
    themeToggle.title = THEME_ARIA[mode];
  }

  themeToggle.addEventListener("click", async () => {
    const current = document.documentElement.dataset.themeMode || DEFAULT_THEME;
    const next = THEME_CYCLE[(THEME_CYCLE.indexOf(current) + 1) % THEME_CYCLE.length];
    applyThemeMode(next);
    await chrome.storage.sync.set({ theme: next });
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
      btn.classList.toggle("selected", btn.dataset.anim === selectedAnim);
    });
  }

  function setFontUI(selectedFamily) {
    fontButtons.forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.font === selectedFamily);
    });
    const fontDisabled = selectedFamily === "none";
    fontSkipIcons.disabled = fontDisabled;
    fontSkipCode.disabled = fontDisabled;
    fontHint.textContent = fontDisabled ? HINT_NO_FONT : HINT_FONT_LIST;
  }

  // Effective (configured) state for the active site: explicit override,
  // else the global switch.
  function effRtl() {
    return RS.effectiveRtl(siteStates, activeHost, alwaysOn);
  }

  function effFont() {
    return RS.effectiveFont(siteStates, activeHost, fontsEnabled);
  }

  function overrideOf(key) {
    if (!activeHost) return null;
    const entry = siteStates[activeHost];
    if (!entry || typeof entry !== "object") return null;
    return typeof entry[key] === "boolean" ? entry[key] : null;
  }

  function renderGlobals() {
    alwaysRtlToggle.checked = alwaysOn;
    alwaysFontToggle.checked = fontsEnabled;
  }

  function renderSite() {
    const usable = Boolean(activeHost) && isWebPage && pageSupported;
    siteRtlToggle.disabled = !usable;
    siteFontToggle.disabled = !usable;

    siteHostHint.textContent = usable
      ? `«در این سایت» فقط برای ${activeHost} ذخیره می‌شود`
      : HINT_UNSUPPORTED;

    if (!usable) {
      siteRtlToggle.checked = false;
      siteFontToggle.checked = false;
      resetSiteRtl.classList.add("is-hidden");
      resetSiteFont.classList.add("is-hidden");
      siteCard.classList.remove("has-override");
      return;
    }

    const rtlOverride = overrideOf("rtl");
    const fontOverride = overrideOf("font");
    // Direction switch follows the page's live state (covers the keyboard
    // shortcut's temporary toggle); font switch shows the configured state.
    const rtlOn = liveEnabled !== null ? liveEnabled : effRtl();
    const fontOn = effFont();

    siteRtlToggle.checked = rtlOn;
    siteFontToggle.checked = fontOn;

    resetSiteRtl.classList.toggle("is-hidden", rtlOverride === null);
    resetSiteFont.classList.toggle("is-hidden", fontOverride === null);
    siteCard.classList.toggle("has-override", rtlOverride !== null || fontOverride !== null);

    // The picker is only meaningful where the font feature can actually run;
    // dim it (still clickable) so the state is obvious at a glance.
    fontCard.classList.toggle("is-off", !fontOn);
  }

  function showNotice(text) {
    unsupportedNotice.textContent = text;
    unsupportedNotice.classList.remove("hidden");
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

    // Tab was likely open before extension install/reload — inject on demand
    try {
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ["content/content.css"]
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["shared/fonts.js", "shared/settings.js", "content/content.js"]
      });
      return await sendTabMessage(tabId, { type: "RASTYAR_GET_STATE" });
    } catch {
      return null;
    }
  }

  // Persists a per-site exception. value === null removes the exception so
  // the site follows the global switch again.
  async function persistSiteOverride(key, value) {
    if (!activeHost) return;
    const states = { ...siteStates };
    if (value === null) {
      const entry = states[activeHost] && typeof states[activeHost] === "object"
        ? { ...states[activeHost] }
        : {};
      delete entry[key];
      if (Object.keys(entry).length > 0) states[activeHost] = entry;
      else delete states[activeHost];
    } else {
      states[activeHost] = {
        ...(states[activeHost] && typeof states[activeHost] === "object" ? states[activeHost] : {}),
        [key]: Boolean(value)
      };
    }
    siteStates = states;
    await chrome.storage.sync.set({ siteStates: states });
  }

  // Asks the page to re-read storage and re-apply, then mirrors its live state.
  async function refreshTab() {
    if (!activeTabId || !isWebPage || !pageSupported) return null;
    const res = await sendTabMessage(activeTabId, { type: "RASTYAR_REFRESH" });
    if (res) {
      liveEnabled = res.enabled != null ? Boolean(res.enabled) : null;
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
  currentFont = { ...FONT_DEFAULTS, ...(settings.font && typeof settings.font === "object" ? settings.font : {}) };

  setAnimUI(settings.animation || DEFAULT_ANIMATION);
  shortcutDisplay.textContent = (settings.shortcut || DEFAULT_SHORTCUT).display;
  setFontUI(currentFont.family);
  fontSkipIcons.checked = currentFont.skipIcons !== false;
  fontSkipCode.checked = currentFont.skipCode !== false;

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
        pageDomain.textContent = url.hostname || "local-file";
        const stateRes = await ensureContentScriptAndGetState(activeTabId);
        if (!stateRes) {
          showNotice("مرورگر اجازه اجرای افزونه روی این صفحه را نمی‌دهد.");
        } else {
          pageSupported = true;
          liveEnabled = Boolean(stateRes.enabled);
        }
      } else {
        pageDomain.textContent = "صفحه سیستمی";
        showNotice("این صفحه سیستمی است و افزونه روی آن اجرا نمی‌شود.");
      }
    } catch {
      pageDomain.textContent = "صفحه نامشخص";
      showNotice("این صفحه سیستمی است و افزونه روی آن اجرا نمی‌شود.");
    }
  }
  renderSite();

  // ── 3. Global switches — every site without an exception follows ──
  alwaysRtlToggle.addEventListener("change", async () => {
    alwaysOn = alwaysRtlToggle.checked;
    renderGlobals();
    renderSite(); // per-site switches flip along, unless exempted
    await chrome.storage.sync.set({ alwaysOn });
    await refreshTab();
  });

  alwaysFontToggle.addEventListener("change", async () => {
    fontsEnabled = alwaysFontToggle.checked;
    renderGlobals();
    renderSite();
    await chrome.storage.sync.set({ fontsEnabled });
    await refreshTab();
  });

  // ── 4. Per-site switches — explicit exceptions, remembered forever ──
  siteRtlToggle.addEventListener("change", async () => {
    if (!activeHost || !pageSupported) return;
    await persistSiteOverride("rtl", siteRtlToggle.checked);
    renderSite();
    await refreshTab();
  });

  siteFontToggle.addEventListener("change", async () => {
    if (!activeHost || !pageSupported) return;
    await persistSiteOverride("font", siteFontToggle.checked);
    renderSite();
    await refreshTab();
  });

  resetSiteRtl.addEventListener("click", async () => {
    if (!activeHost) return;
    await persistSiteOverride("rtl", null);
    renderSite();
    await refreshTab();
  });

  resetSiteFont.addEventListener("click", async () => {
    if (!activeHost) return;
    await persistSiteOverride("font", null);
    renderSite();
    await refreshTab();
  });

  // ── 5. Animation selection ──
  animButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const anim = btn.dataset.anim;
      setAnimUI(anim);
      await chrome.storage.sync.set({ animation: anim });
    });
  });

  // ── 6. Font selection ──
  fontButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      currentFont = { ...currentFont, family: btn.dataset.font };
      setFontUI(currentFont.family);
      await chrome.storage.sync.set({ font: currentFont });
      renderSite();
      await refreshTab();
    });
  });

  fontSkipIcons.addEventListener("change", async () => {
    currentFont = { ...currentFont, skipIcons: fontSkipIcons.checked };
    await chrome.storage.sync.set({ font: currentFont });
  });

  fontSkipCode.addEventListener("change", async () => {
    currentFont = { ...currentFont, skipCode: fontSkipCode.checked };
    await chrome.storage.sync.set({ font: currentFont });
  });

  // ── 7. Custom Shortcut Recorder ──
  function stopRecording() {
    isRecording = false;
    shortcutBox.classList.remove("recording");
    shortcutHint.textContent = "برای تغییر کلیک کنید";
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
    await chrome.storage.sync.set({ shortcut: newShortcut });
    stopRecording();
  });

  resetShortcutBtn.addEventListener("click", async () => {
    stopRecording();
    shortcutDisplay.textContent = DEFAULT_SHORTCUT.display;
    await chrome.storage.sync.set({ shortcut: DEFAULT_SHORTCUT });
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

  // ── 9. Live mirror of the page ──
  // The content script broadcasts every state change (including the keyboard
  // shortcut's temporary toggle), so an open popup never shows a stale switch.
  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender) => {
      if (!message || message.type !== "RASTYAR_STATE") return;
      if (!sender.tab || sender.tab.id !== activeTabId) return;
      liveEnabled = Boolean(message.enabled);
      renderSite();
    });
  }
});
