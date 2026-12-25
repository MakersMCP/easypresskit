"use strict";

// The facts of press.md beside the words of the site and of the release (design 9). Of
// each fact one of three things is said, and never a verdict:
//
//   on        a sentence there says the same: every number with its unit, currency and
//             period, every name, and a word of the fact beside them. Two whole days need no
//             such word, and in the release money needs none
//   nearest   a sentence that shares its label, or has a number of the same kind
//   nothing   nothing near it was found on the pages that were read
//
// Whether two sentences contradict each other is for whoever reads them. It is a second
// net under the reading of the assistant, so "on" is said late rather than early: a value
// called the same that is not would be looked at by nobody again.
//
// What a page says is somebody else's words: it is matched here, and quoted by the answer
// on one line in a code span (text.quoted), at most 200 letters of it.

const fs = require("node:fs");
const path = require("node:path");
const { note } = require("./faults");
const { readJson, readText } = require("./files");
const { days, isWeekday, monthYears } = require("./days");
const { plain } = require("./inline");
const { numbersIn, unitOf, stem, isTimes, periodOf } = require("./quantity");
const { clusters, oneLine } = require("./text");
const { fold, SAME, tableLanguage, withoutTax } = require("./words");

const MOST_PAGES = 20;
const PAGE_MOST = 1024 * 1024;
// All pages together: about ten seconds of reading at the worst.
const SITE_MOST = 4 * PAGE_MOST;
const QUOTE = 200;
// A line longer than this is cut, so that no sentence is as long as a page.
const SENTENCE_MOST = 2_000;

// ─── the pages of the site ────────────────────────────────────────────────

const isFolder = (at) => fs.existsSync(at) && fs.statSync(at).isDirectory();

// The pages easybrandkit saved beside its brand.json, as { pages, faults, notes }: each
// page as { page, url, day, lines }. Read in the order of their names, 20 of them.
function readSite(brandPath) {
  const nothing = { pages: [], faults: [], notes: [] };
  if (!brandPath || !fs.existsSync(brandPath)) return nothing;
  const root = isFolder(brandPath) ? brandPath : path.dirname(brandPath);
  const folder = [path.join(root, "brand", "pages"), path.join(root, "pages")].find(isFolder);
  const names = folder
    ? fs
        .readdirSync(folder)
        .filter((name) => /^[\w-][\w.-]{0,200}\.(?:md|txt)$/.test(name))
        .sort()
    : [];
  if (!names.length) return { ...nothing, notes: [note("first", noPages(root))] };
  const notes = [];
  if (names.length > MOST_PAGES)
    notes.push(
      note("first", `The brand folder holds ${names.length} pages of the site; the facts were held against the first ${MOST_PAGES}.`),
    );
  const pages = [];
  let left = SITE_MOST;
  for (const name of names.slice(0, MOST_PAGES)) {
    try {
      const text = readText(path.join(folder, name), PAGE_MOST, "a page of the site");
      left -= text.length;
      if (left < 0) {
        notes.push(
          note("first", `The pages of the site are longer than 4 MB; the facts were held against the first ${pages.length} alone.`),
        );
        break;
      }
      pages.push(pageOf(text, name));
    } catch (err) {
      if (!err.faults && !err.code && err.constructor !== Error) throw err;
      notes.push(note("first", `pages/${name} of the brand folder could not be read, so no fact was held against it.`));
    }
  }
  return { pages, faults: [], notes };
}

const noPages = (root) =>
  "The brand folder holds no pages of the site, so the facts were held against nothing. " +
  `easybrandkit saves them with {"url": "${addressOf(root)}", "facts": true}.`;

// The site's address in brand.json, or an example.
function addressOf(root) {
  const example = "https://lanternfish.example";
  const file = [path.join(root, "brand", "brand.json"), path.join(root, "brand.json")].find((one) => fs.existsSync(one));
  if (!file) return example;
  try {
    const { url } = readJson(file, PAGE_MOST, "a brand.json");
    const { protocol, origin } = new URL(url);
    return /^https?:$/.test(protocol) ? origin : example;
  } catch {
    return example;
  }
}

