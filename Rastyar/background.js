// Rastyar — minimal service worker.
// Keeps the "ON" action badge on the extension icon while a page is
// right-aligned, by listening to the content script's state broadcasts.
const ON_BADGE = { text: "ON", color: "#0d9488" };
const OFF_BADGE = { text: "", color: "#00000000" };

function setBadge(tabId, enabled) {
  if (!tabId || tabId < 0) return;
  chrome.action.setBadgeText({ tabId, text: enabled ? ON_BADGE.text : OFF_BADGE.text });
  if (enabled) {
    chrome.action.setBadgeBackgroundColor({ tabId, color: ON_BADGE.color });
    chrome.action.setBadgeTextColor?.({ tabId, color: "#ffffff" });
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "RASTYAR_STATE") {
    setBadge(sender.tab ? sender.tab.id : null, Boolean(message.enabled));
    return false;
  }

  // Popup-driven per-site toggle: broadcast to the content script.
  if (message.type === "RASTYAR_BADGE_REFRESH") {
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (tab && tab.id != null) {
        chrome.tabs.sendMessage(tab.id, { type: "RASTYAR_GET_STATE" }, (res) => {
          void chrome.runtime.lastError;
          if (res && res.enabled != null) setBadge(tab.id, Boolean(res.enabled));
        });
      }
    });
    return false;
  }

  return false;
});
