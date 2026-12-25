"use strict";

// What is new against an earlier kit (design 8), out of its presskit.json: the words that
// changed, whether what was taken out still stands somewhere in the new kit, and which
// files are new, changed or gone.
//
//   readBefore(path)                         { given, record } or a refusal
//   givenOf(job)                             the member `given` of a new presskit.json
//   compareKits(before, record, finished, { where, saysNames })
//                                            { notes, renamed: [{ from, to, words }] }
//   keepsName(name, alt, wordsNow)           whether a known picture keeps its name
//   productOf(before)                        what the product was called there
//
// What was taken out is searched for by what it is, and not as it was written: "89 euros"
// is "€89" too. Whether a price that still stands somewhere is that price is for a person
// to say, so the answer names the place and does not judge.
//
// A note that names more places than an answer has room for has them all in `full`, which
// PRESSKIT.md and presskit.json have.
//
// The earlier file can have been written by anybody. Nothing in it is trusted to have the
// form it should: a value that is no text is left out, and its words are quoted on one line.

const fs = require("node:fs");
const path = require("node:path");
const { note, refusal } = require("./faults");
const { FORMAT, readRecord, KINDS } = require("./earlier");
const { plain } = require("./inline");
const { numbersIn } = require("./quantity");
const { dayWords } = require("./days");
const { count, list, oneLine, short, shown } = require("./text");
const { creditOf, fold, NUMBER, tableLanguage } = require("./words");

// ─── the earlier kit ──────────────────────────────────────────────────────

const at = (value, key) => (value !== null && typeof value === "object" && Object.hasOwn(value, key) ? value[key] : undefined);
const textOf = (value) => (typeof value === "string" ? oneLine(value).slice(0, 20_000) : "");
const listOf = (value) => (Array.isArray(value) ? value.slice(0, 1_000) : []);
// Facts, pictures, people and the like, of which press.md has forty at most.
const fewOf = (value) => listOf(value).slice(0, 60);

// The folder of an earlier kit, or its presskit.json.
function readBefore(given) {
  const isFile = path.basename(given).toLowerCase() === "presskit.json";
  const folder = isFile ? path.dirname(given) : given;
  const file = path.join(folder, "presskit.json");
  const called = `"${shown(given)}"`;
  if (!fs.existsSync(file))
    throw refusal(`before: there is no presskit.json in ${called}. Give the folder of an earlier press kit, or leave "before" out`);
  const record = readRecord(folder, KINDS.kit);
  if (!record)
    throw refusal(
      `before: the presskit.json in ${called} is none that easypresskit wrote. ` +
        `Give the folder of an earlier press kit, or leave "before" out`,
    );
  const format = at(record, "format");
  if (Number.isInteger(format) && format > FORMAT)
    throw refusal(`before: the kit in ${called} was made by a newer easypresskit than this one. Use that one, or leave "before" out`);
  if (format !== FORMAT || at(record, "given") === null || typeof at(record, "given") !== "object")
    throw refusal(`before: the presskit.json in ${called} was changed by hand and cannot be read. Give another kit, or leave "before" out`);
  return { given, record };
}

// ─── what a presskit.json keeps of the words ──────────────────────────────

const LINES = new Set(["at", "ats", "words", "tel", "nameAt", "lineAt", "headAt", "count", "headings"]);
// A copy without the lines of the file, so that a line moved is no change.
function withoutLines(value) {
  if (Array.isArray(value)) return value.map(withoutLines);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !LINES.has(key))
      .map(([key, one]) => [key, withoutLines(one)]),
  );
}

const pictureOf = ({ caption = "", credit = "", source = "", file = "" }) => ({ caption, credit, source, name: file });

function givenOf({ press, release, pictures = [], portraits = [], logos = [], film = null }) {
  const { ref, link, caption = "", credit = "" } = press.film || {};
  // A film's own file, which is known again by its digest.
  const filmed = press.film && { ref, link, caption, credit, ...(film && film.source ? { source: film.source, name: film.file } : {}) };
  return withoutLines({
    ...press,
    pictures: pictures.map(pictureOf),
    logos: logos.map(pictureOf),
    people: press.people.map((one, i) => {
      const portrait =
        portraits.find(({ person }) => person === i) || portraits.find(({ at: line }) => one.portrait && line === one.portrait.at);
      return { ...one, portrait: one.portrait && portrait ? pictureOf(portrait) : null };
    }),
    film: filmed || null,
    release: release ? { when: release.when, head: release.head, sub: release.sub, blocks: release.blocks } : null,
  });
}

// ─── the words of a kit, one by one ───────────────────────────────────────

