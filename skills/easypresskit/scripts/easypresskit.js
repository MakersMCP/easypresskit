#!/usr/bin/env node
"use strict";

// A name is looked up in one of libuv's threads, four of them where nothing says
// otherwise, so a few names that nobody answers hold every file read in the program.
// It is read once, as the first of them starts, so it is set before anything else, and
// only for the program itself, never for whoever loads this file.
if (require.main === module && !process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = "32";

const fs = require("node:fs");
const path = require("node:path");
const version = require("./lib/version");
const { VALUES, check: judgeCheck, sizeFaults, FILES_MOST, VALUE_MOST } = require("./lib/call");
const { Faults, fault, note, refusal, gather, stopAt, oneLine, asList } = require("./lib/faults");
const { spellingAt, paramsForm, takeParams, removedWords, cut, cutJson } = require("./lib/params");
const { givenFaults, startRefusal, diskFaults, defaultRefusal, defaultName, defaultCheckName, rootName } = require("./lib/paths");
const { shown, terminal, toJson, list } = require("./lib/text");
const { withoutKeys } = require("./lib/keys");
// What build() judges words with is read here, as build() itself opens nothing.
const { readPress } = require("./lib/pressmd");
const { readRelease } = require("./lib/releasemd");
const { judgeEmbargo, judgeHour } = require("./lib/embargo");
const { languageOf, untold } = require("./lib/language");

const USAGE = `Usage: easypresskit <press.md> [options]
       easypresskit --check <address or folder> [--out <dir>] [--json]
       easypresskit --params - | --params-once <file> | --params <file>

Makes a press kit out of a text file in Markdown, press.md, with pictures,
logos and a brand: a folder to upload as a whole, with a press page, a fact
sheet, a press release as a page and as a PDF, the pictures without what they
carry beside the picture, and one ZIP for writers. The words are the user's
as they are written. What is wrong is told with its line, all of it at once,
and then nothing is written. With --check it reads a press page that is
there, on the web or in a folder, and says what is broken on it.

press.md is a file, or the text itself where it has a line break or begins
with "# ". It has "# " and the name, one sentence, then the parts, each under
"## ": Press contact, Facts, Pictures, Logos, Texts, People, Quotes, Film,
Coverage, Terms, Other languages, in English or in one of nine more languages.

Options for a kit:
  --release <file>    the press release as a file of its own, or its text
  --embargo <when>    day, hour and the place whose clock counts, as
                      "2027-03-03 08:00 Europe/Istanbul", or UTC for the
                      place. Until then no folder to upload is made, but
                      embargoed/, for people who agreed to wait. Without it
                      a run is refused while the kit of --before, or without
                      that a kit of the same name in a folder beside, has an
                      hour to come. "lifted" makes the folder to upload where
                      that embargo was lifted before its hour
  --brand <dir>       an easybrandkit folder, or its brand.json: the colors,
                      the logo, and the pages of the site, which the facts
                      are held against (default: black on white)
  --fonts <dir>       an easyfontkit folder or its fonts.css (default: the
                      system's font, which is right where the site uses fonts
                      every computer has)
  --files <place>     a file or a folder where the pictures, logos and the
                      film that press.md names are; can be given up to 60
                      times (default: the folder of press.md, for a text the
                      folder the run starts in)
  --page <address>    the web address the page will have
  --lang <tag>        the language of the words, like en, de or pt-BR
                      (default: told from the words, else asked)
  --labels <words>    one of the page's own words in other words, as
                      "asOf: Stand: {date}"; can be given once for each
  --paper <size>      a4 or letter (default: a4)
  --as-of <day>       the day of the facts, like 2027-02-01 (default: today)
  --before <dir>      the folder of the last run, under embargo or not: the
                      files keep their names, and what is new, changed and
                      gone is told. Give it in every later call, also in the
                      first one after the hour
  --out <dir>         the folder to write: not there yet, empty, or an earlier
                      kit of easypresskit nobody changed, which is replaced
                      once the new one is whole (default:
                      ./easypresskit-<name>, with -2 and on where that is
                      there)
  --page-zip          write the folder to upload as one file, press-page.zip,
                      with the ZIP for writers and the PDFs beside it

Options for a check:
  --check <place>     the address of a press page or of a home page, which
                      begins with https://, or a folder on this computer
  --out <dir>         the folder to write (default:
                      ./easypresskit-check-<host>)

For both:
  --json              print one JSON object instead of the answer
  -h, --help          show this help
  -v, --version       show the version

The options can come as one JSON object instead, alone on the command line:
--params - reads it from stdin, --params-once <file> reads it from a file and
removes the file once it takes them, before any other work, leaving a file it
refuses as it was, and --params <file> reads it and keeps the file. Such a file
is read only as a regular file, not a link, owned by the user who runs
easypresskit, which is not checked on Windows. Its members are press and each
option by its flag's name without the two dashes, as {"press": "press.md",
"brand": "easybrandkit-acme", "files": ["photos"], "page-zip": true} or
{"check": "https://example.com/press"}: files and labels take a text or a
list, page-zip and json true or false, all others a text. On the command line
-- ends the options: the word after it is press.md.

Exit codes: 0 done; 2 a call, words or files to be put right, and nothing was
written; 1 a failure, or a check that found something to fix or read the page
only in part. Needs Node 22 or newer, and for a kit Chrome 133 or newer, or a
Chromium, Edge or Brave of the same age. Set CHROME_PATH to pick one, as a
whole path or a name on PATH. Making a kit loads nothing from an address and
sends nothing. A check loads the page named, the press page a home page leads
to, the first 64 KB of up to 60 files there and, where a page has a field for
a password, its style sheets, and nothing else.`;

// Each option by its flag's name without the two dashes, as the parameters name it
// too. press.md is the one word of the command line that is no option.
const LISTS = new Set(["files", "labels"]);
const SWITCHES = ["page-zip", "json"];
const VALUED_NAMES = [
  "release", "embargo", "brand", "fonts", "files", "page", "lang", "labels", "paper", "as-of", "before", "check", "out",
];
const VALUED = new Set(VALUED_NAMES.map((name) => `--${name}`));
// What a check takes beside `check`.
const OF_CHECK = new Set(["check", "out", "json"]);

// press.md is the text itself where it holds a line break or begins as one does. So is a
// release. "#12.md" is a name, as no space follows its sign.
const BREAKS = ["\n", "\r", "\u2028", "\u2029"];
const isText = (value) => BREAKS.some((one) => value.includes(one)) || /^\ufeff?# /.test(value.slice(0, 3));

// ─── the call ─────────────────────────────────────────────────────────────

// The two readers of options, the command line's words (readArgv) and the
// parameters' JSON object (readObject), fill one record: the raw values by option
// name, each press.md given, and what is wrong so far. build() checks that record and
// makes the call from it, so each value meets the same checks and the same words, and
// all that is wrong is told in one answer.
const record = (from) => ({ from, raw: new Map(), press: [], wrong: [], switches: new Set(), help: false, version: false });

function readArgv(argv) {
  const r = record("argv");
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") {
      r.press.push(...argv.slice(i + 1));
      break;
    }
    const eq = arg.indexOf("=");
    const name = arg.startsWith("--") && eq > 0 ? arg.slice(0, eq) : arg;
    if (arg === "-h" || arg === "--help") r.help = true;
    else if (arg === "-v" || arg === "--version") r.version = true;
    else if (SWITCHES.includes(arg.slice(2)) && arg.startsWith("--")) r.switches.add(arg.slice(2));
    else if (VALUED.has(name)) {
      const value = name === arg ? argv[i + 1] : arg.slice(eq + 1);
      if (value === undefined || value === "" || (name === arg && /^--[a-z]/.test(value))) {
        r.wrong.push(`${name} needs a value`);
        if (value === "" && name === arg) i++;
        continue;
      }
      if (name === arg) i++;
      const key = name.slice(2);
      r.raw.set(key, LISTS.has(key) ? [...(r.raw.get(key) || []), value] : value);
    } else if (arg.startsWith("-") && arg.length > 1) r.wrong.push(UNKNOWN + cut(eq > 0 ? arg.slice(0, eq) : arg));
    else r.press.push(arg);
  }
  return r;
}

