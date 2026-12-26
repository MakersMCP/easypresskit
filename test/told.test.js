"use strict";

// What an answer tells of what the kit took by itself and could not decide, in whole runs: a
// logo that stands for the name, and an amount of money that the release alone has. And what is
// to be read before all else: one heading for it, the weightiest first, the facts held against
// nothing among them.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { WITHOUT_CHROME } = require("./helpers");
const { smallKit, make, well, lineWith, everyFile, SMALL } = require("./whole");

const chrome = { skip: WITHOUT_CHROME, timeout: 120_000 };
const BRAND = path.join(__dirname, "fixtures", "firms", "lanternfish", "brand");

test("the answer tells a logo that stands for the name by the brand folder alone, and an amount only the release has", chrome, () => {
  const at = smallKit("told", SMALL.replace("# Lanternfish One", "# Lanternfish"));
  fs.cpSync(BRAND, path.join(at, "brand"), { recursive: true });
  fs.writeFileSync(path.join(at, "release.md"), "# A light for dusk\n\nUtrecht. It costs 89 euros. The bag costs 19 euros.\n");
  const { out, kit } = well(make(at, { release: "release.md", brand: "brand" }));
  assert.deepEqual(lineWith(out, "The logo stands at the top for the name").length, 1, out);
  assert.match(lineWith(out, "In the release, and in no fact")[0], /19 euros/);
  assert.doesNotMatch(lineWith(out, "In the release, and in no fact")[0], /: 89 euros/);
  const page = everyFile(kit)["press/index.html"].toString();
  assert.match(page, /<h1 class="[^"]*\blogo\b[^"]*">/);

  // A caption that says it needs no question, and one that says what is drawn brings the letters.
  for (const [caption, inLetters] of [["Lanternfish", false], ["The lamp of the firm alone", true]]) {
    const words = SMALL.replace("# Lanternfish One", "# Lanternfish").replace("![Logo]", `![${caption}]`);
    fs.writeFileSync(path.join(at, "press.md"), words);
    const next = well(make(at, { brand: "brand", out: inLetters ? "letters" : "logo" }));
    assert.deepEqual(lineWith(next.out, "The logo stands at the top for the name"), [], caption);
    assert.equal(/<h1[^>]*>(?:<bdi>)?Lanternfish/.test(everyFile(next.kit)["press/index.html"].toString()), inLetters, caption);
  }
});

// The parts of an answer by their headings, "" being its first lines.
function partsOf(text) {
  const parts = text.split("\n\n").map((part) => part.split("\n"));
  return new Map(parts.map(([first, ...rest], at) => (at ? [first, rest.map((line) => line.trim())] : ["", [first, ...rest]])));
}

test("what to read first stands under one heading, the weightiest first, with the facts nothing was held against", chrome, () => {
  const at = smallKit("first", SMALL.replace("- Price: 89 euros", "- Price: 89 euros\n- Warranty: 5 years\n- Range: 40 km"));
  fs.cpSync(path.join(__dirname, "..", "example", "brand"), path.join(at, "brand"), { recursive: true });
  const parts = partsOf(well(make(at, { brand: "brand" })).out);
  assert.deepEqual(parts.get("").map((line) => line.split(/[: ]/)[0]), ["Made", "Read"]);
  assert.equal([...parts.keys()][1], "Read these first");
  const first = parts.get("Read these first");
  assert.deepEqual(first.map((line) => line.split(/[:,]/)[0]), [
    "Price", "nearest on the site", "Where they speak of the same thing", "Held against nothing",
    "The brand's fonts Marlin Sans and Inter are not in this kit; the page uses the system's. Where the site sends font files",
  ]);
  assert.equal(first[3], "Held against nothing, 2 of 4 facts: Warranty and Range. Nothing near them stands on the 3 pages of the site read, " +
    "so hold them yourself against its other pages, above all the product's own.");
  const report = everyFile(path.join(at, "kit"))["PRESSKIT.md"].toString();
  assert.ok(report.includes(`- ${first[3]}\n- ${first[4]}\n`));
  assert.equal(report.match(/^## Read these first$/gm).length, 1);

  // --json has the notes where they always were, and a kit with nothing of it has no such heading.
  const { notes, facts } = JSON.parse(well(make(at, { brand: "brand", out: "again", json: true })).out);
  assert.ok(notes.some((line) => line.startsWith("The brand's fonts")) && facts, JSON.stringify(Object.keys(notes)));
  assert.ok(!partsOf(well(make(smallKit("none"))).out).has("Read these first"));
});
