"use strict";

// The arithmetic of colors, held against numbers of WCAG 2's own definition.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { parse, luminance, contrast, mix, ratio, READS } = require(path.join(LIB, "color"));

test("a color is read in its two forms with and without the sign, and nothing else is one", () => {
  for (const [given, color] of [
    ["#0B5D4B", "#0b5d4b"],
    [" fb7 ", "#ffbb77"],
    ["0b5d4b", "#0b5d4b"],
  ])
    assert.equal(parse(given), color);
  for (const none of ["", "red", "#12", "#0b5d4b;x", "rgb(1,2,3)", null, undefined]) assert.equal(parse(none), null);
});

test("contrast is 21 between black and white, 1 of a color with itself, and is cut where it is told", () => {
  assert.equal(contrast("#000000", "#ffffff"), 21);
  assert.equal(contrast("#0b5d4b", "#0b5d4b"), 1);
  assert.ok(luminance("#ffffff") === 1 && luminance("#000000") === 0);
  // The lightest grey that still reads on white, and the next one, which does not.
  assert.ok(contrast("#767676", "#ffffff") >= READS && contrast("#777777", "#ffffff") < READS);
  assert.equal(ratio(contrast("#777777", "#ffffff")), "4.4:1");
});

test("one color laid over another by a share is between the two", () => {
  assert.equal(mix("#000000", "#ffffff", 0), "#000000");
  assert.equal(mix("#000000", "#ffffff", 1), "#ffffff");
  assert.equal(mix("#102030", "#304050", 0.5), "#203040");
});
