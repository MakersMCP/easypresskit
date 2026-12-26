"use strict";

// What the file of a picture is made of, read from its own bytes: its kind by its first
// ones, its parts with the place of each, its sides, its turn, and what it carries
// beside the picture, told by kind and never by its value. JPEG, PNG and WebP are read
// part by part; of HEIC and AVIF, which the kit takes from nobody, only what a check
// says of one on a page.
//
// Nothing here throws over a file: one that is cut short, or only the head of one, as
// the check asks a server for no more, gives what could be read and `whole: false`.
// What may stay in a clean file, and how it is written, is tight.js.

const zlib = require("node:zlib");

const latin = (bytes, from, to) => bytes.toString("latin1", from, to);

// The most parts a file is read to. A picture of 64 MB whose program writes it 4 KB at a
// time has 16,000, and one made of nothing but the smallest parts would have millions, each
// of them an object here. A file with more is read no further, and `crowded`.
const PARTS_MOST = 40_000;
const crowded = (parts, end) => ({ parts, end, whole: false, crowded: true });

// "jpeg", "png", "webp", "heic", "avif", "mp4" (any film of that family), or "".
function kindOf(bytes) {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length > 8 && bytes.readUInt32BE(0) === 0x89504e47) return "png";
  if (bytes.length <= 12) return "";
  if (latin(bytes, 0, 4) === "RIFF" && latin(bytes, 8, 12) === "WEBP") return "webp";
  if (latin(bytes, 4, 8) !== "ftyp") return "";
  const brand = latin(bytes, 8, 12);
  if (/^avi[fs]$/.test(brand)) return "avif";
  return /^(?:hei[csxm]|hevc|hevx|mif1|msf1)$/.test(brand) ? "heic" : "mp4";
}

// ─── what is held ─────────────────────────────────────────────────────────

// The kinds of things a file can carry beside its picture, in the order they are told.
const HELD = [
  "place", "camera", "serial number", "hour", "small copy", "maker's notes", "words", "editing data", "something behind the end",
];
const inOrder = (held) => HELD.filter((kind) => held.has(kind));

// The tags of an EXIF part that say something of somebody, with the kind each is of.
const TAGS = new Map([
  [0x010e, "words"], [0x010f, "camera"], [0x0110, "camera"], [0x0131, "camera"], [0x0132, "hour"], [0x013b, "words"],
  [0x013c, "camera"], [0x8298, "words"], [0x9003, "hour"], [0x9004, "hour"], [0x9010, "hour"], [0x9011, "hour"], [0x9012, "hour"],
  [0x927c, "maker's notes"], [0x9286, "words"], [0xa420, "serial number"], [0xa430, "words"], [0xa431, "serial number"],
  [0xa433, "camera"], [0xa434, "camera"], [0xa435, "serial number"], [0x9c9b, "words"], [0x9c9c, "words"], [0x9c9d, "words"],
  [0x9c9e, "words"], [0x9c9f, "words"],
]);
const TURN = 0x0112;
const EXIF_MORE = 0x8769;
const PLACE = 0x8825;
const COPY_AT = 0x0201;
const COPY_LONG = 0x0202;
const USER_COMMENT = 0x9286; // begins with eight bytes that name its letters
// How many bytes one value of each kind takes.
const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
const MOST_TAGS = 512;
// How much of a value is looked at to tell whether it says something, and how many EXIF
// parts of one file: programs write one, and each tag of it can point to the same megabytes.
const VALUE_MOST = 4096;
const EXIF_MOST = 8;

