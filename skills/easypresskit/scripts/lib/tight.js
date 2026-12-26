"use strict";

// The file of a picture written anew from the parts a picture is drawn by, each with
// exactly the bytes its kind has: a list of what may stay, and nothing else does. The
// coded picture itself goes on byte for byte. A file that cannot be written so is not
// mended here: cleanParts() throws, and pictures.js draws the picture anew.
//
// The same table judges a finished file. partFault() says of one part whether it may
// stand in a file that goes out, fileFault() of a whole file, its order, what stands
// between and behind its parts, and what its packed bytes come to.

const zlib = require("node:zlib");
const { cleanProfile, isPrintable, saysWords } = require("./icc");
const { creditFault } = require("./credit");
const { kindOf, read, partsOf, isFrame, jpegPart, pngPart, jpegTurn, pngTurn } = require("./meta");

const latin = (bytes, from, to) => bytes.toString("latin1", from, to);
const cannot = (words) => {
  throw new Error(words);
};

// So many printable letters in a row inside the coded picture are taken for words.
// Shorter ones, and packed ones, are not found.
const WORDS = 24;
// A flat picture and a straight gradient are coded in the same few bytes again and again,
// which are letters often: "C@-C@-C@-". One in five gradients from top to bottom had such
// a row. So this many of the letters have to be others than those one turn before them,
// however long a turn is taken to be: a sentence of 24 has 22 or more.
const OTHERS = 16;
// A long row is looked at once more so many letters on, as words can follow a gradient.
const STEP = 8;

function comesAgain(coded, from) {
  for (let turn = 1; turn < OTHERS; turn++) {
    let others = turn;
    for (let at = from + turn; at < from + WORDS; at++) if (coded[at] !== coded[at - turn]) others++;
    if (others < OTHERS) return true;
  }
  return false;
}

function codesWords(coded) {
  let run = 0;
  for (let at = 0; at < coded.length; at++) {
    run = isPrintable(coded[at]) ? run + 1 : 0;
    if (run >= WORDS && (run - WORDS) % STEP === 0 && !comesAgain(coded, at + 1 - WORDS)) return true;
  }
  return false;
}

// ─── JPEG ─────────────────────────────────────────────────────────────────

const HUFFMAN = 0xc4;
const NUMBERS = 0xdb;
const RESTART = 0xdd;
const SCAN = 0xda;
const END = 0xd9;
// Those a browser draws: baseline, extended and progressive.
const DRAWN = new Set([0xc0, 0xc1, 0xc2]);

const JFIF_LONG = 14;
const ADOBE_LONG = 12;
// What a part of JFIF says of the density, without the small copy that can follow it.
const jfif = (body) => jpegPart(0xe0, Buffer.concat([body.subarray(0, 12), Buffer.alloc(2)]));
// Of Adobe's part only the last byte counts: how the colors were mixed.
const adobe = (body) => jpegPart(0xee, Buffer.concat([Buffer.from("Adobe\0\x64\0\0\0\0", "latin1"), body.subarray(11, 12)]));

// The tables in a part of them: [{ key, bytes }], `key` being the number and the class
// that a color names one by. null where the part is not made of whole tables.
function tablesIn(mark, body) {
  const tables = [];
  for (let at = 0; at < body.length; ) {
    let long = 1;
    if (mark === NUMBERS) long += 64 * (1 + (body[at] >> 4));
    else if (at + 17 <= body.length) long += 16 + body.subarray(at + 1, at + 17).reduce((all, count) => all + count, 0);
    else return null;
    if (at + long > body.length) return null;
    tables.push({ key: `${mark}:${body[at] & (mark === NUMBERS ? 15 : 0x1f)}`, bytes: body.subarray(at, at + long) });
    at += long;
  }
  return tables;
}

// The tables one scan is drawn by, of the colors in it.
function namedBy(scan, colors, progressive) {
  const count = scan[0];
  if (scan.length !== 4 + 2 * count) cannot("a scan of another length than its colors give it");
  const [from, before] = [scan[1 + 2 * count], scan[3 + 2 * count] >> 4];
  const names = [];
  for (let n = 0; n < count; n++) {
    const tables = scan[2 + 2 * n];
    if (!colors.has(scan[1 + 2 * n])) cannot("a scan of a color that is not there");
    names.push(`${NUMBERS}:${colors.get(scan[1 + 2 * n])}`);
    // A progressive picture comes in scans of its evenness, which need one table and
    // no more once they only add to one before, and scans of its detail.
    if (!progressive || (from === 0 && before === 0)) names.push(`${HUFFMAN}:${tables >> 4}`);
    if (!progressive || from > 0) names.push(`${HUFFMAN}:${16 + (tables & 15)}`);
  }
  return names;
}

