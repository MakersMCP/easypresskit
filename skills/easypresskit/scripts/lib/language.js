"use strict";

// The language of a press.md, told from its words: the script, letters only one
// language has, the small words each language is held together by. Where these leave it
// open, the language of the headings is taken only if two small words of it stand among
// the words too, as makers in other languages write English headings. Else nothing is
// told, and the run asks for `lang` and guesses nothing.

const { PARTS, KEYS, asHeading } = require("./words");
const { wordsIn } = require("./text");

// The languages of the kit's own words that are written in Latin letters, by the words
// that stand in most sentences of each.
const SMALL = {
  en: "the and of with for from is are that this your you by its has free",
  de: "der die das und mit für von ist ein eine nicht auf im",
  tr: "ve bir bu için ile olan da de çok daha",
  fr: "le la les des et une est pour dans avec du",
  es: "el la los las y una es para con del que",
  pt: "o os as um uma é para com do da não em",
  it: "il la i di che è per con una del gli nel",
  nl: "de het een en van is voor met op niet dat",
};
const SETS = Object.entries(SMALL).map(([language, words]) => ({ language, words: new Set(words.split(" ")) }));

// The words that a language's headings are, for the languages above.
const HEADINGS = new Map(
  Object.keys(SMALL).map((language) => [
    language,
    new Set(KEYS.flatMap((part) => PARTS[language][part].split(",").map(asHeading))),
  ]),
);

// How many letters of each kind the words have.
function letterShares(text) {
  const all = (text.match(/\p{L}/gu) || []).length || 1;
  const share = (pattern) => (text.match(pattern) || []).length / all;
  return {
    kana: share(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu),
    arabic: share(/\p{Script=Arabic}/gu),
    latin: share(/\p{Script=Latin}/gu),
  };
}

const smallWords = (words) => {
  const all = wordsIn(words.toLowerCase()).map((one) => one.word);
  return SETS.map(({ language, words: set }) => ({ language, count: all.filter((word) => set.has(word)).length }));
};

// The best of some counts, where it has three at least and leads the next clearly.
function clear(counts) {
  const [first, second] = [...counts].sort((a, b) => b.count - a.count);
  return first.count >= 3 && first.count >= 1.6 * second.count ? first.language : "";
}

// The language by the words alone, or "".
function byWords(words) {
  const { kana, arabic, latin } = letterShares(words);
  if (kana > 0.1) return "ja";
  // Persian and Urdu have letters that Arabic lacks, and are asked about.
  if (arabic > 0.4) return /[پچژگ]/.test(words) ? "" : "ar";
  if (latin < 0.6) return "";
  // ğ and ş with a dotless ı: Turkish, but for Azerbaijani, which has ə.
  if (/[ğş]/i.test(words) && /ı/.test(words) && !/ə/i.test(words)) return "tr";
  return clear(smallWords(words));
}

// The language most of the headings are a part's word of, or "" where two share it.
function byHeadings(headings) {
  const known = headings.map(asHeading);
  const counts = [...HEADINGS].map(([language, set]) => ({ language, count: known.filter((one) => set.has(one)).length }));
  const [first, second] = counts.sort((a, b) => b.count - a.count);
  return first.count > second.count ? first.language : "";
}

// { language, by }, or null where the words do not tell it. `words` is the sentence,
// labels, values, captions and texts, a line each, and `headings` those of the parts.
function languageOf(words, headings) {
  const told = byWords(words);
  if (told) return { language: told, by: "the words" };
  const language = byHeadings(headings);
  const stand = language && smallWords(words).find((one) => one.language === language).count;
  return stand >= 2 ? { language, by: "the headings and a few words" } : null;
}

// The refusal where they do not, `press` being what the answer calls press.md.
const untold = (press) => `The language of ${press} cannot be told for sure. Add "lang", such as "en" or "de".`;

module.exports = { languageOf, untold };
