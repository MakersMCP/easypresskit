"use strict";

// The reader and the rules on words made to hold them: each hostile text in less than 200
// ms, and 5 MB of one within the time its thread has. Earlier patterns took 10 to 20 s for
// one word of 100,000 letters.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, asSlow, overMs } = require("./helpers");
const { judgeWords, linksOf, homeLink } = require(path.join(LIB, "rules"));
const { readPage } = require(path.join(LIB, "readpage"));
const { readInThread, TIME } = require(path.join(LIB, "worker"));

const NOW = Date.UTC(2026, 11, 24);
// In milliseconds, and more on a slower computer (helpers.js). What grows with the square of a
// text takes many seconds on any.
const MOST = 400;
const LONG = 200_000;
const fill = (unit, n = LONG) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
const over = (work) => overMs(MOST, work);

const WORDS = [
  "a", "a.", "1.", "1", "a at ", "@", "a@", "a@a.", "release ", "price ", " ", "17 ", "march ", "1 euro ", "$1 ", "price 1 ",
  "at dot ", "[at] ",
  "[at]a", "photo ", "photo: ", "photo: 1 ", "press release 1 ", "release 1 ", "release 1.", "2024 ", "2024 - ", "credits photo ", "/",
  "\u0301",
  "March 3 ", "3.3.2027 ", "\u4fa1\u683c", "logo ", "-", "- ", "€", "€ ", "1,- ", "a dot ",
];

test("no line of words holds the rules, whatever it repeats", () => {
  // Once, so that the names of the months are made.
  judgeWords({ lines: ["3 March 2027"], links: [], cf: false }, { now: NOW });
  const rows = [];
  for (const unit of WORDS) {
    for (const lines of [[fill(unit)], [`x@${fill(unit)}`], Array.from({ length: LONG / 20 }, () => fill(unit, 19))]) {
      const time = over(() => judgeWords({ lines, links: [], cf: false }, { now: NOW }));
      if (time) rows.push(`${JSON.stringify(unit)}, ${lines.length} lines: ${Math.round(time)} ms`);
    }
  }
  assert.deepEqual(rows, []);
});

const TAGS = [
  "<a ", "<a", "<", "</", "<!--", "<!-- -->", "<!", "<title>", "<TITLE", "<script>", "<script", "<script><!--", "<!--<script>",
  "</script>", "<style>",
  "<svg>", "<svg/>", "<svg><title>", "<svg><script>", "<noscript>", "<select>", "<textarea>", "<template><svg>", "<pre>\n", "&", "&#",
  "&a", "&#x1", "&copy",
  "<p>", "<li>", "<td>", "<span>a</span>", "<a href=a>", "<a href=\"", "<a href='a' href='a' ", "<a href=a>a</a>",
  "<img srcset='a 1w,'>", "a=\"", "/home/a/",
  "file:///a ", "C:\\Users\\", "<base href=a>", "<video><source src=a>", "</p>", "<b></b>", "<iframe>", "<a =a ", "<a / / ", "</a x",
];

test("no HTML holds the reader, whatever it repeats and whatever never closes", () => {
  const rows = [];
  for (const unit of TAGS) {
    for (const html of [fill(unit), `<a href="${fill(unit)}">x</a>`, `<title>${fill(unit)}`, `<img srcset="${fill(unit)}">`]) {
      const time = over(() => readPage(html, "https://lanternfish.example/"));
      if (time) rows.push(`${JSON.stringify(unit)} in ${JSON.stringify(html.slice(0, 12))}: ${Math.round(time)} ms`);
    }
  }
  assert.deepEqual(rows, []);
});

test("no style sheet holds the reader, whatever it repeats and whatever never closes", () => {
  const rows = [];
  const page = `${'<div class="a b c" id="d">'.repeat(200)}<input type=password>`;
  const units = ["{", "}", "/*", '"', "'", ";", ".a", ".a,", ".a{", ".a{display:none}", "@media{", ".a{display:", "\\", "display:none", " ", "a{b{"];
  for (const unit of units) {
    for (const css of [fill(unit), `.a{${fill(unit)}`]) {
      const time = over(() => readPage(page, "https://lanternfish.example/", { sheets: [{ text: css, media: "" }] }));
      if (time) rows.push(`${JSON.stringify(unit)} in ${JSON.stringify(css.slice(0, 12))}: ${Math.round(time)} ms`);
    }
  }
  assert.deepEqual(rows, []);
});

test("20,000 links are told apart in time", () => {
  const html = Array.from({ length: 20_000 }, (_, n) => `<a href="/${n}/${"press-".repeat(10)}">logo ${n}</a>`).join("");
  const page = readPage(html, "https://lanternfish.example/");
  const time = over(() => [linksOf(page, [], "https://lanternfish.example/"), homeLink(page, "https://lanternfish.example/")]);
  assert.equal(time, 0, `${time} ms`);
});

test("5 MB of one thing are read within the time of the thread", { timeout: 180_000 }, async () => {
  const rows = [];
  for (const unit of ["a", "a.", "<a ", "a@a.", "<b></b>", "release 1 ", "3 March 2027 ", "<a href=a>a</a>", "<p>price 1</p>"]) {
    const began = performance.now();
    await readInThread("rules.js", "readAndJudge", [fill(unit, 5_000_000), "https://lanternfish.example/",
      { now: NOW }], { time: asSlow(TIME) }).catch((err) => {
      rows.push(`${unit}: ${err.message}`);
    });
    if (process.env.TIMES) console.log(JSON.stringify(unit), Math.round(performance.now() - began), "ms");
  }
  assert.deepEqual(rows, []);
});
