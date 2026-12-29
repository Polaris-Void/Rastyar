// Rastyar — shared font catalog (loaded before content.js and popup.js)
// All fonts are bundled locally and licensed under SIL OFL 1.1
// (fonts/LICENSES.txt).
//
// Twelve standard families, ordered by the job they do best:
//   everyday UI/text  : Vazirmatn (the default everywhere), Estedad,
//                       Shabnam, Sahel
//   long-form reading : Samim, Gandom, Mikhak, Parastoo
//   formal/book/hand  : IBM Plex Sans Arabic, Noto Naskh Arabic,
//                       Amiri, Noto Nastaliq Urdu
//
// Vazirmatn is the initial default for every site; the user may pick
// another default, and choosing a different family for one site stores
// a per-site exception. Nastaliq ships one variable file covering both declared
// weights, and Gandom likewise ships one file for both weights.
// Every family is the latest official release, unmodified
// (versions and sources: fonts/LICENSES.txt).
//
// `leading` is the smart line-height database: the comfortable
// line-height ratio for Persian prose in that family (Nastaliq draws
// far outside the em box and needs the most air; Amiri/Naskh next).
// The engine compares it against each block's own site leading and
// only ever raises a too-tight block to this ratio — a site whose
// leading is already comfortable is left exactly as designed.
(() => {
  const FONTS = Object.freeze({
    vazirmatn: { label: "وزیرمتن", cssFamily: "Vazirmatn",             files: Object.freeze({ 400: "fonts/Vazirmatn-Regular.woff2",         700: "fonts/Vazirmatn-Bold.woff2" }), leading: 1.9 },
    estedad:   { label: "استعداد", cssFamily: "Estedad",               files: Object.freeze({ 400: "fonts/Estedad-Regular.woff2",           700: "fonts/Estedad-Bold.woff2" }), leading: 1.9 },
    shabnam:   { label: "شبنم",    cssFamily: "Shabnam",               files: Object.freeze({ 400: "fonts/Shabnam-Regular.woff2",           700: "fonts/Shabnam-Bold.woff2" }), leading: 1.95 },
    sahel:     { label: "ساحل",    cssFamily: "Sahel",                 files: Object.freeze({ 400: "fonts/Sahel-Regular.woff2",             700: "fonts/Sahel-Bold.woff2" }), leading: 1.95 },
    samim:     { label: "صمیم",    cssFamily: "Samim",                 files: Object.freeze({ 400: "fonts/Samim-Regular.woff2",             700: "fonts/Samim-Bold.woff2" }), leading: 2.0 },
    gandom:    { label: "گندم",    cssFamily: "Gandom",                files: Object.freeze({ 400: "fonts/Gandom-Regular.woff2",            700: "fonts/Gandom-Regular.woff2" }), leading: 1.95 },
    mikhak:    { label: "میخک",    cssFamily: "Mikhak",                files: Object.freeze({ 400: "fonts/Mikhak-Regular.woff2",            700: "fonts/Mikhak-Bold.woff2" }), leading: 1.9 },
    parastoo:  { label: "پرستو",   cssFamily: "Parastoo",              files: Object.freeze({ 400: "fonts/Parastoo-Regular.woff2",          700: "fonts/Parastoo-Bold.woff2" }), leading: 2.0 },
    plex:      { label: "پلکس",    cssFamily: "IBM Plex Sans Arabic",  files: Object.freeze({ 400: "fonts/IBMPlexSansArabic-Regular.woff2", 700: "fonts/IBMPlexSansArabic-Bold.woff2" }), leading: 1.9 },
    notonaskh: { label: "نسخ",     cssFamily: "Noto Naskh Arabic",     files: Object.freeze({ 400: "fonts/NotoNaskhArabic-Regular.woff2",   700: "fonts/NotoNaskhArabic-Bold.woff2" }), leading: 2.05 },
    amiri:     { label: "امیری",   cssFamily: "Amiri",                 files: Object.freeze({ 400: "fonts/Amiri-Regular.woff2",             700: "fonts/Amiri-Bold.woff2" }), leading: 2.05 },
    nastaliq:  { label: "نستعلیق", cssFamily: "Noto Nastaliq Urdu",    files: Object.freeze({ 400: "fonts/NotoNastaliqUrdu.woff2",          700: "fonts/NotoNastaliqUrdu.woff2" }), leading: 2.35 }
  });

  globalThis.RASTYAR_FONTS = Object.freeze({ FONTS });
})();