function frameOf(parts) {
  const frames = parts.filter(({ mark }) => isFrame(mark));
  const [{ mark, body } = {}] = frames;
  if (frames.length !== 1 || !DRAWN.has(mark) || body.length !== 6 + 3 * body[5]) cannot("a frame that no browser draws");
  const colors = new Map(Array.from({ length: body[5] }, (_, n) => [body[6 + 3 * n], body[8 + 3 * n]]));
  return { colors, progressive: mark === 0xc2 };
}

// The parts a JPEG is drawn by, in their order. A table that no scan uses before its
// number is given to another one goes, as it can hold anything: so does a count of
// restarts that another one follows.
function drawnParts(bytes, parts) {
  const { colors, progressive } = frameOf(parts);
  const kept = [];
  const open = new Map();
  for (const { mark, body, at, end } of parts) {
    if (mark === NUMBERS || mark === HUFFMAN) {
      const tables = tablesIn(mark, body);
      if (!tables) cannot("a table of another length than it says");
      const part = { mark, tables: tables.map((table) => ({ ...table, used: false })) };
      for (const table of part.tables) open.set(table.key, table);
      kept.push(part);
    } else if (mark === RESTART) {
      if (body.length !== 2) cannot("a count of restarts of another length than it has");
      const part = { bytes: jpegPart(mark, body), used: false };
      open.set(RESTART, part);
      kept.push(part);
    } else if (mark === SCAN) {
      for (const name of [...namedBy(body, colors, progressive), RESTART]) if (open.has(name)) open.get(name).used = true;
      const coded = bytes.subarray(at + 4 + body.length, end);
      if (codesWords(coded)) cannot("words in the coded picture");
      kept.push({ bytes: bytes.subarray(at, end), used: true });
    } else if (isFrame(mark)) kept.push({ bytes: jpegPart(mark, body), used: true });
  }
  return kept.flatMap((part) => {
    if (!part.tables) return part.used ? [part.bytes] : [];
    const used = part.tables.filter((table) => table.used).map((table) => table.bytes);
    return used.length ? [jpegPart(part.mark, Buffer.concat(used))] : [];
  });
}

// A profile longer than one part takes comes in several, each with its number and how
// many there are.
const PROFILE = "ICC_PROFILE\0";
const PROFILE_MOST = 65519;
function profileParts(parts) {
  const given = parts.filter(({ name }) => name === "ICC").sort((a, b) => a.body[12] - b.body[12]);
  const profile = cleanProfile(Buffer.concat(given.map(({ body }) => body.subarray(14))));
  if (!profile) return [];
  const count = Math.ceil(profile.length / PROFILE_MOST);
  return Array.from({ length: count }, (_, n) =>
    jpegPart(0xe2, Buffer.concat([
      Buffer.from(PROFILE, "latin1"), Buffer.from([n + 1, count]), profile.subarray(n * PROFILE_MOST, (n + 1) * PROFILE_MOST),
    ])));
}

function cleanJpeg(bytes) {
  const { parts, whole } = partsOf(bytes);
  if (!whole) cannot("a picture that is cut short");
  const { turn } = read(bytes);
  const first = (name) => parts.find((part) => part.name === name);
  const [head, mixed] = [first("JFIF"), first("Adobe")];
  if ((head && head.body.length < JFIF_LONG) || (mixed && mixed.body.length < ADOBE_LONG)) cannot("a part that is cut short");
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    ...(head ? [jfif(head.body)] : []),
    ...(turn > 1 ? [jpegTurn(turn)] : []),
    ...profileParts(parts),
    ...(mixed ? [adobe(mixed.body)] : []),
    ...drawnParts(bytes, parts),
    Buffer.from([0xff, END]),
  ]);
}