// What each member of the parameters takes. A Map, so __proto__, constructor and
// toString are no members (kit lessons 3.5).
const MEMBERS = new Map([
  ["press", "text"], ...VALUED_NAMES.map((name) => [name, LISTS.has(name) ? "list" : "text"]), ...SWITCHES.map((name) => [name, "switch"]),
]);
const KNOWN = `the parameters are ${[...MEMBERS.keys()].join(", ")}`;
const UNKNOWN = "Unknown option: ";
const TAKES = { text: "a text", list: "a text or a list of texts", switch: "true or false" };

function readObject(object) {
  const r = record("params");
  for (const [name, value] of Object.entries(object)) {
    const words = memberFault(name, value);
    if (words) r.wrong.push(words);
    else if (MEMBERS.get(name) === "switch") {
      if (value) r.switches.add(name);
    } else if (name === "press") r.press.push(value);
    else r.raw.set(name, LISTS.has(name) ? [value].flat() : value);
  }
  // What there is stands once, behind the last name there is not.
  const last = r.wrong.findLastIndex((words) => words.startsWith(UNKNOWN));
  if (last >= 0 && !r.wrong[last].includes("; ")) r.wrong[last] += `; ${KNOWN}`;
  return r;
}

// Why a member of the parameters cannot be taken by its name or its kind, or "".
function memberFault(name, value) {
  if (name === "help" || name === "version") return `--${name} is not an option of the parameters; see easypresskit --${name}`;
  const kind = MEMBERS.get(name);
  if (!kind && name.startsWith("-"))
    return `${UNKNOWN}${cut(name)}; the parameters name each option by its flag without the two dashes`;
  if (!kind) return UNKNOWN + cut(name);
  if (kind === "switch") return typeof value === "boolean" ? "" : `${name} takes ${TAKES.switch}, not ${cutJson(value, 60)}`;
  const texts = kind === "list" && Array.isArray(value) ? value : [value];
  if (!texts.length || !texts.every((each) => typeof each === "string")) return `${name} takes ${TAKES[kind]}, not ${cutJson(value, 60)}`;
  if (texts.includes("")) return `${name} needs a value`;
  // A NUL ends a name for the system and is in no option's value.
  return texts.some((each) => each.includes("\0")) ? `${name} holds a NUL character, which no file's name and no words hold` : "";
}

