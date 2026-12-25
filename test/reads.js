"use strict";

// What was read in a press.md or a release, a line for each thing, for tests that hold a
// reading as a person would judge it: test/fixtures/b/people/*.md beside reads.json.

const path = require("node:path");
const { LIB } = require("./helpers");
const { readPress } = require(path.join(LIB, "pressmd"));
const { readRelease } = require(path.join(LIB, "releasemd"));

const joined = (...parts) => parts.map((part) => part || "").join(" | ");
const blockOf = ({ k, text, items, quote, by }) => `${k} ${items ? items.join(" / ") : quote !== undefined ? joined(quote, by) : text}`;
const told = ({ faults, notes }) => ({
  faults: faults.map(({ line, words }) => `${line}: ${words}`),
  notes: notes.map(({ words }) => words),
});

function pressReads(text) {
  const read = readPress(text, { file: "press.md" });
  const { press } = read;
  const lines = [`${press.name} | ${press.line}`];
  const add = (what, all, say) => lines.push(...all.map((one) => `${what}: ${say(one)}`));
  add("contact", press.contacts, ({ name, role, mail, phone, tel, when }) => joined(name, role, mail, phone, tel, when));
  add("beside the contact", press.contactWords, blockOf);
  add("fact", press.facts, ({ label, value }) => joined(label, value));
  add("picture", press.pictures, ({ ref, caption, credit }) => joined(ref, caption, credit));
  add("logo", press.logos, ({ ref, caption, credit }) => joined(ref, caption, credit));
  for (const { title, blocks } of press.texts) add(`text ${title}`, blocks, blockOf);
  add("person", press.people, ({ name, role, portrait, blocks }) =>
    joined(name, role, portrait && portrait.ref, blocks.map(blockOf).join(" ")),
  );
  add("quote", press.quotes, ({ quote, by }) => joined(quote, by));
  add("film", [press.film].filter(Boolean), ({ ref, caption, credit }) => joined(ref, caption, credit));
  add("article", press.coverage, ({ title, to, rest }) => joined(title, to, rest));
  add("terms", press.terms, blockOf);
  add("language", press.languages, ({ title, to }) => joined(title, to));
  return { reads: lines, ...told(read) };
}

function releaseReads(text) {
  const read = readRelease(text, { file: "release.md" });
  const { when, head, sub, blocks } = read.release;
  return {
    reads: [...when.map((one) => `before: ${one.text}`), `headline: ${head}`, ...(sub ? [`under it: ${sub}`] : []), ...blocks.map(blockOf)],
    ...told(read),
  };
}

module.exports = { pressReads, releaseReads };
