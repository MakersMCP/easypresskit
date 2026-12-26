"use strict";

// press.md into the data of a kit (design 3): the name, one sentence, and parts that a
// heading begins, each known by its words in ten languages. markdown.js gives the
// blocks, contact.js the persons and quotes.js the speakers; what stands here is which
// block means what under which heading, and what each lets through.
//
// The reader goes on after a fault, so that one answer names all of them with their
// lines. A fault quotes headings, labels and names of files, and of a value, a quote or
// a contact nothing but its line (rule 3.25), as the file a call names can be another
// one than press.md. Pure and in time with the length of the text, as build() calls it.

const { MOST: MOST_TOLD, fault, note } = require("./faults");
const { inline, plain, linksIn, linkFault } = require("./inline");
const { readBlocks, bare } = require("./markdown");
const { readContacts } = require("./contact");
const { quoteIn, nameOf, nameBefore, between, isShort, isSentence } = require("./quotes");
const { grouped, letters, list, short, wordCount } = require("./text");
const { KEYS, PARTS, LANGUAGES, asHeading, fold, partOf, partWord, nearest, saysNothing, creditOf } = require("./words");
const { heldAside, namesEmbargo, speaksOfEmbargo } = require("./held");

const MOST = { facts: 40, pictures: 30, logos: 8, texts: 10, people: 12, quotes: 12, coverage: 30, languages: 12 };
// So many facts are judged line by line. Past them a line is counted alone: the refusal says
// how many facts there are, and a text of 33,000 took a third of a second.
const JUDGED = MOST.facts * 10;
const LONGEST = { name: 60, line: 240, label: 60, value: 240, caption: 300, credit: 120, text: 6_000, title: 80 };

const upper = (words) => words[0].toUpperCase() + words.slice(1);
const named = (words, most = 60) => `"${short(plain(words), most)}"`;

// ─── one press.md ─────────────────────────────────────────────────────────

class Reader {
  constructor(file, headings) {
    this.file = file;
    this.faults = [];
    this.notes = [];
    // The line each label of a fact stands in, and how many headings were of no part.
    this.labels = new Map();
    this.unknowns = 0;
    this.language = languageOfHeadings(headings);
    this.press = {
      name: "",
      nameAt: 0,
      line: "",
      lineAt: 0,
      heads: {},
      order: [],
      contacts: [],
      contactWords: [],
      facts: [],
      pictures: [],
      logos: [],
      texts: [],
      people: [],
      quotes: [],
      film: null,
      coverage: [],
      terms: [],
      languages: [],
      words: "",
      headings: [],
      aside: [],
    };
    this.tell = (words, line) => void this.faults.push(fault(words, { file, line }));
  }

  // The heading of a part as this press.md has it, or as the kit would write it.
  head(part) {
    return `"## ${this.press.heads[part] || partWord(part, this.language)}"`;
  }

  // Whether some words are no longer than they may be.
  fits(words, most, what, at) {
    if (words.length <= most) return true;
    // A line can be 100,000 bytes, and more signs than that no letter has: not counted.
    const count = words.length > most * 20 ? 0 : letters(words);
    if (!count) this.tell(`${what} is far longer than ${most} letters`, at);
    else if (count > most)
      this.tell(`${what} ${what.startsWith("the words") ? "have" : "has"} ${grouped(count)} letters, ${grouped(most)} at most`, at);
    return Boolean(count) && count <= most;
  }

  // The addresses of a line's links, and a picture inside a line.
  links(text, at) {
    for (const address of linksIn(text)) {
      const why = linkFault(address);
      if (why) this.tell(`the address in this line ${why}`, at);
    }
    if (text.includes("![")) this.tell(`a picture stands inside this line; give it a line of its own under ${this.head("pictures")}`, at);
  }

  // Paragraphs and lists as they go on the page.
  words(block) {
    if (block.items) block.items.forEach((item, i) => this.links(item, block.ats[i]));
    else this.links(block.text, block.at);
    return bare(block);
  }

  // What stands under a heading that has no place for it, and where it belongs.
  misplaced(block, under) {
    const where = under ? `under ${under}` : "before the first part";
    if (block.k === "rule") return;
    if (block.k === "table")
      this.tell(`a table; write each of its rows as a line of a list, as "- Price: 89 euros" under ${this.head("facts")}`, block.at);
    else if (block.k === "image")
      this.tell(`a picture ${where}; pictures go under ${this.head("pictures")}, a logo under ${this.head("logos")}`, block.at);
    else if (block.k === "quote") this.tell(`a quote ${where}; quotes go under ${this.head("quotes")}`, block.at);
    else if (block.k === "h")
      this.tell(
        `"${"#".repeat(block.n)} ${short(plain(block.text), 60)}" ${where}, where smaller headings have no place; ` +
          `a text goes under ${this.head("texts")}`,
        block.at,
      );
    else this.tell(`words ${where} that belong to none of its lines; longer words go under ${this.head("texts")}`, block.at);
  }

