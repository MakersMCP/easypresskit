"use strict";

// What a person wrote and what is read of it: 62 texts of 55 people as they would write
// them, 24 contacts and 11 more, 17 quotes, and the five firms every part of the kit is
// tested with. All of them are made up. reads.json holds each reading as it was judged
// by eye, one line for each thing (test/reads.js).

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { NAMES, at } = require("./firms");
const { pressReads, releaseReads } = require("./reads");
const { readPress, wordsOf } = require(path.join(LIB, "pressmd"));
const { readRelease } = require(path.join(LIB, "releasemd"));

const B = path.join(__dirname, "fixtures", "b");
const json = (...names) => JSON.parse(fs.readFileSync(path.join(B, ...names), "utf8"));
const press = (text) => readPress(text, { file: "press.md" });

const people = json("people", "reads.json");
for (const [name, wanted] of Object.entries(people))
  test(`people/${name} is read as whoever wrote it means it`, () => {
    const text = fs.readFileSync(path.join(B, "people", name), "utf8");
    assert.deepEqual((name.includes("release") ? releaseReads : pressReads)(text), wanted);
  });

test("a contact is read in each of the ways it is written, and two people in one are refused", () => {
  const all = json("contacts.json");
  assert.equal(all.length, 35);
  for (const { text, reads, faults } of all) {
    const read = pressReads(`# Lanternfish One\nA light.\n\n## Press contact\n${text}\n`);
    assert.deepEqual({ text, reads: read.reads.slice(1), faults: read.faults }, { text, reads, faults });
  }
});

test("a quote and who said it are told apart in each of the ways they are written", () => {
  const all = json("quotes.json");
  assert.equal(all.length, 17);
  for (const { text, reads, faults } of all) {
    const read = pressReads(`# Lanternfish One\nA light.\n\n## Quotes\n${text}\n`);
    assert.deepEqual({ text, reads: read.reads.slice(1), faults: read.faults }, { text, reads, faults });
  }
});

for (const name of NAMES)
  test(`the press.md of ${name} gives its press.json, and the release its release.json`, () => {
    const read = (file) => fs.readFileSync(at(name, file), "utf8");
    const { faults, notes, needs, press: found } = press(read("press.md"));
    assert.deepEqual([faults, notes, needs], [[], [], null]);
    assert.deepEqual(found, JSON.parse(read("press.json")));
    if (!fs.existsSync(at(name, "release.md"))) return;
    const release = readRelease(read("release.md"), { file: "release.md" });
    assert.deepEqual([release.faults, release.notes], [[], []]);
    assert.deepEqual(release.release, JSON.parse(read("release.json")));
  });

test("a picture, a person and a text that stand twice are taken once, and both lines are told", () => {
  const text = [
    "# Lanternfish One", "A light.", "", "## Pictures", "![At dusk](dusk.jpg)", "![In the rain](./dusk.jpg)", "![At home](home.jpg)", "",
    "## People", "### Ada Lind, founder", "She drew the light.", "### ADA LIND", "", "## Texts", "### Short", "A light.", "### Long",
    "A long text.", "### Short", "Another light.",
  ].join("\n");
  const { press: found, faults, notes } = press(text);
  assert.deepEqual(faults, []);
  assert.deepEqual(found.pictures.map(({ caption }) => caption), ["At dusk", "At home"]);
  assert.deepEqual(found.people.map(({ role }) => role), ["founder"]);
  assert.deepEqual(found.texts.map(({ words }) => words), ["A light.", "A long text."]);
  assert.doesNotMatch(found.words, /rain|Another/);
  assert.deepEqual(notes.map(({ about, words }) => [about, words]), [
    ["read", "dusk.jpg stands in lines 5 and 6; it was taken once, as line 5 has it."],
    ["read", '"Ada Lind" stands in lines 10 and 12; it was taken once, as line 10 has it.'],
    ["read", 'the text "Short" stands in lines 15 and 19; it was taken once, as line 15 has it.'],
  ]);
});

test("behind a Japanese full stop stands no space, though the line was written as an English one", () => {
  const { release } = readRelease("# 発売\n\n**東京、2027年3月3日。** 本日発売。 灯り。\n", { file: "release.md" });
  assert.equal(release.blocks[0].text, "**東京、2027年3月3日。**本日発売。灯り。");
});

test("what is read stays the same where a text comes from another system: line ends, a mark at its start, composed letters", () => {
  const text = fs.readFileSync(at("tidewell", "press.md"), "utf8");
  const wanted = press(text).press;
  for (const other of [text.replace(/\n/g, "\r\n"), text.replace(/\n/g, "\r"), `\ufeff${text}`])
    assert.deepEqual(press(other).press, wanted);
});

test("all words that go out are told with the line they stand in, the name too", () => {
  for (const name of NAMES) {
    const text = fs.readFileSync(at(name, "press.md"), "utf8");
    const words = wordsOf(press(text).press, null, { press: "press.md", release: null });
    const lines = text.split("\n");
    for (const { what, at: line } of words) assert.ok(line >= 1 && line <= lines.length, `${name}, ${what}: line ${line}`);
    const [first] = words;
    assert.deepEqual([first.what, lines[first.at - 1]], ["the name", `# ${first.text}`]);
  }
});

