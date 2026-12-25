"use strict";

// Days written in words and in numbers, in 31 languages, by the names Node knows the
// months by. Looked for from digit to digit, each with a few letters to its sides, so
// the time grows with the length of the text alone.
//
// Nothing here is for build(): the names of the months and of the days of the week come
// from this computer's Intl, and are made at the first text that is read.
//
// A day found is { iso, monthDay, text, at }:
//   iso        its readings, ["2027-03-17"]; two where a slash leaves it open which
//              number is the day, or where one word is two months in two languages; []
//              for a day without a year. "12 March to 26 September 2027" gives both days
//              theirs, and "12 to 26 September 2027" both their month too
//   monthDay   the readings without their year, ["03-17"]
//   text       as it is written there, on one line
//   at         where it begins, in the text's NFC form
//   begins     true for the 12th of "12 to 26 September 2027", which has its month from
//              the day behind it

const { list, oneLine } = require("./text");

// The ten of the kit's tables, whose short names of the days of the week are read too.
const SHORT_DAYS = "en de tr fr es it pt nl ja ar".split(" ");
const LANGUAGES = "en de tr fr es it nl pt pl sv da nb fi cs hu ro ru uk el ar he ja zh ko id bg hr sk sl ca vi".split(" ");

// Countries that call some months by another name: Jänner in Austria, غشت in Morocco,
// جانفي in Algeria and Tunisia, شباط in Jordan, Syria, Lebanon and Iraq, juill. in Canada.
const COUNTRIES = ["de-AT", "ar-MA", "ar-DZ", "ar-JO", "ar-IQ", "fr-CA", "es-MX", "pt-PT"];

// A letter at a time, so that a place in the lowered text is one in the text: small,
// Eastern digits as ours, wide letters as narrow ones, no dot or no i without one.
const NOT_ASCII = /[^\x00-\x7f]/g;
function loweredLetter(letter) {
  const code = letter.charCodeAt(0);
  if (code >= 0x660 && code <= 0x669) return String(code - 0x660);
  if (code >= 0x6f0 && code <= 0x6f9) return String(code - 0x6f0);
  if (letter === "İ" || letter === "ı") return "i";
  // A mark of direction between two numbers of an Arabic day is one more space here.
  if (/[\p{Zs}\u200e\u200f\u061c]/u.test(letter)) return " ";
  const small = letter.normalize("NFKC").toLowerCase();
  return small.length === 1 ? small : letter;
}
const small = (text) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase()).replace(NOT_ASCII, loweredLetter);

const escaped = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// What only a day's own language writes between its number and the month, and behind the
// number: "17. März", "17th of March", "17 de marzo", "17 במרץ".
// "1º" comes as "1o", as every letter is read in its plain form.
const BEHIND_DAY = "(?:st|nd|rd|th|er|re|ος|η|°|[oa](?= )|-?го|-?е|\\.)?";
const TO_MONTH = "[\\s.\\-/]{0,3}(?:de |of |d'|d’|ב)?";
const TO_YEAR = "\\.?[\\s,.\\-/،]{0,3}(?:de |del |d'|of )?";
const BEHIND_YEAR = "(?![\\d])(?!\\.\\d)";

