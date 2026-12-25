"use strict";

// Who said a quote: its words and its speaker told apart, for press.md and a release
// (design 3.2). People write the name in the last line, behind a dash, in brackets, after
// "says", behind the closing quote mark or before a colon, and each is read. What is no
// such form has no speaker, and the kit asks rather than takes a sentence for a name.

const { plain } = require("./inline");
const { wordCount } = require("./text");
const { fold, SAYS_WORDS } = require("./words");
const { joined } = require("./markdown");

// The most words of a name with what the person does.
const MOST_WORDS = 12;

const OPEN = "\"“„«»‹'‘‚「『";
const CLOSE = { '"': '"', "“": "”“", "„": "“”", "«": "»", "»": "«", "‹": "›", "'": "'", "‘": "’", "‚": "‘’", "「": "」", "『": "』" };
const DASH = /^\s*(?:[-\u2013\u2014\u2015~]+|[·•])\s*/;

const isShort = (text) => Boolean(text) && text.length < 400 && wordCount(text) > 0 && wordCount(text) <= MOST_WORDS;

// Without the marks around it, and what a sentence sets behind it.
function nameOf(text) {
  let name = plain(text).replace(DASH, "").trim();
  if (/^\(.*\)$/.test(name)) name = name.slice(1, -1).trim();
  name = name.replace(/^[,;:\s]+/, "");
  const says = saysAt(name, 0);
  if (says) name = name.slice(says).trim();
  // "founder." ends a sentence, "Inc." a name.
  return /(?:^|\s)\p{Lu}\p{L}{0,2}\.$/u.test(name) ? name : name.replace(/[.,;:،、。]+$/, "").trim();
}

// How long the word for "says" is that a text has at `at`, or 0.
const SAYS = SAYS_WORDS.map(fold).sort((a, b) => b.length - a.length);
function saysAt(text, at) {
  const start = text.slice(at, at + 40);
  const folded = fold(start);
  const word = SAYS.find((one) => folded.startsWith(`${one} `));
  return word ? start.split(/\s+/).slice(0, word.split(" ").length).join(" ").length : 0;
}

// The words between quote marks that a text begins with, and what stands behind them, or
// null. `“so”` at the start of a sentence that goes on is none: it closes before a word.
function between(text) {
  if (!OPEN.includes(text[0])) return null;
  const closing = CLOSE[text[0]];
  let at = -1;
  for (let i = text.length - 1; i > 0 && at < 0; i--) if (closing.includes(text[i]) && !/[\p{L}\p{N}]/u.test(text[i + 1] || " ")) at = i;
  return at > 0 ? { quote: text.slice(1, at).trim(), behind: text.slice(at + 1).trim() } : null;
}

// A name set before the words: "Marit de Wolde, founder:", "Marit de Wolde says:".
function nameBefore(text) {
  const words = plain(text).trim();
  if (!/[:：]$/.test(words) || !isShort(words)) return "";
  const all = words.replace(/(?<![:：\s])[:：\s]+$/, "").split(" ");
  while (all.length > 1 && SAYS.includes(fold(all[all.length - 1]).replace(/,$/, ""))) all.pop();
  return all.join(" ").replace(/,$/, "");
}

const PARTICLES = /^(?:de|van|von|der|den|di|da|del|della|la|le|el|al|bin|ten|ter|zu|dos|das)$/;
const isNamed = (words) => words.split(" ").length > 1 && words.split(" ").every((word) => /^\p{Lu}/u.test(word) || PARTICLES.test(word));

