"use strict";

// lib/text.js: letters, words, direction and scripts, how a name is shown and how one
// is made.

const assert = require("node:assert/strict");
const test = require("node:test");
const { inTime } = require("./helpers");
const {
  clusters,
  wordsIn,
  chineseTag, cjkLanguage,
  arabicIn,
  scriptsIn,
  direction,
  shown,
  toJson,
  terminal,
  list,
  grouped,
  count,
  oneLine,
  short,
  quoted,
  size,
  slug,
  wordCount,
  letters,
} = require("../skills/easypresskit/scripts/lib/text");

test("letters are counted as people see them and words as their language parts them, each with its place", () => {
  assert.deepEqual(clusters("ab"), ["a", "b"]);
  assert.equal(clusters("e\u0301👩‍👩‍👧🏽नि").length, 3);
  assert.deepEqual(wordsIn("Don't stop, 3.5 km!"), [
    { word: "Don't", at: 0 },
    { word: "stop", at: 6 },
    { word: "3.5", at: 12 },
    { word: "km", at: 16 },
  ]);
  assert.ok(wordsIn("水漏れを見つける").length > 1);
  assert.deepEqual(wordsIn("... !"), []);
});

test("direction goes by words: an Arabic line with a long Latin name is from the right, a Latin line with an Arabic word is not", () => {
  assert.equal(direction(["مرحبا MakersMCP"]), "rtl");
  assert.equal(direction(["Say مرحبا to everybody"]), "ltr");
  assert.equal(direction(["שלום"]), "rtl");
  assert.equal(direction(["31", "!"]), "ltr");
  assert.equal(direction([]), "ltr");
});

test("in a language given that is written from the right one word of it is enough, whatever Latin names stand around it", () => {
  const names = ["Hopla Studio Pro 2", "Tidewell", "مع Hopla Studio"];
  assert.equal(direction(names), "ltr");
  for (const lang of ["ar", "AR-EG", "fa", "ur", "ckb", "az-Arab"]) assert.equal(direction(names, lang), "rtl", lang);
  for (const lang of ["en", "de-AT", "ar-Latn", "sd-Deva", "tr"]) assert.equal(direction(names, lang), "ltr", lang);
  assert.equal(direction(["Hopla and שלום"], "he"), "rtl");
  // No word of it at all.
  assert.equal(direction(["Hopla Studio 31"], "ar"), "ltr");
});

test("Japanese, Korean and both kinds of Chinese are told from their letters, and the scripts whose fonts the look names", () => {
  assert.deepEqual([["水漏れ"], ["누수"], ["发现漏水这里"], ["發現漏水這裡"], ["leak"]].map(cjkLanguage), [
    "ja",
    "ko",
    "zh-Hans",
    "zh-Hant",
    "",
  ]);
  // Names of shops, which hold few of the most common signs.
  for (const name of ["阜杭豆漿", "鼎豐小館", "臺灣茶葉", "蘭州拉麵"]) assert.equal(cjkLanguage([name]), "zh-Hant", name);
  for (const name of ["阜杭豆浆", "兰州拉面", "鼎丰小馆"]) assert.equal(cjkLanguage([name]), "zh-Hans", name);
  // "zh" says neither, and a tag that does say it stays.
  assert.deepEqual([["zh", "蘭州拉麵"], ["zh", "兰州拉面"], ["zh", "Lanternfish"], ["zh-CN", "蘭州拉麵"], ["ja", "蘭州"]]
    .map(([lang, text]) => chineseTag(lang, [text])), ["zh-Hant", "zh", "zh", "zh-CN", "ja"]);
  assert.deepEqual([arabicIn(["a", "سلام"]), arabicIn(["a"])], [true, false]);
  assert.deepEqual(scriptsIn(["สวัสดี", "नमस्ते"]), ["Devanagari", "Thai"]);
});

test("a name is shown with nothing in it that acts on a terminal or that no screen shows, and JSON has those as escapes", () => {
  assert.equal(shown("a\nb\u202ec"), "a b?c");
  assert.equal(terminal("a\x1b[2Jb"), "a?[2Jb");
  assert.equal(toJson({ a: "b\u202e\u200b" }), '{"a":"b\\u202e\\u200b"}');
  assert.deepEqual(JSON.parse(toJson({ a: "b\u202e😀" }, 2)), { a: "b\u202e😀" });
});

