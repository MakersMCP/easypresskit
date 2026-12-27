"use strict";

// Which letters of a kit its fonts have not, and which no font of this computer has, asked in
// Chrome: a font answers that itself, and no table of it has to be read here. After
// easycarouselkit's lib/page.js.

const { refusal } = require("./faults");
const { escapeHtml } = require("./inline");
const { stackOf, stacksOnPaper } = require("./fonts");
const { signsFor } = require("./signs");
const { fontsDrawn, standFor } = require("./stand");
const { arabicIn, clusters } = require("./text");

// ─── the font that has every letter ───────────────────────────────────────

const u16 = (...values) => {
  const bytes = Buffer.alloc(values.length * 2);
  values.forEach((value, at) => bytes.writeUInt16BE(value & 0xffff, at * 2));
  return bytes;
};
const u32 = (...values) => {
  const bytes = Buffer.alloc(values.length * 4);
  values.forEach((value, at) => bytes.writeUInt32BE(value >>> 0, at * 4));
  return bytes;
};
const padded = (bytes) => Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
const checksum = (bytes) => {
  const whole = padded(bytes);
  let sum = 0;
  for (let at = 0; at < whole.length; at += 4) sum = (sum + whole.readUInt32BE(at)) >>> 0;
  return sum;
};

// A font of some 700 bytes, made here, with one empty glyph for every code point, as wide
// as `advance` says (1,000 is the height of the letters). Named behind another font it
// draws what that one lacks, so that a letter the other has not is told by its width, on
// every system, with no font file read and no program asked.
function probeFont(family, advance) {
  const texts = [[1, family], [2, "Regular"], [3, family], [4, family], [5, "Version 1.0"], [6, family]];
  const names = texts.map(([id, text]) => [id, Buffer.from(text, "utf16le").swap16()]);
  let at = 0;
  const records = names.map(([id, bytes]) => {
    const record = u16(3, 1, 0x409, id, bytes.length, at);
    at += bytes.length;
    return record;
  });
  // Format 13 of cmap gives many code points one glyph: all of them but the surrogates.
  const groups = [[0x20, 0xd7ff, 1], [0xe000, 0x10ffff, 1]];
  const letters = Buffer.concat([u16(13, 0), u32(16 + groups.length * 12, 0, groups.length), ...groups.map((group) => u32(...group))]);
  const tables = {
    "OS/2": Buffer.concat([
      u16(4, advance, 400, 5, 0, 650, 700, 0, 140, 650, 700, 0, 480, 50, 250, 0), Buffer.alloc(10),
      u32(0xffffffff, 0xffffffff, 0xffffffff, 0xffffffff), Buffer.from("KIT "),
      u16(0x40, 0x20, 0xffff, 800, -200, 0, 800, 200), u32(1, 0), u16(500, 700, 0, 0x20, 1),
    ]),
    cmap: Buffer.concat([u16(0, 1, 3, 10), u32(12), letters]),
    glyf: Buffer.alloc(4),
    head: Buffer.concat([u32(0x00010000, 0x00010000, 0, 0x5f0f3cf5), u16(3, 1000), u32(0, 0, 0, 0), u16(0, 0, 0, 0, 0, 8, 2, 0, 0)]),
    hhea: Buffer.concat([u32(0x00010000), u16(800, -200, 0, advance, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 2)]),
    hmtx: u16(advance, 0, advance, 0),
    loca: u16(0, 0, 0),
    maxp: Buffer.concat([u32(0x00010000), u16(2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)]),
    name: Buffer.concat([u16(0, names.length, 6 + names.length * 12), ...records, ...names.map(([, bytes]) => bytes)]),
    post: Buffer.concat([u32(0x00030000, 0), u16(0, 0), u32(0, 0, 0, 0, 0)]),
  };
  const tags = Object.keys(tables).sort();
  const [step, range] = [Math.floor(Math.log2(tags.length)), 16 << Math.floor(Math.log2(tags.length))];
  let offset = 12 + tags.length * 16;
  const entries = tags.map((tag) => {
    const entry = Buffer.concat([Buffer.from(tag.padEnd(4)), u32(checksum(tables[tag]), offset, tables[tag].length)]);
    offset += padded(tables[tag]).length;
    return entry;
  });
  const top = u16(tags.length, range, step, tags.length * 16 - range);
  const font = Buffer.concat([u32(0x00010000), top, ...entries, ...tags.map((tag) => padded(tables[tag]))]);
  // The head's own field makes the sum of the whole file what the format asks for.
  const head = font.readUInt32BE(12 + tags.indexOf("head") * 16 + 8);
  font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, head + 8);
  return font;
}

// ─── in the page ──────────────────────────────────────────────────────────

const PROBES = [["easypresskit probe", 5000], ["easypresskit wide probe", 7000]];