// Reads an EXIF part, which is a TIFF: { turn, held }, `turn` 1 to 8 as EXIF counts them
// and `held` a Set of the kinds above. A tag that is there and empty, as cameras write
// them, holds nothing, and a place whose numbers are all zero is none.
function exif(tiff) {
  const out = { turn: 1, held: new Set() };
  if (tiff.length < 8 || !/^(?:II|MM)$/.test(latin(tiff, 0, 2))) return out;
  const little = tiff[0] === 0x49;
  const u16 = (at) => (at + 2 <= tiff.length ? (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at)) : 0);
  const u32 = (at) => (at + 4 <= tiff.length ? (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at)) : 0);
  // The bytes of a tag's value: in the tag itself up to four of them, else where it says.
  const valueOf = (at) => {
    const long = (SIZE[u16(at + 2)] || 1) * u32(at + 4);
    const from = long > 4 ? u32(at + 8) : at + 8;
    return tiff.subarray(from, Math.min(from + Math.min(long, VALUE_MOST), tiff.length));
  };
  const says = (tag, value) => value.subarray(tag === USER_COMMENT ? 8 : 0).some((byte) => byte !== 0 && byte !== 0x20);
  // A place is written as fractions: the numbers above the line.
  const isSomewhere = (value) => value.some((byte, at) => byte !== 0 && at % 8 < 4);
  const seen = new Set();
  // One list of tags. Gives where the next one stands: the second is the small copy's.
  const read = (at, which) => {
    if (!at || at + 2 > tiff.length || seen.has(at)) return 0;
    seen.add(at);
    const count = Math.min(u16(at), MOST_TAGS);
    let copyAt = 0;
    let copyLong = 0;
    for (let n = 0; n < count; n++) {
      const entry = at + 2 + 12 * n;
      const tag = u16(entry);
      if (which === "place") {
        if ((tag === 2 || tag === 4) && isSomewhere(valueOf(entry))) out.held.add("place");
        continue;
      }
      if (tag === TURN && which === "first") out.turn = u16(entry + 8);
      else if (tag === EXIF_MORE) read(u32(entry + 8), "more");
      else if (tag === PLACE) read(u32(entry + 8), "place");
      else if (tag === COPY_AT) copyAt = u32(entry + 8);
      else if (tag === COPY_LONG) copyLong = u32(entry + 8);
      else if (TAGS.has(tag) && says(tag, valueOf(entry))) out.held.add(TAGS.get(tag));
    }
    if (copyAt && copyLong) out.held.add("small copy");
    return u32(at + 2 + 12 * count);
  };
  read(read(u32(4), "first"), "copy");
  if (out.turn < 1 || out.turn > 8) out.turn = 1;
  return out;
}

// One more EXIF part of a file, for what is known of that file.
function exifInto(out, tiff) {
  out.exifs = (out.exifs || 0) + 1;
  if (out.exifs > EXIF_MOST) return void out.held.add("editing data");
  const found = exif(tiff);
  out.turn = found.turn;
  found.held.forEach((kind) => out.held.add(kind));
}

// What an XMP part, a text in XML, holds beside the editing data it is: by the names a
// program writes there, each looked for with one walk, with a value that is not nothing.
const XMP_NAMES = [
  ["GPSLatitude", "place", /[1-9]/], ["SerialNumber", "serial number", /[0-9A-Za-z]/], ["tiff:Model", "camera", /[0-9A-Za-z]/],
  ["CreateDate", "hour", /[1-9]/],
];
function xmp(text) {
  const held = new Set(["editing data"]);
  for (const [name, kind, says] of XMP_NAMES) {
    for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + name.length)) {
      const value = /^\s{0,20}(?:=\s{0,20}["']|>)([^"'<]{0,40})/.exec(text.slice(at + name.length, at + name.length + 90));
      if (value && says.test(value[1])) held.add(kind);
    }
  }
  return held;
}

// ─── JPEG ─────────────────────────────────────────────────────────────────

const START_OF_SCAN = 0xda;
const END_OF_PICTURE = 0xd9;
const isRestart = (mark) => mark >= 0xd0 && mark <= 0xd7;
// The marks that begin a frame, and with it say its sides.
const isFrame = (mark) => mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark);

const APPS = [
  [0xe0, "JFIF\0", "JFIF"], [0xe0, "JFXX\0", "JFXX"], [0xe1, "Exif\0", "EXIF"], [0xe1, "http://ns.adobe.com/xap/1.0/\0", "XMP"],
  [0xe1, "http://ns.adobe.com/xmp/extension/\0", "XMP more"], [0xe2, "ICC_PROFILE\0", "ICC"], [0xe2, "MPF\0", "MPF"],
  [0xed, "Photoshop 3.0\0", "IPTC"], [0xee, "Adobe", "Adobe"],
];
function nameOfMark(mark, body) {
  if (mark === 0xfe) return "comment";
  if (mark < 0xe0 || mark > 0xef) return "";
  const app = APPS.find(([its, begins]) => its === mark && latin(body, 0, begins.length) === begins);
  return app ? app[2] : `APP${mark - 0xe0}`;
}

