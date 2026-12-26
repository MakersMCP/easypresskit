"use strict";

// The check of a press page that is there already: an address, or a folder. It says what
// was measured as measured, quotes what a rule read, and calls missing only what no rule
// found, "not found by our rules". The words of the page go into page.md beside it, for
// whoever has to judge.
//
//   checkweb.js, checkfolder.js   read the page and its files
//   rules.js                      finds things in the words
//   checklines.js                 the lines of what was measured

const { readWeb } = require("./checkweb");
const { readFolder } = require("./checkfolder");
const { isDoor, toFixOf, measuredOf, silentOf, unaskedOf } = require("./checklines");
const { pageMarkdown } = require("./pagemd");
const { dayWords } = require("./days");
const { quoted, count, toJson } = require("./text");
const { keysOut, pathOf } = require("./keys");
const { programOf, paramsJson } = require("./suggest");

// A page of fewer letters that has a script is most often made by that script.
const FEW_LETTERS = 200;

const MORE_LINKS = "This page holds more links and pictures than a check reads: the first of them were read, and the rest is not told of.";

const NOT_LOOKED = [
  "Not looked for: founding year, seat, terms, a named person. page.md has the page's words.",
  "Not looked at: films, the words in PDFs and ZIPs, pages behind links, how the page looks, and of each file more than its first 64 KB.",
];
const NOT_LOOKED_IN_FOLDER = [
  NOT_LOOKED[0], "Not looked at: films, the words in PDFs and ZIPs, pages behind links, how the page looks.",
];

// "lanternfish.example/press, read 24 December 2026: 3,912 letters, 14 files, 13 of them could
// be read." Not "answered", as one that is gone answers too, with 404.
function firstOf({ at, files, folder, letters, day }) {
  const came = files.filter(({ state }) => state === "ok" || state === "page").length;
  const all = files.length ? count(files.length, "file") : "no files";
  const said = `${at}, read ${dayWords(day)}: ${count(letters, "letter")}, ${all}`;
  if (folder || !files.length) return `${said}.`;
  if (files.length === 1) return `${said}, which could ${came ? "" : "not "}be read.`;
  return `${said}, ${came === files.length ? "all" : came || "none"} of them could be read.`;
}

// Reads the page at { url } or in { folder } and gives what was found, or refuses the run
// where nothing could be read. `now` is this computer's time in milliseconds.
async function readPlace(place, { log, now }) {
  const read = await (place.folder ? readFolder(place.folder, { log, now }) : readWeb(place.url, { log, now }));
  const { page, said, inPart } = read;
  const notes = page.over ? [...read.notes, MORE_LINKS] : read.notes;
  const { letters } = page;
  // Without a word there is nothing to judge, and that is said in its own way.
  const judged = letters > 0 && (letters >= FEW_LETTERS || page.scripts === 0);
  const day = new Date(now).toISOString().slice(0, 10);
  const found = { ...read, place, day, folder: read.folder || "", letters, judged };
  const all = {
    ...found, first: firstOf(found), toFix: toFixOf(found), silent: silentOf(found), unasked: unaskedOf(found),
    measured: measuredOf(found),
  };
  const blind = `The page gives ${count(letters, "letter")} without a script, so its words were not judged.`;
  const blank = blankOf(all);
  return {
    ...all,
    blank,
    byRules: judged ? said.byRules : [],
    // What the page behind a login has is not known.
    notFound: judged && !inPart && !isDoor(found) ? said.notFound : [],
    notes: judged || blank || (inPart && !letters) ? notes : [...notes, blind],
  };
}

// What is said of a page that gave nothing to measure, or "".
function blankOf({ letters, page, files, toFix, measured, inPart }) {
  if (letters || files.length || toFix.length || measured.length) return "";
  if (inPart) return "Nothing could be measured. Look at it in a browser.";
  const without = page.scripts ? "without its scripts the page" : "the page";
  return `Nothing could be measured: ${without} gives no words and no files. Look at it in a browser.`;
}

// ─── what is said ─────────────────────────────────────────────────────────

const some = (files) => `${files.slice(0, 6).join(", ")}${files.length > 6 ? ` and ${files.length - 6} more` : ""}`;
// Files that gave no answer: no fault of the page, as a browser can be served better.
function silentLine(silent, folder) {
  if (folder) return `${count(silent.length, "file")} could not be read: ${some(silent)}.`;
  const them = silent.length === 1 ? "it" : "them";
  return `${count(silent.length, "file")} did not answer us: ${some(silent)}. A browser may get ${them} all the same.`;
}
// Files this check may not ask for from here: no fault of the page either.
function unaskedLine(unasked) {
  const [were, them] = unasked.length === 1 ? ["was", "it"] : ["were", "them"];
  return `${count(unasked.length, "file")} ${were} not asked for: ${some(unasked)}. Try ${them} in a browser.`;
}

