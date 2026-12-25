"use strict";

// Cleans a film without coding it anew. An MP4 or MOV is a tree of boxes, each with its
// length and a name of four letters; the pictures stand in one of them, and a table says
// where each begins. So what says where, when and with what it was filmed is written over
// with nothing where it stands, and no picture moves.
//
// By a list of what may stay, as the other files are: a box the list does not name is made
// an empty one, and of those it names nothing stays that is not read by a player. What no
// table points to goes too, and so do the notes a camera writes between the pictures.
//
// A film can hold 200 MB, and none of it is held but its tables: what is written over is
// a list of patches, and the clean film is the user's file read through them.

const fs = require("node:fs");
const { refusal, note } = require("./faults");
const { fileFault, wholeParts } = require("./tight");
const { count } = require("./text");
const { cleanProfile } = require("./icc");
const { Fault, BROKEN, cleanSettings, lookerOf } = require("./filmcoding");
const { readInThread } = require("./worker");

const MB = 1048576;
// All tables of a film of 200 MB take 5 MB in the longest one that was tried.
const TABLES_MOST = 48 * MB;
// How long a film may take to its first picture or to the next one of five, and to them all.
// One of 200 MB plays here in some seconds, and took more than 20 to one on a computer with
// much else to do.
const PLAY_MS = 60_000;
const WATCHED_MS = 240_000;
const SPARE_SECONDS = 0.5;
const HOSTS_MOST = 25 * MB;
// A film of 200 MB is read in a second or two; one that takes this long was made to.
const READ_MS = 60_000;
const PICTURES_MOST = 2_200_000;
// Boxes stand in each other six deep in a real film, and a long one has some hundreds.
const DEEPEST = 16;
const BOXES_MOST = 100_000;

const ANEW = "export it once more as MP4 from a video program";
const PIECES = `is written in pieces, as a recorder does; ${ANEW}`;

const HOLDERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf"]);
// What a film can do without and what says nothing: taken out, and no word about it.
const SPARE = new Set(["iods", "tref", "tapt", "load", "sdtp", "subs", "saiz", "saio", "pnot"]);
// How long each box may be, as [bytes before its rows, bytes of a row]; the number of
// rows stands before them.
const TABLES = {
  stts: [8, 8], ctts: [8, 8], stss: [8, 4], stps: [8, 4], stsc: [8, 12], stco: [8, 4], co64: [8, 8],
  vmhd: [12, 0], smhd: [8, 0], nmhd: [4, 0], cslg: [24, 0],
};
// The parts of one kind of picture or sound that a player reads.
const CODING = new Set([
  "avcC", "hvcC", "lhvC", "av1C", "vpcC", "esds", "dOps", "dfLa", "dac3", "dec3", "alac", "chan", "chnl", "wave", "frma", "mp4a", "srat",
  "colr", "pasp", "clap", "fiel", "gama", "mdcv", "clli", "SmDm", "CoLL", "btrt", "dvcC", "dvvC", "\0\0\0\0",
]);
// The names a film can say it is readable as. A maker's own, as a camera has, is none of them.
const BRANDS = new Set([
  "isom", "iso2", "iso3", "iso4", "iso5", "iso6", "iso7", "iso8", "iso9", "mp41", "mp42", "avc1", "hvc1", "hev1", "av01", "M4V ", "qt  ",
  "dash", "msdh", "cmfc", "cmf2", "3gp4", "3gp5", "3gp6",
]);

// ─── the file ─────────────────────────────────────────────────────────────

function readFile(handle, from, to) {
  const bytes = Buffer.alloc(to - from);
  for (let at = 0; at < bytes.length; ) {
    const got = fs.readSync(handle, bytes, at, bytes.length - at, from + at);
    if (!got) throw new Fault(BROKEN);
    at += got;
  }
  return bytes;
}