// A page's file: its address and day stand above the fence that holds its words.
function pageOf(text, name) {
  const lines = text.split(/\r?\n/);
  const open = lines.findIndex((line) => /^`{3,}\w*$/.test(line));
  const fence = open < 0 ? "" : /^`+/.exec(lines[open])[0];
  const end = open < 0 ? -1 : lines.lastIndexOf(fence);
  const head = open < 0 ? [] : lines.slice(0, open);
  const body = end > open ? lines.slice(open + 1, end) : lines.slice(open + 1);
  const find = (pattern) => (head.map((line) => pattern.exec(line)).find(Boolean) || ["", ""])[1];
  const url = find(/^Address: <([^>]{1,2000})>/);
  return { page: pageName(url, name), url, day: find(/^Read on (\d{4}-\d{2}-\d{2})/), lines: body.map(asRead).filter(Boolean) };
}
function pageName(url, name) {
  try {
    const { pathname } = new URL(url);
    return pathname === "/" ? "home page" : oneLine(pathname).slice(0, 80);
  } catch {
    return name.replace(/\.\w+$/, "");
  }
}
// A line without the marks easybrandkit writes before it.
const asRead = (line) =>
  oneLine(
    line
      .replace(/^\s{0,20}(?:#{1,6}|[-*•])\s/, "")
      .replace(/\[image:[^\]]{0,500}\]/g, "")
      .replace(/^Title: /, ""),
  );

// ─── the words of a sentence ──────────────────────────────────────────────

const STOP = new Set(
  (
    "the and for with its our your you are has have from that this per und oder der die das den dem ein eine einer mit von fur ist sind " +
    "im zur zum ve ile bir icin olan veya les des une pour dans avec est sur los las una para con del que uma com dos il gli per con una " +
    "della dei van het een voor met op"
  ).split(" "),
);
const WORD = new RegExp(
  "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー]+|" +
    "(?:(?!\\p{Script=Han}|\\p{Script=Hiragana}|\\p{Script=Katakana})[\\p{L}\\p{M}])+(?:['’]\\p{L}+)?",
  "gu",
);
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

// The words of some text as [{ word, stem }], small ones left out. Japanese puts no space
// between words, so any two of its letters beside each other are one.
function wordsOf(text) {
  const out = [];
  for (const [word] of text.matchAll(WORD)) {
    if (CJK.test(word))
      for (let i = 0; i + 2 <= word.length || i === 0; i++) out.push({ word: word.slice(i, i + 2), stem: word.slice(i, i + 2) });
    else if (word.length > 2 && !STOP.has(fold(word))) out.push({ word, stem: stem(word.replace(/['’].*$/, "")) });
  }
  return out;
}
const phraseOf = (text) =>
  fold(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const stemsOf = (words) => new Set(words.map((one) => one.stem));

// "without tax" and "with tax" are not the same.
const NOT =
  /\b(?:without|not?|excluding|excl|plus|ohne|keine?n?|nicht|zzgl|haric|degil|sans|hors|sin|sem|senza|escluso|zonder|exclusief)\b|بدون|بلا/;
const isNot = (text) => NOT.test(fold(text));
// The same around a number of a sentence: "not 89 euros", "89 euros plus tax", but not
// "weighs 92 grams and has no battery".
const isNotAt = ({ text }, { at, end }) =>
  isNot(text.slice(Math.max(0, at - 12), at)) || isNot(text.slice(end, end + 30).split(/[.;!?]| (?:and|und|ve|et|y|e|en|و) /u)[0]);

// A line in sentences; "St. Orla", "z. B. so" and "26. September" stay whole.
const NO_END = /(?:^|[^\p{L}])\p{L}{1,3}\.$/u;
const DAY_NUMBER = /(?:^|\s)\d{1,2}\.$/;
function cutSentences(line) {
  const out = [];
  for (const part of line.split(/(?<=[.!?؟]["”»]?) (?=[\p{Lu}\p{Lo}"“„«])|(?<=。)/u)) {
    const last = out[out.length - 1];
    if (last && ((last.length < 25 && NO_END.test(last)) || DAY_NUMBER.test(last))) out[out.length - 1] += ` ${part}`;
    else out.push(part);
  }
  return out.flatMap((text) =>
    text.length <= SENTENCE_MOST ? [text] : text.match(new RegExp(`[^]{1,${SENTENCE_MOST}}(?= |$)|[^]{1,${SENTENCE_MOST}}`, "g")),
  );
}

// The sentences of some pages with what is asked of each, and how rare each word is. What
// stands in a short line above goes with it: "Price" and "99 €" are two lines of a page.
function sentencesOf(pages, language) {
  const all = [];
  // A line that stands on every page of a site is asked once.
  const known = new Set();
  for (const { page, day, lines } of pages) {
    lines.forEach((line, i) => {
      const isShort = line.length < 70;
      // A label has no full stop: what is a sentence of its own says nothing about the next.
      const isLabel = (one) => one && one.length < (isShort ? 90 : 60) && !/[.!?。؟]$/.test(one);
      const above = (isShort ? [lines[i - 2], lines[i - 1]] : [lines[i - 1]]).filter(isLabel);
      const below = isShort && lines[i + 1] && lines[i + 1].length < 50 ? lines[i + 1] : "";
      // "1M" with "units shipped" under it: a number alone in its line.
      if (below && wordsOf(line).length < 2 && /\d/.test(line)) above.push(below);
      const key = [line, ...above].join("\n");
      if (known.has(key)) return;
      known.add(key);
      for (const text of cutSentences(line)) {
        const numbers = numbersIn(text, language);
        // "99 €" with "a month" in the line below it.
        for (const one of numbers)
          if (one.kind === "money" && !one.period && below && /[€$£₺¥\d]$/.test(text)) one.period = periodOf(below);
        all.push({
          page,
          day,
          text,
          numbers,
          own: stemsOf(wordsOf(text)),
          beside: stemsOf(above.flatMap(wordsOf)),
          above: lines[i - 1] && above.includes(lines[i - 1]) ? lines[i - 1] : "",
          below: above.includes(below) ? below : "",
          phrase: ` ${phraseOf(text)} `,
        });
      }
    });
  }
  const seen = new Map();
  for (const { own, beside } of all) for (const word of new Set([...own, ...beside])) seen.set(word, (seen.get(word) || 0) + 1);
  const rarity = (word) => Math.min(4.5, Math.log((all.length + 1) / ((seen.get(word) || 0) + 0.5)));
  return { all, rarity };
}

// ─── a fact beside a sentence ─────────────────────────────────────────────

// The stems of a label's own words, `said`, and with them those of every word that means the same, `means`.
function labelStems(label) {
  // "Year of founding" is about the founding: a unit is a word of the label only where it stands alone.
  const all = wordsOf(label);
  const telling = all.filter(({ word }) => !unitOf(word));
  const said = stemsOf(telling.length ? telling : all);
  const means = new Set(said);
  const words = fold(label).match(/[\p{L}\p{M}\p{N}']+/gu) || [];
  const isIn = (known) =>
    words.some((word) => word === known || (known.length > 4 && word.startsWith(known))) ||
    (CJK.test(known) && fold(label).includes(known));
  for (const row of SAME) if (row.some(isIn)) for (const known of row) for (const one of wordsOf(known)) means.add(one.stem);
  return { said, means };
}

// What every sentence is asked about a fact: its numbers, its label, and of the value the
// words, the names among them and the phrases between its commas.
// The day of the week beside a date and what a price says of its tax are asked for by no release.
const COMMON_CAPITALS = /^(?:USB|LED|GPS|LTD|GMBH|INC)$/i;
function askedOf({ label, value }, language) {
  const text = oneLine(plain(value));
  const numbers = numbersIn(text, language);
  const inDays = [...days(text), ...monthYears(text)].map((day) => fold(day.text));
  const isAsked = ({ word }) =>
    !unitOf(word) && !isTimes(word) && !isWeekday(word) && !inDays.some((day) => day.includes(fold(word)));
  const words = wordsOf(withoutTax(text)).filter(isAsked);
  // A capital makes a name, but for the first word of a value that begins as a sentence does.
  const first = text.split(" ")[0];
  const hasCapitals = /\p{Lu}/u.test(text);
  const isFirst = ({ word }, i) => i === 0 && numbers.length > 0 && word === first && language !== "de" && !/\p{Lu}.*\p{Lu}/u.test(word);
  const names = words
    .filter(({ word }) => (hasCapitals ? /^\p{Lu}/u.test(word) : !/^\p{Script=Latin}/u.test(word)))
    .filter((one, i) => !isFirst(one, i) && !COMMON_CAPITALS.test(one.word));
  const phrases = text
    .split(/ ?[,，、،] ?| (?:and|und|ve|et|y|e|en|و) /u)
    .map(phraseOf)
    .filter(Boolean);
  return { text, numbers, words, names, phrases, whole: phraseOf(text), isNot: isNot(text), label: labelStems(oneLine(label)) };
}

const isDay = ({ kind }) => kind === "date" || kind === "month" || kind === "year";
const share = (one, other) => one.next.some((word) => word.length > 2 && other.next.includes(word));

// The same day, also where one of them is said without its year: "on sale from 1 February".
const isSameDay = (mine, theirs) =>
  mine.value.length && theirs.value.length
    ? mine.value.length === 1 && theirs.value.includes(mine.value[0])
    : mine.monthDay.length === 1 && theirs.monthDay.includes(mine.monthDay[0]);

// Whether a number of the site says what one of the fact does. `link` tells whether the
// sentence has a word of the label, `shared` one of the value.
function isSame(mine, theirs, { link, shared }) {
  if (theirs.bound !== mine.bound) return false;
  if (mine.kind === "date") return theirs.kind === "date" && isSameDay(mine, theirs);
  if (mine.kind === "month")
    return (theirs.kind === "month" || theirs.kind === "date") && theirs.value.some((iso) => mine.value.includes(iso.slice(0, 7)));
  if (mine.kind === "year") {
    if (!link && !shared) return false;
    return theirs.kind === "year"
      ? mine.value === theirs.value
      : isDay(theirs) && theirs.value.some((iso) => Number(iso.slice(0, 4)) === mine.value);
  }
  if (theirs.kind !== mine.kind || theirs.value !== mine.value) return false;
  if (mine.kind === "money") return mine.unit === theirs.unit && mine.period === theirs.period;
  if (mine.unit !== theirs.unit) return !mine.unit && theirs.unit === "people" && link;
  if (mine.unit) return true;
  return share(mine, theirs) || (mine.next.length ? shared : link);
}

// Whether two numbers measure the same kind of thing: a currency, a unit, a counted thing, days.
// A year alone is near no whole day: "in 2024" says nothing about 9 February 2027.
function isOfKind(mine, theirs, link) {
  if (isDay(mine)) return isDay(theirs) && (mine.kind === "year" || theirs.kind !== "year");
  if (mine.kind !== theirs.kind) return false;
  if (mine.unit === theirs.unit) return Boolean(mine.unit) || share(mine, theirs);
  // "over 40" under "Team", and "a team of 31": people without the word for them.
  return Boolean(link) && isPeople(mine, theirs);
}
const isPeople = (one, other) => [one.unit, other.unit].sort().join() === ",people";
const isEqual = (mine, theirs) => {
  if (mine.kind === "money" && mine.period !== theirs.period) return false;
  if (mine.kind === "year" && Array.isArray(theirs.value)) return theirs.value.some((iso) => Number(iso.slice(0, 4)) === mine.value);
  if (mine.kind === "date" && theirs.kind === "date" && isSameDay(mine, theirs)) return true;
  return JSON.stringify(mine.value) === JSON.stringify(theirs.value);
};
// The same number, whatever stands behind it, where it is no small one that stands everywhere.
const isTelling = (mine, theirs) => isEqual(mine, theirs) && (Boolean(mine.unit) || isDay(mine) || mine.value >= 20);
// The same number in another unit, or money in another currency: it was mixed up, or is another price.
const isInOther = (mine, theirs) =>
  (mine.kind === "money" && theirs.kind === "money" && mine.unit !== theirs.unit) ||
  (!isDay(mine) && !isDay(theirs) && mine.value === theirs.value && Boolean(mine.unit && theirs.unit) && mine.unit !== theirs.unit);

// All the value's words stand together there: "Marit de Wolde".
const holdsPhrases = ({ phrases }, { phrase }) =>
  phrases.length > 0 && phrases.every((one) => (CJK.test(one) ? phrase.includes(one) : phrase.includes(` ${one} `)));

// The whole value stands there word by word, and is long enough to be no chance.
const VERBATIM = 4;
const isVerbatim = ({ whole }, { phrase }) => whole.split(" ").length >= VERBATIM && phrase.includes(` ${whole} `);

// Whether a value says enough without a word of its label: "12 March to 26 September 2027"
// anywhere, and money in a release, which speaks of one thing.
const isEnough = ({ numbers }, inRelease) =>
  (numbers.length > 1 && numbers.every(({ kind }) => kind === "date")) ||
  (inRelease && numbers.length > 0 && numbers.every(({ kind }) => kind === "money"));

// What one sentence is to a fact: null, or { is, tier, first, score, isBeside }.
function judged(asked, sentence, rarity) {
  const { own, beside } = sentence;
  const has = (word) => own.has(word) || beside.has(word);
  const label = [...asked.label.means].filter(has);
  const shared = asked.words.filter((one) => has(one.stem)).map((one) => one.stem);
  const pairs = asked.numbers.map((mine) => ({ mine, theirs: sentence.numbers }));
  const about = { link: label.length > 0, shared: shared.length > 0 };
  const isOn = isVerbatim(asked, sentence) || (asked.numbers.length
    ? pairs.every(({ mine, theirs }) => theirs.some((one) => isSame(mine, one, about) && isNotAt(sentence, one) === asked.isNot)) &&
      asked.names.every((one) => has(one.stem)) &&
      (about.link || about.shared || asked.isEnough)
    : about.link && holdsPhrases(asked, sentence));
  const some = (test) => pairs.some(({ mine, theirs }) => theirs.some((one) => test(mine, one)));
  const kind = some((mine, one) => isOfKind(mine, one, about.link));
  const other = some(isInOther);
  const names = asked.names.filter((one) => has(one.stem));
  const isNear = kind || (!asked.numbers.length && holdsPhrases(asked, sentence));
  // The label with a number of its kind, then the number itself elsewhere, then the label
  // or half of the names, then a number of its kind.
  // One word that means the same is not enough by itself: "since" stands in many sentences.
  const isTold = label.length > 1 || label.some((word) => asked.label.said.has(word));
  const byWords = isTold || (names.length > 0 && names.length * 2 >= asked.names.length);
  const tier = about.link && (kind || other) ? 3 : some(isTelling) ? 2.5 : byWords ? 2 : isNear ? 1 : 0;
  if (!isOn && !tier) return null;
  // "2009" says nothing against "2009, first pump in 2014".
  const isMine = (one) => asked.numbers.some((mine) => isEqual(mine, one));
  const differs = !isOn && (other || some((mine, one) => isOfKind(mine, one, about.link) && !isMine(one)));
  const weight = (words, part) => words.reduce((sum, word) => sum + rarity(word) * part, 0);
  const score =
    tier * 100 +
    weight(label, 1) +
    weight(shared, 0.5) +
    weight(
      names.map((one) => one.stem),
      0.5,
    );
  const isBeside = !label.some((word) => own.has(word)) && !shared.some((word) => own.has(word)) && label.length + shared.length > 0;
  return { isOn, tier, first: tier === 3 && differs, score, isBeside };
}

// The one sentence that says most about a fact, as { is, first, page, day, quote }.
function lookUp(fact, { all, rarity }, language, { inRelease = false } = {}) {
  const asked = askedOf(fact, language);
  asked.isEnough = isEnough(asked, inRelease);
  let on = null;
  let near = null;
  for (const sentence of all) {
    const found = judged(asked, sentence, rarity);
    if (!found) continue;
    if (found.isOn && (!on || found.score > on.score)) on = { ...found, sentence };
    if (found.tier && (!near || found.score > near.score)) near = { ...found, sentence };
  }
  const best = on || near;
  if (!best) return { is: "nothing", first: false, page: "", day: "", quote: "" };
  const { page, day } = best.sentence;
  return { is: on ? "on" : "nearest", first: !on && near.first, page, day, quote: quoteOf(best, asked) };
}

// At most 200 letters of a sentence, around the number or the word it was found by, with
// the short line above it where the label stands there.
function quoteOf({ sentence, isBeside }, asked) {
  const { text, above, below, numbers } = sentence;
  const whole = !isBeside ? text : below ? `${text} / ${below}` : above ? `${above} / ${text}` : text;
  if (whole.length <= QUOTE || clusters(whole).length <= QUOTE) return whole;
  const number = numbers.find((one) => asked.numbers.some((mine) => isOfKind(mine, one, true) || isInOther(mine, one)));
  const at = number
    ? number.at
    : Math.max(
        0,
        wordsOf(text)
          .filter((one) => asked.label.means.has(one.stem))
          .map((one) => text.indexOf(one.word))[0] || 0,
      );
  const from = at < QUOTE - 40 ? 0 : text.indexOf(" ", at - 80) + 1;
  const letters = clusters(text.slice(from, from + 4 * QUOTE));
  const most = QUOTE - 6;
  return `${from ? "..." : ""}${letters.slice(0, most).join("").trim()}${letters.length > most ? "..." : ""}`;
}

// The facts beside the pages of the site and beside the release, both null where there is
// nothing to hold them against (contract 6).
function holdFacts(press, { site, release, lang }) {
  const language = tableLanguage(lang) || "en";
  const facts = press.facts.map(({ label, value }) => ({ label, value }));
  const pages = site ? site.pages : [];
  const read = pages.length ? sentencesOf(pages, language) : null;
  return {
    pages: pages.length,
    site: read && facts.map((fact) => ({ label: fact.label, value: plain(fact.value), ...lookUp(fact, read, language) })),
    release: release ? inRelease(facts, release, language) : null,
  };
}

function inRelease(facts, release, language) {
  const read = sentencesOf([{ page: "", day: "", lines: release.text.split("\n").map(oneLine).filter(Boolean) }], language);
  const out = { of: facts.length, same: [], differ: [], untold: [] };
  for (const fact of facts) {
    const { is, first, quote } = lookUp(fact, read, language, { inRelease: true });
    if (is === "on") out.same.push(fact.label);
    else if (first) out.differ.push({ label: fact.label, value: plain(fact.value), quote });
    else out.untold.push(fact.label);
  }
  return { ...out, ...otherAmounts(facts, read, out, language) };
}

// Money in the release that is the value of no fact, with or without a word for a price beside
// it: "Lamba 2.650 TL". Where one price alone is among the facts and is not told there, it is
// held against that; the rest is named by itself. Without a price among the facts nothing is said.
function otherAmounts(facts, { all }, { same, differ, untold }, language) {
  const moneyIn = (one) => numbersIn(oneLine(plain(one.value)), language).filter(({ kind }) => kind === "money");
  const priced = facts.filter((one) => moneyIn(one).length > 0);
  if (!priced.length) return { amounts: [] };
  const prices = priced.flatMap(moneyIn);
  const isPrice = (one) => prices.some((mine) => mine.unit === one.unit && isEqual(mine, one));
  const isQuoted = (text) => differ.some(({ quote }) => quote.includes(text.slice(0, 60)));
  const amounts = all.flatMap((sentence) => {
    const said = sentence.numbers.filter((one) => one.kind === "money" && !isPrice(one)).map((one) => one.said);
    const quote = clusters(sentence.text).slice(0, QUOTE).join("");
    return said.length && !isQuoted(sentence.text) ? [{ said: [...new Set(said)], quote }] : [];
  });
  const [price] = priced;
  if (!amounts.length || priced.length > 1 || !untold.includes(price.label)) return { amounts };
  return {
    same, untold: untold.filter((label) => label !== price.label), amounts: amounts.slice(1),
    differ: [...differ, { label: price.label, value: plain(price.value), quote: amounts[0].quote }],
  };
}

module.exports = { readSite, holdFacts };