  tooMany(part, what) {
    const all = this.press[part];
    if (all.length > MOST[part]) this.tell(`${all.length} ${what} stand here, ${MOST[part]} at most`, all[MOST[part]].at);
  }

  // What a part holds twice, a picture, a person or a text of one title, is taken once and
  // told with its lines. The first is kept, as it stands where the writer put it.
  once(part, keyOf, wordsFor) {
    const lines = new Map();
    this.press[part] = this.press[part].filter((one) => {
      const key = keyOf(one);
      if (!key) return true;
      if (!lines.has(key)) return Boolean(lines.set(key, { one, at: [one.at] }));
      lines.get(key).at.push(one.at);
      return false;
    });
    for (const { one, at } of lines.values()) {
      if (at.length < 2) continue;
      const words = `${wordsFor(one)} stands in lines ${list(at)}; it was taken once, as line ${at[0]} has it.`;
      this.notes.push(note("read", words, { file: this.file, line: at[1] }));
    }
  }

  // ─── the head ───────────────────────────────────────────────────────────

  // The name and the one sentence, out of the blocks before the first part.
  intro(blocks) {
    const at = blocks.findIndex((block) => block.k === "h" && block.n === 1);
    if (at < 0) return this.tell('begin with "# " and the name, as "# Lanternfish One", and one sentence below it', blocks[0]?.at || 1);
    const { press } = this;
    Object.assign(press, { name: plain(blocks[at].text).trim(), nameAt: blocks[at].at });
    this.fits(press.name, LONGEST.name, "the name", blocks[at].at);
    const before = blocks.slice(0, at).find((block) => block.k !== "rule");
    if (before) this.tell('the name comes first; put the line that begins with "# " above everything else', before.at);
    for (const block of blocks.slice(at + 1)) {
      if (block.k !== "p") this.misplaced(block, "");
      else if (press.lineAt) this.tell(`only one sentence stands under the name; longer words go under ${this.head("texts")}`, block.at);
      else {
        Object.assign(press, { line: plain(block.text).trim(), lineAt: block.at });
        this.links(block.text, block.at);
        this.fits(press.line, LONGEST.line, "the sentence under the name", block.at);
      }
    }
    if (!press.lineAt) this.tell("a sentence is missing under the name; say in one line what it is", blocks[at].at);
    return undefined;
  }

  // ─── the parts ──────────────────────────────────────────────────────────

  // What a heading begins, or "" where that is a fault. `about` is partOf()'s answer.
  begins(text, about, at) {
    const { press } = this;
    const heading = short(plain(text), 60);
    if (about.release) this.tell('the release is a file of its own: put it into release.md and give "release": "release.md"', at);
    else if (about.parts) {
      const [one, other] = about.parts.map(({ part }) => `the ${part} under "## ${partWord(part, this.language)}"`);
      this.tell(`"## ${heading}" names two parts: put ${one} and ${other}`, at);
    } else if (!about.part) this.tell(this.unknown(heading), at);
    else {
      const seen = this.begun?.[about.part];
      if (seen && about.part !== "texts")
        this.tell(`"## ${heading}" is a second part for ${about.part}, as line ${seen} is; put both under one heading`, at);
      this.begun = { [about.part]: at, ...this.begun };
      if (!about.title) press.heads[about.part] ||= plain(about.heading || text).replace(/\s*[:：]$/, "");
      if (!press.order.includes(about.part)) press.order.push(about.part);
      return about.part;
    }
    this.missed = true;
    return "";
  }

  // "## Quotes" kept for later, with nothing under it.
  leaveOut(part, { text, at }) {
    const heading = short(plain(text), 60);
    this.notes.push(note("read", `"## ${heading}" has nothing under it and was left out.`, { file: this.file, line: at }));
    if (this.begun[part] !== at) return;
    this.press.order = this.press.order.filter((one) => one !== part);
    delete this.press.heads[part];
  }

  // The parts are listed once, as a text can have ten such headings.
  unknown(heading) {
    // Looking for the nearest word takes a while, and an answer tells twenty faults.
    this.unknowns++;
    const near = this.unknowns > MOST_TOLD ? null : nearest(heading);
    const text = `a text goes under ${this.head("texts")} as "### ${heading}"`;
    const parts = this.listed ? "" : `the parts are ${list(KEYS)}; `;
    this.listed = true;
    if (!near)
      return `"## ${heading}" is no part the kit knows. Write the part it is before it, as "## facts: ${heading}"; ${parts}${text}`;
    const hint = `The nearest is "## ${near.word}" (${near.part}); if it is another, write the part before it`;
    return `"## ${heading}" is no part the kit knows. ${hint}, as "## ${near.part}: ${heading}". ${upper(parts + text)}`;
  }