// Two files made of a clean JPEG to look below its last line, where the lines its head
// names end and more of the picture can be coded. `taller` has a head that names one row
// of blocks and 64 lines more, and from `from` to `to` those stand that belong to no
// line of the picture. `empty` is 64 by 64 points with nothing coded: its color is what
// a reader puts where nothing comes. Of the first block behind the last one, `block`, a
// reader makes what it finds in the bits that fill up the last byte.
function belowLast(bytes) {
  const { parts } = partsOf(bytes);
  const plain = parts.filter(({ name }) => name !== "EXIF");
  const frame = parts.find(({ mark }) => isFrame(mark));
  const lines = frame.body.readUInt16BE(1);
  const shares = Array.from({ length: frame.body[5] }, (_, n) => frame.body[7 + 3 * n]);
  const rows = 8 * Math.max(...shares.map((share) => share & 15));
  const wide = 8 * Math.max(...shares.map((share) => share >> 4));
  const to = lines + 64 + rows;
  const withSides = (across, high, keep) => {
    const pieces = keep.map((part) => {
      const end = part.mark === SCAN && across ? part.at + 4 + part.body.length : part.end;
      if (part !== frame) return bytes.subarray(part.at, end);
      const body = Buffer.from(part.body);
      body.writeUInt16BE(high, 1);
      if (across) body.writeUInt16BE(across, 3);
      return jpegPart(part.mark, body);
    });
    return Buffer.concat([Buffer.from([0xff, 0xd8]), ...pieces, Buffer.from([0xff, END])]);
  };
  const scan = plain.findIndex(({ mark }) => mark === SCAN);
  return {
    taller: withSides(0, to, plain.filter(({ mark }) => mark !== END)),
    empty: withSides(64, 64, plain.slice(0, scan + 1)),
    from: Math.ceil(lines / rows) * rows + 4,
    to,
    block: [wide, rows - 4],
  };
}

// ─── PNG ──────────────────────────────────────────────────────────────────

// How long each part is that is no picture, palette or profile, and how many printable
// letters in a row say that one holds words and no numbers: none of those tried, the
// chromaticities of ten profiles among them, has more than three.
const LONG = { gAMA: 4, cHRM: 32, sRGB: 1, cICP: 4, mDCV: 24, cLLI: 8, pHYs: 9 };
const LETTERS = 6;
// The numbers of one point, by the kind of color in a PNG's head.
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
// What sBIT says for each kind of color.
const DEPTHS = { 0: 1, 2: 3, 3: 3, 4: 2, 6: 4 };
const PALETTE = 3;

// The most a packed profile may come to.
const PROFILE_UNPACKED = 16 * 1024 * 1024;
const PROFILE_NAME = "icc\0\0";

function profileInPng(body) {
  const name = body.indexOf(0);
  if (name < 0) return null;
  try {
    return cleanProfile(zlib.inflateSync(body.subarray(name + 2), { maxOutputLength: PROFILE_UNPACKED }));
  } catch {
    return null;
  }
}
const profilePart = (profile) => pngPart("iCCP", Buffer.concat([Buffer.from(PROFILE_NAME, "latin1"), zlib.deflateSync(profile)]));

function headOfPng(bytes) {
  const [w, h, depth, color, packed, filter, laced] = [
    bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[24], bytes[25], bytes[26], bytes[27], bytes[28],
  ];
  const known = Object.hasOwn(CHANNELS, color) && [1, 2, 4, 8, 16].includes(depth) && !packed && !filter && laced < 2;
  if (bytes.readUInt32BE(8) !== 13 || !known) cannot("a head that no browser reads");
  return { w, h, depth, color, laced: laced === 1, bits: depth * CHANNELS[color] };
}

// How a part of a PNG stands in the clean file, or null where it goes. The palette and
// the picture itself are put in by their own.
function keptOfPng({ name, body }, head) {
  if (name === "iCCP") {
    const profile = profileInPng(body);
    return profile && profilePart(profile);
  }
  if (name === "sBIT") return body.length === DEPTHS[head.color] && body.every((bits) => bits <= 16) ? pngPart(name, body) : null;
  if (!Object.hasOwn(LONG, name) || body.length !== LONG[name] || saysWords(body, LETTERS)) return null;
  return pngPart(name, body);
}

const isPalette = (body, { depth }) => body.length % 3 === 0 && body.length > 0 && body.length <= 3 * 2 ** depth;

