"use strict";

// lib/markdown.js: Markdown as people write it, read into blocks. Each case has the sign
// that says the thing and one that only looks like it.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { readBlocks } = require(path.join(LIB, "markdown"));

const read = (text) => readBlocks(text, { file: "press.md" });
// The blocks in short: "h2 Facts", "p One / Two", "ul A | B", "quote ...", "image ...".
function shorts(text) {
  return read(text).blocks.map((one) => {
    if (one.k === "h") return `h${one.n} ${one.text}`;
    if (one.k === "p") return `p ${one.lines.join(" / ")}`;
    if (one.k === "ul" || one.k === "ol") return `${one.k} ${one.items.join(" | ")}`;
    if (one.k === "quote") return `quote ${one.lines.join(" / ")}`;
    if (one.k === "image") return `image ${one.caption} (${one.inside})${one.after && ` ${one.after}`}`;
    return one.k;
  });
}
const words = ({ faults, notes }) => [
  ...faults.map((one) => `! ${one.line}: ${one.words}`),
  ...notes.map((one) => `${one.line}: ${one.words}`),
];

test("headings are lines with one to six signs, or underlined, and others are words", () => {
  assert.deepEqual(shorts("# One\n## Two ##\n###### Six\n####### Seven\n#Tag"), ["h1 One", "h2 Two", "h6 Six", "p ####### Seven / #Tag"]);
  assert.deepEqual(shorts("#Name\n##Facts\n#"), ["h1 Name", "h2 Facts", "p #"]);
  assert.deepEqual(shorts("One\n===\n\nTwo\n---"), ["h1 One", "h2 Two"]);
  // Three dashes under a sentence part two paragraphs, as long as the word is no part's.
  assert.deepEqual(shorts("Facts\n---\nIt opens.\n---"), ["h2 Facts", "p It opens.", "rule"]);
});

test("lines under each other are one paragraph, an empty one parts them, a line with nothing but spaces too", () => {
  assert.deepEqual(shorts("One\ntwo\n\nThree\n \t\nFour"), ["p One / two", "p Three", "p Four"]);
  assert.deepEqual(
    read("a\n\n\nb\nc").blocks.map(({ at, ats }) => [at, ats]),
    [
      [1, [1]],
      [4, [4, 5]],
    ],
  );
});

test("line ends of every kind count as one, so that each block keeps its line", () => {
  for (const end of ["\n", "\r\n", "\r"])
    assert.deepEqual(
      read(["# A", "", "b", "## C"].join(end)).blocks.map(({ at }) => at),
      [1, 3, 4],
      JSON.stringify(end),
    );
});

test("lists by -, *, + and numbers, one under another, an indented line going on with its item", () => {
  assert.deepEqual(shorts("- a\n* b\n+ c"), ["ul a | b | c"]);
  assert.deepEqual(shorts("1. a\n2) b\n   goes on"), ["ol a | b goes on"]);
  assert.deepEqual(shorts("- a\n\n- b"), ["ul a | b"]);
  assert.deepEqual(shorts("1. a"), ["p 1. a"]);
  assert.deepEqual(shorts("1.5 m\n+49 30 555\n2027. A year"), ["p 1.5 m / +49 30 555 / 2027. A year"]);
  const [{ rows }] = read("- a\n  - b\n    c").blocks;
  assert.deepEqual(
    rows.map(({ text, deep, at }) => [text, deep, at]),
    [
      ["a", false, 1],
      ["b c", true, 2],
    ],
  );
});

test("quotes, pictures, rules and tables are what their signs say", () => {
  assert.deepEqual(shorts("> One\n> two\n>\n> Three"), ["quote One / two /  / Three"]);
  assert.deepEqual(shorts('![A light](a b.jpg "Photo: Ada (the one)") at dusk'), [
    'image A light (a b.jpg "Photo: Ada (the one)") at dusk',
  ]);
  assert.deepEqual(shorts("***\n- - -\n___"), ["rule", "rule", "rule"]);
  assert.deepEqual(shorts("| a | b |\n|---|---|\n| c | d |"), ["table"]);
  assert.deepEqual(shorts("a | b is one of two"), ["p a | b is one of two"]);
});

