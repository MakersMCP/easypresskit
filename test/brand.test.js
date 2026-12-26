"use strict";

// lib/brand.js: the colors, fonts and logos of a brand folder, and what is not taken from one
// that somebody else wrote.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dir, LIB, withParams } = require("./helpers");
const { at, firm } = require("./firms");
const { readBrand, themeOf } = require(path.join(LIB, "brand"));
const { contrast } = require(path.join(LIB, "color"));

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40"/>';
let made = 0;
// A brand folder of these files, by their names.
function folder(files) {
  const place = path.join(dir, `brand-${made++}`);
  for (const [name, held] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(place, name)), { recursive: true });
    fs.writeFileSync(path.join(place, name), typeof held === "string" ? held : JSON.stringify(held));
  }
  return place;
}
const wordsOf = ({ faults }) => faults.map(({ words }) => words);

test("a brand folder that cannot be read ends the run with its own words, beside the other faults of the call", () => {
  const press = path.join(dir, "of-brand.md");
  fs.writeFileSync(press, "# Lanternfish One\n\nA light.\n\n## Facts\n\n- Price: 89 euros\n\n## Pictures\n\n![A light](gone.jpg)\n");
  const large = " ".repeat(4 * 1024 * 1024 + 1);
  for (const [files, words] of [
    [{ "brand.json": `{}${large}` }, /brand\.json: it holds more, and a brand\.json may hold 4 MiB/],
    [{ "brand.json": "{}", "_brand.yml": large }, /_brand\.yml: it holds more, and a _brand\.yml may hold 4 MiB/],
    [{ "brand.json": "[1]" }, /brand\.json holds no brand; give the folder easybrandkit made/],
    [{ "brand.json": "{,}" }, /brand\.json: it is not JSON/],
    [{ "brand.json": Buffer.from([0xff, 0xfe, 0x20]).toString("latin1") + "\ud800" }, /brand\.json: it is not/],
  ]) {
    const run = withParams({ press, brand: folder(files), lang: "en", out: "of-brand" });
    assert.equal(run.status, 2, run.stderr);
    assert.match(run.stderr, words);
    assert.match(run.stderr, /gone\.jpg is not beside/);
    assert.doesNotMatch(run.stderr, /Cannot read properties| of null/);
  }
});

test("a brand folder gives its name, site, fonts, colors and drawn logos, given by itself or by a file of it", () => {
  const place = at("lanternfish", "brand");
  const brand = readBrand(place);
  assert.deepEqual(
    [brand.name, brand.site, brand.heading, brand.body],
    ["Lanternfish", "https://lanternfish.example", "Marlin Sans", "Inter"],
  );
  assert.deepEqual(brand.theme, firm("lanternfish").theme);
  assert.deepEqual(brand.logos, [{ path: path.join(place, "logo-01.svg"), svg: true }]);
  assert.deepEqual([brand.faults, brand.notes, brand.onlyPictures], [[], [], 0]);
  for (const name of ["brand.json", "_brand.yml"]) assert.deepEqual(readBrand(path.join(place, name)).theme, brand.theme);
  const outer = folder({ "brand/brand.json": { name: "Tidewell", background: "#101418" } });
  assert.deepEqual([readBrand(outer).name, readBrand(outer).theme.dark], ["Tidewell", true]);
});

