"use strict";

// A color profile written anew: the numbers a picture's colors are drawn by, and
// nobody's words. A profile made for one person's screen can carry that person's name,
// the day and the serial number of the screen, and one of any kind can carry bytes
// that no program reads. So nothing of it is copied but the tags of KEPT, each cut to
// what its kind holds, and the head is written with the few values that count.
//
// What cleanProfile() gives, given to it again, comes out the same: that is how a
// finished file is judged (tight.js, partFault).

// The tags a program draws a picture by. Those with a "D" (D2B0 and the like) are left
// out: every profile that has them has to have the A2B ones as well, for all programs
// that do not know them.
const KEPT = new Set([
  "rXYZ", "gXYZ", "bXYZ", "rTRC", "gTRC", "bTRC", "kTRC", "wtpt", "bkpt", "chad", "A2B0", "A2B1", "A2B2", "B2A0", "B2A1", "B2A2",
  "gamt", "lumi", "cicp",
]);
// Names of profiles that name nobody. Any other is written as "Color profile".
const KNOWN = [
  "sRGB IEC61966-2.1", "sRGB", "Display P3", "Adobe RGB (1998)", "ProPhoto RGB", "ITU-R BT.2020", "Rec. 2020", "Rec2020",
  "U.S. Web Coated (SWOP) v2", "Coated FOGRA39", "Coated FOGRA27", "ISO Coated v2", "PSO Coated v3",
];
const CLASSES = new Set(["scnr", "mntr", "prtr", "link", "spac"]);
const SPACES = new Set(["XYZ ", "Lab ", "Luv ", "YCbr", "Yxy ", "RGB ", "GRAY", "HSV ", "HLS ", "CMYK", "CMY "]);
// D50, the white every profile is written for.
const WHITE = Buffer.from("0000f6d6000100000000d32d", "hex");

// Far more than any profile holds: the largest of those tried, for print, has 187 KB.
const MOST = 16 * 1024 * 1024;
const MOST_TAGS = 100;

const latin = (bytes, from, to) => bytes.toString("latin1", from, to);
const isPrintable = (byte) => byte >= 0x20 && byte < 0x7f;

// Whether the bytes hold `count` printable letters in a row, as words do.
function saysWords(bytes, count = 24) {
  let run = 0;
  for (const byte of bytes) {
    run = isPrintable(byte) ? run + 1 : 0;
    if (run === count) return true;
  }
  return false;
}

// A curve goes up or down all the way. One that does neither and has letters in it is
// a text written as numbers.
function isCurve(numbers) {
  let up = true;
  let down = true;
  for (let at = 2; at + 1 < numbers.length; at += 2) {
    const step = numbers.readUInt16BE(at) - numbers.readUInt16BE(at - 2);
    if (step < 0) up = false;
    if (step > 0) down = false;
  }
  return up || down || !saysWords(numbers);
}

// How long the value of a kind is, with its first eight bytes, or null for one that is
// none of that kind. The four bytes behind the kind's name are of no use to anybody and
// become zero.
const LONG = {
  "XYZ ": () => 20,
  sf32: () => 44,
  cicp: () => 12,
  curv: (tag) => (tag.length < 12 ? null : 12 + 2 * tag.readUInt32BE(8)),
  para: (tag) => (tag.length < 12 || tag.readUInt16BE(8) > 4 ? null : 12 + 4 * [1, 3, 4, 5, 7][tag.readUInt16BE(8)]),
  // A table of colors, of numbers of one byte: a curve for each channel, the table, and
  // a curve for each channel that comes out.
  mft1(tag) {
    if (tag.length < 48) return null;
    const [into, out, grid] = tag.subarray(8, 11);
    return 48 + 256 * into + grid ** into * out + 256 * out;
  },
  mft2(tag) {
    if (tag.length < 52) return null;
    const [into, out, grid] = tag.subarray(8, 11);
    const [first, last] = [tag.readUInt16BE(48), tag.readUInt16BE(50)];
    return 52 + 2 * (first * into + grid ** into * out + last * out);
  },
};

// A curve inside a table, or null: its bytes, up to a multiple of four.
function curveAt(tag, at) {
  const kind = latin(tag, at, at + 4);
  if (kind !== "curv" && kind !== "para") return null;
  const curve = exactTag(tag.subarray(at));
  return curve && Buffer.concat([curve, Buffer.alloc(-curve.length & 3)]);
}

// A table of the newer kind (mAB and mBA): up to five pieces, each found by its place.
// They are laid behind each other anew, so that nothing can stand between them.
function exactTable(tag, kind) {
  const [into, out] = [tag[8], tag[9]];
  if (tag.length < 32 || into > 16 || out > 16) return null;
  const toLab = kind === "mAB ";
  const places = [12, 16, 20, 24, 28].map((at) => tag.readUInt32BE(at));
  const curves = (count) => (from) => {
    const pieces = [];
    let at = from;
    for (let n = 0; n < count; n++) {
      const curve = curveAt(tag, at);
      if (!curve) return null;
      pieces.push(curve);
      at += curve.length;
    }
    return Buffer.concat(pieces);
  };
  const matrix = (from) => (from + 48 > tag.length ? null : tag.subarray(from, from + 48));
  const colors = (from) => {
    if (from + 20 > tag.length || ![1, 2].includes(tag[from + 16])) return null;
    const grid = [...tag.subarray(from, from + into)];
    const long = grid.reduce((all, side) => all * side, out * tag[from + 16]);
    if (!(from + 20 + long <= tag.length)) return null;
    const head = Buffer.alloc(20);
    head.set(grid);
    head[16] = tag[from + 16];
    return Buffer.concat([head, tag.subarray(from + 20, from + 20 + long), Buffer.alloc(-long & 3)]);
  };
  const readers = [curves(toLab ? out : into), matrix, curves(toLab ? out : into), colors, curves(toLab ? into : out)];
  const head = Buffer.alloc(32);
  head.write(kind, 0, "latin1");
  head.set([into, out], 8);
  const pieces = [head];
  let end = 32;
  for (const [n, from] of places.entries()) {
    if (!from) continue;
    const piece = from < tag.length ? readers[n](from) : null;
    if (!piece) return null;
    head.writeUInt32BE(end, 12 + 4 * n);
    pieces.push(piece);
    end += piece.length;
  }
  return Buffer.concat(pieces);
}

