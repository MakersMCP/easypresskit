"use strict";

// For the tests of the time that reading takes: signs a text can be made of, and the texts
// of a list that take too long.

const { overMs } = require("./helpers");

const MOST_MS = 1500;
const LENGTH = 100_000;
// Each an odd number of times, as an even one closes each mark it opens. Letters, a digit,
// spaces, line breaks, every sign Markdown and a contact are read by, one of each script
// the kit has words in, and two that no screen shows.
const SIGNS = [
  ..."aA1 \n\t\r*_#>-+.,:;/|\\()[]<>\"'`~=!&%@©$€?^{}\u00a0\u200bäıИ日ーعا、。：",
  "](",
  "![",
  "![)\n",
  "<!--",
  "-->",
  "](a.jpg",
  "- ",
  "> ",
  "**",
  "**!",
  "# ",
  "%%",
  "://",
];

const slowest = (texts, read) =>
  texts
    .map(([name, text]) => ({ name, ms: Math.round(overMs(MOST_MS, () => read(text))) }))
    .filter(({ ms }) => ms > 0);

module.exports = { SIGNS, LENGTH, slowest };
