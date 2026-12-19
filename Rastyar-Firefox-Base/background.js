// Rastyar — background script (Firefox MV3 event page).
// 1) Keeps the toolbar badge in sync: "ON" (teal) while the smart engine is
//    running on a page, "ف" (gold) when only the Persian font is active.
// 2) Migrates legacy storage ("on"/"off" per-site strings, "mode" key)
//    into the current multi-level model — once, on install and on startup.
//
// Firefox runs MV3 background scripts as an event page: shared/fonts.js and
// shared/settings.js are listed before this file in manifest background.scripts
// and share this global scope. importScripts() is a service-worker-only
// global (the Chromium build), so it is guarded — both builds stay load-safe.
if (typeof importScripts === "function") {
  importScripts("shared/fonts.js", "shared/settings.js");
}

const RS = globalThis.RASTYAR_SETTINGS;

const ON_BADGE = { text: "ON", color: "#0d9488" };
const FONT_BADGE = { text: "ف", color: "#b8863b" };

function setBadge(tabId, state) {
  if (!tabId || tabId < 0) return;
  const rtlOn = Boolean(state && state.enabled);
  const fontOn = Boolean(state && state.fontEnabled);
  const text = rtlOn ? ON_BADGE.text : fontOn ? FONT_BADGE.text : "";
  chrome.action.setBadgeText({ tabId, text });
  if (text) {
    chrome.action.setBadgeBackgroundColor({
      tabId,
      color: rtlOn ? ON_BADGE.color : FONT_BADGE.color
    });
    chrome.action.setBadgeTextColor?.({ tabId, color: "#ffffff" });
  }
}

// Legacy → current: siteStates values "on"/"off" become { rtl: true/false },
// "www." prefixes are stripped, the obsolete "mode" key is removed, and
// the old global { family, skipIcons, skipCode } font object becomes a
// plain default-family key (icon-font and code-block protection are now
// permanent engine behaviour, so those two flags are retired).
function migrate() {
  try {
    chrome.storage.sync.get(["siteStates", "mode", "font", "defaultFont"], (res) => {
      if (chrome.runtime.lastError || !res) return;
      if (res.mode !== undefined) {
        chrome.storage.sync.remove("mode");
      }
      if (res.siteStates !== undefined) {
        const normalized = RS.normalizeSiteStates(res.siteStates);
        if (JSON.stringify(normalized) !== JSON.stringify(res.siteStates)) {
          chrome.storage.sync.set({ siteStates: normalized });
        }
      }
      if (res.defaultFont === undefined && res.font && typeof res.font === "object") {
        const catalog = globalThis.RASTYAR_FONTS && globalThis.RASTYAR_FONTS.FONTS;
        const fam = res.font.family;
        const patch = {};
        if (typeof fam === "string" && fam !== "none" && catalog && catalog[fam]) {
          patch.defaultFont = fam;
        }
        if (fam === "none") {
          patch.fontsEnabled = false; // legacy «بدون تغییر» meant "no font anywhere"
        }
        chrome.storage.sync.set(patch, () => {
          if (!chrome.runtime.lastError) chrome.storage.sync.remove("font");
        });
      } else if (res.defaultFont !== undefined && res.font !== undefined) {
        chrome.storage.sync.remove("font");
      }
    });
  } catch {
    // Storage unavailable (restricted context) — content/popup also normalize
    // on read, so nothing is lost.
  }
}

chrome.runtime.onInstalled.addListener(migrate);
chrome.runtime.onStartup.addListener(migrate);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "RASTYAR_STATE") {
    setBadge(sender.tab ? sender.tab.id : null, {
      enabled: message.enabled,
      fontEnabled: message.fontEnabled
    });
    return false;
  }

  // Popup-driven refresh: re-query the live state of the visible tab.
  if (message.type === "RASTYAR_BADGE_REFRESH") {
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (tab && tab.id != null) {
        chrome.tabs.sendMessage(tab.id, { type: "RASTYAR_GET_STATE" }, (res) => {
          void chrome.runtime.lastError;
          if (res) {
            setBadge(tab.id, {
              enabled: res.enabled,
              fontEnabled: res.fontEnabled
            });
          }
        });
      }
    });
    return false;
  }

  return false;
});
