"use strict";

// The steps of a run that makes a kit once its words, its brand and its files are there
// (design 4, 6 to 10), in the order easypresskit.js takes them. Each fills the one `job`:
//
//   cleanFiles    every picture, logo and film, clean and in the folder (cleanfiles.js)
//   findLetters   the fonts for the page and for paper, and whether they have every letter
//   layOut        the fact sheet, the release and the page
//   checkPages    the finished pages, PDFs and files, as they lie in the folder (checkkit.js)
//   pack          the ZIP, the two pictures to look at, and press-page.zip (packkit.js)
//   report        PRESSKIT.md, presskit.json and the answer (report.js)
//
// The page says how large the ZIP is, so what goes into it is known before the page is
// written, and its size is counted and not measured (zip.js zipSize()).

const { note, fault, stopAt } = require("./faults");
const { takeFiles, put } = require("./cleanfiles");
const { logoFor } = require("./arrange");
const { isNameGuessed } = require("./markup");
const { fontsFor, withoutLetters } = require("./fonts");
const { pageOf, cssOf } = require("./look");
const { releasePage, drawLetter } = require("./letter");
const { drawSheet } = require("./sheet");
const { aboutText, releaseText } = require("./about");
const { zipSize } = require("./zip");
const { checkPages } = require("./checkkit");
const { pack } = require("./packkit");
const { answerOf } = require("./report");
const { dayWords } = require("./days");
const { wordsOf } = require("./pressmd");
const { plain } = require("./inline");
const { arabicIn, chineseTag, clusters, count, list, size, short } = require("./text");

// ─── 1. the files ─────────────────────────────────────────────────────────

// job.running is the embargo while it runs, else null, and then all is as without one.
async function cleanFiles(job) {
  const running = job.embargo && !job.embargo.over ? job.embargo : null;
  Object.assign(job, { running, web: running ? "embargoed" : "press", prefix: running ? running.prefix : "", theme: job.brand.theme });
  leaveTwinsOut(job);
  await takeFiles(job);
  stopAt(job.faults);
}

// A text that is the sentence under the name once more says nothing new on the page.
function leaveTwinsOut({ press, names, notes }) {
  const bare = (text) => plain(text).replace(/\s+/g, " ").trim();
  const isTwin = ({ blocks }) => blocks.length === 1 && blocks[0].text !== undefined && bare(blocks[0].text) === bare(press.line);
  for (const { title, at } of press.texts.filter(isTwin)) {
    const text = `the text ${title ? `"${short(title)}" ` : ""}`;
    const words = `${text}is the sentence under the name once more, so the page shows it there alone.`;
    notes.push(note("read", words, { file: names.press, line: at }));
  }
  press.texts = press.texts.filter((one) => !isTwin(one));
}

// ─── 2. the letters ───────────────────────────────────────────────────────

const OWN_SIGNS = "0123456789 .,:;()/-+%&'\"@KMGB×PDFSVGPNGJPEGWebPMP4MOVZIPpx“”„‘’«»";

// All words that go out, those of press.md with their places first.
function linesOf(job) {
  const { press, release, names, words, asOf, language, running, pictures, portraits, brand } = job;
  const own = [...Object.values(words), OWN_SIGNS, dayWords(asOf, language.tag), running ? running.line : "", brand.name];
  const credits = [...pictures, ...portraits].map(({ credit }) => credit);
  return [...wordsOf(press, release, names), ...[...own, ...credits].map((text) => ({ file: null, at: null, text }))];
}

async function findLetters(job) {
  const lines = linesOf(job);
  const all = lines.map(({ text }) => text).join("\n");
  const { page, paper, notes } = fontsFor(job.fonts, { words: all, arabic: arabicIn([all]) });
  const lang = chineseTag(job.language.tag, [all]);
  const { none, missing, arabicBody, stand, signs } = await withoutLetters(job.studio, page, all, { lang, rtl: job.rtl, paper });
  if (none.length) throw stopAt([withoutFont(none, lines)]);
  const named = page.faces.map((face) => ({ ...face, file: `${job.prefix}${face.file}` }));
  Object.assign(job, { pageLang: lang, pageFonts: { ...page, faces: named }, paperFonts: paper, arabicBody });
  Object.assign(job, { isWholeOnPaper: stand.whole, signs });
  job.notes.push(...notes);
  for (const [family, letters] of Object.entries(missing))
    job.notes.push(note("files", `${family} has no ${lettersOf(letters)}; there the system's font stands in.`));
  if (stand.beside.length) job.notes.push(note("first", accentsBeside(stand.beside)));
  if (signs.apart.length) job.notes.push(note("first", strokesBeside(signs.apart)));
}

const accentsBeside = (letters) =>
  `In the PDFs and in page.jpg the font of this computer sets the accent of ${lettersOf(letters)} beside the letter. ` +
  'Give "fonts", a folder easyfontkit made of a family with these letters.';
// Here it can be a font of "fonts" that sets it so.
const strokesBeside = (signs) =>
  `In the PDFs and in page.jpg the stroke of ${lettersOf(signs)} stands beside the sign, as no font here has it in one piece. ` +
  'Give "fonts", a folder easyfontkit made of a family that has it so.';

