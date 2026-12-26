"use strict";

// lib/fonts.js: which files of a font folder a kit takes, what they are called on the page,
// the copies for the PDFs without anybody's names, and what is said of them.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { spawnSync } = require("node:child_process");
const { dir, LIB } = require("./helpers");
const { TTF, BUYER, NAMES, bought, woff, woff2 } = require("./made-fonts");
const { readFonts, fontsFor, stackOf, facesCss } = require(path.join(LIB, "fonts"));
const { nameIds } = require(path.join(LIB, "nameless"));

const NO_BRAND = { heading: "", body: "", site: "" };
const OPEN = { status: "open", name: "SIL Open Font License" };
let made = 0;
// A folder as easyfontkit makes it: faces of [family, weight, file, bytes, more CSS].
function folder(faces, license = OPEN) {
  const place = path.join(dir, `fonts-${made++}`);
  fs.mkdirSync(place);
  const css = faces.map(([family, weight, file, bytes, more = ""]) => {
    if (bytes) fs.writeFileSync(path.join(place, file), bytes);
    return `@font-face{font-family:"${family}";font-weight:${weight};src:url("${file}");${more}}`;
  });
  fs.writeFileSync(path.join(place, "fonts.css"), css.join("\n"));
  const families = [...new Set(faces.map(([family]) => family))].map((name) => ({ name, cssNames: [name], roles: [], license }));
  fs.writeFileSync(path.join(place, "fonts.json"), JSON.stringify({ families }));
  return place;
}
const read = (faces, { brand = NO_BRAND, license } = {}) => readFonts(folder(faces, license), { brand });
const wordsOf = ({ notes }) => notes.map(({ words }) => words);

test("a buyer's name and an order number are told of and not quoted, the page gets the file as it is and paper one without them", () => {
  const list = NAMES.map(([id, words]) => [
    id,
    words === BUYER ? "Licensed to Ada Lindqvist, order no. 7731, ada@tidewell.example" : words,
  ]);
  const font = bought({ list });
  for (const bytes of [font, bought({ list, flavor: "OTTO" }), woff(font), woff2(font)]) {
    const fonts = read([["Marlin", 400, "marlin", bytes]], { license: { status: "commercial" } });
    const said = wordsOf(fonts).join("\n");
    for (const what of ["an order number", "the name of who it is licensed to", "a mail address"])
      assert.ok(said.includes(`The font file of Marlin holds ${what}, which goes online with it.`), said);
    assert.ok(!/Ada|7731|tidewell/.test(said + JSON.stringify(fonts.licenses)));
    assert.match(fonts.licenses[0].say, /^Marlin is commercial: put the page online only where your license covers web fonts\.$/);
    const { page, paper, notes } = fontsFor(fonts, { words: "Water", arabic: false });
    assert.ok(page.faces[0].bytes.equals(bytes));
    assert.deepEqual([nameIds(paper.faces[0].bytes), notes], [[1, 2, 4, 6, 16, 17], []]);
    assert.notEqual(paper.faces[0].ext, "woff");
  }
});

test("an open font's own lines, as every one has them, are no buyer", () => {
  const own = "This Font Software is licensed under the SIL Open Font License. Licensed to the user. mail@makers.example";
  assert.deepEqual(
    wordsOf(
      read([
        [
          "Marlin",
          400,
          "a.ttf",
          bought({
            list: [
              [1, "Marlin"],
              [13, own],
            ],
          }),
        ],
      ]),
    ),
    [],
  );
});

