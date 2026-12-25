"use strict";

// What stands in the coded pictures and sounds of a film beside them: the settings a decoder
// begins with, in the tables, and the parts between two pictures. Cameras in cars and drones
// write the place of each picture there, and anybody can write anything into a part that no
// decoder reads. As elsewhere the parts that are read may stay, and the others become filling
// of the same length, which every decoder passes over.

const { saysWords } = require("./icc");

// A film that is refused, with the words for it.
class Fault extends Error {}
const BROKEN = "is cut short or broken; give the whole file";

// ─── the parts between the pictures ───────────────────────────────────────

// The remarks of x264 and x265, known by their number, name the program alone and stay, as do
// the light values of HDR.
const X264 = "dc45e9bde6d948b7962cd820d923eeef";
const X265 = "2ca2de09b51747dbbb55a4fe7fc2fc4e";
const LIGHT = "b5003c0001";

const AVC = {
  type: /^avc[1-4]$/,
  head: 1,
  kindOf: (first) => first & 31,
  // Pictures, their settings, and the two that belong to pictures of several layers.
  read: new Set([1, 2, 3, 4, 5, 7, 8, 13, 14, 15, 19, 20, 21]),
  // The marks of a new picture and of an end, and how long each is at most.
  marks: { 9: 2, 10: 1, 11: 1 },
  notes: new Set([6]),
  filling: (nal) => Buffer.concat([Buffer.from([12]), Buffer.alloc(nal.length - 1, 0xff)]),
};
const HEVC = {
  type: /^(?:hvc1|hev1|dvh1|dvhe)$/,
  head: 2,
  kindOf: (first) => (first >> 1) & 63,
  read: new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 16, 17, 18, 19, 20, 21, 32, 33, 34]),
  marks: { 35: 3, 36: 2, 37: 2 },
  notes: new Set([39, 40]),
  filling: (nal) => Buffer.concat([Buffer.from([38 << 1, nal[1]]), Buffer.alloc(nal.length - 2, 0xff)]),
};
// The two parts that Dolby Vision adds to a picture in HEVC.
const DOLBY = new Set([62, 63]);

function filled(nal, coding) {
  const bytes = coding.filling(nal);
  if (nal.length > coding.head) bytes[nal.length - 1] = 0x80;
  return bytes;
}

// Whether a part between two pictures may stay as it is.
function mayStay(nal, coding, isDolby) {
  if (nal.length < coding.head) return true;
  const kind = coding.kindOf(nal[0]);
  if (coding.read.has(kind)) return true;
  if (coding.notes.has(kind)) return !saysMore(nal.subarray(coding.head));
  if (Object.hasOwn(coding.marks, kind)) return nal.length <= coding.marks[kind];
  return Boolean(isDolby) && coding === HEVC && DOLBY.has(kind) && !saysWords(nal);
}

// The notes that say how a picture is to be shown, by their numbers: its time, where one can
// begin, how it lies, its colors and its light. All others tell a decoder nothing.
const VALUES = new Set([0, 1, 6, 45, 47, 129, 132, 137, 144, 147, 148, 149]);
const VALUE_MOST = 256;

// Whether one of the notes in such a part is anything but such a value, the light of HDR or
// the remark of x264 or x265, or is longer than what holds it.
function saysMore(part) {
  const notes = plainPart(part);
  let at = 0;
  const number = () => {
    let sum = 0;
    while (notes[at] === 255) sum += notes[at++];
    return sum + (notes[at++] || 0);
  };
  // The last byte only closes the part.
  while (at < notes.length - 1) {
    const [kind, size] = [number(), number()];
    const says = notes.toString("hex", at, at + 16);
    const value = notes.subarray(at, at + size);
    at += size;
    if (at >= notes.length) return true;
    if (kind === 5 && (says === X264 || says === X265)) continue;
    const isValue = VALUES.has(kind) || (kind === 4 && says.startsWith(LIGHT));
    if (!isValue || size > VALUE_MOST || saysWords(value)) return true;
  }
  return false;
}
// The bytes as they were meant: behind two of nothing a 3 is put in where a small one follows.
function plainPart(part) {
  const bytes = [];
  let zeros = 0;
  for (const byte of part) {
    const spare = zeros >= 2 && byte === 3;
    if (!spare) bytes.push(byte);
    zeros = byte === 0 ? zeros + 1 : 0;
  }
  return Buffer.from(bytes);
}

