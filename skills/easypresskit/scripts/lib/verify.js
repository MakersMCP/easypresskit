"use strict";

// The finished pages and PDFs looked at once more as they lie in the folder, by nothing but
// what they show (design 10). Each fault found is the kit's own, not the user's: the run ends,
// says which file it is, and leaves nothing behind.
//
//   checkPage(studio, page)    a page at 1440, 768 and 360 px: { faults, cut, links }
//   unnamed(files, linked)     files that no page leads to
//   checkPdf(pdf, about)       { faults, lost }: a PDF read back
//   wordsOn(k), wordsIn(release)   the words that have to stand there

const { LOOK, PICTURES } = require("./page-looks");
const { KEPT, nameIds } = require("./nameless");
const { objectsOf, streamOf, pagesOf } = require("./pdf");
const { PAPERS } = require("./onpaper");
const { plain } = require("./inline");
const { count, letters, short } = require("./text");
const { UNSEEN } = require("./unseen");

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 360, height: 740, mobile: true },
];
const MOST = 5;

// ─── the words that have to stand there ───────────────────────────────────

const linesOf = (one) => (one.items ? one.items.map(plain) : [plain(one.k === "quote" ? one.quote : one.text), one.by]);
const lines = (blocks) => blocks.flatMap(linesOf);
const given = (list) => list.flat(Infinity).filter(Boolean);
const contactLines = (contacts) => contacts.map(({ name, role, mail, phone, when }) => [name, role, mail, phone, when]);

const wordsIn = (release) => given([release.when.map(({ text }) => text), release.head, release.sub, lines(release.blocks)]);

// The words of the press page: { once, credits }, a line each. The credits stand apart, as one
// that all pictures share stands with the first and above the others.
function wordsOn(k) {
  const { press, release, pictures, logos, film } = k;
  const first = release && (release.blocks.find((one) => one.k === "p") || release.blocks[0]);
  const once = given([
    press.name, plain(press.line), contactLines(press.contacts), lines(press.contactWords),
    press.facts.map(({ label, value }) => [label, plain(value)]), pictures.map(({ caption }) => caption),
    logos.map(({ caption }) => caption), press.texts.map(({ title, blocks }) => [title, lines(blocks)]),
    press.people.map(({ name, role, blocks }) => [name, role, lines(blocks)]), press.quotes.map(({ quote, by }) => [quote, by]),
    film ? film.caption : "", press.coverage.map(({ title, rest }) => [title, rest]), lines(press.terms),
    press.languages.map(({ title }) => title),
    release ? [release.when.map(({ text }) => text), release.head, release.sub, first ? lines([first]) : []] : [],
  ]);
  const credits = given([pictures.map(({ credit }) => credit), k.portraits.map(({ credit }) => credit), film ? film.credit : ""]);
  return { once, credits };
}

// Words as two texts are compared: without spaces and without what nobody sees, as a page ties
// some together and a PDF breaks them where a line ends.
const tight = (text) => String(text).normalize("NFKC").replace(UNSEEN, "").replace(/\s+/g, "");

const timesIn = (text, part) => text.split(part).length - 1;
// A line of fewer letters stands in others by chance.
const TELLING = 24;

// The lines that a page lacks, or shows more often than they were given.
function wordFaults(shown, { once, credits }) {
  const page = tight(shown);
  const all = tight(once.join("\n"));
  const by = tight(credits.join("\n"));
  // A firm that answers the press is often who took the pictures, and a credit that they share
  // stands above them too.
  const mostTimes = (part) => timesIn(all, part) + (by.includes(part) ? timesIn(by, part) + 1 : 0);
  const faults = [];
  for (const line of new Set([...once, ...credits])) {
    const times = timesIn(page, tight(line));
    if (!times) faults.push(`it lacks the words "${short(line, 60)}"`);
    else if (once.includes(line) && letters(line) >= TELLING && times > mostTimes(tight(line)))
      faults.push(`the words "${short(line, 60)}" stand there ${count(times, "time")}`);
  }
  return faults;
}

// ─── a page ───────────────────────────────────────────────────────────────

const OUTSIDE = /^(?:https?|mailto|tel):/i;

// `page` is { html, files, words, line }: `files` what lies beside it, as studio.openPage takes
// them, `words` those that have to stand there, and `line` the embargo's or "".
async function checkPage(studio, { html, files, words, line = "" }) {
  const page = await studio.openPage(html, { ...WIDTHS[0], files });
  try {
    const faults = (await page.evaluate(PICTURES)).slice(0, MOST);
    let seen = null;
    const cut = new Set();
    for (const width of WIDTHS) {
      await page.resize(width);
      seen = await page.evaluate(LOOK);
      for (const words of seen.cut) cut.add(words);
      faults.push(...seen.wrong.slice(0, MOST).map((wrong) => `at ${width.width} px ${wrong}`));
    }
    const links = seen.links.filter((link) => !OUTSIDE.test(link));
    const isThere = (link) => (link.startsWith("#") ? seen.ids.includes(link.slice(1)) : Object.hasOwn(files, link));
    faults.push(...links.filter((link) => !isThere(link)).map((link) => `it leads to ${short(link, 80)}, which is not there`));
    faults.push(...wordFaults(seen.words, words).slice(0, MOST));
    if (line && !tight(seen.words).includes(tight(line))) faults.push("it lacks the line of the embargo");
    return { faults, cut: [...cut], links: links.filter((link) => !link.startsWith("#")) };
  } finally {
    await page.close();
  }
}

