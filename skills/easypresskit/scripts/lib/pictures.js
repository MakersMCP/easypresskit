"use strict";

// A photo or a screenshot made clean, and proven to be: its file written anew from the
// parts a picture is drawn by (tight.js), read once more, and drawn beside the one that
// was given. Where any of that fails the picture is drawn anew at its full size, which
// leaves nothing of its file, and that is said. Then the smaller copies, all drawn from
// the clean one, so that no page and no PDF ever holds a part of the user's file.

const { readBytes, digest } = require("./files");
const { refusal } = require("./faults");
const { read, kindOf } = require("./meta");
const { wholeParts, fileFault, belowLast, plainWebp } = require("./tight");
const { rightsOf, withCredit } = require("./credit");
const { creditOf } = require("./words");
const { findFiles, scansFault } = require("./findfiles");

const MIME = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const ENDING = { jpeg: "jpg", png: "png", webp: "webp" };
const LABEL = { jpeg: "JPEG", png: "PNG", webp: "WebP" };

const WEB_SIDES = [800, 1600];
const PRINT_SIDE = 1600;
const ZIP_SIDE = 3000;
const MOST = 64e6;

// One step of 255 in a channel: a profile written anew rounds its numbers.
const STEPS = 1;
// Of 205 whole photos the most had 0.018 % strange points below their last line, five
// that hid lines there all of them.
const STRANGE = 0.01;

const BY_PARTS = "could not be cleaned by its parts";
const CUT = "is cut short or broken; give the whole file";

// ─── one file ─────────────────────────────────────────────────────────────

const beside = (bytes) => ({ bytes, mime: MIME[kindOf(bytes)] });

// Whether more lines of a JPEG are coded than its head names, which any program shows
// that puts the number back.
async function hidesLines(desk, clean) {
  const { taller, empty, ...place } = belowLast(clean);
  await desk.give({ taller: beside(taller), empty: beside(empty) });
  return (await desk.run("strangePoints", "taller", "empty", place)) > STRANGE;
}

// The clean file made of the parts of the given one, or { why } it is not. `prove` is
// for the tests alone, which put a fault between the cleaning and its proof.
async function byParts(desk, bytes, prove = (clean) => clean) {
  const kind = kindOf(bytes);
  if (kind === "webp") return { why: "is a WebP, whose file can hold more than it shows," };
  let clean;
  try {
    clean = prove(await wholeParts(bytes));
    if (await fileFault(clean)) return { why: BY_PARTS };
    if (kind === "jpeg" && (await hidesLines(desk, clean))) return { why: BY_PARTS };
  } catch {
    return { why: BY_PARTS };
  }
  await desk.give({ given: beside(bytes), clean: beside(clean) });
  const { steps, clear } = await desk.run("compared", "given", "clean");
  if (steps > STEPS) return { why: BY_PARTS };
  return clear ? { why: "has clear points, under which colors can lie," } : { bytes: clean };
}

// The picture drawn at its full size: JPEG as JPEG, PNG as PNG, a WebP as a PNG where it
// was packed without loss or has clear points, so that none of it is lost.
async function anew(desk, bytes, [w, h]) {
  const { kind, clear, lossless } = read(bytes);
  const into = kind === "webp" && (clear || lossless) ? "png" : kind;
  await desk.give({ given: beside(bytes) });
  const [file] = await desk.run("drawn", "given", [{ w, h, type: MIME[into], quality: 0.95 }]);
  return plain(await desk.take(file));
}

// What Chrome drew, without the words it puts into a file, and read once more.
async function plain(bytes) {
  const clean = kindOf(bytes) === "webp" ? plainWebp(bytes) : await wholeParts(bytes);
  const fault = await fileFault(clean);
  if (fault) throw new Error(`a picture drawn anew holds ${fault}`);
  return clean;
}

// The clean file of a picture's bytes: { kind, w, h, bytes, how, why, held }, or
// { fault } for one that Chrome does not draw whole, or is not given at all.
async function cleanFile(desk, bytes, prove) {
  const { held, scans } = read(bytes);
  if (scansFault({ scans })) return { fault: scansFault({ scans }) };
  await desk.give({ given: beside(bytes) });
  const sides = await desk.run("sidesOf", "given");
  if (!sides) return { fault: CUT };
  const parts = await byParts(desk, bytes, prove);
  const clean = parts.bytes || (await anew(desk, bytes, sides));
  return { kind: kindOf(clean), w: sides[0], h: sides[1], bytes: clean, how: parts.bytes ? "parts" : "drawn", why: parts.why || "", held };
}

