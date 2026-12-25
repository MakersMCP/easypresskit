"use strict";

// What a run says about the kit it made (design 8, 9 and 12): everything it noticed on the way
// is put in order here, held against the site, the release and an earlier kit, and written as
// presskit.json for tools and for the next run, as PRESSKIT.md for the person whose kit it is,
// and as the answer. The words of the two texts are answer.js's.
//
// presskit.json is written last: a folder with one in it is whole.

const fs = require("node:fs");
const path = require("node:path");
const { ABOUT, note } = require("./faults");
const { logoFor } = require("./arrange");
const { compareKits, givenOf } = require("./compare");
const { holdFacts } = require("./facts");
const { KINDS, readRecord } = require("./earlier");
const { gapsOf } = require("./gaps");
const { leakIn } = require("./leaks");
const { pagesOf } = require("./pdf");
const { answerText, kitMarkdown } = require("./answer");
const { count, list, shown, toJson } = require("./text");

const RECORD_MOST = 1024 * 1024;
// The least a photo has on its longer side to be printed on a whole page.
const FULL_PAGE = 2400;

// ─── what else is to be said ──────────────────────────────────────────────

const HELD = {
  place: "the place it was taken", camera: "the camera", "serial number": "the serial number of the camera", hour: "the hour",
  "small copy": "a small copy of the picture", "maker's notes": "notes of the camera's maker", words: "words about the picture",
  "editing data": "data of an editing program", "something behind the end": "something behind the end of the file",
};

// How many files held each kind of what was taken out: [{ kind, files }].
function takenOut(went) {
  const kinds = Object.keys(HELD).filter((kind) => went.some((held) => held.includes(kind)));
  return kinds.map((kind) => ({ kind, files: went.filter((held) => held.includes(kind)).length }));
}
const outNote = (taken) =>
  taken.length ? [note("out", `${taken.map(({ kind, files }) => `${HELD[kind]} (${count(files, "file")})`).join(", ")}.`)] : [];

// What only the finished kit tells of its logos and its first picture.
function lookNotes({ logos, theme, pictures, brand, notes }) {
  const out = [];
  if (logos.length && !logoFor(logos, theme.ground)) {
    const words = `no logo reads on the ground of the page, ${theme.ground}, so the name stands there in letters. Ask for one that does.`;
    out.push(note("ask", words));
  }
  if (brand.onlyPictures && !logos.length && !notes.some(({ words }) => /only as a PNG/.test(words)))
    out.push(note("ask", "the brand's folder has its logo only as a PNG; ask for the original file as SVG."));
  const [first] = pictures;
  const side = first ? Math.max(first.w, first.h) : FULL_PAGE;
  if (side < FULL_PAGE && first.label !== "PNG")
    out.push(note("files", `the first picture has ${side} px on its longer side: enough for a column in print, not for a full page.`));
  return out.map((one) => ({ ...one, once: true }));
}

// The gaps, less one that was told already in better words.
function gapNotes({ press, found, logos, pictures, portraits, language, notes }) {
  const files = { ...found, logos, pictures: [...pictures, ...portraits] };
  const isTold = notes.some(({ about, words }) => about === "gap" && words.startsWith("the logo:"));
  return gapsOf(press, { found: files, lang: language.tag }).notes.filter(({ words }) => !isTold || !words.startsWith("the logo: add"));
}

// The notes in the order an answer tells them, each once, and none with a folder of this
// computer in it: a report that is handed on all the same says nothing of it.
function inOrder(notes) {
  const start = `${process.cwd()}${path.sep}`;
  const all = notes.map((one) => saidAs(one, (words) => words.split(start).join("")));
  const once = all.filter(({ words }, at) => all.findIndex((other) => other.words === words) === at);
  return ABOUT.flatMap((about) => once.filter((one) => one.about === about));
}

// A note with its words changed, and those of its whole list where the answer cuts it.
const saidAs = (one, change) => ({ ...one, words: change(one.words), ...(one.full ? { full: change(one.full) } : {}) });

