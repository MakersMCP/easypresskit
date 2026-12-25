"use strict";

// A press release into the data of its page (design 3.2, the release): the lines before
// the headline, the headline, one sentence under it, and the words. Nothing in it is
// touched or put right, as it was approved by somebody: what is refused is a missing
// headline, too many words, a picture, a table and a link nobody can open, never its
// form. A quote without a name stands as it is written. Pure, as build() calls it.

const { fault } = require("./faults");
const { linkFault, linksIn, plain } = require("./inline");
const { heldAside, speaksOfEmbargo } = require("./held");
const { readBlocks, joined, bare } = require("./markdown");
const { byLine } = require("./pressmd");
const { quoteIn } = require("./quotes");
const { grouped, letters, wordCount } = require("./text");
const { isImmediate, isReleaseWord } = require("./words");

const MOST_WORDS = 1_500;
const LONGEST_HEAD = 200;

// A line that belongs above the headline, also where it is written as one itself:
// "# FOR IMMEDIATE RELEASE", "# Press release", "# Embargoed until 3 March".
function isBefore(text) {
  const words = plain(text).trim();
  return isImmediate(words) || isReleaseWord(words) || speaksOfEmbargo(words, { own: true });
}
// A headline can speak of an embargo too, "Trade embargo ends, Lanternfish sells again".
const isBeforeHead = (text) => isBefore(text) && (/\p{N}/u.test(text) || wordCount(plain(text)) < 5);

// The place of the headline in the blocks, or -1. A "##" is one only where no words but
// such lines stand before it: behind a paragraph it is a heading of the text.
function headlineIn(blocks) {
  let words = false;
  for (let i = 0; i < blocks.length; i++) {
    const { k, n, text = "" } = blocks[i];
    if (k === "h" && !isBeforeHead(text)) return n === 1 || !words ? i : -1;
    if (k !== "rule" && !(k === "p" && blocks[i].lines.every(isBefore)) && k !== "h") words = true;
  }
  return -1;
}

// "**one sentence**" and nothing else.
const isBold = ({ k, text }) =>
  k === "p" && /^(\*\*|__)\S/.test(text) && text.indexOf(text.slice(0, 2), 2) === text.length - 2 && text.length > 4;

// The lines of the blocks before the headline, each for itself.
const linesOf = (block) =>
  (block.rows ? block.rows.flatMap((row) => row.lines) : block.lines ? block.lines.map((text, i) => ({ text, at: block.ats[i] })) : [block])
    .filter(({ text }) => text)
    .map(({ text, at }) => ({ text: plain(text).trim(), at }));

function readRelease(text, { file }) {
  const { blocks: all, faults, notes, aside } = readBlocks(text, { file });
  const tell = (words, line) => faults.push(fault(words, { file, line }));
  const at = headlineIn(all);
  if (at < 0) tell('the headline is missing; put "# " before the line that is it, as "# Lanternfish One goes on sale"', firstWords(all));

  const when = all.slice(0, Math.max(at, 0)).flatMap(linesOf);
  const release = { when, head: "", headAt: 0, sub: "", blocks: [], text: "", count: 0, aside: heldAside(aside) };
  const rest = all.slice(at + 1).filter(({ k }) => k !== "rule");
  if (at >= 0) {
    Object.assign(release, { head: plain(all[at].text).trim(), headAt: all[at].at });
    const long = letters(release.head.slice(0, 8_000));
    if (long > LONGEST_HEAD) tell(`the headline has ${long} letters, ${LONGEST_HEAD} at most`, release.headAt);
    if (rest.length && isBold(rest[0]) && !isBefore(rest[0].text)) release.sub = plain(rest.shift().text).trim();
  }
  for (const block of rest) {
    for (const [line, where] of written(block)) {
      for (const address of linksIn(line)) if (linkFault(address)) tell(`the address in this line ${linkFault(address)}`, where);
      if (line.includes("![")) tell(PICTURE, where);
    }
    if (block.k === "table") tell("a table; a release is read as running text, so write it as sentences or a list", block.at);
    else if (block.k === "image") tell(PICTURE, block.at);
    // ">" with nothing behind it is no quote.
    else if (block.k !== "quote" || block.lines.some(Boolean)) release.blocks.push(asWritten(block));
  }
  if (at >= 0 && !release.blocks.length && !faults.length) tell("no words stand under the headline", release.headAt);

  const words = release.blocks.flatMap((block) => (block.quote ? [block.quote, block.by] : block.items || [block.text]).map(plain));
  release.text = [...release.when.map((one) => one.text), release.head, release.sub, ...words].filter(Boolean).join("\n");
  release.count = wordCount(release.text);
  if (release.count > MOST_WORDS) tell(`the release has ${grouped(release.count)} words, ${grouped(MOST_WORDS)} at most`, null);
  return { release, faults: byLine(faults), notes };
}

const PICTURE = 'a picture; a release is words alone, and its pictures go under "## Pictures" in press.md';

// The first line that is not one of those above a headline, as the headline most likely is it.
const firstWords = (blocks) => (blocks.find(({ k, text }) => k !== "rule" && !(k === "p" && isBefore(text))) || blocks[0])?.at || 1;

// The lines of a block as [text, line].
const written = ({ items, ats, lines, text, at }) =>
  items ? items.map((item, i) => [item, ats[i]]) : lines ? lines.map((line, i) => [line, ats[i]]) : [[text || "", at]];

function asWritten(block) {
  if (block.k === "h") return { k: "h", text: plain(block.text).trim(), at: block.at };
  if (block.k !== "quote") return bare(block);
  const { quote, by } = quoteIn(block.lines);
  if (by) return { k: "quote", quote: plain(quote), by: plain(by), at: block.at };
  return { k: "quote", quote: plain(joined(block.lines.filter(Boolean))), by: "", at: block.at };
}

module.exports = { readRelease };