function cleanPng(bytes) {
  const { parts, whole } = partsOf(bytes);
  if (!whole) cannot("a picture that is cut short");
  const head = headOfPng(bytes);
  const { turn } = read(bytes);
  // The parts that say what a color is have to stand before the palette.
  const before = new Map();
  for (const part of parts) {
    const kept = before.has(part.name) ? null : keptOfPng(part, head);
    if (kept) before.set(part.name, kept);
  }
  const palette = parts.find(({ name }) => name === "PLTE");
  if (head.color === PALETTE && !(palette && isPalette(palette.body, head))) cannot("a palette of another length than its colors take");
  const clear = parts.find(({ name }) => name === "tRNS");
  // Only of a palette can it be told here whether a clear color is used; the points of
  // the others are looked at where they are drawn.
  if (clear && head.color !== PALETTE) cannot("a color that is made clear");
  const coded = Buffer.concat(parts.filter(({ name }) => name === "IDAT").map(({ body }) => body));
  return Buffer.concat([
    bytes.subarray(0, 8),
    pngPart("IHDR", parts[0].body),
    ...(turn > 1 ? [pngTurn(turn)] : []),
    ...before.values(),
    ...(head.color === PALETTE ? [pngPart("PLTE", palette.body)] : []),
    ...(clear && clear.body.some((share) => share < 255) ? [pngPart("tRNS", clear.body)] : []),
    pngPart("IDAT", coded),
    pngPart("IEND", Buffer.alloc(0)),
  ]);
}

// The seven passes of a PNG that comes in rough first: where each begins and its steps.
const PASSES = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];
// The pictures a PNG's lines come in, each { long, lines }: one, or a pass each.
function passesOf({ w, h, bits, laced }) {
  const sides = laced ? PASSES.map(([x, y, right, down]) => [Math.ceil((w - x) / right), Math.ceil((h - y) / down)]) : [[w, h]];
  return sides
    .filter(([wide, high]) => wide > 0 && high > 0)
    .map(([wide, high]) => ({ long: 1 + Math.ceil((wide * bits) / 8), lines: high, wide }));
}

// Unpacks a PNG's picture piece by piece, and holds none of it but one line: how many
// bytes it comes to and how many of the packed ones that took, and `each(line, before,
// wide)` for every line where that is asked for. It stops once there is more than `most`.
async function unpacked(coded, passes, each) {
  const most = passes.reduce((all, { long, lines }) => all + long * lines, 0);
  const inflate = zlib.createInflate();
  const lines = each ? lineReader(passes, each) : () => {};
  let long = 0;
  inflate.end(coded);
  try {
    for await (const piece of inflate) {
      long += piece.length;
      if (long > most) return { long, most, used: coded.length };
      lines(piece);
    }
  } catch {
    return { long: -1, most, used: 0 };
  }
  return { long, most, used: inflate.bytesWritten };
}

// Puts pieces together to lines, and takes the filter off each, for the points of a
// palette, where a point is one byte or less.
function lineReader(passes, each) {
  const rest = passes.flatMap(({ long, lines, wide }) => (lines ? [{ long, wide, left: lines }] : []));
  let line = null;
  let before = null;
  let filled = 0;
  return (piece) => {
    for (let at = 0; at < piece.length && rest.length; ) {
      const [pass] = rest;
      if (!line) line = Buffer.alloc(pass.long);
      if (!before) before = Buffer.alloc(pass.long);
      const took = piece.copy(line, filled, at);
      at += took;
      filled += took;
      if (filled < pass.long) return;
      unfiltered(line, before);
      each(line, pass.wide);
      [line, before, filled] = [before, line, 0];
      if (--pass.left === 0) {
        rest.shift();
        [line, before] = [null, null];
      }
    }
  };
}
function unfiltered(line, before) {
  const [filter] = line;
  for (let at = 1; filter && at < line.length; at++) {
    const left = at > 1 ? line[at - 1] : 0;
    const up = before[at];
    if (filter === 1) line[at] += left;
    else if (filter === 2) line[at] += up;
    else if (filter === 3) line[at] += (left + up) >> 1;
    else line[at] += nearestOf(left, up, at > 1 ? before[at - 1] : 0);
  }
}
function nearestOf(left, up, corner) {
  const guess = left + up - corner;
  const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
  if (a <= b && a <= c) return left;
  return b <= c ? up : corner;
}