  contact(blocks, own, at) {
    const { press, faults } = this;
    const told = faults.length;
    for (const block of blocks.filter(({ k }) => k !== "p" && k !== "ul" && k !== "ol")) this.misplaced(block, this.head("contact"));
    const read = readContacts(
      blocks.filter(({ k }) => k === "p" || k === "ul" || k === "ol"),
      this.tell,
    );
    press.contacts.push(...read.contacts);
    press.contactWords.push(...read.contactWords.map((block) => this.words(block)));
    if (press.contacts.length || faults.length > told) return;
    const how = 'write a line as "Name, role, name@place.example"';
    this.tell(`${this.head("contact")} has neither a mail address nor a telephone; ${how}`, press.contactWords[0]?.at || at);
  }

  facts(blocks) {
    for (const block of blocks) {
      if (block.rows) factRows(block.rows).forEach((row) => this.fact(row));
      else if (block.k === "p" && labelled(block.lines[0])) factLines(block).forEach((row) => this.fact(row));
      else if (block.k === "p")
        this.tell(`words with no label; a fact is written as "- Price: 89 euros", and sentences go under ${this.head("texts")}`, block.at);
      else this.misplaced(block, this.head("facts"));
    }
  }
  fact({ text, at }) {
    if (this.press.facts.length >= JUDGED) return void this.press.facts.push({ label: "", value: "", at });
    const found = labelled(text);
    if (!found) return this.tell(`a fact is a label and a value, as "- Price: 89 euros"; sentences go under ${this.head("texts")}`, at);
    const { label, value } = found;
    const words = plain(value).trim();
    if (!label) return this.tell('the label is missing; a fact is written as "- Price: 89 euros"', at);
    if (!this.fits(label, LONGEST.label, "the label of this fact", at)) return undefined;
    const leave = "leave the line out, the answer names what writers will miss";
    if (namesEmbargo(label) || speaksOfEmbargo(label))
      this.tell('an embargo is no fact, it would stand on the page; give it as "embargo" and take the line out', at);
    else if (!words) this.tell(`${named(label)} has no value; ${leave}`, at);
    else if (saysNothing(words, label)) this.tell(`the value of ${named(label)} says nothing; ${leave}`, at);
    this.fits(words, LONGEST.value, `the value of ${named(label)}`, at);
    this.links(value, at);
    const twin = this.labels.get(fold(label));
    if (twin) this.tell(`${named(label)} stands in line ${twin} too; put both values into one line, or give one another label`, at);
    else this.labels.set(fold(label), at);
    this.press.facts.push({ label, value, at });
    return undefined;
  }

  pictures(blocks) {
    this.captioned(blocks, "pictures");
  }
  logos(blocks) {
    this.captioned(blocks, "logos");
  }
  captioned(blocks, part) {
    const all = this.press[part];
    let last = null;
    for (const block of blocks) {
      const words = block.k === "p" && plain(block.text).trim();
      if (block.k === "image") all.push((last = this.picture(block, { needsWords: part === "pictures" })));
      // "Photo: Ada Lind" in the line below its picture.
      else if (words && last && !last.credit && isCredit(words)) this.credit(last, words, block.at);
      else if (block.k === "p" || block.rows) {
        const how = `write a line for each as ![what it shows](file.jpg "Photo: name")`;
        this.tell(`words under ${this.head(part)} that belong to no picture; ${how}`, block.at);
      } else this.misplaced(block, this.head(part));
    }
  }

  // A picture's line as { ref, caption, credit, at }.
  picture({ caption, inside, after, at }, { needsWords }) {
    const words = plain(caption).trim();
    if (inside === null) {
      this.tell('a picture\'s line begins here and has no end; write ![what it shows](file.jpg "Photo: name")', at);
      return { ref: "", caption: words, credit: "", at };
    }
    const { ref, credit, isOpen } = fileAndCredit(inside, after);
    const file = short(ref, 80);
    const one = { ref, caption: words, credit: "", at };
    if (!ref) this.tell("this picture names no file; write its name between the round brackets", at);
    if (isOpen) this.tell('the credit has a quote mark on one side only; write it behind the file\'s name as "Photo: name"', at);
    if (credit) this.credit(one, credit, at);
    else if (after && !isOpen && isCredit(after)) this.credit(one, plain(after), at);
    else if (after && !isOpen && !credit)
      this.tell("words stand behind this picture; what it shows goes between [ and ], a credit in quote marks behind the file's name", at);
    if (needsWords && ref && !words) this.tell(`${file} has no words on what it shows; write them as ![what it shows](${file})`, at);
    this.fits(words, LONGEST.caption, "the words on this picture", at);
    return one;
  }
  credit(one, given, at) {
    one.credit = given.trim();
    const { name } = creditOf(one.credit);
    if (!name || saysNothing(name)) this.tell('the credit names nobody; write "Photo: name" or leave it out', at);
    this.fits(one.credit, LONGEST.credit, "the credit", at);
  }

