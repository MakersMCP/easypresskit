"use strict";

// lib/arrange.js: the arrangement and the rows by the shapes of the pictures, and the logo of a
// ground. The shapes are those of twelve kits that were laid out and looked at, one by one.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, inTime } = require("./helpers");
const { arrange, rowsOf, logoFor } = require(path.join(LIB, "arrange"));

const of = (...sides) => sides.map(([w, h]) => ({ w, h }));
const times = (count, side) => Array.from({ length: count }, () => side);

// The pictures of a kit, its arrangement and how many stand in each row behind the first.
const KITS = [
  ["no picture", [], "side", []],
  ["one upright photo", [[740, 976]], "side", []],
  ["seven screens of a phone", times(7, [1170, 2532]), "screens", [7]],
  ["twelve screens of a computer", times(12, [2880, 1800]), "screens", [2, 3, 3, 3]],
  ["two strips", times(2, [2880, 720]), "band", [1]],
  [
    "six of different shapes",
    [
      [1048, 1342],
      [1520, 1448],
      [1520, 808],
      [794, 1125],
      [577, 577],
      [1980, 430],
    ],
    "side",
    [2, 2, 1],
  ],
  [
    "a photo and an upright one",
    [
      [3000, 2000],
      [2000, 2666],
    ],
    "band",
    [1],
  ],
  ["two photos", times(2, [3000, 2000]), "band", [1]],
  ["three screens nearly square", times(3, [2360, 1640]), "side", [2]],
  [
    "an upright photo first",
    [
      [2000, 2666],
      [3000, 2000],
    ],
    "side",
    [1],
  ],
  [
    "two photos and a screen",
    [
      [3000, 2000],
      [3000, 2000],
      [2560, 1600],
    ],
    "band",
    [2],
  ],
  [
    "four, wide and upright",
    [
      [1920, 1080],
      [2920, 1240],
      [2458, 1478],
      [1170, 1992],
    ],
    "band",
    [1, 2],
  ],
];

test("each of the twelve kits gets the arrangement it was seen best in", () => {
  for (const [name, sides, layout, rows] of KITS) {
    const got = arrange(of(...sides));
    assert.deepEqual([got.layout, got.rows.map(({ pictures }) => pictures.length)], [layout, rows], name);
    assert.ok(got.why.length > 10, name);
  }
});

test("every picture stands in one place, in its order", () => {
  for (const [name, sides] of KITS) {
    const pictures = of(...sides);
    const { hero, rows } = arrange(pictures);
    assert.deepEqual([...(hero ? pictures.slice(0, 1) : []), ...rows.flatMap((row) => row.pictures)], pictures, name);
  }
});

test("on a phone upright ones stand in pairs, and of an odd wall of screens the first takes a line of its own", () => {
  const pairs = (sides) => (({ pairs: two, odd }) => [two, odd])(arrange(of(...sides)));
  assert.deepEqual(pairs(times(7, [1170, 2532])), [true, false]);
  assert.deepEqual(pairs(times(12, [2880, 1800])), [true, true]);
  assert.deepEqual(pairs(times(3, [2360, 1640])), [false, false]);
});

test("no row is higher than its smallest picture has pixels, and one very low picture does not make the others small", () => {
  const [row] = rowsOf(of([1500, 1000], [600, 400]), { target: 2.8, most: 4, cap: 1.4 });
  assert.equal(row.height, 400);
  const [flat] = rowsOf(of([1500, 1000], [150, 100]), { target: 2.8, most: 4, cap: 1.4 });
  assert.equal(flat.height, 1000);
  assert.equal(rowsOf(of([900, 1200]), { target: 2.8, most: 4, cap: 1.4 })[0].capped, true);
});

test("forty pictures of any shape are laid out at once", () => {
  const sides = Array.from({ length: 40 }, (_, at) => [600 + ((at * 977) % 2400), 600 + ((at * 613) % 1800)]);
  assert.equal(arrange(of(...sides)).rows.flatMap(({ pictures }) => pictures).length, 39);
  assert.ok(inTime(200, () => arrange(of(...sides))));
});

test("the head gets a logo that can be seen on its ground, a wide one first, and none where all would be lost there", () => {
  const logo = (name, w, h, more) => ({ name, w, h, on: "light", ink: null, ground: null, ...more });
  const [dark, light] = [logo("dark", 160, 40, { ink: "#16211e" }), logo("light", 160, 40, { ink: "#ffffff", on: "dark" })];
  const mark = logo("mark", 40, 40, { ink: "#0b5d4b" });
  const boxed = logo("boxed", 160, 40, { ground: "#ffffff" });
  const many = logo("many", 160, 40, { on: "dark" });
  const got = (list, ground) => (logoFor(list, ground) || { name: "none" }).name;
  assert.equal(got([mark, dark, light], "#fbf7ef"), "dark");
  assert.equal(got([mark, dark, light], "#101418"), "light");
  assert.equal(got([mark], "#ffffff"), "mark");
  assert.equal(got([boxed], "#101418"), "none");
  assert.equal(got([boxed], "#e8dcc0"), "none");
  assert.equal(got([boxed], "#fdfdfd"), "boxed");
  assert.equal(got([many], "#101418"), "many");
  assert.equal(got([many, light], "#ffffff"), "none");
});
