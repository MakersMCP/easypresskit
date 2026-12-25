"use strict";

// lib/gaps.js: what writers will miss, with the line that tells it, and what only a
// person can answer.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { gapsOf } = require(path.join(LIB, "gaps"));
const { readPress } = require(path.join(LIB, "pressmd"));

const picture = (more = {}) => ({
  called: "dusk.jpg",
  file: "dusk.jpg",
  credit: "Photo: Ada Lind",
  w: 4000,
  h: 3000,
  kind: "jpg",
  ...more,
});
const logo = (more = {}) => ({ called: "mark.svg", kind: "svg", on: "light", ...more });
const gaps = (text, { pictures = [picture()], logos = [logo(), logo({ on: "dark" })], lang = "en" } = {}) =>
  gapsOf(readPress(text, { file: "press.md" }).press, { found: { pictures, logos }, lang }).notes.map(
    ({ about, words }) => `${about}: ${words}`,
  );
const FULL = `# Lanternfish One
A light.

## Press contact
Ada Lind, ada@lanternfish.example

## Facts
- Price: 89 euros
- On sale from: 3 March 2027
- Founded: 2023
- Seat: Utrecht

## Terms
Free to print.
`;
const PEOPLE = "ask: Are people to be seen in these pictures, and did they agree to be shown? dusk.jpg";

test("a full press.md has no gap, and one question stays", () => assert.deepEqual(gaps(FULL), [PEOPLE]));

test("a press.md of two lines gets every gap with the line that tells it, the contact first", () => {
  assert.deepEqual(gaps("# Lanternfish One\nA light.\n", { pictures: [], logos: [] }), [
    'first: No press contact: a writer has nobody to ask. Add "## Press contact" with a name and a mail address.',
    'gap: the price: add "- Price: " under "## Facts"',
    'gap: the day of sale: add "- On sale from: " under "## Facts"',
    'gap: the founding year: add "- Founded: " under "## Facts"',
    'gap: the seat: add "- Seat: " under "## Facts"',
    'gap: a person by name: add one under "## Press contact", or "### Name, role" under "## People"',
    'gap: pictures: add "## Pictures" and a line ![what it shows](photo.jpg "Photo: name") for each',
    'gap: the logo: add "## Logos" with the original file, best as SVG',
    'gap: what may be done with the pictures and texts: add "## Terms" with a sentence of your own',
  ]);
});

test("each fact is a gap by itself, and is told by its words, in ten languages, or by what its value is", () => {
  const without = (label, line = "") => gaps(FULL.replace(new RegExp(`- ${label}: .*\n`), line)).filter((one) => one !== PEOPLE);
  assert.deepEqual(without("Price"), ['gap: the price: add "- Price: " under "Facts"']);
  assert.deepEqual(without("Founded"), ['gap: the founding year: add "- Founded: " under "Facts"']);
  for (const line of ["- Preis: ab 9 €\n", "- Fiyat: 9 TL\n", "- 価格: 900円\n", "- One lamp: 89 euros\n", "- Cost: nothing\n"])
    assert.deepEqual(without("Price", line), [], line);
  for (const line of ["- Erscheint: Mai 2027\n", "- Out: 5 May 2027\n", "- Çıkış tarihi: yakında\n"])
    assert.deepEqual(without("On sale from", line), [], line);
  for (const line of ["- Company: Lanternfish, Utrecht\n", "- Sitz: Utrecht\n", "- Merkez: Utrecht\n"])
    assert.deepEqual(without("Seat", line), [], line);
  // A day the company began is no day of sale.
  assert.deepEqual(without("On sale from", "- Founded in full: 5 May 2023\n"), [
    'gap: the day of sale: add "- On sale from: " under "Facts"',
  ]);
});

test("the lines are in the kit's language, under the file's own heading", () => {
  const text =
    "# Lanternfish One\nEine Lampe.\n\n## Pressekontakt\nAda Lind, ada@lanternfish.example\n\n## Zahlen und Fakten\n- Gewicht: 92 g\n";
  const lines = gaps(text, { lang: "de" });
  assert.ok(lines.includes('gap: the price: add "- Preis: " under "Zahlen und Fakten"'), lines.join("\n"));
  assert.ok(
    lines.includes('gap: what may be done with the pictures and texts: add "## Bedingungen" with a sentence of your own'),
    lines.join("\n"),
  );
  assert.ok(gaps("# A\nA light.", { lang: "fi" }).some((one) => one.includes('"- Price: " under "## Facts"')));
});