  // `own` is the title where the part's heading is one, "## Our story".
  texts(blocks, own) {
    const { texts } = this.press;
    const hasHeading = blocks.some(({ k }) => k === "h");
    let open = own || null;
    const close = () => {
      if (!open) return;
      if (open.blocks.length) texts.push(open);
      // A heading over others is the part's, "## Our story" with "### Short" below it.
      else if (open === own && blocks.some(isTitle)) this.press.heads.texts ||= own.title;
      else this.tell(`${open.title ? named(open.title) : "the text"} has no words under it; write them or take the heading out`, open.at);
      open = null;
    };
    for (const block of blocks) {
      if (isTitle(block)) {
        close();
        open = { title: titleOf(block), blocks: [], words: "", at: block.at };
        this.fits(open.title, LONGEST.title, "the title of this text", block.at);
      } else if (block.k === "p" || block.rows || block.k === "h") {
        open ||= { title: "", blocks: [], words: "", at: block.at };
        open.blocks.push(this.words(asParagraph(block)));
      } else if (block.k === "image" && hasHeading)
        this.tell(
          `a picture under ${this.head("texts")}; people with a portrait go under ${this.head("people")} ` +
            `as "### Name, role", other pictures under ${this.head("pictures")}`,
          block.at,
        );
      else this.misplaced(block, this.head("texts"));
    }
    close();
    for (const text of texts.filter((one) => !one.words)) {
      text.words = plainWords(text.blocks);
      this.fits(text.words, LONGEST.text, text.title ? `the text ${named(text.title)}` : "the text", text.at);
    }
  }

  people(blocks) {
    const { people } = this.press;
    let open = null;
    // Whether the last person was a line of a list, whose words stand in that line alone.
    let isListed = false;
    const add = (words, at, more = []) => {
      const { name, role } = nameAndRole(words);
      if (!name) this.tell('a person begins with a name, as "### Name, role"', at);
      this.fits(`${name}${role}`, LONGEST.title, "the name and role of this person", at);
      open = { name, role, blocks: more, portrait: null, at };
      people.push(open);
    };
    for (const block of blocks) {
      if (isTitle(block)) {
        add(plain(block.text).trim(), block.at);
        isListed = false;
      } else if (block.k === "image" && open && !open.portrait) {
        const { ref, caption, credit, at } = this.picture(block, { needsWords: false });
        open.portrait = { ref, caption: caption || open.name, credit, at };
      } else if (block.k === "image") {
        const why = open
          ? "a second portrait of one person; one is enough, others go"
          : 'a picture before the first person; a portrait goes below "### Name, role", others';
        this.tell(`${why} under ${this.head("pictures")}`, block.at);
      } else if (block.rows && (!open || isListed)) {
        for (const row of block.rows) {
          const { head, rest } = headAndWords(row.text);
          add(head, row.at, rest ? [this.words({ k: "p", text: rest, at: row.at })] : []);
        }
        isListed = true;
      } else if (open && !isListed && (block.k === "p" || block.rows || block.k === "h")) open.blocks.push(this.words(asParagraph(block)));
      else if (block.k === "p") this.tell('words that belong to no person; write "### Name, role" above them', block.at);
      else this.misplaced(block, this.head("people"));
    }
  }

  quotes(blocks) {
    const { quotes } = this.press;
    const units = blocks.flatMap((block) =>
      block.rows ? block.rows.map((row) => ({ k: "said", lines: [row.text], at: row.at })) : [block],
    );
    for (let i = 0; i < units.length; i++) {
      const block = units[i];
      if (block.k !== "quote" && block.k !== "p" && block.k !== "said") {
        this.misplaced(block, this.head("quotes"));
        continue;
      }
      const next = units[i + 1];
      const before = block.k === "p" && next && next.k === "quote" && !quoteIn(next.lines).by ? nameBefore(block.text) : "";
      if (before) {
        quotes.push({ quote: quoteIn(next.lines).quote, by: before, at: next.at });
        i++;
        continue;
      }
      const one = quoteIn(block.lines);
      // A name in a paragraph of its own under the quote.
      if (!one.by && next?.k === "p" && isShort(plain(next.text)) && !isSentence(plain(next.text)) && !between(next.text)) {
        one.by = nameOf(next.text);
        i++;
      }
      const { quote, by } = one;
      if (!quote) this.tell("a quote with no words", block.at);
      else if (!by) this.tell(`the quote in line ${block.at} has no name; ask who said it or leave it out`, block.at);
      this.links(quote, block.at);
      quotes.push({ quote: plain(quote), by: plain(by), at: block.at });
    }
  }