test("without a brand the page is black on white, and a ground that is not told is said once", () => {
  const none = readBrand(null);
  assert.deepEqual([none.name, none.theme.ground, none.theme.ink, none.notes], ["", "#ffffff", "#111111", []]);
  const { notes, theme } = readBrand(folder({ "brand.json": { name: "Tidewell" } }));
  assert.equal(theme.ground, "#ffffff");
  assert.equal(notes.length, 1);
  assert.match(notes[0].words, /^The brand folder does not tell the color of the site's ground, so the page is white\./);
});

test("words read on every ground: an ink that does not is replaced, small words keep 4.5 to 1, paper its 7 to 1", () => {
  for (const ground of ["#ffffff", "#fbf7ef", "#f2b632", "#7a7a7a", "#1a6b45", "#101418", "#000000"]) {
    for (const ink of ["", ground, "#777777", "#ffffff", "#16211e"]) {
      const theme = themeOf({ ground, ink, mark: "#f2b632" });
      assert.ok(contrast(theme.ink, ground) >= 4.5, `${ink} on ${ground}`);
      assert.ok(contrast(theme.soft, ground) >= 4.5 || theme.soft === theme.ink, `${theme.soft} on ${ground}`);
      assert.ok(contrast(theme.paper.ink, "#ffffff") >= 7 && contrast(theme.paper.soft, "#ffffff") >= 4.5);
    }
  }
});

test("the mark is a real color, the one of a button before that of a logo, and never the ground, the ink or a gray", () => {
  const colors = [
    { hex: "#eeeeee", role: "surface" },
    { hex: "#101010", role: "heading" },
    { hex: "#c03a2b", role: "logo" },
    { hex: "#0b5d4b", role: "button" },
  ];
  const yml = 'color:\n  foreground: "#101010"\n  background: "#ffffff"\n';
  assert.equal(readBrand(folder({ "brand.json": { colors }, "_brand.yml": yml })).theme.mark, "#0b5d4b");
  assert.equal(readBrand(folder({ "brand.json": { colors: colors.slice(0, 3) }, "_brand.yml": yml })).theme.mark, "#c03a2b");
  const own = 'color:\n  foreground: "#062a21"\n  background: "#f2b632"\n';
  const page = [{ hex: "#f2b632", role: "button" }, { hex: "#062a21", role: "button" }, colors[2]];
  assert.equal(readBrand(folder({ "brand.json": { colors: page }, "_brand.yml": own })).theme.mark, "#c03a2b");
  assert.equal(readBrand(folder({ "brand.json": { colors: colors.slice(0, 2) }, "_brand.yml": yml })).theme.mark, "#101010");
});

test("the brand's foreground is the words' color from 7 to 1 on, a colored one from 10 to 1; under it the kit's own ink is, and that is said", () => {
  const brand = (foreground, background, colors = []) =>
    readBrand(folder({ "brand.json": { colors }, "_brand.yml": `color:\n  foreground: "${foreground}"\n  background: "${background}"\n` }));
  // The green of a brand's headings, 6.3 to 1 on white.
  const green = brand("#2f6b3d", "#ffffff", [{ hex: "#2f6b3d", role: "heading" }]);
  assert.deepEqual([green.theme.ink, green.theme.paper.ink, green.theme.mark], ["#111111", "#111111", "#2f6b3d"]);
  assert.deepEqual(green.notes.map(({ about, words, once }) => [about, words, once]), [["first",
    "The brand's foreground, #2f6b3d, has a contrast of 6.3:1 with the page's ground, under 10:1 for a color, so the words stand in #111111; " +
      "the brand's color keeps its other places.", true]]);
  // A button's color is the kit's one color before it, and it is that alone where the brand has no other.
  assert.equal(brand("#2f6b3d", "#ffffff", [{ hex: "#c03a2b", role: "button" }]).theme.mark, "#c03a2b");
  assert.equal(brand("#2f6b3d", "#ffffff").theme.mark, "#2f6b3d");
  assert.equal(brand("#3f7d50", "#101418").theme.ink, "#ffffff");
  // A color of 7.3 to 1, and grays: one of 6.9 and one whose channels lie 41 apart, which is a color.
  assert.deepEqual([brand("#2f5d62", "#ffffff").theme.ink, brand("#2f5d62", "#ffffff").notes.length], ["#111111", 1]);
  assert.match(brand("#5a5a5a", "#ffffff").notes[0].words, /contrast of 6\.8:1 with the page's ground, under 7:1, so/);
  assert.deepEqual([brand("#3a4a62", "#ffffff").theme.ink, brand("#394a62", "#ffffff").theme.ink], ["#3a4a62", "#111111"]);
  for (const [ink, ground] of [["#595959", "#ffffff"], ["#062a21", "#f2b632"], ["#9fd3ad", "#101418"], ["#0a2540", "#ffffff"]]) {
    const { theme, notes } = brand(ink, ground);
    assert.deepEqual([theme.ink, notes], [ink, []]);
  }
  // Without the ground's color the page is white, and the foreground is held against that.
  const bare = readBrand(folder({ "_brand.yml": 'color:\n  foreground: "#2f6b3d"\n' }));
  assert.deepEqual([bare.theme.ink, bare.notes.length], ["#111111", 2]);
});

test("a value in another form than the kits write is not taken, and a logo only by a plain name beside brand.json", () => {
  const place = folder({
    "brand.json": {
      name: "Tide\u0000well\nfirm",
      url: "https://user:secret@127.0.0.1:8080/x",
      background: "url(x)",
      colors: [{ hex: "red;}" }, 7, null],
      fonts: { heading: 'A"}</style>', body: ["Inter"] },
      logos: [
        { svg: "../out.svg" },
        { svg: "/etc/hostname" },
        { svg: ".hidden.svg" },
        { svg: "photo.svg", file: "photo.png" },
        { svg: "linked.svg" },
        { svg: "in-page.svg", where: "main" },
        { svg: "on-photo.svg", onPicture: true },
        { svg: "right.svg", where: "footer" },
        "logo",
        null,
      ],
    },
    "photo.svg": "\u0089PNG",
    "in-page.svg": SVG,
    "on-photo.svg": SVG,
    "right.svg": SVG,
    ".hidden.svg": SVG,
  });
  fs.writeFileSync(path.join(place, "..", "out.svg"), SVG);
  if (process.platform !== "win32") fs.symlinkSync(path.join(place, "right.svg"), path.join(place, "linked.svg"));
  const brand = readBrand(place);
  assert.deepEqual([brand.heading, brand.body, brand.site, brand.theme.ground], ["", "", "", "#ffffff"]);
  assert.ok(!/[\u0000\n]/.test(brand.name));
  assert.deepEqual(
    brand.logos.map((one) => path.basename(one.path)),
    ["right.svg"],
  );
  assert.equal(brand.onlyPictures, 5);
});

test("what is no brand folder is told with the way out, and never what stands in the file", () => {
  const secret = "SECRET-7731";
  assert.match(wordsOf(readBrand(path.join(dir, "nowhere")))[0], /^There is no brand folder .*nowhere; give the folder easybrandkit made$/);
  const text = path.join(folder({ "notes.txt": secret }), "notes.txt");
  assert.match(wordsOf(readBrand(text))[0], /notes\.txt is neither a brand folder nor its brand\.json; give the folder easybrandkit made$/);
  assert.match(wordsOf(readBrand(path.dirname(text)))[0], /holds no brand\.json and no _brand\.yml/);
  assert.match(wordsOf(readBrand(folder({ "brand.json": `["${secret}"]` })))[0], /brand\.json holds no brand;/);
  assert.throws(
    () => readBrand(folder({ "brand.json": `{"${secret}` })),
    (err) => Boolean(err.faults) && !err.message.includes(secret),
  );
});