// Which colors of its palette a PNG draws.
function colorsUsed(depth) {
  const used = new Set();
  const mask = 2 ** depth - 1;
  const look = (line, wide) => {
    for (let x = 0; x < wide; x++) {
      const bit = x * depth;
      used.add((line[1 + (bit >> 3)] >> (8 - depth - (bit & 7))) & mask);
    }
  };
  return { used, look };
}

const holdsMore = (parts, used) =>
  parts.find(({ name }) => name === "PLTE").body.some((value, at) => value > 0 && !used.has(Math.floor(at / 3)));

// A PNG's picture unpacked once: "" or what is wrong with it, and of one with a palette
// the parts of it that nothing is drawn by.
async function lookInto(bytes) {
  const { parts } = partsOf(bytes);
  const head = headOfPng(bytes);
  const coded = Buffer.concat(parts.filter(({ name }) => name === "IDAT").map(({ body }) => body));
  const colors = head.color === PALETTE ? colorsUsed(head.depth) : null;
  const { long, most, used } = await unpacked(coded, passesOf(head), colors && colors.look);
  let fault = "";
  if (long < 0) fault = "a picture that cannot be unpacked";
  else if (long !== most) fault = `a picture that unpacks to ${long < most ? "less" : "more"} than its sides call for`;
  else if (used !== coded.length) fault = "something behind the packed picture";
  else if (colors && holdsMore(parts, colors.used)) fault = "a color that nothing is drawn by";
  return { fault, colors: colors && colors.used, coded, used, parts, right: long === most };
}

// The clean file of a PNG once more, with nothing behind its packed picture and every
// color of its palette that no point has made black: a palette can hold 700 letters.
async function withoutRest(bytes) {
  const { fault, colors, coded, used, parts, right } = await lookInto(bytes);
  if (!right) cannot(fault);
  const spare = (body, step) => Buffer.from(body.map((value, at) => (colors.has(Math.floor(at / step)) ? value : 0)));
  const shares = parts.find(({ name }) => name === "tRNS");
  if (colors && shares && shares.body.some((share, at) => share < 255 && colors.has(at))) cannot("a color that is made clear");
  const pieces = parts.map(({ name, body, at, end }) => {
    if (name === "tRNS") return Buffer.alloc(0);
    if (name === "PLTE") return pngPart(name, spare(body, 3));
    return name === "IDAT" ? pngPart(name, coded.subarray(0, used)) : bytes.subarray(at, end);
  });
  return Buffer.concat([bytes.subarray(0, 8), ...pieces]);
}

// ─── both ─────────────────────────────────────────────────────────────────

// The picture's file from the parts that may stay, or it throws. What a part can hide in
// packed bytes is told by unpacking them, which wholeParts() does beside this.
function cleanParts(bytes) {
  const kind = kindOf(bytes);
  if (kind === "jpeg") return cleanJpeg(bytes);
  if (kind === "png") return cleanPng(bytes);
  // The colors under clear pixels stay in a WebP, and it does not say where its picture
  // ends, so nobody can tell by its parts what it holds.
  return cannot("a kind of picture whose parts do not tell all it holds");
}

// A WebP that Chrome drew holds its picture and a profile of Chrome's, whose words name
// its maker: the same as the kit's own way of writing one, for one of anybody else.
function plainWebp(bytes) {
  const { parts, whole } = partsOf(bytes);
  if (!whole) cannot("a picture that is cut short");
  const pieces = parts.map(({ name, body, at, end }) => {
    if (name !== "ICCP") return bytes.subarray(at, end);
    const profile = cleanProfile(body);
    if (!profile) return cannot("a profile that cannot be read");
    const head = Buffer.from("ICCP\0\0\0\0", "latin1");
    head.writeUInt32LE(profile.length, 4);
    return Buffer.concat([head, profile, Buffer.alloc(profile.length & 1)]);
  });
  const out = Buffer.concat([bytes.subarray(0, 12), ...pieces]);
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}

async function wholeParts(bytes) {
  const clean = cleanParts(bytes);
  return kindOf(bytes) === "png" ? withoutRest(clean) : clean;
}

// ─── read again ───────────────────────────────────────────────────────────

const same = (part, bytes) => (part.equals(bytes) ? "" : "more than the picture needs");