// The parts of a JPEG after its first two bytes: { mark, name, at, end, body }, `name`
// "" for one the picture is drawn by, and the bytes of the picture itself counted to
// the mark that begins them, behind `body`.
function jpegParts(bytes) {
  const parts = [];
  const cut = (at) => ({ parts, end: at, whole: false });
  let at = 2;
  while (at + 2 <= bytes.length) {
    if (parts.length === PARTS_MOST) return crowded(parts, at);
    if (bytes[at] !== 0xff) return cut(at);
    while (bytes[at + 1] === 0xff) at++;
    const mark = bytes[at + 1];
    if (mark === END_OF_PICTURE) {
      parts.push({ mark, name: "", at, end: at + 2, body: null });
      return { parts, end: at + 2, whole: true };
    }
    if (mark === 0x01 || isRestart(mark)) {
      parts.push({ mark, name: "", at, end: at + 2, body: null });
      at += 2;
      continue;
    }
    const long = at + 4 <= bytes.length ? bytes.readUInt16BE(at + 2) : 0;
    if (long < 2 || at + 2 + long > bytes.length) return cut(at);
    const body = bytes.subarray(at + 4, at + 2 + long);
    const end = mark === START_OF_SCAN ? endOfScan(bytes, at + 2 + long) : at + 2 + long;
    parts.push({ mark, name: nameOfMark(mark, body), at, end, body });
    if (end >= bytes.length) return cut(end);
    at = end;
  }
  return cut(at);
}
// Where the picture's own bytes end: at the next mark that is no restart.
function endOfScan(bytes, from) {
  for (let at = bytes.indexOf(0xff, from); at >= 0 && at + 1 < bytes.length; at = bytes.indexOf(0xff, at + 1)) {
    const next = bytes[at + 1];
    if (next !== 0 && next !== 0xff && !isRestart(next)) return at;
  }
  return bytes.length;
}

function readJpeg(bytes) {
  const { parts, end, whole, crowded: many } = jpegParts(bytes);
  const out = { w: 0, h: 0, turn: 1, animated: false, clear: false, lossless: false, whole, crowded: Boolean(many), held: new Set() };
  // How often a browser goes over the whole picture to draw it, for a pass with nothing in it too.
  out.scans = parts.filter(({ mark }) => mark === START_OF_SCAN).length;
  for (const { mark, name, body } of parts) {
    if (isFrame(mark) && body && body.length >= 5) [out.h, out.w] = [body.readUInt16BE(1), body.readUInt16BE(3)];
    if (name === "EXIF") {
      exifInto(out, body.subarray(6));
    } else if (name.startsWith("XMP")) xmp(latin(body)).forEach((kind) => out.held.add(kind));
    else if (name === "comment") out.held.add("words");
    else if (name === "MPF" || name === "JFXX" || (name === "JFIF" && body.length > 14)) out.held.add("small copy");
    else if (name && !["JFIF", "Adobe", "ICC"].includes(name)) out.held.add("editing data");
  }
  if (whole && end < bytes.length) out.held.add("something behind the end");
  return out;
}

// ─── PNG ──────────────────────────────────────────────────────────────────

// What a PNG is drawn by; every other part says something beside the picture.
const PNG_DRAWN = new Set([
  "IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "mDCV", "cLLI", "sBIT", "pHYs", "bKGD", "hIST",
  "acTL", "fcTL", "fdAT",
]);

