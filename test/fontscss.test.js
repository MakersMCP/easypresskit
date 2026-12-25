"use strict";

// lib/fontscss.js: a fonts.css read as a browser reads it, and what it names outside its folder.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dir, LIB, inTime } = require("./helpers");
const { TTF } = require("./made-fonts");
const { readFontsCss, familyIn, familyOf } = require(path.join(LIB, "fontscss"));

let made = 0;
function folder(css, files = {}) {
  const place = path.join(dir, `css-${made++}`);
  for (const [name, held] of Object.entries({ "fonts.css": css, ...files })) {
    fs.mkdirSync(path.dirname(path.join(place, name)), { recursive: true });
    fs.writeFileSync(path.join(place, name), held);
  }
  return place;
}

test("a face is read with its family, weights, slope and range, whatever quotes, escapes and remarks stand in it", () => {
  const css = `/* @font-face { font-family: "No" } */
@font-face { font-family: 'Brand & Sans'; src: local("x;}"), url("files/a(1).ttf") format("truetype"); font-weight: 100 900;
  font-style: oblique; unicode-range: U+0-FF, U+131; font-stretch: 75% 100% }
@FONT-FACE{font-family:Two  Words;src:url( files/b\\29 .ttf );font-weight:bold;unicode-range:url(x)}
:root { --font-heading: "Two Words", serif; --font-body: 'Brand & Sans' }`;
  const { faces, roles } = readFontsCss(folder(css, { "files/a(1).ttf": TTF, "files/b).ttf": TTF }));
  const [one, two] = faces;
  assert.deepEqual(
    [one.family, one.name, one.weight, one.italic, one.css, one.stretch, one.ext],
    ["Brand & Sans", "files/a(1).ttf", [100, 900], true, "U+0-FF, U+131", "75% 100%", "ttf"],
  );
  assert.deepEqual([two.family, two.name, two.weight, two.italic, two.css], ["Two Words", "files/b).ttf", [700, 700], false, ""]);
  assert.deepEqual(roles, { heading: "Two Words", body: "Brand & Sans" });
});

test("nothing outside the folder is opened, by a path, a link or an address, and a file is what its first bytes say", () => {
  const face = (src) => `@font-face{font-family:A;src:url("${src}")}`;
  const outside = path.join(dir, "outside.ttf");
  fs.writeFileSync(outside, TTF);
  const names = [
    "../outside.ttf",
    outside,
    "https://tidewell.example/a.ttf",
    "gone.ttf",
    "film.woff2",
    "%2e%2e/outside.ttf",
    "right.woff2",
  ];
  const place = folder(names.map(face).join("\n") + face("linked.ttf"), { "film.woff2": "\0\0\0 ftypisom", "right.woff2": TTF });
  if (process.platform !== "win32") fs.symlinkSync(outside, path.join(place, "linked.ttf"));
  const read = readFontsCss(place);
  assert.deepEqual(
    read.faces.map(({ name, ext }) => [name, ext]),
    [["right.woff2", "ttf"]],
  );
  assert.equal(read.outside, process.platform === "win32" ? 3 : 4);
  assert.deepEqual(read.broken, ["film.woff2"]);
  assert.ok(read.missing.includes("gone.ttf"));
});

test("fonts.json tells the license by the family's own name or the one CSS has for it, and a broken one tells none", () => {
  const kit = {
    families: [
      { name: "Inter", cssNames: ["Inter Variable"], roles: ["body", 7], license: { status: "open", name: "SIL Open Font License" } },
    ],
  };
  assert.deepEqual(familyIn(kit, "inter variable"), { roles: ["body"], status: "open", name: "SIL Open Font License", maker: "" });
  assert.equal(familyIn(kit, "Marlin"), null);
  assert.equal(readFontsCss(folder("", { "fonts.json": "{" })).kit, null);
});

test("a family that could end a rule of the page's CSS is none", () => {
  for (const wrong of ['A"}body{', "A</style>", "A\\", "Brand; Sans", 7, ""]) assert.equal(familyOf(wrong), "", String(wrong));
  assert.equal(familyOf(" Brand &\nSans "), "Brand & Sans");
});

test("a font folder that is none is told by its name, and a stylesheet of 4 MB without an end is read once", () => {
  const refused = (given) =>
    assert.throws(
      () => readFontsCss(given),
      (err) => /^(There is no font folder|.* holds no fonts\.css|.* is neither)/.test(err.message),
    );
  refused(path.join(dir, "gone"));
  refused(dir);
  refused(path.join(folder("", { "a.txt": "x" }), "a.txt"));
  for (const open of ["{", '"', "url(", "/*", "\\", "@font-face{a:"]) {
    const made = folder(open.repeat(Math.floor(2e6 / open.length)));
    // 2 MB of one sign; the slowest took a second of the thread, and its time grows with the length alone.
    assert.ok(inTime(4000, () => readFontsCss(made)), open);
  }
});