// The bytes `from` to `to` of a clean film: the user's file, with its patches over it.
function readClean({ from: path, patches }, from, to) {
  const handle = fs.openSync(path, "r");
  try {
    return patched(handle, patches, from, to);
  } finally {
    fs.closeSync(handle);
  }
}
function patched(handle, patches, from, to) {
  const bytes = readFile(handle, from, to);
  for (const { at, bytes: over } of overlapping(patches, from, to)) {
    const [begin, end] = [Math.max(at, from), Math.min(at + over.length, to)];
    over.copy(bytes, begin - from, begin - at, end - at);
  }
  return bytes;
}

// Patches stand in the order of the file and never over each other.
function overlapping(patches, from, to) {
  let [low, high] = [0, patches.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (patches[middle].at + patches[middle].bytes.length <= from) low = middle + 1;
    else high = middle;
  }
  const found = [];
  for (let k = low; k < patches.length && patches[k].at < to; k++) found.push(patches[k]);
  return found;
}

// ─── boxes ────────────────────────────────────────────────────────────────

// The boxes between two places: { type, at, body, end }. `left` counts down those a film may
// still have, over all of it.
function boxesOf(read, from, to, left) {
  const boxes = [];
  for (let at = from; at < to; ) {
    if (--left.boxes < 0) throw new Fault(BROKEN);
    if (to - at < 8) throw new Fault(BROKEN);
    const head = read(at, Math.min(at + 16, to));
    const type = head.toString("latin1", 4, 8);
    let [size, begins] = [head.readUInt32BE(0), 8];
    if (size === 1 && head.length === 16) [size, begins] = [Number(head.readBigUInt64BE(8)), 16];
    else if (size === 0) size = to - at;
    if (size < begins || at + size > to) throw new Fault(BROKEN);
    if (type === "moof") throw new Fault(PIECES);
    boxes.push({ type, at, body: at + begins, end: at + size });
    at += size;
  }
  return boxes;
}

// ─── the tables ───────────────────────────────────────────────────────────

// The tables of a film, held in memory at the place they have in it, and what is found
// in them: { held, tracks }. All changes are made in `bytes`.
class Tables {
  constructor(bytes, at, left) {
    Object.assign(this, { bytes, at, left, held: new Set(), tracks: [] });
  }

  // Zeros over a part, and what that part was.
  clear(from, to, was) {
    const part = this.bytes.subarray(from, to);
    if (was && part.some(Boolean)) this.held.add(was);
    part.fill(0);
  }
  empty(box, was) {
    this.clear(box.body, box.end, was);
    this.bytes.write("free", box.at + 4, "latin1");
  }
  boxes(from, to) {
    return boxesOf((a, b) => this.bytes.subarray(a, b), from, to, this.left);
  }

  walk(from, to, track, deep = 0) {
    if (deep > DEEPEST) throw new Fault(BROKEN);
    for (const box of this.boxes(from, to)) {
      const { type, body, end } = box;
      if (type === "mvex") throw new Fault(PIECES);
      if (type === "trak") this.walk(body, end, this.track(), deep + 1);
      else if (HOLDERS.has(type)) this.walk(body, end, track, deep + 1);
      else this.part(box, track);
    }
  }
  track() {
    const track = { kind: "", chunks: [], rows: [], sizes: null, scale: 1, length: 0, edits: null, sheet: null };
    this.tracks.push(track);
    return track;
  }

  part(box, track) {
    const { type, body, end } = box;
    if (type === "mvhd" || type === "tkhd" || type === "mdhd") return this.head(box, track);
    if (type === "hdlr") return this.handler(box, track);
    if (type === "elst") return this.edits(box, track);
    if (type === "stsz") return this.sizes(box, track);
    if (type === "stsd") return this.kinds(box, track);
    if (type === "dref") return this.sources(box);
    if (type === "udta" || type === "meta") return this.empty(box, this.saidBy(box));
    if (/^(?:free|skip|wide)$/.test(type)) return this.empty(box, "editing data");
    if (SPARE.has(type)) return this.empty(box, "");
    if (type === "sgpd" || type === "sbgp") return this.groups(box);
    if (!Object.hasOwn(TABLES, type)) return this.empty(box, "editing data");
    const [before, row] = TABLES[type];
    const rows = row ? this.number(box, 4) : 0;
    this.within(box, before + rows * row);
    if (track) this.places(type, track, body, rows);
    return undefined;
  }