const LETTERS_MOST = 8;
const lettersOf = (letters) => {
  const shown = letters.slice(0, LETTERS_MOST).map((letter) => `"${letter}"`);
  const more = letters.length - LETTERS_MOST;
  return more > 0 ? `${shown.join(", ")} and ${count(more, "more letter")}` : list(shown);
};
function withoutFont(letters, lines) {
  const first = lines.find(({ text }) => clusters(text).includes(letters[0])) || { file: null, at: null };
  const words = `no font of this computer has ${lettersOf(letters)}, which would stand there as a box`;
  return fault(`${words}. Write it in other letters, or give a font folder that has them as "fonts"`, { file: first.file, line: first.at });
}

// ─── 3. the pages ─────────────────────────────────────────────────────────

// What all pages are made from (contract, look.js).
function lookOf(job) {
  const { call, press, release, pageLang, words, rtl, theme, asOf, running, brand, prefix, root } = job;
  // Without a name of its own a file is press-kit.zip, not press-press-kit.zip.
  const begin = root === "press" ? prefix : `${prefix}${root}-`;
  const files = {
    zip: `${begin}press-kit.zip`, sheet: press.facts.length ? `${begin}fact-sheet.pdf` : "",
    releaseHtml: release ? `${begin}press-release.html` : "", releasePdf: release ? `${begin}press-release.pdf` : "",
    releaseText: release ? `${begin}press-release.txt` : "",
  };
  return {
    press, release, lang: pageLang, words, rtl, theme, fonts: job.pageFonts, printFonts: job.paperFonts, pictures: job.pictures,
    portraits: job.portraits, logos: job.logos, film: job.film, embargo: running, page: call.page || "",
    paper: call.paper, asOf, arabicBody: job.arabicBody, isWholeOnPaper: job.isWholeOnPaper, signs: job.signs, brandName: brand.name, files,
  };
}

async function layOut(job) {
  job.look = lookOf(job);
  await drawPapers(job);
  job.entries = entriesOf(job);
  const { look } = job;
  const sizes = { ZIP: zipSize(job.entries), SHEET: job.sheet && job.sheet.pdf.length, RELEASE: job.letter && job.letter.pdf.length };
  const filled = (html) => html.replace(/@@(ZIP|SHEET|RELEASE)@@/g, (_, name) => size(sizes[name], look.lang));
  job.log("Laying out the page");
  for (const { file, bytes } of look.fonts.faces) put(job, `fonts/${file}`, bytes);
  put(job, "press.css", cssOf(look));
  put(job, "index.html", filled(pageOf(look)));
  if (isNameGuessed(logoFor(look.logos, look.theme.ground), look)) job.notes.push(note("ask", nameLeftOut(look), { once: true }));
  if (look.release) put(job, look.files.releaseHtml, filled(releasePage(look)));
}

const nameLeftOut = ({ press }) =>
  `The logo stands at the top for the name "${short(press.name, 60)}", as the brand folder is of a site called so. ` +
  'If it does not say it, write what it shows as its caption: then the name stands there in letters.';

// The two PDFs. A sheet that is too full costs the sheet alone.
async function drawPapers(job) {
  const { look, studio, log } = job;
  if (look.files.sheet) {
    log("Laying out the fact sheet");
    const sheet = await drawSheet(look, studio);
    if (sheet.pdf) put(job, look.files.sheet, (job.sheet = sheet).pdf);
    else {
      look.files.sheet = "";
      job.notes.push(note("first", noSheet(sheet)));
    }
  }
  if (look.release) {
    log("Laying out the release");
    job.letter = await drawLetter(look, studio);
    put(job, look.files.releasePdf, job.letter.pdf);
  }
}
const noSheet = ({ holds, of, longest }) =>
  `No fact sheet: at 8 pt it holds the first ${holds} of ${count(of, "fact")}. ` +
  `Shorten ${longest.length > 1 ? "these" : "this one"}: ${longest.map((label) => `"${short(label, 60)}"`).join(", ")}.`;

// What the ZIP holds, each { name, size, read }: from the folder, but for the two texts.
function entriesOf(job) {
  const { look, run } = job;
  const { files } = look;
  const sizes = new Map(run.files().map(({ file, bytes }) => [file, bytes]));
  const from = (name, file, bytes) => ({ name, file, size: bytes || sizes.get(file), read: (at, to) => run.readPart(file, at, to) });
  const text = (name, words) => ({ name, file: "", bytes: Buffer.from(words) });
  const logos = job.logos.flatMap(({ file, png }) => [file, ...(png ? [png.file] : [])]);
  const papers = [files.sheet, files.releasePdf].filter(Boolean);
  return [
    text(`${job.prefix}about-these-files.txt`, aboutText(look)),
    ...logos.map((file) => from(`logos/${file}`, `${job.web}/logos/${file}`)),
    ...[...job.pictures, ...job.portraits].map(({ zipName, zipFrom }) => from(`pictures/${zipName}`, zipFrom.file, zipFrom.bytes)),
    ...papers.map((file) => from(file, `${job.web}/${file}`)),
    ...(look.release ? [text(files.releaseText, releaseText(look))] : []),
  ];
}

// ─── 6. what is said ──────────────────────────────────────────────────────

const report = async (job) => answerOf(job);

module.exports = { cleanFiles, findLetters, layOut, checkPages, pack, report };