// The call from a record, or an error that says all that is wrong with it. Nothing but
// the record is looked at, not the disk, not the clock and not what this computer knows
// of time zones: makersmcp and MakersMCP-Api ask this of a call before any job is made,
// from another folder than the job starts in (kit lessons 7.66). press.md and the
// release given as texts are read here, so all that their words alone can have wrong is
// told here too.
function build(r) {
  const call = {
    use: "make", json: r.switches.has("json"), press: null, release: null, embargo: null, brand: null, fonts: null, files: null, page: null,
    lang: null, labels: {}, paper: "a4", asOf: null, before: null, out: null, pageZip: r.switches.has("page-zip"), check: null,
  };
  if (r.help || r.version) return { ...call, use: r.help ? "help" : "version" };
  const faults = r.wrong.map((words) => fault(words));
  if (r.raw.has("check")) buildCheck(r, call, faults);
  else buildMake(r, call, faults);
  faults.push(...givenFaults(call).map((words) => fault(words)));
  stopAt(faults);
  return call;
}

function buildCheck(r, call, faults) {
  const others = [...(r.press.length ? ["press"] : []), ...r.raw.keys(), ...r.switches].filter((name) => !OF_CHECK.has(name));
  if (others.length) {
    const belong = others.length === 1 ? "belongs" : "belong";
    faults.push(fault(`check stands alone; ${list(others.map((name) => `"${name}"`))} ${belong} to making a kit. Make two calls.`));
  }
  Object.assign(call, { use: "check", pageZip: false, out: r.raw.get("out") ?? null });
  judge(faults, "check", () => (call.check = judgeCheck(short(r.raw.get("check")))));
}