  // A number of four bytes in a box, and the end of what a box may hold: the rest is nothing
  // a player reads.
  number({ body, end }, at) {
    if (body + at + 4 > end) throw new Fault(BROKEN);
    return this.bytes.readUInt32BE(body + at);
  }
  within({ body, end }, length) {
    if (body + length > end) throw new Fault(BROKEN);
    this.clear(body + length, end, "editing data");
  }

  // The heads of the film, of a track and of what it holds: two hours in each, and room
  // that means nothing.
  head(box, track) {
    const { type, body } = box;
    const long = this.number(box, 0) >>> 24 === 1;
    const length = { mvhd: 100, tkhd: 84, mdhd: 24 }[type] + (long ? 12 : 0);
    const after = body + (long ? 20 : 12);
    this.within(box, length);
    this.clear(body + 4, after, "hour");
    if (type === "mdhd") return void Object.assign(track || {}, { scale: this.bytes.readUInt32BE(after) });
    if (type === "mvhd") {
      this.scale = this.bytes.readUInt32BE(after);
      this.clear(body + length - 74, body + length - 64, "editing data");
      return this.clear(body + length - 28, body + length - 4, "editing data");
    }
    if (track) track.off = !(this.bytes[body + 3] & 1);
    this.clear(after + 4, after + 8, "editing data");
    return this.clear(body + length - 60, body + length - 52, "editing data");
  }

  // What a track holds, and the name of the program or the part that wrote it. A MOV has
  // a second one that says where its pictures lie, in the same file as always.
  handler(box, track) {
    const kind = this.bytes.toString("latin1", box.body + 8, box.body + 12);
    this.number(box, 20);
    if (track && !track.kind) track.kind = kind;
    this.clear(box.body + 12, box.end, "");
  }

  edits(box, track) {
    const long = this.number(box, 0) >>> 24 === 1;
    const [rows, row] = [this.number(box, 4), long ? 20 : 12];
    this.within(box, 8 + rows * row);
    if (!track) return;
    track.edits = [];
    for (let at = box.body + 8; at < box.body + 8 + rows * row; at += row) {
      const length = long ? Number(this.bytes.readBigUInt64BE(at)) : this.bytes.readUInt32BE(at);
      const from = long ? Number(this.bytes.readBigInt64BE(at + 8)) : this.bytes.readInt32BE(at + 4);
      if (from >= 0) track.edits.push({ from, length });
    }
  }

  sizes(box, track) {
    const [each, all] = [this.number(box, 4), this.number(box, 8)];
    this.within(box, 12 + (each ? 0 : all * 4));
    if (track) track.sizes = { each, all, at: box.body + 12 };
  }