test("lists and counts are written as English writes them", () => {
  assert.deepEqual([list([]), list(["a"]), list(["a", "b"]), list(["a", "b", "c"], "or")], ["", "a", "a and b", "a, b or c"]);
  assert.deepEqual([0, 999, 1000, 65536, 60000000].map(grouped), ["0", "999", "1,000", "65,536", "60,000,000"]);
  assert.deepEqual([count(1, "fact"), count(1200, "fact"), count(2, "body", "bodies")], ["1 fact", "1,200 facts", "2 bodies"]);
});

test("the words of a text of 64 KiB are parted in a moment, in Latin letters and in Japanese", () => {
  for (const text of ["a word ".repeat(9362), "水漏れを見つける".repeat(2730)]) {
    assert.ok(wordsIn(text).length > 5000);
    assert.ok(inTime(1000, () => wordsIn(text)), text.slice(0, 8));
  }
  // Lines without a letter cost next to nothing and part the words as before.
  const lines = `A lamp\n${"*\n".repeat(50_000)}that opens`;
  assert.equal(wordCount(lines), 4);
  assert.ok(inTime(40, () => wordCount(lines)));
});

test("words of others are told on one line, cut at a letter as people see them, and in a code span nothing in them can end", () => {
  assert.equal(oneLine(" a\n\tb\u200b  c\u0000"), "a b c");
  assert.equal(short("👩‍👩‍👧👩‍👩‍👧👩‍👩‍👧", 2), "👩‍👩‍👧👩‍👩‍👧...");
  assert.equal(short("abc", 3), "abc");
  assert.equal(quoted("a `b`\n# c"), "`a 'b' # c`");
  assert.equal(quoted("a`\u200b`"), "`a''`");
  assert.equal(quoted(""), "` `");
  assert.deepEqual([wordCount("a b, c"), letters("e\u0301x")], [3, 2]);
});

test("a size is told in a language's own way, with a space that does not break, and digits every page has", () => {
  assert.deepEqual(
    [
      [6_200_000, "en"],
      [6_200_000, "de"],
      [62_400_000, "en"],
      [900, "tr"],
      [6_200_000, "ar-EG"],
    ].map(([bytes, tag]) => size(bytes, tag)),
    ["6.2\u00a0MB", "6,2\u00a0MB", "62\u00a0MB", "1\u00a0KB", "6.2\u00a0MB"],
  );
  // French counts in octets.
  assert.deepEqual([size(6_200_000, "fr"), size(41_000, "fr-CA"), size(41_000, "es")], ["6,2\u00a0Mo", "41\u00a0Ko", "41\u00a0KB"]);
});

test("a file's name is made of plain small letters, digits and dashes, cut where a word ends", () => {
  for (const [text, options, name] of [
    ["Lanternfish One, on a handlebar at dusk!", { most: 29 }, "lanternfish-one"],
    ["The two halves, side by side: K-type and G-type", { words: 7 }, "the-two-halves-side-by-side"],
    ["The lamp of the workshop and its makers", { words: 7 }, "the-lamp-of-the-workshop"],
    ["Die Lampe auf der Werkbank mit einer Schraube", { words: 7, german: true }, "die-lampe-auf-der-werkbank"],
    ["La lampe dans la vitrine de la boutique", { words: 7 }, "la-lampe-dans-la-vitrine"],
    // One that was not cut keeps its last word, whatever it is.
    ["What it is made of", {}, "what-it-is-made-of"], ["Of a", { words: 1 }, "of"],
    ["Grüße aus Köln", { german: true }, "gruesse-aus-koeln"],
    ["Çay İçin Işık", {}, "cay-icin-isik"],
    ["Ærø & Łódź", {}, "aero-lodz"],
    ["../../etc/passwd", {}, "etc-passwd"],
    ["自転車", {}, ""],
    ["one two three four", { words: 2 }, "one-two"],
    ["a".repeat(60), { most: 20 }, "a".repeat(20)],
    ["it's", {}, "its"],
  ])
    assert.equal(slug(text, options), name, text);
});
