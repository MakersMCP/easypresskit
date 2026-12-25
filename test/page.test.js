"use strict";

// lib/verify.js and what it runs in a page: the page of a kit has no fault at any width, and
// one broken in each way a page can be is found, by its width where it is one of a width.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { NAMES, lookOf, besideOf } = require("./firms");
const { studio } = require(path.join(LIB, "chrome"));
const { pageOf, cssOf } = require(path.join(LIB, "look"));
const { releasePage } = require(path.join(LIB, "letter"));
const { checkPage, unnamed, wordsOn, wordsIn } = require(path.join(LIB, "verify"));

const chrome = { skip: WITHOUT_CHROME, timeout: 60_000 };
let browser;
test.before(async () => {
  if (!WITHOUT_CHROME) browser = await studio();
});
test.after(() => browser && browser.close());

const EMPTY = { bytes: Buffer.alloc(0), mime: "application/octet-stream" };
function filesOf(k) {
  const known = Object.values(k.files).filter(Boolean).map((name) => [name, EMPTY]);
  const png = k.logos.map((logo) => [`logos/${logo.png.file}`, EMPTY]);
  const css = { bytes: Buffer.from(cssOf(k)), mime: "text/css" };
  return { ...Object.fromEntries([...known, ...png]), "index.html": EMPTY, ...besideOf(k), "press.css": css };
}
const lineOf = ({ embargo }) => (embargo ? embargo.line : "");

for (const name of NAMES) {
  test(`the pages of ${name} have no fault, and lead to every file beside them`, chrome, async () => {
    const k = lookOf(name);
    const files = filesOf(k);
    const page = await checkPage(browser, { html: pageOf(k), files, words: wordsOn(k), line: lineOf(k) });
    assert.deepEqual(page.faults, []);
    const links = [...page.links];
    if (k.release) {
      const words = { once: wordsIn(k.release), credits: [] };
      const release = await checkPage(browser, { html: releasePage(k), files, words, line: lineOf(k) });
      assert.deepEqual(release.faults, []);
      links.push(...release.links);
    }
    assert.deepEqual(unnamed(Object.keys(files), links, cssOf(k)), []);
  });
}

// ─── broken, one way at a time ────────────────────────────────────────────

