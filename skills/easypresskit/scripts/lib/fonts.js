"use strict";

// The fonts of a kit, from the folder easyfontkit makes. The page gets each file as it was
// given, byte for byte, under a name made of its family and its weight, as the name it came
// with can be a buyer's or one Windows refuses (aux.woff2). For the PDFs, which carry their
// fonts into other people's hands, there is a copy without anybody's names, and in a kit with
// Arabic words without the ready made letter forms, so that copied words come in order.
//
// Every font that is given is used whatever its license, and what is known of the license is
// told beside it.

const { fault, note, refusal } = require("./faults");
const { MOST, readFont } = require("./fontfile");
const { readFontsCss, familyIn, systemFamilies, sameName } = require("./fontscss");
const { withoutForms } = require("./cmapcut");
const { woff2WithoutForms } = require("./woff2cut");
const { nameless, namesOf, fromWoff } = require("./nameless");
const { freeName } = require("./paths");
const { list, count, namesUpTo, shown, slug } = require("./text");

// The most files a kit takes. A family for Japanese comes in some 120 parts for each weight,
// of which the page gets those its words need; any other in one file a weight.
const FILES_MOST = 24;
const PARTS_MOST = 600;
const ALL_MOST = 128 * 1024 * 1024;

const MB = (bytes) => `${bytes / 1048576} MB`;

const NONE = { faces: [], head: null, body: null, licenses: [] };

// ─── which faces ──────────────────────────────────────────────────────────

const isMono = (family) => /\b(?:mono|code)\b/i.test(family);
const uprightOf = (faces) => (faces.some(({ italic }) => !italic) ? faces.filter(({ italic }) => !italic) : faces);
const away = ({ weight: [least, most] }, wanted) => (wanted < least ? least - wanted : wanted > most ? wanted - most : 0);

// The faces of a family nearest to each weight wanted, and the weight the first of them is
// drawn with: Chrome makes up a bold where a page asks for one no file has, and that is
// uglier than the weight that is there.
function facesOf(all, family, wanted) {
  const pool = uprightOf(all.filter((face) => sameName(face.family, family)));
  const near = (weight) => Math.min(...pool.map((face) => away(face, weight)));
  const nearest = (weight) => pool.filter((face) => away(face, weight) === near(weight));
  const [least, most] = nearest(wanted[0])[0].weight;
  return { faces: [...new Set(wanted.flatMap(nearest))], weight: Math.min(most, Math.max(least, wanted[0])) };
}

// The family of each role: the one the brand names, else the one fonts.css names for it,
// else fonts.json. Without any of them the first that is no font for code.
function familiesOf({ faces, roles, kit }, brand) {
  const names = [...new Set(faces.map(({ family }) => family))];
  const here = (wanted) => names.find((name) => sameName(name, wanted));
  const byRole = (role) => names.find((name) => (familyIn(kit, name) || { roles: [] }).roles.includes(role));
  const of = (role) => here(brand[role]) || here(roles[role]) || byRole(role);
  const heading = of("heading");
  const body = of("body") || names.find((name) => !isMono(name) && name !== heading) || heading || names[0];
  return { heading: heading || body, body };
}

// ─── the files ────────────────────────────────────────────────────────────

const OPEN_NAMES = new Map([
  ["sil open font license", "OFL"], ["apache license", "Apache License"], ["ubuntu font licence", "Ubuntu Font Licence"],
]);
function licenseOf(kit, family) {
  const { status = "", name = "", maker = "" } = familyIn(kit, family) || {};
  const short = [...OPEN_NAMES].find(([long]) => name.toLowerCase().startsWith(long));
  const say = {
    open: `${family} is open${name ? ` (${short ? short[1] : name})` : ""}.`,
    commercial: `${family} is commercial: put the page online only where your license covers web fonts.`,
    system: `${family} comes with computers: put the page online only where its maker lets you use the file on the web.`,
  };
  const unknown = `No license was read for ${family}: put the page online only where you know that you may use it there.`;
  return { family, status: ["open", "commercial"].includes(status) ? status : "unknown", name, maker, say: say[status] || unknown };
}

// What a font's names and license lines hold of a buyer, in words that quote none of them. An
// open font has the address of its makers there, which everybody has.
const ORDER_WORD = "(?:order|invoice|receipt|purchase|customer|transaction|serial|licen[sc]e)(?:\\s+(?:no|nr|number|id|key|code))?";
const ORDER = new RegExp(`\\b${ORDER_WORD}\\b[\\s.:#-]{0,4}[A-Z]{0,4}-?\\d{3,}`, "i");
const BUYER = /\b(?:licen[sc]ed|registered|sold)\s+(?:exclusively\s+)?(?:to|for)\b(?!\s+(?:you|the user|use|end))/i;
const MAIL = /[^\s@<>()]+@[\w-]+(?:\.[\w-]+)+/;
function heldBy(bytes, status) {
  const words = namesOf(bytes).map((one) => one.words);
  const has = (pattern) => words.some((one) => pattern.test(one));
  return [
    has(ORDER) && "an order number", has(BUYER) && "the name of who it is licensed to", status !== "open" && has(MAIL) && "a mail address",
  ].filter(Boolean);
}