// The tables and the patterns that hold them, made once.
let made = null;
function names() {
  if (made) return made;
  const months = new Map();
  const long = new Set();
  const forms = [{}, { day: "numeric" }, { day: "numeric", year: "numeric" }];
  const add = (word, month, isLong) => {
    if (!/\p{L}/u.test(word) || word.length < 2) return;
    if (!months.has(word)) months.set(word, new Set());
    months.get(word).add(month);
    if (isLong) long.add(word);
  };
  for (const language of [...LANGUAGES, ...COUNTRIES]) {
    for (const length of ["long", "short"]) {
      for (const form of forms) {
        const said = new Intl.DateTimeFormat(`${language}-u-ca-gregory-nu-latn`, { month: length, ...form, timeZone: "UTC" });
        for (let month = 0; month < 12; month++) {
          const part = said.formatToParts(new Date(Date.UTC(2027, month, 5))).find((one) => one.type === "month");
          add(small(part.value.normalize("NFC")).replace(/\.$/, ""), month + 1, length === "long");
        }
      }
    }
  }
  months.set("sept", new Set([9]));
  const word = [...months.keys()].sort((a, b) => b.length - a.length).map(escaped).join("|");
  const weekdays = new Map();
  for (const language of LANGUAGES) {
    const said = new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" });
    for (let day = 0; day < 7; day++) {
      const name = small(said.format(new Date(Date.UTC(2027, 2, 7 + day))).normalize("NFC"));
      if (!weekdays.has(name)) weekdays.set(name, day);
      weekdays.set(name.replace(/-feira$/, ""), day);
    }
  }
  const daysOfWeek = new Set([...weekdays.keys(), "tues", "thur", "thurs"]);
  for (const language of SHORT_DAYS) {
    const said = new Intl.DateTimeFormat(language, { weekday: "short", timeZone: "UTC" });
    for (let day = 0; day < 7; day++)
      daysOfWeek.add(small(said.format(new Date(Date.UTC(2027, 2, 7 + day))).normalize("NFC")).replace(/\.$/, ""));
  }
  made = {
    months,
    long,
    weekdays,
    daysOfWeek,
    // From the first digit on: a day, its month and perhaps its year.
    dayFirst: new RegExp(`(\\d{1,2})${BEHIND_DAY}${TO_MONTH}(${word})(?!\\p{L})(?:${TO_YEAR}(\\d{4}|\\d{2})${BEHIND_YEAR})?`, "uy"),
    // From a year on: "2027. március 17.", "2027 m. ...".
    yearFirst: new RegExp(`(\\d{4})\\.?[\\s,]{0,2}(${word})\\.?[\\s]{0,2}(\\d{1,2})(?!\\d)`, "uy"),
    // The month that stands before a digit.
    monthBefore: new RegExp(`(?<![\\p{L}\\d])(${word})\\.?[\\s\\-]{0,3}(?:de )?$`, "u"),
    monthAlone: new RegExp(`(?<![\\p{L}\\d])(${word})\\.?[\\s,\\-]{0,3}(?:de |del )?$`, "u"),
  };
  return made;
}

const AFTER_MONTH = /(\d{1,2})(?:st|nd|rd|th|\.)?(?:,?\s{0,2}(?:de |del )?(\d{4})(?!\d))?(?![\d:])/uy;
const CJK = /(\d{4})\s?[年년]\s{0,2}(\d{1,2})\s?[月월]\s{0,2}(\d{1,2})\s?[日일]/uy;
const CJK_SHORT = /(\d{1,2})\s?[月월]\s{0,2}(\d{1,2})\s?[日일]/uy;
const YEAR_NUMBERS = /(\d{4})\s?([-/.])\s?(\d{1,2})\s?\2\s?(\d{1,2})(?!\d)/y;
const NUMBERS = /(\d{1,2})\s?([./-])\s?(\d{1,2})\s?\2\s?(\d{4}|\d{2})(?![\d])(?!\.\d)/y;

const two = (number) => String(number).padStart(2, "0");
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// 27 is 2027 beside a month in words. As "1.2.27" is a version as well as a day, one in
// numbers alone counts from 20 to 49 only.
const fullYear = (year) => (year.length === 2 ? `20${year}` : year);

// { iso, monthDay } of the readings of a day that exist, or null.
function readings(year, months, day) {
  const real = months.filter((month) => month >= 1 && month <= 12 && day >= 1 && day <= DAYS_IN[month - 1]);
  if (!real.length) return null;
  const monthDay = [...new Set(real.map((month) => `${two(month)}-${two(day)}`))];
  if (!year) return { iso: [], monthDay };
  const leap = (one) => one !== "02-29" || new Date(Date.UTC(+year, 1, 29)).getUTCMonth() === 1;
  const kept = monthDay.filter(leap);
  return kept.length ? { iso: kept.map((one) => `${year}-${one}`), monthDay: kept } : null;
}