// The parts of the report in their order: [heading, lines], a heading "" for lines that
// stand alone. `readIn` is where page.md lies.
function partsOf(found, readIn) {
  const { toFix, silent, unasked, measured, byRules, notFound, folder } = found;
  if (found.blank) return [["", [found.blank]]];
  const [notLookedFor, notLookedAt] = folder ? NOT_LOOKED_IN_FOLDER : NOT_LOOKED;
  const quotes = byRules.map(({ what, quote }) => `${what}: ${quoted(quote)}`);
  const parts = [
    toFix.length ? ["To fix", toFix] : ["", ["Nothing to fix among what was measured."]],
    ["", silent.length ? [silentLine(silent, folder)] : []],
    ["", unasked.length ? [unaskedLine(unasked)] : []],
    ["Measured", measured],
    ["Read by rules, so look at the words", quotes],
    ["", notFound.length ? [`Not found by our rules: ${notFound.join(", ")}`] : []],
    ["", [notLookedFor, `Read ${readIn} before you say that something is missing.`, notLookedAt]],
  ];
  return parts.filter(([, lines]) => lines.length);
}

function reportOf(found) {
  const lines = ["# Check of a press page", "", found.first, ...found.notes.flatMap((note) => ["", note]), ""];
  for (const [heading, all] of partsOf(found, "page.md")) {
    if (heading) lines.push(`## ${heading}`, "", ...all.map((line) => `- ${line}`), "");
    else for (const line of all) lines.push(line, "");
  }
  return lines.join("\n");
}

// An address as check.json keeps it, under `name`: scheme, host, port and path. A user name, a
// password and what stands behind "?" or "#" are left out, as each can be somebody's key;
// `query` says that there was something behind "?", so that nobody takes it for the whole one.
function kept(name, address) {
  const { protocol, host, search } = new URL(address);
  const { path, isCut } = pathOf(address);
  return { [name]: `${protocol}//${host}${path}`, ...(search || isCut ? { query: true } : {}) };
}

const entryOf = (file) => {
  const { name, url, path, from, words, state, status, kind, bytes, w, h, gps, zip, why } = file;
  return { name, ...(url ? kept("url", url) : { path }), from, words: keysOut(words, url), state, status, kind, bytes, w, h, gps, zip, why };
};

// check.json's object. Words of others are data in it too: `site` says that some are.
const recordOf = (found) => ({
  kit: "easypresskit", check: 1, format: 1,
  ...(found.address ? kept("page", found.address) : { page: found.folder }), read: found.day, site: true,
  letters: found.letters, judged: found.judged, in_part: found.inPart,
  to_fix: found.toFix, silent: found.silent, not_asked: found.unasked, measured: found.measured,
  read_by_rules: found.byRules, not_found_by_rules: found.notFound,
  notes: found.notes, files: found.files.map(entryOf),
});

// The three files of a check: [{ file, text }].
function writtenOf(found) {
  return [
    { file: "CHECK.md", text: reportOf(found) },
    { file: "page.md", text: pageMarkdown(found.page, { address: found.at, day: found.day }) },
    { file: "check.json", text: `${toJson(recordOf(found), 1)}\n` },
  ];
}

// What a run says: { text, json }. `dir` is the folder it wrote, `said` what became of an
// earlier run's rest there, or "", and `piped` whether the call came through stdin: the
// program that made it has a way of its own to make the next one, and is told no command and
// no address that may hold a key.
function answerOf(found, { dir, said, piped = false }) {
  const lines = [found.first, ...found.notes];
  for (const [heading, all] of partsOf(found, `${dir}/page.md`)) {
    if (heading) lines.push(heading, ...all.map((line) => `  ${line}`));
    else lines.push(...all);
  }
  if (said) lines.push(said);
  const isAgain = found.toFix.length > 0 || found.inPart;
  if (isAgain && piped) lines.push("Once this is mended, make the same call again.");
  if (isAgain && !piped) {
    const next = { check: found.place.folder || found.place.url, out: dir };
    lines.push(
      `Your next call, once this is mended: write these parameters to a new file and run ${programOf()} --params-once <that file>:`,
      paramsJson(next),
    );
  }
  return { text: lines.join("\n"), json: { dir, ...recordOf(found) } };
}

module.exports = { readPlace, writtenOf, answerOf };