  // What the pictures and the sound are coded as. The name of the coder stands in it, and
  // that of the program's maker.
  kinds(box, track) {
    this.number(box, 4);
    for (const entry of this.boxes(box.body + 8, box.end)) {
      const kind = track && track.kind;
      if (kind !== "vide" && kind !== "soun") return;
      const wide = kind === "vide";
      if (entry.end - entry.body < (wide ? 78 : 28)) throw new Fault(BROKEN);
      this.clear(entry.body, entry.body + 6, "");
      let holds = entry.body + 78;
      if (wide) {
        this.clear(entry.body + 8, entry.body + 24, "");
        this.clear(entry.body + 36, entry.body + 40, "");
        this.clear(entry.body + 42, entry.body + 74, "");
      } else {
        const version = this.bytes.readUInt16BE(entry.body + 8);
        holds = entry.body + ([28, 44, 64][version] || 28);
        this.clear(entry.body + 10, entry.body + 16, "");
      }
      const type = this.bytes.toString("latin1", entry.at + 4, entry.at + 8);
      if (wide) track.coding = { type, long: 4 };
      this.coding(Math.min(holds, entry.end), entry.end, track);
    }
  }
  coding(from, to, track, deep = 0) {
    // A MOV closes the list with four bytes of nothing.
    if (to - from < 8) return this.clear(from, to, "editing data");
    if (deep > DEEPEST) throw new Fault(BROKEN);
    for (const box of this.boxes(from, to)) {
      const { type, body, end } = box;
      if (!CODING.has(type)) this.empty(box, "editing data");
      else if (type === "wave") this.coding(body, end, track, deep + 1);
      // A box without a name closes a list, and is one of nothing.
      else if (type === "\0\0\0\0") this.clear(body, end, "editing data");
      else if (type === "colr") this.colors(box);
      else {
        if (cleanSettings(type, this.bytes.subarray(body, end))) this.held.add("editing data");
        if (!track.coding) continue;
        if (type === "avcC" && end - body > 4) track.coding.long = (this.bytes[body + 4] & 3) + 1;
        else if (type === "hvcC" && end - body > 21) track.coding.long = (this.bytes[body + 21] & 3) + 1;
        else if (type === "dvcC" || type === "dvvC") track.coding.isDolby = true;
      }
    }
    return undefined;
  }
  // The colors by number, or by a profile, which can hold the name of a screen's owner as one
  // in a photo can: it goes through icc.js as that does, and what it gets shorter by is a box
  // of nothing behind it. One that cannot be read goes.
  colors(box) {
    const { at, body, end } = box;
    const kind = this.bytes.toString("latin1", body, body + 4);
    if (kind === "nclx" || kind === "nclc") return this.within(box, Math.min(kind === "nclx" ? 11 : 10, end - body));
    const given = Buffer.from(this.bytes.subarray(body + 4, end));
    const clean = kind === "prof" || kind === "rICC" ? cleanProfile(given) : null;
    if (!clean || clean.length > given.length) return this.empty(box, "editing data");
    if (clean.equals(given)) return undefined;
    const rest = given.length - clean.length;
    this.held.add("editing data");
    this.bytes.fill(0, body + 4, end);
    clean.copy(this.bytes, body + 4);
    if (rest < 8) return undefined;
    this.bytes.writeUInt32BE(end - at - rest, at);
    this.bytes.writeUInt32BE(rest, end - rest);
    this.bytes.write("free", end - rest + 4, "latin1");
    return undefined;
  }

  // Where the pictures lie: in this file. An address there names a folder of its maker's.
  sources(box) {
    this.number(box, 4);
    for (const { body, end } of this.boxes(box.body + 8, box.end)) {
      if (end - body < 4) throw new Fault(BROKEN);
      if (!(this.bytes[body + 3] & 1)) throw new Fault(`has its pictures in another file; ${ANEW}`);
      this.clear(body + 4, end, "words");
    }
  }

  // Groups of pictures: those a player needs to begin in the middle stay.
  groups(box) {
    this.number(box, 4);
    if (!/^(?:roll|rap |prol|sync)$/.test(this.bytes.toString("latin1", box.body + 4, box.body + 8))) this.empty(box, "");
  }

  places(type, track, body, rows) {
    const row = TABLES[type][1];
    for (let k = 0, at = body + 8; k < rows; k++, at += row) {
      const number = (from) => this.bytes.readUInt32BE(from);
      if (type === "stts") track.length += number(at) * number(at + 4);
      else if (type === "stco") track.chunks.push(number(at));
      else if (type === "co64") track.chunks.push(Number(this.bytes.readBigUInt64BE(at)));
      else if (type === "stsc") track.rows.push({ first: number(at), each: number(at + 4) });
      else return;
    }
  }

  // What the words of a camera are, by what stands among them.
  saidBy({ body, end }) {
    const part = this.bytes.subarray(body, end);
    if (!part.some(Boolean)) return "";
    const says = (...names) => names.some((name) => part.includes(name, 0, "latin1"));
    if (says("\u00a9xyz", "location", "loci", "GPS")) this.held.add("place");
    if (says("\u00a9mod", "\u00a9mak", "quicktime.model", "quicktime.make")) this.held.add("camera");
    if (says("\u00a9day", "creationdate", "creation_time")) this.held.add("hour");
    return "words";
  }
}