  film(blocks) {
    const how = "write it as ![what it shows](film.mp4) or [title](https://...)";
    for (const block of blocks) {
      if (block.k === "rule") continue;
      const lines = block.rows ? block.rows : [block];
      if (block.k !== "image" && block.k !== "p" && !block.rows) {
        this.misplaced(block, this.head("film"));
        continue;
      }
      for (const line of lines) {
        const film = block.k === "image" ? this.picture(block, { needsWords: false }) : linkIn(line.text, line.at);
        const isTitled = film && film.caption && film.caption !== film.ref;
        if (!film) this.tell(`this line names no film; ${how}`, line.at);
        else if (this.press.film) this.tell(`a second film; one goes into a kit, as line ${this.press.film.at} has one`, line.at);
        else if (!isTitled && film.ref) this.tell(`the film has no words on what it shows; ${how}`, line.at);
        if (!film || this.press.film) continue;
        const link = /^https?:\/\//i.test(film.ref);
        if (link && linkFault(film.ref)) this.tell(`the address in this line ${linkFault(film.ref)}`, line.at);
        this.press.film = { ref: film.ref, link, caption: isTitled ? film.caption : "", credit: film.credit, at: film.at };
      }
    }
  }

  // Each line of a list, or of a paragraph that is written as one.
  lines(blocks, part, read) {
    for (const block of blocks) {
      if (block.rows) block.rows.forEach(read);
      else if (block.k === "p") block.lines.forEach((text, i) => read({ text, at: block.ats[i] }));
      else this.misplaced(block, this.head(part));
    }
  }

  coverage(blocks) {
    this.lines(blocks, "coverage", ({ text, at }) => {
      const { title, to, rest, links } = article(text);
      if (links > 1) this.tell("two links stand in this line; keep the one to the article", at);
      else this.links(text, at);
      if (!title || !rest) this.tell('an article is written as [Title](https://...), Outlet, day, or as "Title", Outlet, day', at);
      this.press.coverage.push({ title, to, rest, at });
    });
  }

  terms(blocks) {
    for (const block of blocks) {
      if (block.k === "p" || block.rows) this.press.terms.push(this.words(block));
      else this.misplaced(block, this.head("terms"));
    }
  }

  languages(blocks) {
    this.lines(blocks, "languages", ({ text, at }) => {
      const links = webLinks(inline(text));
      if (!links.length || links.some((link) => link.t === link.to))
        this.tell("a page in another language is written as [English](https://...)", at);
      this.links(text, at);
      for (const { t: title, to } of links) this.press.languages.push({ title: title.trim(), to, at });
    });
  }
}

// ─── lines into their parts ───────────────────────────────────────────────

const isTitle = (block) => block.k === "h" && block.n < 4;

// "### short: Rövid" is a short text in a language the tables lack.
const titleOf = (block) =>
  plain(block.text)
    .trim()
    .replace(/^(?:short|medium|long) ?: (?=\S)/i, "");

// A heading inside a text is a line of its own in heavier letters.
const asParagraph = (block) =>
  block.k === "h" ? { k: "p", text: block.text.includes("*") ? block.text : `**${block.text}**`, at: block.at } : block;

// "Price: 89 euros", "**Price:** 89 euros", "**Price** £24" and "Price - £24" as
// { label, value }, `label` plain and `value` as it is written, or null.
function labelled(text) {
  const mark = /^(?:\*\*|__)/.exec(text);
  const end = mark ? text.indexOf(mark[0], 2) : -1;
  if (end > 2) {
    const value = text
      .slice(end + 2)
      .replace(/^\s*[:：]/, "")
      .trim();
    const label = text.slice(2, end).trim();
    if (value || /[:：]$/.test(label) || /^\s*[:：]/.test(text.slice(end + 2)))
      return {
        label: plain(label)
          .replace(/\s*[:：]$/, "")
          .trim(),
        value,
      };
  }
  const colon = colonIn(text);
  if (colon >= 0) return { label: plain(text.slice(0, colon)).trim(), value: text.slice(colon + 1).trim() };
  const dash = / [-\u2013\u2014] /.exec(text.slice(0, 80));
  if (dash && wordCount(text.slice(0, dash.index)) < 5)
    return { label: plain(text.slice(0, dash.index)).trim(), value: text.slice(dash.index + 3).trim() };
  return null;
}
// The colon that parts a label from its value: not one of a time, a scale or an address.
function colonIn(text) {
  for (let at = 0; at < text.length; at++) {
    const isColon = text[at] === ":" || text[at] === "：";
    if (isColon && !text.startsWith("//", at + 1) && !(/\d/.test(text[at - 1] || "") && /\d/.test(text[at + 1] || ""))) return at;
    if (text.startsWith("](", at)) return -1;
  }
  return -1;
}

