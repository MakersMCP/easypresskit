"use strict";

// The PDF Chrome wrote, read as far as the kit has to: how many pages of which size it has, the
// words on each, so that what a reader copies is held against what went in, and what it says
// about itself, which is taken out.
//
// The file is read as its own end says: the offset after "startxref" leads to the table of its
// objects, the trailer behind that names the first ones, and the table says where each begins.
// Nothing is ever searched for in it, as the words of a kit and its pictures could hold
// anything. One that is written another way, with its table packed or its objects in another
// form than Chrome gives them, is not read: withoutOrigin() leaves it as it is, pagesOf() gives
// null.

const zlib = require("node:zlib");

const ENTRY = 20; //        the bytes of one object in the table
const MOST = 64 * 1024; //  more than the longest dictionary Chrome writes here
const PAGE = 32 * 1024 * 1024; // more than what draws a page, unpacked

// ─── its objects ──────────────────────────────────────────────────────────

// { root, info: the numbers of these two, NaN where none is named, numbers(): those of all,
// textOf(number): the object as text, "" where it is not there, at(number): where it begins, or
// -1 }, or null.
function objectsOf(pdf) {
  const text = (from, length) => pdf.toString("latin1", from, from + length);
  const start = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text(Math.max(0, pdf.length - 64), 64));
  if (!start || !/^xref\s/.test(text(Number(start[1]), 5))) return null;
  // The table comes in runs of objects, each with its first number and its count before it.
  const runs = [];
  let end = Number(start[1]) + 5;
  for (let head; (head = /^(\d+) (\d+)\s/.exec(text(end, 32))); ) {
    const [first, count] = [Number(head[1]), Number(head[2])];
    runs.push({ first, count, from: end + head[0].length });
    end += head[0].length + count * ENTRY;
  }
  const [trailer] = /^trailer\s*<<[^]*?>>/.exec(text(end, 1024)) || [""];
  const named = (name) => Number((new RegExp(`/${name} (\\d+) 0 R\\b`).exec(trailer) || [])[1]);
  const at = (number) => {
    const run = runs.find(({ first, count }) => number >= first && number < first + count);
    const place = run && /^(\d{10}) \d{5} n/.exec(text(run.from + (number - run.first) * ENTRY, ENTRY));
    return place && text(Number(place[1]), 32).startsWith(`${number} 0 obj`) ? Number(place[1]) : -1;
  };
  const textOf = (number) => {
    const from = at(number);
    return from < 0 ? "" : text(from, MOST).split(/\bendobj\b/, 1)[0];
  };
  const most = Math.floor(pdf.length / ENTRY); // a table says how long it is, and no longer than the file
  const numbers = () => runs.flatMap(({ first, count }) => Array.from({ length: Math.min(count, most) }, (_, i) => first + i));
  return { root: named("Root"), info: named("Info"), numbers, at, textOf };
}

// ─── the words on its pages ───────────────────────────────────────────────

const REFERENCE = /(\d+) 0 R\b/g;
const all = (text, pattern) => [...text.matchAll(pattern)].map(([, value]) => Number(value));

// Its pages in their order, each { width, height, words } with its sides in points, or null.
// The words are as they are copied out, with a line break wherever a line or a piece of one
// begins anew, and in one form (NFKC), as fonts have several for a letter: a piece can begin
// inside a word, so who looks for words takes the spaces out of both sides first. Words that
// run from the right stand piece by piece in the order of the page, each piece as it is read;
// `turned` gives them as many programs copy them, which turn the letters of one sign round too.
function pagesOf(pdf, { turned = false } = {}) {
  const objects = objectsOf(pdf);
  if (!objects) return null;
  const file = { pdf, objects, fonts: new Map(), turned };
  const pages = [];
  const seen = new Set();
  const walk = (number) => {
    const text = seen.has(number) ? "" : objects.textOf(number);
    seen.add(number);
    const kids = /\/Kids\s*\[([^\]]*)\]/.exec(text);
    if (kids) return all(kids[1], REFERENCE).forEach(walk);
    const contents = /\/Type \/Page\b/.test(text) && /\/Contents (\d+) 0 R\b/.exec(text);
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(text);
    const drawing = contents && streamOf(pdf, objects, Number(contents[1]));
    if (!box || typeof drawing !== "string") return pages.push(null);
    const words = wordsIn(file, drawing, namesIn(text), 0).join("").normalize("NFKC");
    const lines = words.replace(/[^\S\n]+/g, " ").replace(/ ?\n[ \n]*/g, "\n");
    pages.push({ width: Number(box[1]), height: Number(box[2]), words: lines.trim() });
  };
  walk(Number((/\/Pages (\d+) 0 R\b/.exec(objects.textOf(objects.root)) || [])[1]));
  return pages.includes(null) ? null : pages;
}

