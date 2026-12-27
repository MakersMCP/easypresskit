"use strict";

// Text the way this kit counts and shows it: letters as people see them (a
// letter with its accents, an emoji with its modifiers), words as each language
// parts them, the scripts and the direction of some words, names of files made of
// words, and names, quotes and results as a report, a terminal and a JSON file get
// them. What stands inside a line of Markdown is inline.js's.

const { UNSHOWN, UNSEEN, withoutHidden } = require("./unseen");

// Both with a language of their own, so that a text is parted alike on every
// computer, and a hosted call is judged as the run judges it.
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const parting = new Intl.Segmenter("en", { granularity: "word" });

// A printable ASCII character is a letter of its own, and the segmenter takes
// far longer to say so.
const ASCII = /^[\x20-\x7e]*$/;

function clusters(text) {
  const string = String(text);
  if (ASCII.test(string)) return string.split("");
  return Array.from(graphemes.segment(string), (part) => part.segment);
}

// The words of a text with the place each begins at, signs and spaces left out.
// Japanese, Chinese and Thai put no space between theirs, so nothing here goes by
// spaces. A text of signs alone has none, and the segmenter takes far longer to say so.
const LETTER = /[\p{L}\p{N}]/u;
function wordsIn(text) {
  if (!LETTER.test(text)) return [];
  const words = Array.from(parting.segment(String(text))).filter((part) => part.isWordLike);
  return words.map((part) => ({ word: part.segment, at: part.index }));
}

// How long a text is, as the page and every bound of the kit count it.
const letters = (text) => clusters(text).length;
// A line break ends every word, so a line of signs alone is left out before the segmenter.
const withLetters = (text) => String(text).split("\n").filter((line) => LETTER.test(line)).join("\n");
const wordCount = (text) => wordsIn(withLetters(text)).length;

// The signs of an old encoding of two bytes: the first byte runs from `row` to 0xf9, the second
// one from `column` to 0xfe. A Node.js without the tables of such encodings gives none.
function signsOf(encoding, row, column) {
  const bytes = [];
  for (let first = row; first <= 0xf9; first++) for (let second = column; second <= 0xfe; second++) bytes.push(first, second);
  try {
    return new Set(new TextDecoder(encoding).decode(Uint8Array.from(bytes)));
  } catch {
    return new Set();
  }
}

// Whether Chinese words are in Traditional signs: more of them are only in Big5, the encoding of
// Taiwan, than only in GB 2312, the mainland's first one, which has the Simplified signs. After
// easybrandkit's lib/stand.js.
let encoded = null;
function isTraditional(text) {
  encoded ||= { big5: signsOf("big5", 0xa4, 0x40), gb2312: signsOf("gb18030", 0xb0, 0xa1) };
  const { big5, gb2312 } = encoded;
  const only = (one, other) => (text.match(/\p{Script=Han}/gu) || []).filter((sign) => one.has(sign) && !other.has(sign)).length;
  return only(big5, gb2312) > only(gb2312, big5);
}

// The language of CJK words, from their letters: Japanese where there is
// kana, Korean where there is Hangul, else Chinese for Han, Traditional
// where its own characters outnumber the Simplified ones. "ja", "ko",
// "zh-Hans", "zh-Hant", or "" for words with none of them.
function cjkLanguage(texts) {
  const text = texts.join(" ");
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return "ja";
  if (/\p{Script=Hangul}/u.test(text)) return "ko";
  if (!/\p{Script=Han}/u.test(text)) return "";
  return isTraditional(text) ? "zh-Hant" : "zh-Hans";
}

// The language tag of a page of these words: "zh" alone does not say which of its two writings
// they are in, and a font draws a sign of the one as the other has it.
const chineseTag = (lang, texts) => (lang === "zh" && isTraditional(texts.join(" ")) ? "zh-Hant" : lang);

// A letter of the Arabic script, which Arabic, Persian and Urdu are
// written in, with the comma, digits and marks it shares with others.
const ARABIC = /\p{Script_Extensions=Arabic}/u;

// Whether words hold Arabic letters.
const arabicIn = (texts) => texts.some((text) => ARABIC.test(text));