// The files of the web folder that nobody is led to: from no page, and not from the look.
function unnamed(files, linked, css) {
  const named = new Set([...linked, ...[...css.matchAll(/url\("([^"]+)"\)/g)].map(([, to]) => to), "index.html"]);
  return files.filter((file) => !named.has(file));
}

// ─── a PDF ────────────────────────────────────────────────────────────────

const POINTS = 72 / 25.4;
// What Chrome or this kit's way of working would leave: addresses, programs and the hour.
const LEFT = /easypresskit\.invalid|\(file:|Chrom(?:e|ium)|Skia|\(D:\d{9,}/;

// `about` is { pages, paper, words, line, foot, rtl }, `foot` the words at the foot of each page
// beside its number, where there are several. `lost` are lines that do not come out whole
// when they are copied, told and no fault in Arabic, where the font decides it.
function checkPdf(pdf, { pages: wanted, paper, words, line = "", foot = "", rtl = false }) {
  const pages = pagesOf(pdf);
  if (!pages) return { faults: ["it cannot be read back"], lost: [] };
  const faults = [];
  if (pages.length !== wanted) faults.push(`it has ${count(pages.length, "page")} and not ${wanted}`);
  const [width, height] = PAPERS[paper].map((side) => side * POINTS);
  if (pages.some((one) => Math.abs(one.width - width) > 1.5 || Math.abs(one.height - height) > 1.5))
    faults.push("its paper has another size");
  if (line && !pages.some((one) => holdsLine(one.words, line, rtl))) faults.push("it lacks the line of the embargo");
  const lost = notIn(pages, words, foot);
  if (!rtl) faults.push(...lost.slice(0, MOST).map((one) => `it lacks the words "${short(one, 60)}"`));
  return { faults: [...faults, ...leftIn(pdf)], lost: rtl ? lost : [] };
}

// Without the dash too, which a PDF sets where a word is parted at a line's end.
const bare = (text) => tight(text).replace(/[-\u00ad\u2010]/g, "");
// Whether the words of a page hold a line. Those of Arabic come out of a PDF piece by piece and
// in another order, the hour before its day, and a lam with its alef turned round, as the two are
// one sign there: so each word and each number of the line is looked for by itself.
const ARABIC_MARKS = /[\u064b-\u0655\u0670]/g;
function holdsLine(words, line, rtl) {
  if (!rtl) return bare(words).includes(bare(line));
  const [page, asked] = [words, line].map((text) => text.normalize("NFKC").replace(ARABIC_MARKS, ""));
  const there = page.replace(/\s+/g, "");
  const eitherWay = (part) => new RegExp(part.replace(/\u0644([\u0627\u0623\u0625\u0622])/g, "(?:\u0644$1|$1\u0644)"), "u");
  return (asked.match(/\p{N}+|\p{L}+/gu) || []).every((part) => eitherWay(part).test(there));
}

// The lines that do not come out. One that runs over two pages goes on where the first ended,
// once the foot is taken off, be it in the middle of a word. The words of Arabic come out in
// another order, so there each word of a line is looked for by itself.
function notIn(pages, words, foot = "") {
  const isMany = pages.length > 1;
  // A "<" is a space there (letter.js).
  const said = isMany ? bare(foot.replaceAll("<", " ")) : "";
  const all = pages.map((page, at) => withoutFoot(bare(page.words), said, [at + 1, pages.length])).join("");
  const isThere = (text) => all.includes(bare(text));
  const inWords = (text) => isMany && text.split(/\s+/).every(isThere);
  return words.filter((text) => !isThere(text) && !inWords(text));
}
// The words of a page without its number and its foot, which Chrome writes before the others.
// One that writes them behind is as right, and with words from right to left the number stands
// behind the foot and the other way about.
function withoutFoot(page, foot, [number, count]) {
  if (!foot) return page;
  for (const all of [`${number}/${count}${foot}`, `${foot}${number}/${count}`, `${foot}${count}/${number}`]) {
    if (page.startsWith(all)) return page.slice(all.length);
    if (page.endsWith(all)) return page.slice(0, -all.length);
  }
  return page;
}

function leftIn(pdf) {
  const objects = objectsOf(pdf);
  const faults = [];
  for (const number of objects.numbers()) {
    // Only what stands before the packed part of an object is text.
    const [text] = objects.textOf(number).split(/\bstream\r?\n/, 1);
    if (LEFT.test(text)) faults.push("it tells of the program that made it");
    const [, font] = /\/FontFile[23]? (\d+) 0 R/.exec(text) || [];
    if (font && !isNameless(streamOf(pdf, objects, Number(font)))) faults.push("a font in it holds more names than its own");
  }
  return [...new Set(faults)];
}
function isNameless(packed) {
  if (packed === null) return true;
  try {
    return nameIds(Buffer.from(packed, "latin1")).every((id) => KEPT.has(id));
  } catch {
    // The outlines of an OTF stand there alone, without a table of names.
    return true;
  }
}

module.exports = { WIDTHS, wordsOn, wordsIn, checkPage, unnamed, checkPdf, holdsLine, notIn, tight };
