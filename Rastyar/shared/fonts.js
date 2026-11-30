// Rastyar — shared font catalog (loaded before content.js and popup.js)
// All fonts are bundled locally and licensed under SIL OFL 1.1 (fonts/LICENSES.txt).
(() => {
  const FONTS = Object.freeze({
    vazirmatn: { label: "وزیرمتن", cssFamily: "Vazirmatn", files: Object.freeze({ 400: "fonts/Vazirmatn-Regular.woff2", 700: "fonts/Vazirmatn-Bold.woff2" }) },
    vazir:     { label: "وزیر",     cssFamily: "Vazir",     files: Object.freeze({ 400: "fonts/Vazir-Regular.woff2",     700: "fonts/Vazir-Bold.woff2" }) },
    sahel:     { label: "ساحل",     cssFamily: "Sahel",     files: Object.freeze({ 400: "fonts/Sahel-Regular.woff2",     700: "fonts/Sahel-Bold.woff2" }) },
    samim:     { label: "صمیم",     cssFamily: "Samim",     files: Object.freeze({ 400: "fonts/Samim-Regular.woff2",     700: "fonts/Samim-Bold.woff2" }) },
    shabnam:   { label: "شبنم",     cssFamily: "Shabnam",   files: Object.freeze({ 400: "fonts/Shabnam-Regular.woff2",   700: "fonts/Shabnam-Bold.woff2" }) },
    tanha:     { label: "تنها",     cssFamily: "Tanha",     files: Object.freeze({ 400: "fonts/Tanha-Regular.woff2",     700: "fonts/Tanha-Bold.woff2" }) },
    gandom:    { label: "گندم",     cssFamily: "Gandom",    files: Object.freeze({ 400: "fonts/Gandom-Regular.woff2",    700: "fonts/Gandom-Bold.woff2" }) },
    parastoo:  { label: "پرستو",    cssFamily: "Parastoo",  files: Object.freeze({ 400: "fonts/Parastoo-Regular.woff2",  700: "fonts/Parastoo-Bold.woff2" }) },
    estedad:   { label: "استعداد",  cssFamily: "Estedad",   files: Object.freeze({ 400: "fonts/Estedad-Regular.woff2",   700: "fonts/Estedad-Bold.woff2" }) },
    mikhak:    { label: "میخک",     cssFamily: "Mikhak",    files: Object.freeze({ 400: "fonts/Mikhak-Regular.woff2",    700: "fonts/Mikhak-Bold.woff2" }) }
  });

  // Vazirmatn is the default web font: applied as soon as the extension
  // is enabled on a page.
  const DEFAULT_FONT = Object.freeze({ family: "vazirmatn", skipIcons: true, skipCode: true });

  globalThis.RASTYAR_FONTS = Object.freeze({ FONTS, DEFAULT_FONT });
})();
