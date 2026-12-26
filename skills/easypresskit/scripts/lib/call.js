"use strict";

// The values of a call that are no path and no text of the user's: how each is judged
// and in what form it goes on. Nothing here looks at anything but the value, as another
// program asks build() of a call before a run is started (kit lessons 7.66).
//
// Each judge gives the value in one form, or throws the words of a refusal without the
// name of the parameter, which build() puts before them.

const { WORDS, placeholders } = require("./words");
const { cut } = require("./params");
const { fault } = require("./faults");
const { linkFault } = require("./inline");
const { shown, oneLine, letters, list, grouped } = require("./text");
const { withoutKeys } = require("./keys");

const PAPERS = ["a4", "letter"];

// The most bytes of press.md and of a release, as a text and as a file, and the most
// characters of a line of them.
const TEXT_MOST = 100_000;
const LINE_MOST = 8_000;
const FILES_MOST = 60;
const LABEL_LETTERS = 200;
// The most characters of any other value but a path, told before a pattern reads it.
const VALUE_MOST = 2_048;

const said = (value, most = 60) => `"${shown(cut(oneLine(value), most))}"`;
const wrong = (message) => {
  throw new Error(message);
};

function paper(value) {
  const name = value.trim().toLowerCase();
  return PAPERS.includes(name) ? name : wrong(`${said(value)} is none; there are ${list(PAPERS)}`);
}

// A day as "2027-02-01", or null: one that is in the calendar. Counted here and not by a
// Date, which build() makes none of.
const isLeap = (year) => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
function realDay(text) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!parts) return null;
  const [year, month, day] = parts.slice(1).map(Number);
  const most = month === 2 ? 28 + Number(isLeap(year)) : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return month >= 1 && month <= 12 && day >= 1 && day <= most ? text : null;
}

const asOf = (value) => realDay(value.trim()) || wrong(`${said(value)} is no day; write it as 2027-02-01`);

// The address the page will have. It goes into the PDFs and the release as a link.
function page(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    url = null;
  }
  if (!url || !/^https?:$/.test(url.protocol) || !url.hostname) wrong(`${said(withoutKeys(value, { isAddress: true }))} is no web address; write https://...`);
  if (url.username || url.password) wrong("the address holds a user name or a password; write it without");
  const fault = linkFault(url.href);
  if (fault) wrong(`the address ${fault}`);
  return url.href;
}

// A language tag as BCP 47 writes one: language, perhaps its script, its region and
// variants. Read by its form alone, as what a computer knows of languages differs.
const TAG = /^([a-z]{2,3})(?:-([a-z]{4}))?(?:-([a-z]{2}|\d{3}))?((?:-(?:[a-z0-9]{5,8}|\d[a-z0-9]{3}))*)$/i;
function lang(value) {
  const parts = TAG.exec(value.trim().replace(/_/g, "-"));
  if (!parts) return wrong(`${said(value)} is no language; write a tag such as en, de or pt-BR`);
  const [, language, script, region, more] = parts;
  const named = [
    language.toLowerCase(), script && script[0].toUpperCase() + script.slice(1).toLowerCase(), region && region.toUpperCase(),
  ].filter(Boolean);
  return named.join("-") + more.toLowerCase();
}

// Why the words for one key do not do, or "".
const KEYS = Object.keys(WORDS.en);
function labelFault(key, words, found) {
  if (!KEYS.includes(key)) return `${said(key)} is no word of the page; there are ${KEYS.join(", ")}`;
  if (!words) return `${key} has no words; write "${key}: ${WORDS.en[key]}"`;
  if (letters(words) > LABEL_LETTERS) return `${key} has ${grouped(letters(words))} letters, ${LABEL_LETTERS} are the most`;
  if (Object.hasOwn(found, key)) return `${key} is given twice`;
  const missing = placeholders(key).filter((one) => !words.includes(one));
  return missing.length ? `${key} must hold ${list(missing)}, as in "${WORDS.en[key]}"` : "";
}

// The caller's own words for the page, each "key: words", as { key: words }. All that
// does not do is told at once.
function labels(items) {
  if (items.length > KEYS.length) wrong(`there are ${KEYS.length} words of the page, and ${items.length} were given`);
  const found = {};
  const faults = [];
  for (const item of items) {
    const colon = item.search(/[:：]/);
    const key = (colon < 0 ? item : item.slice(0, colon)).trim();
    const words = oneLine(colon < 0 ? "" : item.slice(colon + 1));
    const fault = labelFault(key, words, found);
    if (fault) faults.push(fault);
    else found[key] = words;
  }
  if (faults.length) wrong(faults.join("; "));
  return found;
}

// What is checked: the address of a page, as { url }, or a folder, as { folder }. A name
// without a scheme is a folder, which the run looks for.
const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;
function check(value) {
  const scheme = SCHEME.exec(value.trim());
  if (!scheme) return { folder: value };
  if (!/^https?$/i.test(scheme[1])) return wrong(`${said(withoutKeys(value))} is no web address; write https://...`);
  return { url: page(value) };
}

// Faults of a text by its size alone, before anything reads it: all of it, and each line
// of it. `file` is how the answer names it, "press.md".
function sizeFaults(text, file) {
  const bytes = Buffer.byteLength(text);
  if (bytes > TEXT_MOST) return [fault(`it holds ${grouped(bytes)} bytes, and ${grouped(TEXT_MOST)} are the most`, { file })];
  if (text.length <= LINE_MOST) return [];
  return text
    .split(/\r\n|[\n\r\u2028\u2029]/)
    .map((line, at) => ({ long: line.length, at }))
    .filter(({ long }) => long > LINE_MOST)
    .map(({ long, at }) => {
      const words = `it is ${grouped(long)} characters long, and ${grouped(LINE_MOST)} are the most; part it with empty lines`;
      return fault(words, { file, line: at + 1 });
    });
}

// The values of a kit, in the order their refusals are told.
const VALUES = { page, lang, labels, paper, "as-of": asOf };

module.exports = { VALUES, check, realDay, sizeFaults, TEXT_MOST, LINE_MOST, FILES_MOST, VALUE_MOST, said };