test("a contact without a mail address and one without a name are told, each by itself", () => {
  const contact = (line) => gaps(FULL.replace("Ada Lind, ada@lanternfish.example", line)).filter((one) => !one.startsWith("ask"));
  assert.deepEqual(contact("Ada Lind, +31 30 123 45 67"), ["gap: a mail address of the press contact"]);
  assert.deepEqual(contact("press@lanternfish.example"), [
    'gap: a person by name: add one under "## Press contact", or "### Name, role" under "## People"',
  ]);
});

test("a picture without a credit is named, but not one whose file says who took it", () => {
  const of = (...pictures) => gaps(FULL, { pictures }).filter((one) => one.startsWith("gap"));
  assert.deepEqual(of(picture({ credit: "" }), picture({ called: "rain.jpg", credit: "" })), [
    'gap: who took dusk.jpg and rain.jpg: add "Photo: name" behind the file\'s name',
  ]);
  assert.deepEqual(of(picture({ credit: "", from: { creator: "Ada Lind" } })), []);
  const many = Array.from({ length: 8 }, (_, i) => picture({ called: `p${i}.jpg`, credit: "" }));
  assert.match(of(...many)[0], /p5\.jpg and 2 more: add/);
});

test("nobody is asked who took a screenshot or a drawing, and a picture of an earlier kit is told by itself", () => {
  const { press } = readPress(FULL, { file: "press.md" });
  const logos = [logo(), logo({ on: "dark" })];
  const all = (...pictures) => gapsOf(press, { found: { pictures, logos }, lang: "en" }).notes;
  const bare = (called, more = {}) => picture({ called, credit: "", ...more });
  assert.deepEqual(all(bare("screen.png", { isDrawn: true })).filter(({ about }) => about === "gap"), []);
  const notes = all(bare("old.jpg", { isKnown: true, w: 900, h: 700 }), bare("new.jpg", { isKnown: false }));
  const start = (words) => words.split(/: add|\? | less than/).slice(0, 2).join("? ");
  const said = notes.map(({ about, words, isNew = false, known = false }) => [about, start(words), isNew, known]);
  assert.deepEqual(said, [
    ["gap", 'who took new.jpg?  "Photo: name" behind the file\'s name', true, false],
    ["gap", 'who took old.jpg?  "Photo: name" behind the file\'s name', false, false],
    ["ask", "Are people to be seen in these pictures, and did they agree to be shown? new.jpg", false, false],
    ["ask", "Are people to be seen in these pictures, and did they agree to be shown? old.jpg", false, true],
    ["ask", notes.at(-1).words.split(" less than").join("? "), false, true],
  ]);
});

test("a PNG is drawn where no camera speaks in it and it packs to less than .3 bytes a pixel", () => {
  const { isDrawn } = require(path.join(LIB, "pictures"));
  const png = { kind: "png", w: 1000, h: 1000, size: 299_999 };
  assert.equal(isDrawn(png, []), true);
  assert.equal(isDrawn(png, ["words"]), true);
  const others = [[{ ...png, size: 300_000 }, []], [png, ["camera"]], [{ ...png, kind: "jpeg" }, []], [{ ...png, kind: "webp" }, []]];
  for (const [one, held] of others)
    assert.equal(isDrawn(one, held), false);
});

test("a logo is asked for as a drawing, and for the ground it lacks", () => {
  const of = (...logos) => gaps(FULL, { logos }).filter((one) => one.startsWith("gap"));
  assert.deepEqual(of(logo()), ["gap: a logo for dark grounds"]);
  assert.deepEqual(of(logo({ kind: "png" }), logo({ kind: "png", on: "dark" })), [
    "gap: the logo as a drawing (SVG), as a picture of it gets soft on a poster",
  ]);
  // Before the logos are cleaned nobody knows their grounds.
  assert.deepEqual(of(logo({ on: undefined })), []);
});

test("a picture too small for print is asked about with its measure, a portrait by a smaller one", () => {
  const of = (...pictures) => gaps(FULL, { pictures }).filter((one) => one.startsWith("ask"));
  assert.equal(of(picture({ w: 2480, h: 10 })).length, 1);
  assert.equal(
    of(picture({ w: 2479, h: 1000 }))[1],
    "ask: 1 picture has less than 2,480 pixels on the long side, which print wants for the width of a page: dusk.jpg (2479 x 1000). " +
      "A screenshot is right as it is; of a photo ask for the original.",
  );
  assert.equal(of(picture({ person: 0, w: 1200, h: 900 })).length, 1);
  assert.equal(
    of(picture({ person: 0, w: 1199, h: 900 }))[1],
    "ask: 1 portrait has less than 1,200 pixels: dusk.jpg (1199 x 900). Ask for the original.",
  );
});
