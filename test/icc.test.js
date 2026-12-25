"use strict";

// lib/icc.js: a color profile keeps the numbers a picture is drawn by and nobody's words.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { profile, tag, words, curve, P3 } = require("./made-profiles");
const { cleanProfile, saysWords } = require(path.join(LIB, "icc"));

const tagOf = (bytes, name) => {
  for (let n = 0; n < bytes.readUInt32BE(128); n++) {
    const row = 132 + 12 * n;
    if (bytes.toString("latin1", row, row + 4) !== name) continue;
    const from = bytes.readUInt32BE(row + 4);
    return bytes.subarray(from, from + bytes.readUInt32BE(row + 8));
  }
  return null;
};

test("a profile loses its day, its maker, its words and what stands between its tags, and keeps its numbers", () => {
  const given = profile({
    ...P3,
    desc: words("Screen of Ada Lind"),
    cprt: words("Tidewell 2027"),
    dmnd: words("made by Ada Lind"),
    vcgt: Buffer.from("vcgt\0\0\0\0serial number 7740", "latin1"),
  }, { behind: "written behind its last tag", day: true });
  const clean = cleanProfile(given);
  for (const part of ["Ada", "Tidewell", "7740", "behind"]) {
    assert.ok(given.toString("latin1").includes(part) || given.toString("latin1").replaceAll("\0", "").includes(part), part);
    assert.ok(!clean.toString("latin1").replaceAll("\0", "").includes(part), part);
  }
  assert.equal(clean.readUInt32BE(0), clean.length);
  assert.ok(clean.subarray(24, 36).equals(Buffer.alloc(12)), "its day stayed");
  for (const name of Object.keys(P3)) assert.deepEqual(tagOf(clean, name), P3[name], name);
  assert.ok(cleanProfile(clean).equals(clean), "it is another one the second time");
});

test("a name that names nobody stays, in either way of writing it", () => {
  for (const version of [2, 4]) {
    const known = cleanProfile(profile({ ...P3, desc: words("Display P3") }, { version }));
    assert.match(tagOf(known, "desc").toString("latin1").replaceAll("\0", ""), /Display P3/);
    const print = cleanProfile(profile({ ...P3, desc: words("Coated FOGRA39") }, { version }));
    assert.match(tagOf(print, "desc").toString("latin1").replaceAll("\0", ""), /Coated FOGRA39/);
    const other = cleanProfile(profile({ ...P3, desc: words("Kai's screen") }, { version }));
    assert.match(tagOf(other, "desc").toString("latin1").replaceAll("\0", ""), /Color profile/);
  }
});

test("what is written behind the value of a tag, in its spare bytes and in the pieces of a table goes", () => {
  const long = Buffer.concat([P3.rXYZ, Buffer.from("ask legal first")]);
  assert.deepEqual(tagOf(cleanProfile(profile({ ...P3, rXYZ: long })), "rXYZ"), P3.rXYZ);
  const spare = Buffer.from(P3.gXYZ);
  spare.write("Lind", 4, "latin1");
  assert.deepEqual(tagOf(cleanProfile(profile({ ...P3, gXYZ: spare })), "gXYZ"), P3.gXYZ);
  // A table of the newer kind whose one curve stands 24 bytes further on than it has to.
  const table = Buffer.alloc(32 + 24);
  table.write("mBA ", 0, "latin1");
  table.set([1, 1], 8);
  table.writeUInt32BE(56, 12);
  table.write("words between the pieces", 32, "latin1");
  const clean = tagOf(cleanProfile(profile({ ...P3, B2A0: Buffer.concat([table, curve([0, 65535]), curve([0, 65535])]) })), "B2A0");
  assert.equal(clean.readUInt32BE(12), 32);
  assert.ok(!clean.includes("words"));
});

test("a profile that cannot be read, or whose numbers are letters, is none", () => {
  const letters = Buffer.from("a text that stands in a curve and is no curve");
  const asCurve = Buffer.concat([tag("curv"), Buffer.from([0, 0, 0, letters.length >> 1]), letters]);
  assert.equal(cleanProfile(profile({ ...P3, rTRC: asCurve })), null);
  const whole = profile(P3);
  assert.equal(cleanProfile(whole.subarray(0, whole.length - 60)), null);
  assert.equal(cleanProfile(Buffer.alloc(200)), null);
  const many = Buffer.from(whole);
  many.writeUInt32BE(100000, 128);
  assert.equal(cleanProfile(many), null);
  const other = Buffer.from(whole);
  other.write("Lind", 12, "latin1");
  assert.equal(cleanProfile(other), null);
  // A table that says it has sixteen sides of 255 is no reason to count for long.
  const huge = Buffer.alloc(60);
  huge.write("mft1", 0, "latin1");
  huge.set([255, 255, 255], 8);
  assert.equal(cleanProfile(profile({ ...P3, A2B0: huge })), null);
});

test("words are letters in a row, as many as were asked for", () => {
  assert.ok(saysWords(Buffer.from("\0ask legal before twelve\0"), 23));
  assert.ok(!saysWords(Buffer.from("\0ask legal before twelve\0"), 24));
});
