"use strict";

// lib/zipnames.js: the names in a ZIP out of its two ends.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { zip } = require("./made-zips");
const { zipNames } = require(path.join(LIB, "zipnames"));

const FILES = [["press/"], ["press/logo.svg", "<svg/>"], ["press/größe.txt", "words"], ["read me.txt", "x".repeat(300)]];
const NAMES = ["press/logo.svg", "press/größe.txt", "read me.txt"];
const whole = (bytes) => zipNames({ head: bytes, tail: null, size: bytes.length });

test("a ZIP at hand whole gives every name and how many files it holds, folders left out", () => {
  assert.deepEqual(whole(zip(FILES)), { names: NAMES, count: 3, all: true });
  assert.deepEqual(whole(zip(FILES, { later: true })), { names: NAMES, count: 3, all: true });
  assert.deepEqual(whole(zip(FILES, { large: true })), { names: NAMES, count: 3, all: true });
  assert.deepEqual(whole(Buffer.concat([Buffer.from("#!/bin/sh\n"), zip(FILES)])), { names: NAMES, count: 3, all: true });
  assert.deepEqual(whole(zip([])), { names: [], count: 0, all: true });
  const many = Array.from({ length: 700 }, (_, n) => [`${n}.txt`]);
  const { names, count } = whole(zip(many));
  assert.deepEqual([names.length, count], [500, 700]);
});

test("the last bytes alone give them all where the whole list is in them", () => {
  const bytes = zip([["large.bin", Buffer.alloc(200_000)], ...FILES]);
  const ends = { head: bytes.subarray(0, 65_536), tail: bytes.subarray(-65_536), size: bytes.length };
  assert.deepEqual(zipNames(ends), { names: ["large.bin", ...NAMES], count: 4, all: true });
});

test("without its end the first files are named by the sizes in their heads", () => {
  const bytes = zip([...FILES, ["large.bin", Buffer.alloc(200_000)], ["last.txt"]]);
  const ends = { head: bytes.subarray(0, 65_536), tail: null, size: bytes.length };
  assert.deepEqual(zipNames(ends), { names: [...NAMES, "large.bin"], count: 4, all: false });
  // The list itself longer than the bytes at hand.
  const many = zip(Array.from({ length: 2000 }, (_, n) => [`a rather long name of a picture, number ${n}.txt`]));
  const some = zipNames({ head: many.subarray(0, 65_536), tail: many.subarray(-65_536), size: many.length });
  assert.equal(some.all, false);
  assert.ok(some.count > 500 && some.count === some.names.length);
});

// A DOCX that is packed as it is sent: its own files begin with the same mark, and by
// looking for the mark they would be read as files of the kit.
test("behind a file whose size stands behind it nothing more is named", () => {
  const docx = zip([["[Content_Types].xml"], ["word/document.xml"]]);
  const bytes = zip([["Press release.docx", docx], ["logo.svg"], ["fill.bin", Buffer.alloc(100_000)]], { later: true });
  assert.deepEqual(zipNames({ head: bytes.subarray(0, 65_536), tail: null, size: bytes.length }), {
    names: ["Press release.docx"], count: 1, all: false,
  });
});

test("a remark that holds the mark of an end, a wrong count and a cut list give no false names", () => {
  const noted = zip([["true.txt"]], { remark: `PK\x05\x06 and ${"words ".repeat(9)}` });
  assert.deepEqual(whole(noted), { names: ["true.txt"], count: 1, all: true });
  const wrong = zip(FILES);
  wrong.writeUInt16LE(9, wrong.length - 12);
  assert.deepEqual([whole(wrong).all, whole(wrong).names], [false, NAMES]);
  assert.equal(zipNames({ head: Buffer.from("no ZIP at all, but a text that is longer than a head"), size: 52 }), null);
  const bytes = zip(FILES);
  for (let most = 0; most < bytes.length; most++)
    assert.doesNotThrow(() => zipNames({ head: bytes.subarray(0, most), tail: bytes.subarray(most), size: bytes.length }));
});

test("names are data: one line, nothing hidden, no longer than a person reads", () => {
  const [name, long] = whole(zip([["a\nb\u202e`c`.txt"], ["x".repeat(5000)]])).names;
  assert.equal(name, "a b`c`.txt");
  assert.ok(long.length <= 163);
});
