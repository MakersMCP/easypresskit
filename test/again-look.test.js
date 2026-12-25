"use strict";

// Whole runs of one text with one brand: a call in which the brand alone changed is not told
// that nothing did, and presskit.json has what the next one needs to know it.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { WITHOUT_CHROME } = require("./helpers");
const { smallKit, make, well, lineWith, LOGO } = require("./whole");

const chrome = { skip: WITHOUT_CHROME, timeout: 180_000 };
const inFonts = path.join(__dirname, "fixtures", "inter-latin-400.woff2");

test("a call with other colors, other fonts and another logo says so, and the same call that nothing changed", chrome, () => {
  const at = smallKit("again-look");
  const brand = (mark) => fs.writeFileSync(path.join(at, "_brand.yml"),
    `color:\n  background: "#ffffff"\n  foreground: "#101418"\n  primary: "${mark}"\n`);
  brand("#0b5d4b");
  const first = well(make(at, { brand: "_brand.yml", out: "one" }));
  const { look } = JSON.parse(fs.readFileSync(path.join(first.kit, "presskit.json"), "utf8"));
  assert.deepEqual([look.colors, look.fonts], [{ ground: "#ffffff", ink: "#101418", mark: "#0b5d4b" }, { heading: "", body: "" }]);
  assert.match(look.logo.source, /^[0-9a-f]{64}$/);
  const second = well(make(at, { brand: "_brand.yml", before: "one", out: "two" }));
  assert.equal(lineWith(second.out, "Nothing changed.").length, 1);

  brand("#c03a2b");
  fs.mkdirSync(path.join(at, "fonts"));
  fs.copyFileSync(inFonts, path.join(at, "fonts", "inter.woff2"));
  fs.writeFileSync(path.join(at, "fonts", "fonts.css"), '@font-face{font-family:"Inter";font-weight:400;src:url("inter.woff2") format("woff2")}\n');
  fs.writeFileSync(path.join(at, "logo.svg"), String(LOGO).replace(/<\/svg>\s*$/, '<rect width="1" height="1" fill="#16211e"/></svg>'));
  const third = well(make(at, { brand: "_brand.yml", fonts: "fonts", before: "two", out: "three" }));
  for (const words of ["The colors changed.", "The fonts changed.", "The logo of the page changed."])
    assert.equal(lineWith(third.out, words).length, 1, `${words}\n${third.out}`);
  assert.equal(lineWith(third.out, "Nothing changed").length, 0);
});
