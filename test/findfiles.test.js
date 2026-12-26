"use strict";

// lib/findfiles.js: the files press.md names, found by their names and told by their
// first bytes, each refusal with its line and none with what only the user may see.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dir, LIB } = require("./helpers");
const made = require("./made-pictures");
const { findFiles } = require(path.join(LIB, "pictures"));
const { TOGETHER_MOST } = require(path.join(LIB, "findfiles"));
const { digest } = require(path.join(LIB, "files"));

const { latin, jpeg, png, webp, heic, exif, app1, u16, u32, pngPart, riffPart } = made;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><path d="M0 0h2v2z"/></svg>';

let count = 0;
function folder(files) {
  const at = path.join(dir, `found-${++count}`);
  for (const [name, bytes] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(at, name)), { recursive: true });
    fs.writeFileSync(path.join(at, name), bytes);
  }
  return at;
}
const asked = (...refs) => refs.map((ref, n) => ({ ref, caption: "A lamp", credit: "", at: 10 + n }));
function found(base, { pictures = [], logos = [], people = [], film = null, files = [], brand = null, before = null } = {}) {
  const press = { pictures: asked(...pictures), logos: asked(...logos), people, film };
  return findFiles(press, { base, files, brand, before, names: { press: "press.md" } });
}
const saidOf = (base, name, more) => found(base, { pictures: [name], ...more }).faults.map(({ words }) => words).join("; ");
// A JPEG or a PNG whose head names these sides, with nothing of them coded.
const sided = (w, h) => {
  const bytes = png();
  const head = pngPart("IHDR", Buffer.concat([u32(w), u32(h), bytes.subarray(24, 29)]));
  return Buffer.concat([bytes.subarray(0, 8), head, bytes.subarray(33)]);
};

test("a picture is found beside press.md, in a folder of files, by its place there and by its name there", () => {
  const base = folder({ "press.md": "", "lamp.jpg": jpeg(), "own/deep.png": png() });
  const other = folder({ "in the rain.png": png({ w: 9 }), "customer-until-march.jpg": jpeg({ lines: 7 }) });
  const files = [other, path.join(other, "customer-until-march.jpg")];
  const named = ["lamp.jpg", "./own/deep.png", "in the rain.png", "2"];
  const { pictures, faults } = found(base, { pictures: named, files });
  assert.deepEqual(faults, []);
  const called = ["lamp.jpg", "own/deep.png", "in the rain.png", "picture 2"];
  assert.deepEqual(pictures.map((one) => one.called), called);
  const [lamp, , , second] = pictures;
  assert.deepEqual([lamp.kind, lamp.w, lamp.h, lamp.at, lamp.person, lamp.size, lamp.name], ["jpeg", 8, 8, 10, null, jpeg().length, ""]);
  assert.equal(lamp.sha256, digest(jpeg()));
  assert.equal(lamp.source, lamp.sha256);
  assert.equal(second.path, fs.realpathSync(files[1]));
  const [byName] = found(base, { pictures: ["customer-until-march.jpg"], files }).pictures;
  assert.deepEqual([byName.called, byName.path], ["customer-until-march.jpg", second.path]);
});

test("a name is found in either form of its letters, with any kind of space, and with %20 where no file has it so", () => {
  const base = folder({
    "Caf\u0065\u0301.png": png(), "Shot 10\u202fPM.png": png({ w: 7 }), "a%20b.png": png({ w: 6 }), "a b.png": png({ w: 9 }),
    "c d.png": png({ w: 5 }),
  });
  const { pictures, faults } = found(base, { pictures: ["Caf\u00e9.png", "Shot 10 PM.png", "a%20b.png", "c%20d.png", "100%.png"] });
  assert.deepEqual(faults.map(({ words, line }) => [words, line]), [
    ["100%.png is not beside press.md; write its name as it is, or give its folder in files", 14],
  ]);
  assert.deepEqual(pictures.map(({ w }) => w), [8, 7, 6, 5]);
});