// Each value of a kit as { key, group, label, value, kind }:
//   key     what makes it the same one in both kits
//   group   where it stands, for "is gone from the facts"
//   label   what an answer calls it, "the telephone of Marit de Wolde"
//   kind    how it is searched for: "value", "phone", "mail", "name", "words" or "" for not at all
function wordsOf(record) {
  const given = at(record, "given");
  const out = [];
  const seen = new Map();
  const add = (key, group, label, value, kind) => {
    const text = plain(textOf(value));
    if (!text) return;
    // Two facts with one label are told by their order.
    const nth = seen.get(key) || 0;
    seen.set(key, nth + 1);
    out.push({ key: nth ? `${key} ${nth}` : key, group, label, value: text, kind });
  };
  add("name", "the name", "the name", at(given, "name"), "words");
  add("line", "the sentence", "the sentence", at(given, "line"), "words");
  for (const one of fewOf(at(given, "contacts"))) contactWords(one, add);
  for (const one of blocksOf(at(given, "contactWords")))
    add("contact words", "the press contact", "a line of the press contact", one, "words");
  for (const one of fewOf(at(given, "facts")))
    add(`fact ${fold(textOf(at(one, "label")))}`, "the facts", textOf(at(one, "label")), at(one, "value"), "value");
  for (const one of fewOf(at(given, "pictures"))) pictureWords(one, "picture", add);
  for (const one of fewOf(at(given, "logos"))) pictureWords(one, "logo", add);
  for (const one of fewOf(at(given, "people"))) personWords(one, add);
  for (const one of fewOf(at(given, "quotes"))) quoteWords(one, add);
  const film = at(given, "film");
  add("film", "the film", "the film", at(film, "ref"), "");
  add("film caption", "the film", "the caption of the film", at(film, "caption"), "words");
  add("film credit", "the film", "the credit of the film", at(film, "credit"), "name");
  for (const one of fewOf(at(given, "coverage"))) {
    const title = textOf(at(one, "title"));
    add(
      `coverage ${title}`,
      "the coverage",
      `the article ${says(title)}`,
      [title, textOf(at(one, "rest")), textOf(at(one, "to"))].filter(Boolean).join(", "),
      "words",
    );
  }
  for (const one of fewOf(at(given, "languages")))
    add(`language ${textOf(at(one, "title"))}`, "the other languages", `the page in ${says(textOf(at(one, "title")))}`, at(one, "to"), "");
  return out;
}
const says = (text) => `"${short(text, 60)}"`;

function contactWords(one, add) {
  const [name, mail] = [textOf(at(one, "name")), textOf(at(one, "mail"))];
  const who = name || mail || "the press contact";
  const group = "the press contact";
  add(`contact ${fold(who)}`, group, "a press contact", name, "name");
  add(`contact ${fold(who)} role`, group, `what ${who} is`, at(one, "role"), "");
  add(`contact ${fold(who)} mail`, group, `the mail address of ${who}`, mail, "mail");
  add(`contact ${fold(who)} phone`, group, `the telephone of ${who}`, at(one, "phone"), "phone");
  add(`contact ${fold(who)} when`, group, `the hours and languages of ${who}`, at(one, "when"), "");
}
// A picture is the same one by the digest of its file, whatever is written about it.
function pictureWords(one, what, add) {
  const [source, name] = [textOf(at(one, "source")), textOf(at(one, "name"))];
  const key = source || name;
  add(`${what} ${key} caption`, "the captions", `the caption of ${name || `a ${what}`}`, at(one, "caption"), "words");
  add(`${what} ${key} credit`, "the credits", `the credit of ${name || `a ${what}`}`, at(one, "credit"), "name");
}
function personWords(one, add) {
  const name = textOf(at(one, "name"));
  add(`person ${fold(name)}`, "the people", "a person", name, "name");
  add(`person ${fold(name)} role`, "the people", `what ${name} is`, at(one, "role"), "");
  add(`person ${fold(name)} words`, "the people", `what is said of ${name}`, blocksOf(at(one, "blocks")).join(" "), "text");
  if (at(one, "portrait")) pictureWords(at(one, "portrait"), "portrait", add);
}
function quoteWords(one, add) {
  const [quote, by] = [textOf(at(one, "quote")), textOf(at(one, "by"))];
  add(`quote ${fold(quote)}`, "the quotes", `a quote of ${by || "nobody"}`, quote, "words");
  add(`quote ${fold(quote)} by`, "the quotes", `who said ${says(quote)}`, by, "name");
}

// The words of paragraphs, lists and quotes, a line for each.
const blocksOf = (blocks) =>
  listOf(blocks).flatMap((one) =>
    [at(one, "text"), ...listOf(at(one, "items")), at(one, "quote"), at(one, "by")].map(textOf).filter(Boolean).map(plain),
  );

// The longer texts, as { key, label, lines }: compared line by line.
function textsOf(record) {
  const given = at(record, "given");
  const release = at(given, "release");
  const texts = fewOf(at(given, "texts")).map((one) => {
    const title = textOf(at(one, "title"));
    return { key: `text ${title}`, label: title ? `the text ${says(title)}` : "the text", lines: blocksOf(at(one, "blocks")) };
  });
  texts.push({ key: "terms", label: "the terms", lines: blocksOf(at(given, "terms")) });
  const when = listOf(at(release, "when")).map((one) => textOf(at(one, "text")));
  if (release)
    texts.push({
      key: "release",
      label: "the release",
      lines: [...when, textOf(at(release, "head")), textOf(at(release, "sub")), ...blocksOf(at(release, "blocks"))],
    });
  return texts.map((one) => ({ ...one, lines: one.lines.filter(Boolean) })).filter(({ lines }) => lines.length);
}

// ─── what changed ─────────────────────────────────────────────────────────