// The fonts and the drawings that a page or a drawing names: { Font, XObject }, each a Map
// from a name to the number of its object.
function namesIn(text) {
  const named = (kind) => {
    const [, inside] = new RegExp(`/${kind} <<([^<>]*)>>`).exec(text) || [];
    return new Map([...(inside || "").matchAll(/\/(\S+) (\d+) 0 R\b/g)].map(([, name, number]) => [name, Number(number)]));
  };
  return { Font: named("Font"), XObject: named("XObject") };
}

// What a drawing does with words: a font is chosen, letters are set, a piece of the page (BDC,
// BMC) begins and ends, one with the words it stands for beside it (ActualText) or with its
// letters from last to first, a new place on the page is taken, and another drawing is put in.
const HEX = "<([\\da-fA-F\\s]*)>";
const PLAIN = "\\(((?:[^\\\\()]|\\\\[^])*)\\)";
const WORDS_OF = new RegExp(
  [
    "/(\\S+) [\\d.]+ Tf\\b",
    `${HEX}\\s*Tj`,
    "\\[((?:[^\\[\\]()]|\\((?:[^\\\\()]|\\\\[^])*\\))*)\\]\\s*TJ",
    `/Span\\s*<<\\s*/ActualText\\s*(?:${HEX}|${PLAIN})\\s*>>\\s*BDC`,
    "/(ReversedChars) BMC",
    "\\b(BMC|BDC|EMC|BT|Tm)\\b",
    "/(\\S+) Do\\b",
  ].join("|"),
  "g",
);
const DEEPEST = 4;
function wordsIn(file, drawing, names, depth) {
  const top = { words: [] };
  const open = [top];
  let font = null;
  const put = (words) => {
    // What stands for a piece's letters stands in their place.
    if (!open.some((piece) => piece.stands !== undefined)) open[open.length - 1].words.push(words);
  };
  const close = () => {
    if (open.length === 1) return;
    const piece = open.pop();
    if (piece.stands !== undefined) put(piece.stands);
    // One sign can stand for several letters, as a lam with its alef, and has them in their order.
    else if (piece.reversed) {
      const signs = piece.words.filter((word) => word !== "\n").reverse();
      put(signs.map((sign) => (file.turned ? [...sign].reverse().join("") : sign)).join(""));
    }
    else open[open.length - 1].words.push(...piece.words);
  };
  for (const [, chosen, letters, list, actual, text, reversed, mark, other] of drawing.matchAll(WORDS_OF)) {
    if (chosen) font = names.Font.has(chosen) ? fontOf(file, names.Font.get(chosen)) : null;
    else if (letters !== undefined) lettersOf(font, letters).forEach(put);
    else if (list !== undefined) for (const [, each] of list.matchAll(new RegExp(HEX, "g"))) lettersOf(font, each).forEach(put);
    else if (actual !== undefined) open.push({ words: [], stands: textIn(Buffer.from(actual.replace(/\s/g, ""), "hex")) });
    else if (text !== undefined) open.push({ words: [], stands: textIn(Buffer.from(plainOf(text), "latin1")) });
    else if (reversed) open.push({ words: [], reversed: true });
    else if (mark === "EMC") close();
    else if (mark === "BT") put("\n");
    else if (mark === "BMC" || mark === "BDC") open.push({ words: ["\n"] });
    else if (other && names.XObject.has(other) && depth < DEEPEST) {
      const number = names.XObject.get(other);
      const form = file.objects.textOf(number);
      const inside = /\/Subtype \/Form\b/.test(form) && streamOf(file.pdf, file.objects, number);
      if (inside) put(["\n", ...wordsIn(file, inside, namesIn(form), depth + 1)].join(""));
    }
  }
  while (open.length > 1) close();
  return top.words;
}

// A string of the file: two bytes a letter where it begins with their mark, else one.
const textIn = (bytes) => {
  const wide = bytes.length > 1 && bytes.length % 2 === 0 && bytes.readUInt16BE(0) === 0xfeff;
  return wide ? bytes.subarray(2).swap16().toString("utf16le") : bytes.toString("latin1");
};
const ESCAPED = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
const plainOf = (text) => {
  const letter = (_, octal, sign) => (octal ? String.fromCharCode(parseInt(octal, 8) & 255) : (ESCAPED[sign] ?? sign));
  return text.replace(/\\(?:([0-7]{1,3})|([^]))/g, letter);
};

