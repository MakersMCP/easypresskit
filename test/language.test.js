"use strict";

// lib/language.js: told from the words, and asked for where they do not tell it.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { languageOf } = require(path.join(LIB, "language"));

const TEXTS = {
  en: "Lanternfish is a small lamp for bicycles. It is made in Utrecht by five people, and the battery can be changed with a coin.",
  de:
    "Lanternfish ist eine kleine Lampe für Fahrräder. Sie wird in Utrecht von fünf Leuten gebaut, und der " +
    "Akku ist mit einer Münze zu wechseln.",
  tr:
    "Lanternfish bisikletler için küçük bir lambadır. Utrecht'te beş kişi yapıyor ve pili bir madeni parayla " +
    "değişiyor, bu yüzden uzun ömürlü.",
  fr:
    "Lanternfish est une petite lampe pour les vélos. Elle est faite à Utrecht par cinq personnes, et la " +
    "batterie se change avec une pièce.",
  es: "Lanternfish es una lámpara pequeña para bicicletas. La hacen en Utrecht cinco personas, y la batería se cambia con una moneda.",
  pt:
    "Lanternfish é uma lâmpada pequena para bicicletas. É feita em Utrecht por cinco pessoas, e a bateria " +
    "não precisa de uma loja para ser trocada.",
  it:
    "Lanternfish è una piccola lampada per biciclette. Viene fatta a Utrecht da cinque persone, e la " +
    "batteria si cambia con una moneta che è della casa.",
  nl:
    "Lanternfish is een kleine lamp voor fietsen. Hij wordt in Utrecht door vijf mensen gemaakt, en de " +
    "batterij is met een munt te wisselen.",
  ja: "ランタンフィッシュは自転車のための小さなライトです。ユトレヒトで五人が作っています。電池は硬貨で交換できます。",
  ar: "لانترنفيش مصباح صغير للدراجات. يصنعه خمسة أشخاص في أوتريخت، ويمكن تغيير البطارية بقطعة نقود.",
};

test("the language of a few sentences in each of the ten is told, whatever language the headings are in", () => {
  for (const [language, text] of Object.entries(TEXTS)) {
    assert.equal(languageOf(text, ["Press contact", "Facts", "Pictures"])?.language, language);
    assert.equal(languageOf(text, [])?.language, language);
  }
});

test("another language is asked for and is never called one of the ten, though its headings are English", () => {
  for (const text of [
    "Lanternfish är en liten lampa för cyklar. Den görs i Utrecht av fem personer, och batteriet byts med ett mynt.",
    "Lanternfish to mała lampka do rowerów. Robi ją w Utrechcie pięć osób, a baterię wymienia się monetą.",
    "Lanternfish er en lille lampe til cykler. Den laves i Utrecht af fem personer, og batteriet skiftes med en mønt.",
    "Lanternfish on pieni valo polkupyörille. Sen tekee Utrechtissa viisi ihmistä, ja akku vaihdetaan kolikolla.",
    "Lanternfish egy kis lámpa kerékpárokhoz. Öten készítik Utrechtben, és az elem egy érmével cserélhető.",
  ])
    assert.equal(languageOf(text, ["Press contact", "Facts", "Pictures"]), null, text.slice(0, 40));
});

test("words that tell nothing are asked about", () => {
  for (const text of ["", "Lanternfish LF-1", "89 EUR\n72 x 58 mm"]) assert.equal(languageOf(text, ["Facts"]), null, text);
});
