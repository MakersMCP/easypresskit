"use strict";

// The fonts of a kit in the real Chrome: what a PDF carries of them, in which order Arabic words
// come out of it, and which letters a font has not.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { dir, LIB, WITHOUT_CHROME } = require("./helpers");
const { TTF, bought, woff, woff2 } = require("./made-fonts");
const { studio } = require(path.join(LIB, "chrome"));
const { readFonts, fontsFor, withoutLetters, facesCss } = require(path.join(LIB, "fonts"));
const { quiet } = require(path.join(LIB, "quietpdf"));
const { pagesOf } = require(path.join(LIB, "pdf"));

const chrome = { skip: WITHOUT_CHROME, timeout: 60_000 };
let browser;
test.before(async () => {
  if (!WITHOUT_CHROME) browser = await studio();
});
test.after(() => browser && browser.close());

let made = 0;
function read(name, bytes) {
  const place = path.join(dir, `set-${made++}`);
  fs.mkdirSync(place);
  fs.writeFileSync(path.join(place, name), bytes);
  fs.writeFileSync(path.join(place, "fonts.css"), `@font-face{font-family:"Marlin";src:url("${name}")}`);
  return readFonts(place, { brand: { heading: "", body: "", site: "" } });
}
const filesOf = ({ faces }) => Object.fromEntries(faces.map(({ file, bytes, mime }) => [`fonts/${file}`, { bytes, mime }]));
const asPrinted = (pdf) => pdf;
const quieted = (pdf) => quiet(pdf, { title: "Water", day: "2027-02-01" });
async function printed(fonts, words, { more = "", after = quieted } = {}) {
  const style = `<style>${facesCss(fonts, "fonts/")}body{font:20px "Marlin"}</style>`;
  const html = `<!doctype html><title>Water</title>${style}<body ${more}><p>${words}</p>`;
  const page = await browser.openPage(html, { width: 600, height: 400, files: filesOf(fonts) });
  const pdf = await page.print();
  await page.close();
  return after(pdf);
}
// All a PDF holds, its packed parts unpacked.
function insideOf(pdf) {
  const text = pdf.toString("latin1");
  const parts = [...text.matchAll(/(?<!end)stream\r?\n/g)].map(({ index, 0: { length } }) => {
    try {
      return zlib.inflateSync(pdf.subarray(index + length), { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString("latin1");
    } catch {
      return "";
    }
  });
  return [text, ...parts].join("\n");
}

test("no PDF holds a buyer's name, whatever kind the font file is, and it is set in that font", chrome, async () => {
  const font = bought();
  for (const [name, bytes] of [
    ["a.ttf", font],
    ["a.woff", woff(font)],
    ["a.woff2", woff2(font)],
  ]) {
    const { paper } = fontsFor(read(name, bytes), { words: "Lanternfish", arabic: false });
    // As Chrome printed it, since quietpdf.js would take a name out of it as well.
    const inside = insideOf(await printed(paper, "Lanternfish", { after: asPrinted }));
    assert.match(inside, /\/FontName \/[A-Z]{6}\+\S*Lantern/, name);
    for (const words of ["Ada", "7731", "L\0i\0c\0e\0n\0s", "\0A\0d\0a"]) assert.ok(!inside.includes(words), `${name} ${words}`);
  }
});

test("the font as it was given would carry the name into the PDF, and quietpdf.js takes it out there too", chrome, async () => {
  const { page } = fontsFor(read("a.ttf", bought()), { words: "Lanternfish", arabic: false });
  const pdf = await printed(page, "Lanternfish", { after: asPrinted });
  assert.ok(insideOf(pdf).includes("\0A\0d\0a"));
  assert.ok(!insideOf(quieted(pdf)).includes("\0A\0d\0a"));
});

test("the letters a font has not are told, and those no font of the computer has", chrome, async () => {
  const fonts = read("a.ttf", TTF);
  const words = "Water 2027 \u0416 \u{50005} \u{1f41f}";
  const { none, missing, arabicBody } = await withoutLetters(browser, fonts, words);
  assert.deepEqual([none, arabicBody], [["\u{50005}"], false]);
  assert.deepEqual(
    missing.Marlin.filter((letter) => letter !== "\u{1f41f}"),
    ["\u0416"],
  );
});

test("a font file Chrome cannot read ends the run in words", chrome, async () => {
  const fonts = read("a.ttf", TTF);
  const cut = { ...fonts, faces: [{ ...fonts.faces[0], bytes: Buffer.from(TTF).fill(0, 200, 4000) }] };
  await assert.rejects(withoutLetters(browser, cut, "Water"), /Chrome cannot read a font file of Marlin: it is cut off or damaged/);
});

// A font of this computer with the ready made forms; none is in the repository.
const NASKH = "/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf";
const arabic = { ...chrome, skip: WITHOUT_CHROME || (!fs.existsSync(NASKH) && "needs Noto Naskh Arabic on this computer") };
test("Arabic words come out of the PDF in their order once the ready made forms are cut out, as TTF and as WOFF2", arabic, async () => {
  const words =
    "\u062a\u0637\u0628\u064a\u0642 \u064a\u0639\u0644\u0645 \u0627\u0644\u0623\u0637\u0641\u0627\u0644 " +
    "\u0643\u062a\u0627\u0628\u0629 \u0627\u0644\u062d\u0631\u0648\u0641";
  const [tight, plain] = [(text) => text.replace(/\s/g, ""), fs.readFileSync(NASKH)];
  // What a PDF says a letter stands for, where it names a ready made form: a reader that takes
  // the words from there can get them backwards.
  const FORM = /<(?:FB[5-9A-F]|F[CD][0-9A-F]|FE[7-9A-F])[0-9A-F]>/i;
  const print = (fonts) => printed(fonts, words, { more: 'dir="rtl" lang="ar"' });
  for (const [name, bytes] of [
    ["a.ttf", plain],
    ["a.woff2", woff2(plain)],
  ]) {
    const { page, paper } = fontsFor(read(name, bytes), { words, arabic: true });
    const pdf = await print(paper);
    assert.equal(tight(pagesOf(pdf)[0].words), tight(words), name);
    assert.ok(!FORM.test(insideOf(pdf)), name);
    assert.ok(FORM.test(insideOf(await print(page))), `${name} as it was given`);
  }
});