// The scripts of India and Southeast Asia whose families the look names,
// in the order it names them.
const SCRIPTS = [
  "Devanagari", "Bengali", "Gurmukhi", "Gujarati", "Oriya", "Tamil", "Telugu", "Kannada", "Malayalam", "Sinhala",
  "Thai", "Lao", "Khmer", "Myanmar",
];
const SCRIPT_LETTER = Object.fromEntries(SCRIPTS.map((name) => [name, new RegExp(`\\p{Script=${name}}`, "u")]));

// Which of those scripts words hold letters of.
const scriptsIn = (texts) => SCRIPTS.filter((name) => texts.some((text) => SCRIPT_LETTER[name].test(text)));

// A letter of a script written from right to left: Arabic, Hebrew,
// Syriac, Thaana, NKo and the others Unicode gives that direction.
const FROM_THE_RIGHT = `[${[
  "Arabic", "Hebrew", "Syriac", "Thaana", "Nko", "Samaritan", "Mandaic", "Adlam", "Hanifi_Rohingya", "Yezidi", "Mende_Kikakui",
].map((name) => `\\p{Script=${name}}`).join("")}]`;
const RTL = new RegExp(FROM_THE_RIGHT, "u");

// Whether words have such a letter.
const isFromTheRight = (text) => RTL.test(text);

// The languages written from right to left where their tag names no script, and the
// scripts a tag can name that are.
const BACK_LANGUAGES = new Set(["ar", "arc", "ckb", "dv", "fa", "he", "iw", "ji", "ks", "nqo", "ps", "sd", "syr", "ug", "ur", "yi"]);
const BACK_SCRIPTS = new Set(["adlm", "arab", "hebr", "mand", "nkoo", "rohg", "samr", "syrc", "thaa", "yezi"]);
function writtenBack(lang) {
  const [language, ...more] = String(lang || "").toLowerCase().split("-");
  const script = more.find((part) => /^[a-z]{4}$/.test(part));
  return script ? BACK_SCRIPTS.has(script) : BACK_LANGUAGES.has(language);
}

// The direction of some words together. Where `lang`, the language the caller gave, is
// written from right to left, one word in its letters is enough: the names in an Arabic
// kit can well be more than its other words. Else "rtl" where at least half of the words
// have such a letter. Words are counted and not letters, as one long Latin name outweighs
// an Arabic greeting.
function direction(texts, lang = "") {
  const all = texts.join(" ").split(/\s+/).filter((word) => /\p{L}/u.test(word));
  const back = all.filter((word) => RTL.test(word)).length;
  return back && (writtenBack(lang) || back * 2 >= all.length) ? "rtl" : "ltr";
}

// A name as a report or a terminal shows it: a file's or a folder's, a font's from
// a kit, or text a program sent. Each run of control characters (C0, DEL and C1)
// and of line and paragraph separators is a space, so the name stays on its line,
// and each character no screen shows is a ? where nothing needs it (unseen.js), so
// a name turns no text around and hides nothing.
const LINE_OR_CONTROL = /[\u{0}-\u{1f}\u{7f}-\u{9f}\u{2028}\u{2029}]+/gu;
const shown = (name) => String(name).replace(LINE_OR_CONTROL, " ").replace(UNSEEN, "?");

// JSON as stdout, presskit.json and check.json get it: every character that acts on a
// terminal or hides in text, which JSON.stringify writes as it is past C0,
// written as a \u escape, as JSON's own rules allow, so the value reads back the
// same and nothing in it turns a text around (kit lessons 3.18).
const HIDES = new RegExp(String.raw`[\u{7f}-\u{9f}\u{2028}\u{2029}${UNSHOWN}]`, "gu");
const escaped = (character) => character.replace(/[^]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`);
const toJson = (value, space) => JSON.stringify(value, null, space).replace(HIDES, escaped);

// Text for a terminal: every character that acts on it, but the line feeds
// between the kit's own lines, and every one no screen shows that nothing there
// needs stands as ?. The names in a line are shown() first, so their controls are
// spaces.
const TERMINAL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u{2028}\u{2029}]/gu;
const terminal = (text) => String(text).replace(TERMINAL, "?").replace(UNSEEN, "?");

// "a, b and c".
function list(items, word = "and") {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`;
}

// A whole number as English writes it, 65,536. Not by toLocaleString(), which asks the
// machine for a language's rules, and build() asks it nothing.
const grouped = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");