// ─── the pictures and the sound ───────────────────────────────────────────

// Each picture or piece of sound of a track, as [from, to] in the file. Pieces of one size
// lie behind each other, and are given as one but where `each` is asked for: their number is
// a word of the file's, up to four thousand million, and no row of a table stands behind it.
function* samplesOf({ chunks, rows, sizes }, bytes, { each = false } = {}) {
  let [sample, row] = [0, 0];
  for (let chunk = 0; chunk < chunks.length; chunk++) {
    while (row + 1 < rows.length && rows[row + 1].first <= chunk + 1) row++;
    if (!rows.length || !sizes) throw new Fault(BROKEN);
    let at = chunks[chunk];
    if (sizes.each && !each) {
      const many = Math.min(rows[row].each, sizes.all - sample);
      yield [at, at + many * sizes.each];
      sample += many;
      continue;
    }
    for (let n = 0; n < rows[row].each && sample < sizes.all; n++, sample++) {
      const size = sizes.each || bytes.readUInt32BE(sizes.at + 4 * sample);
      yield [at, at + size];
      at += size;
    }
  }
}

// What of the film's store no track points to: [[from, to]]. A picture outside of it is
// no picture of a whole file.
function gapsOf(tracks, stores, bytes) {
  const taken = [];
  for (const track of tracks) {
    for (const [from, to] of samplesOf(track, bytes)) {
      const last = taken.at(-1);
      if (last && last[1] === from) last[1] = to;
      else if (to > from) taken.push([from, to]);
    }
  }
  taken.sort((one, other) => one[0] - other[0]);
  const gaps = [];
  let k = 0;
  for (const { body, end } of stores) {
    let at = body;
    for (; k < taken.length && taken[k][0] < end; k++) {
      const [from, to] = taken[k];
      if (from < body || to > end) throw new Fault(BROKEN);
      if (from > at) gaps.push([at, from]);
      at = Math.max(at, to);
    }
    if (at < end) gaps.push([at, end]);
  }
  if (k < taken.length) throw new Fault(BROKEN);
  return gaps;
}

// What cameras and programs leave between the parts of the coded pictures of a track, as
// [{ at, bytes }]: each becomes filling (filmcoding.js).
function notesIn(track, tables, read) {
  const { type, long, isDolby } = track.coding || {};
  const look = lookerOf(type);
  if (!look) return [];
  // No film has more pictures than this: ten hours of 60 a second.
  if (track.sizes && track.sizes.all > PICTURES_MOST) throw new Fault(BROKEN);
  const patches = [];
  for (const [from, to] of samplesOf(track, tables.bytes, { each: true })) patches.push(...look(read, from, to, { long, isDolby }));
  return patches;
}

// ─── one film ─────────────────────────────────────────────────────────────

function brandsOf(read, box) {
  const bytes = read(box.body, Math.min(box.end, box.body + 4096));
  const known = (at) => BRANDS.has(bytes.toString("latin1", at, at + 4));
  const first = known(0) ? bytes.toString("latin1", 0, 4) : "isom";
  bytes.write(first, 0, "latin1");
  bytes.fill(0, 4, 8);
  for (let at = 8; at + 4 <= bytes.length; at += 4) if (!known(at)) bytes.write(first, at, "latin1");
  if (box.end - box.body > 4096 || bytes.length % 4 || bytes.length < 8) throw new Fault(BROKEN);
  return { at: box.body, bytes };
}

// Nothing over a part of the file that can be long, a megabyte at a time.
function emptied(read, from, to, found) {
  const patches = [];
  for (let at = from; at < to; at += MB) {
    const part = read(at, Math.min(to, at + MB));
    if (!part.some(Boolean)) continue;
    found();
    patches.push({ at, bytes: NOTHING.subarray(0, part.length) });
  }
  return patches;
}
const NOTHING = Buffer.alloc(MB);