// The changes of the short values as { lines, out }: `out` is what the old kit said and
// the new one does not, to be searched for.
function changesOf(before, now) {
  const lines = [];
  const out = [];
  const old = new Map(before.map((one) => [one.key, one]));
  const here = new Map(now.map((one) => [one.key, one]));
  const come = now.filter(({ key }) => !old.has(key));
  const gone = before.filter(({ key }) => !here.has(key));
  const isUnder =
    (all) =>
    ({ key }) =>
      all.some((one) => one.key !== key && key.startsWith(`${one.key} `) && /^(?:contact|person|quote) /.test(key));
  for (const one of before) {
    const next = here.get(one.key);
    if (next) {
      if (next.value === one.value) continue;
      lines.push(`${capital(next.label)}: ${says(one.value)} is now ${says(next.value)}`);
      out.push({ ...one, now: next.value });
      continue;
    }
    // A fact, a caption or a quote under another key with the same words was only named anew.
    const twin = one.group === "the facts" && come.find(({ group, value }) => group === one.group && value === one.value);
    if (twin) {
      lines.push(`The fact ${says(one.label)} is now called ${says(twin.label)}`);
      twin.isTold = true;
      continue;
    }
    // With a person goes all that is said of that person, in one line.
    if (!isUnder(gone)(one)) lines.push(`Gone: ${one.group === "the facts" ? `the fact ${says(one.label)}` : itself(one)}`);
    out.push({ ...one, now: "" });
  }
  for (const one of come)
    if (!one.isTold && !isUnder(come)(one) && !/^(?:picture|logo|portrait) /.test(one.key))
      lines.push(`New: ${one.group === "the facts" ? `the fact ${says(one.label)}, ${says(one.value)}` : itself(one)}`);
  return {
    lines: lines.map(ended),
    out: out.filter((one, i) => one.kind && out.findIndex(({ value, kind }) => value === one.value && kind === one.kind) === i),
  };
}
const capital = (text) => text.replace(/^the /, "The ").replace(/^(?:a|what|who) /, (word) => word[0].toUpperCase() + word.slice(1));
const ended = (line) => (/[.!?]"$/.test(line) ? line : `${line}.`);
// A whole value by itself: "a press contact, Ada Lind", "a quote of Joost Hak, designer, ...".
function itself({ label, value }) {
  if (/^a (?:press contact|person)$/.test(label)) return `${label}, ${short(value, 60)}`;
  return label.startsWith("a quote") ? `${label}, ${says(value)}` : label;
}

// The longer texts, and the lines that were taken out of them.
function textChanges(before, now) {
  const lines = [];
  const out = [];
  for (const { key, label, lines: old } of before) {
    const next = now.find((one) => one.key === key);
    if (!next) lines.push(`Gone: ${label}.`);
    else if (next.lines.join("\n") !== old.join("\n"))
      lines.push(`${capital(label)} ${/s$/.test(label) && key === "terms" ? "have" : "has"} other words now.`);
    else continue;
    const kept = new Set(next ? next.lines.flatMap(sentencesIn) : []);
    for (const sentence of old.flatMap(sentencesIn)) if (!kept.has(sentence)) out.push({ sentence, label });
  }
  for (const { key, label } of now) if (!before.some((one) => one.key === key)) lines.push(`New: ${label}.`);
  return { lines, out };
}
const sentencesIn = (line) =>
  line
    .split(/(?<=[.!?。؟]) ?(?=\S)/u)
    .map((one) => one.trim())
    .filter((one) => phraseOf(one).length > 11);

// What was set for the run and stands on the page.
function settingChanges(before, now, words) {
  const lines = [];
  const embargo = (record) => textOf(at(at(at(record, "settings"), "embargo"), "given"));
  const [old, next] = [embargo(before), embargo(now)];
  const told = (given) => {
    const [, day, time, zone] = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) (\S{1,60})$/.exec(given) || [];
    return day ? `${dayWords(day)}, ${time} in ${zone.split("/").pop().replace(/_/g, " ")}` : "another";
  };
  if (old !== next)
    lines.push(
      !old
        ? `New: an embargo, until ${told(next)}.`
        : !next
          ? `Gone: the embargo until ${told(old)}.`
          : `The embargo: ${told(old)} is now ${told(next)}.`,
    );
  const page = (record) => textOf(at(at(record, "settings"), "page"));
  if (page(before) !== page(now))
    lines.push(page(now) ? `The address of the page is now ${says(page(now))}.` : "Gone: the address of the page.");
  if (textOf(at(before, "lang")) !== textOf(at(now, "lang"))) lines.push(`The language is now ${says(textOf(at(now, "lang")))}.`);
  const day = /^\d{4}-\d{2}-\d{2}/.exec(old);
  const isMoved = day && !next.startsWith(day[0]);
  return { lines, out: isMoved ? [{ value: dayWords(day[0]), group: "the embargo", kind: "value", now: words }] : [] };
}

// ─── the search for what was taken out ────────────────────────────────────

const phraseOf = (text) =>
  fold(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
// Scripts that put no space between two words, and Korean, which hangs its particles on them: a
// name there is looked for as a part of the text.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Hangul}]/u;
// A letter that ends a Korean syllable. Folded, a syllable falls into its letters, and one that
// goes on with such a letter behind the name is another.
const ENDS_SYLLABLE = /[\u11a8-\u11ff]/;
function holdsInside(text, part) {
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1))
    if (!ENDS_SYLLABLE.test(text[at + part.length] || "")) return true;
  return false;
}
const PARTICLES = /^(?:van|von|der|den|del|della|dos|das|bin|ibn|the|and|und)$/;
const isNamely = (word) => (UNSPACED.test(word) ? word.normalize("NFC").length >= 2 : word.length >= 3) && !PARTICLES.test(word);
const digitsOf = (text) => text.replace(/(\d)[\s().\/\u00a0\u202f-]{1,3}(?=\d)/g, "$1");
const wordsIn = (text) => new Set(phraseOf(text).split(" "));
const numberWords = (language) => NUMBER[language] || NUMBER.en;
// "4 ports" of "four ports".
const counted = (phrase, language) =>
  phrase
    .split(" ")
    .map((word) => numberWords(language).get(word) ?? word)
    .join(" ");

