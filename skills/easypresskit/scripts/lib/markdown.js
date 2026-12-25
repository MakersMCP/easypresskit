"use strict";

// Markdown as people write it, read into blocks: what press.md and a release have in
// common before anybody asks which part a line belongs to (design 3.1).
//
//   1. out      the characters no screen shows, HTML, remarks, another tool's settings
//   2. lines    each with its number in the text as it was given
//   3. blocks   lines put together the way Markdown does it: one under another goes on
//               with it, an indented one goes on with its item of a list
//
// Read as walks from sign to sign, in time that grows with the length alone: no pattern
// goes back over a line, as build() reads a text of 100,000 bytes with it while another
// program waits, and nothing is looked for a second time once it was not found.
//
// The blocks, each with the line `at` it begins in:
//   { k: "h", n, text }                a heading and how many signs it has
//   { k: "p", text, lines, ats }       a paragraph, whole and by its lines
//   { k: "ul" | "ol", items, ats, rows }   a list. `rows` has each item as { text, at,
//                                      deep, lines: [{ text, at, flush }] }: whether it
//                                      stands under another, and its lines
//   { k: "quote", lines, ats }         what stands behind ">", a line with nothing as ""
//   { k: "image", caption, inside, after }   `inside` is all between "](" and the line's
//                                      last ")", `after` what stands behind that; null
//                                      as `inside` where the line is no whole picture
//   { k: "table" } and { k: "rule" }

const { withoutHidden } = require("./unseen");
const { fault, note } = require("./faults");
const { count } = require("./text");
const { partOf } = require("./words");

// ─── what goes out ────────────────────────────────────────────────────────

// The names of HTML's elements: "<" before anything else is a sign like any other.
const ELEMENTS = new Set(
  (
    "a abbr address area article aside audio b base bdi bdo big blockquote body br button canvas caption center cite code col colgroup " +
    "data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure font footer form frame frameset h1 h2 h3 h4 " +
    "h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark marquee menu meta meter nav noscript " +
    "object ol optgroup option output p param picture pre progress q rp rt ruby s samp script search section select slot small " +
    "source span strike strong style sub summary sup svg table tbody td template textarea tfoot th thead time title tr track tt u ul var " +
    "video wbr"
  ).split(" "),
);
// These go with all that stands in them, as none of it is a word for a reader.
const WHOLE = new Set(["script", "style", "template", "iframe", "object", "svg"]);
// Of these a start without an end is a fault, as nobody can tell how far it was meant.
const NEEDS_END = new Set(["script", "style"]);
// Where one of these stood two words were apart.
const APART = new Set(
  (
    "address article aside blockquote br dd dl dt div figcaption figure footer h1 h2 h3 h4 h5 h6 head header hr li main nav ol p pre " +
    "section td th tr table ul"
  ).split(" "),
);

// The next place of a sign from `from` on, or Infinity, for a walk that only goes on:
// each letter of the text is passed once, however often it is asked.
function ahead(text, sign) {
  let at = -1;
  return (from) => {
    if (at < from) at = text.indexOf(sign, from);
    if (at < 0) at = Infinity;
    return at;
  };
}