test("a file gets a name of its family and weight, so that none is one Windows refuses, and two faces of one file share it", () => {
  const range = (from) => `unicode-range:U+${from}`;
  const { faces } = read([
    ["Marlin", "100 900", "aux.woff2", woff2(TTF)],
    ["Marlin", "100 900", "aux.woff2", null, range("131")],
    ["Marlin", "100 900", "con.ttf", TTF, range("400-4FF")],
  ]);
  assert.deepEqual(
    faces.map(({ file }) => file),
    ["marlin-variable.woff2", "marlin-variable.woff2", "marlin-variable-2.ttf"],
  );
  assert.deepEqual(faces[2].range, [[0x400, 0x4ff]]);
  assert.match(
    facesCss({ faces: faces.slice(2) }, "fonts/"),
    /^@font-face\{font-family:"Marlin";font-weight:100 900;.*unicode-range:U\+400-4FF;/,
  );
});

test("of a family the weights nearest to 400, 600 and 700 are taken, upright ones, and only the parts the words need", () => {
  const parts = [
    ["U+0-FF", "a.ttf"],
    ["U+400-4FF", "b.ttf"],
  ];
  const list = [300, 400, 500, 700].flatMap((weight) =>
    parts.map(([range, file]) => ["Marlin", weight, `${weight}${file}`, TTF, `unicode-range:${range}`]),
  );
  const fonts = read([...list, ["Marlin", 600, "i.ttf", TTF, "font-style:italic"], ["Marlin Mono", 400, "m.ttf", TTF]]);
  assert.deepEqual([...new Set(fonts.faces.map(({ weight }) => weight[0]))], [400, 700, 500]);
  assert.deepEqual([fonts.body.family, fonts.head.weight], ["Marlin", 500]);
  assert.equal(fontsFor(fonts, { words: "Water", arabic: false }).page.faces.length, 3);
  assert.equal(fontsFor(fonts, { words: "Water \u0432\u043e\u0434\u0430", arabic: false }).page.faces.length, 6);
});

test("the brand's fonts are used where they are there, and what is missing is said with the call that brings them", () => {
  const faces = [
    ["Marlin", 400, "a.ttf", TTF],
    ["Inter", 400, "b.ttf", TTF],
  ];
  const brand = { heading: "Inter", body: "marlin", site: "https://lanternfish.example" };
  const fonts = read(faces, { brand });
  assert.deepEqual([fonts.head.family, fonts.body.family, wordsOf(fonts)], ["Inter", "Marlin", []]);
  assert.deepEqual(wordsOf(read(faces.slice(0, 1), { brand })), [
    "The brand's font Inter is not in the font folder; the page uses Marlin.",
  ]);
  const none = readFonts(null, { brand });
  assert.deepEqual(none.faces, []);
  assert.match(wordsOf(none)[0], /^The brand's fonts Inter and marlin are not in this kit; .*\{"url": "https:\/\/lanternfish\.example"\}/);
  assert.ok(wordsOf(none)[0].endsWith("Where it uses fonts that every computer has there is no file to bring, and nothing to do."));
  assert.deepEqual(readFonts(null, { brand: { ...brand, heading: "system-ui", body: "Sans-Serif" } }).notes, []);
});

// A folder as easyfontkit makes it of a site that sends no font: no rule in fonts.css, and in
// fonts.json what it knows of each family.
function withoutFiles(families) {
  const place = path.join(dir, `fonts-${made++}`);
  fs.mkdirSync(place);
  fs.writeFileSync(path.join(place, "fonts.css"), ':root { --font-heading: "Tidewell Serif", serif; }');
  if (families) fs.writeFileSync(path.join(place, "fonts.json"), JSON.stringify({ families }));
  return readFonts(place, { brand: NO_BRAND }).faults.map(({ words }) => words);
}

test("a font folder of a site that sends no font is refused with leaving it out, and never with making it again", () => {
  const system = ["Tidewell Serif", "Tidewell Sans"].map((name) => ({ name, license: { status: "system" }, files: [] }));
  const none = "The font folder has no font file a page can have";
  assert.deepEqual(withoutFiles(system), [
    `${none}: its fonts.json says that the site sends none and uses fonts of the visitor's computer, ` +
      'Tidewell Serif and Tidewell Sans. Leave "fonts" out',
  ]);
  const likely = `${none}. Most likely the site uses fonts that every computer has, and there is no file to bring: then leave "fonts" out`;
  for (const families of [null, [], [...system, { name: "Marlin", license: { status: "open" } }], "none"])
    assert.deepEqual(withoutFiles(families), [likely]);
});

test("a broken file is left out and named, and a folder without one that is right is refused", () => {
  const broken = woff2(TTF);
  broken.fill(7, broken.length - 900, broken.length - 300);
  const fonts = read([
    ["Marlin", 400, "a.ttf", TTF],
    ["Marlin", 700, "broken.woff2", broken],
  ]);
  assert.deepEqual(
    fonts.faces.map(({ weight }) => weight[0]),
    [400],
  );
  assert.match(wordsOf(fonts)[0], /^fonts\.css names a file that is no font or is damaged: broken\.woff2\. The kit does without\.$/);
  assert.match(
    read([["Marlin", 400, "a.woff2", Buffer.from("no font")]]).faults[0].words,
    /^The font folder has no font file a page can have; make it again with easyfontkit, or leave "fonts" out$/,
  );
});

test("a font whose names cannot be emptied goes into no PDF, and that is said", () => {
  const fonts = read([["Marlin", 400, "a.ttf", TTF]]);
  const cut = { ...fonts, faces: [{ ...fonts.faces[0], bytes: TTF.subarray(0, 3000) }] };
  const { page, paper, notes } = fontsFor(cut, { words: "Water", arabic: false });
  assert.deepEqual([page.faces.length, paper.faces, paper.body], [1, [], null]);
  assert.match(notes[0].words, /^The names inside the font files could not be emptied, so the PDFs are set in the system's font/);
  assert.match(
    fontsFor({ ...fonts, faces: [] }, { words: "\u0645", arabic: true }).notes[0].words,
    /copied out of them they can come in the wrong order/,
  );
});

// A WOFF2 of one table whose packed part is `body` and which says it holds `long` bytes.
function packed(body, long) {
  const seven = [];
  for (let left = long; left; left = Math.floor(left / 128)) seven.unshift(left % 128 | (seven.length ? 128 : 0));
  const rows = Buffer.from([5, ...seven]);
  const head = Buffer.alloc(48);
  head.write("wOF2\0\x01\0\0", "latin1");
  head.writeUInt16BE(1, 12);
  head.writeUInt32BE(long + 28, 16);
  head.writeUInt32BE(body.length, 20);
  head.writeUInt32BE(48 + rows.length + body.length, 8);
  return Buffer.concat([head, rows, body]);
}

test("a font of some KB that unpacks to 1.5 GB ends with a refusal, in a process of 400 MB", { timeout: 60_000 }, async () => {
  const brotli = zlib.createBrotliCompress({
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_LGWIN]: 24 },
  });
  const body = [];
  brotli.on("data", (part) => body.push(part));
  const zeros = Buffer.alloc(1e6);
  for (let at = 0; at < 1500; at++) if (!brotli.write(zeros)) await new Promise((done) => brotli.once("drain", done));
  brotli.end();
  await new Promise((done) => brotli.once("end", done));
  const bomb = packed(Buffer.concat(body), 1.5e9);
  assert.ok(bomb.length < 10_000, `${bomb.length} bytes`);
  const place = folder([["Marlin", 400, "marlin.woff2", bomb]]);
  const run = `const { readFonts } = require(${JSON.stringify(path.join(LIB, "fonts"))});
    try { readFonts(${JSON.stringify(place)}, { brand: { heading: "", body: "", site: "" } }); } catch (err) { console.log(err.message); }
    console.log(process.resourceUsage().maxRSS);`;
  const { stdout, stderr } = spawnSync(process.execPath, ["-e", run], { encoding: "utf8", timeout: 40_000 });
  const [said, held] = stdout.trim().split("\n");
  assert.equal(said, "The font file marlin.woff2 unpacks to more than 64 MB; give another font", stderr);
  assert.ok(Number(held) < 400_000, `${held} KB`);
});

test("more files than a page can use are refused with their number", () => {
  const many = Array.from({ length: 601 }, (_, at) => [
    "Marlin",
    400,
    "a.ttf",
    at ? null : TTF,
    `unicode-range:U+${(0x100 + at).toString(16)}`,
  ]);
  assert.throws(() => read(many), /^Faults: The font folder has 601 files for the page's fonts; a kit takes 24, or 600 parts/);
});

test("the system's fonts of a language stand behind the brand's, and before it where that has none of its letters", () => {
  const body = { family: "Marlin", weight: 400 };
  assert.match(stackOf(body, "ar"), /^"Marlin","Noto Sans Arabic",/);
  assert.match(stackOf(body, "ar", { systemFirst: true }), /^"Noto Sans Arabic",.*"Marlin",/);
  assert.match(stackOf(null, "zh-Hant-TW"), /^"PingFang TC"/);
  assert.match(stackOf(null, "en"), /^system-ui,/);
});
