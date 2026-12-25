"use strict";

// lib/film.js and filmcoding.js on films that somebody made on purpose: words in every place
// that no player reads, and tables that would hold a reader for minutes. None of these tests
// but the last starts a browser.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME, inTime } = require("./helpers");
const { desk, closeDesk, given } = require("./desk");
const { FILM, box, numbers, part, tracks, changed, pictures } = require("./made-films");
const { profile, words, P3 } = require("./made-profiles");
const { cleanFilm, readClean, readFilm, filmFault } = require(path.join(LIB, "film"));
const { cleanProfile } = require(path.join(LIB, "icc"));
const { AVC, HEVC, lookerOf, cleanSettings } = require(path.join(LIB, "filmcoding"));

test.after(closeDesk);

const stored = (bytes) => ({ ...given("film.mp4", bytes), kind: "mp4", size: bytes.length });
// The film as it goes out, or its fault, without a browser.
function cleaned(bytes) {
  const { path: from } = stored(bytes);
  const found = readFilm(from, bytes.length);
  return found.fault ? found : { ...found, bytes: readClean({ from, patches: found.patches }, 0, bytes.length) };
}
const CODED = ["trak", "mdia", "minf", "stbl", "stsd"];
// The film with boxes more in the settings of its pictures (0) or its sound (1).
const withSettings = (more, which = 0) =>
  changed((boxes) => {
    const coded = part([tracks(boxes)[which]], ...CODED);
    coded.body = Buffer.concat([coded.body, more]);
    coded.body.writeUInt32BE(coded.body.length - 8, 8);
  });
const table = (boxes, name, which = 0) => part([tracks(boxes)[which]], "trak", "mdia", "minf", "stbl", name).body;

const LOUD = profile({ desc: words("GEHEIM Tom Marlow's screen"), ...P3 }, { behind: "GEHEIM behind" });

test("the words of a color profile in a film go, and its colors stay", async () => {
  for (const kind of ["prof", "rICC"]) {
    const bytes = withSettings(box("colr", kind, LOUD));
    assert.ok(bytes.includes("GEHEIM") || bytes.includes(Buffer.from("GEHEIM", "utf16le").swap16()));
    const got = cleaned(bytes);
    assert.ok(!got.bytes.includes("GEHEIM") && !got.bytes.includes(Buffer.from("GEHEIM", "utf16le").swap16()), kind);
    assert.equal(got.bytes.length, bytes.length);
    assert.ok(got.bytes.includes(cleanProfile(LOUD)), `${kind}: the numbers of its colors are gone`);
    assert.deepEqual(got.held.filter((one) => one === "editing data"), ["editing data"]);
    // The last look finds it by the name of its box, whatever the cleaner did.
    assert.equal(await filmFault(stored(bytes).path), "more than its pictures and its sound");
    assert.equal(await filmFault(stored(got.bytes).path), "");
  }
  for (const wrong of [box("colr", "profGEHEIM"), box("colr", "GEHE", "GEHEIM"), box("colr", "nclx", numbers(1, 1, 1), "GEHEIM")])
    assert.ok(!cleaned(withSettings(wrong)).bytes.includes("GEHE"), wrong.toString("latin1"));
});

test("a box without a name and one of settings hold nothing behind what is read", () => {
  const planted = [box("\0\0\0\0", "GEHEIM"), box("pasp", numbers(1, 1), "GEHEIM"), box("btrt", numbers(1, 1, 1), "GEHEIM"),
    box("GEHE", "GEHEIM")];
  for (const more of planted) for (const which of [0, 1]) assert.ok(!cleaned(withSettings(more, which)).bytes.includes("GEHEIM"));
  assert.ok(cleaned(withSettings(box("pasp", numbers(1, 1)))).bytes.includes(box("pasp", numbers(1, 1))));
});

test("the settings of each kind of coding lose what no decoder reads", () => {
  const long = (text) => Buffer.concat([Buffer.from([0, text.length]), Buffer.from(text, "latin1")]);
  const planted = {
    avcC: Buffer.concat([Buffer.from([1, 66, 0, 30, 255, 0xe1]), long("\x67abc"), Buffer.from([1]), long("\x1eGEHEIM"),
      Buffer.from("GEHEIM")]),
    hvcC: Buffer.concat([Buffer.alloc(22), Buffer.from([1, 39, 0, 1]), long("\x60\x01GEHEIM"), Buffer.from("GEHEIM")]),
    av1C: Buffer.concat([Buffer.from([0x81, 0, 0, 0]), Buffer.from([0x0a, 1, 7]), Buffer.from([0x7a, 6]), Buffer.from("GEHEIM")]),
    dfLa: Buffer.concat([Buffer.alloc(4), Buffer.from([0, 0, 0, 2, 1, 2, 0x84, 0, 0, 6]), Buffer.from("GEHEIM")]),
    esds: Buffer.concat([Buffer.alloc(4), Buffer.from([3, 12, 0, 1, 0, 0x7f, 7]), Buffer.from("GEHEIMs")]),
    dac3: Buffer.from("\x10\x20\x30GEHEIM", "latin1"),
  };
  for (const [type, body] of Object.entries(planted)) {
    assert.equal(cleanSettings(type, body), true, type);
    assert.ok(!body.includes("GEHEIM"), type);
    assert.equal(cleanSettings(type, body), false, `${type} is cleaned twice`);
  }
  assert.ok(planted.avcC.includes("gabc") && planted.av1C.includes(Buffer.from([0x0a, 1, 7])), "what is read is gone");
});

