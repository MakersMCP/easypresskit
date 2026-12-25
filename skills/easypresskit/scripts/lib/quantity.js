"use strict";

// The numbers of a text by what they are and not by how they are written: "89 euros" and
// "€89", "1.200 g" and "1,200 grams", "3.5 million" and "3,500,000" are one each. Read for
// the look at the site's words (facts.js) and for the search after what was taken out
// (compare.js).
//
// A number is { kind, value, unit, period, next, at, end }:
//   kind     "money", "percent", "count", "year", "month" or "date"
//   value    the number; for a month and a date the list of its readings, ["2027-03-03"]
//   unit     one name for all ways to write it, "€", "g", "people", or ""
//   period   "month", "year" or "week" for money that is paid again
//   next     the first words behind a number without a unit, by their stems
//   said     the number as it is written there, with its unit: "€89", "1.200 g"
//   bound    "" or "limit", where the number is the end of something and no measure
//
// Not for build(), as days.js asks this computer for the names of the months.

const { days, monthYears } = require("./days");
const { fold, NUMBER } = require("./words");
const { oneLine } = require("./text");

const WRITTEN = {
  h: "h hr hrs hour hours stunde stunden std saat saatlik heure heures hora horas ora ore uur uren 時間 ساعة ساعات",
  min: "min mins minute minutes minuten dakika minuto minutos minuti minuut 分 دقيقة",
  day: "day days tag tage tagen gun jour jours dia dias giorno giorni dag dagen 日間 日 يوم يوما",
  week: "week weeks woche wochen hafta semaine semaines semana semanas settimana settimane weken",
  month: "month months monat monate monaten ay aylik mois mes meses mese mesi maand maanden か月 ヶ月 شهر",
  year: "year years jahr jahre jahren yil yillik an ans annees ano anos anni anno jaar jaren 年間 年 سنوات سنة",
  g: "g gram grams gramm gramme grammes gramo gramos grammo grammi グラム غرام غراما",
  kg: "kg kilo kilos kilogram kilograms kilogramm キロ كيلوغرام",
  t: "tonne tonnes tonnen ton tons tonnellate toneladas",
  mm: "mm millimetre millimetres millimeter ミリ ملم",
  cm: "cm centimetre centimetres zentimeter zentimetern santim",
  m: "m metre metres meter meters metern metro metros metri メートル متر",
  "m²": "m² m2 qm quadratmeter",
  km: "km kilometre kilometres kilometer kilometers kilometern kilometro kilometros chilometri キロメートル",
  mi: "mile miles meilen",
  l: "l litre litres liter liters litro litros",
  ml: "ml",
  ha: "ha hectare hectares hektar",
  inch: "inch inches zoll",
  w: "w watt watts",
  wh: "wh wattstunden",
  kwh: "kwh kilowattstunden",
  nm: "nm newtonmeter",
  v: "volt volts",
  lux: "lux luks لوكس ルクス",
  kb: "kb kilobyte kilobytes",
  mb: "mb megabyte megabytes メガバイト",
  gb: "gb gigabyte gigabytes go ギガバイト",
  tb: "tb terabyte terabytes テラバイト",
  hrc: "hrc",
  percent: "% percent prozent yuzde بالمئة パーセント",
  x: "times mal fois veces vezes volte keer kat",
  people:
    "people person persons employees employee staff users user menschen leute personen mitarbeiter mitarbeitende mitarbeiterinnen nutzer " +
    "kisi kisilik calisan kullanici salaries personnes utilisateurs empleados personas usuarios pessoas utilizadores dipendenti persone " +
    "utenti medewerkers mensen gebruikers 人 名 ユーザー أشخاص موظفا",
  r$: "reais",
  "€": "€ eur euro euros avro يورو ユーロ",
  $: "$ usd dollar dollars dolar dolares dollari ドル دولار دولارات",
  "£": "£ gbp pound pounds pfund sterlin livres",
  "₺": "₺ tl try lira",
  "¥": "¥ jpy yen 円",
  chf: "chf franken",
  kr: "kr kronen kroner kronor nok sek dkk",
  aed: "aed dirham dirhams درهم درهما دراهم",
  sar: "sar riyal riyals ريال ريالا ريالات",
  egp: "egp جنيه جنيها جنيهات",
};
const UNIT = new Map(Object.entries(WRITTEN).flatMap(([unit, words]) => words.split(" ").map((word) => [fold(word), unit])));
const MONEY = { has: (unit) => /[€$£₺¥]$/.test(unit) || ["chf", "kr", "aed", "sar", "egp"].includes(unit) };
// Every way a currency is written in words, for the check of a page.
const CURRENCY_WORDS = Object.entries(WRITTEN)
  .filter(([unit]) => MONEY.has(unit))
  .flatMap(([, words]) => words.split(" ").filter((word) => /\p{L}/u.test(word)));