// The rows of a list as facts: what is set in below "Colors:" is its value, and a line at
// the left edge with a label of its own is a fact whose dash was forgotten.
function factRows(rows) {
  const out = [];
  for (const { text, at, deep, lines } of rows) {
    const last = out[out.length - 1];
    if (deep && last) {
      last.text += last.hasMore || !/[:：]\**$/.test(last.text) ? `, ${text}` : ` ${text}`;
      last.hasMore = true;
      continue;
    }
    const own = lines.findIndex((line, i) => i > 0 && line.flush && isShortLabel(line.text));
    if (own < 0) out.push({ text, at });
    else {
      out.push({
        text: lines
          .slice(0, own)
          .map((line) => line.text)
          .join(" "),
        at,
      });
      out.push(...factLines({ lines: lines.slice(own).map((line) => line.text), ats: lines.slice(own).map((line) => line.at) }));
    }
  }
  return out;
}
const isShortLabel = (text) => Boolean(labelled(text)) && wordCount(labelled(text).label) < 5;

// The lines of a paragraph as facts: one with a label begins one, one without goes on.
function factLines({ lines, ats }) {
  const out = [];
  lines.forEach((text, i) => {
    if (!i || isShortLabel(text)) out.push({ text, at: ats[i] });
    else out[out.length - 1].text += ` ${text}`;
  });
  return out;
}

