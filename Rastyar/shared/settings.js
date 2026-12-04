// Rastyar — shared settings model (loaded before content.js, popup.js and
// imported by the service worker).
//
// Two independent feature axes, each with a global master and per-site
// overrides:
//
//   direction ("rtl")  : alwaysOn           ↼ siteStates[host].rtl
//   fonts     ("font") : fontsEnabled       ↼ siteStates[host].font
//
// A per-site value of `true`/`false` is an explicit exception that wins over
// the global switch (it survives global toggles); an absent value means
// "follow the global switch". Legacy storage ("on"/"off" strings from
// versions < 1.4.0) is migrated transparently on read.
(() => {
  const DEFAULTS = Object.freeze({
    alwaysOn: true,     // smart RTL engine on every site
    fontsEnabled: true, // Persian font on every site
    animation: "blur"
  });

  // "www.example.com" and "example.com" are the same site to the user.
  function siteKey(hostname) {
    const h = String(hostname || "").replace(/^www\./i, "").toLowerCase();
    return h || "local-file";
  }

  // Normalizes every known storage shape into { host: { rtl?, font? } }.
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
        if (!("rtl" in entry) && !("font" in entry)) entry = null;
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

  globalThis.RASTYAR_SETTINGS = Object.freeze({
    DEFAULTS,
    siteKey,
    normalizeSiteStates,
    siteOverride,
    effectiveRtl,
    effectiveFont
  });
})();
