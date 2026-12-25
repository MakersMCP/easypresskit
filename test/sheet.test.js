"use strict";

// lib/sheet.js: the fact sheet is one page in the real Chrome, holds every fact, and is not made
// where it cannot.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { NAMES, lookOf } = require("./firms");
const { studio } = require(path.join(LIB, "chrome"));
const { drawSheet, formsOf } = require(path.join(LIB, "sheet"));
const { pagesOf } = require(path.join(LIB, "pdf"));

const chrome = { skip: WITHOUT_CHROME, timeout: 60_000 };
let browser;
test.before(async () => {
  if (!WITHOUT_CHROME) browser = await studio();
});
test.after(() => browser && browser.close());

// The words of a PDF come without the wide forms of brackets that Japanese has.
const tight = (text) => text.normalize("NFKC").replace(/\s/g, "");
const kit = (name, more = {}) => ({ ...lookOf(name), brandName: "", ...more });
const withFacts = (k, facts) => ({ ...k, press: { ...k.press, facts: facts.map((one, at) => ({ line: at + 1, ...one })) } });
const facts = (count, value) => Array.from({ length: count }, (_, at) => ({ label: `Fact ${at + 1}`, value }));
const SENTENCE = "made in one hall in Bergen by eleven people who ride to work themselves";
const LONG = `${SENTENCE}, from steel and leather that come from places less than a day away, and mended there for ten years after`;

const holdsAll = (k, pdf) => {
  const pages = pagesOf(pdf);
  assert.equal(pages.length, 1);
  const words = tight(pages[0].words);
  for (const { label, value } of k.press.facts) {
    assert.ok(words.includes(tight(label)), label);
    assert.ok(words.includes(tight(value.replace(/[*[\]]|\(http[^)]*\)/g, "")).slice(0, 30)), value);
  }
};

test("every sample gets one page with all its facts, no smaller than its script can be read", chrome, async () => {
  for (const name of NAMES.filter((one) => one !== "qandil")) {
    const k = kit(name);
    const { pdf, pages, pt } = await drawSheet(k, browser);
    assert.ok(pages === 1 && pt >= 8 && pt <= 11, `${name} ${pt}`);
    holdsAll(k, pdf);
    assert.ok(!/Chrome|Skia|ModDate|\/home\//.test(pdf.toString("latin1")));
  }
  const arabic = await drawSheet(kit("qandil"), browser);
  assert.ok(arabic.pt >= 9);
});

test("25 short facts and 25 of a sentence fit, and the numbers of their heads are in order", chrome, async () => {
  for (const value of ["89 euros", SENTENCE]) {
    const k = withFacts(kit("lanternfish"), facts(25, value));
    const { pdf } = await drawSheet(k, browser);
    assert.ok(pdf, value);
    holdsAll(k, pdf);
    const ids = [...pdf.toString("latin1").matchAll(/\/ID ?\(node(\d{8})\)/g)].map(([, id]) => Number(id));
    assert.ok(ids.length >= 25);
    assert.deepEqual(
      [...ids].sort((a, b) => a - b),
      Array.from({ length: ids.length }, (_, at) => at + 1),
    );
  }
});

test("40 long facts get no sheet, and it is told how many it would hold and which are the longest", chrome, async () => {
  const list = facts(40, LONG);
  for (const at of [3, 8, 9]) list[at] = { label: `Longest ${at}`, value: `${LONG} ${LONG}` };
  const got = await drawSheet(withFacts(kit("lanternfish"), list), browser);
  assert.deepEqual([got.pdf, got.of, got.longest], [null, 40, ["Longest 3", "Longest 8", "Longest 9"]]);
  assert.ok(got.holds > 5 && got.holds < 40, String(got.holds));
  // One fact less than it says it holds is there on paper, one more is not.
  assert.ok((await drawSheet(withFacts(kit("lanternfish"), list.slice(0, got.holds)), browser)).pdf);
  assert.equal((await drawSheet(withFacts(kit("lanternfish"), list.slice(0, got.holds + 1)), browser)).pdf, null);
});

test("a wide picture of enough pixels may stand above, one nearly square, a small one and a strip only beside", () => {
  const k = kit("lanternfish");
  const places = (w, h, print = w) => {
    const [first] = k.pictures;
    const { forms } = formsOf({ ...k, pictures: [{ ...first, w, h, print: { ...first.print, w: print } }] });
    return [...new Set(forms.map(({ place }) => place))];
  };
  assert.deepEqual(places(2400, 1600), ["above", "beside", ""]);
  assert.deepEqual(places(1300, 1000), ["beside", ""]);
  assert.deepEqual(places(600, 400), ["beside", ""]);
  assert.deepEqual(places(3000, 500), ["beside", ""]);
  assert.deepEqual([...new Set(formsOf({ ...k, pictures: [] }).forms.map(({ place }) => place))], [""]);
});

test("the text beside the contact is the longest that has room, and in Japanese that is told by its letters", () => {
  const textOf = (k, lang, texts) =>
    (formsOf({ ...k, lang, press: { ...k.press, texts } }).forms[0].text || { blocks: [{ text: "" }] }).blocks[0].text;
  const one = (words) => ({ title: "", words, blocks: [{ k: "p", text: words }] });
  const [short, long] = ["Water. ".repeat(20).trim(), "Water. ".repeat(91).trim()];
  assert.equal(textOf(kit("lanternfish"), "en", [one("Water."), one(short), one(long)]), short);
  const kana = "\u4e00\u676f\u5206\u3092\u3066\u3044\u306d\u3044\u306b\u6df9\u308c\u308b\u305f\u3081\u306e\u9053\u5177\u3067\u3059\u3002";
  assert.equal(textOf(kit("hoshimado"), "ja", [one(kana), one(kana.repeat(9)), one(kana.repeat(18))]), kana.repeat(9));
});

test("a picture of 1.3 stands beside the name on Letter, and the page stays one", chrome, async () => {
  const k = kit("lanternfish", { paper: "letter" });
  const [first] = k.pictures;
  const got = await drawSheet({ ...k, pictures: [{ ...first, w: 1300, h: 1000 }] }, browser);
  assert.equal(got.form, "picture beside the name");
  const [{ width, height }] = pagesOf(got.pdf);
  assert.ok(Math.abs(width - 612) < 1.5 && Math.abs(height - 792) < 1.5);
});
