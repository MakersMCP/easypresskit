"use strict";

// Every refusal of a press.md and of a release: its line, what to do, and that nothing it
// says quotes a value, a quote or a contact, as the file a call names can be another one
// than a press.md. faults.json holds the texts with the words of each refusal.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { pressReads, releaseReads } = require("./reads");

const all = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "b", "faults.json"), "utf8"));
const read = { press: pressReads, release: releaseReads };
const NAME = "# Lanternfish One\nA light.\n\n";

for (const { what, in: where, text, faults } of all)
  test(`refused in a ${where === "press" ? "press.md" : "release"}: ${what}`, () => {
    assert.ok(faults.length > 0);
    assert.deepEqual(read[where](text).faults, faults);
  });

test("a refusal gives a line and has neither a full stop nor a long dash", () => {
  for (const { what, in: where, text } of all)
    for (const fault of read[where](text).faults) {
      assert.match(fault, /^[1-9]\d*: /, what);
      assert.doesNotMatch(fault, /[^.]\.$|[\u2013\u2014]/, what);
    }
});

test("no refusal quotes a value, a quote or a contact", () => {
  const word = "Quillfeather";
  const inside = [
    `## Facts\n- Price: ${word} ${"and more ".repeat(40)}`,
    `## Facts\n${word} is a light.`,
    `## Facts\n- ${word} is a light`,
    `## Facts\n- Price: ${word}\n- Price: ${word}`,
    `## Facts\n| ${word} | b |\n|---|---|\n| c | d |`,
    `## Facts\n- Embargo: ${word} 3 March`,
    `## Quotes\n> ${word} is the first light that I could open, and I have had four of them in all.`,
    `## Quotes\n> ${word}\n>\n`,
    `## Press contact\n${word}`,
    `## Press contact\n${word}, ${word}@lanternfish`,
    `## Press contact\n${word}, ada@${word}.example\nBen, ben@${word}.example`,
    `## Press contact\n${word}, ada@${word}.example, ${`${word} `.repeat(40)}`,
    `## People\n${word} is the founder.`,
    `## Coverage\n${word} wrote about us.`,
    `## Texts\n### Short\nSee http://localhost/${word}`,
    `## Texts\n### Short\nSee https://${word}:${word}@lanternfish.example/`,
    `## Film\n${word} has a film.`,
    `## Pictures\n${word} took these.\n![A light](a.jpg)`,
    `${word} is one more paragraph.\n\n## Facts\n- Price: 9 euros`,
  ];
  for (const body of inside) {
    const { faults } = pressReads(NAME + body);
    assert.ok(faults.length > 0, body);
    assert.ok(!faults.join("\n").includes(word), `${body}\n${faults}`);
  }
});

test("the bounds stand where they are told: 40 facts, 30 pictures, 10 texts, 12 people, 3 contacts, 1,500 words", () => {
  const of = (count, line) => Array.from({ length: count }, (_, i) => line(i)).join("\n");
  const parts = [
    ["Facts", 40, (i) => `- Label ${i}: ${i + 100} g`, "41 facts stand here, 40 at most"],
    ["Pictures", 30, (i) => `![Light ${i}](${i}a.jpg)`, "31 pictures stand here, 30 at most"],
    ["Logos", 8, (i) => `![Logo ${i}](${i}a.svg)`, "9 logos stand here, 8 at most"],
    ["Texts", 10, (i) => `### Text ${i}\nWords.`, "11 texts stand here, 10 at most"],
    ["People", 12, (i) => `### Ada ${i}`, "13 people stand here, 12 at most"],
    ["Quotes", 12, (i) => `> It opens ${i}.\n> Ada Lind\n`, "13 quotes stand here, 12 at most"],
    ["Coverage", 30, (i) => `- "Light ${i}", Wheel Post`, "31 articles stand here, 30 at most"],
    ["Other languages", 12, (i) => `- [Language ${i}](https://lanternfish.example/${i})`, "13 languages stand here, 12 at most"],
    ["Press contact", 3, (i) => `- ada${i}@lanternfish.example`, "4 people stand under the press contact, 3 at most"],
  ];
  for (const [heading, most, line, words] of parts) {
    const faults = (count) => pressReads(`${NAME}## ${heading}\n${of(count, line)}\n`).faults.map((one) => one.replace(/^\d+: /, ""));
    assert.deepEqual([faults(most), faults(most + 1)], [[], [words]], heading);
  }
  const words = (count) => releaseReads(`# A light\n\n${"word ".repeat(count - 2)}`).faults;
  assert.deepEqual([words(1500), words(1501)], [[], ["null: the release has 1,501 words, 1,500 at most"]]);
});

test("letters are counted to the last one, for a name, a sentence, a label, a value, a caption, a credit, a title and a text", () => {
  const x = (count) => "x".repeat(count);
  const facts = "\n## Facts\n- Price: 89 euros";
  const cases = [
    [60, (n) => `# ${x(n)}\nA light.\n${facts}`, "the name has 61 letters, 60 at most"],
    [240, (n) => `# Lanternfish\n${x(n)}\n${facts}`, "the sentence under the name has 241 letters, 240 at most"],
    [60, (n) => `${NAME}## Facts\n- ${x(n)}: 9 g`, "the label of this fact has 61 letters, 60 at most"],
    [240, (n) => `${NAME}## Facts\n- Price: ${"v".repeat(n)}`, 'the value of "Price" has 241 letters, 240 at most'],
    [300, (n) => `${NAME}## Pictures\n![${x(n)}](a.jpg)`, "the words on this picture have 301 letters, 300 at most"],
    [120, (n) => `${NAME}## Pictures\n![A light](a.jpg "${"v".repeat(n)}")`, "the credit has 121 letters, 120 at most"],
    [80, (n) => `${NAME}## Texts\n### ${x(n)}\nA light.`, "the title of this text has 81 letters, 80 at most"],
    [6000, (n) => `${NAME}## Texts\n### Long\n${x(n)}`, 'the text "Long" has 6,001 letters, 6,000 at most'],
  ];
  for (const [most, write, words] of cases) {
    const faults = (count) => pressReads(write(count)).faults.map((one) => one.replace(/^\d+: /, ""));
    assert.deepEqual([faults(most), faults(most + 1)], [[], [words]]);
  }
  assert.deepEqual(releaseReads(`# ${x(200)}\n\nUtrecht.`).faults, []);
});

test("faults come in the order of their lines, and the parts are listed at the first unknown heading alone", () => {
  const { faults } = pressReads(`${NAME}## Weather\nRain.\n\n## Facts\n- Price: tbd\n\n## Awards\nOne.\n\n# Another`);
  assert.deepEqual(
    faults.map((one) => Number(one.split(":")[0])),
    [4, 8, 10, 13],
  );
  assert.deepEqual(
    faults.map((one) => one.includes("the parts are contact")),
    [true, false, false, false],
  );
});
