"use strict";

// Pictures made byte by byte for the tests, the smallest a browser draws, with whatever
// a camera or a program can put beside the picture: nothing here was taken from a file
// of anybody's.

const zlib = require("node:zlib");
const path = require("node:path");
const { LIB } = require("./helpers");
const { jpegPart, pngPart } = require(path.join(LIB, "meta"));

const latin = (text) => Buffer.from(text, "latin1");
const u16 = (value) => Buffer.from([value >> 8, value & 255]);
const u32 = (value) => Buffer.from([value >>> 24, (value >> 16) & 255, (value >> 8) & 255, value & 255]);

// ─── EXIF ─────────────────────────────────────────────────────────────────

const KIND = { byte: 1, text: 2, short: 3, long: 4, fraction: 5, bytes: 7 };
const LONG = { byte: 1, text: 1, short: 2, long: 4, fraction: 8, bytes: 1 };

// An EXIF part, a TIFF. Each list holds tags as [number, kind, value]: a text, a list of
// numbers, or for "fraction" a list of [above, below]. `first` are the picture's own,
// `more` the camera's, `place` where it was taken, `copy` those of the small copy.
function exif({ first = [], more = null, place = null, copy = null, little = false } = {}) {
  const chunks = [];
  let end = 8;
  const number = (value, bytes) => {
    const out = Buffer.alloc(bytes);
    if (little) out.writeUIntLE(value, 0, bytes);
    else out.writeUIntBE(value, 0, bytes);
    return out;
  };
  const valueOf = (kind, value) => {
    if (typeof value === "string") return latin(value);
    if (kind === "fraction") return Buffer.concat(value.flat().map((each) => number(each, 4)));
    return Buffer.concat([value].flat().map((each) => number(each, LONG[kind])));
  };
  // Puts bytes behind all that is there and gives their place.
  const put = (bytes) => {
    const at = end;
    chunks.push(bytes, Buffer.alloc(bytes.length & 1));
    end += bytes.length + (bytes.length & 1);
    return at;
  };
  const list = (tags, next = 0) => {
    const rows = tags.map(([tag, kind, value]) => {
      const bytes = valueOf(kind, value);
      const count = bytes.length / LONG[kind];
      const held = bytes.length <= 4 ? Buffer.concat([bytes, Buffer.alloc(4 - bytes.length)]) : number(put(bytes), 4);
      return Buffer.concat([number(tag, 2), number(KIND[kind], 2), number(count, 4), held]);
    });
    return put(Buffer.concat([number(tags.length, 2), ...rows, number(next, 4)]));
  };
  const all = [...first];
  if (more) all.push([0x8769, "long", list(more)]);
  if (place) all.push([0x8825, "long", list(place)]);
  const at = list(all, copy ? list(copy) : 0);
  return Buffer.concat([latin(little ? "II" : "MM"), number(42, 2), number(at, 4), ...chunks]);
}
// 52 degrees north, 5 east, and the same tags with noughts, as a phone writes them where
// it does not know the place.
const somewhere = (n = 52, e = 5) => [
  [1, "text", "N\0"],
  [
    2,
    "fraction",
    [
      [n, 1],
      [n && 5, 1],
      [0, 100],
    ],
  ],
  [3, "text", "E\0"],
  [
    4,
    "fraction",
    [
      [e, 1],
      [0, 1],
      [0, 100],
    ],
  ],
];
const CAMERA = [
  [0x010f, "text", "Acme\0"],
  [0x0110, "text", "Box 2\0"],
  [0x0132, "text", "2027:02:01 10:00:00\0"],
];

const xmp = (inside) =>
  `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF ` +
  `xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description ` +
  `${inside}/></rdf:RDF></x:xmpmeta>`;

// ─── JPEG ─────────────────────────────────────────────────────────────────

// Of 8 by 8 points, all of one grey: one table, two codes, one byte of picture. `lines`
// is what the head says of its height, `before` parts put in front, `behind` what stands
// after its end.
function jpeg({ before = [], behind = "", lines = 8, coded = Buffer.from([0x3f]), more = [] } = {}) {
  const table = (kind) => Buffer.concat([Buffer.from([kind, 1]), Buffer.alloc(15), Buffer.from([0])]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    ...before,
    jpegPart(0xdb, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 1)])),
    ...more,
    jpegPart(0xc0, Buffer.concat([Buffer.from([8]), u16(lines), u16(8), Buffer.from([1, 1, 0x11, 0])])),
    jpegPart(0xc4, table(0x00)),
    jpegPart(0xc4, table(0x10)),
    jpegPart(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    coded,
    Buffer.from([0xff, 0xd9]),
    latin(behind),
  ]);
}
// A picture of one grey, `side` points wide and high, drawn in `scans` passes: one that has it all
// and others that hold nothing but the word that they do.
function passes(scans, side = 64) {
  const blocks = Math.ceil(side / 8) ** 2;
  const table = (kind, sign) => Buffer.concat([Buffer.from([kind, 1]), Buffer.alloc(15), Buffer.from([sign])]);
  // "So many blocks have nothing", 14 bits of the number behind a 0, for 16,384 to 32,767 of them.
  let bits = "";
  for (let left = blocks; left > 0; left -= 32_767) bits += `0${(Math.min(Math.max(left, 16_384), 32_767) - 16_384).toString(2).padStart(14, "0")}`;
  const nothing = Buffer.from((bits.match(/.{1,8}/g) || []).map((each) => parseInt(each.padEnd(8, "1"), 2)));
  const coded = Buffer.from([...nothing].flatMap((byte) => (byte === 0xff ? [byte, 0] : [byte])));
  const empty = Buffer.concat([jpegPart(0xda, Buffer.from([1, 1, 0, 1, 63, 0])), coded]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]), jpegPart(0xdb, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 1)])),
    jpegPart(0xc2, Buffer.concat([Buffer.from([8]), u16(side), u16(side), Buffer.from([1, 1, 0x11, 0])])),
    jpegPart(0xc4, table(0x00, 0)), jpegPart(0xc4, table(0x10, 0xe0)),
    jpegPart(0xda, Buffer.from([1, 1, 0, 0, 0, 0])), Buffer.alloc(Math.ceil(blocks / 8)),
    ...Array.from({ length: scans - 1 }, () => empty), Buffer.from([0xff, 0xd9]),
  ]);
}
const JFIF = jpegPart(0xe0, Buffer.concat([latin("JFIF\0"), Buffer.from([1, 1, 0, 0, 1, 0, 1, 0, 0])]));
const app1 = (tiff) => jpegPart(0xe1, Buffer.concat([latin("Exif\0\0"), tiff]));
const xmpPart = (text) => jpegPart(0xe1, latin(`http://ns.adobe.com/xap/1.0/\0${text}`));