// What stands between "](" and the last ")" as the file and its credit, which stands in
// quotes behind it. `after` is what stood behind the ")": with a credit there that holds
// brackets, the last ")" was the credit's.
const QUOTED = { '"': '"“”', "”": '“”„"', "“": "„“", "»": "«", "«": "»", "'": "'", "’": "‘", "」": "「", "』": "『" };
function fileAndCredit(inside, after) {
  let whole = inside.trim();
  let isBehind = false;
  if (after && Object.hasOwn(QUOTED, after[after.length - 1])) {
    const end = whole.search(/\)\s{0,8}["“„«'‘「]/);
    if (end >= 0) whole = `${whole.slice(0, end)} ${whole.slice(end + 1).trim()})${after}`;
    else whole = `${whole} ${after}`;
    isBehind = true;
  }
  const openings = QUOTED[whole[whole.length - 1]];
  if (openings) {
    for (let at = 1; at < whole.length - 1; at++) {
      const isStart = openings.includes(whole[at]) && (/\s/.test(whole[at - 1]) || whole[at - 1] === ">");
      if (isStart) return { ref: unangled(whole.slice(0, at)), credit: whole.slice(at + 1, -1).trim(), isOpen: false };
    }
  }
  const isOpen = isBehind || /(?:\.[a-z0-9]{2,5}>?\s+["“„«])|(?:["”»]$)/i.test(whole);
  return { ref: unangled(whole), credit: "", isOpen };
}
const unangled = (ref) => (/^\s*<.*>\s*$/.test(ref) ? ref.trim().slice(1, -1).trim() : ref.trim());

// Whether words are a credit by themselves, as they begin with its word: "Photo: Ada Lind".
function isCredit(text) {
  const { word, name } = text.length < 400 ? creditOf(plain(text).replace(/^\(|\)$/g, "")) : {};
  return Boolean(word && name);
}

// "Marit de Wolde, founder", "Marit de Wolde (founder)" or with a dash.
function nameAndRole(words) {
  const at = words.search(/\s*(?:[,，、،(|:：]|\s[-\u2013\u2014]\s)/);
  if (at < 0) return { name: words, role: "" };
  const role = words
    .slice(at)
    .replace(/^\s*[,，、،(|:：\-\u2013\u2014]\s*/, "")
    .trim();
  return { name: words.slice(0, at).trim(), role: words.slice(at).trim().startsWith("(") ? role.replace(/\)$/, "") : role };
}
// "Joost Hak, engineer: looks after the magnet".
function headAndWords(text) {
  const colon = colonIn(text);
  if (colon < 0) return { head: plain(text).trim(), rest: "" };
  const isBold = /^\*\*/.test(text) && text.startsWith("**", colon + 1);
  return { head: plain(isBold ? text.slice(2, colon) : text.slice(0, colon)).trim(), rest: text.slice(colon + (isBold ? 3 : 1)).trim() };
}

// All links of a line to a web address, also those in heavier words.
const webLinks = (pieces) =>
  pieces.flatMap((piece) => (piece.in ? webLinks(piece.in) : piece.k === "a" && !/^mailto:/i.test(piece.to) ? [piece] : []));
function linkIn(text, at) {
  const [link] = webLinks(inline(text));
  return link ? { ref: link.to, caption: link.t.trim(), credit: "", at } : null;
}

// A line of the coverage: the title is a link, or stands in quotes, or is what stands
// before the first comma, as "Radio Calder, morning show".
const EDGES = /^[\s,.:;|\u2013\u2014-]+|[\s,;:|\u2013\u2014-]+$/g;
function article(text) {
  const links = webLinks(inline(text));
  const words = plain(text).trim();
  if (links.length) {
    const [{ t: title, to }] = links;
    const at = words.indexOf(title);
    const rest = [words.slice(0, at), words.slice(at + title.length)].map((part) => part.replace(/["“”„«»]/g, "").replace(EDGES, ""));
    return { title: title === to ? "" : title.trim(), to, rest: rest.filter(Boolean).join(", "), links: links.length };
  }
  const marked = between(words);
  if (marked) return { title: marked.quote.replace(/,$/, ""), to: "", rest: marked.behind.replace(EDGES, ""), links: 0 };
  const comma = words.search(/[,，、،]/);
  return {
    title: comma < 0 ? words : words.slice(0, comma).trim(),
    to: "",
    rest: comma < 0 ? "" : words.slice(comma + 1).trim(),
    links: 0,
  };
}

// ─── the whole ────────────────────────────────────────────────────────────

const plainWords = (blocks) => blocks.flatMap((block) => (block.items || [block.text]).map(plain)).join("\n");

// The language whose table holds most of the headings, for the headings a hint names.
function languageOfHeadings(headings) {
  const words = headings.map((heading) => asHeading(heading));
  let best = { language: "en", count: 0 };
  for (const language of LANGUAGES) {
    const known = new Set(KEYS.flatMap((part) => PARTS[language][part].split(",").map(asHeading)));
    const count = words.filter((word) => known.has(word)).length;
    if (count > best.count) best = { language, count };
  }
  return best.language;
}

// The level each heading was meant to have. A press.md with no "##" at all has its parts
// a level lower, "### Facts"; and one that begins them with "#", as its name, one higher.
function levelled(blocks) {
  const headings = blocks.filter((block) => block.k === "h");
  const isLow = !headings.some(({ n }) => n === 2) && headings.some(({ n }) => n > 2);
  const [name] = headings.filter(({ n }) => n === 1);
  return blocks.map((block) => {
    if (block.k !== "h" || block === name) return block;
    if (block.n === 1 && Object.keys(partOf(plain(block.text))).length) return { ...block, n: 2 };
    return isLow && block.n > 2 ? { ...block, n: block.n - 1 } : block;
  });
}

// A line that is a part's word in heavier letters alone, "**Pictures**".
const isBoldHead = (block) =>
  block.k === "p" && block.lines.length === 1 && /^\*\*[^*]+\*\*:?$/.test(block.text) && Boolean(partOf(plain(block.text)).part);

// press.md as { press, faults, notes, needs }. `needs` is the fault that stands where no
// release was given either: a kit has facts, pictures, texts or a release.
function readPress(text, { file }) {
  const read = readBlocks(text, { file });
  const blocks = levelled(read.blocks);
  const headings = blocks.filter((block) => block.k === "h" && block.n === 2);
  const reader = new Reader(
    file,
    headings.map((block) => plain(block.text)),
  );
  const { press } = reader;
  reader.faults.push(...read.faults);
  press.aside = heldAside(read.aside);
  press.headings = headings.map((block) => plain(block.text).replace(/\s*[:：]$/, ""));

  const starts = blocks.flatMap((block, i) => (headings.includes(block) ? [i] : []));
  reader.intro(blocks.slice(0, starts[0] ?? blocks.length));
  starts.forEach((from, i) => {
    const block = blocks[from];
    const about = partOf(plain(block.text));
    const part = reader.begins(block.text, about, block.at);
    const under = blocks.slice(from + 1, starts[i + 1] ?? blocks.length);
    for (const one of under)
      if (one.k === "h" && one.n === 1) reader.tell('a second name; "# " stands once at the top, a part begins with "## "', one.at);
    if (!part) return;
    const inside = [];
    for (const one of under) {
      if (one.k === "h" && one.n === 1) continue;
      if (!["texts", "terms", "people"].includes(part) && isBoldHead(one))
        reader.tell(`this line looks like a heading; write it as "## ${short(plain(one.text), 60)}"`, one.at);
      else if (one.k !== "rule") inside.push(one);
    }
    if (!inside.length && !about.title) return reader.leaveOut(part, block);
    const own = part === "texts" && about.title ? { title: plain(block.text).trim(), blocks: [], words: "", at: block.at } : null;
    reader[part](inside, own, block.at);
  });
  const byFile = ({ ref }) => ref.normalize("NFC").replace(/^(?:\.\/)+/, "");
  reader.once("pictures", byFile, ({ ref }) => short(ref, 80));
  reader.once("logos", byFile, ({ ref }) => short(ref, 80));
  reader.once("people", ({ name }) => fold(name), ({ name }) => named(name));
  reader.once("texts", ({ title }) => fold(title), ({ title }) => `the text ${named(title)}`);
  for (const [part, what] of Object.entries({
    facts: "facts",
    pictures: "pictures",
    logos: "logos",
    texts: "texts",
    people: "people",
    quotes: "quotes",
    coverage: "articles",
    languages: "languages",
  }))
    reader.tooMany(part, what);
  const { facts, pictures, texts } = press;
  press.words = [
    press.line,
    ...facts.flatMap(({ label, value }) => [label, plain(value)]),
    ...pictures.map(({ caption }) => caption),
    ...texts.map((one) => one.words),
  ]
    .filter(Boolean)
    .join("\n");
  // A heading that was not known can well be one of them.
  const isEmpty = !reader.missed && !["facts", "pictures", "texts"].some((part) => press.order.includes(part));
  const heads = ["facts", "pictures", "texts"].map((part) => reader.head(part));
  const missing = `nothing to give to a writer yet; add ${list(heads, "or")}, or give a release`;
  return {
    press,
    faults: byLine(reader.faults),
    notes: [...read.notes, ...reader.notes],
    needs: isEmpty ? fault(missing, { file, line: null }) : null,
  };
}

const byLine = (faults) =>
  faults
    .map((one, i) => ({ one, i }))
    .sort((a, b) => (a.one.line || 0) - (b.one.line || 0) || a.i - b.i)
    .map(({ one }) => one);

// ─── the words that go out ────────────────────────────────────────────────

// Every line of words that goes out, plain, and where it stands as an answer says it:
// [{ what, file, at, text }], with `holds` on the headings, the texts and the terms of press.md:
// an embargo written there is meant as one in the words of a release is. `names` is
// { press, release }, as the answer calls them.
function wordsOf(press, release, names) {
  const out = [];
  const add = (what, at, text, more) => {
    if (text) out.push({ what, file: names.press, at, text, ...more });
  };
  const holds = { holds: true };
  const blocksOf = (what, blocks, more) => {
    for (const block of blocks) {
      if (block.items) block.items.forEach((item, i) => add(what, block.ats ? block.ats[i] : block.at, plain(item), more));
      else add(what, block.at, plain(block.text), more);
    }
  };
  const captioned = (what, all) => {
    for (const { ref, caption, credit, at } of all) {
      const file = short(ref, 80);
      add(`${what} ${file}`, at, caption);
      add(`the credit of ${file}`, at, credit);
    }
  };
  add("the name", press.nameAt, press.name, holds);
  add("the sentence", press.lineAt, press.line, holds);
  for (const { name, role, mail, phone, when, at } of press.contacts)
    add("the press contact", at, [name, role, mail, phone, when].filter(Boolean).join(", "));
  blocksOf("the press contact", press.contactWords);
  for (const { label, value, at } of press.facts) add(`the fact ${named(label)}`, at, `${label}: ${plain(value)}`);
  captioned("the caption of", press.pictures);
  captioned("the words of the logo", press.logos);
  for (const { title, blocks, at } of press.texts) {
    const what = title ? `the text ${named(title, 80)}` : "the text";
    add(what, at, title, holds);
    blocksOf(what, blocks, holds);
  }
  for (const { name, role, blocks, portrait, at } of press.people) {
    const what = `the words on ${short(name, 60)}`;
    add(what, at, role ? `${name}, ${role}` : name, holds);
    blocksOf(what, blocks);
    if (portrait) captioned("the caption of", [portrait]);
  }
  for (const { quote, by, at } of press.quotes) {
    add(`the quote of ${short(by, 60)}`, at, quote);
    add(`the quote of ${short(by, 60)}`, at, by);
  }
  if (press.film) {
    add("the film", press.film.at, press.film.caption);
    add("the credit of the film", press.film.at, press.film.credit);
  }
  for (const { title, rest, at } of press.coverage) add("the coverage", at, rest ? `${title}, ${rest}` : title);
  blocksOf("the terms", press.terms, holds);
  for (const { title, at } of press.languages) add("the other languages", at, title);
  if (release) releaseWords(release, (at, text) => add("the release", at, text, { file: names.release }));
  return out;
}
function releaseWords({ when, head, headAt, sub, blocks }, add) {
  for (const { text, at } of when) add(at, text);
  add(headAt, head);
  add(headAt, sub);
  for (const { text, items, ats, quote, by, at } of blocks) {
    if (items) items.forEach((item, i) => add(ats ? ats[i] : at, plain(item)));
    else if (quote) [quote, by].forEach((words) => add(at, words));
    else add(at, plain(text));
  }
}

module.exports = { readPress, wordsOf, releaseWords, byLine };