// The parts of a PNG after its first eight bytes: { name, at, end, body }.
function pngParts(bytes) {
  const parts = [];
  let at = 8;
  while (at + 12 <= bytes.length) {
    if (parts.length === PARTS_MOST) return crowded(parts, at);
    const long = bytes.readUInt32BE(at);
    const end = at + 12 + long;
    if (end > bytes.length) break;
    const name = latin(bytes, at + 4, at + 8);
    parts.push({ name, at, end, body: bytes.subarray(at + 8, at + 8 + long) });
    at = end;
    if (name === "IEND") return { parts, end, whole: true };
  }
  return { parts, end: at, whole: false };
}

const XMP_KEY = "XML:com.adobe.xmp\0";
// The XMP in a text part of a PNG, which may be packed, or "".
function xmpOfPng(body) {
  if (latin(body, 0, XMP_KEY.length) !== XMP_KEY) return "";
  const packed = body[XMP_KEY.length] === 1;
  const text = body.indexOf(0, body.indexOf(0, XMP_KEY.length + 2) + 1) + 1;
  try {
    return latin(packed ? zlib.inflateSync(body.subarray(text), { maxOutputLength: 1 << 24 }) : body.subarray(text));
  } catch {
    return "";
  }
}

function readPng(bytes) {
  const { parts, end, whole, crowded: many } = pngParts(bytes);
  const has = (name) => parts.some((part) => part.name === name);
  const out = { w: 0, h: 0, turn: 1, animated: has("acTL"), lossless: true, whole, crowded: Boolean(many), held: new Set() };
  if (bytes.length >= 26 && latin(bytes, 12, 16) === "IHDR") [out.w, out.h] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  out.clear = bytes[25] === 4 || bytes[25] === 6 || has("tRNS");
  for (const { name, body } of parts) {
    if (PNG_DRAWN.has(name)) continue;
    if (name === "eXIf") {
      exifInto(out, body);
    } else if (name === "tIME") out.held.add("hour");
    else if (name === "iTXt" && latin(body, 0, XMP_KEY.length) === XMP_KEY) xmp(xmpOfPng(body)).forEach((kind) => out.held.add(kind));
    else out.held.add(/^(?:tEXt|zTXt|iTXt)$/.test(name) ? "words" : "editing data");
  }
  if (whole && end < bytes.length) out.held.add("something behind the end");
  return out;
}

// ─── WebP ─────────────────────────────────────────────────────────────────

const WEBP_DRAWN = new Set(["VP8X", "VP8 ", "VP8L", "ALPH", "ANIM", "ANMF", "ICCP"]);

// The parts of a WebP after its first twelve bytes: { name, at, end, body }.
function webpParts(bytes) {
  const parts = [];
  const stop = 8 + bytes.readUInt32LE(4);
  let at = 12;
  while (at + 8 <= Math.min(stop, bytes.length)) {
    if (parts.length === PARTS_MOST) return crowded(parts, at);
    const long = bytes.readUInt32LE(at + 4);
    if (at + 8 + long > bytes.length) return { parts, end: at, whole: false };
    const end = Math.min(at + 8 + long + (long & 1), bytes.length);
    parts.push({ name: latin(bytes, at, at + 4), at, end, body: bytes.subarray(at + 8, at + 8 + long) });
    at = end;
  }
  return { parts, end: at, whole: bytes.length >= stop };
}

function readWebp(bytes) {
  const { parts, end, whole, crowded: many } = webpParts(bytes);
  const part = (name) => parts.find((one) => one.name === name);
  const [animated, clear] = [Boolean(part("ANIM")), Boolean(part("ALPH"))];
  const out = { w: 0, h: 0, turn: 1, animated, clear, whole, crowded: Boolean(many), held: new Set() };
  out.lossless = Boolean(part("VP8L"));
  sidesOfWebp(bytes, out);
  for (const { name, body } of parts) {
    if (WEBP_DRAWN.has(name)) continue;
    if (name === "EXIF") {
      exifInto(out, latin(body, 0, 4) === "Exif" ? body.subarray(6) : body);
    } else if (name === "XMP ") xmp(latin(body)).forEach((kind) => out.held.add(kind));
    else out.held.add("editing data");
  }
  if (whole && end < bytes.length) out.held.add("something behind the end");
  return out;
}
// The sides stand in the first bytes of the first part, so the head of a file is enough.
function sidesOfWebp(bytes, out) {
  if (bytes.length < 30) return;
  const first = latin(bytes, 12, 16);
  if (first === "VP8X") {
    Object.assign(out, { w: 1 + bytes.readUIntLE(24, 3), h: 1 + bytes.readUIntLE(27, 3) });
    out.clear = out.clear || (bytes[20] & 0x10) !== 0;
  } else if (first === "VP8 ") Object.assign(out, { w: bytes.readUInt16LE(26) & 0x3fff, h: bytes.readUInt16LE(28) & 0x3fff });
  else if (first === "VP8L") {
    const packed = bytes.readUInt32LE(21);
    Object.assign(out, { w: 1 + (packed & 0x3fff), h: 1 + ((packed >>> 14) & 0x3fff), clear: (packed >>> 28 & 1) === 1 });
  }
}