test("a file called 3 is ./3, and the number alone a place in files", () => {
  const base = folder({ 3: jpeg() });
  assert.equal(saidOf(base, "3"), "there is no number 3 in files, which has 0");
  assert.equal(found(base, { pictures: ["./3"] }).pictures[0].called, "3");
  assert.equal(saidOf(base, "1", { files: [base] }), "number 1 in files is a folder; name the file in it");
});

const noLinks = process.platform === "win32";
test("a name that is nowhere, an address, a whole path, one that goes up and a link that leads out are refused", { skip: noLinks }, () => {
  const outside = folder({ "secret.jpg": jpeg() });
  const base = folder({ "lamp.jpg": jpeg() });
  fs.symlinkSync(path.join(outside, "secret.jpg"), path.join(base, "link.jpg"));
  fs.symlinkSync(outside, path.join(base, "way"));
  fs.symlinkSync(path.join(base, "lamp.jpg"), path.join(base, "inside.jpg"));
  const nowhere = /^bowl\.jpg is neither beside press\.md nor in files, which has 1; name it by its place there/;
  assert.match(saidOf(base, "bowl.jpg", { files: [outside] }), nowhere);
  assert.match(saidOf(base, "https://lanternfish.example/a.jpg"), /download it and name the file$/);
  assert.match(saidOf(base, "../secret.jpg"), /leads elsewhere/);
  assert.match(saidOf(base, path.join(outside, "secret.jpg")), /leads elsewhere/);
  assert.match(saidOf(base, "link.jpg"), /^link\.jpg is a link that leads out/);
  assert.match(saidOf(base, "way/secret.jpg"), /^way\/secret\.jpg is a link that leads out/);
  assert.equal(found(base, { pictures: ["inside.jpg"] }).faults.length, 0);
  assert.match(saidOf(base, "lamp.jpg", { files: [path.join(base, "none")] }), /^files: there is nothing at /);
});

test("each kind of file that is no picture is refused with the way out", () => {
  const moving = webp({ flags: 2, more: [riffPart("ANIM", Buffer.alloc(6))] });
  const cases = {
    "a.heic": [heic(), /is a HEIC photo, .*On an iPhone: .*On a Mac: .*On Linux: /],
    "a.avif": [Buffer.concat([u32(24), latin("ftypavif"), Buffer.alloc(12)]), /is an AVIF picture/],
    "a.tif": [latin("II*\0 and more"), /is a TIFF or a raw photo/],
    "a.psd": [latin("8BPS and more"), /is a Photoshop file/],
    "a.pdf": [latin("%PDF-1.7 and more"), /is a PDF/],
    "a.gif": [latin("GIF89a and more"), /is a GIF/],
    "a.zip": [latin("PK\x03\x04 and more"), /is a ZIP/],
    "a.svg": [SVG, /is a drawing; put it under "## Logos"/],
    "a.mp4": [Buffer.concat([u32(16), latin("ftypisom"), Buffer.alloc(8)]), /is a film; it goes under "## Film"/],
    "a.txt": [latin("words, words and words"), /is no picture that can be read/],
    "none.jpg": [Buffer.alloc(0), /is empty/],
    "moving.webp": [moving, /is a moving picture/],
    "cut.jpg": [jpeg().subarray(0, -2), /is cut short or broken/],
    "crowd.png": [png({ before: Array.from({ length: 50_000 }, () => pngPart("abCd", Buffer.alloc(0))) }),
      /is made of more parts than any/],
    "cut.png": [png().subarray(0, -8), /is cut short or broken/],
    "passes.jpg": [made.passes(3000), /^passes\.jpg is written in 3,000 passes, which no browser draws; save it anew$/],
    "more.jpg": [made.passes(101), /^more\.jpg is written in 101 passes, /],
  };
  const base = folder(Object.fromEntries(Object.entries(cases).map(([name, [bytes]]) => [name, bytes])));
  for (const [name, [, words]] of Object.entries(cases)) {
    const said = saidOf(base, name);
    assert.match(said, words);
    assert.ok(said.startsWith(`${name} `), said);
  }
});