const lookAtParts = (coding) => (read, from, to, { long, isDolby }) => {
  const patches = [];
  for (let at = from; at + long + 1 <= to; ) {
    const head = read(at, at + long + 1);
    const [begins, end] = [at + long, at + long + head.readUIntBE(0, long)];
    if (end > to) throw new Fault(BROKEN);
    if (end > begins && !coding.read.has(coding.kindOf(head[long]))) {
      const nal = read(begins, end);
      const bytes = mayStay(nal, coding, isDolby) ? nal : filled(nal, coding);
      if (!bytes.equals(nal)) patches.push({ at: begins, bytes });
    }
    at = end;
  }
  return patches;
};

// ─── the same in AV1 ──────────────────────────────────────────────────────

// A number of seven bits a byte, as [number, where it ends], or null.
function smallNumber(bytes, at) {
  let number = 0;
  for (let k = 0; k < 8; k++) {
    if (at + k >= bytes.length) return null;
    number += (bytes[at + k] & 127) * 128 ** k;
    if (bytes[at + k] < 128) return [number, at + k + 1];
  }
  return null;
}
const FILLING = 15;
const NOTE = 5;
const PICTURES = new Set([1, 2, 3, 4, 6, 7]);
// Light, the screen's light, and layers, each no longer than this. A fourth kind is anybody's.
const isValue = (kind, body) => ([1, 2, 3].includes(kind) ? body.length <= 32 : kind === 4 && body.toString("hex", 1, 6) === LIGHT);

function lookAtUnits(read, from, to) {
  const patches = [];
  for (let at = from; at < to; ) {
    const head = read(at, Math.min(at + 10, to));
    const begins = head[0] & 4 ? 2 : 1;
    const size = head[0] & 2 ? smallNumber(head, begins) : [to - at - begins, begins];
    if (!size) throw new Fault(BROKEN);
    const [body, end] = [at + size[1], at + size[1] + size[0]];
    if (end > to || end <= at) throw new Fault(BROKEN);
    const kind = (head[0] >> 3) & 15;
    if (!PICTURES.has(kind) && end > body) {
      const unit = read(at, end);
      const says = unit.subarray(body - at);
      if (!(kind === NOTE && isValue(says[0], says) && !saysWords(says))) {
        const bytes = Buffer.concat([Buffer.from([(FILLING << 3) | (head[0] & 7)]), unit.subarray(1, body - at), Buffer.alloc(end - body)]);
        bytes[bytes.length - 1] = 0x80;
        if (!bytes.equals(unit)) patches.push({ at, bytes });
      }
    }
    at = end;
  }
  return patches;
}

// The function that looks at one picture of a kind of coding, or null for one without such parts.
function lookerOf(type) {
  const coding = [AVC, HEVC].find((one) => one.type.test(type));
  if (coding) return lookAtParts(coding);
  return type === "av01" ? lookAtUnits : null;
}

// ─── the settings a decoder begins with ───────────────────────────────────

// How long at most a box of settings is that holds a few numbers and nothing else.
const LONGEST = {
  pasp: 8, clap: 32, fiel: 2, gama: 4, mdcv: 24, clli: 4, SmDm: 28, CoLL: 8, btrt: 12, dvcC: 24, dvvC: 24, srat: 8, frma: 4, mp4a: 4,
  dac3: 3, dec3: 64, dOps: 269, vpcC: 12, chnl: 128, chan: 1300, alac: 52,
};

// Clears what no decoder reads in the settings `body`, a box of `type`: whether there was some.
function cleanSettings(type, body) {
  const before = Buffer.from(body);
  if (Object.hasOwn(LONGEST, type)) body.fill(0, Math.min(LONGEST[type], body.length));
  else if (type === "avcC") avcSettings(body);
  else if (type === "hvcC") hevcSettings(body, 22);
  else if (type === "lhvC") hevcSettings(body, 5);
  else if (type === "av1C") av1Settings(body);
  else if (type === "dfLa") flacSettings(body);
  else if (type === "esds") descriptors(body, 4, body.length, 0);
  return !before.equals(body);
}