const asPattern = (words) => words.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
const lastOf = (place) => path.basename(path.resolve(place));
// The same notes with each file called as the kit calls it, and each folder of the call by its
// last name, for what lies in the folder: the name a file had can say who a client is, and a
// path whose computer it was. The answer calls both as they were given.
function inKitNames(notes, { pictures, portraits, logos, film, call, before }) {
  const files = [...pictures, ...portraits, ...logos, film].filter((one) => one && one.called);
  const given = [call.out, call.before, before && folderOf(before.given), call.brand, call.fonts, ...(call.files || [])];
  const folders = given.filter((one) => one && path.isAbsolute(one));
  const names = new Map([
    ...files.flatMap(({ called, file }) => [[called, file], [shown(called), file]]),
    ...folders.flatMap((place) => [[place, lastOf(place)], [shown(place), lastOf(place)]]),
  ]);
  if (!names.size) return notes;
  const longestFirst = [...names.keys()].sort((a, b) => b.length - a.length).map(asPattern);
  const known = new RegExp(`(?<![\\p{L}\\p{N}])(?:${longestFirst.join("|")})(?![\\p{L}\\p{N}])`, "gu");
  return notes.map((one) => saidAs(one, (words) => words.replace(known, (name) => names.get(name))));
}

// ─── what an earlier kit asked already ────────────────────────────────────

const PREFIX = /embargoed-until-\d{4}-\d{2}-\d{2}-/g;
const textsIn = (record, key) =>
  (Array.isArray(record[key]) ? record[key] : []).filter((one) => typeof one === "string").map((one) => one.replace(PREFIX, ""));
// What a gap is about: "the day of sale" of `the day of sale: add "- On sale from: " under "Facts"`.
const gapIn = (words) => words.split(/: | took |, as /)[0];

// The notes, each with what an earlier kit makes of it: `known` for a question it put in the same
// words, and `still` for a gap it told, "day of sale". presskit.json has both as they are, so
// that a third kit knows them too. `kept` are the notes in the words of the report.
function heldAgainst(notes, kept, { before }) {
  if (!before) return notes;
  const asked = new Set([...textsIn(before.record, "ask"), ...textsIn(before.record, "notes")]);
  const gaps = new Set(textsIn(before.record, "gaps").map(gapIn));
  return notes.map((one, at) => {
    const isKnown = one.known || (one.once && asked.has(kept[at].words.replace(PREFIX, "")));
    // Who took a picture is asked once more for new pictures alone.
    const isStill = one.about === "gap" && !one.isNew && gaps.has(gapIn(one.words));
    const still = one.words.startsWith("who took ") ? one.words.split(": add ")[0] : gapIn(one.words).replace(/^the /, "");
    return { ...one, ...(isKnown ? { known: true } : {}), ...(isStill ? { still } : {}) };
  });
}

// Where an earlier kit lies: it is given by its folder or by its presskit.json.
const folderOf = (given) => (path.basename(given).toLowerCase() === "presskit.json" ? path.dirname(given) : given);

// The part of an earlier kit that is made to be uploaded, "press/", or "" where it has none.
function openPart(record) {
  const names = (Array.isArray(record.files) ? record.files : []).map((one) => String((one && one.name) || ""));
  if (names.some((name) => name.startsWith("press/"))) return "press/";
  return names.includes("press-page.zip") ? "press-page.zip" : "";
}

// The kits of this name beside this one, in folders called as a run calls them by itself: a run
// without "before" goes past them. The first MOST_BESIDE are looked at.
const MOST_BESIDE = 20;
function kitsBeside({ run, before, press }) {
  const own = path.resolve(run.given);
  const known = new Set([own, before && path.resolve(folderOf(before.given))]);
  let entries = [];
  try {
    entries = fs.readdirSync(path.dirname(own), { withFileTypes: true });
  } catch {
    // A folder that cannot be listed has nothing to tell of.
  }
  return entries
    .filter((entry) => entry.isDirectory() && /^easypresskit-(?!check-)/.test(entry.name))
    .map(({ name }) => ({ name, at: path.join(path.dirname(own), name) }))
    .filter(({ at }) => !known.has(at)).slice(0, MOST_BESIDE)
    .map(({ name, at }) => ({ name, record: readRecord(at, KINDS.kit) }))
    .filter(({ record }) => record && record.name === press.name);
}