test("remarks, HTML and another tool's settings are left out and said, and every line keeps its number", () => {
  const text = [
    "---",
    "title: Lanternfish",
    "---",
    "# Lanternfish One",
    "A light.<br>",
    "",
    "<!-- ask Ada",
    "about this -->",
    "## Facts",
    "- Price: 89 <b>euros</b>",
    "- Weight: tbd",
    "%% a remark %%",
    "[//]: # (another)",
  ].join("\n");
  const { press: found, faults, notes } = press(text);
  assert.deepEqual([found.name, found.nameAt, found.line, found.lineAt], ["Lanternfish One", 4, "A light.", 5]);
  assert.deepEqual(found.facts[0], { label: "Price", value: "89 euros", at: 10 });
  assert.deepEqual(
    faults.map(({ line }) => line),
    [11],
  );
  assert.match(notes.map(({ words }) => words).join("\n"), /settings between two --- [^]*left out/);
  assert.ok(notes.every(({ about }) => about === "read"));
});

test("an embargo among the words that go out unseen is kept with its line, as nobody would see that it was meant", () => {
  const release = (text) => ({ press: readRelease(text, { file: "release.md" }).release });
  const top = "---\ntitle: One\nembargo: 3 March 2027, 8:00\n---\n<!-- ask Ada -->\n<!-- under embargo until Tuesday -->\n";
  for (const read of [press, release]) {
    const { aside } = read(`${top}# Lanternfish One\nA light.\n\n## Facts\n- Price: 89 euros\n`).press;
    assert.deepEqual(aside.map(({ where, at }) => [where, at]), [["the settings at the top", 3], ["a remark", 6]]);
  }
});

test("any name of an embargo as the label of a fact is refused, of whatever kind it seems to be", () => {
  const refused = 'an embargo is no fact, it would stand on the page; give it as "embargo" and take the line out';
  const factOf = (line) => press(`# Lanternfish One\nA light.\n\n## Facts\n- Price: 89 euros\n- ${line}\n`).faults;
  for (const line of ["Embargo on reviews: 3 March 2027, 08:00", "Trade embargo until: 3 March 2027", "Embargo: none", "Embargo: Tuesday"])
    assert.ok(factOf(line).some(({ words }) => words.endsWith(refused)), line);
  assert.deepEqual(factOf("Publisher: Tidewell"), []);
});

test("a heading with nothing under it is left out and said", () => {
  const { press: found, faults, notes, needs } = press("# Lanternfish One\nA light.\n\n## Facts\n- Price: 89 euros\n\n## Quotes\n");
  assert.deepEqual([found.order, Object.keys(found.heads), faults, needs], [["facts"], ["facts"], [], null]);
  assert.deepEqual(
    notes.map(({ words, line }) => `${line}: ${words}`),
    ['7: "## Quotes" has nothing under it and was left out.'],
  );
});

test("a kit has facts, pictures or texts, and what is missing is told for a call without a release", () => {
  const missing = (body) => press(`# Lanternfish One\nA light.\n\n${body}`).needs?.words;
  assert.match(
    missing("## Press contact\npress@lanternfish.example"),
    /^nothing to give to a writer yet; add "## Facts", "## Pictures" or "## Texts", or/,
  );
  assert.match(missing("## Pressekontakt\npresse@lanternfish.example"), /add "## Fakten", "## Bilder" or "## Texte"/);
  assert.match(missing("## Facts\n"), /^nothing to give/);
  for (const body of [
    "## Facts\n- Price: 89 euros",
    "## Facts\n- Price: tbd",
    "## Pictures\n![A light](a.jpg)",
    "## Short\nA light.",
    "## Weather\nRain.",
  ])
    assert.equal(missing(body), undefined, body);
});

test("every line of words that goes out has its place, its file and its line", () => {
  const read = (file) => fs.readFileSync(at("lanternfish", file), "utf8");
  const lines = wordsOf(press(read("press.md")).press, readRelease(read("release.md"), { file: "release.md" }).release, {
    press: "press.md",
    release: "news.md",
  });
  const of = (what) => lines.filter((one) => one.what === what);
  assert.deepEqual(of('the fact "Price"'), [{ what: 'the fact "Price"', file: "press.md", at: 11, text: "Price: 89 euros" }]);
  assert.equal(of("the sentence").length, 1);
  assert.ok(of("the caption of rain.jpg").length === 1 && of("the credit of rain.jpg").length === 1);
  assert.ok(of("the release").length > 5 && of("the release").every(({ file, at: line }) => file === "news.md" && line > 0));
  const all = lines.map(({ text }) => text).join("\n");
  for (const words of [
    "Marit de Wolde, founder",
    "Wheel Post, 4 February 2027",
    "Built bicycles for eleven years",
    "Nederlands",
    "the lens",
    "40 seconds",
  ])
    assert.ok(all.includes(words), words);
  assert.ok(lines.every(({ text, what }) => text && what && !text.includes("**")));
});
