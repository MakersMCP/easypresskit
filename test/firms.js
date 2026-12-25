"use strict";

// Five made-up firms, for the tests of a part that needs what another part gives:
//
//   lanternfish  English, all eleven parts, a brand folder with pages of its site, an earlier kit
//   tidewell     German, six screens and a dark ground, fonts, an embargo until 3 March 2027
//   qandil       Arabic
//   hoshimado    Japanese
//   fernmoor     a name, a sentence and two facts, on Letter
//
// In test/fixtures/firms/<name>/ stand press.md, press.json with what lib/pressmd.js
// reads in it, given.json with what the brand, the embargo and the call give, and where
// there is one release.md with release.json, brand/, fonts/ and earlier/presskit.json.
// The pictures are drawn here in one color a line, so that no file of anybody is needed.
//
//   firm(name)     { press, release, language, words, rtl, root, brand, theme, embargo, page, paper, asOf, pictures, logos }
//   lookOf(name)   what lib/look.js is given
//   besideOf(look) the files beside that page, as the page of lib/chrome.js takes them

const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { LIB } = require("./helpers");
const { pngPart } = require(path.join(LIB, "meta"));
const { slug } = require(path.join(LIB, "text"));
const { pageWords } = require(path.join(LIB, "words"));

const NAMES = ["lanternfish", "tidewell", "qandil", "hoshimado", "fernmoor"];
const at = (name, ...rest) => path.join(__dirname, "fixtures", "firms", name, ...rest);
const json = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

const SIGN = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// A PNG whose lines go from one color into the ground, with a different one for each `n`.
function drawn(w, h, n) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2], 8);
  const lines = Buffer.alloc((3 * w + 1) * h);
  for (let y = 0; y < h; y++) {
    const share = y / h;
    const color = [40 + ((n * 70) % 180), 90 + ((n * 40) % 120), 120].map((part) => Math.round(part * (1 - share) + 210 * share));
    const from = y * (3 * w + 1) + 1;
    lines.fill(Buffer.from(color), from, from + 3 * w);
  }
  const packed = zlib.deflateSync(lines, { level: 1 });
  return Buffer.concat([SIGN, pngPart("IHDR", head), pngPart("IDAT", packed), pngPart("IEND", Buffer.alloc(0))]);
}

// A picture as lib/make.js hands it to the look once its files are written. What is
// drawn for the page is a WebP and for paper a JPEG in a real kit; here all are PNGs.
function placed({ ref, caption, credit, at: line }, n, { sides, press, prefix, german }) {
  const [w, h] = sides[ref];
  const words = caption.startsWith(`${press.name} `) ? caption.slice(press.name.length + 1) : caption;
  const stem = `${prefix}${press.root}-${slug(words, { most: 44, words: 6, german }) || `picture${n ? `-${n + 1}` : ""}`}`;
  const copy = (wide) => ({ w: wide, h: Math.round((wide * h) / w), bytes: drawn(wide, Math.round((wide * h) / w), n) });
  const bytes = drawn(w, h, n);
  const web = [...new Set([Math.min(800, w), Math.min(1600, w)])].map(copy);
  return {
    file: `${stem}.png`,
    w,
    h,
    label: "PNG",
    size: bytes.length,
    caption,
    credit,
    fromFile: "",
    source: digest(Buffer.from(ref)),
    sha256: digest(bytes),
    web: web.map((one) => ({ file: `${stem}-${one.w}.webp`, w: one.w })),
    print: copy(Math.min(1600, w)),
    zipName: `${stem}.png`,
    clear: false,
    sharp: 30,
    lost: false,
    lostPaper: false,
    at: line,
    beside: Object.fromEntries([[`pictures/${stem}.png`, bytes], ...web.map((one) => [`pictures/web/${stem}-${one.w}.webp`, one.bytes])]),
  };
}

// A portrait has its smaller copy for the page alone.
const asFace = (picture, person) => {
  const web = picture.web.slice(0, 1);
  const isKept = (file) => !file.startsWith("pictures/web/") || file === `pictures/web/${web[0].file}`;
  return { ...picture, person, web, beside: Object.fromEntries(Object.entries(picture.beside).filter(([file]) => isKept(file))) };
};

function logo(name, caption, { logo: sides, press, prefix }) {
  const bytes = fs.readFileSync(at(name, "logo.svg"));
  const file = `${prefix}${press.root}-logo-on-light`;
  return {
    file: `${file}.svg`,
    w: sides[0],
    h: sides[1],
    on: "light",
    ground: null,
    caption: "",
    label: "SVG",
    ext: "svg",
    ink: "#0b5d4b",
    left: 0.04,
    right: 0.35,
    bytes,
    png: { file: `${file}.png`, w: 2400, h: 600 },
    fromBrand: false,
  };
}

function firm(name) {
  const press = json(at(name, "press.json"));
  const given = json(at(name, "given.json"));
  const { tag } = given.language;
  const prefix = given.embargo ? given.embargo.prefix : "";
  const about = { ...given, press: { ...press, root: given.root }, prefix, german: tag === "de" };
  const faces = press.people.flatMap(({ portrait }, person) => (portrait ? [{ ...portrait, person }] : []));
  const pictures = press.pictures.map((one, n) => placed(one, n, about));
  const portraits = faces.map((one, n) => asFace(placed(one, press.pictures.length + n, about), one.person));
  const logos = press.logos.map((one) => logo(name, one.caption, about));
  const words = pageWords(tag, {}).words;
  return { ...given, dir: at(name), press, release: json(at(name, "release.json")), words, pictures, portraits, logos };
}

// Without fonts the look takes the system's.
const NO_FONTS = { faces: [], head: null, body: null, licenses: [] };

function lookOf(name, { fonts = NO_FONTS, printFonts = fonts } = {}) {
  const { press, release, language, words, rtl, root, theme, embargo, page, paper, asOf, pictures, portraits, logos } = firm(name);
  const begin = `${embargo ? embargo.prefix : ""}${root}-`;
  const film = press.film && { link: press.film.ref, caption: press.film.caption };
  return {
    press,
    release,
    lang: language.tag,
    words,
    rtl,
    theme,
    fonts,
    printFonts,
    pictures,
    portraits,
    logos,
    film,
    embargo,
    page,
    paper,
    asOf,
    files: {
      zip: `${begin}press-kit.zip`,
      sheet: press.facts.length ? `${begin}fact-sheet.pdf` : "",
      releaseHtml: release ? `${begin}press-release.html` : "",
      releasePdf: release ? `${begin}press-release.pdf` : "",
    },
    arabicBody: false,
  };
}

function besideOf({ pictures, portraits, logos, fonts }) {
  const files = {};
  const add = (file, bytes, mime) => void (files[file] = { bytes, mime });
  for (const each of [...pictures, ...portraits]) for (const [file, bytes] of Object.entries(each.beside)) add(file, bytes, "image/png");
  for (const { file, bytes } of logos) add(`logos/${file}`, bytes, "image/svg+xml");
  for (const { file, bytes, ext } of fonts.faces) add(`fonts/${file}`, bytes, `font/${ext}`);
  return files;
}

module.exports = { NAMES, firm, lookOf, besideOf, at };
