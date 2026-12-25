"use strict";

// A finished kit looked at as it lies in the folder (design 10): its pages at three widths, its
// PDFs, that every file is led to, what is left in each, and the day of an embargo in every
// name. verify.js and leaks.js look at one page, one PDF, one file; this knows which there are.

const { checkPage, unnamed, checkPdf, wordsOn, wordsIn } = require("./verify");
const { ownOf, leakIn } = require("./leaks");
const { note } = require("./faults");
const { dayWords } = require("./days");
const { plain } = require("./inline");
const { count } = require("./text");

const MIME = {
  css: "text/css", html: "text/html; charset=utf-8", svg: "image/svg+xml", jpg: "image/jpeg", png: "image/png", webp: "image/webp",
  mp4: "video/mp4", mov: "video/quicktime", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf",
  zip: "application/zip",
};

// The web folder as Chrome gets it, each file read from the disk where it is asked for.
function besideOf({ run, web, look }) {
  const files = {};
  for (const { file, bytes } of run.files()) {
    if (!file.startsWith(`${web}/`)) continue;
    const mime = MIME[file.slice(file.lastIndexOf(".") + 1)];
    files[file.slice(web.length + 1)] = { size: bytes, mime, read: (from, to) => run.readPart(file, from, to) };
  }
  // Written behind the pages that lead to it.
  files[look.files.zip] ??= { bytes: Buffer.alloc(0), mime: MIME.zip };
  return files;
}

async function checkPages(job) {
  job.log("Checking the page at 360, 768 and 1440 px");
  const faults = [...(await checkWeb(job)), ...checkPapers(job), ...(await leftIn(job)), ...namesWithoutDay(job)];
  if (!faults.length) return;
  // The kit's own fault, so no value of the call can mend it.
  const more = faults.length > 5 ? `; and ${faults.length - 5} more` : "";
  throw new Error(`The kit found a fault of its own in what it made, and nothing was kept. ${faults.slice(0, 5).join("; ")}${more}`);
}

const lineOf = ({ running }) => (running ? running.line : "");

// Both pages, and that every file beside them is led to from one.
async function checkWeb(job) {
  const { look, run, web, studio } = job;
  const files = besideOf(job);
  const [faults, linked] = [[], []];
  const pages = [["index.html", wordsOn(look)]];
  if (look.release) pages.push([look.files.releaseHtml, { once: wordsIn(look.release), credits: [] }]);
  for (const [file, words] of pages) {
    const html = run.read(`${web}/${file}`).toString("utf8");
    const seen = await checkPage(studio, { html, files, words, line: lineOf(job) });
    faults.push(...seen.faults.map((wrong) => `${file}: ${wrong}`));
    linked.push(...seen.links);
  }
  const css = run.read(`${web}/press.css`).toString("utf8");
  return [...faults, ...unnamed(Object.keys(files), linked, css).map((file) => `nothing leads to ${file}`)];
}

// Both PDFs read back from the disk.
function checkPapers(job) {
  const { look, sheet, letter, run, web } = job;
  const { press, files, rtl, paper } = look;
  const facts = press.facts.flatMap(({ label, value }) => [label, plain(value)]);
  const [contact] = press.contacts;
  const reach = contact ? [contact.name, contact.role, contact.mail, contact.phone].filter(Boolean) : [];
  const papers = [
    ...(sheet ? [[files.sheet, sheet.pages, [plain(press.line), ...facts, ...reach]]] : []),
    ...(letter ? [[files.releasePdf, letter.pages, wordsIn(look.release)]] : []),
  ];
  return papers.flatMap(([file, pages, words]) => {
    const { faults, lost } = checkPdf(run.read(`${web}/${file}`), { pages, paper, words: words.filter(Boolean), line: lineOf(job), rtl });
    if (lost.length) job.notes.push(note("files", outOfOrder(file, lost)));
    return faults.map((wrong) => `${file}: ${wrong}`);
  });
}
const outOfOrder = (file, lost) =>
  `${count(lost.length, "line")} of ${file} ${lost.length > 1 ? "do" : "does"} not come out as written when copied out of it, ` +
  "as the font sets the letters of Arabic words: a writer copies from the page or from the text in the ZIP.";

// Every file of the web folder read once more by its kind (leaks.js).
async function leftIn(job) {
  const { run, web, call, press, texts, look } = job;
  const words = [...Object.values(look.words), look.brandName, dayWords(look.asOf, look.lang), lineOf(job)];
  const credits = [...job.pictures, ...job.portraits].map(({ credit }) => credit);
  job.own = ownOf({ texts: [...texts, call.page || "", ...Object.values(call.labels), ...credits], words: [press.name, ...words] });
  const isGiven = (file) => /\.(?:mp4|mov|woff2?|ttf|otf)$/.test(file);
  const files = run.files().filter(({ file }) => file.startsWith(`${web}/`) && !isGiven(file));
  const all = [...files.map(({ file }) => [file, () => run.read(file)]), ...job.entries.map(({ name, bytes }) => [name, () => bytes])];
  const found = [];
  for (const [name, read] of all) {
    const bytes = read();
    const wrong = bytes && (await leakIn(name, bytes, job.own));
    if (wrong) found.push(`${name} ${wrong}`);
  }
  return found;
}

// While an embargo runs the name of each file says so, but for the two the page is known by.
function namesWithoutDay({ run, web, running }) {
  if (!running) return [];
  const known = [`${web}/index.html`, `${web}/press.css`];
  const files = run.files().map(({ file }) => file).filter((file) => !known.includes(file));
  return [
    ...files.filter((file) => !file.startsWith(`${web}/`)).map((file) => `${file} lies outside ${web}/`),
    ...files.filter((file) => !file.split("/").pop().startsWith(running.prefix)).map((file) => `${file} has no day in its name`),
  ];
}

module.exports = { besideOf, checkPages };