// In the page: the files Chrome cannot read; of each family the letters it has not, as those
// are as wide as whichever probe stands behind it; and the letters drawn as a box, as that
// of a code point which is no letter at all is drawn.
async function lettersIn(families, letters, probes) {
  const all = letters.join("");
  const load = (family) => Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 40px "${family}"`, all).catch(() => {})));
  await Promise.all([...families, ...probes].map(load));
  const broken = [...document.fonts].flatMap((face, at) => (face.status === "error" ? [at] : []));
  const pen = new OffscreenCanvas(48, 48).getContext("2d", { willReadFrequently: true });
  const wide = (family, probe, letter) => {
    pen.font = `40px "${family}", "${probe}"`;
    return pen.measureText(letter).width;
  };
  const lacks = (family, letter) => Math.abs(wide(family, probes[0], letter) - wide(family, probes[1], letter)) > 1;
  const missing = families.map((family) => letters.filter((letter) => lacks(family, letter)));
  const drawn = (letter) => {
    pen.clearRect(0, 0, 48, 48);
    pen.font = "24px system-ui, sans-serif";
    pen.fillText(letter, 4, 34);
    return pen.getImageData(0, 0, 48, 48).data.join();
  };
  const box = drawn("\u{50005}");
  return { broken, missing, boxes: letters.filter((letter) => drawn(letter) === box) };
}

// Of letters that look like a box those that no font has, as Chrome tells which font drew
// each: some signs are a box of their own. Each stands in a line of its own: beside a character
// of no script, as the last one is, Chrome looks for no other font for a sign.
async function drawnByNone(page, letters) {
  if (!letters.length) return [];
  const spans = `[...${JSON.stringify([...letters, "\u{50005}"])}].map((letter) => ` +
    `document.body.appendChild(Object.assign(document.createElement("p"), { textContent: letter })))`;
  await page.evaluate(`void ${spans}, document.body.getBoundingClientRect().width`);
  const fonts = (await fontsDrawn(page, "body > p")).map((one) => JSON.stringify(one));
  return letters.filter((_, at) => fonts[at] === fonts.at(-1));
}

const INVISIBLE = /^[\s\p{Default_Ignorable_Code_Point}\p{Cc}]*$/u;
const AGAIN = "Make the font folder again with easyfontkit";
const EMOJI = /\p{Emoji_Presentation}/u;

// What the fonts lack for these words, asked in Chrome: { none: ["\u0f00"], missing: { Inter:
// ["\u015f"] }, arabicBody, stand, signs }: `none` the letters no font of this computer has, `missing` by
// family those the system's font stands in for, and `arabicBody` whether the body font given
// has the Arabic letters of the words. A file Chrome cannot read ends the run in words, as
// its letters would be drawn, and measured, in another font. `css` holds the @font-face rules.
// `stand` says how the letters of paper come out that the computer's own fonts draw
// (stand.js): all of them where the kit has no font for paper. `signs` has the faces for those
// with a stroke, on paper and in page.jpg (signs.js).
async function withoutLetters(studio, fonts, words, { css, lang, rtl, paper }) {
  const letters = [...new Set(clusters(words))].filter((letter) => !INVISIBLE.test(letter));
  const families = [...new Set([fonts.head, fonts.body].filter(Boolean).map(({ family }) => family))];
  const files = Object.fromEntries([
    ...fonts.faces.map(({ file, bytes, mime, ext }) => [`fonts/${file}`, { bytes, mime: mime || `font/${ext}` }]),
    ...PROBES.map(([family, advance], at) => [`probe-${at}.ttf`, { bytes: probeFont(family, advance), mime: "font/ttf" }]),
  ]);
  const rules = PROBES.map(([family], at) => `@font-face{font-family:"${family}";src:url("probe-${at}.ttf")}`).join("");
  const html = `<!doctype html><html lang="${escapeHtml(lang)}"><meta charset="utf-8">` +
    `<style>${css}${rules}body{font:24px system-ui,sans-serif}</style><body>`;
  const page = await studio.openPage(html, { width: 800, height: 600, files });
  try {
    const asked = [families, letters, PROBES.map(([family]) => family)].map((one) => JSON.stringify(one)).join();
    const { broken, missing, boxes } = await page.evaluate(`(${lettersIn})(${asked})`);
    const [damaged] = broken.map((at) => fonts.faces[at]).filter(Boolean);
    if (damaged) throw refusal(`Chrome cannot read a font file of ${damaged.family}: it is cut off or damaged. ${AGAIN}`);
    const none = await drawnByNone(page, boxes);
    const stand = (lacking) => lacking.filter((letter) => !none.includes(letter) && !EMOJI.test(letter));
    const lacking = families.map((family, at) => [family, stand(missing[at])]).filter(([, all]) => all.length);
    const inBody = fonts.body ? missing[families.indexOf(fonts.body.family)] : letters;
    const arabicBody = Boolean(fonts.body) && arabicIn([words]) && !inBody.some((letter) => /\p{Script=Arabic}/u.test(letter));
    const hasOwn = paper.faces.length && paper.head && paper.body;
    const ofPaper = await standFor(page, hasOwn ? [...new Set(missing.flat())] : letters, lang);
    const { whole } = ofPaper;
    const onPaper = Object.values(stacksOnPaper(paper, lang, { rtl, arabicBody, whole }));
    const inPicture = [fonts.head, fonts.body].map((font) => stackOf(font, lang, { whole }));
    const signs = await signsFor(page, [...new Set([...onPaper, ...inPicture])], letters, PROBES.map(([family]) => family));
    return { none, missing: Object.fromEntries(lacking), arabicBody, stand: ofPaper, signs };
  } finally {
    await page.close();
  }
}

module.exports = { withoutLetters };