// A text as the searches need it, each reading made when it is first asked for and kept,
// as every value that was taken out is looked for in every text.
class Place {
  constructor({ where, text, isOwn = false, name = "" }, language) {
    Object.assign(this, { where, text, isOwn, name, language });
  }
  keep(name, value) {
    Object.defineProperty(this, name, { value });
    return value;
  }
  get small() {
    return this.keep("small", this.text.toLowerCase());
  }
  get phrase() {
    return this.keep("phrase", phraseOf(this.text));
  }
  get counted() {
    return this.keep("counted", counted(this.phrase, this.language));
  }
  get names() {
    return this.keep("names", namesIn(this.text));
  }
  get joined() {
    return this.keep("joined", this.phrase.replaceAll(" ", ""));
  }
  get digits() {
    return this.keep("digits", digitsOf(this.text).replace(/\D+/g, " ").split(" "));
  }
  get numbers() {
    return this.keep("numbers", numbersIn(this.text, this.language));
  }
}

// What a value is searched by: a function that gives the words found in a place, or "", or null
// for a value too small to look for. `now` is what took its place, whose own numbers and words
// prove nothing. `others` are the names press.md still has, and `shared` a Set for those words
// of a name that were found in no other place than in one of them.
function searchFor({ value, kind, now }, { language, others = [], shared = new Set() }) {
  if (kind === "mail") return ({ small }) => (small.includes(value.toLowerCase()) ? value : "");
  if (kind === "phone") {
    const last = value.replace(/\D/g, "").slice(-7);
    return last.length < 5 ? null : ({ digits }) => (digits.some((run) => run.includes(last)) ? value : "");
  }
  if (kind === "name") return nameSearch(creditOf(value).name || value, now, { language, others, shared });
  const numbers = kind === "value" ? tellingNumbers(value, now, language) : [];
  if (numbers.length)
    return (place) => {
      const found = place.numbers.find((one) => numbers.some((mine) => isSame(mine, one)));
      return found ? found.said : "";
    };
  const names = kind === "value" ? nameSearch(value, now, { capitals: true, language, others, shared }) : null;
  const phrase = phraseOf(value);
  const search = phraseSearch(value, phrase, kind === "value" ? counted(phrase, language) : "");
  if (names) return (place) => (search && search(place)) || names(place);
  return search;
}
// `inNumbers` is the phrase with the words for its numbers in numbers, where it is asked for so too.
function phraseSearch(value, phrase, inNumbers) {
  // One small word stands in many sentences.
  if (phrase.length < 4) return null;
  const isOther = /[^\u0000-\u024f]/.test(phrase);
  const isIn = (place) =>
    ` ${place.phrase} `.includes(` ${phrase} `) ||
    (isOther && place.phrase.includes(phrase)) ||
    (inNumbers && ` ${place.counted} `.includes(` ${inNumbers} `));
  return (place) => (isIn(place) ? value : "");
}

// What a language hangs on a name: "Pascoes", "Ayşenin", and in Arabic what it puts before one.
const ENDINGS = {
  tr: ("in un nin nun a e i u ya ye yi yu da de ta te dan den tan ten la le yla yle ca ce lar ler " +
    "larin lerin lari leri lara lere larda lerde lardan lerden larla lerle").split(" "),
  de: ["sche", "schen", "scher", "sches"],
};
const BEFORE_ARABIC = [
  "\u0648", "\u0641", "\u0628", "\u0643", "\u0644", "\u0627\u0644", "\u0648\u0627\u0644", "\u0648\u0644", "\u0648\u0628",
];
// The forms a word of a name stands in, folded.
function formsOf(word, language) {
  if (/\p{Script=Arabic}/u.test(word)) return [word, ...BEFORE_ARABIC.map((before) => before + word)];
  return [word, `${word}s`, ...(word.length > 3 ? (ENDINGS[language] || []).map((end) => word + end) : [])];
}

// The whole name first, whatever its words are. Then each word of it that is long enough to be
// a name by itself, but where it only stands in a name that press.md still has: of a family
// that gives the firm its name, one who left is not found in all the others. In a value such
// as "Utrecht, Netherlands" the words with a capital are the names.
function nameSearch(value, now, { capitals = false, language, others, shared }) {
  const kept = wordsIn(now);
  const phrase = phraseOf(value);
  const words = [...new Set(wordsOfName(value, capitals).map(phraseOf))].filter((word) => isNamely(word) && !kept.has(word));
  if (capitals && !words.length) return null;
  const isUnspaced = UNSPACED.test(phrase);
  const [joined, forms] = [phrase.replaceAll(" ", ""), new Map(words.map((word) => [word, formsOf(word, language)]))];
  // In Arabic a name of two words is written as one too.
  const written = /\p{Script=Arabic}/u.test(phrase) ? [...new Set([phrase, joined])] : [phrase];
  const wholes = written.flatMap((one) => formsOf(one, language));
  const isWhole = (place) => {
    if (capitals || !phrase) return false;
    if (isUnspaced) return holdsInside(place.joined, joined);
    return wholes.some((one) => ` ${place.phrase} `.includes(` ${one} `));
  };
  const inPlace = (place) =>
    words.filter((word) => {
      if (UNSPACED.test(word)) return holdsInside(place.phrase, word);
      const [there, small] = place.names;
      return forms.get(word).some((one) => there.has(one) || (small.has(one) && !capitalOf(value, word)));
    });
  return (place) => {
    if (isWhole(place)) return value;
    const found = inPlace(place);
    if (!found.length) return "";
    const alone = inPlace(withoutNames(place, others.filter(({ words: its }) => found.some((word) => its.includes(word)))));
    if (!alone.length) for (const word of found) shared.add(originals(value, [word]));
    return originals(value, alone);
  };
}
const wordsOfName = (value, capitals) =>
  value.split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word && (!capitals || /^\p{Lu}/u.test(word)));
