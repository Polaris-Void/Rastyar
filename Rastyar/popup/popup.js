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

const MODIFIER_CODES = new Set([
  "ControlLeft", "ControlRight",
  "AltLeft", "AltRight",
  "ShiftLeft", "ShiftRight",
  "MetaLeft", "MetaRight"
]);

const SETTINGS_KEYS = ["alwaysOn", "animation", "shortcut", "mode", "theme", "font", "siteStates"];

const MODE_HINTS = {
  off: "خاموش — فقط با میانبر یا سوییچ پایین فعال می‌شود",
  smart: "هوشمند — در هر صفحه‌ی فارسی، پاراگراف‌به‌پاراگراف راست‌چین/چپ‌چین می‌شود"
};

// The master switch always works with the smart engine: «همیشه فعال» turns
// smart mode on with itself, so every site gets paragraph-level judgement.
const ALWAYS_SMART_HINT = "هوشمند — همیشه و روی همه‌ی سایت‌ها (همراه «همیشه فعال»)";
const SITE_HINT_DEFAULT = "انتخاب شما برای این دامنه همیشه به‌یاد می‌ماند";
const SITE_HINT_ALWAYS = "تا وقتی «همیشه فعال» روشن است، این سوییچ بی‌اثر است";

// Default theme is dark; user can cycle dark → light → auto.
const THEME_CYCLE = ["dark", "light", "auto"];
const DEFAULT_THEME = "dark";
const THEME_ARIA = {
  dark: "حالت تیره",
  light: "حالت روشن",
  auto: "هماهنگ با سیستم"
};

