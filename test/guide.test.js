"use strict";

// SKILL.md, README.md and --help against the kit: each example is a call the kit takes and a
// press.md it reads, each option stands in all three, and each message quoted is one it says.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { CLI, LIB, cli } = require("./helpers");
const { build, readObject } = require(CLI);
const { readPress } = require(path.join(LIB, "pressmd"));

const HELP = cli(["--help"]).stdout;
const ROOT = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(ROOT, name), "utf8");
const SKILL = read("skills/easypresskit/SKILL.md");
const README = read("README.md");
const blocks = (text, kind) => [...text.matchAll(new RegExp(`^\`\`\`${kind}\\n([^]*?)\\n\`\`\`$`, "gm"))].map(([, inside]) => inside);
const sources = [CLI, ...fs.readdirSync(LIB).map((name) => path.join(LIB, name))].map((file) => fs.readFileSync(file, "utf8"));
const code = sources.join("\n").replaceAll("${press}", "press.md").replaceAll("${job.names.press}", "press.md");

test("each call of the guide and the README is one the kit takes, with nothing that is not a parameter", () => {
  const calls = [...blocks(SKILL, "json"), ...blocks(README, "json")];
  assert.ok(calls.length >= 5, String(calls.length));
  for (const text of calls) assert.ok(["make", "check"].includes(build(readObject(JSON.parse(text))).use), text);
});

test("each press.md of the guide and the README is read without a fault and with all its parts", () => {
  for (const [name, text] of [["SKILL.md", SKILL], ["README.md", README]]) {
    const [example] = blocks(text, "markdown");
    const { press, faults, notes } = readPress(example, { file: "press.md" });
    assert.deepEqual([faults, notes], [[], []], name);
    assert.equal(press.name, "Lanternfish One");
    for (const part of ["contacts", "facts", "pictures", "logos"]) assert.ok(press[part].length, `${name}: ${part}`);
  }
});

test("every option of --help stands in the README and in the guide by its name", () => {
  const flags = [...new Set(HELP.match(/(?<=^ {2,6})--[a-z-]+(?= |$)/gm))].filter((flag) => flag !== "--help" && flag !== "--version");
  assert.ok(flags.length >= 14, flags.join(", "));
  for (const flag of flags) {
    assert.ok(README.includes(flag), `README.md: ${flag}`);
    assert.ok(new RegExp(`["\`]${flag.slice(2)}["\`]`).test(SKILL), `SKILL.md: ${flag.slice(2)}`);
  }
});

test("each message the guide quotes under When it goes wrong is one the kit says", () => {
  const [, part] = /^## When it goes wrong\n([^]*?)^## /m.exec(SKILL);
  const quoted = [...part.matchAll(/^- (.*?):/gm)].flatMap(([, start]) => [...start.matchAll(/"([^"]+)"/g)].map(([, words]) => words));
  assert.ok(quoted.length >= 10, String(quoted.length));
  for (const words of quoted)
    for (const piece of words.split(/ ?\.\.\.,? ?/).filter(Boolean)) assert.ok(code.includes(piece), piece);
});

test("the guide and the README hold no dash but a hyphen, no claim of being alone and no sign a screen does not show", () => {
  for (const [name, text] of [["SKILL.md", SKILL], ["README.md", README], ["--help", HELP]]) {
    assert.doesNotMatch(text, /[\u2012-\u2015]/, name);
    assert.doesNotMatch(text, /\bthe only\b/i, name);
    assert.doesNotMatch(text, /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/, name);
  }
  // What a list of skills shows of it.
  const [, about] = /^description: (.*)$/m.exec(SKILL);
  assert.ok(about.length <= 1024, String(about.length));
});