// Longest first, for words that stand together with no space, "30日間無料".
const CJK_UNITS = [...UNIT.keys()]
  .filter((word) => /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(word))
  .sort((a, b) => b.length - a.length);
// "US dollars", "kanadische Dollar": whose they are.
const WHOSE = { us: "$", american: "$", amerikanische: "$", canadian: "ca$", kanadische: "ca$", australian: "a$", australische: "a$" };

const TIMES = {
  million: 1e6,
  millionen: 1e6,
  millions: 1e6,
  mio: 1e6,
  milyon: 1e6,
  millones: 1e6,
  milhoes: 1e6,
  milhao: 1e6,
  milioni: 1e6,
  milione: 1e6,
  miljoen: 1e6,
  billion: 1e9,
  billions: 1e9,
  milliarde: 1e9,
  milliarden: 1e9,
  milyar: 1e9,
  milliards: 1e9,
  milliard: 1e9,
  thousand: 1e3,
  tausend: 1e3,
  bin: 1e3,
  mille: 1e3,
  mil: 1e3,
  mila: 1e3,
  duizend: 1e3,
  万: 1e4,
  億: 1e8,
  مليون: 1e6,
};
const isTimes = (word) => Object.hasOwn(TIMES, fold(word));

const PERIODS = [
  ["month", /\b(?:month|months|monthly|mo|monat|monatlich|ay|aylik|ayda|mois|mes|mese|maand)\b|月|شهر/],
  ["year", /\b(?:year|years|yearly|annually|annual|yr|jahr|jahrlich|yil|yillik|yilda|an|ano|anno|jaar)\b|年|سنة/],
  ["week", /\b(?:week|weekly|woche|wochentlich|hafta|haftalik|semaine|semana|settimana)\b/],
];
// The first one told: "a month, paid yearly" is a month.
function periodOf(words) {
  const folded = fold(words);
  const found = PERIODS.map(([period, known]) => [folded.search(known), period]).filter(([at]) => at >= 0);
  return found.length ? found.sort(([one], [other]) => one - other)[0][1] : "";
}

// A number that says where something ends, "beyond 62 HRC the blade breaks": no measure of
// the thing itself, so it proves no fact.
const LIMIT =
  /\b(?:beyond|above|below|exceed(?:s|ing)?|jenseits|(?:ober|unter)halb|(?:au dela|au dessus|en dessous|por encima|acima|boven) de|oltre)$/;