// A font's letters: { size: the bytes of a code, letters: Map from a code to its words }, by
// the table that says what is copied out of it (ToUnicode), or null where it has none.
function fontOf({ pdf, objects, fonts }, number) {
  if (fonts.has(number)) return fonts.get(number);
  const [, table] = /\/ToUnicode (\d+) 0 R\b/.exec(objects.textOf(number)) || [];
  const text = table && streamOf(pdf, objects, Number(table));
  const font = text ? { size: (/begincodespacerange\s*<([\da-f]+)>/i.exec(text) || ["", "0000"])[1].length / 2, letters: new Map() } : null;
  fonts.set(number, font);
  if (!font) return null;
  const words = (hex) => Buffer.from(hex, "hex").swap16().toString("utf16le");
  for (const [part, kind, inside] of text.matchAll(/beginbf(char|range)([^]*?)endbf\1/g)) {
    if (!part) continue;
    const codes = inside.match(/[\da-f]+/gi) || [];
    if (kind === "char") for (let at = 0; at + 1 < codes.length; at += 2) font.letters.set(parseInt(codes[at], 16), words(codes[at + 1]));
    else for (let at = 0; at + 2 < codes.length; at += 3) addRange(font.letters, codes.slice(at, at + 3), words);
  }
  return font;
}

// A run of codes stands for a run of letters: the last two bytes of the words count on.
function addRange(letters, [first, last, stands], words) {
  const from = parseInt(first, 16);
  const to = Math.min(parseInt(last, 16), from + 0xffff);
  const start = parseInt(stands.slice(-4), 16);
  for (let code = from; code <= to; code++) {
    letters.set(code, words(stands.slice(0, -4) + (start + code - from).toString(16).padStart(4, "0")));
  }
}

// The words of a run of codes, one for each code. One the table lacks is the sign for a letter
// nobody knows, so that words which come out in pieces are seen.
function lettersOf(font, hex) {
  if (!font) return ["\ufffd"];
  const codes = hex.replace(/\s/g, "").match(new RegExp(`[\\da-f]{${font.size * 2}}`, "gi")) || [];
  return codes.map((code) => font.letters.get(parseInt(code, 16)) ?? "\ufffd");
}

// What an object's stream holds, unpacked, or null.
function streamOf(pdf, { at, textOf }, number) {
  const head = /^\d+ 0 obj\s*<<([^]*?)>>\s*stream\r?\n/.exec(textOf(number));
  const length = head && /\/Length (\d+)(?! \d+ R)/.exec(head[1]);
  if (!length || !/\/Filter \/FlateDecode\b/.test(head[1])) return null;
  const from = at(number) + head[0].length;
  try {
    return zlib.inflateSync(pdf.subarray(from, from + Number(length[1])), { maxOutputLength: PAGE }).toString("latin1");
  } catch {
    return null;
  }
}

// ─── what it says about itself ────────────────────────────────────────────

const GOES = new Set(["CreationDate", "ModDate", "Creator"]);

// The PDF without when it was made and by which browser on which system, changed in place: the
// same page gives the same file, whenever they are printed. What goes becomes spaces, as many
// as it had letters, so that every offset of the table stays true.
function withoutOrigin(pdf) {
  const objects = objectsOf(pdf);
  const facts = objects ? objects.textOf(objects.info) : "";
  const open = /^\d+ 0 obj\s*<</.exec(facts);
  if (!open) return pdf;
  const at = objects.at(objects.info);
  const entry = /\s*\/([^\s()<>[\]{}/%]+)\s*(?:\((?:[^\\()]|\\[^])*\)|<[\da-f\s]*>)/giy;
  const gone = [];
  let end = open[0].length;
  for (let one; (entry.lastIndex = end), (one = entry.exec(facts)); end = entry.lastIndex) {
    if (GOES.has(one[1])) gone.push([at + one.index, at + entry.lastIndex]);
  }
  if (!/^\s*>>/.test(facts.slice(end))) return pdf;
  for (const [from, to] of gone) pdf.fill(" ", from, to);
  return pdf;
}

module.exports = { objectsOf, streamOf, pagesOf, withoutOrigin };
