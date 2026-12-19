const DEFAULT_SHORTCUT = {
  key: "KeyR",
  display: "Alt + R",
  altKey: true,
  ctrlKey: false,
  shiftKey: false,
  metaKey: false
};

const DEFAULT_ANIMATION = "blur";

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

const SETTINGS_KEYS = ["alwaysOn", "fontsEnabled", "defaultFont", "animation", "shortcut", "theme", "siteStates", "font"]; // legacy "font" read for pre-migration tabs

// Default theme is dark; user can cycle dark → light → auto.
const THEME_CYCLE = ["dark", "light", "auto"];
const DEFAULT_THEME = "dark";
const THEME_ARIA = {
  dark: "حالت تیره",
  light: "حالت روشن",
  auto: "هماهنگ با سیستم"
};

const HINT_UNSUPPORTED = "این صفحه پشتیبانی نمی‌شود";
const HINT_FONT_LIST = "۱۵ فونت آفلاین";

document.addEventListener("DOMContentLoaded", async () => {
  // ── Global switches (always-on column) ──
  const alwaysRtlToggle = document.getElementById("toggle-always-rtl");
  const alwaysFontToggle = document.getElementById("toggle-always-font");

  // ── Per-site switches (this-site column) ──
  const siteHostHint = document.getElementById("site-host-hint");
  const siteRtlToggle = document.getElementById("toggle-site-rtl");
  const siteFontToggle = document.getElementById("toggle-site-font");

  // ── Font card: two scopes, one grid each ──
  const fontTabSite = document.getElementById("font-tab-site");
  const fontTabDefault = document.getElementById("font-tab-default");
  const siteFontGrid = document.getElementById("font-grid-site");
  const defaultFontGrid = document.getElementById("font-grid-default");
  const siteFontButtons = siteFontGrid.querySelectorAll(".chip");
  const defaultFontButtons = defaultFontGrid.querySelectorAll(".chip");
  const fontHint = document.getElementById("font-hint");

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
  let defaultFont = FALLBACK_FAMILY;
  let fontTab = "site";       // "site" (this domain) | "default" (every site)
  let alwaysOn = true;
  let fontsEnabled = true;
  let siteStates = {};
  let liveEnabled = null;      // live direction state reported by the page
  let liveFontEnabled = null;   // live font state reported by the page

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

  // ── GitHub: the project page in a new tab ──
  const githubBtn = document.getElementById("github-link");
  // The manifest's homepage_url is the single source of truth; the literal
  // is only a fallback for stripped contexts.
  const REPO_URL =
    (chrome.runtime.getManifest && chrome.runtime.getManifest().homepage_url) ||
    "https://github.com/Polaris-Void/Rastyar";
  githubBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: REPO_URL });
  });

  // ── UI helpers ──
  function setAnimUI(selectedAnim) {
    animButtons.forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.anim === selectedAnim);
    });
  }

  // The per-site pick: a real family key, or "inherit" (follow the default).
  function siteFontPick() {
    const entry = activeHost ? siteStates[activeHost] : null;
    return entry && typeof entry.fontFamily === "string" && entry.fontFamily
      ? entry.fontFamily
      : "inherit";
  }

  function fontHintText() {
    if (fontTab === "default") {
      return fontsEnabled ? "برای همهٔ وب‌سایت‌ها اعمال می‌شود" : "فونت فارسی خاموش است";
    }
    const usable = Boolean(activeHost) && isWebPage && pageSupported;
    if (!usable) return HINT_UNSUPPORTED;
    if (!effFontLive()) return "فونت برای این سایت خاموش است";
    const pick = siteFontPick();
    if (pick === "inherit") {
      return `پیش‌فرض (${fontLabel(defaultFont)}) — فقط برای همین سایت`;
    }
    return `${fontLabel(pick)} — فقط برای همین سایت`;
  }

  // Paints both grids (only the active one is visible), the dim state and
  // the hint line — one source of truth for the whole font card.
  function renderFont() {
    const pick = siteFontPick();
    siteFontButtons.forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.font === pick);
    });
    defaultFontButtons.forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.font === defaultFont);
    });
    siteFontGrid.classList.toggle("is-dim", !effFontLive());
    fontHint.textContent = fontHintText();
  }

  function setFontTab(tab) {
    fontTab = tab;
    const siteActive = tab === "site";
    fontTabSite.classList.toggle("is-active", siteActive);
    fontTabDefault.classList.toggle("is-active", !siteActive);
    fontTabSite.setAttribute("aria-selected", String(siteActive));
    fontTabDefault.setAttribute("aria-selected", String(!siteActive));
    siteFontGrid.classList.toggle("is-hidden", !siteActive);
    defaultFontGrid.classList.toggle("is-hidden", siteActive);
    renderFont();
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
    const usable = Boolean(activeHost) && isWebPage && pageSupported;
    siteRtlToggle.disabled = !usable;
    siteFontToggle.disabled = !usable;

    siteHostHint.textContent = usable
      ? `«در این سایت» فقط برای ${activeHost} ذخیره می‌شود`
      : HINT_UNSUPPORTED;

    if (!usable) {
      siteRtlToggle.checked = false;
      siteFontToggle.checked = false;
      renderFont();
      return;
    }

    // Direction switch follows the page's live state (covers the keyboard
    // shortcut's site toggle); font switch shows the live state too.
    const rtlOn = liveEnabled !== null ? liveEnabled : effRtl();

    siteRtlToggle.checked = rtlOn;
    siteFontToggle.checked = effFontLive();

    renderFont();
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

    // Tab was likely open before extension install/reload — inject on demand.
    // The full content-script bundle (manifest order): engine, translation
    // bridge, Google module and both stylesheets, so an already-open tab
    // gets the exact same behaviour a freshly loaded one would have.
    try {
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ["content/content.css", "content/google.css"]
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [
          "shared/fonts.js",
          "shared/settings.js",
          "content/content.js",
          "content/translate.js",
          "content/google.js"
        ]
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
      liveFontEnabled = res.fontEnabled != null ? Boolean(res.fontEnabled) : null;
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
  if (isKnownFamily(settings.defaultFont)) {
    defaultFont = settings.defaultFont;
  } else if (settings.font && typeof settings.font === "object" &&
             isKnownFamily(settings.font.family)) {
    defaultFont = settings.font.family; // legacy global family
  }

  setAnimUI(settings.animation || DEFAULT_ANIMATION);
  shortcutDisplay.textContent = (settings.shortcut || DEFAULT_SHORTCUT).display;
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

  // ── 5. Animation selection ──
  animButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const anim = btn.dataset.anim;
      setAnimUI(anim);
      await chrome.storage.sync.set({ animation: anim });
    });
  });

  // ── 6. Font selection — two scopes ──
  fontTabSite.addEventListener("click", () => setFontTab("site"));
  fontTabDefault.addEventListener("click", () => setFontTab("default"));

  // This-site grid: remember the family for the active domain only.
  siteFontButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!activeHost || !pageSupported) return;
      const family = btn.dataset.font;
      const states = { ...siteStates };
      const entry = {
        ...(states[activeHost] && typeof states[activeHost] === "object" ? states[activeHost] : {})
      };
      if (family === "inherit") {
        delete entry.fontFamily;
      } else {
        entry.fontFamily = family;
      }
      // Picking a font for this site implies the feature: flip the site's
      // font switch on when it is currently off.
      if (!RS.effectiveFont(states, activeHost, fontsEnabled)) {
        entry.font = true;
      }
      if (Object.keys(entry).length > 0) states[activeHost] = entry;
      else delete states[activeHost];
      siteStates = states;
      await chrome.storage.sync.set({ siteStates: states });
      renderFont();
      renderSite();
      await refreshTab();
    });
  });

  // Default grid: the family every site without its own pick inherits.
  defaultFontButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      defaultFont = btn.dataset.font;
      await chrome.storage.sync.set({ defaultFont });
      renderFont();
      await refreshTab();
    });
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
      if (message.fontEnabled !== undefined) {
        liveFontEnabled = Boolean(message.fontEnabled);
      }
      renderSite();
    });
  }
});
