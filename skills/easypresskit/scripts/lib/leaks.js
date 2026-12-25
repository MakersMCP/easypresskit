"use strict";

// What is left in a finished file, looked at once more by its kind and as it was written: a
// picture holds its parts and the credit the kit writes and nothing else, a drawing its shapes,
// a film its pictures and its sound, a page, a text and a PDF no address of this computer. The
// cleaners say all that of what they give; this reads what lies in the folder, whoever made it.
//
// A page, a PDF and the texts are also looked through for the name of the user and of the
// computer. That is a net below the others: a name that the user's own words have as well, or
// the kit's, is none, as "max" and "march" are names too.

const os = require("node:os");
const { fileFault } = require("./tight");
const { holdsCode } = require("./svgclean");
const { KEPT, nameIds } = require("./nameless");
const { objectsOf, streamOf } = require("./pdf");

// A folder of somebody's on Linux, macOS and Windows, and the address of a file, each with what
// follows it, so that it can be looked for in the user's own words.
const PLACES = /(?:(?<![\p{L}\p{N}])file:|\/(?:home|Users)\/|[a-z]:\\{1,2}Users\\)[^\s"'<>&()]*/giu;
// A name of fewer letters stands in too many words.
const NAME_LEAST = 3;

// Whether a name stands in a text as a word of its own, in small letters or capitals.
function standsIn(text, name) {
  const plain = name.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${plain}(?![\\p{L}\\p{N}])`, "iu").test(text);
}

const isWhole = (place) => place.split(/[\\/]/).filter(Boolean).length > 1;

// What must stand in no file: { paths, names, given }. `texts` is all the user gave as words,
// as it was written, `words` those the kit adds, such as "Press kit" and the day.
function ownOf({ texts, words }) {
  const given = texts.join("\n");
  const known = [given, ...words].join("\n");
  // One place of one part, such as "/root" or "/app", is an address of many pages as well.
  const paths = [os.homedir(), process.cwd()].filter((place) => isWhole(place) && !given.includes(place));
  const names = [userName(), os.hostname()].filter((name) => name.length >= NAME_LEAST && !standsIn(known, name));
  return { given, paths: [...new Set(paths)], names };
}
function userName() {
  try {
    return os.userInfo().username;
  } catch {
    // A container can run under a number without a name.
    return "";
  }
}

const HOLDS = {
  path: "holds a folder of this computer",
  place: "holds the address of a file on a computer",
  name: "holds the name of this computer or of its user",
};

// Whether a text holds a folder of this computer, written with "\\" too, as JSON has it.
const holdsPath = (text, { paths }) => paths.some((place) => text.includes(place) || text.includes(place.replace(/\\/g, "\\\\")));

function textFault(text, own) {
  if (holdsPath(text, own)) return HOLDS.path;
  return [...text.matchAll(PLACES)].every(([place]) => own.given.includes(place)) ? "" : HOLDS.place;
}

const nameFault = (text, { names }) => (names.some((name) => standsIn(text, name)) ? HOLDS.name : "");

const TAG = /<style[^]*?<\/style>|<!--[^]*?-->|<[^>]*>/g;
const REFERENCES = { amp: "&", lt: "<", gt: ">", quot: '"' };
const wordsOfHtml = (html) => html.replace(TAG, " ").replace(/&(amp|lt|gt|quot);/g, (_, name) => REFERENCES[name]);

// ─── by its kind ──────────────────────────────────────────────────────────

// A drawing: no words about itself, and each picture and font inside it clean.
const ABOUT = /<(?:title|desc|metadata)\b|<!--|<!DOCTYPE|<\?(?!xml )/i;
const INSIDE = /data:([a-z]+)\/([\w.+-]+)(?:;[\w-]+=[\w-]+)*;base64,([\w+/=%\s-]*)/gi;
async function drawingFault(text, own) {
  if (holdsCode(text)) return "holds something that is no drawing";
  if (ABOUT.test(text)) return "holds words about itself";
  for (const [, kind, , packed] of text.matchAll(INSIDE)) {
    const bytes = Buffer.from(decodeURIComponent(packed), "base64");
    const fault = kind.toLowerCase() === "image" ? await fileFault(bytes) : fontFault(bytes);
    if (fault) return `holds ${fault}`;
  }
  return textFault(text.replace(INSIDE, ""), own);
}

function fontFault(bytes) {
  try {
    return nameIds(bytes).every((id) => KEPT.has(id)) ? "" : "a font with the words of its shop";
  } catch {
    return "a font that cannot be read";
  }
}

// The file as it is, and each packed part of it: a folder can stand in one by a font's name.
function pdfFault(pdf, own) {
  const objects = objectsOf(pdf);
  if (!objects) return "is a PDF in another form than this kit reads";
  const plain = pdf.toString("latin1");
  const fault = (text) => (holdsPath(text, own) ? HOLDS.path : /\(file:/i.test(text) ? HOLDS.place : "");
  if (fault(plain)) return fault(plain);
  for (const number of objects.numbers()) {
    const text = streamOf(pdf, objects, number);
    if (text && fault(text)) return fault(text);
  }
  return "";
}

const picture = async (bytes) => {
  const fault = await fileFault(bytes);
  return fault && `holds ${fault}`;
};
const text = (bytes, own) => textFault(bytes.toString("utf8"), own);
const BY_KIND = {
  jpg: picture, png: picture, webp: picture,
  svg: (bytes, own) => drawingFault(bytes.toString("utf8"), own),
  pdf: pdfFault, css: text,
  html: (bytes, own) => text(bytes, own) || nameFault(wordsOfHtml(bytes.toString("utf8")), own),
  txt: (bytes, own) => text(bytes, own) || nameFault(bytes.toString("utf8"), own),
  // These two are the user's and quote the pages of the site, which can speak of any folder.
  md: (bytes, own) => (holdsPath(bytes.toString("utf8"), own) ? HOLDS.path : ""),
  json: (bytes, own) => (holdsPath(bytes.toString("utf8"), own) ? HOLDS.path : ""),
};

// "", or what a finished file holds that it must not, as "holds ...". Fonts are the user's own
// files as they were given, a film is read by film.js filmFault() from its place, and a ZIP is
// held against the files in it.
async function leakIn(name, bytes, own) {
  const kind = name.slice(name.lastIndexOf(".") + 1);
  return Object.hasOwn(BY_KIND, kind) ? BY_KIND[kind](bytes, own) : "";
}

module.exports = { ownOf, leakIn, nameFault };