// Both readings of two numbers with slashes or dashes, the day first with dots, and in
// each the only one there is where the other is no month.
function numbered([, one, sign, other, year]) {
  if (year.length === 2 && (+year < 20 || +year > 49)) return null;
  const dayFirst = readings(fullYear(year), [+other], +one);
  const monthFirst = readings(fullYear(year), [+one], +other);
  if (sign === "." && dayFirst) return dayFirst;
  if (!dayFirst || !monthFirst || one === other) return dayFirst || monthFirst;
  return { iso: [...dayFirst.iso, ...monthFirst.iso], monthDay: [...dayFirst.monthDay, ...monthFirst.monthDay] };
}

const matchAt = (pattern, text, at) => {
  pattern.lastIndex = at;
  return pattern.exec(text);
};

// ---- From one day to another

// What people write for "to": a dash of any kind, two or three hyphens among them, or a word.
// Of the endings behind a Turkish number only "from" is one: "saat 9'da" is at nine o'clock.
const DASH = "-{1,3}|[\\u2010-\\u2015\\u2212\\u0640~〜]";
const TO_WORDS =
  "から|to|until|till?|thro?u(?:gh)?|bis(?: zum)?|['’](?:s?[iuü]n|n)?[dt][ae]n|ile|ila|aux?|all?['’]|aos?|al?|hasta(?: el)?|à|até|ate" +
  "|tot(?: en met)?|t/m|[إا]لى|حتى";
const AND_WORDS = "and|und|ve|et|y|e|en|و|&";
// Then an article and one word at most, which for two days of one month has to be a day of the week.
const ARTICLE = "(?:(?:(?:o |el )?d[ií]a|the|dem|den|le|el|il|l['’]|o|يوم) ?)?";
const TO_LAST = `(?!\\p{L})\\s{0,2}${ARTICLE}(?:(?<word>\\p{L}{2,12}(?:-feira)?)[.,]{0,2} ${ARTICLE})?`;
// Behind a number alone a dash has to stand on the same line: one that begins a line is the
// mark of a list.
const tied = (words) => `\\.?,?(?:[^\\S\\n]{0,2}(?:${DASH})|\\s{0,2}(?:${words}))${TO_LAST}`;

