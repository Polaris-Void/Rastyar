// Rastyar — shared settings model (loaded before content.js, popup.js and
// imported by the service worker).
//
// Two independent feature axes, each with a global master and per-site
// overrides — and the font family itself resolves on two levels too:
//
//   direction ("rtl")  : alwaysOn           ↼ siteStates[host].rtl
//   fonts     ("font") : fontsEnabled       ↼ siteStates[host].font
//   family             : defaultFont        ↼ siteStates[host].fontFamily
//
// A per-site value is an explicit exception that wins over the global
// value (it survives global toggles); an absent value means "follow the
// global setting". Legacy storage ("on"/"off" strings, the old global
// "font" object) is migrated transparently on read.
(() => {
  const DEFAULTS = Object.freeze({
    alwaysOn: true,            // smart RTL engine on every site
    fontsEnabled: true,        // Persian font on every site
    defaultFont: "vazirmatn",  // family for every site without its own pick
    animation: "blur"
  });

  // The family every resolution chain falls back to.
  const DEFAULT_FAMILY = DEFAULTS.defaultFont;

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

  // Effective family for one site: an explicit per-site pick wins, else the
  // global default. The caller validates the result against the font
  // catalog (content.js and popup.js both know it).
  function effectiveFontFamily(siteStates, host, defaultFont) {
    const pick = siteOverride(siteStates, host).fontFamily;
    if (typeof pick === "string" && pick) return pick;
    return typeof defaultFont === "string" && defaultFont ? defaultFont : DEFAULT_FAMILY;
  }

  globalThis.RASTYAR_SETTINGS = Object.freeze({
    DEFAULTS,
    DEFAULT_FAMILY,
    siteKey,
    normalizeSiteStates,
    siteOverride,
    effectiveRtl,
    effectiveFont,
    effectiveFontFamily
  });
})();