function buildMake(r, call, faults) {
  const inParams = '{"press": "press.md", "brand": "easybrandkit-acme"}';
  const example = r.from === "params" ? inParams : "easypresskit press.md --brand easybrandkit-acme";
  if (r.press.length > 1) {
    const given = r.press.slice(0, 3).map((each) => shown(cut(withoutKeys(each, { isFile: true }), 40)));
    faults.push(fault(`Give one press.md, and ${r.press.length} were given: ${given.join(", ")}; put all into one file, or quote a text`));
  } else if (!r.press.length && !r.wrong.length) {
    faults.push(fault(`Give press.md, a file or the text itself, or "check" with the address of a page, for example: ${example}`));
  }
  for (const name of ["brand", "fonts", "before", "out", "files"]) call[name] = r.raw.get(name) ?? null;
  if (call.files && call.files.length > FILES_MOST) {
    faults.push(fault(`files takes at most ${FILES_MOST} places, and was given ${call.files.length}; give the folder they are in`));
  }
  for (const [name, one] of Object.entries(VALUES)) {
    if (!r.raw.has(name)) continue;
    judge(faults, name, () => (call[name === "as-of" ? "asOf" : name] = one(short(r.raw.get(name)))));
  }
  if (r.raw.has("embargo")) {
    judge(faults, "embargo", () => (call.embargo = judgeEmbargo(short(r.raw.get("embargo")))));
  }
  call.press = textOrFile(r.press[0], "press.md", faults, (text) => {
    const read = readPress(text, { file: "press.md" });
    const { press } = read;
    if (press.name && !call.lang && !r.raw.has("lang") && !languageOf(press.words, press.headings)) read.faults.push(fault(untold("press.md")));
    // `needs`: what is missing where no release tells it either.
    return read.needs && !r.raw.has("release") ? { faults: [...read.faults, read.needs] } : read;
  });
  let release = null;
  call.release = textOrFile(r.raw.get("release"), "release.md", faults, (text) => {
    const read = readRelease(text, { file: "release.md" });
    ({ release } = read);
    return read;
  });
  if (call.embargo && !call.embargo.isLifted) faults.push(...judgeHour(call.embargo, { release, before: call.before !== null }));
}

// A value, or each of a list, no longer than any that is right: no pattern reads one of 60 MB.
function short(value) {
  const long = [value].flat().find((each) => each.length > VALUE_MOST);
  if (long !== undefined) throw new Error(`it has ${long.length} characters, and none that is right has more than ${VALUE_MOST}`);
  return value;
}

// Puts what `step` throws among the faults, with the parameter's name before it.
function judge(faults, name, step) {
  try {
    step();
  } catch (err) {
    // Only the words of a refusal: a fault of the kit itself is told as one.
    if (err.constructor !== Error || err.code) throw err;
    faults.push(fault(`${name}: ${err.message}`));
  }
}

// { text } or { file } from what was given, or null. A text is judged by its size and
// then by what `read` finds wrong in it.
function textOrFile(value, file, faults, read) {
  if (value === undefined) return null;
  if (!isText(value)) return { file: value };
  const long = sizeFaults(value, file);
  faults.push(...(long.length ? long : read(value).faults));
  return { text: value };
}

// The call once the folder the run starts in is there and each path has room as a
// whole path from there; else refused with it, and a --params-once file is left.
function startable(call) {
  const why = ["help", "version"].includes(call.use) ? "" : startRefusal(call);
  if (why) throw refusal(why);
  return call;
}

const parse = (argv) => build(readArgv(argv));

// ─── a kit ────────────────────────────────────────────────────────────────