// The value of a tag with nothing behind what its kind holds, or null for one that
// cannot be read.
function exactTag(tag) {
  const kind = latin(tag, 0, 4);
  if (kind === "mAB " || kind === "mBA ") return exactTable(tag, kind);
  const long = Object.hasOwn(LONG, kind) ? LONG[kind](tag) : null;
  // Written this way round, as a table of nothing by a very large one is no number.
  if (long === null || !(long <= tag.length)) return null;
  const exact = Buffer.from(tag.subarray(0, long));
  exact.fill(0, 4, 8);
  if (kind === "para") exact.fill(0, 10, 12);
  if (kind === "mft1" || kind === "mft2") exact[11] = 0;
  if (kind === "curv" && !isCurve(exact.subarray(12))) return null;
  return exact;
}

// The kit's own words for a profile, in the way its version writes them: `name`, and
// "none" for the copyright a profile has to have.
function wordsTag(words, version) {
  if (version >= 4) {
    const letters = Buffer.from(words, "utf16le").swap16();
    const head = Buffer.alloc(28);
    head.write("mluc", 0, "latin1");
    head.writeUInt32BE(1, 8);
    head.writeUInt32BE(12, 12);
    head.write("enUS", 16, "latin1");
    head.writeUInt32BE(letters.length, 20);
    head.writeUInt32BE(28, 24);
    return Buffer.concat([head, letters]);
  }
  if (words === "none") return Buffer.from("text\0\0\0\0none\0", "latin1");
  const tag = Buffer.alloc(12 + words.length + 1 + 78);
  tag.write("desc", 0, "latin1");
  tag.writeUInt32BE(words.length + 1, 8);
  tag.write(words, 12, "latin1");
  return tag;
}

function headOf(profile) {
  const [kind, space, connection] = [latin(profile, 12, 16), latin(profile, 16, 20), latin(profile, 20, 24)];
  if (!CLASSES.has(kind) || !SPACES.has(space) || !["XYZ ", "Lab "].includes(connection)) return null;
  const head = Buffer.alloc(128);
  head.set(profile.subarray(8, 10), 8);
  head.write(`${kind}${space}${connection}`, 12, "latin1");
  head.write("acsp", 36, "latin1");
  // How colors that have no place are to be drawn, 0 to 3.
  head[67] = profile[67] & 3;
  WHITE.copy(head, 68);
  return head;
}

// The tags put behind each other, one that is there twice, as the three curves of most
// profiles are, once.
function laidOut(head, tags) {
  const list = Buffer.alloc(4 + 12 * tags.length);
  list.writeUInt32BE(tags.length, 0);
  const placed = [];
  const pieces = [];
  let end = head.length + list.length;
  for (const [n, [name, value]] of tags.entries()) {
    let there = placed.find((one) => one.value.equals(value));
    if (!there) {
      there = { value, at: end };
      placed.push(there);
      pieces.push(value, Buffer.alloc(-value.length & 3));
      end += value.length + (-value.length & 3);
    }
    list.write(name, 4 + 12 * n, "latin1");
    list.writeUInt32BE(there.at, 8 + 12 * n);
    list.writeUInt32BE(value.length, 12 + 12 * n);
  }
  const profile = Buffer.concat([head, list, ...pieces]);
  profile.writeUInt32BE(profile.length, 0);
  return profile;
}

// The profile with what a picture is drawn by and nothing else, or null for one that
// cannot be read: its picture then goes without it, and the proof tells whether that
// changed a color.
function cleanProfile(profile) {
  if (profile.length < 132 || profile.length > MOST || latin(profile, 36, 40) !== "acsp") return null;
  const count = profile.readUInt32BE(128);
  if (count > MOST_TAGS || 132 + 12 * count > profile.length) return null;
  const head = headOf(profile);
  if (!head) return null;
  let name = "Color profile";
  const kept = [];
  const seen = new Set();
  for (let n = 0; n < count; n++) {
    const row = 132 + 12 * n;
    const tag = latin(profile, row, row + 4);
    const from = profile.readUInt32BE(row + 4);
    const to = from + profile.readUInt32BE(row + 8);
    if (to > profile.length) return null;
    const value = profile.subarray(from, to);
    // Words stand there with one byte a letter or with two.
    if (tag === "desc") name = KNOWN.find((one) => latin(value).replaceAll("\0", "").includes(one)) || name;
    if (!KEPT.has(tag) || seen.has(tag)) continue;
    seen.add(tag);
    const exact = exactTag(value);
    if (!exact) return null;
    kept.push([tag, exact]);
  }
  return laidOut(head, [["desc", wordsTag(name, head[8])], ["cprt", wordsTag("none", head[8])], ...kept]);
}

module.exports = { cleanProfile, isPrintable, saysWords };
