// Rastyar — shared settings model (loaded before content.js, popup.js and
// imported by the service worker).
//
// Two independent feature axes, each with a global master and per-site
// overrides. The font family has exactly one rule:
//
//   direction ("rtl")  : alwaysOn           ↼ siteStates[host].rtl
//   fonts     ("font") : fontsEnabled       ↼ siteStates[host].font
//   family             : defaultFont        ↼ siteStates[host].fontFamily
//
// Vazirmatn is the initial default family. The user may pick another
// defaultFont for every site; a stored per-site fontFamily is an
// exception that always wins over that default.
//
// A per-site value is an explicit exception that wins over the global
// value (it survives global toggles); an absent value means "follow the
// global setting". Legacy storage ("on"/"off" strings, the old global
// "font" object) is migrated transparently on read.
(() => {
  const DEFAULTS = Object.freeze({
    alwaysOn: true,            // smart RTL engine on every site
    fontsEnabled: true,        // Persian font on every site
    fontScope: "persian",      // "persian" (only Persian text) | "page" (whole page)
    animation: "fade",
    defaultFont: "vazirmatn"  // family for every site without an exception
  });

  // The initial default family, until the user picks another one.
  const DEFAULT_FAMILY = "vazirmatn";

  // "www.example.com" and "example.com" are the same site to the user.
  function siteKey(hostname) {
    const h = String(hostname || "").replace(/^www\./i, "").toLowerCase();
    return h || "local-file";
  }

  // Normalizes every known storage shape into
  // { host: { rtl?, font?, fontFamily? } }.
  function normalizeSiteStates(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    for (const host of Object.keys(raw)) {
      const val = raw[host];
      let entry = null;
      if (val === "on" || val === true) {
        entry = { rtl: true };                                  // legacy "on"
      } else if (val === "off" || val === false) {
        entry = { rtl: false };                                 // legacy "off"
      } else if (val && typeof val === "object") {
        entry = {};
        if (typeof val.rtl === "boolean") entry.rtl = val.rtl;
        if (typeof val.font === "boolean") entry.font = val.font;
        if (typeof val.fontFamily === "string" && val.fontFamily) {
          entry.fontFamily = val.fontFamily;
        }
        if (!("rtl" in entry) && !("font" in entry) && !("fontFamily" in entry)) {
          entry = null;
        }
      }
      if (entry) out[siteKey(host)] = entry;
    }
    return out;
  }

  function siteOverride(siteStates, host) {
    const key = siteKey(host);
    const entry = siteStates && typeof siteStates === "object" ? siteStates[key] : null;
    return entry && typeof entry === "object" ? entry : {};
  }

  // Effective state for one site: explicit override, else the global switch.
  function effectiveRtl(siteStates, host, alwaysOn) {
    const o = siteOverride(siteStates, host).rtl;
    return typeof o === "boolean" ? o : Boolean(alwaysOn);
  }

  function effectiveFont(siteStates, host, fontsEnabled) {
    const o = siteOverride(siteStates, host).font;
    return typeof o === "boolean" ? o : Boolean(fontsEnabled);
  }

  // Retired effects fold into their nearest surviving sibling, so a v5
  // profile upgrades without ever landing on an unknown animation.
  function normalizeAnimation(value) {
    if (value === "wave") return "fade";
    if (value === "glitch") return "blur";
    return ["fade", "blur", "slide", "none"].includes(value) ? value : DEFAULTS.animation;
  }

  // Unknown/retired default families degrade to Vazirmatn. The catalog
  // check itself lives with the caller, which owns the font list.
  function normalizeDefaultFont(value, catalog) {
    return typeof value === "string" && value && (!catalog || catalog[value])
      ? value
      : DEFAULT_FAMILY;
  }

  // Effective family for one site: its exception, else the default.
  function effectiveFamily(siteStates, host, defaultFont, catalog) {
    const pick = siteOverride(siteStates, host).fontFamily;
    if (typeof pick === "string" && pick && (!catalog || catalog[pick])) return pick;
    return normalizeDefaultFont(defaultFont, catalog);
  }

  // A stored shortcut is trusted only in the exact shape the popup
  // records: a KeyboardEvent.code, a short display label and at least
  // one modifier. Anything else (older/corrupt sync data) falls back
  // to the default instead of showing "undefined" or a dead shortcut.
  const DEFAULT_SHORTCUT = Object.freeze({
    key: "KeyR",
    display: "Alt + R",
    altKey: true,
    ctrlKey: false,
    shiftKey: false,
    metaKey: false
  });

  function normalizeShortcut(value) {
    if (!value || typeof value !== "object") return { ...DEFAULT_SHORTCUT };
    const key = typeof value.key === "string" ? value.key : "";
    const display = typeof value.display === "string" ? value.display.trim() : "";
    const mods = {
      altKey: value.altKey === true,
      ctrlKey: value.ctrlKey === true,
      shiftKey: value.shiftKey === true,
      metaKey: value.metaKey === true
    };
    if (!/^[A-Za-z0-9]+$/.test(key) || !display || display.length > 40) {
      return { ...DEFAULT_SHORTCUT };
    }
    if (!mods.altKey && !mods.ctrlKey && !mods.shiftKey && !mods.metaKey) {
      return { ...DEFAULT_SHORTCUT };
    }
    return { key, display, ...mods };
  }

  function normalizeFontScope(value) {
    return value === "page" ? "page" : "persian";
  }

  globalThis.RASTYAR_SETTINGS = Object.freeze({
    DEFAULTS,
    DEFAULT_FAMILY,
    siteKey,
    normalizeSiteStates,
    siteOverride,
    effectiveRtl,
    effectiveFont,
    normalizeAnimation,
    normalizeDefaultFont,
    effectiveFamily,
    normalizeFontScope,
    DEFAULT_SHORTCUT,
    normalizeShortcut
  });
})();