const isTooLarge = (err) => err.code === "ERR_BUFFER_TOO_LARGE" || /larger than 64 MB/.test(err.message);

// Reads the file of each face once, and looks whether it can be unpacked at all: a font of
// 1 KB can unpack to more than a computer has room for. Gives the faces with their bytes and
// adds to `held` what their names hold.
function readFaces(faces, licenses, { held, broken }) {
  const files = new Map();
  const statusOf = (family) => licenses.find((one) => sameName(one.family, family)).status;
  let size = 0;
  for (const { path: file, name, family } of faces) {
    if (files.has(file)) continue;
    const bytes = readFont(file);
    size += bytes.length;
    if (size > ALL_MOST) throw refusal(`The font files hold more than ${MB(ALL_MOST)}; give a font folder with fewer weights`);
    try {
      for (const what of heldBy(bytes, statusOf(family))) held.add(`${family}\n${what}`);
      files.set(file, bytes);
    } catch (err) {
      if (isTooLarge(err)) throw refusal(`The font file ${shown(name)} unpacks to more than 64 MB; give another font`);
      files.set(file, null);
      broken.add(name);
    }
  }
  return faces.filter((face) => files.get(face.path)).map((face) => ({ ...face, bytes: files.get(face.path) }));
}

const rangeOf = (css) =>
  [...css.matchAll(/U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/gi)].map(([, from, to]) => [
    parseInt(from.replace(/\?/g, "0"), 16), parseInt(to || from.replace(/\?/g, "f"), 16),
  ]);

// The faces as the look has them, each file under a name of its own, also without its ending,
// as the copy of a WOFF for the PDFs has another one.
function named(faces) {
  const taken = new Set();
  const names = new Map();
  return faces.map(({ family, path: file, bytes, format, ext, mime, weight, italic, stretch, css }) => {
    const style = `${weight[0] === weight[1] ? weight[0] : "variable"}${italic ? "-italic" : ""}`;
    if (!names.has(file)) names.set(file, `${freeName(`${slug(family) || "font"}-${style}`, "", taken)}.${ext}`);
    return { family, bytes, format, ext, mime, file: names.get(file), weight, italic, stretch, range: rangeOf(css), css };
  });
}

// ─── what is said ─────────────────────────────────────────────────────────

// Families that stand for a font instead of naming one.
const GENERIC = /^(?:system-ui|-apple-system|blinkmacsystemfont|ui-[a-z-]+|sans-serif|serif|monospace|cursive|fantasy)$/i;

const NOTHING_TO_BRING = "Where it uses fonts that every computer has there is no file to bring, and nothing to do.";

// The brand's own fonts that the kit does not have, with the way to them.
function toldOfMissing(brand, { faces, body }) {
  const wanted = [...new Set([brand.heading, brand.body])].filter((name) => name && !GENERIC.test(name));
  const gone = wanted.filter((name) => !faces.some(({ family }) => sameName(family, name)));
  if (!gone.length) return [];
  const their = `The brand's ${gone.length === 1 ? "font" : "fonts"} ${list(gone)} ${gone.length === 1 ? "is" : "are"} not in`;
  if (body) return [note("first", `${their} the font folder; the page uses ${body.family}.`)];
  // Not every site sends its fonts, and who is told to bring files that are nowhere goes in a circle.
  const way = `Where the site sends font files, easyfontkit brings them: {"url": "${brand.site || "https://..."}"}, then give its folder as "fonts".`;
  return [note("first", `${their} this kit; the page uses the system's. ${way} ${NOTHING_TO_BRING}`)];
}

// What of a fonts.css cannot be had: files that are not there, that are no fonts and that lie
// somewhere else.
function toldOfFiles({ missing, outside }, broken) {
  const say = (names, one, many) => {
    if (!names.length) return [];
    const first = `${shown(names[0])}${names.length > 1 ? " and others" : ""}`;
    return [note("first", `fonts.css names ${names.length === 1 ? one : many(names.length)}: ${first}. The kit does without.`)];
  };
  const elsewhere = `fonts.css names ${count(outside, "font file")} outside its own folder. The kit takes only those that lie beside it.`;
  return [
    ...say(missing, "a font file that is not there", (n) => `${n} font files that are not there`),
    ...say(broken, "a file that is no font or is damaged", (n) => `${n} files that are no fonts or are damaged`),
    ...(outside ? [note("first", elsewhere)] : []),
  ];
}