// Under an embargo, what earlier kits have of these words without the hour, or [].
// A folder this run replaces has neither, as folder.js refuses that.
function openNotes(job) {
  const { before, running } = job;
  if (!running) return [];
  const notes = [];
  const part = before ? openPart(before.record) : "";
  if (part) {
    const place = `${shown(folderOf(before.given))}/${part}`;
    notes.push(note("first", `${place} has these words without the hour: do not upload it, and take it down if it is online.`));
  }
  const others = kitsBeside(job).filter(({ record }) => openPart(record)).map(({ name, record }) => `${shown(name)}/${openPart(record)}`);
  if (others.length) {
    const have = others.length > 1 ? "are earlier kits of this name without the hour: do not upload them, and take them down if they are"
      : "is an earlier kit of this name without the hour: do not upload it, and take it down if it is";
    notes.push(note("first", `${list(others)} ${have} online.`));
  }
  return notes;
}

// ─── presskit.json ────────────────────────────────────────────────────────

const settingsOf = ({ call, embargo }) => ({
  paper: call.paper, lang: call.lang, labels: call.labels, page: call.page,
  embargo: embargo ? { given: `${embargo.date} ${embargo.time} ${embargo.zone}`, utc: embargo.iso } : null,
});

// Every file of the folder, and those inside press-page.zip, with what is known of each.
function filesOf({ run, about, inPage }) {
  const entry = ({ file, bytes, sha256 }) => ({ name: file, bytes, sha256, ...about.get(file) });
  const inside = (inPage || []).map((one) => ({ ...entry(one), in: "press-page.zip" }));
  return [...run.files().map(entry), ...inside];
}

// How the page looks, for the next run to hold against: the colors all others are made from, the
// names of the two fonts, "" for the system's, and the logo of the head by its file's digest.
function lookOf({ theme: { ground, ink, mark }, pageFonts: { head, body }, logos }) {
  const logo = logoFor(logos, ground);
  return {
    colors: { ground, ink, mark }, fonts: { heading: head ? head.family : "", body: body ? body.family : "" },
    logo: logo && { name: logo.file, source: logo.source },
  };
}

function kitJson(job, notes) {
  const { press, release, call, version, language, asOf, held, fonts } = job;
  const words = (about) => notes.filter((one) => one.about === about).map((one) => one.full || one.words);
  return {
    kit: "easypresskit", version, format: 1, name: press.name, made: new Date(job.now).toISOString().slice(0, 10), as_of: asOf,
    lang: language.tag, settings: settingsOf(job), given: givenOf(job), facts: held, files: filesOf(job),
    fonts: fonts.licenses.map(({ family, status, name }) => ({ family, status, license: name })), look: lookOf(job),
    gaps: words("gap"), ask: words("ask"), days: words("days"), taken_out: job.taken, changes: words("new"),
    notes: ["first", "read", "out", "files"].flatMap(words), release: release ? release.head : null, page_zip: call.pageZip,
  };
}

// The record without the pages of the site where it is too long: they are the only part of it
// that is not bounded by the call.
function withinBounds(record) {
  const isOver = (value) => Buffer.byteLength(toJson(value, 1)) > RECORD_MOST;
  if (!isOver(record)) return record;
  const { site, ...facts } = record.facts;
  const less = { ...record, facts: { ...facts, site: site && site.map(({ label, value, is }) => ({ label, value, is })) } };
  if (isOver(less)) throw new Error("presskit.json came out longer than 1 MB");
  return less;
}

// ─── the finished files, for what was taken out ───────────────────────────