// The unit a word names, "" for none: with an ending of its language too, "dolardan".
function unitOf(word) {
  if (!word) return "";
  const folded = fold(word).replace(/[.'].*$/, "");
  if (UNIT.has(folded)) return UNIT.get(folded);
  const cjk = CJK_UNITS.find((unit) => folded.startsWith(unit));
  if (cjk) return UNIT.get(cjk);
  for (let n = folded.length - 1; n >= 4 && n >= folded.length - 3; n--)
    if (UNIT.has(folded.slice(0, n))) return UNIT.get(folded.slice(0, n));
  return "";
}

// A word without its ending, as "weighs" and "weighing" are one: its first seven letters.
const BEFORE_ARABIC = /^(?:وال|بال|فال|كال|لل|ال)(?=.{3})/;
const BEHIND_ARABIC = /(?:ات|ون|ين|ها|ه|ة|ا)$/;
const ENDINGS = ["ings", "ing", "ers", "lar", "ler", "er", "ed", "es", "en", "s", "e", "n"];
function stem(word) {
  const folded = fold(word);
  if (/^[\u0600-\u06ff]/.test(folded)) return folded.replace(BEFORE_ARABIC, "").replace(BEHIND_ARABIC, "").slice(0, 7);
  // Four letters stay: "based" cut to "bas" is a French word.
  const ending = ENDINGS.find((one) => folded.length - one.length >= 4 && folded.endsWith(one)) || "";
  return folded.slice(0, folded.length - ending.length).slice(0, 7);
}

// ─── numbers written as words ─────────────────────────────────────────────

const patterns = new Map();
function countedIn(language) {
  if (!patterns.has(language)) {
    const known = NUMBER[language] || NUMBER.en;
    const all = [...known.keys()].sort((a, b) => b.length - a.length).join("|");
    patterns.set(language, { known, pattern: new RegExp(`(?<!\\p{L})(?:${all})(?!\\p{L})`, "gu") });
  }
  return patterns.get(language);
}
// "one million", "eine Million", "bir milyon".
const ONE =
  /(?<!\p{L})(?:one|a|eine|un|una|um|uma|bir|een)(?= (?:million|mil(?:yon|hao|ione|joen)|millon|thousand|milliard|billion|bin)(?!\p{L}))/gu;

// Lowered and folded with every sign in its place, so that a place in it is one in the text.
const lowered = (text) =>
  Array.from(text, (sign) => {
    const code = sign.charCodeAt(0);
    if (code >= 0x660 && code <= 0x669) return String(code - 0x660);
    const small = sign
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace("ı", "i")
      .replace("ß", "s");
    return small.length === sign.length ? small : sign;
  }).join("");

// ─── the numbers of a line ────────────────────────────────────────────────

const PREFIX = {
  us$: "$",
  c$: "ca$",
  cad: "ca$",
  aud: "a$",
  usd: "$",
  eur: "€",
  gbp: "£",
  try: "₺",
  tl: "₺",
  "%": "percent",
  jpy: "¥",
  "￥": "¥",
};
const CJK = "[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}]";
// Money before it, not inside a word or another number but behind a Japanese one, with
// thousands parted by any of five signs.
const DIGITS = new RegExp(
  "([a-z]{1,2}\\$|[€$£₺¥￥%]|\\b(?:usd|eur|gbp|jpy|try|tl|chf|cad|aud)\\b)?\\s?" +
    `(?<!(?!${CJK})\\p{L}|\\d|\\d[.,])` +
    "(\\d{1,3}(?:[.,\\u00a0\\u202f ’']\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|\\d+(?:[.,]\\d+)?)\\u0001*(?:st|nd|rd|th)?",
  "gu",
);
// Between two numbers of one unit: "72 x 58 cm", "9 to 11 hours", "89 or 99 euros".
const BETWEEN = /^\s*(?:to|-|\u2013|bis|ile|a|and|und|et|x|×|\*|mal|by|par|por|per|op|\/|or|oder|veya|إلى|〜|~|ila|:|,)?\s*$/u;

// "1.200,50" as 1200.5: a sign before three digits parts thousands, any other the rest.
function valueOf(written) {
  let digits = written.replace(/[\s\u00a0\u202f’']/g, "");
  if (/^0[.,]/.test(digits)) digits = digits.replace(",", ".");
  else if (/[.,]\d{3}$/.test(digits)) digits = digits.replace(/[.,]/g, "");
  else digits = digits.replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(",", ".");
  return Number(digits);
}

function numbersIn(text, language = "en") {
  const source = oneLine(text)
    .normalize("NFC")
    .replace(/(\d)\s?([MKB])(?![\p{L}\d])/gu, (_, digit, sign) => `${digit} ${{ M: "million", K: "thousand", B: "billion" }[sign]}`);
  const { known, pattern } = countedIn(language);
  const whole = lowered(source);
  if (!/\p{N}/u.test(source) && whole.search(pattern) < 0 && whole.search(ONE) < 0) return [];
  const out = days(source).map((day) => ({
    kind: "date",
    value: day.iso,
    monthDay: day.monthDay,
    at: day.at,
    end: day.at + day.text.length,
  }));
  const inDay = within(out);
  const inMonths = monthYears(source).map((month) => ({
    kind: "month",
    value: month.iso,
    at: month.at,
    end: month.at + month.text.length,
  }));
  out.push(...inMonths.filter(({ at }) => !inDay(at)));
  const isFixed = within(out.slice().sort((a, b) => a.at - b.at));
  const small = whole
    .replace(ONE, (word) => "1".padEnd(word.length, "\u0001"))
    .replace(pattern, (word, at) => (isFixed(at) ? word : String(known.get(word)).padEnd(word.length, "\u0001")));
  for (const found of small.matchAll(DIGITS)) {
    const at = found.index + found[0].indexOf(found[2]);
    if (!isFixed(at)) out.push(numberAt(small, found, at));
  }
  return joined(
    out.sort((a, b) => a.at - b.at),
    small,
  ).map(({ from, to, ...one }) => ({
    unit: "",
    period: "",
    next: [],
    bound: "",
    said: source.slice(from ?? one.at, to ?? one.end).trim(),
    ...one,
  }));
}
// Whether a place lies in one of some stretches that stand in their order: asked for each
// number of a text, so the stretch is looked up by halves.
const within = (stretches) => (at) => {
  let [low, high] = [0, stretches.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (stretches[middle].end <= at) low = middle + 1;
    else high = middle;
  }
  return low < stretches.length && stretches[low].at <= at;
};
function numberAt(small, found, at) {
  const [whole, sign, digits] = found;
  const end = at - whole.indexOf(digits) + whole.length;
  const rest = small.slice(end, end + 60);
  const [near] = rest.split(/[;:()\n]|[.!?](?:\s|$)/);
  const words = [...near.matchAll(/^\s*%|[€$£₺¥]|m²|[\p{L}\p{M}]+\d?/gu)].slice(0, 4).map(([word]) => word.trim());
  let value = valueOf(digits);
  while (words[0] && isTimes(words[0])) {
    value *= TIMES[fold(words.shift())];
    // "30 millions d'euros"
    if (/^(?:d|de|di|of)$/.test(words[0] || "")) words.shift();
  }
  // "万人" is a number and what is counted.
  const [first] = words;
  if (first && /^[万億]./u.test(first)) {
    value *= TIMES[first[0]];
    words[0] = first.slice(1).replace(/^以[上下]$/, "");
  }
  const unit = PREFIX[sign] || sign || unitBehind(words, rest);
  const isMoney = MONEY.has(unit);
  const kind = isMoney ? "money" : unit === "percent" ? "percent" : !unit && /^(?:19|20)\d\d$/.test(digits) ? "year" : "count";
  const next = unit && !sign ? [] : words.slice(0, 3).map(stem);
  const before = fold(small.slice(Math.max(0, at - 40), at)).replace(/[-'’]/g, " ");
  // Japanese has the month before the money: 月1,800円.
  const period = isMoney ? periodOf(rest.slice(0, 45).split(/[.;\d]/)[0]) || periodOf((/[月年]\p{L}{0,2}$/u.exec(before) || [""])[0]) : "";
  const to = end + unitLength(near, Boolean(unit) && !sign);
  value = Number(value.toFixed(4));
  return { kind, value, unit, period, next, bound: LIMIT.test(before) ? "limit" : "", at, end, from: found.index, to };
}
// How far the words behind a number go that belong to it: " million euros", " US dollars".
function unitLength(rest, hasUnit) {
  let end = 0;
  let isWhole = !hasUnit;
  for (const word of rest.matchAll(/[\p{L}\p{M}]+\d?|[%€$£₺¥]/gu)) {
    const isUnit = !isWhole && Boolean(unitOf(word[0]));
    const isWhose = !isWhole && Object.hasOwn(WHOSE, word[0]);
    if (!isUnit && !isWhose && !isTimes(word[0]) && !/^(?:d|de|di|of)$/.test(word[0])) break;
    if (/^(?:d|de|di|of)$/.test(word[0])) continue;
    end = word.index + word[0].length;
    isWhole ||= isUnit;
  }
  return end;
}
function unitBehind(words, rest) {
  // "72 mal 58"
  if (/^\u0001*\s?(?:mal|fois)\s\d/.test(rest)) return "";
  if (!/^\u0001*[+]?\s?[-\u2013]?\s?[\p{L}%€$£₺¥]/u.test(rest) || !words.length) return "";
  const whose = WHOSE[fold(words[0])];
  if (whose && unitOf(words[1]) === "$") return whose;
  return unitOf(words[0]);
}

// A number without a unit takes that of the one it stands together with.
function joined(numbers, small) {
  for (let i = numbers.length - 2; i >= 0; i--) {
    const [one, next] = [numbers[i], numbers[i + 1]];
    if (!["count", "year"].includes(one.kind) || one.unit || !next.unit) continue;
    if (!BETWEEN.test(small.slice(one.end, next.at).replace(/\u0001/g, ""))) continue;
    Object.assign(one, { unit: next.unit, kind: next.kind, period: next.period });
  }
  return numbers;
}

module.exports = { CURRENCY_WORDS, numbersIn, unitOf, stem, isTimes, periodOf, MONEY };
