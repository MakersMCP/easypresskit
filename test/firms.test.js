"use strict";

// The samples of the made-up firms are held against their own texts and against what
// this part of the kit makes of them, so that no other part is built on a wrong one.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { NAMES, firm, lookOf, besideOf, at } = require("./firms");
const { LIB } = require("./helpers");
const { dayWords } = require(path.join(LIB, "days"));
const { readRecord, contents, KINDS } = require(path.join(LIB, "earlier"));
const { plain } = require(path.join(LIB, "inline"));
const { languageOf } = require(path.join(LIB, "language"));
const { read } = require(path.join(LIB, "meta"));
const { rootName } = require(path.join(LIB, "paths"));
const { direction, wordCount } = require(path.join(LIB, "text"));
const { embargoWords, pageWords, partOf, placeOf } = require(path.join(LIB, "words"));

const linesOf = (file) => fs.readFileSync(file, "utf8").split("\n");

// Every { ..., at } in a value, a list's items with the lines of their own.
function placedIn(value) {
  if (Array.isArray(value)) return value.flatMap(placedIn);
  if (!value || typeof value !== "object") return [];
  const { at: line, ats, items, words, blocks, portrait, ...own } = value;
  const list = items ? items.map((text, i) => ({ line: ats[i], said: [text] })) : [];
  const said = Object.entries(own).filter(([name, one]) => typeof one === "string" && !["k", "tel"].includes(name) && one);
  const mine = line && said.length ? [{ line, said: said.map(([, one]) => one) }] : [];
  return [...list, ...mine, ...placedIn(blocks), ...placedIn(portrait), ...Object.values(own).flatMap(placedIn)];
}

for (const name of NAMES)
  test(`each thing ${name}'s sample holds stands in its text in the line it names`, () => {
    for (const [data, file] of [
      ["press", "press.md"],
      ["release", "release.md"],
    ]) {
      const value = firm(name)[data];
      if (!value) continue;
      const lines = linesOf(at(name, file));
      const all = placedIn(value);
      assert.ok(all.length >= (data === "press" ? 2 : 2), `${all.length} things`);
      // A quote and its name, and a contact written as a list, stand on lines that follow each other.
      for (const { line, said } of all)
        for (const words of said)
          assert.ok(
            lines
              .slice(line - 1, line + 2)
              .join("\n")
              .includes(words),
            `${file} line ${line}: ${words}`,
          );
      assert.equal(new Set(all.map(({ line }) => line)).size > 1, true);
    }
  });

test("the parts, the language, the direction and the start of the names of each are what the tables give", () => {
  for (const name of NAMES) {
    const { press, language, rtl, root } = firm(name);
    const kinds = press.headings.map((heading) => partOf(heading).part);
    assert.deepEqual([...new Set(kinds)], press.order, name);
    assert.deepEqual(languageOf(press.words, press.headings), { language: language.tag, by: language.by }, name);
    assert.equal(direction([press.words], language.tag) === "rtl", rtl, name);
    assert.equal(rootName(press.name, { german: language.tag === "de" }), root, name);
    for (const { label, value } of press.facts) assert.ok(press.words.includes(`${label}\n${plain(value)}`), label);
  }
});

test("a release's words are counted, and an embargo's line is the one of the tables", () => {
  for (const name of ["lanternfish", "tidewell"]) assert.equal(firm(name).release.count, wordCount(firm(name).release.text), name);
  const { embargo, language } = firm("tidewell");
  const day = dayWords(embargo.date, language.tag, { weekday: true });
  const { place } = placeOf(embargo.zone, language.tag);
  const { words } = pageWords(language.tag, {});
  const line = embargoWords(words, language.tag, { date: day, time: embargo.time, place, utc: embargo.iso.slice(11, 16) });
  assert.deepEqual([embargo.line, embargo.place, embargo.utc], [line, place, Date.parse(embargo.iso)]);
});

test("an earlier kit of a sample is one the folder knows as ours, with the names it says", () => {
  for (const name of ["lanternfish", "tidewell"]) {
    const record = readRecord(at(name, "earlier"), KINDS.kit);
    assert.equal(record.name, firm(name).press.name);
    assert.ok(record.files.every(({ name: file }) => /^(?:press|embargoed)\/|^[A-Za-z.]+$/.test(file)));
    assert.equal(contents(at(name, "earlier"), "kit").record.kit, "easypresskit");
  }
});

test("what the look is given names only files that lie beside the page, each a picture of the sides it says", () => {
  for (const name of NAMES) {
    const look = lookOf(name);
    const beside = besideOf(look);
    for (const { file, w, h, web, print } of [...look.pictures, ...look.portraits]) {
      const found = read(beside[`pictures/${file}`].bytes);
      assert.deepEqual([found.w, found.h, found.whole], [w, h, true], file);
      for (const one of web) assert.equal(read(beside[`pictures/web/${one.file}`].bytes).w, one.w, one.file);
      assert.equal(read(print.bytes).w, print.w);
      if (look.embargo) assert.ok(file.startsWith(look.embargo.prefix), file);
    }
    for (const { file } of look.logos) assert.ok(beside[`logos/${file}`].bytes.length > 100);
    assert.equal(new Set(look.pictures.map(({ file }) => file)).size, look.pictures.length);
  }
});
