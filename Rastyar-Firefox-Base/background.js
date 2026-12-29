// Rastyar — background script (Firefox MV3 event page).
// 1) Keeps the toolbar badge in sync: "ON" (teal) while the smart engine is
//    running on a page, "ف" (gold) when only the Persian font is active.
// 2) Migrates legacy storage ("on"/"off" per-site strings, "mode" key)
//    into the current multi-level model — once, on install and on startup.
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
  Promise.resolve(chrome.action.setBadgeText({ tabId, text })).catch(() => {});
  if (text) {
    Promise.resolve(
      chrome.action.setBadgeBackgroundColor({
        tabId,
        color: rtlOn ? ON_BADGE.color : FONT_BADGE.color
      })
    ).catch(() => {});
    Promise.resolve(chrome.action.setBadgeTextColor?.({ tabId, color: "#ffffff" })).catch(() => {});
  }
}

// Legacy → current: siteStates values "on"/"off" become { rtl: true/false },
// "www." prefixes are stripped, retired effects fold into their surviving
// sibling, and every retired key is removed — "mode" and the old global
// "font" object (the old «بدون تغییر» choice still lands as
// fontsEnabled=false). A stored defaultFont is a real setting now: a
// valid one is kept, an unknown one falls back to Vazirmatn. Per-site
// family exceptions naming the effective default or a retired family
// are dropped as redundant.
function migrate() {
  try {
    chrome.storage.sync.get(["siteStates", "mode", "font", "defaultFont", "animation", "lineHeight", "fontScope"], (res) => {
      if (chrome.runtime.lastError || !res) return;
      const patch = {};
      const remove = [];
      if (res.mode !== undefined) remove.push("mode");
      // Line-height is fully automatic now (smart leading database);
      // the retired manual setting is dropped.
      if (res.lineHeight !== undefined) remove.push("lineHeight");
      // Font scope is no longer a choice: the family always covers the
      // whole page (code, icons and editors excepted), so the retired
      // stored scope is dropped.
      if (res.fontScope !== undefined) remove.push("fontScope");
      const catalog0 = globalThis.RASTYAR_FONTS && globalThis.RASTYAR_FONTS.FONTS;
      const effectiveDefault = RS.normalizeDefaultFont(res.defaultFont, catalog0);
      if (res.defaultFont !== undefined && res.defaultFont !== effectiveDefault) {
        patch.defaultFont = effectiveDefault;
      }
      if (res.font !== undefined) {
        remove.push("font");
        if (res.font && typeof res.font === "object" && res.font.family === "none") {
          patch.fontsEnabled = false; // legacy «بدون تغییر» meant "no font anywhere"
        }
      }
      if (res.siteStates !== undefined) {
        const catalog = globalThis.RASTYAR_FONTS && globalThis.RASTYAR_FONTS.FONTS;
        const normalized = RS.normalizeSiteStates(res.siteStates);
        for (const host of Object.keys(normalized)) {
          const entry = normalized[host];
          if ("fontFamily" in entry &&
              (entry.fontFamily === effectiveDefault ||
               !(catalog && catalog[entry.fontFamily]))) {
            delete entry.fontFamily;
          }
          if (Object.keys(entry).length === 0) delete normalized[host];
        }
        if (JSON.stringify(normalized) !== JSON.stringify(res.siteStates)) {
          patch.siteStates = normalized;
        }
      }
      if (res.animation !== undefined && RS.normalizeAnimation(res.animation) !== res.animation) {
        patch.animation = RS.normalizeAnimation(res.animation);
      }
      const doRemove = () => { if (remove.length > 0) chrome.storage.sync.remove(remove); };
      if (Object.keys(patch).length > 0) {
        // Retired keys are removed only after the migrated values are
        // safely stored, so a quota failure cannot lose them.
        chrome.storage.sync.set(patch, () => {
          if (!chrome.runtime.lastError) doRemove();
        });
      } else {
        doRemove();
      }
    });
  } catch {
    // Storage unavailable (restricted context) — content/popup also normalize
    // on read, so nothing is lost.
  }
}

chrome.runtime.onInstalled.addListener(migrate);
chrome.runtime.onStartup.addListener(migrate);

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || !message.type) return false;
  if (!sender || sender.id !== chrome.runtime.id) return false;

  if (message.type === "RASTYAR_STATE") {
    setBadge(sender.tab ? sender.tab.id : null, {
      enabled: message.enabled,
      fontEnabled: message.fontEnabled
    });
    return false;
  }

  // Popup-driven refresh: re-query the live state of the visible tab.
  if (message.type === "RASTYAR_BADGE_REFRESH") {
    if (sender.tab) return false; // popup only, never a content script
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (tab && tab.id != null) {
        chrome.tabs.sendMessage(tab.id, { type: "RASTYAR_GET_STATE" }, { frameId: 0 }, (res) => {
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

// A navigation starts with a clean badge; the new page's content
// script writes its own state (system pages simply stay clean).
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === "loading") setBadge(tabId, null);
  });
}
