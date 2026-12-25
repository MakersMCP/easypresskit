"use strict";

// Reading takes time in proportion to length, whatever the text is made of. 100,000 bytes
// of any sign are read in about a fifth of a second here, and in under 800 ms on a slower
// computer. What a pattern would go back over is what this finds, so each sign stands
// where the text is read as Markdown, as a contact, as a quote, as a text and as a fact.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { readPress } = require(path.join(LIB, "pressmd"));
const { readRelease } = require(path.join(LIB, "releasemd"));
const { SIGNS, LENGTH, slowest } = require("./walks");

const WHERE = {
  "as it is": (text) => text,
  "under the contact": (text) => `# A\nA light.\n\n## Contact\n${text}`,
  "under the quotes": (text) => `# A\nA light.\n\n## Quotes\n${text}`,
  "under the texts": (text) => `# A\nA light.\n\n## Texts\n${text}`,
  "under the facts": (text) => `# A\nA light.\n\n## Facts\n${text}`,
  "in a picture's line": (text) => `# A\nA light.\n\n## Pictures\n![${text}](a.jpg)`,
};

for (const [where, put] of Object.entries(WHERE))
  test(`100,000 bytes of any sign are read in a moment, ${where}`, { timeout: 180_000 }, () => {
    const texts = SIGNS.map((sign) => [JSON.stringify(sign), put(sign.repeat(Math.ceil(LENGTH / sign.length) | 1))]);
    assert.deepEqual(
      slowest(texts, (text) => readPress(text, { file: "press.md" })),
      [],
    );
    assert.deepEqual(
      slowest(texts, (text) => readRelease(text, { file: "release.md" })),
      [],
    );
  });
