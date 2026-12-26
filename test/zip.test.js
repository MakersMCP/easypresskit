"use strict";

// lib/zip.js: the ZIP a writer gets, written and read back, and each fault a finished one
// could have.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { zipNames } = require(path.join(LIB, "zipnames"));
const { writeZip, readZip, nameFault, zipSize } = require(path.join(LIB, "zip"));
const { packPage } = require(path.join(LIB, "packkit"));

const DAY = { day: "2027-02-01" };
const FILES = [
  { name: "logos/lamp.svg", bytes: Buffer.from("<svg/>") },
  { name: "about-these-files.txt", bytes: Buffer.from("Lanternfish One\n") },
  { name: "pictures/düne.jpg", bytes: Buffer.alloc(3_000_000, 7) },
];
function zipOf(entries, day = DAY) {
  const parts = [];
  const written = writeZip({ write: (bytes) => void parts.push(Buffer.from(bytes)) }, entries, day);
  return { zip: Buffer.concat(parts), written };
}
const given = (zip) => ({ size: zip.length, read: (from, to) => zip.subarray(from, to) });
const readBack = (zip) => readZip(given(zip));

test("files come back by name with their size, their sum and their bytes, in the order of their names", () => {
  const { zip, written } = zipOf(FILES);
  assert.equal(zip.length, zipSize(FILES));
  const back = readBack(zip);
  assert.deepEqual(back.map(({ name }) => name), ["about-these-files.txt", "logos/lamp.svg", "pictures/düne.jpg"]);
  assert.deepEqual(back.map(({ name, size, crc }) => ({ name, size, crc })), written);
  for (const { name, from, size } of back) {
    const { bytes } = FILES.find((one) => one.name === name);
    assert.ok(zip.subarray(from, from + size).equals(bytes), name);
  }
  // A name with other letters says that it is UTF-8; without that, Windows reads it as something else.
  const marks = back.map(({ name, from }) => zip.readUInt16LE(from - Buffer.byteLength(name) - 24));
  assert.deepEqual(marks, [0, 0, 0x800]);
  // The names as the check of somebody else's page reads them.
  assert.deepEqual(zipNames({ head: zip, tail: zip, size: zip.length }).names, back.map(({ name }) => name));
});

test("a file read in pieces gives the same ZIP as its bytes, and one that ends early is no file", () => {
  const large = FILES[2].bytes;
  const asked = [];
  const read = (from, to) => (asked.push(to - from), large.subarray(from, to));
  const inPieces = [FILES[0], FILES[1], { name: FILES[2].name, size: large.length, read }];
  assert.ok(zipOf(inPieces).zip.equals(zipOf(FILES).zip));
  assert.ok(Math.max(...asked) <= 1 << 20);
  const short = { name: "a.jpg", size: 10, read: (from) => Buffer.alloc(Math.max(0, 6 - from)) };
  assert.throws(() => zipOf([short]), /a\.jpg came out shorter than it is/);
});

test("the same files give the same bytes in any order they are given, and one date alone", () => {
  assert.ok(zipOf([...FILES].reverse()).zip.equals(zipOf(FILES).zip));
  const { zip } = zipOf(FILES);
  // 1 February 2027, noon.
  assert.equal(zip.readUInt16LE(12), ((2027 - 1980) << 9) | (2 << 5) | 1);
  assert.equal(zip.readUInt16LE(10), 12 << 11);
  assert.ok(!zipOf(FILES, { day: "2027-02-02" }).zip.equals(zip));
});

test("a name that Windows, macOS or a careless program would take for another file goes into no ZIP", () => {
  const faults = {
    "aux.woff2": /keeps for itself/, "a/CON": /keeps for itself/, "a:b.jpg": /holds a sign/, "a\\b.jpg": /holds a sign/,
    "../a.jpg": /leads out/, "a//b": /empty part/, "a.": /ends in a dot/,
    "a /b": /ends in a dot or a space/, [`${"x".repeat(201)}`]: /too long/,
  };
  for (const [name, words] of Object.entries(faults)) {
    assert.match(nameFault(name), words, name);
    assert.throws(() => zipOf([{ name, bytes: Buffer.from("x") }]), words, name);
  }
  assert.equal(nameFault("pictures/auxiliary light.jpg"), "");
  const twins = [{ name: "Lamp.jpg", bytes: Buffer.from("x") }, { name: "lamp.JPG", bytes: Buffer.from("y") }];
  assert.throws(() => zipOf(twins), /differ by nothing but capitals/);
});

test("over 4 GB, told by the sizes alone, is refused before a byte is written", () => {
  const never = () => assert.fail("nothing is read");
  const large = (n) => ({ name: `${n}.jpg`, size: 1_500_000_000, read: never });
  const out = { write: () => assert.fail("nothing is written") };
  assert.throws(() => writeZip(out, [large(1), large(2), large(3)], DAY), (err) => /more than 4 GB/.test(err.faults[0].words));
});

test("a ZIP that lost a byte, changed one, has another name in its list or an end too few is found out", () => {
  const { zip } = zipOf(FILES);
  const spoiled = (change) => {
    const copy = Buffer.from(zip);
    return change(copy) || copy;
  };
  const start = zip.readUInt32LE(zip.length - 6);
  const cases = [
    [/logos\/lamp\.svg does not have its sum/, (b) => void (b[b.indexOf("<svg/>") + 1] = 0x54)],
    [/it has no end/, (b) => b.subarray(0, b.length - 1)],
    [/its list does not end where it says/, (b) => Buffer.concat([b.subarray(0, 5), b.subarray(4)])],
    [/its list is not whole/, (b) => void (b[start] = 0)],
    [/is another in the list than at its place/, (b) => void b.writeUInt32LE(5, start + 24)],
    [/is not where the list says/, (b) => void b.writeUInt32LE(9, start + 42)],
    [/has another name at its place/, (b) => void (b[30] = 65)],
    [/its list holds more than it says/, (b) => void (b.writeUInt16LE(2, b.length - 12), b.writeUInt16LE(2, b.length - 14))],
  ];
  for (const [words, change] of cases) assert.throws(() => readBack(spoiled(change)), words, String(words));
});

test("press-page.zip and what stands beside it are written a piece at a time, however large the ZIP for writers is", () => {
  const large = Buffer.alloc(40 * 1024 * 1024, "lantern");
  const files = new Map([["press/index.html", Buffer.from("<p>")], ["press/kit.zip", large], ["press/sheet.pdf", Buffer.from("%PDF")]]);
  let most = 0;
  const run = {
    files: () => [...files].map(([file, bytes]) => ({ file, bytes: bytes.length })),
    read: (file) => assert.fail(`${file} was read whole`),
    readPart(file, from, to) {
      most = Math.max(most, to - from);
      return files.get(file).subarray(from, to);
    },
    open(file) {
      const pieces = [];
      return {
        write: (piece) => void pieces.push(Buffer.from(piece)),
        end() {
          files.set(file, Buffer.concat(pieces));
          return { bytes: files.get(file).length };
        },
      };
    },
    setAside() {},
  };
  packPage({ run, asOf: "2027-02-01", look: { files: { zip: "kit.zip", sheet: "sheet.pdf", releasePdf: null } } });
  assert.ok(files.get("kit.zip").equals(large) && files.get("sheet.pdf").equals(files.get("press/sheet.pdf")));
  assert.ok(files.get("press-page.zip").length > large.length);
  assert.ok(most <= 16 * 1024 * 1024, `${most} bytes at once`);
});