// The steps of a run in the order of the design's section 4. The work of each is another
// file's, asked for as it is needed, so that loading this one starts and opens nothing.
// All of them fill one `job`. Whatever has to be put right in the call, the words and the
// files is told in one answer, so a step whose faults are known goes on to the next.
async function make(call, { log, piped }) {
  const folder = require("./lib/folder");
  const now = Date.now();
  const job = { call, log, piped, now, version, asOf: call.asOf || localDay(now), notes: [], faults: [] };
  // After its hour a kit may take the place of one that is online.
  const { runsStill } = require("./lib/embargo");
  const runs = call.embargo !== null && !call.embargo.isLifted && runsStill(call.embargo, now);
  const about = { files: filesOf(call), embargo: runs };
  if (call.out !== null) job.plan = await gather(job, () => folder.choose(call.out, about));
  await readWords(job);
  if (call.out === null) job.plan = await gather(job, () => defaultPlan(job.root, about));
  await judgeHours(job);
  await readGiven(job);
  await findFiles(job);
  stopAt(job.faults);
  await require("./lib/chrome").chromeReady();
  job.run = folder.begin(job.plan);
  try {
    if (job.run.said) job.notes.push(note("first", job.run.said));
    const answer = await draw(job);
    folder.finish(job.run);
    return { answer, code: 0 };
  } catch (err) {
    throw folder.fail(job.run, err);
  }
}

const filesOf = ({ press, release, brand, fonts, files, before }) =>
  [press.file, release && release.file, brand, fonts, ...(files || []), before].filter(Boolean);