// The words of what was taken out that are looked for as those of a name.
function nameWordsOf(value, kind) {
  if (kind === "name") return wordsOfName(creditOf(value).name || value, false);
  return kind === "value" ? wordsOfName(value, true) : [];
}
// A word of a name too short to be looked for by itself, "Li" and not the "Y" of an initial.
const hasShort = (value, kind) =>
  nameWordsOf(value, kind).some((word) => /^\p{Lu}/u.test(word) && phraseOf(word).length === 2 && !UNSPACED.test(word));

// Whether a name can stand in a text in forms that formsOf() does not know. It has all of a
// language that hangs nothing but an "s" on a name, of German and of Turkish, in the letters
// these are written with, and of Arabic. "Иван" has more of them, and "Tomáš" too, in a kit in
// English as well, as nobody says of a text in it which language it is in.
const WITHOUT_ENDINGS = new Set(["en", "fr", "es", "pt", "it", "nl", "sv", "da", "nb", "no", "ja", "zh", "th", "ko", "ar"]);
const KNOWN_LETTERS = /^(?:[a-zßæœøłđı\p{M}]|\p{Script=Arabic})+$/u;
// The letters, each apart from its mark, that only languages with many endings have.
const OF_MANY_ENDINGS = /[\u030b\u030c\u0326\u0328łđ]|[clnrsz]\u0301|u\u030a/;
const TURKISH = /g\u0306|s\u0327|i\u0307|ı/;
function hasOtherForms(value, kind, tag) {
  const words = nameWordsOf(value, kind).filter((word) => /\p{L}/u.test(word) && !UNSPACED.test(word));
  if (!WITHOUT_ENDINGS.has(tag) && !ENDINGS[tag]) return words.length > 0;
  return words
    .map((word) => word.normalize("NFD").toLowerCase())
    .some((word) => !KNOWN_LETTERS.test(word) || OF_MANY_ENDINGS.test(word) || (tag !== "tr" && TURKISH.test(word)));
}
// "田中太郎", of which nobody here can tell which part is the family's name.
const isOneWord = (value, kind) =>
  kind === "name" && nameWordsOf(value, kind).some((word) => UNSPACED.test(word) && word.length > 2);

// A place without the names in it that press.md still has.
function withoutNames(place, others) {
  if (!others.length) return place;
  return new Place({ ...place, text: others.reduce((text, { pattern }) => text.replace(pattern, " \u00b7 "), place.text) }, place.language);
}
// Those names, of more than one word: of the contacts, people, speakers and photographers, and
// what a contact's firm and a short fact are.
const NAME_WORDS = 6;
function namesStill(record) {
  const given = at(record, "given");
  const firms = fewOf(at(given, "contacts")).map((one) => textOf(at(one, "role")));
  const facts = fewOf(at(given, "facts")).map((one) => plain(textOf(at(one, "value"))));
  const named = wordsOf(record).filter(({ kind }) => kind === "name").map(({ value }) => creditOf(value).name || value);
  const pieces = [...named, ...firms, ...facts].flatMap((value) => value.split(/[,;()]/)).map((one) => one.trim());
  return [...new Set(pieces)].flatMap((name) => {
    const words = name.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
    if (words.length < 2 || words.length > NAME_WORDS || !/^\p{Lu}/u.test(words[0]) || !/^\p{Lu}/u.test(words.at(-1))) return [];
    return [{ words: words.map(phraseOf), pattern: new RegExp(`(?<![\\p{L}\\p{N}])${words.join("[^\\p{L}\\p{N}]{1,5}")}`, "giu") }];
  });
}
const capitalOf = (value, word) => value.split(/[^\p{L}\p{M}\p{N}]+/u).some((one) => /^\p{Lu}/u.test(one) && fold(one) === word);
// The words of a text, and beside them those that begin small in a sentence: Can and May
// are names, "it can" and "it may" are not. In an address and a file's name all are small.
function namesIn(text) {
  const [there, small] = [new Set(), new Set()];
  const isSentence = /\p{Lu}/u.test(text);
  for (const token of text.split(/\s+/)) {
    const isAddress = /\p{L}[@/._]\p{L}/u.test(token);
    for (const word of token.split(/[^\p{L}\p{M}\p{N}]+/u))
      if (word) (isSentence && !isAddress && /^\p{Ll}/u.test(word) ? small : there).add(fold(word));
  }
  return [there, small];
}
// "Jory" as it was written, for "jory".
const originals = (value, found) =>
  value
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => found.includes(fold(word)))
    .join(" ");