test("remarks and HTML go out and are said once with their count, and the line numbers stay", () => {
  const found = read("<!-- a\nb -->\nOne<br>two <b>bold</b>\n<div>Three</div> 3 < 4 > 2 and <me@tidewell.example>");
  assert.deepEqual(
    found.blocks.map(({ at, text }) => [at, text]),
    [[3, "One two bold Three 3 < 4 > 2 and <me@tidewell.example>"]],
  );
  assert.deepEqual(found.faults, []);
  assert.deepEqual(words(found), [
    "null: 1 remark in press.md was left out.",
    "null: HTML was taken out of press.md, and its words stayed.",
  ]);
});

test("a script goes with all that stands in it, and one without an end is refused", () => {
  assert.deepEqual(shorts("One <script>alert('two')</script> three"), ["p One three"]);
  assert.match(words(read("One\n<style> p { color: red }\nTwo")).join("\n"), /^! 2: /);
  assert.match(words(read("One\n<!-- two\nThree")).join("\n"), /^! 2: /);
});

test("what goes out unseen is given to whoever asks: each remark and what stands in a script, with its line", () => {
  const { aside } = read("# A\n<!-- one\ntwo -->\n\n%% three %%\n\n[//]: # (four)\n\n<template>five</template>\n");
  assert.deepEqual(aside, [
    { where: "a remark", text: "<!-- one\ntwo -->", at: 2 },
    { where: "a remark", text: "%% three %%", at: 5 },
    { where: "a remark", text: "[//]: # (four)", at: 7 },
    { where: "a part of HTML that shows nothing", text: "five</template>", at: 9 },
  ]);
});

test("characters no screen shows go out, and what holds letters together in a script stays", () => {
  assert.deepEqual(shorts("Lantern\u200bfish\u2060 One\ufeff"), ["p Lanternfish One"]);
  assert.deepEqual(shorts("می\u200cخواهم"), ["p می\u200cخواهم"]);
});

test("the settings another tool wrote on top are left out and given to whoever asks, three dashes elsewhere are a rule", () => {
  const { blocks, aside, notes } = read("---\ntitle: One\nembargo: soon\n---\n# A");
  const where = "the settings at the top";
  const atTop = [{ where, text: "title: One", at: 2 }, { where, text: "embargo: soon", at: 3 }];
  assert.deepEqual([blocks.map(({ k, at }) => [k, at]), notes.length, aside], [[["h", 5]], 1, atTop]);
  assert.deepEqual(read("# A\n\n---\nb\n---").aside, []);
});

test("the settings end at their own dashes, and a text that begins with a rule and has a heading is none", () => {
  const { aside, blocks } = read("---\ntitle: One\n---\n\nTwo\n\n---");
  assert.deepEqual(
    [aside.map(({ text }) => text), blocks.map(({ k, at }) => [k, at])],
    [
      ["title: One"],
      [
        ["p", 5],
        ["rule", 7],
      ],
    ],
  );
  assert.deepEqual(shorts("---\n# One\nPrice: 9\n---"), ["rule", "h1 One", "p Price: 9", "rule"]);
});

test("a whole text between two fences is read, words between fences inside a text are words", () => {
  assert.deepEqual(shorts("```\n## Facts\n```"), ["h2 Facts"]);
  assert.deepEqual(shorts("```\n## Facts\n```\nMore"), ["p ## Facts", "p More"]);
});

test("a name of a file between signs that look like HTML is no HTML, in a picture's line alone", () => {
  assert.deepEqual(shorts("![A light](a<b>.jpg)"), ["image A light (a<b>.jpg)"]);
  assert.deepEqual(shorts("![A <b>light</b>](a.jpg)"), ["image A light (a.jpg)"]);
  assert.deepEqual(shorts("[A light](a<b>.jpg)"), ["p [A light](a.jpg)"]);
  assert.deepEqual(shorts("[A light]( <a>)"), ["p [A light]( <a>)"]);
});

test("a table without a line at its left is one, and one style is refused once", () => {
  assert.deepEqual(shorts("a | b\n--- | ---\nc | d"), ["table"]);
  assert.deepEqual(shorts("One\ntwo | three\n--- | ---"), ["p One", "table"]);
  assert.equal(read("<style>\n<style>\nOne").faults.length, 1);
});

test("an empty text and one of signs alone are no blocks and no fall", () => {
  for (const text of ["", "\n\n", " ", "\ufeff", "\u200b"]) assert.deepEqual(read(text).blocks, []);
  for (const text of ["[", "](", "![", "![](", "<", "<!--", "&", "\\", "`", "```", ">", "-", "|", "\u0000", "\ud800"])
    assert.doesNotThrow(() => read(text), JSON.stringify(text));
});