// The speaker at the end of one line without quote marks, as { quote, by } or null:
// behind a spaced dash, in brackets, after ", says", or as a last sentence of its own
// that is a name and a comma, "... was the screw. Marit de Wolde, founder".
function atTheEnd(line) {
  const found = (at, name) => (at > 0 && isShort(name) ? { quote: line.slice(0, at).trim(), by: nameOf(name) } : null);
  const tail = line.slice(-400);
  const from = line.length - tail.length;
  if (tail.endsWith(")")) return found(from + tail.lastIndexOf("("), tail.slice(tail.lastIndexOf("(")));
  const dash = Math.max(...[" - ", " \u2013 ", " \u2014 ", " -- "].map((sign) => tail.lastIndexOf(sign)));
  if (dash > 0 && !/^[-\s\u2013\u2014]*\p{Ll}/u.test(tail.slice(dash)) && !/[.!?]$/.test(tail)) return found(from + dash, tail.slice(dash));
  const comma = tail.lastIndexOf(", ");
  for (let at = tail.indexOf(", "); at >= 0; at = tail.indexOf(", ", at + 1))
    if (saysAt(tail, at + 2)) return found(from + at, tail.slice(at + 2 + saysAt(tail, at + 2)));
  const stop = Math.max(...[". ", "! ", "? "].map((sign) => tail.lastIndexOf(sign, comma)));
  if (comma > 0 && stop > 0 && isNamed(tail.slice(stop + 2, comma))) return found(from + stop + 1, tail.slice(stop + 2));
  return null;
}

// Whether a line that could be a speaker is one more sentence of the quote: it ends as a
// sentence does or stands in quote marks itself. "Jr." and "Inc." are a name's own.
const isSentence = (line) => {
  const words = line.trim();
  if (/^["“„«»‹「『].*["”“»«›」』]$/u.test(words)) return true;
  return /(?:[!?…。！？؟]|\.\.|\.)$/u.test(words) && !/(?:^|[\s,])\p{Lu}\p{L}{0,2}\.$/u.test(words);
};

// A quote's words with the comma gone that stood before "says", and without marks around them.
const unmarked = (words) => {
  const inside = between(words.trim());
  return (inside && !inside.behind ? inside.quote : words.trim()).replace(/[,،]$/, "");
};

// The quote in some lines, "" for an empty one: { quote, by }, `by` "" where nobody is named.
function quoteIn(lines) {
  const first = lines.findIndex(Boolean);
  let end = lines.length;
  while (end > 0 && !lines[end - 1]) end--;
  const all = lines.slice(first, end);
  if (first < 0 || !all.length) return { quote: "", by: "" };
  const text = joined(all.filter(Boolean));
  const marked = between(text);
  if (marked) {
    const { quote, behind } = marked;
    if (!behind || /^[.,;。]+$/.test(behind)) return { quote: unmarked(quote), by: "" };
    // `"Repairable" is the word we use` goes on in small letters and names nobody.
    const name = behind.replace(/^[\s,;:.\-\u2013\u2014]+/, "");
    if (/^\p{Ll}/u.test(name) && !saysAt(name, 0)) return { quote: unmarked(text), by: "" };
    if (isShort(plain(behind))) return { quote: unmarked(quote), by: nameOf(behind) };
  }
  const gap = all.lastIndexOf("");
  const last = joined(all.slice(gap > 0 ? gap + 1 : all.length - 1));
  const before = all.slice(0, gap > 0 ? gap : all.length - 1).filter(Boolean);
  const isName = isShort(plain(last)) && !isSentence(plain(last)) && !endsQuote(before, last);
  if (before.length && isName) return { quote: unmarked(joined(before)), by: nameOf(last) };
  // Marit de Wolde: "The first thing we drew was the screw."
  const colon = text.slice(0, 200).search(/[:：]\s*["“„«「]/);
  if (colon > 0 && nameBefore(text.slice(0, colon + 1))) {
    const { quote, by } = quoteIn([text.slice(colon + 1).trim()]);
    if (!by) return { quote, by: nameBefore(text.slice(0, colon + 1)) };
  }
  const found = atTheEnd(text);
  return found ? { quote: unmarked(found.quote), by: found.by } : { quote: unmarked(text), by: "" };
}

// Whether the last line closes the marks an earlier one opened: then it is the quote's own.
const endsQuote = (before, last) =>
  before.length > 0 && OPEN.includes(before[0][0]) && (CLOSE[before[0][0]] || "").includes(last.slice(-1));

module.exports = { quoteIn, nameOf, nameBefore, between, isShort, isSentence };