test("a JPEG of 99 passes is taken, and one more is refused as a picture, a portrait and a logo", () => {
  const base = folder({ "a.jpg": made.passes(99), "b.jpg": made.passes(100) });
  const people = (ref) => [{ name: "Ada Lind", portrait: asked(ref)[0] }];
  assert.deepEqual(found(base, { pictures: ["a.jpg"], logos: ["a.jpg"], people: people("a.jpg") }).faults, []);
  const { faults } = found(base, { pictures: ["b.jpg"], logos: ["b.jpg"], people: people("b.jpg") });
  assert.deepEqual(faults.map(({ words }) => words), Array(3).fill("b.jpg is written in 100 passes, which no browser draws; save it anew"));
});

test("sides, pixels, all pictures together and the length of a file have a bound", () => {
  const base = folder({
    "long.png": sided(100, 16384), "wide.png": sided(16384, 100), "large.png": sided(10000, 6100),
    ...Object.fromEntries(Array.from({ length: 38 }, (_, i) => [`${i}.png`, Buffer.concat([sided(5000, 4000), Buffer.from([i])])])),
  });
  assert.equal(saidOf(base, "long.png"), "long.png is 16,384 px high; cut it into parts");
  assert.equal(saidOf(base, "wide.png"), "wide.png is 16,384 px wide; cut it into parts");
  assert.equal(saidOf(base, "large.png"), "large.png has 10,000 by 6,100 pixels; 60 million are the most, so export it smaller");
  const many = (n) => found(base, { pictures: Array.from({ length: n }, (_, i) => `${i}.png`) }).faults.map(({ words }) => words);
  assert.equal(TOGETHER_MOST, 750e6);
  assert.deepEqual(many(37), []);
  assert.match(many(38).join(), /^the pictures have 760 million pixels together; 750 million are the most/);
  const huge = path.join(base, "huge.jpg");
  fs.writeFileSync(huge, jpeg());
  fs.truncateSync(huge, 64e6 + 1);
  assert.equal(saidOf(base, "huge.jpg"), "huge.jpg holds 65 MB; 64 MB are the most, so export it smaller");
});

test("a turned photo has the sides it is seen with", () => {
  const turned = jpeg({ lines: 16, before: [app1(exif({ first: [[0x0112, "short", 6]] }))] });
  const { pictures } = found(folder({ "a.jpg": turned }), { pictures: ["a.jpg"] });
  assert.deepEqual([pictures[0].w, pictures[0].h], [16, 8]);
});

test("portraits come behind the pictures, each with its person", () => {
  const base = folder({ "lamp.jpg": jpeg(), "ada.png": png() });
  const portrait = { ref: "ada.png", caption: "Ada Lind", credit: "", at: 30 };
  const people = [{ name: "Kai Tan", portrait: null }, { name: "Ada Lind", portrait }];
  const { pictures } = found(base, { pictures: ["lamp.jpg"], people });
  assert.deepEqual(pictures.map(({ called, person, at }) => [called, person, at]), [["lamp.jpg", null, 10], ["ada.png", 1, 30]]);
});

test("one picture under two names is taken once, and both lines are told; a portrait may be one of the pictures", () => {
  const base = folder({ "lamp.jpg": jpeg(), "copy.jpg": jpeg(), "other.png": png() });
  const portrait = { ref: "lamp.jpg", caption: "Ada Lind", credit: "", at: 30 };
  const { pictures, notes } = found(base, { pictures: ["lamp.jpg", "other.png", "copy.jpg"], people: [{ name: "Ada Lind", portrait }] });
  assert.deepEqual(pictures.map(({ called, person }) => [called, person]), [["lamp.jpg", null], ["other.png", null], ["lamp.jpg", 0]]);
  assert.deepEqual(notes.map(({ about, words, line }) => [about, words, line]), [
    ["read", "lamp.jpg in line 10 and copy.jpg in line 12 are the same picture; it was taken once, as line 10 has it.", 12],
  ]);
});