// What a player leaves out of a track, in seconds.
function leftOut({ length, scale, edits }, movie) {
  if (!edits || !edits.length || !length || !scale) return 0;
  const shown = edits.map(({ from, length: long }) => [from, long ? from + (long * scale) / (movie || 1) : length]);
  shown.sort((one, other) => one[0] - other[0]);
  let [seen, at] = [0, 0];
  for (const [from, to] of shown) {
    const [begin, end] = [Math.max(from, at), Math.min(to, length)];
    if (end > begin) [seen, at] = [seen + end - begin, end];
  }
  return (length - seen) / scale;
}

function judge({ tracks, scale }) {
  const of = (kind) => tracks.filter((track) => track.kind === kind).length;
  if (of("vide") + of("soun") < tracks.length)
    throw new Fault(`carries a track beside its picture and sound, as phones write their places into one; ${ANEW}`);
  if (!of("vide")) throw new Fault(`has no picture in it; ${ANEW}`);
  if (of("vide") > 1 || of("soun") > 1) throw new Fault(`has more than one track of ${of("vide") > 1 ? "pictures" : "sound"}; ${ANEW}`);
  if (tracks.some(({ off }) => off)) throw new Fault(`has a track that is turned off, which no player shows; ${ANEW}`);
  const spare = Math.max(...tracks.map((track) => leftOut(track, scale)));
  if (spare > SPARE_SECONDS)
    throw new Fault(`holds ${count(Math.max(1, Math.round(spare)), "second")} that a player leaves out; ${ANEW}`);
}

// All that goes from a film: { patches, held }.
function lookInto(read, size) {
  const patches = [];
  const held = new Set();
  const left = { boxes: BOXES_MOST };
  const boxes = boxesOf(read, 0, size, left);
  const [store, ...others] = boxes.filter(({ type }) => type === "moov");
  if (!store || others.length || store.end - store.at > TABLES_MOST) throw new Fault(BROKEN);
  const tables = new Tables(read(store.at, store.end), store.at, left);
  const before = Buffer.from(tables.bytes);
  tables.walk(store.body - store.at, store.end - store.at, null);
  judge(tables);
  if (!before.equals(tables.bytes)) patches.push({ at: store.at, bytes: tables.bytes });
  for (const box of boxes) {
    if (box.type === "ftyp") {
      const patch = brandsOf(read, box);
      if (!patch.bytes.equals(read(box.body, box.end))) patches.push(patch);
    } else if (box.type !== "moov" && box.type !== "mdat") {
      if (box.type !== "free") patches.push({ at: box.at + 4, bytes: Buffer.from("free") });
      patches.push(...emptied(read, box.body, box.end, () => held.add("editing data")));
    }
  }
  const stores = boxes.filter(({ type }) => type === "mdat");
  for (const [from, to] of gapsOf(tables.tracks, stores, tables.bytes))
    patches.push(...emptied(read, from, to, () => held.add("editing data")));
  const notes = tables.tracks.flatMap((track) => notesIn(track, tables, read));
  if (notes.length) held.add("editing data");
  patches.push(...notes);
  return { patches: patches.sort((one, other) => one.at - other.at), held: [...new Set([...tables.held, ...held])] };
}

// Small reads one behind the other from one piece of the file.
function readerOf(readRaw, size) {
  let [begin, piece] = [0, Buffer.alloc(0)];
  return (from, to) => {
    if (to > size) throw new Fault(BROKEN);
    if (to - from > 4096) return readRaw(from, to);
    if (from < begin || to > begin + piece.length) [begin, piece] = [from, readRaw(from, Math.min(size, from + MB))];
    return Buffer.from(piece.subarray(from - begin, to - begin));
  };
}