// The numbers of an old value that its new one lacks, each by itself; one without a unit
// from three digits on, as a small one stands everywhere.
function tellingNumbers(value, now, language) {
  const next = numbersIn(now, language);
  return numbersIn(value, language).filter(
    (one) => (one.unit || Array.isArray(one.value) || one.value >= 100) && !next.some((other) => isSame(one, other)),
  );
}
// Whether a value has a whole number that a text can hold as a word no table here knows,
// "Hundertzwölf": then it is not said that it stands nowhere without saying this too.
const hasUnread = (value, language) => {
  const known = new Set(numberWords(language).values());
  const isDay = ({ kind }) => ["date", "month", "year"].includes(kind);
  return numbersIn(value, language).some((one) => !isDay(one) && Number.isInteger(one.value) && one.value > 1 && !known.has(one.value));
};
const UNREAD = 'A number written out in words, or short as in "12k", is not looked for.';
// Whether a number is the one that was taken out; a day also without its year.
function isSame(mine, theirs) {
  if (mine.kind === "date" || mine.kind === "month") {
    if (theirs.kind !== mine.kind) return false;
    if (theirs.value.length) return theirs.value.some((iso) => mine.value.includes(iso));
    return (theirs.monthDay || []).some((day) => mine.value.some((iso) => iso.endsWith(day)));
  }
  return mine.value === theirs.value && mine.unit === theirs.unit;
}

// The files whose names were made of an old caption and are still there.
const namedAfter = ({ group, value }, { files }) =>
  group === "the captions" ? files.filter(({ name, phrase }) => name && sharesRun(phrase, phraseOf(value))) : [];
// Whether three words beside each other stand in both.
function sharesRun(text, phrase) {
  const words = phrase.split(" ");
  return words.some((_, i) => i + 3 <= words.length && ` ${text} `.includes(` ${words.slice(i, i + 3).join(" ")} `));
}

// Every place of the new kit where words stand: those that press.md gave by their own
// names, then the names of the files, then whatever else was written.
function placesOf(record, finished, language) {
  const named = wordsOf(record).map((one) => ({
    where: placeName(one),
    text: `${one.group === "the facts" ? `${one.label}: ` : ""}${one.value}`,
  }));
  for (const { label, lines } of textsOf(record)) named.push(...lines.map((text) => ({ where: label, text })));
  const files = finished.map(({ file, kind, words }) => ({
    where: kind === "credit" ? `the credit inside ${base(file)}` : shown(file),
    name: kind === "name" ? base(file) : "",
    text: kind === "name" ? String(words || file).replace(/[-_/.]+/g, " ") : oneLine(String(words)),
    // What only the file has: its name and the words inside a picture.
    isOwn: kind === "name" || kind === "credit",
  }));
  const read = (all) => all.map((one) => new Place(one, language));
  return { named: read(named), files: read(files) };
}
const base = (file) => shown(String(file).split(/[/>]/).pop().trim());
const placeName = ({ group, label }) =>
  group === "the facts"
    ? `the fact ${says(label)}`
    : group === "the press contact" || /^a person$/.test(label)
      ? label === "a person"
        ? "the people"
        : group
      : label;

function searched(gone, { named, files }, how) {
  const search = searchFor(gone, how);
  if (!search) return null;
  const asked = ({ where, name, isOwn }, found) => ({ where, name, isOwn, found });
  const hit = (all) => all.map((one) => asked(one, search(one))).filter(({ found }) => found);
  const inWords = hit(named);
  const inFiles = hit(files);
  // A page that shows a fact is no second place beside the fact.
  return [...inWords, ...inFiles.filter(({ isOwn }) => isOwn || !inWords.length)];
}

// An answer names ten places, and the report all of them.
const MOST_PLACES = 10;
const namesUpTo = (all, most, more) =>
  all.length > most ? `${all.slice(0, most).join(", ")} and ${count(all.length - most, ...more)}` : list(all);
// The note `words` makes of a list of places, with the whole list in `full` where the answer cuts it.
function placesNote(places, words, more = ["more place"]) {
  const all = [...new Set(places)];
  const cut = note("new", words(namesUpTo(all, MOST_PLACES, more)));
  return all.length > MOST_PLACES ? { ...cut, full: words(list(all)) } : cut;
}

// What is said of what was taken out. `where` is what goes out and was searched, "press/",
// `tag` the kit's own language, `others` the names press.md still has, and `saysNames` that the
// answer has a line already on all files keeping their names.
function searchNotes(out, sentences, places, { language, tag, where, others, saysNames }) {
  const nowhere = [];
  const standing = new Set();
  const notes = [];
  const names = [];
  const asked = new Set();
  const shared = new Set();
  const people = out.filter(({ kind }) => kind === "name").map(({ value }) => personIn(value));
  for (const one of out) {
    // The person and the speaker of a quote are one name.
    const who = one.kind === "name" && phraseOf(personIn(one.value));
    if (who && asked.has(who)) continue;
    asked.add(who);
    // A person in a fact is told once, as that person.
    const told = one.kind === "value" ? people.filter((name) => phraseOf(one.value).includes(phraseOf(name))) : [];
    const all = searched({ ...one, now: [one.now, ...told].join(" ") }, places, { language, others, shared });
    if (!all) continue;
    const hits = all.filter(({ name }) => !name);
    // A name that press.md still has, as somebody else's, was not taken out of the kit.
    const kept = new Set(hits.filter(({ isOwn }) => !isOwn).map(({ found }) => found));
    const inNames = [...all.filter(({ name, found }) => name && !kept.has(found)), ...namedAfter(one, places)].map(({ name }) => name);
    // Every file is called after the product, so its old name in them is told once, for all of them.
    if (one.group !== "the name") names.push(...inNames);
    if (hits.length) standing.add(one.value);
    if (hits.length) notes.push(...stillThere(one, hits));
    else if (!inNames.length || one.group === "the name") nowhere.push(one);
  }
  for (const { sentence, label } of sentences) {
    const hits = (searched({ value: sentence, kind: "words", now: "" }, places, { language }) || []).filter(({ name }) => !name);
    const words = (there) => `${says(sentence)} is gone from ${label}; it still stands in ${there}. Read whether it is still right.`;
    if (hits.length) notes.push(placesNote(hits.map((hit) => hit.where), words));
  }
  if (names.length && !saysNames) notes.push(namesNote([...new Set(names)]));
  // A person's name can be a caption or stand in a fact too: of what is told above not a word more.
  const isTold = ({ value }) =>
    standing.has(value) || people.some((name) => standing.has(name) && phraseOf(value).includes(phraseOf(name)));
  notes.push(...nowhereNotes(nowhere.filter((one) => !isTold(one)), { language, tag, where, shared }));
  return notes;
}
const personIn = (value) => creditOf(value).name.split(",")[0] || value;

