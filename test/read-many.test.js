"use strict";

// Every two signs in turn, thousands of parts of a kind, and long lines of numbers and
// days: nothing makes a reader fall, and nothing takes time by its square. Beside
// read-time.test.js, so that neither file takes a minute.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, inTime } = require("./helpers");
const { readPress } = require(path.join(LIB, "pressmd"));
const { readRelease } = require(path.join(LIB, "releasemd"));
const { numbersIn } = require(path.join(LIB, "quantity"));
const { hoursOf } = require(path.join(LIB, "embargo"));
const { gapsOf } = require(path.join(LIB, "gaps"));
const { holdFacts } = require(path.join(LIB, "facts"));
const { SIGNS, LENGTH, slowest } = require("./walks");

// In milliseconds, and more on a slower computer (helpers.js).
const MOST_MS = 400;

test("no two signs in turn make a reader fall, in any part", { timeout: 180_000 }, () => {
  const parts = [
    "Contact",
    "Facts",
    "Pictures",
    "Logos",
    "Texts",
    "Texts\n### Short",
    "People\n### Ada",
    "Quotes",
    "Film",
    "Coverage",
    "Terms",
    "Other languages",
  ];
  const press = (text) => `# A\nA light.\n\n${parts.map((part) => `## ${part}\n${text}`).join("\n\n")}`;
  for (const one of SIGNS) {
    for (const part of parts)
      assert.doesNotThrow(() => readPress(`# A\nA light.\n\n## ${part}\n${one}`, { file: "press.md" }), `${part} ${one}`);
    for (const other of SIGNS) {
      const text = (one + other).repeat(3);
      assert.doesNotThrow(() => readPress(press(text), { file: "press.md" }), JSON.stringify(text));
      for (const release of [text, `# A\n${text}`])
        assert.doesNotThrow(() => readRelease(release, { file: "release.md" }), JSON.stringify(release));
    }
  }
});

test("the slowest forms of a press.md are read in 400 ms, and past 400 facts a line is counted and no more", () => {
  const facts = (line, many) => `# A\n\nB.\n\n## Facts\n\n${line.repeat(many)}`;
  for (const line of ["*:\n", "-:\n", "_:\n", ":\n", "- a: b\n"]) {
    const text = facts(line, Math.floor(99_000 / line.length));
    assert.ok(inTime(MOST_MS, () => readPress(text, { file: "press.md" })), JSON.stringify(line));
  }
  const read = (many) => readPress(facts("*:\n", many), { file: "press.md" }).faults.map(({ words }) => words);
  assert.equal(read(400).filter((words) => words.endsWith("leave the line out, the answer names what writers will miss")).length, 400);
  const more = read(500);
  assert.ok(more.includes("500 facts stand here, 40 at most"), more.at(-1));
  assert.equal(more.length, read(400).length);
});

test(
  "thousands of facts, headings, texts, pictures and quotes are refused in a moment, each with a name of its own",
  { timeout: 180_000 },
  () => {
    const lines = {
      Facts: (i) => `- Label ${i}: ${i} g`,
      Pictures: (i) => `![Light ${i}](${i}.jpg)\n![)`,
      Texts: (i) => `### Text ${i}\nWords.\n![A](a.jpg)`,
      People: (i) => `### Ada ${i}\nWords.`,
      Quotes: (i) => `> It opens ${i}.\n> Ada Lind\n`,
      Coverage: (i) => `- "Light ${i}", Wheel Post`,
      Contact: (i) => `Ada ${i}, ada${i}@lanternfish.example\n`,
      Terms: (i) => `## Heading ${i}\n`,
    };
    const texts = Object.entries(lines).map(([part, line]) => [
      part,
      `# A\nA light.\n\n## ${part}\n${Array.from({ length: 4_000 }, (_, i) => line(i)).join("\n")}`,
    ]);
    const read = (text) => assert.ok(readPress(text, { file: "press.md" }).faults.length > 0);
    assert.deepEqual(slowest(texts, read), []);
  },
);

test("the days of a long line are found in time that grows with it", { timeout: 180_000 }, () => {
  const texts = ["March 2027 ", "3.3.27, "].map((day) => [day, day.repeat(50_000)]);
  assert.deepEqual(
    slowest(texts, (text) => assert.equal(numbersIn(text).length, 50_000)),
    [],
  );
});

// What the reader lets through is then read for hours, days, numbers and facts.
const PRESS = readPress("# A\nA light.\n\n## Facts\n- Price: 89 euros a month\n- Founded: 3 March 2023\n", { file: "press.md" }).press;
const WORDS = [
  "1",
  "1 ",
  "1,",
  "1.",
  "1:",
  "1/",
  "1-",
  "1 x",
  "a ",
  "3 March ",
  "3 March 2027 ",
  "March 2027 ",
  "3.3.27, ",
  "3.3.",
  "until ",
  "embargo ",
  "€",
  "€1",
  "89 euros ",
  "one ",
  "日",
  "1月",
  "8:0",
  "am ",
  "St. ",
  "a. ",
  "is ",
  "not ",
];

test("20,000 bytes of numbers, days and hours are searched in a moment, as a release and as a line of a page", { timeout: 180_000 }, () => {
  // A number costs more than a sign, and the longest text of a press.md has 6,000 letters.
  const texts = [...SIGNS, ...WORDS].map((sign) => [JSON.stringify(sign), sign.repeat(Math.ceil(LENGTH / 5 / sign.length))]);
  assert.deepEqual(
    slowest(texts, (text) => numbersIn(text, "en")),
    [],
  );
  const names = { press: "press.md", release: "release.md" };
  const read = (text) => {
    const release = { title: "A", sub: "", when: [{ text, at: 1 }], blocks: [{ k: "p", text, at: 1 }], text };
    hoursOf({ press: PRESS, release, names, call: {}, embargo: null, earlier: [], now: Date.UTC(2026, 11, 24) });
    holdFacts(PRESS, { site: null, release, lang: "en" });
    gapsOf({ ...PRESS, facts: [{ label: text, value: text, at: 1 }] }, { found: {}, lang: "en" });
  };
  assert.deepEqual(slowest(texts, read), []);
});