const PRICE = "<th scope=\"row\">Price</th>";
// [what is broken, how the page or its look is changed, what has to be found]
const BROKEN = [
  ["wider than a phone", { css: ".lead,.said{width:900px}" }, /at 360 px it scrolls sideways/],
  ["a picture that does not show", { files: (files) => {
    const [name] = Object.keys(files).filter((file) => file.startsWith("pictures/web/"));
    return { ...files, [name]: { bytes: Buffer.from("no picture"), mime: "image/webp" } };
  } }, /a picture does not show: pictures\/web\//],
  ["words behind an edge", { css: ".facts th{overflow:hidden;white-space:nowrap;max-width:20px;display:block}" },
    /px words lie under something/],
  ["words out of the window", { css: "h1{transform:translateX(-60px)}" }, /words are cut|stands outside the page/],
  ["a logo out of the window", { css: ".logo img{margin-left:-90px}" }, /a img stands outside the page/],
  ["something over the words", {
    css: ".over{position:fixed;inset:0 0 50% 0;background:#fff}",
    html: (html) => html.replace("</body>", '<div class="over"></div></body>'),
  },
    /words lie under something/],
  ["two columns that touch",
    { css: ".facts tr{display:flex}.facts th,.facts td{padding:0!important;width:auto!important;flex:none}" },
    /touches/],
  ["a value broken inside a word", { css: ".tables th{width:97%!important}" }, /px "\w+" is broken beside "/],
  ["words too pale", { css: ".soft{color:#b9b9b9!important}" }, /words have a contrast of 1\.\d+ alone/],
  ["large words too pale", { css: "h1{color:#a0a0a0!important}" }, /words have a contrast of 2\.\d+ alone/],
  ["a fact left out", { html: (html) => html.replace(PRICE, "<th></th>") }, /it lacks the words "Price"/],
  ["a caption twice", { html: (html) => html.replace(/<figcaption>[^]*?<\/figcaption>/, "$&$&") }, /stand there 2 times/],
  ["a link to a file that is not there", { html: (html) => html.replace(/href="pictures\/[^"]+"/, 'href="pictures/none.jpg"') },
    /it leads to pictures\/none\.jpg, which is not there/],
  ["a link to no part of the page", { html: (html) => html.replace('id="facts"', 'id="figures"') },
    /it leads to #facts, which is not there/],
];
for (const [what, { css = "", html = (page) => page, files = (all) => all }, found] of BROKEN) {
  test(`${what} is found`, chrome, async () => {
    const k = lookOf("lanternfish");
    const beside = files(filesOf(k));
    beside["press.css"] = { bytes: Buffer.from(`${cssOf(k)}\n${css}`), mime: "text/css" };
    const { faults } = await checkPage(browser, { html: html(pageOf(k)), files: beside, words: wordsOn(k) });
    assert.match(faults.join("\n"), found);
  });
}

test("a label of one long word leaves its value whole at every width, beside others and alone", chrome, async () => {
  const k = lookOf("lanternfish");
  const labels = ["Straßenverkehrszulassungsordnungen", "Fahrradbeleuchtungsinstandsetzungswerkstatt",
    "Rindfleischetikettierungsüberwachungsaufgabenübertragung",
    // Made up of wide letters, which a count of letters alone takes for narrower than they are.
    "Mammutmammutmammutmammu", "\u0429".repeat(18)];
  for (const label of labels) {
    for (const others of [k.press.facts, k.press.facts.slice(0, 2)]) {
      const facts = [{ label, value: "89 Euro", line: 1 }, ...others];
      const one = { ...k, press: { ...k.press, facts } };
      const { faults } = await checkPage(browser, { html: pageOf(one), files: filesOf(one), words: wordsOn(one) });
      assert.deepEqual(faults, [], label);
    }
  }
});

// The tables of facts as they are drawn: where the values begin, and the widths of the labels.
const TABLES = `(() => {
  const all = document.querySelector(".tables");
  const each = (cells, of) => [...new Set([...all.querySelectorAll(cells)].map((one) => Math.round(of(one.getBoundingClientRect()))))];
  return { tables: all.children.length, starts: each("td", ({ left }) => left), widths: each("th", ({ width }) => width),
    whole: Math.round(all.getBoundingClientRect().width) };
})()`;

test("two tables one above the other begin their values at one line, and a label above its value has the whole width", chrome, async () => {
  const k = lookOf("lanternfish");
  const others = Array.from({ length: 11 }, (_, at) => ({ label: `Teil ${at}`, value: "ja", line: 1 }));
  const facts = [{ label: "Kraftfahrzeughaftpflichtversicherungspolice", value: "89 Euro", line: 1 }, ...others];
  const one = { ...k, press: { ...k.press, facts } };
  const drawn = async (width) => {
    const page = await browser.openPage(pageOf(one), { width, height: 900, files: filesOf(one) });
    const tables = await page.evaluate(TABLES);
    await page.close();
    return tables;
  };
  const beside = await drawn(700);
  assert.deepEqual([beside.tables, beside.starts.length], [2, 1], JSON.stringify(beside));
  const above = await drawn(360);
  assert.deepEqual(above.widths, [above.whole], JSON.stringify(above));
});

test("a logo is moved by the empty border inside its file, past the edge of the page too, and that is no fault", chrome, async () => {
  for (const name of ["lanternfish", "qandil"]) {
    const k = lookOf(name);
    // The Arabic sample has no logo of its own.
    const logos = lookOf("lanternfish").logos.map((logo) => ({ ...logo, ground: k.theme.ground, left: 0.3, right: 0.3 }));
    const one = { ...k, logos };
    assert.match(cssOf(one), /\.logo:not\(\.paper\) img\{transform:translateX\(-?30\.00%\)\}/, name);
    const { faults } = await checkPage(browser, { html: pageOf(one), files: filesOf(one), words: wordsOn(one), line: lineOf(one) });
    assert.deepEqual(faults, [], name);
  }
});

test("a page without the line of its embargo is found, and a file that no page leads to", chrome, async () => {
  const k = lookOf("tidewell");
  const html = pageOf(k).replace(/<p class="embargo">[^]*?<\/p>/, "");
  const { faults, links } = await checkPage(browser, { html, files: filesOf(k), words: wordsOn(k), line: k.embargo.line });
  assert.deepEqual(faults, ["it lacks the line of the embargo"]);
  const there = [...links, "pictures/lost.jpg", "index.html", "fonts/a.woff2"];
  assert.deepEqual(unnamed(there, links, 'src:url("fonts/a.woff2")'), ["pictures/lost.jpg"]);
});
