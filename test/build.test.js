"use strict";

// How a call is taken: both readers, the flags and the parameters, make the same call or
// refuse it in the same words, and nothing in it opens a file.

const assert = require("node:assert/strict");
const test = require("node:test");
// The readers of the words are stood in for: what they find is their own tests'.
require("./fixtures/stand-ins");
const { REFUSALS, TAKEN, TEXTS, DEFAULTS, argvOf } = require("./cases");
const { parse, readArgv, readObject, build, isText, USAGE, VALUED_NAMES } = require("../skills/easypresskit/scripts/easypresskit");

const fromParams = (object) => build(readObject(object));
const refused = (run) => {
  try {
    return `taken: ${JSON.stringify(run())}`;
  } catch (err) {
    return err.message;
  }
};
const says = (words, expected) => (typeof expected === "string" ? assert.equal(words, expected) : assert.match(words, expected));

test("each wrong call is refused in the kit's words, on one line, the same through the parameters and the flags", () => {
  for (const [params, expected, only] of REFUSALS) {
    const said = refused(() => fromParams(params));
    says(said, expected);
    assert.ok(said.length < 700 && !said.includes("\n"), said);
    if (only) continue;
    // The example is the parameters' object for one and a command for the other.
    const plain = (text) => text.replace(/for example: .*$/, "");
    assert.equal(plain(refused(() => parse(argvOf(params)))), plain(said));
  }
});

test("each right call makes the call the contract names, the same through the parameters and the flags", () => {
  for (const [params, more, only] of [...TAKEN, ...TEXTS]) {
    const want = { ...DEFAULTS, ...more };
    assert.deepEqual(fromParams(params), want, JSON.stringify(params));
    if (!only) assert.deepEqual(parse(argvOf(params)), want, JSON.stringify(params));
  }
});

test(
  "on the command line a flag takes the next word, --files once for each place, press.md is the word that " +
    "is no option, and what is wrong there alone is said",
  () => {
    assert.deepEqual(parse(["a.md", "--files", "a, b", "--paper", "letter", "--files", "c"]), {
      ...DEFAULTS,
      files: ["a, b", "c"],
      paper: "letter",
    });
    assert.deepEqual(parse(["--out=--there", "a.md"]).out, "--there");
    assert.deepEqual(parse(["--", "-a.md"]).press, { file: "-a.md" });
    for (const [argv, expected] of [
      [["a.md", "--brand"], "--brand needs a value"],
      [["a.md", "--out="], "--out needs a value"],
      [["a.md", "--brand", "--json"], "--brand needs a value"],
      [["a.md", "b.md"], "Give one press.md, and 2 were given: a.md, b.md; put all into one file, or quote a text"],
      [["--press", "a.md"], "Unknown option: --press; Give one press.md, "],
      [["a.md", "-x"], "Unknown option: -x"],
      [["a.md", "-wat=//ada:word@files.example/x"], "Unknown option: -wat"],
    ])
      assert.ok(refused(() => parse(argv)).startsWith(expected.split("; Give")[0]), `${argv}: ${refused(() => parse(argv))}`);
    // Help and version ask nothing more of the call.
    assert.equal(parse(["--help", "a.md", "b.md"]).use, "help");
    assert.equal(build(readArgv(["-v"])).use, "version");
  },
);

test("a member the parameters lack is told by its name, with all there are once, a wrong kind and an empty value beside it", () => {
  const all = "press, release, embargo, brand, fonts, files, page, lang, labels, paper, as-of, before, check, out, page-zip, json";
  assert.equal(
    refused(() => fromParams({ press: "a.md", as_of: "2027-02-01", paper: 5, brand: "", page_zip: true, out: "a\0b" })),
    `Unknown option: as_of; paper takes a text, not 5; brand needs a value; Unknown option: page_zip; the parameters are ${all}; ` +
      "out holds a NUL character, which no file's name and no words hold",
  );
  for (const name of ["__proto__", "constructor", "toString"]) {
    assert.match(
      refused(() => fromParams(JSON.parse(`{"press": "a.md", "${name}": 1}`))),
      new RegExp(`^Unknown option: ${name}; `),
    );
  }
  assert.equal(
    refused(() => fromParams({ help: true, press: "a.md" })),
    "--help is not an option of the parameters; see easypresskit --help",
  );
});

test('a text with a line break, or that begins with "# ", is the text itself, and anything else a file\'s name', () => {
  for (const text of ["# One", "\ufeff# One", "One\nTwo", "One\r\nTwo", "One\u2028Two"]) assert.equal(isText(text), true, text);
  for (const name of ["press.md", "#one.md", "#", "One", "## One", "- one.md", " # One", "a # b"]) assert.equal(isText(name), false, name);
});

test(
  "what is wrong in words given as a text is told with the call's own faults, by line, and a text or a " +
    "line past its bound is not read",
  () => {
    assert.equal(
      refused(() => fromParams({ press: "# One\nFAULT\n\nFAULT", paper: "a5", embargo: "tomorrow" })),
      'press.md line 2: does not do; press.md line 4: does not do; paper: "a5" is none; there are a4 and letter; ' +
        'embargo: write it as "2027-03-03 08:00 Europe/Istanbul"',
    );
    assert.equal(
      refused(() => fromParams({ press: `# ${"a".repeat(1e5)}\nFAULT` })),
      "press.md: it holds 100,008 bytes, and 100,000 are the most",
    );
    assert.equal(
      refused(() => fromParams({ press: "a.md", release: `# One\n\n${"a".repeat(8001)}` })),
      "release.md line 3: it is 8,001 characters long, and 8,000 are the most; part it with empty lines",
    );
    assert.equal(refused(() => fromParams({ press: `# One\n${"a".repeat(8000)}` })).startsWith("taken"), true);
  },
);

test("the usage names every option and no other, and what the parameters take beside them, in lines of 80 characters at most", () => {
  for (const name of VALUED_NAMES) assert.match(USAGE, new RegExp(`^  --${name} <`, "m"));
  const named = new Set([...USAGE.matchAll(/--([a-z][a-z-]*)/g)].map((m) => m[1]));
  assert.deepEqual([...named].filter((name) => !VALUED_NAMES.includes(name)).sort(), [
    "help",
    "json",
    "page-zip",
    "params",
    "params-once",
    "version",
  ]);
  for (const line of USAGE.split("\n")) assert.ok(line.length <= 80, line);
  assert.doesNotMatch(USAGE, /[\u2013\u2014]/);
  // Every example of the parameters in it is a call.
  const examples = USAGE.match(/\{"[^]*?\}/g).map((text) => JSON.parse(text.replace(/\n/g, " ")));
  assert.ok(examples.length > 0);
  for (const example of examples) assert.ok(["make", "check"].includes(fromParams(example).use));
});