test("a part between the pictures that no decoder reads becomes filling, of every kind", async () => {
  const { at } = pictures();
  const long = FILM.readUInt32BE(at);
  for (let kind = 0; kind < 32; kind++) {
    const bytes = Buffer.from(FILM);
    bytes[at + 4] = kind;
    bytes.write("GEHEIM 41.01 29.02", at + 5, "latin1");
    const got = cleaned(bytes);
    const isRead = AVC.read.has(kind);
    assert.equal(got.bytes.includes("GEHEIM"), isRead, `kind ${kind}`);
    if (isRead) continue;
    assert.equal(got.bytes[at + 4] & 31, 12);
    assert.ok(got.bytes.subarray(at + 5, at + 3 + long).every((byte) => byte === 0xff));
    assert.equal(await filmFault(stored(got.bytes).path), "");
  }
});

test("the same in HEVC and AV1", () => {
  const look = (type, bytes, more = {}) => {
    const out = Buffer.from(bytes);
    const read = (from, to) => Buffer.from(out.subarray(from, to));
    for (const { at, bytes: over } of lookerOf(type)(read, 0, bytes.length, { long: 4, ...more })) over.copy(out, at);
    assert.equal(out.length, bytes.length);
    return out;
  };
  const one = (kind) => Buffer.concat([numbers(8), Buffer.from([kind << 1, 1]), Buffer.from("GEHEIM")]);
  for (let kind = 0; kind < 64; kind++) assert.equal(look("hvc1", one(kind)).includes("GEHEIM"), HEVC.read.has(kind), `kind ${kind}`);
  // Dolby Vision's own parts stay where the film says it is one, but for words in them.
  const values = Buffer.concat([numbers(8), Buffer.from([62 << 1, 1, 1, 2, 3, 4, 5, 6])]);
  assert.ok(look("hvc1", values, { isDolby: true }).equals(values));
  assert.ok(!look("hvc1", values).equals(values));
  const unit = (kind) => Buffer.concat([Buffer.from([(kind << 3) | 2, 6]), Buffer.from("GEHEIM"), Buffer.from([(6 << 3) | 2, 1, 9])]);
  for (let kind = 0; kind < 16; kind++)
    assert.equal(look("av01", unit(kind)).includes("GEHEIM"), [1, 2, 3, 4, 6, 7].includes(kind), `kind ${kind}`);
});

test("a film whose tables say more than the file holds is refused at once", () => {
  const BROKEN = { fault: "is cut short or broken; give the whole file" };
  const endless = (size, which, chunk) =>
    changed((boxes) => {
      const sizes = part([tracks(boxes)[which]], "trak", "mdia", "minf", "stbl", "stsz");
      sizes.body = numbers(0, size, 4294967295);
      table(boxes, "stsc", which).writeUInt32BE(4294967295, 12);
      if (chunk !== undefined) table(boxes, "stco", which).writeUInt32BE(chunk, 8);
    });
  for (const [size, which, chunk] of [[1, 0], [1, 1], [4294967295, 1], [1, 1, 0]]) {
    const { path: from, size: long } = stored(endless(size, which, chunk));
    assert.ok(inTime(200, () => assert.deepEqual(readFilm(from, long), BROKEN)), `${size} ${which}`);
  }
  const deep = (levels) => {
    let inner = Buffer.alloc(0);
    for (let n = 0; n < levels; n++) inner = box("moov", inner);
    return inner;
  };
  const nested = stored(Buffer.concat([deep(20000), box("mdat", "x")]));
  assert.ok(inTime(200, () => assert.deepEqual(readFilm(nested.path, nested.size), BROKEN)));
  const settings = (levels) => {
    let inner = Buffer.alloc(0);
    for (let n = 0; n < levels; n++) inner = box("wave", inner);
    return withSettings(inner, 1);
  };
  assert.deepEqual(cleaned(settings(5000)), BROKEN);
  const crowd = stored(Buffer.concat([FILM, Buffer.concat(Array.from({ length: 200_000 }, () => box("free")))]));
  assert.ok(inTime(2000, () => assert.deepEqual(readFilm(crowd.path, crowd.size), BROKEN)));
});

test("a film with all of that in it still plays, and shows the same", { skip: WITHOUT_CHROME }, async () => {
  const { at } = pictures();
  const bytes = withSettings(Buffer.concat([box("colr", "prof", LOUD), box("\0\0\0\0", "GEHEIM")]));
  bytes[at + 4] = 30;
  bytes.write("GEHEIM", at + 5, "latin1");
  const [film, plain] = [await cleanFilm(await desk(), stored(bytes)), await cleanFilm(await desk(), stored(FILM))];
  assert.ok(!readClean(film, 0, film.size).includes("GEHEIM"));
  assert.deepEqual([film.w, film.h, Math.round(film.seconds)], [plain.w, plain.h, 2]);
  assert.ok(fs.existsSync(film.from));
});