// ─── HEIC and AVIF ────────────────────────────────────────────────────────

// The boxes between two places of a file, as far as they are all there.
function boxesIn(bytes, from, to) {
  const boxes = [];
  let at = from;
  while (at + 8 <= to && boxes.length < PARTS_MOST) {
    let long = bytes.readUInt32BE(at);
    let head = 8;
    if (long === 1 && at + 16 <= to) {
      long = Number(bytes.readBigUInt64BE(at + 8));
      head = 16;
    }
    if (long === 0) long = to - at;
    if (long < head || at + long > to) break;
    boxes.push({ name: latin(bytes, at + 4, at + 8), body: at + head, end: at + long });
    at += long;
  }
  return boxes;
}

// The items of a HEIF file that hold words of the camera or of a program: [{ name, at,
// long }], `at` the place of the first piece of each in the file.
function itemsIn(bytes, inside) {
  const names = new Map();
  const about = inside("iinf");
  const places = inside("iloc");
  if (!about || !places) return [];
  const first = about.body + (bytes[about.body] === 0 ? 6 : 8);
  for (const { body, end } of boxesIn(bytes, first, about.end)) {
    const wide = bytes[body] >= 3;
    const at = body + (wide ? 10 : 8);
    names.set(wide ? bytes.readUInt32BE(body + 4) : bytes.readUInt16BE(body + 4), latin(bytes, at, Math.min(at + 4, end)));
  }
  const version = bytes[places.body];
  const sizes = bytes.readUInt16BE(places.body + 4);
  const [offsetLong, lengthLong, baseLong, indexLong] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15, version ? sizes & 15 : 0];
  let at = places.body + 6;
  const number = (long) => {
    const value = long ? Number(BigInt(`0x${bytes.toString("hex", at, at + long) || "0"}`)) : 0;
    at += long;
    return value;
  };
  const count = number(version < 2 ? 2 : 4);
  const items = [];
  for (let n = 0; n < count && at < places.end; n++) {
    const id = number(version < 2 ? 2 : 4);
    const inData = version ? (number(2) & 15) === 1 : false;
    number(2);
    const base = number(baseLong);
    const pieces = number(2);
    if (!pieces) continue;
    number(indexLong);
    const start = number(offsetLong);
    const long = number(lengthLong);
    const data = inData && inside("idat");
    items.push({ name: names.get(id) || "", at: (data ? data.body : 0) + base + start, long });
    at += (pieces - 1) * (indexLong + offsetLong + lengthLong);
  }
  return items;
}