const toldOfHeld = (held) =>
  [...held].map((one) => {
    const [family, what] = one.split("\n");
    return note("ask", `The font file of ${family} holds ${what}, which goes online with it.`, { once: true });
  });

const FEWER = `a kit takes ${FILES_MOST}, or ${PARTS_MOST} parts of a family that is cut by its letters`;
// Why a folder has no font a page can have. Made again it would be as empty where the site sends none.
function noFile({ kit, missing, broken, outside }) {
  const none = "The font folder has no font file a page can have";
  const system = systemFamilies(kit);
  if (system.length) {
    const few = namesUpTo(system, 4, ["more font"]);
    return `${none}: its fonts.json says that the site sends none and uses fonts of the visitor's computer, ${few}. Leave "fonts" out`;
  }
  if (missing.length || broken.length || outside) return `${none}; make it again with easyfontkit, or leave "fonts" out`;
  return `${none}. Most likely the site uses fonts that every computer has, and there is no file to bring: then leave "fonts" out`;
}

// ─── reading them ─────────────────────────────────────────────────────────

// The fonts of the folder `given`, or null for the system's, with what readBrand() gave:
//
//   faces      [{ family, bytes, format, ext, mime, file: "inter-400.woff2", weight: [400, 400], italic, stretch,
//              range: [[0, 255]], css: "U+0000-00FF" | "" }]
//   head, body { family, weight }, or null for the system's
//   licenses   [{ family, status, name, maker, say }], of the families used
function readFonts(given, { brand }) {
  if (given === null) return { ...NONE, faults: [], notes: toldOfMissing(brand, NONE) };
  const css = readFontsCss(given);
  if (!css.faces.length) return { ...NONE, faults: [fault(noFile(css))], notes: [] };
  const names = familiesOf(css, brand);
  const [heading, body] = [facesOf(css.faces, names.heading, [600]), facesOf(css.faces, names.body, [400, 700])];
  const wanted = [...new Set([...body.faces, ...heading.faces])];
  const whole = new Set(wanted.filter(({ css: range }) => !range).map((face) => face.path)).size;
  const many = whole > FILES_MOST ? whole : wanted.length;
  const most = whole > FILES_MOST ? FILES_MOST : PARTS_MOST;
  if (many > most) throw refusal(`The font folder has ${many} files for the page's fonts; ${FEWER}`);
  const licenses = [...new Set([names.heading, names.body])].map((family) => licenseOf(css.kit, family));
  const told = { held: new Set(), broken: new Set(css.broken) };
  const faces = named(readFaces(wanted, licenses, told));
  const has = (family) => faces.some((face) => face.family === family);
  const main = has(names.body) ? { family: names.body, weight: body.weight } : null;
  const head = has(names.heading) ? { family: names.heading, weight: heading.weight } : main;
  const fonts = { faces, head, body: main, licenses: licenses.filter(({ family }) => has(family)) };
  const notes = [...toldOfMissing(brand, fonts), ...toldOfFiles(css, [...told.broken]), ...toldOfHeld(told.held)];
  return { ...fonts, faults: [], notes };
}

// ─── those of the page and of paper ───────────────────────────────────────

// A copy of a face for a PDF. An error where its names cannot be emptied.
function forPaper(face, arabic) {
  const isWoff2 = face.ext === "woff2";
  const plain = face.ext === "woff" ? fromWoff(face.bytes) : face.bytes;
  const cut = !arabic ? plain : isWoff2 ? woff2WithoutForms(plain) : withoutForms(plain);
  const ext = isWoff2 ? "woff2" : plain.toString("latin1", 0, 4) === "OTTO" ? "otf" : "ttf";
  const format = { woff2: "woff2", otf: "opentype", ttf: "truetype" }[ext];
  return { ...face, bytes: nameless(cut), ext, format, mime: `font/${ext}`, file: face.file.replace(/\.\w+$/, `.${ext}`) };
}

const ORDER_LOST = "The Arabic words of the PDFs are set in the system's font; copied out of them they can come in the wrong order.";
const NOT_EMPTIED = "The names inside the font files could not be emptied, so the PDFs are set in the system's font without them.";

