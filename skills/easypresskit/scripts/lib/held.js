"use strict";

// What says that a text may not go out yet: an embargo by its name, and a sentence that forbids
// to publish before an hour, in the ten languages of the kit's tables. A release that is held
// back and made into a folder to upload is the one mistake nobody can take back, so every line
// that goes out, and every one that is left out, is held against these. But a release is a text
// somebody approved, and one that only tells of an embargo has to come through.
//
//   heldIn(text)   { level, name, when, text }, the sentence that says it most clearly, or null
//     SURE    it speaks of this text: an order to the reader, "Do not publish before 8 AM", or a
//             short line that stands by itself, "Under embargo"
//     DATED   it names an embargo of any kind, or forbids to publish, beside a day or an hour:
//             sure while that is still to come
//     PAST    it spoke of this text, and its day is over
//     OWN     it holds back on a line of its own above a release alone: "Hold until Tuesday"
//     MAYBE   it can well mean something else: "The trade embargo of 1962", "We do not publish
//             the names of riders until they agree"
//
// `name` is false for a sentence without the name of an embargo, `when` true for one with a day
// or an hour. Whether a day is over asks a clock, which is the caller's: `isOver(sentence)`.
// Pure, as build() calls it, and in time with the length of the text: every gap between two
// words has its bound.

const { SETTINGS } = require("./markdown");
const { fold } = require("./words");
const {
  NAME, ONLY_NEWS, NOTHING, NONE, KIND_BEFORE, KIND_BEHIND, TOLD_OF, ABOUT_THE_LINE, LEADS, UNDER, STRICTLY, THIS_TEXT, TEXT_IS_UNDER,
  ITS_NAME_FIRST, ENDS, POLITE, HEED, THEN, FROM_WHEN, FORBIDS, FORBIDS_WEAKLY, LAST_IS_ORDER, DAY_BEFORE,
  ON_ITS_OWN, ANY, CLEAR, BY_NAME, FREE_FROM, OF_NEWS_BEFORE, OF_NEWS_BEHIND,
} = require("./heldwords");

const SURE = 5;
const DATED = 4;
const PAST = 3;
const OWN = 2;
const MAYBE = 1;

// How far from a name or a forbidding word a day still belongs to it, in letters.
const NEAR = 60;
const SET_FREE = "解禁";
const SHORT_SENTENCE = 6;

// "E M B A R G O E D" is a word written for the eye.
const SPACED = /(?<![\p{L}\p{N}])\p{L}(?:[ .\-_]\p{L}){5,}(?![\p{L}\p{N}])/gu;
const together = (text) =>
  text.replace(SPACED, (letters) => letters.replace(/[ .\-_]/g, "").replace(/(embargo|ambargo|sperrfrist)/i, " $1"));