// The film at `path` read to its end, in a thread of its own (worker.js), as its tables are
// somebody else's numbers: { patches, held }, or { fault } in words. It is read once more
// through what goes from it, and has to be clean then.
function readFilm(path, size) {
  const handle = fs.openSync(path, "r");
  try {
    const found = lookInto(readerOf((from, to) => readFile(handle, from, to), size), size);
    const again = lookInto(readerOf((from, to) => patched(handle, found.patches, from, to), size), size);
    if (again.patches.length || again.held.length) throw new Error("a cleaned film still holds something");
    return found;
  } catch (err) {
    if (err instanceof Fault) return { fault: err.message };
    throw err;
  } finally {
    fs.closeSync(handle);
  }
}
async function readApart(path, size) {
  const found = await readInThread(__filename, "readFilm", [path, size], { time: READ_MS }).catch((err) => {
    if (err.late || err.large) return { fault: `could not be read to its end in the time and the memory a film gets here; ${ANEW}` };
    throw err;
  });
  // Bytes come out of a thread as plain ones.
  const own = ({ at, bytes }) => ({ at, bytes: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length) });
  return found.fault ? found : { ...found, patches: found.patches.map(own) };
}

// A film that was written, looked at once more: "", or what is wrong with it. The profiles in
// it are looked for by their name alone, so that this does not go the way of the cleaner.
async function filmFault(path) {
  const { size } = fs.statSync(path);
  const { fault, patches } = await readApart(path, size);
  if (fault) return fault;
  return patches.length || holdsProfile(path, size) ? "more than its pictures and its sound" : "";
}
function holdsProfile(path, size) {
  const handle = fs.openSync(path, "r");
  try {
    const store = boxesOf((from, to) => readFile(handle, from, to), 0, size, { boxes: BOXES_MOST }).find(({ type }) => type === "moov");
    const tables = readFile(handle, store.at, store.end);
    for (let at = tables.indexOf("colr"); at >= 0; at = tables.indexOf("colr", at + 4)) {
      if (!/^(?:prof|rICC)$/.test(tables.toString("latin1", at + 4, at + 8))) continue;
      const profile = tables.subarray(at + 8, at - 4 + tables.readUInt32BE(at - 4));
      const clean = cleanProfile(profile);
      if (!clean || !clean.equals(profile.subarray(0, clean.length)) || profile.subarray(clean.length).some(Boolean)) return true;
    }
    return false;
  } finally {
    fs.closeSync(handle);
  }
}

const AS_MP4 = "export it as MP4 (H.264), which every browser plays";
let played = 0;
// The film `one` of findFiles, clean, played once and with a still, or a refusal.
async function cleanFilm(desk, one) {
  const refuse = (words) => refusal(`${one.called} ${words}`, { file: one.file, line: one.at });
  const { path, size } = one;
  const { fault: wrong, patches, held } = await readApart(path, size);
  if (wrong) throw refuse(wrong);
  const film = { from: path, patches };
  const read = (from, to) => readClean(film, from, to);

  // A name of its own: a browser keeps what it read of a film by its address.
  const name = `film-${++played}`;
  await desk.give({ [name]: { size, read, mime: "video/mp4" } });
  const seen = await desk.within(WATCHED_MS, () => desk.run("filmSeen", name, PLAY_MS));
  if (seen.why === "fault" || seen.broke) throw refuse(`does not play in a browser; ${AS_MP4}`);
  if (seen.why || seen.late) throw refuse(`did not play here in its time; run again once the computer is less busy, or ${AS_MP4}`);
  const still = await wholeParts(await desk.take(seen.still));
  const fault = await fileFault(still);
  if (fault) throw new Error(`the still of a film holds ${fault}`);
  await desk.give({});
  const notes = [];
  const HOSTS = "Some hosts take no file of more than 25 MB; a link to where the film stands works as well.";
  if (size > HOSTS_MOST) notes.push(note("files", HOSTS));
  const { w, h, seconds } = seen;
  const ext = one.kind === "mov" ? "mov" : "mp4";
  return { ext, label: "MP4", mime: "video/mp4", ...film, size, held, w, h, seconds, still, notes };
}

module.exports = { cleanFilm, readClean, readFilm, filmFault };