// ─── PNG ──────────────────────────────────────────────────────────────────

const SIGN = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// One of `w` by `h` points in one color, [r, g, b] or with a fourth for how clear it is.
// `of` gives the color of each point by its place instead.
function png({ w = 8, h = 8, color = [40, 90, 60], of = () => color, before = [], after = [], behind = "" } = {}) {
  const line = (y) => Buffer.from([0, ...Array.from({ length: w }, (_, x) => of(x, y)).flat()]);
  const packed = zlib.deflateSync(Buffer.concat(Array.from({ length: h }, (_, y) => line(y))));
  const head = Buffer.concat([u32(w), u32(h), Buffer.from([8, color.length === 4 ? 6 : 2, 0, 0, 0])]);
  return Buffer.concat([
    SIGN,
    pngPart("IHDR", head),
    ...before,
    pngPart("IDAT", packed),
    ...after,
    pngPart("IEND", Buffer.alloc(0)),
    latin(behind),
  ]);
}

// ─── WebP ─────────────────────────────────────────────────────────────────

const riffPart = (name, body) => {
  const head = Buffer.alloc(8);
  head.write(name, 0, "latin1");
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body, Buffer.alloc(body.length & 1)]);
};
// The pictures of one point that browsers are asked with whether they draw WebP: the
// first packed with loss, the second without and with a clear point.
const LOSSY = Buffer.from("MAEAnQEqAQABAA7A/iWkAANwAAAAAA==", "base64");
const LOSSLESS = Buffer.from("LwAAABAHEBERiIj+BwA=", "base64");
function webp({ body = riffPart("VP8 ", LOSSY), w = 1, h = 1, flags = null, more = [], behind = "" } = {}) {
  const head = Buffer.alloc(10);
  head[0] = flags || 0;
  head.writeUIntLE(w - 1, 4, 3);
  head.writeUIntLE(h - 1, 7, 3);
  const parts = Buffer.concat([...(flags === null ? [] : [riffPart("VP8X", head)]), body, ...more]);
  const riff = Buffer.alloc(12);
  riff.write("RIFF", 0, "latin1");
  riff.writeUInt32LE(4 + parts.length, 4);
  riff.write("WEBP", 8, "latin1");
  return Buffer.concat([riff, parts, latin(behind)]);
}
const lossless = (options) => webp({ body: riffPart("VP8L", LOSSLESS), ...options });

// ─── HEIC ─────────────────────────────────────────────────────────────────

const box = (name, ...bodies) => {
  const body = Buffer.concat(bodies);
  return Buffer.concat([u32(8 + body.length), latin(name), body]);
};
// The head of a phone's photo with its EXIF, and no picture in it: enough for what the
// check reads of one.
function heic({ w = 4032, h = 3024, tiff = exif(), turned = 0 } = {}) {
  const words = Buffer.concat([u32(6), latin("Exif\0\0"), tiff]);
  const item = box("infe", Buffer.from([2, 0, 0, 0]), u16(1), u16(0), latin("Exif"), Buffer.from([0]));
  const sizes = box(
    "ipco",
    box("ispe", u32(0), u32(512), u32(512)),
    box("ispe", u32(0), u32(w), u32(h)),
    box("irot", Buffer.from([turned])),
  );
  const metaOf = (at) =>
    box(
      "meta",
      u32(0),
      box("iinf", u32(0), u16(1), item),
      box("iprp", sizes),
      box("iloc", u32(0), Buffer.from([0x44, 0]), u16(1), u16(1), u16(0), u16(1), u32(at), u32(words.length)),
    );
  const ftyp = box("ftyp", latin("heic"), u32(0), latin("mif1heic"));
  const at = ftyp.length + metaOf(0).length + 8;
  return Buffer.concat([ftyp, metaOf(at), box("mdat", words)]);
}

module.exports = {
  passes,
  latin,
  u16,
  u32,
  exif,
  somewhere,
  CAMERA,
  xmp,
  jpeg,
  JFIF,
  app1,
  xmpPart,
  png,
  webp,
  lossless,
  riffPart,
  heic,
  jpegPart,
  pngPart,
};