const REFERENCES = { amp: "&", lt: "<", gt: ">", quot: '"' };
const ATTRIBUTES = /\b(?:alt|content|href)="([^"]*)"/g;
function wordsOfHtml(html) {
  const inside = [...html.matchAll(ATTRIBUTES)].map(([, words]) => words).join("\n");
  const shown = html.replace(/<style[^]*?<\/style>|<!--[^]*?-->/g, " ")
    .replace(/<\/(?:p|li|td|th|h\d|figcaption)>/g, "\n").replace(/<[^>]*>/g, "");
  return `${shown}\n${inside}`.replace(/&(amp|lt|gt|quot);/g, (_, name) => REFERENCES[name]);
}

// Each file of the kit as the search for old words takes it (compare.js): a page and a PDF by
// their words, a picture by the credit inside it, and each by its name.
function finishedFiles(job) {
  const { run, web, look, entries } = job;
  const from = job.inPage ? "aside/" : "";
  const read = (file) => run.read(`${from}${web}/${file}`);
  const papers = [look.files.sheet, look.files.releasePdf].filter(Boolean);
  const pages = ["index.html", look.files.releaseHtml].filter(Boolean);
  // A small copy is called as its picture is.
  const all = filesOf(job).filter(({ name }) => name.startsWith(`${web}/`));
  const names = all.filter(({ of }) => !of).map(({ name }) => name);
  // The names of the files stand on the page and in the texts too, and keep old words on purpose.
  const longestFirst = all.map(({ name }) => name.split("/").pop()).sort((a, b) => b.length - a.length);
  const inWords = new RegExp(longestFirst.map(asPattern).join("|"), "g");
  const apart = (words) => words.replace(inWords, " ");
  const texts = entries.filter(({ bytes }) => bytes);
  const withCredit = [...job.pictures, ...job.portraits].filter(({ credit }) => credit);
  return [
    ...pages.map((file) => ({ file, kind: "page", words: apart(wordsOfHtml(read(file).toString("utf8"))) })),
    ...papers.map((file) => ({ file, kind: "pdf", words: pagesOf(read(file)).map(({ words }) => apart(words)).join("\n") })),
    ...texts.map(({ name, bytes }) => ({ file: `${look.files.zip} > ${name}`, kind: "text", words: apart(bytes.toString("utf8")) })),
    ...names.map((file) => ({ file, kind: "name", words: file.split("/").pop() })),
    ...withCredit.map(({ file, credit }) => ({ file, kind: "credit", words: credit })),
  ];
}

// ─── all of it ────────────────────────────────────────────────────────────

async function answerOf(job) {
  const { press, site, release, language, run } = job;
  job.held = holdFacts(press, { site, release, lang: language.tag });
  job.taken = takenOut(job.went);
  job.notes.push(...openNotes(job), ...lookNotes(job), ...gapNotes(job), ...outNote(job.taken));
  const where = job.inPage ? "press-page.zip" : `${job.web}/`;
  const settings = { where, saysNames: job.saysNames };
  if (job.before) job.notes.push(...compareKits(job.before, kitJson(job, []), finishedFiles(job), settings).notes);
  const found = inOrder(job.notes);
  const inReport = inKitNames(found, job);
  const notes = heldAgainst(found, inReport, job);
  const kept = heldAgainst(inReport, inReport, job);
  await written(job, "PRESSKIT.md", kitMarkdown(job, kept, lastOf(job.run.given)));
  // The report is a file of the kit too, so the record that names it is made behind it.
  const record = withinBounds(kitJson(job, kept));
  await written(job, "presskit.json", `${toJson(record, 1)}\n`);
  return { text: answerText(job, notes), json: { dir: run.given, ...record } };
}

async function written({ run, own }, name, words) {
  const bytes = Buffer.from(words);
  const wrong = await leakIn(name, bytes, own);
  if (wrong) throw new Error(`${name} ${wrong}`);
  run.write(name, bytes);
}

module.exports = { answerOf, takenOut, wordsOfHtml };
