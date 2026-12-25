"use strict";

// lib/quantity.js: a number by what it is, however it is written.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { numbersIn, stem, unitOf } = require(path.join(LIB, "quantity"));

const told = (text, language) =>
  numbersIn(text, language).map(({ value, unit, period }) => [value, unit, period].filter((one) => one !== "").join(" "));

test("money is a number with its currency, before it or behind it, by its sign, its letters or its word", () => {
  for (const text of ["89 euros", "€89", "EUR 89", "89 €", "89,00 €", "89 Euro", "89 avro", "89ユーロ", "89 يورو"])
    assert.deepEqual(told(text), ["89 €"], text);
  assert.deepEqual(told("US$5, CA$6, A$7 and R$ 8, 9 US dollars, 10 Canadian dollars"), ["5 $", "6 ca$", "7 a$", "8 r$", "9 $", "10 ca$"]);
  assert.deepEqual(told("£4.99, 9.024 TL, ¥8,800, 8,800円, 5’000 CHF, 30 millions d’euros"), [
    "4.99 £",
    "9024 ₺",
    "8800 ¥",
    "8800 ¥",
    "5000 chf",
    "30000000 €",
  ]);
});

test("money that is paid again has its period", () => {
  assert.deepEqual(told("$5 a month, 14 € im Monat, 40 euros a year, 月1,800円, 9 € pro Woche"), [
    "5 $ month",
    "14 € month",
    "40 € year",
    "1800 ¥ month",
    "9 € week",
  ]);
  assert.deepEqual(told("It costs 89 euros. A month has 30 days"), ["89 €", "30 day"]);
});

test("thousands are parted in five ways, and a sign before one or two digits is a point", () => {
  for (const text of ["1,200 g", "1.200 g", "1 200 g", "1’200 g", "1\u202f200 g", "1200 g"]) assert.deepEqual(told(text), ["1200 g"], text);
  assert.deepEqual(told("1.234.567 km, 1,5 kg, 1.5 kg, 0.125 l"), ["1234567 km", "1.5 kg", "1.5 kg", "0.125 l"]);
});

test("large numbers are the same with their word, their letter and their digits", () => {
  for (const text of ["3.5 million", "3,5 Millionen", "3,500,000", "3.5M", "350万"]) assert.deepEqual(told(text), ["3500000"], text);
  assert.deepEqual(told("one million euros, 2 thousand people"), ["1000000 €", "2000 people"]);
});

test("numbers in words count in the kit's language, and a number of another word does not", () => {
  assert.deepEqual(
    [told("twelve people", "en"), told("zwölf Personen", "de"), told("iki hafta", "tr")],
    [["12 people"], ["12 people"], ["2 week"]],
  );
  assert.deepEqual([told("often attend"), told("Lanternfish LF1, model B2")], [[], []]);
});

test("numbers that stand together have one unit, and between them x, × and mal are one", () => {
  for (const text of ["72 x 58 cm", "72 × 58 cm", "72 mal 58 cm", "72 to 58 cm", "72-58 cm"])
    assert.deepEqual(told(text), ["72 cm", "58 cm"], text);
  assert.deepEqual(told("30 days or 89 euros"), ["30 day", "89 €"]);
});

test("a day, a month and a year are no other numbers", () => {
  const kinds = numbersIn("3 March 2027, April 2027, 2023; it weighs 2,023 g").map(({ kind, value }) => [kind, value]);
  assert.deepEqual(kinds, [
    ["date", ["2027-03-03"]],
    ["month", ["2027-04"]],
    ["year", 2023],
    ["count", 2023],
  ]);
});

test("a number is given back as it was written, with its unit", () => {
  const said = (text) => numbersIn(text)[0].said;
  assert.deepEqual(
    ["It costs €89 now", "It costs 89 euros now", "It weighs 1.200 g.", "for 169 US dollars, or", "sold one million units"].map(said),
    ["€89", "89 euros", "1.200 g", "169 US dollars", "one million"],
  );
});

test("a number that says where something ends is marked", () => {
  assert.deepEqual(
    numbersIn("above 62 HRC it breaks, we aim at 57 HRC").map(({ value, bound }) => [value, bound]),
    [
      [62, "limit"],
      [57, ""],
    ],
  );
  assert.equal(numbersIn("au-delà de 62 HRC la lame casse")[0].bound, "limit");
});

test("a word's endings do not part it, and one unit has one name in ten languages", () => {
  for (const [one, other] of [
    ["weighs", "weighing"],
    ["users", "user"],
    ["Preise", "Preisen"],
    ["fiyatlar", "fiyat"],
    ["البطارية", "بطارية"],
  ])
    assert.equal(stem(one), stem(other), one);
  assert.notEqual(stem("based"), stem("bas"));
  assert.deepEqual(["Stunden", "saat", "heures", "時間", "Personen", "kişi", "dolardan", "lamp"].map(unitOf), [
    "h",
    "h",
    "h",
    "h",
    "people",
    "people",
    "$",
    "",
  ]);
});
