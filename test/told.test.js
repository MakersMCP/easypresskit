"use strict";

// What an answer tells of what the kit took by itself and could not decide, in one whole run: a
// logo that stands for the name, and an amount of money that the release alone has.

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