// "1 fact", "8 facts".
const count = (n, one, many = `${one}s`) => `${grouped(n)} ${n === 1 ? one : many}`;

// The same list cut after `most`: "a, b and 3 more places", for more = ["more place"].
const namesUpTo = (all, most, more) =>
  all.length > most ? `${all.slice(0, most).join(", ")} and ${count(all.length - most, ...more)}` : list(all);

// Words of others on one line, for a report, a name or an attribute: no control
// character, no line break, nothing unseen, no run of spaces.
const oneLine = (text) => withoutHidden(String(text ?? "")).replace(LINE_OR_CONTROL, " ").replace(/\s+/g, " ").trim();

// The first `most` letters of a line, with "..." behind them where there were more.
function short(text, most = 60) {
  const all = clusters(oneLine(text));
  return all.length > most ? `${all.slice(0, most).join("")}...` : all.join("");
}

// Words of others in a report for a person: one line of `most` letters in a code span,
// whose back ticks are told after the unseen characters are out, so none can end it.
const quoted = (text, most = 200) => `\`${short(text, most).replace(/`/g, "'") || " "}\``;

// Bytes as a page and a report say them, "6.2 MB", in a language's own way of writing a
// number, with a space that does not break. Not for build(), as Intl is asked.
function size(bytes, language = "en") {
  const [number, unit] = bytes >= 1e6 ? [bytes / 1e6, "MB"] : [Math.max(1, Math.round(bytes / 1000)), "KB"];
  const digits = { maximumFractionDigits: unit === "MB" && bytes < 1e7 ? 1 : 0 };
  const tag = language.split("-")[0] === "ar" ? `${language}-u-nu-latn` : language;
  // French counts in octets.
  const said = language.split("-")[0] === "fr" ? unit.replace("B", "o") : unit;
  return `${new Intl.NumberFormat(tag, digits).format(number)}\u00a0${said}`;
}

// Letters that are no plain one with an accent, as a name of a file has them. German
// writes ae for ä, Turkish and Swedish a.
const PLAIN = { ß: "ss", ı: "i", æ: "ae", œ: "oe", ø: "o", đ: "d", ł: "l", ð: "d", þ: "th" };
const GERMAN = { ä: "ae", ö: "oe", ü: "ue" };

// The small words nothing ends on, in the plain letters of a name, in eight languages.
const LOOSE = new Set(
  (
    "the an of to in on at by for from with and or its it is his her their our your this that into over under as " +
    "der die das den dem des ein eine einen einem einer und oder mit von vom zu zum zur im am auf aus bei fur fuer nach uber " +
    "ueber unter vor " +
    "bir ve ile icin bu le la les un une du de et ou au aux en dans sur sous avec pour par sa son ses " +
    "el los las una con del al por para su sus um uma no na nos nas do da dos das em com os as " +
    "il lo gli di dei della delle nel nella sul sulla per ed het een van met op te bij voor naar"
  ).split(" "),
);
// The words of a name that was cut: without what it would else end on, "at-the-bench-with-the".
function ended(words) {
  let to = words.length;
  while (to > 1 && (LOOSE.has(words[to - 1]) || /^[a-z]$/.test(words[to - 1]))) to--;
  return words.slice(0, to);
}

// Words as the name of a file: small ASCII letters, digits and dashes, at most `words`
// of them and `most` letters, cut at a word where one ends in time. "" where nothing is
// left, as of a name in Japanese.
function slug(text, { most = 48, words = 8, german = false } = {}) {
  const plain = oneLine(text)
    .toLowerCase()
    .normalize("NFC")
    .replace(/[ßıæœøđłðþ]/g, (letter) => PLAIN[letter])
    .replace(/[äöü]/g, (letter) => (german ? GERMAN[letter] : letter))
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "");
  const all = plain.match(/[a-z0-9]+/g) || [];
  const whole = all.slice(0, words);
  while (whole.length > 1 && whole.join("-").length > most) whole.pop();
  return (whole.length < all.length ? ended(whole) : whole).join("-").slice(0, most);
}

module.exports = {
  FROM_THE_RIGHT, clusters, wordsIn, letters, wordCount, cjkLanguage, chineseTag, arabicIn, scriptsIn, isFromTheRight, writtenBack,
  direction, shown, toJson, terminal, list, grouped, count, namesUpTo, oneLine, short, quoted, size, slug,
};