// What was not found, and beside it what was not looked for, so that "nowhere" is no more than
// was read.
function nowhereNotes(out, { language, tag, where, shared }) {
  const all = [...new Set(out.map(({ value }) => value))];
  if (!all.length) return [];
  const words = [`${list(all.map(says))} ${all.length > 1 ? "stand" : "stands"} nowhere in ${where}.`];
  const parts = [...shared].filter((word) => out.some(({ value }) => wordsIn(value).has(phraseOf(word))));
  if (parts.length) words.push(`${list(parts.map(says))} ${parts.length > 1 ? "stand" : "stands"} there in other names of press.md.`);
  if (out.some(({ value }) => hasUnread(value, language))) words.push(UNREAD);
  if (out.some(({ value, kind }) => hasShort(value, kind))) words.push(SHORT);
  if (out.some(({ value, kind }) => isOneWord(value, kind))) words.push(ONE_WORD);
  if (out.some(({ value, kind }) => hasOtherForms(value, kind, tag))) words.push(OTHER_FORMS);
  return [note("new", words.join(" "))];
}
const SHORT = "A name of two letters is looked for only with the rest of the name.";
const ONE_WORD = "A name written without a space is looked for only as a whole.";
const OTHER_FORMS = "Forms of a name with an ending of its language were not looked for.";

// Where it still stands: a whole name by itself and first, then the places that have a part of it.
function stillThere({ value, group, kind }, hits) {
  const whole = kind === "name" ? hits.filter(({ found }) => phraseOf(found) === phraseOf(creditOf(value).name || value)) : [];
  const groups = [whole, hits.filter((hit) => !whole.includes(hit))].filter((all) => all.length);
  return groups.map((all) => {
    const found = [...new Set(all.map((hit) => hit.found))];
    const isWhole = found.length === 1 && found[0] === value;
    const what = isWhole ? "it still stands" : `${list(found.slice(0, 4).map(says))} still ${found.length > 1 ? "stand" : "stands"}`;
    const words = (there) => `${says(value)} is gone from ${group}; ${what} in ${there}. Read whether it means the same.`;
    return placesNote(all.map((hit) => hit.where), words);
  });
}
// Names of files keep old words on purpose.
function namesNote(names) {
  const [keep, their, them] = names.length > 1 ? ["keep", "their names", "them"] : ["keeps", "its name", "it"];
  return placesNote(names, (all) => `${all} ${keep} words in ${their} that were taken out, as links to ${them} live on.`, ["more", "more"]);
}

// ─── files ────────────────────────────────────────────────────────────────

