"use strict";

// lib/cmapcut.js and woff2cut.js: a font loses the ready made Arabic forms of its table of
// letters and nothing else. The table is made here and put into Inter, as no Arabic font is in
// the repository; what an Arabic font of the computer does in a PDF is in fonts-print.test.js.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { TTF, tables, fontOf, woff2 } = require("./made-fonts");
const { runsIn, withoutForms } = require(path.join(LIB, "cmapcut"));
const { woff2WithoutForms } = require(path.join(LIB, "woff2cut"));
const { unpackWoff2 } = require(path.join(LIB, "nameless"));

const u16 = (...values) => Buffer.concat(values.map((value) => Buffer.from([(value >> 8) & 255, value & 255])));
const u32 = (...values) => Buffer.concat(values.map((value) => u16(value >>> 16, value & 0xffff)));

// A table of letters for all of Unicode, and one for its first 65,536 with one run looked up
// in a list, as fonts have both.
const whole = (runs) =>
  Buffer.concat([u16(0, 1, 3, 10), u32(12), u16(12, 0), u32(16 + 12 * runs.length, 0, runs.length), ...runs.map((run) => u32(...run))]);
function segments(runs, listed) {
  const all = [...runs, listed, { from: 0xffff, to: 0xffff, delta: 1 }];
  const count = all.length;
  const places = all.map((one, at) => (one.glyphs ? 2 * (count - at) : 0));
  const glyphs = listed.glyphs;
  const body = u16(
    4,
    16 + 8 * count + 2 * glyphs.length,
    0,
    2 * count,
    0,
    0,
    0,
    ...all.map((one) => one.to),
    0,
    ...all.map((one) => one.from),
    ...all.map((one) => one.delta || 0),
    ...places,
    ...glyphs,
  );
  return Buffer.concat([u16(0, 1, 3, 1), u32(12), body]);
}
const FORMED = [
  [0x41, 0x5a, 1],
  [0x627, 0x64a, 40],
  [0xfb4e, 0xfb52, 80],
  [0xfe6f, 0xfeff, 100],
  [0x1f600, 0x1f601, 300],
];
const LEFT = [
  [0x41, 0x5a, 1],
  [0x627, 0x64a, 40],
  [0xfb4e, 0xfb4f, 80],
  [0xfe6f, 0xfe6f, 100],
  [0xfeff, 0xfeff, 244],
  [0x1f600, 0x1f601, 300],
];

const withLetters = (table) => fontOf(tables(TTF).map((one) => (one.tag === "cmap" ? { ...one, body: table } : one)));
const lettersOf = (font) => tables(font).find(({ tag }) => tag === "cmap").body;

test("the forms go, what stands beside them in one run stays with its own glyph, and no other table moves", () => {
  const font = withLetters(whole(FORMED));
  const cut = withoutForms(font);
  assert.deepEqual(runsIn(lettersOf(cut)), LEFT);
  const before = tables(font);
  tables(cut).forEach(({ tag, body }, at) => tag === "cmap" || assert.ok(body.equals(before[at].body), tag));
});

test("a table of 16 bits is read by its counting and its listed runs", () => {
  const listed = { from: 0xfe8d, to: 0xfe8f, glyphs: [7, 0, 9] };
  const table = segments([{ from: 0x41, to: 0x43, delta: 0x10000 - 0x40 }], listed);
  assert.deepEqual(runsIn(table), [
    [0x41, 0x43, 1],
    [0xfe8d, 0xfe8d, 7],
    [0xfe8f, 0xfe8f, 9],
  ]);
  assert.deepEqual(runsIn(lettersOf(withoutForms(withLetters(table)))), [[0x41, 0x43, 1]]);
});

test("in a WOFF2 the same is cut, every other table stays byte for byte, and its head tells its true length", () => {
  const font = woff2(withLetters(whole(FORMED)));
  const cut = woff2WithoutForms(font);
  const [before, after] = [unpackWoff2(font), unpackWoff2(cut)];
  assert.deepEqual(
    after.tables.map(({ tag }) => tag),
    before.tables.map(({ tag }) => tag),
  );
  after.tables.forEach(({ tag, from, to }, at) => {
    const held = after.raw.subarray(from, to);
    if (tag === 0) return assert.deepEqual(runsIn(held), LEFT);
    assert.ok(held.equals(before.raw.subarray(before.tables[at].from, before.tables[at].to)), String(tag));
  });
  assert.equal(cut.readUInt32BE(8), cut.length);
});

test("a font without the forms is the very font that was given", () => {
  assert.equal(withoutForms(TTF), TTF);
  const font = woff2(TTF);
  assert.equal(woff2WithoutForms(font), font);
});

test("a table that lies about its length is an error and ends at once", () => {
  const lying = whole(FORMED);
  lying.writeUInt32BE(0xffffffff, 24);
  const back = whole([[0xfe80, 0xfe70, 1]]);
  const all = segments(
    [...Array(90)].map(() => ({ from: 0, to: 0xfffe, delta: 1 })),
    { from: 0xfe8d, to: 0xfe8d, glyphs: [1] },
  );
  for (const table of [lying, back, all, Buffer.from([0]), Buffer.concat([u16(0, 9), u32(0)])])
    assert.throws(() => withoutForms(withLetters(table)), /^Error: The font has a /);
  assert.throws(() => withoutForms(withLetters(whole(FORMED)).subarray(0, 300)), /cut short/);
});
