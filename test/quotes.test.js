"use strict";

// lib/quotes.js by itself, and the headline of a release: what is a name and what is a
// sentence, with the case beside each that only looks like it.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { quoteIn, nameOf, nameBefore, between } = require(path.join(LIB, "quotes"));
const { readPress } = require(path.join(LIB, "pressmd"));
const { readRelease } = require(path.join(LIB, "releasemd"));

const says = (...lines) => Object.values(quoteIn(lines)).join(" | ");
const SCREW = "The first thing we drew was the screw.";
const MARIT = "Marit de Wolde, founder";

test("a speaker behind a dash, in brackets, after says and as a last sentence with a comma, all in one line", () => {
  assert.equal(says(`${SCREW} - ${MARIT}`), `${SCREW} | ${MARIT}`);
  assert.equal(says(`${SCREW} \u2014 ${MARIT}`), `${SCREW} | ${MARIT}`);
  assert.equal(says(`${SCREW} (${MARIT})`), `${SCREW} | ${MARIT}`);
  assert.equal(says(`It opens with one screw, says ${MARIT}`), `It opens with one screw | ${MARIT}`);
  assert.equal(says(`${SCREW} ${MARIT}`), `${SCREW} | ${MARIT}`);
});

test("what only looks like a speaker is part of the quote", () => {
  for (const line of [
    "We drew the screw - and then the body",
    "We drew it first - It was the screw.",
    "We drew the screw. Later, the body",
    "It opens, closes, and that is all",
    "Marit de Wolde, founder",
    "It has one screw (which anybody can open with the coin that they have in a pocket or a bag, or at home)",
    `He says it opens. ${"The body, the lens, the clip and the battery come out one by one, and each has a number. ".repeat(3)}`.trim(),
  ])
    assert.equal(says(line), `${line} | `, line);
});

test("marks around a quote go, and what stands behind them is the speaker, if it is short", () => {
  for (const [open, close] of ["“”", "„“", "«»", "»«", "‘’", '""', "「」", "‚‘"])
    assert.equal(says(`${open}It opens${close} ${MARIT}`), `It opens | ${MARIT}`, open);
  assert.equal(says('"It opens."'), "It opens. | ");
  assert.equal(says('"It opens".'), "It opens | ");
  assert.equal(says('"It opens," says Ada Lind.'), "It opens | Ada Lind");
  // Marks that close before a word are of that word alone.
  assert.equal(says('"It" is one screw and "all" of it opens'), '"It" is one screw and "all" of it opens | ');
  assert.equal(says('"Repairable" is the word we use.'), '"Repairable" is the word we use. | ');
  assert.equal(between("It opens"), null);
  assert.equal(between('"It opens'), null);
});

test("a speaker in a line of its own, before an empty line or after the quote, up to twelve words", () => {
  assert.equal(says(SCREW, MARIT), `${SCREW} | ${MARIT}`);
  assert.equal(says("", "It opens.", "It closes.", "", MARIT, ""), `It opens. It closes. | ${MARIT}`);
  assert.equal(says("It opens.", "", "Ada Lind,", "founder"), "It opens. | Ada Lind, founder");
  const twelve = "one two three four five six seven eight nine ten eleven twelve";
  assert.equal(says("It opens.", twelve), `It opens. | ${twelve}`);
  assert.equal(says("It opens.", `${twelve} thirteen`), `It opens. ${twelve} thirteen | `);
  // The last line closes the marks that the first one opened.
  assert.equal(says('"It opens', 'and closes"'), "It opens and closes | ");
  assert.equal(says(""), " | ");
  assert.equal(says(), " | ");
});

test("a last line that is one more sentence is no speaker, and an ending of a name's own is", () => {
  for (const last of ["Then the body.", "It worked!", "Who knew?", "And then...", "“It opens”", '"It opens"', "「開く」", "本日発売です。"])
    assert.equal(quoteIn([SCREW, last]).by, "", last);
  for (const last of ["Marit de Wolde Jr.", "Ada Lind, Halka Inc.", "Marit de Wolde"])
    assert.equal(says(SCREW, last), `${SCREW} | ${last}`);
  const { press, faults } = readPress(`# Lanternfish\nA light.\n\n## Quotes\n> ${SCREW}\n\nThen the body.\n`, { file: "press.md" });
  assert.equal(press.quotes[0].by, "");
  assert.match(faults[0].words, /^the quote in line 5 has no name; ask who said it or leave it out$/);
});

test("a speaker before the quote and a colon", () => {
  assert.equal(says(`${MARIT}: "It opens"`), `It opens | ${MARIT}`);
  assert.equal(says(`Ada Lind says: "It opens"`), "It opens | Ada Lind");
  assert.equal(nameBefore("Ada Lind says:"), "Ada Lind");
  assert.equal(nameBefore("Ada Lind"), "");
  assert.equal(nameBefore("one two three four five six seven eight nine ten eleven twelve thirteen:"), "");
});

test("a name loses its dash, its brackets, the word for says and the stop of a sentence, but not its own", () => {
  const names = {
    "- Ada Lind": "Ada Lind",
    "(Ada Lind)": "Ada Lind",
    ", said Ada Lind.": "Ada Lind",
    "**Ada Lind**, founder.": "Ada Lind, founder",
    "Ada Lind, Halka Inc.": "Ada Lind, Halka Inc.",
  };
  for (const [text, name] of Object.entries(names)) assert.equal(nameOf(text), name, text);
});

// ─── the headline of a release ────────────────────────────────────────────

test("the headline is the first heading that is no line of its own kind, and the lines above it are kept", () => {
  const read = (text) => {
    const { release, faults } = readRelease(text, { file: "release.md" });
    return [release.when.map((one) => one.text), release.head, release.sub, release.blocks.length, faults.map((one) => one.line)];
  };
  assert.deepEqual(read("PRESS RELEASE\n\n# It opens\n\nUtrecht."), [["PRESS RELEASE"], "It opens", "", 1, []]);
  assert.deepEqual(read("# PRESS RELEASE\n\n## It opens\n\nUtrecht."), [["PRESS RELEASE"], "It opens", "", 1, []]);
  assert.deepEqual(read("- For immediate release\n- 3 March 2027\n\n# It opens\n\nUtrecht."), [
    ["For immediate release", "3 March 2027"],
    "It opens",
    "",
    1,
    [],
  ]);
  assert.deepEqual(read("# Trade embargo ends, Lanternfish sells again\n\nUtrecht."), [
    [],
    "Trade embargo ends, Lanternfish sells again",
    "",
    1,
    [],
  ]);
  assert.deepEqual(read("# It opens\n\n**With one screw**\n\nUtrecht.\n\n---\n\n## About\n\nWords."), [
    [],
    "It opens",
    "With one screw",
    3,
    [],
  ]);
  // Behind a paragraph "##" is a heading of the text, and nothing is the headline.
  assert.deepEqual(read("Utrecht. It opens.\n\n## About\n\nWords.")[4], [1]);
  assert.deepEqual(read("# It opens\n\n>\n\nUtrecht."), [[], "It opens", "", 1, []]);
});