// The files of a kit by their names without the folder and the day of an embargo, small
// copies and what lies in a ZIP left out.
function filesOf(record) {
  const files = new Map();
  for (const one of listOf(at(record, "files"))) {
    const name = textOf(at(one, "name"));
    // The report and the pictures beside the page never go online.
    if (!/^(?:press|embargoed)\//.test(name) || at(one, "of")) continue;
    const own = name
      .split("/")
      .pop()
      .replace(/^embargoed-until-\d{4}-\d{2}-\d{2}-/, "");
    files.set(own, { name: own, source: textOf(at(one, "source")), sum: textOf(at(one, "sha256")), alt: textOf(at(one, "alt")) });
  }
  return files;
}

function fileChanges(before, now, wordsNow) {
  const [old, next] = [filesOf(before), filesOf(now)];
  const isIn = (all, { name }) => all.has(name);
  const come = [...next.values()].filter((one) => !isIn(old, one));
  const gone = [...old.values()].filter((one) => !isIn(next, one));
  const renamed = [];
  for (const one of gone) {
    const twin = one.source && come.find(({ source }) => source === one.source);
    if (twin) renamed.push({ from: one.name, to: twin.name, words: lostWords(one.name, one.alt, wordsNow) });
  }
  const isRenamed = ({ name }) => renamed.some(({ from, to }) => from === name || to === name);
  const isPicture = ({ source }) => Boolean(source);
  const changed = [...next.values()].filter((one) => isPicture(one) && old.has(one.name) && old.get(one.name).source !== one.source);
  return { renamed, come: come.filter((one) => !isRenamed(one)), gone: gone.filter((one) => !isRenamed(one)), changed };
}

const MOST_NAMES = 8;
const namesOf = (files) => {
  const names = files.map(({ name }) => shown(name));
  return names.length > MOST_NAMES
    ? `${names.slice(0, MOST_NAMES).join(", ")} and ${count(names.length - MOST_NAMES, "more", "more")}`
    : list(names);
};
function fileLines({ renamed, come, gone, changed }) {
  const lines = renamed.map(({ from, to, words }) => {
    const why = words.length ? `, as ${list(words.map(says))} ${words.length > 1 ? "were" : "was"} taken out` : "";
    return `${shown(from)} is now ${shown(to)}${why}; links to the old name end, and the old file stays online until it is deleted there.`;
  });
  if (come.length) lines.push(`New ${come.length > 1 ? "files" : "file"}: ${namesOf(come)}.`);
  if (changed.length) lines.push(`Another file under the same name: ${namesOf(changed)}.`);
  const [many, it, they] = gone.length > 1 ? ["are", "them", "they"] : ["is", "it", "it"];
  if (gone.length)
    lines.push(
      `${namesOf(gone)} ${many} not in this kit. A new folder uploaded over the old one leaves ${it} online: ` +
        `delete ${it} there if ${they} had to go. ` +
        `If ${they} only made room for a better one, keep ${it} there, as links to ${it} would end.`,
    );
  return lines;
}

// ─── the look ─────────────────────────────────────────────────────────────

// What of the look of the page is another than in the earlier kit. One of before this member was
// written says nothing of its look, and then nothing is told.
const LOOKS = [
  ["The colors changed.", (look) => ["ground", "ink", "mark"].map((key) => textOf(at(at(look, "colors"), key)))],
  ["The fonts changed.", (look) => ["heading", "body"].map((key) => textOf(at(at(look, "fonts"), key)))],
  ["The logo of the page changed.", (look) => [textOf(at(at(look, "logo"), "source"))]],
];
function lookLines(before, now) {
  const [old, here] = [at(before, "look"), at(now, "look")];
  if (!old || !here) return [];
  return LOOKS.filter(([, read]) => read(old).join("\n") !== read(here).join("\n")).map(([words]) => words);
}

// ─── the names of known pictures ──────────────────────────────────────────

// The words of a file's name that began with a capital in its old caption and stand
// nowhere in the words of today: a person who was taken out, most of the time.
function lostWords(name, alt, wordsNow) {
  const inName = new Set(
    name
      .toLowerCase()
      .replace(/\.\w+$/, "")
      .split(/[^\p{L}\p{N}]+/u),
  );
  const today = wordsIn(wordsNow);
  const capitals = String(alt).match(/(?<![\p{L}\p{M}])\p{Lu}[\p{L}\p{M}]{2,}/gu) || [];
  return [...new Set(capitals)].filter((word) => inName.has(fold(word)) && !today.has(fold(word)));
}
// The name of the product in an earlier kit, or "".
const productOf = (before) => (before ? textOf(at(at(before.record, "given"), "name")) : "");
// Whether a picture known from an earlier kit keeps the name it had there: links to it
// live on, but for a name that somebody wanted out of the kit.
const keepsName = (name, alt, wordsNow) => lostWords(String(name), alt, String(wordsNow)).length === 0;

// ─── the answer ───────────────────────────────────────────────────────────

// Whether a credit was changed or taken out while the terms, which may name whom to name, stayed.
function isTermsAsked(before, now, texts) {
  const credits = (words) => words.filter(({ key }) => key.endsWith(" credit"));
  const [old, here] = [credits(before), credits(now)];
  const isGone = ({ key, value }) => {
    const next = here.find((one) => one.key === key);
    return next ? next.value !== value : !here.some((one) => one.value === value);
  };
  const terms = (all) => all.find(({ key }) => key === "terms")?.lines.join("\n");
  return old.some(isGone) && Boolean(terms(texts.now)) && terms(texts.now) === terms(texts.old);
}
const TERMS = "The terms stand as they were: read whether they still fit the credits.";

function compareKits(before, record, finished, { where = "press/", saysNames = false } = {}) {
  const language = tableLanguage(textOf(at(record, "lang"))) || "en";
  // The kit's own language, which can be one without a table.
  const tag = (textOf(at(record, "lang")) || "en").toLowerCase().split("-")[0];
  const old = before.record;
  const [oldWords, newWords] = [wordsOf(old), wordsOf(record)];
  const words = changesOf(oldWords, newWords);
  const longer = { old: textsOf(old), now: textsOf(record) };
  const texts = textChanges(longer.old, longer.now);
  const settings = settingChanges(old, record, "");
  const places = placesOf(record, finished, language);
  const wordsNow = places.named.map(({ text }) => text).join("\n");
  const files = fileChanges(old, record, `${wordsNow}\n${productOf(before)}`);
  const told = (lines) => lines.map((line) => note("new", line));
  const notes = [
    ...told([...words.lines, ...texts.lines, ...settings.lines]),
    ...searchNotes([...words.out, ...settings.out], texts.out, places, { language, tag, where, others: namesStill(record), saysNames }),
    ...told([...fileLines(files), ...lookLines(old, record)]),
  ];
  if (!notes.length) notes.push(note("new", nothingChanged(old, record)));
  if (isTermsAsked(oldWords, newWords, longer)) notes.push(note("ask", TERMS));
  return { notes, renamed: files.renamed };
}
// While an embargo runs every file has its day in its name, and that is no change of the words.
const withoutDay = (value) => value.replace(/"embargoed-until-\d{4}-\d{2}-\d{2}-/g, '"');
const isHeld = (record) => listOf(at(record, "files")).some((one) => textOf(at(one, "name")).startsWith("embargoed/"));
function nothingChanged(old, record) {
  const given = (one) => withoutDay(JSON.stringify(withoutLines(at(one, "given"))));
  if (given(old) !== given(record)) return "Nothing changed but how the words stand, such as their order, a heading or bold letters.";
  if (isHeld(old) && !isHeld(record)) return "Nothing changed but the end of the embargo.";
  return textOf(at(old, "as_of")) === textOf(at(record, "as_of")) ? "Nothing changed." : "Nothing changed but the day.";
}

module.exports = { readBefore, givenOf, compareKits, keepsName, productOf };