// "12 to " of "12 to 26 September 2027", and " to 26, 2027" of "September 12 to 26, 2027".
const NUMBER = "(?<first>\\d{1,2})(?!\\d)(?<mark>st|nd|rd|th|er|re|°|[oa](?=[ -])|\\.)?";
const LAST = "(?<last>\\d{1,2})(?:st|nd|rd|th|\\.(?= \\d{4}))?(?:,?\\s{0,2}(?<year>\\d{4}))?(?!\\d|[.,:]\\d)";
const [TO_DAY, AND_DAY] = [TO_WORDS, AND_WORDS].map((words) => new RegExp(`${NUMBER}${tied(words)}(?=\\d)`, "uy"));
const [TO_NUMBER, AND_NUMBER] = [TO_WORDS, AND_WORDS].map((words) => new RegExp(`(?<to>${tied(words)})${LAST}`, "uy"));
// "9月12日(日)から26日(日)". "26日間" are 26 days and not the 26th.
const CJK_BOTH = new RegExp(
  "(?:(\\d{4})\\s?[年년]\\s{0,2})?((\\d{1,2})\\s?[月월]\\s{0,2}(\\d{1,2})\\s?(?:[日일]\\s?)?)(?:\\(\\p{L}{1,3}\\)\\s?)?" +
    `(?:から|至|到|부터|${DASH})\\s?(\\d{1,2})\\s?[日일](?![間间간後后以目分])`,
  "uy",
);
// "12 and 26 September" are two days without what is between them; with one of these around them
// they are one stretch.
const BETWEEN =
  /(?<!\p{L})(?:between|zwischen(?: dem)?|entre|tra|fra|tussen|بين) ?(?:(?:the|le|el|o|il|l['’]) ?)?(?:\p{L}{2,12}(?:-feira)?,? )?$/u;
const BETWEEN_BEHIND = /^.{0,24}arasinda/;

// What says before a number that it is no day: a letter, a number or a sign it belongs to, a
// currency, an hour, and a word for what is counted so: "pages 12 to 26", "No. 2 - 12 March 2027",
// "10 h 15 - 26 mars 2027".
const NO_DAY = new RegExp(
  "(?:[\\p{Script=Latin}\\d#+/-]|\\d[.,:'’]|\\d\\s?(?:h|hrs?|uhr)\\s|\\p{Sc}\\s?" +
    "|(?<!\\p{L})(?:eur|euros?|usd|dollars?|gbp|chf|tl|try|jpy|aed|sar|brl|pages?|pp?|seiten?|s|sayfa|p[aá]ginas?" +
    "|pagin[ae]|pagina's|صفحة|no|nr|n°|num[eé]ro|número|nummer|number|numara|versi(?:on|one|e|ón)" +
    "|versão|sürüm|v|chapter|kapitel|part|teil|vol|volume|issue|edition|model|modell|series)\\.?\\s?)$",
  "u",
);
// These begin a line in English and in Italian: "Out 12 to 26 September 2027".
const NO_MONTH = new Set(["out", "set"]);
// What goes on behind "March 12 to 26", where no year does: "on March 12 to 26 euros" is a price.
const GOES_ON = new RegExp(
  "^(?:\\s*$|\\s?[),;:.!?\\]\\n\\u2013\\u2014]" +
    "|\\s(?:in|at|on|and|or|we|the|a|is|are|was|were|will|with|for|by|from|every|each|this|next|only)(?!\\p{L}))",
  "u",
);

const NEAR = 28;
const before = (text, at) => text.slice(Math.max(0, at - NEAR), at);

// With spaces around it a dash parts two things as well: "Heronbox 2 - 12 March 2027". There a
// number is no day behind a word with a capital, but for a day of the week and a word for
// "from", nor behind a hall, a stand or a week in small letters.
const SPACED = new RegExp(`^(?:\\s{1,2}(?:${DASH})|(?:${DASH})\\s)`, "u");
const WORD_THERE = /(\p{L}[\p{L}\p{M}\d'’-]{0,24})[^\S\n]{1,3}$/u;
const FROM = new Set("from vom von ab du del dal de do da van vanaf".split(" "));
const COUNTED = new Set(
  ("hall halle salon salle sala zaal pabellón pavilhão padiglione قاعة القاعة stand booth room raum جناح الجناح " +
    "week woche hafta semaine semana settimana الأسبوع").split(" "),
);
function isOfWordBefore(source, at) {
  const [, word = ""] = WORD_THERE.exec(before(source, at)) || [];
  const lowered = small(word);
  if (COUNTED.has(lowered)) return true;
  return /\p{Lu}/u.test(word) && !FROM.has(lowered) && !names().daysOfWeek.has(lowered);
}
const isDayOfWeek = (word) => word === undefined || names().daysOfWeek.has(word);

// A day whose number is `last` and the one of its month whose number is `first`, as [first, last],
// or null where the first is not the smaller one.
function pairOf(first, last, found) {
  if (!found || first < 1 || first >= last) return null;
  const isLast = (day) => day.endsWith(`-${two(last)}`);
  const [iso, monthDay] = [found.iso.filter(isLast), found.monthDay.filter(isLast)];
  if (!monthDay.length) return null;
  const inMonth = (day) => `${day.slice(0, -2)}${two(first)}`;
  return [{ iso: iso.map(inMonth), monthDay: monthDay.map(inMonth), begins: true }, { iso, monthDay }];
}

// "12 to 26 September 2027" from its first digit on: both days, or null.
function pairAt(text, source, at) {
  const to = matchAt(TO_DAY, text, at);
  const m = to || matchAt(AND_DAY, text, at);
  if (!m || !isDayOfWeek(m.groups.word) || NO_DAY.test(before(text, at))) return null;
  const { first, mark = "" } = m.groups;
  const behind = at + first.length + mark.length;
  const isSpaced = SPACED.test(text.slice(behind, behind + 4));
  // "12." and "12th" say themselves that they are days.
  if (isSpaced && !mark && isOfWordBefore(source, at)) return null;
  const month = names().monthBefore.exec(before(text, at));
  if (month && !NO_MONTH.has(month[1])) return null;
  const lastAt = at + m[0].length;
  const found = dayAt(text, source, lastAt, true);
  if (!found || found.at !== lastAt) return null;
  // Of "2 - 3/12/2027" nobody can say that the 2 is a day, so it settles no reading of the other.
  if (isSpaced && found.monthDay.length > 1) return null;
  if (!to && !BETWEEN.test(before(text, at)) && !BETWEEN_BEHIND.test(text.slice(found.end, found.end + 40))) return null;
  const pair = pairOf(+first, parseInt(text.slice(lastAt, lastAt + 2), 10), found);
  return pair && [{ ...pair[0], at, end: at + first.length }, { ...found, ...pair[1] }];
}

// "September 12 to 26, 2027", of which the text up to `end` is read, from `from` on: both days,
// or null.
function pairBehind(text, { from, months, day, end }) {
  const m = matchAt(TO_NUMBER, text, end) || (BETWEEN.test(before(text, from)) && matchAt(AND_NUMBER, text, end));
  // "September 12 to October 26, 2027" has a month of its own there.
  if (!m || !isDayOfWeek(m.groups.word) || names().monthBefore.test(m.groups.to)) return null;
  const { to, last: number, year = "" } = m.groups;
  const last = end + m[0].length;
  if (!year && !GOES_ON.test(text.slice(last, last + 12))) return null;
  const pair = pairOf(day, +number, readings(year, months, +number));
  return pair && [{ ...pair[0], at: from, end }, { ...pair[1], at: end + to.length, end: last }];
}

// A month in words without a year has to be a whole name, and as a sentence can hold
// "10 may be", those two are taken with their capital or at the end of what stands there.
const MAY_BE_A_WORD = new Set(["may", "march"]);
function surely(word, source, at, end) {
  if (!names().long.has(word)) return false;
  if (!MAY_BE_A_WORD.has(word)) return true;
  return /\p{Lu}/u.test(source[at]) || !/^\s{0,2}[\p{Ll}]/u.test(source.slice(end, end + 4));
}

// The day that begins at the digit `at`, or whose month stands before it: { at, end,
// iso, monthDay }, or null. `isLast` where it is the end of a stretch, whose dash is no part of it.
function dayAt(text, source, at, isLast = false) {
  const { months, dayFirst, yearFirst, monthBefore } = names();
  const give = (found, from, end) => found && { ...found, at: from, end };
  let m = matchAt(CJK, text, at);
  if (m) return give(readings(m[1], [+m[2]], +m[3]), at, at + m[0].length);
  m = matchAt(YEAR_NUMBERS, text, at);
  if (m) return give(readings(m[1], [+m[3]], +m[4]), at, at + m[0].length);
  m = matchAt(yearFirst, text, at);
  if (m) return give(readings(m[1], [...months.get(m[2])], +m[3]), at, at + m[0].length);
  m = matchAt(NUMBERS, text, at);
  if (m && (isLast || !/[.\-/]/.test(text[at - 1] || ""))) return give(numbered(m), at, at + m[0].length);
  m = matchAt(CJK_SHORT, text, at);
  if (m) return give(readings("", [+m[1]], +m[2]), at, at + m[0].length);
  const near = /\p{L}[.\s\-]{0,3}(?:de )?$/u.test(text.slice(Math.max(0, at - 8), at));
  const month = near && monthBefore.exec(before(text, at));
  const rest = month && matchAt(AFTER_MONTH, text, at);
  if (rest) {
    const from = at - (Math.min(at, NEAR) - month.index);
    const end = at + rest[0].length;
    const found = readings(rest[2] || "", [...months.get(month[1])], +rest[1]);
    const isSure = Boolean(found) && (Boolean(rest[2]) || surely(month[1], source, from, end));
    const pair = rest[2] || !found ? null : pairBehind(text, { from, months: [...months.get(month[1])], day: +rest[1], end });
    if (pair && (isSure || pair[1].iso.length)) return { ...pair[0], pair };
    if (isSure) return give(found, from, end);
  }
  m = matchAt(dayFirst, text, at);
  if (!m) return null;
  const monthAt = at + m[0].indexOf(m[2], m[1].length);
  const found = readings(m[3] ? fullYear(m[3]) : "", [...months.get(m[2])], +m[1]);
  return m[3] || surely(m[2], source, monthAt, at + m[0].length) ? give(found, at, at + m[0].length) : null;
}

// The days that are read from the digit `at` on: none, one, or the two ends of a stretch.
function daysAt(text, source, at) {
  const both = matchAt(CJK_BOTH, text, at);
  const pair = both && pairOf(+both[4], +both[5], readings(both[1] || "", [+both[3]], +both[5]));
  if (pair) {
    const lastAt = at + both[0].search(/\d{1,2}\s?[日일]$/);
    const firstEnd = at + both[0].indexOf(both[2]) + both[2].length;
    return [{ ...pair[0], at, end: firstEnd }, { ...pair[1], at: lastAt, end: at + both[0].length }];
  }
  const found = dayAt(text, source, at);
  return found ? found.pair || [found] : pairAt(text, source, at) || [];
}

// Every day in a text, in its order.
function days(given) {
  const source = String(given).normalize("NFC");
  const text = small(source);
  const out = [];
  const digits = /\d+/g;
  let done = 0;
  for (let run = digits.exec(text); run; run = digits.exec(text)) {
    if (run.index < done || run[0].length > 4 || run[0].length === 3) continue;
    const all = daysAt(text, source, run.index);
    if (!all.length || all[0].at < done) continue;
    for (const found of all) {
      const day = { iso: found.iso, monthDay: found.monthDay, text: oneLine(source.slice(found.at, found.end)), at: found.at };
      if (found.begins) day.begins = true;
      const last = out.at(-1);
      if (last && !last.iso.length !== !day.iso.length) shareYear(last, day, text.slice(done, found.at));
      out.push(day);
      done = found.end;
    }
    digits.lastIndex = Math.max(digits.lastIndex, done);
  }
  return out;
}

// What stands between two days that share a year: a word from one day to another, or an "and".
// In Japanese the first day has its day of the week behind it, in brackets.
const between = (words) => new RegExp(`^(?:\\s?\\(\\p{L}{1,3}\\))?\\.?,?\\s{0,2}(?:${words})${TO_LAST}$`, "u");
const TO = between(`${DASH}|/|${TO_WORDS}`);
const AND = between(AND_WORDS);

// Of two days of one stretch the one without a year gets it from the other: the first the
// last year in which it is not after the second, and the second, as Japanese has it, the
// first in which it is not before the first.
function shareYear(first, second, words) {
  if (!TO.test(words) && !(second.iso.length && AND.test(words))) return;
  const [given, bare] = first.iso.length ? [first, second] : [second, first];
  const known = given.iso.at(bare === first ? -1 : 0);
  const year = Number(known.slice(0, 4));
  const [step, isWrong] = bare === first ? [-1, (iso) => iso > known] : [1, (iso) => iso < known];
  const inYear = (monthDay) => [`${year}-${monthDay}`, `${year + step}-${monthDay}`].find((iso) => !isWrong(iso));
  bare.iso = bare.monthDay.map(inYear).filter((iso) => new Date(`${iso}T00:00:00Z`).toISOString().startsWith(iso));
}

// A month with its year, "March 2027", as [{ iso: ["2027-03"], text, at }]. The month of
// a whole day is among them: who asks for the ones without a day leaves out those that
// begin inside a day of days().
function monthYears(given) {
  const source = String(given).normalize("NFC");
  const text = small(source);
  const { months, monthAlone } = names();
  const out = [];
  for (const year of text.matchAll(/(?<!\d)\d{4}(?!\d)/g)) {
    const from = Math.max(0, year.index - 32);
    const before = monthAlone.exec(text.slice(from, year.index));
    const cjk = /^\s?[年년]\s{0,2}(\d{1,2})\s?[月월](?!\s{0,2}\d)/u.exec(text.slice(year.index + 4, year.index + 14));
    const found = cjk ? [+cjk[1]] : before ? [...months.get(before[1])] : [];
    const at = cjk ? year.index : from + (before ? before.index : 0);
    const end = year.index + 4 + (cjk ? cjk[0].length : 0);
    const real = found.filter((month) => month >= 1 && month <= 12);
    if (real.length) out.push({ iso: real.map((month) => `${year[0]}-${two(month)}`), text: oneLine(source.slice(at, end)), at });
  }
  return out;
}

// ---- How a day is said

// A day in a language's own words, "3 March 2027", with its day of the week where asked.
const sayers = new Map();
function dayWords(iso, language = "en", { weekday = false } = {}) {
  const tag = `${language === "en" ? "en-GB" : language}-u-ca-gregory-nu-latn`;
  const key = `${tag} ${weekday}`;
  // Making one takes longer than all else that is done with a day, so each is made once.
  if (!sayers.has(key))
    sayers.set(key, new Intl.DateTimeFormat(tag, {
      day: "numeric", month: "long", year: "numeric", ...(weekday ? { weekday: "long" } : {}), timeZone: "UTC",
    }));
  const said = sayers.get(key).format(new Date(`${iso}T12:00:00Z`));
  const first = FIRST[language.toLowerCase()] || FIRST[language.toLowerCase().split("-")[0]];
  return iso.endsWith("-01") && first ? said.replace(/(?<!\d)1(?= )/, first) : said;
}
// The first of a month has a form of its own, which Intl does not write: "1er mars".
const FIRST = { fr: "1er", it: "1º", "pt-br": "1º" };

const without = (monthDay) => dayWords(`2028-${monthDay}`).replace(/ 2028$/, "");

// A day that was found, for the answer: "3 March 2027", with both readings where it has
// two, "3/4/2027 (3 April or 4 March)", and "17 March, no year".
function dayTold(day) {
  if (!day.iso.length) return `${list(day.monthDay.map(without), "or")}, no year`;
  if (day.iso.length === 1) return dayWords(day.iso[0]);
  return `${day.text} (${list(day.monthDay.map(without), "or")})`;
}

// Whether a day is still to come on the day `today`, itself among them, in one of its
// readings. A day without a year always can be.
const toCome = (day, today) => !day.iso.length || day.iso.some((iso) => iso >= today);

// "Tuesday, 28 October 2026" where that day is a Wednesday: [{ day, said, real }], the
// day as it was found, the word before it and the English name of the right one.
const WORD_BEFORE = /([\p{L}\p{M}]+(?:-feira)?)[\s,.،]{0,3}(?:(?:den|the|le|el|il|ngày) )?$/u;
function wrongWeekdays(given) {
  const source = String(given).normalize("NFC");
  const out = [];
  for (const day of days(source)) {
    if (day.iso.length !== 1) continue;
    const before = WORD_BEFORE.exec(source.slice(Math.max(0, day.at - 28), day.at));
    const said = before && names().weekdays.get(small(before[1]));
    const real = new Date(`${day.iso[0]}T00:00:00Z`).getUTCDay();
    if (said === undefined || said === null || said === real) continue;
    const name = new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day.iso[0]}T00:00:00Z`));
    out.push({ day, said: before[1], real: name });
  }
  return out;
}

// Whether a word is a day of the week in one of the languages.
const isWeekday = (word) => names().weekdays.has(small(String(word).normalize("NFC")));

module.exports = { days, monthYears, dayWords, dayTold, toCome, wrongWeekdays, isWeekday };