test("a logo may be an SVG, a PNG or a JPEG, and those of the brand are taken where none is named", () => {
  const head = '<?xml version="1.0"?><!-- drawn --><!DOCTYPE svg [<!ENTITY a "b">]>';
  const base = folder({ "a.svg": head + SVG, "a.webp": webp(), "a.png": png(), "big.svg": SVG.padEnd(2e6 + 1) });
  const { logos, faults } = found(base, { logos: ["a.svg", "a.png", "a.webp", "big.svg"] });
  assert.deepEqual(logos.map(({ kind, w, fromBrand }) => [kind, w, fromBrand]), [["svg", null, false], ["png", 8, false]]);
  assert.match(faults[0].words, /^a\.webp is a WebP, .*give the logo as SVG or PNG$/);
  assert.equal(faults[1].words, "big.svg holds 3 MB; 2 MB are the most, so export it simpler");
  const five = [1, 2, 3, 4, 5].map((n) => [`logo-${n}.svg`, SVG]);
  const shelf = folder({ ...Object.fromEntries(five), "logo.png": png() });
  const of = (...names) => ({ logos: names.map((name) => ({ path: path.join(shelf, name), svg: name.endsWith(".svg") })) });
  const taken = found(base, { brand: of(...five.map(([name]) => name)) });
  const four = [1, 2, 3, 4].map((n) => [`logo-${n}.svg`, null, true]);
  assert.deepEqual(taken.logos.map(({ called, at, fromBrand }) => [called, at, fromBrand]), four);
  assert.equal(found(base, { logos: ["a.svg"], brand: of("logo-1.svg") }).logos.length, 1);
  const cut = found(base, { brand: of("logo.png") });
  assert.equal(cut.logos.length, 0);
  assert.match(cut.notes[0].words, /cut out of a page; ask for the original file as SVG/);
});

test("a film is told by its boxes, has a bound and is no picture", () => {
  const film = Buffer.concat([u32(16), latin("ftypqt  "), Buffer.alloc(4)]);
  const base = folder({ "a.mov": film, "a.jpg": jpeg(), "long.mp4": film });
  const one = (ref) => ({ ref, link: false, caption: "", credit: "", at: 40 });
  assert.equal(found(base, { film: one("a.mov") }).film.kind, "mov");
  assert.equal(found(base, { film: one("a.mov") }).film.sha256, digest(film));
  assert.match(found(base, { film: one("a.jpg") }).faults[0].words, /is a picture; it goes under "## Pictures"/);
  fs.truncateSync(path.join(base, "long.mp4"), 200e6 + 1);
  assert.match(found(base, { film: one("long.mp4") }).faults[0].words, /^long\.mp4 holds 201 MB; 200 MB are the most/);
  assert.equal(found(base, { film: { ref: "https://lanternfish.example/f", link: true, at: 40 } }).film, null);
});

test("a file an earlier kit had is known by what it was made from and by what was made of it", () => {
  const base = folder({ "a.jpg": jpeg(), "b.png": png() });
  const source = digest(latin("the photo it was"));
  const files = [
    { name: "press/pictures/web/lamp-800.webp", source: digest(jpeg()), of: "lamp.jpg", sha256: digest(latin("x")) },
    { name: "press/pictures/lamp.jpg", source: digest(jpeg()), sha256: digest(latin("y")) },
    { name: "press/pictures/bowl.png", source, sha256: digest(png()) },
  ];
  const before = { given: null, record: { files } };
  const { pictures } = found(base, { pictures: ["a.jpg", "b.png"], before });
  assert.deepEqual(pictures.map(({ name }) => name), ["lamp.jpg", "bowl.png"]);
  assert.deepEqual(pictures.map((one) => one.source), [digest(jpeg()), source]);
  // A record is a file of somebody's: a name with a way in it is none.
  for (const name of ["press/pictures/..", "press/pictures/a\\b.jpg", "press/pictures/a\u202eb.jpg", 7]) {
    const odd = { given: null, record: { files: [{ name, source: digest(jpeg()), sha256: "x" }] } };
    assert.equal(found(base, { pictures: ["a.jpg"], before: odd }).pictures[0].name, "", String(name));
  }
});