// Today by this computer, as "2027-02-01".
function localDay(now) {
  const day = new Date(now);
  const two = (number) => String(number).padStart(2, "0");
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

// gather() for a step that gives { faults, notes } beside what it found, or null where it
// stopped at a fault: whoever reads on stands that, so that all faults are told together.
async function take(job, step) {
  const found = await gather(job, step);
  if (!found) return null;
  job.faults.push(...found.faults);
  job.notes.push(...found.notes);
  return found;
}

// 3. The words. What press.md is called in the answer is the name it was given by.
async function readWords(job) {
  const { call, log } = job;
  // What is no file here can be an address, and its name a key.
  const nameOf = (what) => {
    const { file } = call[what];
    return file === undefined ? `${what}.md` : shown(cut(path.basename(fs.existsSync(file) ? file : withoutKeys(file)), 80));
  };
  job.names = { press: nameOf("press"), release: call.release && nameOf("release") };
  // What was given as words, as it was written: a file that is made may hold these addresses.
  job.texts = [];
  const read = (what, file, reader) => {
    log(`Reading ${job.names[what]}`);
    return take(job, async () => {
      job.texts.push(textIn(call[what], what, job.names[what]));
      return inThread(file, reader, job.texts.at(-1), job.names[what]);
    });
  };
  const press = await read("press", "pressmd.js", "readPress");
  const release = call.release && (await read("release", "releasemd.js", "readRelease"));
  if (press && press.needs && !call.release) job.faults.push(press.needs);
  // Nothing goes on without a name.
  if (!press || !press.press.name) stopAt(job.faults);
  Object.assign(job, { press: press.press, release: release ? release.release : null });
  tellLanguage(job);
}

// The text of press.md or of a release: that of the call, or the file's.
function textIn(given, what, called) {
  if (given.text !== undefined) return given.text;
  const { readText } = require("./lib/files");
  const { TEXT_MOST } = require("./lib/call");
  if (!fs.existsSync(given.file)) throw refusal(missingFile(given.file, what));
  const noText = `${called} is no plain text in UTF-8; save it as one`;
  try {
    const text = readText(given.file, TEXT_MOST, "a text of a kit");
    if (text.includes("\0")) throw refusal(noText);
    stopAt(sizeFaults(text, called));
    return text;
  } catch (err) {
    throw err.code === "ENOTUTF8" ? refusal(noText) : err;
  }
}
const HOW_IT_IS = {
  press: 'Write it first: "# " and the name, one sentence, then the parts, each under "## "',
  release: "Write it first, or give the text itself",
};
const missingFile = (file, what) => `There is no file "${shown(cut(withoutKeys(file)))}". ${HOW_IT_IS[what]}`;

async function inThread(file, reader, text, called) {
  try {
    return await require("./lib/worker").readInThread(file, reader, [text, { file: called }]);
  } catch (err) {
    if (!err.late && !err.large) throw err;
    throw refusal(`${called} takes too long to read; write it simpler, in plain Markdown`);
  }
}

// The language, by the call or from the words, and with it the page's own words.
function tellLanguage(job) {
  const { call, press } = job;
  const { pageWords } = require("./lib/words");
  const { direction } = require("./lib/text");
  const told = call.lang ? { language: call.lang, by: "lang" } : languageOf(press.words, press.headings);
  if (!told) job.faults.push(fault(untold(job.names.press)));
  job.language = { tag: told ? told.language : "en", by: told ? told.by : "" };
  job.rtl = direction([press.words], job.language.tag) === "rtl";
  // The start of every file's name.
  job.root = rootName(press.name, { german: job.language.tag.startsWith("de"), page: call.page });
  const { words, english } = pageWords(job.language.tag, call.labels);
  job.words = words;
  if (!english.length || !told) return;
  job.notes.push(note("first",
    `The page's own words are in English, as easypresskit has none in "${job.language.tag}": ` +
      `give yours as "labels", such as ["${english[0]}: ..."]. The names are ${english.join(", ")}`));
}

// 2, where no folder was given: one named after the kit.
function defaultPlan(root, about) {
  const name = defaultName(root);
  const noRoom = defaultRefusal(name);
  if (noRoom) throw refusal(noRoom);
  return require("./lib/folder").byDefault(name, about);
}

// The earlier kits this run can know of: the one of `before`, the one it replaces and those
// that lie beside its folder; then the embargo, against each of them and against the words.
async function judgeHours(job) {
  const { call, plan } = job;
  const { readBefore } = require("./lib/compare");
  const { folderOf } = require("./lib/paths");
  const { kitsBeside, leftOut } = require("./lib/beside");
  const { placeEmbargo, hoursOf, isHeldNow } = require("./lib/embargo");
  const replaced = plan && plan.earlier && { given: plan.given, record: plan.earlier.record };
  job.before = call.before === null ? replaced : await gather(job, () => readBefore(call.before));
  keepNames(job, replaced);
  const beside = plan ? kitsBeside(plan.given, job.press.name, call.before === null ? [] : [folderOf(call.before)]) : { kits: [], all: 0 };
  job.beside = beside.kits;
  if (leftOut(beside)) job.notes.push(note("hold", leftOut(beside)));
  const held = job.beside.filter(({ record, isNear }) => !isNear && isHeldNow(record, job.now));
  job.earlier = [job.before, ...(replaced === job.before ? [] : [replaced]), ...held].filter(Boolean);
  job.lifts = Boolean(call.embargo && call.embargo.isLifted);
  const placed = call.embargo && !job.lifts && (await take(job, () => placeEmbargo(call.embargo, job)));
  job.embargo = placed ? placed.embargo : null;
  await take(job, () => hoursOf(job));
}

// The files keep the names an earlier kit gave them, so that links to them live on, and what is
// new against it begins with which kit that is where the call does not name it.
function keepNames(job, replaced) {
  const { before } = job;
  if (!before) return;
  const { rootIn } = require("./lib/paths");
  if (before === replaced)
    job.notes.push(note("new", `Compared with the kit that stood in ${shown(before.given)}, which this one replaced.`));
  const root = rootIn(before.record);
  if (!root || root === job.root) return;
  const how = before === replaced ? "in another folder" : 'without "before"';
  job.notes.push(note("new", `The files keep their names, so links to them live on; ${how} they get new ones.`));
  Object.assign(job, { root, saysNames: true });
}

// 4. What is given beside the words.
async function readGiven(job) {
  const { call } = job;
  const { readBrand } = require("./lib/brand");
  // What reads on goes by a kit without a brand where this one had a fault, which is told.
  job.brand = (await take(job, () => readBrand(call.brand))) || readBrand(null);
  job.site = await take(job, () => require("./lib/facts").readSite(call.brand));
  job.fonts = await take(job, () => require("./lib/fonts").readFonts(call.fonts, { brand: job.brand }));
}

// 5. The files press.md names, by their names, first bytes and sides.
async function findFiles(job) {
  const { call, press, brand, before } = job;
  const base = call.press.file === undefined ? "." : path.dirname(call.press.file);
  const find = () => require("./lib/pictures").findFiles(press, { base, files: call.files || [], brand, before, names: job.names });
  job.found = await take(job, find);
  // One picture under two names was taken once, and its other line says nothing further.
  const taken = new Set((job.found ? job.found.pictures : []).map(({ at }) => at));
  if (job.found && !job.found.faults.length) press.pictures = press.pictures.filter(({ at }) => taken.has(at));
}

// 6 to 10. One Chrome for all, and one answer at the end.
async function draw(job) {
  const steps = require("./lib/make");
  job.studio = await require("./lib/chrome").studio();
  try {
    await steps.cleanFiles(job);
    await steps.findLetters(job);
    await steps.layOut(job);
    await steps.checkPages(job);
    await steps.pack(job);
    return await steps.report(job);
  } finally {
    await job.studio.close();
  }
}

// ─── a check ──────────────────────────────────────────────────────────────

function refuseNoFolder(given) {
  const { lookOrNull } = require("./lib/files");
  const there = lookOrNull("lstatSync", path.resolve(given));
  if (there && there.isDirectory()) return;
  const why = there && there.isSymbolicLink() ? "is a link, which is not followed; give the folder it leads to" :
    there ? "is no folder; give the folder the page lies in" : "is no folder here; an address begins with https://";
  // The name of what is there is one, and any other value may be meant as an address.
  throw refusal(`"${shown(cut(withoutKeys(given, { isAddress: !there })))}" ${why}`);
}
async function checkPage(call, { log, piped }) {
  const folder = require("./lib/folder");
  const { readPlace, writtenOf, answerOf } = require("./lib/check");
  const { check } = call;
  const files = check.folder ? [check.folder] : [];
  if (check.folder) refuseNoFolder(check.folder);
  const name = defaultCheckName(check);
  const plan = call.out === null ? folder.byDefault(name, { kind: "check", files }) : folder.choose(call.out, { kind: "check", files });
  const found = await readPlace(check, { log, now: Date.now(), version });
  const run = folder.begin(plan);
  try {
    for (const { file, text } of writtenOf(found)) run.write(file, text);
    folder.finish(run);
  } catch (err) {
    throw folder.fail(run, err);
  }
  return { answer: answerOf(found, { dir: run.given, said: run.said, piped }), code: found.toFix.length || found.inPart ? 1 : 0 };
}

// ─── the program ──────────────────────────────────────────────────────────

async function main() {
  // First, before any write: when a write to stdout or stderr fails, as when whatever
  // reads it went away (EPIPE), a terminal was closed (EIO) or the disk is full
  // (ENOSPC), the run goes on quietly to its end, its files in place, and ends with
  // its own exit code. Touching both streams also makes a pipe's descriptor not wait,
  // as writeAll() needs to give up on a reader that never reads (lib/params.js).
  for (const stream of [process.stdout, process.stderr]) stream.on("error", () => {});
  const argv = process.argv.slice(2);
  let call;
  let form = null;
  // Asked for JSON by --json before any --, or by json in the parameters.
  let json = (argv.includes("--") ? argv.slice(0, argv.indexOf("--")) : argv).includes("--json");
  // A run made with one of the parameters' spellings, which a program or an assistant
  // writes: its refusals come without the usage of the flags.
  const params = spellingAt(argv, VALUED) >= 0;

  try {
    // The parameters as one JSON object, read and taken before any other work: a
    // --params-once file goes once they are taken, before any file, folder or program is
    // looked at, and stays, as the refusal says, where the kit refuses them
    // (lib/params.js takeParams()).
    form = paramsForm(argv, VALUED);
    const taking = (object) => {
      json = object.json === true;
      return startable(build(readObject(object)));
    };
    call = form ? await takeParams(form, taking) : startable(parse(argv));
    if (form) form.taken = true;
  } catch (err) {
    // The usage follows a wrong flag, for the person who typed it, and not a call made
    // with the parameters nor faults of the words.
    const words = err.faults && err.faults.some(({ file }) => file !== null);
    return stop(err.faults ? err : refusal(err.message), { json, usage: params || words ? "" : `\n${USAGE}\n` });
  }
  if (call.use === "help") return void process.stdout.write(`${USAGE}\n`);
  if (call.use === "version") return void process.stdout.write(`${version}\n`);
  // The kit's own listeners for SIGINT, SIGTERM and SIGHUP come once the parameters are
  // taken, as takeParams() holds those signals across the removal of a --params-once
  // file.
  const folder = require("./lib/folder");
  folder.stopOnSignals({ json });
  const log = json ? () => {} : (words) => process.stderr.write(`${words}...\n`);
  try {
    stopAt(diskFaults(call).map((words) => fault(words)));
    // How the call came decides what the answer says of the next one.
    const piped = Boolean(form) && form.flag === "--params" && form.value === "-";
    const { answer, code } = await (call.use === "check" ? checkPage : make)(call, { log, piped });
    process.stdout.write(json ? `${toJson({ ok: true, ...answer.json }, 2)}\n` : `${terminal(answer.text)}\n`);
    process.exitCode = code;
  } catch (err) {
    // Ctrl-C stops the whole process group, and Chrome can end before this process
    // hears its own signal: a run that failed after it began gives that signal a moment
    // to come, and a stopped run has said so and ends by it.
    await new Promise((resolve) => setImmediate(resolve));
    if (folder.began()) await new Promise((resolve) => setTimeout(resolve, 200));
    if (!folder.stopped()) stop(err, { json, form: form && form.taken ? form : null });
  }
}

// The one stop of a run, for what has to be put right (code 2) and for a failure (code
// 1): on stdout as one line of JSON where it was asked for, and on stderr, several faults
// as a list there. What became of a --params-once file is said behind it: `form` where
// it is gone by now, and in the error's own message where it was left as it was. The
// process ends once all is written, as a reader that reads slowly gets all of it.
function stop(err, { json = false, form = null, usage = "" } = {}) {
  const wrong = err instanceof Faults;
  const message = removedWords(err.message, form);
  if (json) process.stdout.write(`${toJson({ ok: false, error: message })}\n`);
  const all = wrong ? oneLine(err.faults) : err.message;
  const lines = wrong ? asList(err.faults) : [err.message];
  const behind = message.startsWith(all) ? message.slice(all.length) : "";
  if (lines.length === 1) lines[0] += behind;
  else if (behind) lines.push(`${behind.replace(/^\W*(?:and )?/, "")}${form ? "; write a new one for the next run" : ""}`);
  // A line break in a name or a value is none of the list's own.
  process.stderr.write(`easypresskit: ${lines.map((line) => terminal(shown(line))).join("\n")}\n${usage}`);
  process.exitCode = wrong ? 2 : 1;
}

// The process ends once main's last words are written, or 10 s after the reader last
// took any of them (lib/params.js endInTime()), a name the system still looks up for a
// check or not (lib/address.js endPastLookups()).
if (require.main === module) {
  main().finally(() => {
    require("./lib/params").endInTime();
    require("./lib/address").endPastLookups();
  });
}

module.exports = { parse, readArgv, readObject, build, isText, USAGE, VALUED_NAMES };