function readHeif(bytes) {
  const out = { w: 0, h: 0, turn: 1, animated: false, clear: false, lossless: false, whole: false, held: new Set() };
  const tops = boxesIn(bytes, 0, bytes.length);
  // The picture itself lies in a box of its own, and a file cut before it is not whole.
  out.whole = tops.some(({ name }) => name === "mdat") && tops.at(-1).end === bytes.length;
  const meta = tops.find(({ name }) => name === "meta");
  if (!meta) return out;
  const boxes = boxesIn(bytes, meta.body + 4, meta.end);
  const inside = (name) => boxes.find((box) => box.name === name);
  const list = inside("iprp") && boxesIn(bytes, inside("iprp").body, inside("iprp").end).find(({ name }) => name === "ipco");
  for (const { name, body } of list ? boxesIn(bytes, list.body, list.end) : []) {
    // A photo is put together of many pieces: its own sides are the largest.
    if (name === "ispe" && bytes.readUInt32BE(body + 4) * bytes.readUInt32BE(body + 8) > out.w * out.h)
      Object.assign(out, { w: bytes.readUInt32BE(body + 4), h: bytes.readUInt32BE(body + 8) });
    if (name === "irot") out.turn = [1, 8, 3, 6][bytes[body] & 3];
  }
  for (const { name, at, long } of itemsIn(bytes, inside)) {
    if (name === "mime") xmp(latin(bytes, at, at + long)).forEach((kind) => out.held.add(kind));
    if (name === "Exif" && at + 4 <= bytes.length)
      exif(bytes.subarray(at + 4 + bytes.readUInt32BE(at), at + long)).held.forEach((kind) => out.held.add(kind));
  }
  return out;
}

// ─── any of them ──────────────────────────────────────────────────────────

const READERS = { jpeg: readJpeg, png: readPng, webp: readWebp, heic: readHeif, avif: readHeif };

// What a picture's file says of itself:
//
//   kind       as kindOf() gives it
//   w, h       the sides as they are coded, 0 where the bytes given do not say them
//   turn       1 to 8, as EXIF counts them; `turned` says that w and h change places
//              where the picture is shown
//   clear      whether it can have clear pixels, by its head
//   lossless, animated
//   held       the kinds of HELD it carries, in that order
//   whole      whether the bytes given reach the end of the picture
//   crowded    whether it has more parts than were read
//
// null for a file that is none of the five kinds.
function read(bytes) {
  const kind = kindOf(bytes);
  if (!READERS[kind]) return null;
  let found;
  try {
    found = READERS[kind](bytes);
  } catch {
    // A number in it led out of the file.
    found = { w: 0, h: 0, turn: 1, animated: false, clear: false, lossless: false, whole: false, held: new Set() };
  }
  const { exifs, ...facts } = found;
  return { kind, crowded: false, ...facts, turned: found.turn > 4, held: inOrder(found.held) };
}

// The parts of a JPEG, PNG or WebP: { parts, end, whole, crowded }, `end` being where the last one
// that could be read ends.
const PARTS = { jpeg: jpegParts, png: pngParts, webp: webpParts };
const partsOf = (bytes) => PARTS[kindOf(bytes)](bytes);

// ─── written ──────────────────────────────────────────────────────────────

const CRC = Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
// The sum PNG and ZIP keep of their bytes; `before` is that of the bytes in front, so
// that a long file is summed in pieces.
function crc32(bytes, before = 0) {
  let sum = ~before;
  for (let at = 0; at < bytes.length; at++) sum = CRC[(sum ^ bytes[at]) & 255] ^ (sum >>> 8);
  return ~sum >>> 0;
}

// A TIFF of 26 bytes that holds a turn and nothing else.
function turnTiff(turn) {
  const tiff = Buffer.alloc(26);
  tiff.write("MM", 0, "latin1");
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(TURN, 10);
  tiff.writeUInt16BE(3, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(turn, 18);
  return tiff;
}
// One part of a JPEG, and one of a PNG.
function jpegPart(mark, body) {
  const head = Buffer.from([0xff, mark, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}
function pngPart(name, body) {
  const part = Buffer.alloc(12 + body.length);
  part.writeUInt32BE(body.length, 0);
  part.write(name, 4, "latin1");
  body.copy(part, 8);
  part.writeUInt32BE(crc32(part.subarray(4, 8 + body.length)), 8 + body.length);
  return part;
}
// The turn as the whole EXIF of a clean file: 36 bytes in a JPEG, 38 in a PNG.
const jpegTurn = (turn) => jpegPart(0xe1, Buffer.concat([Buffer.from("Exif\0\0", "latin1"), turnTiff(turn)]));
const pngTurn = (turn) => pngPart("eXIf", turnTiff(turn));

module.exports = { HELD, kindOf, read, partsOf, exif, isFrame, crc32, jpegPart, pngPart, jpegTurn, pngTurn };