document.addEventListener("DOMContentLoaded", async () => {
  const toggleInput = document.getElementById("toggle-rtl");
  const modeHint = document.getElementById("mode-hint");
  const modeButtons = document.querySelectorAll("#mode-seg .seg-btn");
  const statusPill = document.getElementById("status-pill");
  const pageDomain = document.getElementById("page-domain");
  const unsupportedNotice = document.getElementById("unsupported-notice");
  const animButtons = document.querySelectorAll("#anim-grid .chip");
  const fontButtons = document.querySelectorAll("#font-grid .chip");
  const fontSkipIcons = document.getElementById("font-skip-icons");
  const fontSkipCode = document.getElementById("font-skip-code");
  const themeToggle = document.getElementById("theme-toggle");
  const shortcutBox = document.getElementById("shortcut-box");
  const shortcutHint = document.getElementById("shortcut-hint");
  const shortcutDisplay = document.getElementById("shortcut-display");
  const resetShortcutBtn = document.getElementById("reset-shortcut");
  const popupScroll = document.getElementById("popup-scroll");
  const alwaysToggle = document.getElementById("toggle-always");
  const alwaysPill = document.getElementById("always-pill");
  const siteHint = document.getElementById("site-hint");
  const dimmableCards = [...document.querySelectorAll(".always-dimmable")];

  let activeTabId = null;
  let activeHost = null;
  let isRecording = false;
  let currentFont = { ...FONT_DEFAULTS };
  let isWebPage = false;
  let alwaysOn = false;
  let currentMode = "off";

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
  function setStatusUI(enabled) {
    toggleInput.checked = enabled;
    // While the master switch rules, the per-site switch is inert.
    if (alwaysOn) {
      statusPill.textContent = "بی‌اثر";
      statusPill.classList.remove("active");
      return;
    }
    statusPill.textContent = enabled ? "فعال" : "غیرفعال";
    statusPill.classList.toggle("active", enabled);
  }

  function setAnimUI(selectedAnim) {
    animButtons.forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.anim === selectedAnim);
    });
  }

  function setModeUI(mode) {
    currentMode = mode;
    modeButtons.forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.mode === mode);
    });
    modeHint.textContent = alwaysOn
      ? ALWAYS_SMART_HINT
      : (MODE_HINTS[mode] || MODE_HINTS.off);
  }

  // Master switch: switches smart mode on with itself, dims and disables the
  // per-site card it overrides, and locks the mode segment on «هوشمند»
  // (turning it off leaves smart mode selected and everything editable).
  function setAlwaysUI(on) {
    alwaysOn = on;
    alwaysToggle.checked = on;
    alwaysPill.textContent = on ? "فعال" : "غیرفعال";
    alwaysPill.classList.toggle("active", on);
    document.documentElement.dataset.alwaysOn = on ? "on" : "off";
    dimmableCards.forEach((card) => card.classList.toggle("dimmed", on));
    // Only «خاموش» contradicts the master switch — «هوشمند» stays clickable.
    modeButtons.forEach((btn) => { btn.disabled = on && btn.dataset.mode === "off"; });
    toggleInput.disabled = on;
    siteHint.textContent = on ? SITE_HINT_ALWAYS : SITE_HINT_DEFAULT;
    // Reflect the inert state immediately (the off-branch re-queries the tab).
    setStatusUI(toggleInput.checked);
    setModeUI(on ? "smart" : currentMode);
  }

  function setFontUI(selectedFamily) {
    fontButtons.forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.font === selectedFamily);
    });
    const fontDisabled = selectedFamily === "none";
    fontSkipIcons.disabled = fontDisabled;
    fontSkipCode.disabled = fontDisabled;
  }

  function showNotice(text) {
    toggleInput.disabled = true;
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
        files: ["shared/fonts.js", "content/content.js"]
      });
      return await sendTabMessage(tabId, { type: "RASTYAR_GET_STATE" });
    } catch {
      return null;
    }
  }

  // Persists the per-site choice; the domain remembers it forever:
  // ON  -> an explicit "on" override (works even if auto mode is off)
  // OFF -> an explicit "off" override (exempts the site from smart auto)
  async function persistSiteChoice(host, on) {
    const { siteStates } = await chrome.storage.sync.get("siteStates");
    const states = siteStates && typeof siteStates === "object" ? { ...siteStates } : {};
    states[host] = on ? "on" : "off";
    await chrome.storage.sync.set({ siteStates: states });
  }

  // 1. Load saved settings
  const settings = await chrome.storage.sync.get(SETTINGS_KEYS);
  setAnimUI(settings.animation || DEFAULT_ANIMATION);
  const savedShortcut = settings.shortcut || DEFAULT_SHORTCUT;
  shortcutDisplay.textContent = savedShortcut.display;
  setModeUI(settings.mode || "off");
  setAlwaysUI(Boolean(settings.alwaysOn));
  // A master switch that is on implies smart mode — heal older or partially
  // synced settings so the stored state matches what the popup shows.
  if (alwaysOn && settings.mode !== "smart") {
    try {
      await chrome.storage.sync.set({ mode: "smart" });
    } catch {
      // Storage may be unavailable in restricted contexts
    }
  }
  currentFont = { ...FONT_DEFAULTS, ...(settings.font && typeof settings.font === "object" ? settings.font : {}) };
  setFontUI(currentFont.family);
  fontSkipIcons.checked = currentFont.skipIcons !== false;
  fontSkipCode.checked = currentFont.skipCode !== false;

  const storedTheme = THEME_CYCLE.includes(settings.theme) ? settings.theme : DEFAULT_THEME;
  applyThemeMode(storedTheme);

  // 2. Query active tab state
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
        activeHost = url.hostname || "local-file";
        pageDomain.textContent = activeHost;
        const stateRes = await ensureContentScriptAndGetState(activeTabId);
        if (!stateRes) {
          showNotice("مرورگر اجازه اجرای افزونه روی این صفحه را نمی‌دهد.");
        } else {
          setStatusUI(Boolean(stateRes.enabled));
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

  // 0. Master switch — every site, from the moment each page loads
  alwaysToggle.addEventListener("change", async () => {
    const on = alwaysToggle.checked;
    setAlwaysUI(on);
    // Smart mode is switched on together with the master switch — one write,
    // so every open tab receives a single change event and applies once.
    await chrome.storage.sync.set(on ? { alwaysOn: true, mode: "smart" } : { alwaysOn: false });
    if (!on) {
      // Restore the per-site pill from the page's real state
      const res = await sendTabMessage(activeTabId, { type: "RASTYAR_GET_STATE" });
      setStatusUI(res ? Boolean(res.enabled) : false);
    }
  });

  // 3. Per-site toggle (persists the choice for this domain — forever)
  toggleInput.addEventListener("change", async () => {
    if (!activeTabId) return;
    const nextState = toggleInput.checked;
    setStatusUI(nextState);
    if (activeHost && isWebPage) {
      await persistSiteChoice(activeHost, nextState);
    }
    const res = await sendTabMessage(activeTabId, {
      type: "RASTYAR_SET_STATE",
      enabled: nextState
    });
    if (res) {
      setStatusUI(Boolean(res.enabled));
    }
  });

  // 4. Auto mode — every open tab updates itself live
  modeButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      // «خاموش» cannot coexist with the master switch (the button is disabled).
      if (alwaysOn && btn.dataset.mode === "off") return;
      const mode = btn.dataset.mode;
      setModeUI(mode);
      await chrome.storage.sync.set({ mode });
      const res = await sendTabMessage(activeTabId, { type: "RASTYAR_GET_STATE" });
      if (res) setStatusUI(Boolean(res.enabled));
    });
  });

  // 5. Animation selection
  animButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const anim = btn.dataset.anim;
      setAnimUI(anim);
      await chrome.storage.sync.set({ animation: anim });
    });
  });

  // 6. Font selection
  fontButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      currentFont = { ...currentFont, family: btn.dataset.font };
      setFontUI(currentFont.family);
      await chrome.storage.sync.set({ font: currentFont });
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

  // 7. Custom Shortcut Recorder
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

  // 8. Wheel navigation inside the dedicated scroller only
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
});