function jpegFault({ mark, name, body }) {
  if (mark === END) return "";
  if (!body) return "a mark that no picture needs";
  if (name === "JFIF") return body.length < JFIF_LONG ? "a part that is cut short" : same(jfif(body).subarray(4), body);
  if (name === "Adobe") return body.length < ADOBE_LONG ? "a part that is cut short" : same(adobe(body).subarray(4), body);
  if (name === "EXIF") return turnFault(body, (turn) => jpegTurn(turn).subarray(4));
  // Its pieces are put together by fileFault().
  if (name === "ICC") return body.length > 14 ? "" : "a profile that is cut short";
  if (name) return "a part that no picture needs";
  if (mark === NUMBERS || mark === HUFFMAN) return tablesIn(mark, body) ? "" : "a table of another length than it says";
  if (mark === RESTART) return body.length === 2 ? "" : "a count of restarts of another length than it has";
  if (mark === SCAN) return body.length === 4 + 2 * body[0] ? "" : "a scan of another length than its colors give it";
  if (DRAWN.has(mark)) return body.length === 6 + 3 * body[5] ? "" : "a frame of another length than its colors give it";
  return "a part that no picture needs";
}
// Whether an EXIF part is one of the eight the kit writes.
const turnFault = (body, written) =>
  [2, 3, 4, 5, 6, 7, 8].some((turn) => written(turn).subarray(0, body.length).equals(body)) ? "" : "more than how the picture is turned";

function pngFault({ name, body }) {
  if (name === "IHDR") return body.length === 13 ? "" : "a head of another length than it has";
  if (name === "IDAT") return "";
  if (name === "IEND") return body.length === 0 ? "" : "something in its last part";
  if (name === "PLTE") return body.length % 3 === 0 && body.length <= 768 ? "" : "a palette of another length than its colors take";
  if (name === "sBIT") return body.length <= 4 ? "" : "a part of another length than it has";
  if (name === "eXIf") return turnFault(body, (turn) => pngTurn(turn).subarray(8, -4));
  if (name === "iCCP") {
    const profile = profileInPng(body);
    return profile ? same(profilePart(profile).subarray(8, -4), body) : "a profile that cannot be read";
  }
  if (!Object.hasOwn(LONG, name)) return "a part that no picture needs";
  return body.length === LONG[name] && !saysWords(body, LETTERS) ? "" : "a part of another length than it has";
}

// Of the WebP files the kit draws. What is coded in one is Chrome's own.
function webpFault({ name, body }) {
  if (["VP8 ", "VP8L", "ALPH"].includes(name)) return "";
  if (name === "VP8X") return body.length === 10 ? "" : "a head of another length than it has";
  if (name !== "ICCP") return "a part that no picture needs";
  const profile = cleanProfile(body);
  return profile ? same(profile, body) : "a profile that cannot be read";
}

const JUDGES = { jpeg: jpegFault, png: pngFault, webp: webpFault };

// Whether a part, as meta.js partsOf() gives it, may stand in a picture that goes out:
// "", or what is wrong with it. The credit the kit writes may.
function partFault(kind, part) {
  const words = creditFault(kind, part);
  if (words !== null) return words;
  return Object.hasOwn(JUDGES, kind) ? JUDGES[kind](part) : "a kind of picture the kit does not write";
}

// A whole file read again: "", or what in it is more than the picture and its credit.
// Each part by itself, then that they stand behind each other with nothing between or
// behind, that none is there for nothing, and what the packed ones come to.
async function fileFault(bytes) {
  const kind = kindOf(bytes);
  if (!Object.hasOwn(JUDGES, kind)) return "a kind of picture the kit does not write";
  const { parts, end, whole } = partsOf(bytes);
  if (!whole) return "a picture that is cut short";
  if (parts.at(-1).end !== bytes.length || end !== bytes.length) return "something behind its end";
  for (const part of parts) {
    const fault = partFault(kind, part);
    if (fault) return fault;
  }
  if (kind === "webp") return "";
  const credits = new Set(["XMP", "IPTC", "iTXt"]);
  const pieces = parts.filter(({ name }) => !credits.has(name)).map(({ at, end: to }) => bytes.subarray(at, to));
  const plain = Buffer.concat([bytes.subarray(0, kind === "png" ? 8 : 2), ...pieces]);
  try {
    if (!cleanParts(plain).equals(plain)) return "more than the picture needs";
  } catch (err) {
    return err.message;
  }
  return kind === "png" ? (await lookInto(bytes)).fault : "";
}

module.exports = { cleanParts, wholeParts, plainWebp, belowLast, partFault, fileFault };