// { page, paper, notes }: the faces the words need by their ranges, as they were given for
// the page and without names for the PDFs. A font whose names cannot be emptied goes into no
// PDF; they are then set in the system's font, and that is said.
function fontsFor(fonts, { words, arabic }) {
  const letters = [...new Set(words)].map((letter) => letter.codePointAt(0));
  const needed = ({ range }) => !range.length || letters.some((letter) => range.some(([from, to]) => letter >= from && letter <= to));
  const page = { ...fonts, faces: fonts.faces.filter(needed) };
  if (!page.faces.length) return { page, paper: page, notes: arabic ? [note("files", ORDER_LOST)] : [] };
  try {
    return { page, paper: { ...page, faces: page.faces.map((face) => forPaper(face, arabic)) }, notes: [] };
  } catch (err) {
    // A fault of this code is told as one; what a broken font does to a reader is not.
    if (err instanceof TypeError || err instanceof ReferenceError) throw err;
    const said = arabic ? `${NOT_EMPTIED} ${ORDER_LOST}` : NOT_EMPTIED;
    return { page, paper: { ...NONE, licenses: page.licenses }, notes: [note("files", said)] };
  }
}

// ─── CSS ──────────────────────────────────────────────────────────────────

// The system's fonts for scripts that its first one often lacks, by language.
const SYSTEM = {
  ar: '"Noto Sans Arabic","Noto Naskh Arabic","Geeza Pro","Segoe UI",',
  fa: '"Noto Sans Arabic","Segoe UI",',
  ur: '"Noto Sans Arabic","Noto Nastaliq Urdu","Segoe UI",',
  he: '"Noto Sans Hebrew","Arial Hebrew",',
  ja: '"Hiragino Sans","Yu Gothic","Noto Sans CJK JP","Noto Sans JP",',
  ko: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",',
  zh: '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",',
  "zh-Hant": '"PingFang TC","Microsoft JhengHei","Noto Sans CJK TC",',
};
const systemFor = (lang) => (/^zh-(?:hant|tw|hk|mo)\b/i.test(lang) ? SYSTEM["zh-Hant"] : SYSTEM[lang.split("-")[0]] || "");

// Families that have the accents of every Latin alphabet, Greek and Cyrillic.
const WHOLE = ['"Noto Sans"', '"DejaVu Sans"', '"Liberation Sans"', "Arial"];
const isArabicOrHebrew = (lang) => /^(?:ar|fa|ur|he)\b/i.test(lang);

// The families of some words in CSS: that of `font`, a head or a body, then the system's.
// `systemFirst` puts those of the language before it, for a font without its letters. `whole`
// is for paper alone, where the computer's first font has not all letters (stand.js). Some of
// WHOLE have Arabic letters too, and those of the language have the better ones.
function stackOf(font, lang, { systemFirst = false, whole = false } = {}) {
  const own = font ? `"${font.family}",` : "";
  const more = whole ? `${WHOLE.join()},` : "";
  const system = isArabicOrHebrew(lang) ? `${systemFor(lang)}${more}` : `${more}${systemFor(lang)}`;
  return `${systemFirst ? systemFor(lang) : ""}${own}${system}system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif`;
}

// The families of words on paper, { head, body }. Arabic goes to the computer's font first where
// the given one has none, as single letters of another font would stand in the middle of its words.
const stacksOnPaper = ({ head, body }, lang, { rtl, arabicBody, whole }) => ({
  head: stackOf(head, lang, { whole }), body: stackOf(body, lang, { systemFirst: rtl && !arabicBody, whole }),
});

// The same families with the faces before them that draw signs such as ≠, where these need some:
// `signs` is what signs.js gives.
const withSigns = (stack, signs) => (signs && Object.hasOwn(signs.names, stack) ? `${signs.names[stack]},${stack}` : stack);

// The @font-face rules of the faces, their files being in `folder`.
const facesCss = ({ faces }, folder) =>
  faces.map(({ family, weight, italic, stretch, file, format, css }) => [
    `@font-face{font-family:"${family}"`, `font-weight:${[...new Set(weight)].join(" ")}`, `font-style:${italic ? "italic" : "normal"}`,
    ...(stretch ? [`font-stretch:${stretch}`] : []), `src:url("${folder}${file}") format("${format}")`,
    ...(css ? [`unicode-range:${css}`] : []), "font-display:swap}",
  ].join(";")).join("\n");

// What the fonts lack for these words, asked in Chrome (probe.js): { none, missing, arabicBody, stand, signs }.
const withoutLetters = (studio, fonts, words, { lang = "en", rtl = false, paper = fonts } = {}) =>
  require("./probe").withoutLetters(studio, fonts, words, { css: facesCss(fonts, "fonts/"), lang, rtl, paper });

module.exports = { FILES_MOST, FONT_MOST: MOST, WHOLE, readFonts, fontsFor, withoutLetters, stackOf, stacksOnPaper, withSigns, facesCss };