// ─── a picture of the kit ─────────────────────────────────────────────────

// The bytes of a file found before, which has to be the same one still.
function bytesOf(one, most = MOST) {
  const bytes = readBytes(one.path, most, "a picture", { again: true });
  if (digest(bytes) !== one.sha256) throw refusal(`${one.called} was changed while the kit was being made; run again`);
  return bytes;
}

// What stands in the clean file about who took it. press.md's credit wins over the
// file's own; whose it is, which press.md does not say, stays as the file says it. The
// file's caption goes: it was written for somebody else.
function wordsOf(bytes, { caption, credit, terms, page }) {
  const own = rightsOf(bytes);
  const given = credit ? creditOf(credit).name : "";
  const from = credit ? { creator: "", credit: "", rights: own.rights } : { creator: own.creator, credit: own.credit, rights: own.rights };
  const words = {
    creator: given || from.creator, credit: credit || from.credit || from.creator, rights: from.rights,
    caption, terms, url: page || "",
  };
  return { from, words };
}

// Whether a picture is a screenshot or a drawing, which nobody took: a PNG in which no camera
// speaks and that packs to less than so many bytes a pixel. A photo as a PNG takes one and more.
const DRAWN_MOST = 0.3;
const isDrawn = ({ kind, size, w, h }, held) => kind === "png" && !held.includes("camera") && size < DRAWN_MOST * w * h;

const scaled = ([w, h], wide) => ({ w: wide, h: Math.max(1, Math.round((h * wide) / w)) });
// Widths for the page: 800 and 1,600, and never wider than the picture.
const widths = (w) => [...new Set(WEB_SIDES.map((side) => Math.min(side, w)))];
// The width at which the longer side is `side`, or the picture's own.
const within = ([w, h], side) => Math.max(1, Math.round(w * Math.min(1, side / Math.max(w, h))));

async function copiesOf(desk, { kind, w, h, bytes }, words) {
  const sides = [w, h];
  const large = Math.max(w, h) > ZIP_SIDE;
  const zipKind = kind === "png" ? "png" : "jpeg";
  const ground = "#ffffff";
  const copies = [
    ...widths(w).map((wide) => ({ ...scaled(sides, wide), type: MIME.webp, quality: 0.82 })),
    { ...scaled(sides, within(sides, PRINT_SIDE)), type: MIME.jpeg, quality: 0.88, ground },
  ];
  const zipCopy = { ...scaled(sides, within(sides, ZIP_SIDE)), type: MIME[zipKind], quality: 0.92 };
  if (large) copies.push(zipKind === "jpeg" ? { ...zipCopy, ground } : zipCopy);
  await desk.give({ clean: beside(bytes) });
  const files = [];
  for (const { w: wide, h: high, ...made } of await desk.run("drawn", "clean", copies))
    files.push({ w: wide, h: high, bytes: await plain(await desk.take(made)) });
  const zip = large ? files.pop() : null;
  const print = files.pop();
  return { web: files, print, zip: zip && { ...zip, ext: ENDING[zipKind], bytes: await credited(zip.bytes, words) } };
}

// The file with its words, read a last time.
async function credited(bytes, words) {
  const out = withCredit(bytes, words);
  const fault = await fileFault(out);
  if (fault) throw new Error(`a clean picture holds ${fault}`);
  return out;
}

async function cleanPicture(desk, one, about) {
  const bytes = bytesOf(one);
  const file = await cleanFile(desk, bytes);
  if (file.fault) throw refusal(`${one.called} ${file.fault}`, { file: one.file, line: one.at });
  const { from, words } = wordsOf(bytes, about);
  const copies = await copiesOf(desk, file, words);
  const look = await desk.run("seen", "clean", about.grounds);
  await desk.give({});
  return {
    ...file, bytes: await credited(file.bytes, words), ext: ENDING[file.kind], label: LABEL[file.kind], from, ...copies, ...look,
  };
}

module.exports = { findFiles, cleanPicture, isDrawn, cleanFile, bytesOf, ENDING, LABEL, CUT };
