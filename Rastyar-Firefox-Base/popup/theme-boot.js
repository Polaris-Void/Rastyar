// Rastyar — applies the cached theme before first paint.
// Default is dark; the cycle is dark -> light -> auto. "auto" follows
// the OS and re-resolves on system change while the popup is open.
(() => {
  const SYSTEM = window.matchMedia("(prefers-color-scheme: dark)");
  const DEFAULT_THEME = "dark";

  function resolve(mode) {
    if (mode === "dark" || mode === "light") return mode;
    return SYSTEM.matches ? "dark" : "light";
  }

  let theme = DEFAULT_THEME;
  try {
    const cached = localStorage.getItem("rastyar-theme");
    if (cached === "auto" || cached === "dark" || cached === "light") {
      theme = cached;
    }
  } catch {
    theme = DEFAULT_THEME;
  }

  const apply = () => {
    const resolved = resolve(theme);
    document.documentElement.dataset.themeMode = theme;   // user's choice
    document.documentElement.dataset.theme = resolved;     // actual rendering
  };
  apply();

  SYSTEM.addEventListener("change", () => {
    if (document.documentElement.dataset.themeMode !== "auto") return;
    apply();
  });
})();