// One coded part of the settings with its length of two bytes before it: where it ends.
function settingAt(body, at, coding) {
  if (at + 2 > body.length) throw new Fault(BROKEN);
  const [begins, end] = [at + 2, at + 2 + body.readUInt16BE(at)];
  if (end > body.length) throw new Fault(BROKEN);
  const nal = body.subarray(begins, end);
  if (nal.length && !mayStay(nal, coding, false)) filled(Buffer.from(nal), coding).copy(body, begins);
  return end;
}
function avcSettings(body) {
  if (body.length < 6) throw new Fault(BROKEN);
  let at = 5;
  const parts = (count) => {
    for (let n = 0; n < count; n++) at = settingAt(body, at, AVC);
  };
  parts(body[at++] & 31);
  if (at < body.length) parts(body[at++]);
  // Three values and more settings, in the forms of the coding that have them.
  if (at + 4 <= body.length && ![66, 77, 88].includes(body[1])) {
    at += 3;
    parts(body[at++]);
  }
  body.fill(0, at);
}
function av1Settings(body) {
  const read = (from, to) => Buffer.from(body.subarray(from, to));
  for (const { at, bytes } of lookAtUnits(read, 4, body.length)) bytes.copy(body, at);
}
function hevcSettings(body, countAt) {
  if (body.length <= countAt) throw new Fault(BROKEN);
  let at = countAt + 1;
  for (let list = 0; list < body[countAt]; list++) {
    if (at + 3 > body.length) throw new Fault(BROKEN);
    const count = body.readUInt16BE(at + 1);
    at += 3;
    for (let n = 0; n < count; n++) at = settingAt(body, at, HEVC);
  }
  body.fill(0, at);
}

// FLAC's blocks: the first holds the numbers, and any other can hold a title, a picture or a name.
function flacSettings(body) {
  for (let at = 4; at < body.length; ) {
    if (at + 4 > body.length) return void body.fill(0, at);
    const [kind, end] = [body[at] & 127, at + 4 + body.readUIntBE(at + 1, 3)];
    if (end > body.length) throw new Fault(BROKEN);
    if (kind) {
      body[at] = (body[at] & 128) | 1;
      body.fill(0, at + 4, end);
    }
    at = end;
  }
}

// The settings of sound in MP4: parts in parts, each with a number for its kind and its length.
const STREAM = 3;
const DECODER = 4;
const DECODER_OWN = 5;
const LAST = 6;
function descriptors(body, from, to, deep) {
  if (deep > 3) throw new Fault(BROKEN);
  for (let at = from; at < to; ) {
    const kind = body[at];
    let [begins, long] = [at + 1, 0];
    for (let more = true, n = 0; more && n < 4 && begins < to; n++) {
      long = long * 128 + (body[begins] & 127);
      more = body[begins++] > 127;
    }
    const end = begins + long;
    if (!kind || end > to) return void body.fill(0, at, to);
    if (kind === STREAM) descriptors(body, streamHead(body, begins, end), end, deep + 1);
    else if (kind === DECODER) descriptors(body, Math.min(begins + 13, end), end, deep + 1);
    else if (kind === LAST) body.fill(0, Math.min(begins + 1, end), end);
    else if (kind !== DECODER_OWN || saysWords(body.subarray(begins, end), 8)) body.fill(0, begins, end);
    at = end;
  }
}
// Behind the head of a stream, whose address, where it has one, is cleared.
function streamHead(body, begins, end) {
  const flags = body[begins + 2] || 0;
  let at = begins + 3 + (flags & 0x80 ? 2 : 0);
  if (flags & 0x40) {
    const long = body[at] || 0;
    body.fill(0, Math.min(at + 1, end), Math.min(at + 1 + long, end));
    at += 1 + long;
  }
  return Math.min(at + (flags & 0x20 ? 2 : 0), end);
}

module.exports = { Fault, BROKEN, cleanSettings, lookerOf, AVC, HEVC };