// The stretches of a line in which "<" begins no HTML: the file of a picture, from "]("
// to the line's last ")", and an address or a name that itself stands in "<...>".
const PICTURE_LINE = /^\s{0,40}(?:(?:[-*+•]|\d{1,3}[.)])\s{1,8})?!\[/;
function filesIn(line) {
  const out = [];
  let at = line.indexOf("](");
  if (at < 0) return out;
  const last = line.lastIndexOf(")");
  if (PICTURE_LINE.test(line) && last > at) out.push([at, last]);
  const close = ahead(line, ">");
  for (; at >= 0; at = line.indexOf("](", at + 2)) {
    let from = at + 2;
    while (line[from] === " " && from - at < 10) from++;
    if (line[from] === "<" && close(from) < Infinity) out.push([from, close(from)]);
  }
  return out;
}

// The settings some editors keep at the top, between a line "---" and the next: their
// lines, or null. One with a heading in it is a text that begins with a rule.
function settingsAt(lines) {
  const first = lines.findIndex((line) => line.trim());
  if (first < 0 || lines[first].trim() !== "---") return null;
  const length = lines.slice(first + 1, first + 400).findIndex((line) => /^(?:---|\.\.\.)\s*$/.test(line));
  const inside = lines.slice(first + 1, first + 1 + length);
  if (length < 1 || inside.some((line) => /^#{1,6}\s/.test(line)) || !inside.some((line) => /^[\p{L}\p{N}_-]+\s{0,8}:/u.test(line)))
    return null;
  return { from: first, to: first + 1 + length };
}

const NOTHING_SHOWS = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g;
const REMARK = "a remark";
// Where words stood that go out unseen, as an answer says it.
const SETTINGS = "the settings at the top";
const HIDDEN = "a part of HTML that shows nothing";

// A text without what no reader is to see. Gives { lines: [{ text, at }], faults, notes,
// aside }. The line breaks stay where they were, so that every line keeps its number;
// one that held nothing but a remark goes, and parts nothing.
function cleaned(given, file) {
  const faults = [];
  const notes = [];
  const broken = String(given)
    .replace(/^\ufeff/, "")
    .replace(/\r\n?|[\u2028\u2029]/g, "\n");
  const seen = withoutHidden(broken.replace(/\ufeff/g, ""));
  const hidden = [...broken].length - [...seen].length;
  const all = seen.replace(NOTHING_SHOWS, " ").split("\n");
  const settings = settingsAt(all);
  if (settings) for (let i = settings.from; i <= settings.to; i++) all[i] = "";
  // The words that go out unseen, as an embargo can stand among them (embargo.js).
  const atTop = settings ? seen.split("\n").slice(settings.from + 1, settings.to) : [];
  const aside = atTop.map((line, i) => ({ where: SETTINGS, text: line.trimEnd(), at: settings.from + 2 + i }));
  const bad = (words, line) => faults.push(fault(words, { file, line }));
  const { text, touched, remarks, tags, whole } = withoutTags(all.join("\n"), bad, aside);
  const lines = text
    .split("\n")
    .map((line, i) => ({ text: named(line), at: i + 1 }))
    .filter((line) => line.text.trim() || !touched.has(line.at));
  const tell = (words) => notes.push(note("read", words));
  if (settings) tell(`The settings between two --- at the top of ${file} were left out.`);
  if (remarks) tell(`${count(remarks, "remark")} in ${file} ${remarks === 1 ? "was" : "were"} left out.`);
  if (tags)
    tell(`HTML was taken out of ${file}, and its words stayed${whole ? ", but for what stood in a script, a style or a drawing" : ""}.`);
  if (hidden > 0) tell(`${count(hidden, "character")} that no screen shows ${hidden === 1 ? "was" : "were"} taken out of ${file}.`);
  return { lines, faults, notes, aside };
}

// The letters HTML has a name for that a person writes in Markdown too.
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const named = (line) => (line.includes("&") ? line.replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name) => NAMED[name]) : line);

// Takes the remarks and the HTML out in one walk over the signs that can begin one.
// `bad(words, line)` is told what has no end, and `aside` gets the words of what goes whole.
function withoutTags(text, bad, aside) {
  const out = [];
  const touched = new Set();
  const found = { remarks: 0, tags: 0, whole: 0 };
  let done = 0;
  // The line the walk is in: its number, where it begins and ends, and its files.
  const line = { at: 1, from: 0, to: 0, files: null };
  const breaks = ahead(text, "\n");
  line.to = Math.min(breaks(0), text.length);
  const reach = (at) => {
    while (at > line.to) {
      line.at++;
      line.from = line.to + 1;
      line.to = Math.min(breaks(line.from), text.length);
      line.files = null;
    }
  };
  const inFile = (at) => {
    line.files ||= filesIn(text.slice(line.from, line.to));
    return line.files.some(([from, to]) => at - line.from >= from && at - line.from < to);
  };
  // What stood from `from` to `to` is out, but for its line breaks.
  const drop = (from, to, instead = "") => {
    const gone = text.slice(from, to);
    out.push(text.slice(done, from), instead, gone.replace(/[^\n]+/g, ""));
    let at = line.at;
    touched.add(at);
    for (const sign of gone) if (sign === "\n") touched.add(++at);
    done = to;
  };
  const dropWhole = (where, from, to) => {
    aside.push({ where, text: text.slice(from, to), at: line.at });
    drop(from, to);
  };
  const closers = { "%%": ahead(text, "%%"), "-->": ahead(text, "-->"), ">": ahead(text, ">"), "<": ahead(text, "<") };
  const without = new Set();
  const signs = /<|%%|^[ \t]{0,8}\[(?:\/\/|comment)\]:/gim;
  for (let sign = signs.exec(text); sign; sign = signs.exec(text)) {
    const at = sign.index;
    if (at < done) {
      signs.lastIndex = done;
      continue;
    }
    reach(at);
    if (sign[0] === "%%") {
      const end = closers["%%"](at + 2);
      // One that goes over more than a line begins a line, or "50%%" would take all up to the next.
      if (inFile(at)) continue;
      if (end === Infinity || (end > line.to && text.slice(line.from, at).trim())) {
        bad(`${REMARK} begins here with %% and has no end; write %% behind it too, or take it out`, line.at);
        if (end === Infinity) break;
        continue;
      }
      found.remarks++;
      dropWhole(REMARK, at, end + 2);
    } else if (sign[0] !== "<") {
      const whole = text.slice(at, line.to).trim();
      if (whole.includes("(") && !whole.endsWith(")"))
        bad(`${REMARK} begins here with "(" and has no end; write ")" behind it, or take it out`, line.at);
      found.remarks++;
      dropWhole(REMARK, at, line.to);
    } else if (text.startsWith("<!--", at)) {
      const end = closers["-->"](at + 4);
      if (inFile(at)) continue;
      if (end === Infinity) {
        bad(`${REMARK} begins here with <!-- and has no end; write --> behind it, or take it out`, line.at);
        break;
      }
      found.remarks++;
      dropWhole(REMARK, at, end + 3);
    } else {
      const tag = tagAt(text, at, closers);
      if (!tag || inFile(at)) continue;
      const end = tag.opens && WHOLE.has(tag.name) && !without.has(tag.name) ? endOf(text, tag) : 0;
      if (tag.opens && WHOLE.has(tag.name) && !end) {
        if (NEEDS_END.has(tag.name) && !without.has(tag.name))
          bad(`<${tag.name}> begins here and has no end; take it out, as no reader sees what stands in one`, line.at);
        without.add(tag.name);
      }
      found.tags++;
      if (end) {
        found.whole++;
        // A rule for how things look and a program are no words of anybody.
        if (!NEEDS_END.has(tag.name)) aside.push({ where: HIDDEN, text: text.slice(tag.end, end), at: line.at });
      }
      drop(at, end || tag.end, APART.has(tag.name) ? " " : "");
    }
    signs.lastIndex = Math.max(signs.lastIndex, done);
  }
  out.push(text.slice(done));
  return { text: out.join(""), touched, ...found };
}

// The tag that begins at `at`: { name, opens, end }, or null for a "<" that is none.
const TAG = /<(\/?)([a-z][a-z0-9]{0,11})(?=[\s/>])/iy;
function tagAt(text, at, { ">": close, "<": next }) {
  TAG.lastIndex = at;
  const tag = TAG.exec(text);
  const name = tag && tag[2].toLowerCase();
  if (!tag || !ELEMENTS.has(name)) return null;
  const end = close(at + 1);
  if (end === Infinity || next(at + 1) < end) return null;
  return { name, opens: !tag[1], end: end + 1 };
}

// Where an element that goes whole is over, or 0.
function endOf(text, { name, end }) {
  const closing = new RegExp(`</${name}\\s{0,40}>`, "gi");
  closing.lastIndex = end;
  return closing.exec(text) ? closing.lastIndex : 0;
}

// ─── lines into blocks ────────────────────────────────────────────────────

// Two lines as one: with a space between them, but for Japanese and Chinese, which set none.
const NO_SPACE_BEFORE = /^[\u3000-\u9fff\uff00-\uffef]/;
const NO_SPACE_BEHIND = /[\u3000-\u9fff\uff00-\uffef]$/;
function joined(lines) {
  const out = [];
  lines.forEach((line, i) => {
    const before = i ? lines[i - 1].slice(-1) : "";
    if (i && line && !(NO_SPACE_BEHIND.test(before) && NO_SPACE_BEFORE.test(line))) out.push(" ");
    out.push(line);
  });
  // Nor is there one behind a Japanese full stop, "東京、2027年3月3日。 本日", as in English.
  return out.join("").replace(/(。(?:\*\*|__)?) (?=\S)/g, "$1");
}

// "\" at the end of a line only breaks it there.
const unbroken = (line) => (/(?:^|[^\\])\\$/.test(line.slice(-2)) ? line.slice(0, -1).trimEnd() : line);

// "## Facts ##" as { n, text }, or null. A line of signs alone is none: "###" is how some
// releases end.
function headingIn(line, isFirst) {
  let n = 0;
  while (line[n] === "#") n++;
  if (!n || n > 6) return null;
  // "##Facts" is meant as one, and "#Halka" where the text begins; elsewhere it is a tag.
  if (!/\s/.test(line[n] || " ") && !(/\p{L}/u.test(line[n]) && (n > 1 || isFirst))) return null;
  let to = line.length;
  while (to > n && line[to - 1] === "#") to--;
  const text = to === line.length || /\s/.test(line[to - 1]) ? line.slice(n, to).trim() : line.slice(n).trim();
  return text ? { n, text } : null;
}

// Three signs of a kind or more and nothing else.
function isRule(line) {
  if (!/^[-*_]/.test(line) || /[^-*_\s]/.test(line)) return false;
  const signs = line.replace(/\s+/g, "");
  return (
    signs.length > 2 && (signs === "-".repeat(signs.length) || signs === "*".repeat(signs.length) || signs === "_".repeat(signs.length))
  );
}

// The mark an item of a list begins with: { ordered, number, text }, or null. "•" and a
// dash before a letter need no space behind them, "+49" and "*so*" are no items.
const BULLET = /^(?:[-*+•‣▪◦]\s+|•(?=\S)|-(?=[\p{L}"“„«]))/u;
const NUMBER = /^(\d{1,3})[.)]\s+/;
function itemIn(line, inList) {
  const mark = BULLET.exec(line) || (inList && /^[\u2013\u2014]\s+/.exec(line));
  if (mark) return { ordered: false, text: line.slice(mark[0].length) };
  const number = NUMBER.exec(line);
  return number && { ordered: true, number: Number(number[1]), text: line.slice(number[0].length) };
}

// The pictures of a line that begins with one. A second one in the line is one of its own.
function imagesIn(line, at) {
  const out = [];
  let from = 0;
  for (let next = line.indexOf("![", 2); ; next = line.indexOf("![", next + 2)) {
    if (next > 0 && !/\)\s{0,8}$/.test(line.slice(Math.max(from, next - 9), next))) continue;
    out.push(imageIn(line.slice(from, next > 0 ? next : undefined).trim(), at));
    if (next < 0) return out;
    from = next;
  }
}
function imageIn(line, at) {
  // ![[file.jpg|what it shows]], as Obsidian writes it.
  if (line.startsWith("![[") && line.endsWith("]]")) {
    const [inside, ...caption] = line.slice(3, -2).split("|");
    return { k: "image", caption: caption.join("|").trim(), inside: inside.trim(), after: "", at };
  }
  const middle = line.indexOf("](");
  const last = line.lastIndexOf(")");
  if (middle < 0 || last < middle) return { k: "image", caption: "", inside: null, after: "", at };
  return { k: "image", caption: line.slice(2, middle), inside: line.slice(middle + 2, last), after: line.slice(last + 1).trim(), at };
}

const isTableLine = (line) => line[0] === "|" && line.indexOf("|", 1) > 0;
const partsColumns = (line) => line.includes("|") && line.includes("-") && !/[^\s|:-]/.test(line);

// How far a line is set in, a tab as four spaces.
function indentOf(line) {
  let wide = 0;
  for (const sign of line) {
    if (sign === "\t") wide += 4;
    else if (/\s/.test(sign)) wide++;
    else break;
  }
  return wide;
}

class Blocks {
  constructor() {
    this.all = [];
    // The block a line without a mark of its own goes on with, and whether an empty line stood since.
    this.open = null;
    this.apart = false;
    this.fence = "";
    this.underlined = false;
  }

  add(block, isOpen = false) {
    this.all.push(block);
    this.open = isOpen ? block : null;
    this.apart = false;
    return block;
  }

  read({ text, at }) {
    // More than one space is what a removed tag or a hand on the keys left, and shows as one.
    const line = unbroken(text.trim()).replace(/[ \t]{2,}/g, " ");
    if (this.fence || /^(?:```|~~~)/.test(line)) return this.fenced(line, at);
    if (!line) return this.empty();
    const heading = headingIn(line, !this.all.length);
    if (heading) return this.add({ k: "h", ...heading, at });
    if (this.isUnderline(line)) return this.underline(line);
    if (isRule(line)) return this.add({ k: "rule", at });
    if (isTableLine(line) || partsColumns(line) || (this.open?.k === "table" && line.includes("|"))) return this.table(line, at);
    if (line[0] === ">") return this.quoted(line.replace(/^(?:>\s?){1,20}/, "").trim(), at);
    const list = this.open?.rows ? this.open : null;
    const item = itemIn(line, list && !this.apart);
    const words = item ? item.text : line;
    if (words.startsWith("![")) return imagesIn(words, at).forEach((image) => this.add(image));
    if (item && this.item(item, line, indentOf(text), at)) return undefined;
    return this.goesOn(line, indentOf(text), at);
  }

  empty() {
    this.apart = true;
    if (!this.open?.rows) this.open = null;
  }

  // Words between two lines of ``` are words and nothing else.
  fenced(line, at) {
    if (!this.fence) this.fence = line.slice(0, 3);
    else if (line.startsWith(this.fence) && !/[^`~]/.test(line)) this.fence = "";
    else if (line) return this.paragraph(line, at);
    this.open = null;
    return undefined;
  }

  // "Facts" with "-----" below it is "## Facts", as long as it is a part's word or the
  // name had such a line: people part paragraphs with three dashes too.
  isUnderline(line) {
    const { open } = this;
    if (!open || open.k !== "p" || open.lines.length > 1 || !/^(?:={2,}|-{2,})$/.test(line)) return false;
    return line[0] === "=" || this.underlined || Object.keys(partOf(open.lines[0]) || {}).length > 0;
  }
  underline(line) {
    const { lines, at } = this.all.pop();
    if (line[0] === "=") this.underlined = true;
    this.add({ k: "h", n: line[0] === "=" ? 1 : 2, text: lines[0], at });
  }

  table(line, at) {
    if (this.open?.k === "table") return;
    // The names of the columns stood in a line that looked like any other.
    const heads = partsColumns(line) && this.open?.k === "p" && this.open.lines[this.open.lines.length - 1].includes("|");
    if (heads) {
      this.open.lines.pop();
      const before = this.open.ats.pop();
      if (!this.open.lines.length) this.all.pop();
      this.add({ k: "table", at: before }, true);
    } else this.add({ k: "table", at }, true);
  }

  quoted(line, at) {
    const open = this.open?.k === "quote" ? this.open : this.add({ k: "quote", lines: [], ats: [], at }, true);
    open.lines.push(line);
    open.ats.push(at);
  }

  // Whether the line was taken as an item. A list of numbers begins with 1, else
  // "3. März 2027" would lose its day.
  item({ ordered, number, text }, line, indent, at) {
    const list = this.open?.rows ? this.open : null;
    const deep = Boolean(list) && indent >= list.indent + 2;
    const goesOn = list && (deep || (list.k === "ol") === ordered);
    if (ordered && !goesOn && number !== 1) return false;
    const open = goesOn ? list : this.add({ k: ordered ? "ol" : "ul", indent, rows: [], at }, true);
    open.rows.push({ deep, at, mark: line.slice(0, line.length - text.length), lines: [{ text, at, flush: false }] });
    this.apart = false;
    return true;
  }

  goesOn(line, indent, at) {
    const { open } = this;
    if (open?.rows && (indent > 0 || !this.apart)) {
      open.rows[open.rows.length - 1].lines.push({ text: line, at, flush: indent === 0 });
      this.apart = false;
      return undefined;
    }
    if (open?.k === "quote") return this.quoted(line, at);
    return this.paragraph(line, at);
  }

  paragraph(line, at) {
    const open = this.open?.k === "p" ? this.open : this.add({ k: "p", text: "", lines: [], ats: [], at }, true);
    open.lines.push(line);
    open.ats.push(at);
  }
}

// A block as it is handed on. One item with a number and no second one is a sentence
// that begins with a day, "1. März 2027".
function finished(block) {
  if (block.k === "p") return { ...block, text: joined(block.lines) };
  if (!block.rows) return block;
  const rows = block.rows.map((row) => ({ ...row, text: joined(row.lines.map(({ text }) => text)) }));
  if (block.k === "ol" && rows.length === 1) {
    const [{ mark, lines }] = rows;
    const words = lines.map(({ text }, i) => (i ? text : mark + text));
    return { k: "p", text: joined(words), lines: words, ats: lines.map(({ at }) => at), at: block.at };
  }
  return { k: block.k, items: rows.map(({ text }) => text), ats: rows.map(({ at }) => at), rows, at: block.at };
}

// A whole text between two lines of ```, as an assistant hands one over, stands without them.
function unfenced(lines) {
  const isFence = ({ text }) => /^\s*```/.test(text);
  const words = lines.filter(({ text }) => text.trim());
  const fences = words.filter(isFence);
  const wraps = fences.length === 2 && fences[0] === words[0] && fences[1] === words[words.length - 1];
  return wraps ? lines.filter((line) => !fences.includes(line)) : lines;
}

// A text in blocks: { blocks, faults, notes, aside }. `file` is how an answer calls
// the text. `aside` are the words that go out unseen, as { where, text, at }: the lines another
// tool keeps at the top, the remarks and what stood in a drawing or a template.
function readBlocks(text, { file }) {
  const { lines, faults, notes, aside } = cleaned(text, file);
  const blocks = new Blocks();
  for (const line of unfenced(lines)) blocks.read(line);
  return { blocks: blocks.all.map(finished), faults, notes, aside };
}

// A block as press.json and presskit.json hold it: what the page shows and its line.
function bare({ k, text, items, ats, at }) {
  return items ? { k, items, ats, at } : { k, text, at };
}

module.exports = { SETTINGS, readBlocks, joined, bare };