// The sentences of a text, each cut where a sign that ends one has a space behind it, but not in
// a day or an hour: "3. März", "9 a.m. on Tuesday".
const SENTENCE_END = /(?<=[.!?。！？؟]["'”’)\]]{0,2})(?<!(?<!\d)\d{1,2}\.)(?<!(?<!\p{L})\p{L}\.)\s+|(?<=。)|\n/u;
const sentencesOf = (text) => String(text).split(SENTENCE_END).filter((one) => one.trim());

const hasLetters = (text) => /[\p{L}\p{N}]/u.test(text);
// A year alone says of nothing that it is still to come.
const YEAR = /(?<!\d)(?:1[89]|20)\d\d(?!\d)/;

// One folded sentence, with what is asked of it more than once. `isAlone` is a text of this
// sentence and no other.
class Sentence {
  constructor(folded, isAlone) {
    this.text = folded;
    this.isAlone = isAlone;
    this.days = [...folded.matchAll(CLEAR)].map(({ index }) => index);
    this.daysByName = [...folded.matchAll(BY_NAME)].map(({ index }) => index);
    this.hasDay = this.days.length + this.daysByName.length > 0;
    const words = folded.split(/ +/).filter(hasLetters).length;
    this.isShort = folded.length < 200 && words <= SHORT_SENTENCE;
    this.isYearAlone = !this.hasDay && YEAR.test(folded);
    this.isOfItself = THIS_TEXT.test(folded);
    this.isToReader = this.isOfItself || POLITE.test(folded);
    this.isStrict = STRICTLY.test(folded);
  }
  // Whether a day or an hour stands from one place to another, and a day by its name too.
  dayFrom(from, to) {
    return hasBetween(this.days, from, to);
  }
  dayByNameFrom(from, to) {
    return hasBetween(this.daysByName, from, to);
  }
  // What stands before a place, with a letter for what is cut off, so that no pattern takes
  // the cut for the beginning of the sentence.
  before(index) {
    return (index > NEAR ? "x" : "") + this.text.slice(Math.max(0, index - NEAR), index);
  }
}

// Whether one of some places, in their order, lies between two: by halves, as a text can hold
// thousands of both.
function hasBetween(places, from, to) {
  let [low, high] = [0, places.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (places[middle] < from) low = middle + 1;
    else high = middle;
  }
  return low < places.length && places[low] < to;
}

// ─── an embargo by its name ───────────────────────────────────────────────

function levelOfName(sentence, name, index) {
  if (ONLY_NEWS.test(name)) return SURE;
  const lead = sentence.before(index);
  const before = lead.trimEnd();
  const end = index + name.length;
  const behind = sentence.text.slice(end, end + NEAR);
  if (OF_NEWS_BEFORE.test(before) || OF_NEWS_BEHIND.test(behind)) return SURE;
  // Fishing is set free by the same word as news.
  const isOtherKind = name === SET_FREE || KIND_BEFORE.test(before) || KIND_BEHIND.test(behind);
  if (!isOtherKind && isOfThisText(sentence, { lead, before, behind })) return SURE;
  const [from, to] = [index - NEAR, end + NEAR];
  const asksWhen = () => FROM_WHEN.test(`${before} ${behind}`);
  return sentence.dayFrom(from, to) || (sentence.dayByNameFrom(from, to) && asksWhen()) ? DATED : MAYBE;
}

// Whether the name of an embargo is a line about the text it stands in, and no story.
function isOfThisText(sentence, { lead, before, behind }) {
  const leads = LEADS.test(lead);
  if (leads && THEN.test(behind)) return true;
  const isUnder = UNDER.test(before) || /^\p{L}{0,3} alt/u.test(behind);
  if (sentence.isOfItself || (isUnder && sentence.isStrict) || TEXT_IS_UNDER.test(before)) return true;
  if ((leads || ITS_NAME_FIRST.test(lead)) && ENDS.test(behind) && !sentence.isYearAlone) return true;
  const standsAlone = sentence.isShort && (sentence.isAlone || leads);
  return standsAlone && !TOLD_OF.test(before) && !sentence.isYearAlone && !ABOUT_THE_LINE.test(sentence.text);
}

// ─── a sentence that forbids ──────────────────────────────────────────────

// The level of a forbidding part of a sentence: an order is sure, and anything else needs a
// day. What can be about a lamp as well, "do not share it until it is charged", needs one too.
function levelOfForbidding(sentence, { 0: words, index }, { isWeak, hasName }) {
  const end = index + words.length;
  const behind = sentence.text.slice(end, end + NEAR);
  const isLast = !hasLetters(behind);
  const from = isLast || DAY_BEFORE.test(words) ? index - NEAR : index;
  const isDated = sentence.dayFrom(from, end + NEAR) || sentence.dayByNameFrom(from, end + NEAR);
  const isOrder = sentence.isToReader || LEADS.test(sentence.before(index)) || (LAST_IS_ORDER.test(words) && (isLast || /yin/.test(words)));
  if (isWeak && !isDated && !(hasName && isOrder)) return 0;
  // "Interdit de publication jusqu'en 1960" begins as an order does.
  if (isOrder && !sentence.isYearAlone) return SURE;
  return isDated ? DATED : MAYBE;
}

// ─── the reading ──────────────────────────────────────────────────────────

function levelOf(folded, isAlone) {
  const sentence = new Sentence(folded, isAlone);
  const named = new Sentence(folded.replace(NONE, " "), isAlone);
  let best = null;
  const take = (level, name) => {
    if (level > (best?.level || 0)) best = { level, name, when: sentence.hasDay };
    return best?.level === SURE;
  };
  const names = [...named.text.matchAll(NAME)];
  for (const { 0: words, index } of folded.matchAll(HEED)) if (hasLetters(words) && LEADS.test(sentence.before(index))) take(SURE, true);
  for (const { 0: words, index } of folded.matchAll(FREE_FROM)) {
    const [from, to] = [index, index + words.length + NEAR];
    if (sentence.dayFrom(from, to) || sentence.dayByNameFrom(from, to)) take(DATED, true);
  }
  for (const { 0: name, index } of names) if (take(levelOfName(named, name, index), true)) return best;
  for (const [pattern, isWeak] of [[FORBIDS, false], [FORBIDS_WEAKLY, true]])
    for (const found of folded.matchAll(pattern))
      if (take(levelOfForbidding(sentence, found, { isWeak, hasName: names.length > 0 }), names.length > 0)) return best;
  if (!best && folded.search(ON_ITS_OWN) >= 0) take(OWN, false);
  return best;
}

// `isOver(sentence)` tells whether every day in a sentence is over.
function heldIn(text, { isOver = () => false } = {}) {
  let found = null;
  const sentences = sentencesOf(together(String(text)));
  for (const sentence of sentences) {
    const folded = fold(sentence);
    const one = ANY.test(folded) ? levelOf(folded, sentences.length === 1) : null;
    if (one && one.level >= DATED && isOver(sentence)) one.level = one.level === SURE ? PAST : MAYBE;
    if (one && (!found || one.level > found.level)) found = { ...one, text: sentence.trim() };
    if (found && found.level === SURE) break;
  }
  return found;
}

// Whether words speak of an embargo that holds a text back. `own` is for a release's own lines
// above its words, where the weaker ones count too.
function speaksOfEmbargo(text, { own = false } = {}) {
  const found = heldIn(text);
  return Boolean(found) && found.level >= (own ? OWN : DATED);
}

// Whether the name of an embargo of any kind stands in words that do not say there is none.
const namesEmbargo = (text) => fold(together(String(text))).replace(NONE, " ").search(NAME) >= 0;

// Whether a day, one by its name or an hour stands in some words.
const saysWhen = (text) => new Sentence(fold(text), true).hasDay;

// Whether a text names a day by its name beside the whole days in it, each given as [from, to):
// "Utrecht, 3 March 2025: embargoed until Tuesday". The name of a whole day itself, "Tuesday, 4
// March 2025", is none, nor is an hour such as noon.
const HERE = "\u0001";
const OF_WHOLE_DAY = new RegExp(`^[ ,.(]{0,3}(?:den |dem |the |le |el |il |o )?${HERE}`, "u");
const AN_HOUR = /^(?:noon|midnight|mittag|mitternacht|midi|minuit|mediodia|medianoche|mei[oa]-|mezz|middernacht|gece|полуноч)/u;
function namesOtherDay(text, whole) {
  let rest = text;
  for (const [from, to] of [...whole].reverse()) rest = `${rest.slice(0, from)}${HERE}${rest.slice(to)}`;
  const folded = fold(rest);
  return [...folded.matchAll(BY_NAME)].some(({ 0: name, index }) => {
    const behind = folded.slice(index + name.length, index + name.length + 12);
    return !AN_HOUR.test(name) && !OF_WHOLE_DAY.test(behind) && !folded.slice(0, index).endsWith(`${HERE} (`);
  });
}

// The words of a text that go out unseen, [{ where, text, at }] of markdown.js, that speak of
// an embargo.
const heldAside = (aside) =>
  aside.filter(({ where, text }, i) => !(where === SETTINGS && isNoneSet(text, aside[i + 1])) && heldIn(text) !== null);

// Whether a line of settings says that there is no embargo: "embargo: false", or nothing behind
// the colon and no line under it that goes on with it, as "embargo:" and "  date: ..." do.
const SETTING = /^["']?([^:"']{1,40})["']? ?: ?(.*)$/;
const NOTHING_SET = new RegExp(`^(?:${NOTHING}|~|-+|0|\\[\\]|\\{\\})?$`, "u");
function isNoneSet(line, next) {
  const [, name, value] = SETTING.exec(fold(line)) || [];
  // "draft: false # embargo until Tuesday" is no setting of an embargo.
  if (!name || !namesEmbargo(name)) return false;
  const bare = value.replace(/(?:^| )#.*$/, "").replace(/["']/g, "").trim();
  if (bare !== "") return NOTHING_SET.test(bare);
  return !(next && next.where === SETTINGS && /^\s+\S|^\s*- /.test(next.text));
}

module.exports = { SURE, DATED, PAST, OWN, MAYBE, heldIn, heldAside, speaksOfEmbargo, namesEmbargo, saysWhen, namesOtherDay };
