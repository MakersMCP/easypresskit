"use strict";

// lib/faults.js: how what has to be put right is told, on one line and as a list.

const assert = require("node:assert/strict");
const test = require("node:test");
const { MOST, ABOUT, fault, note, Faults, refusal, stopAt, oneLine, asList } = require("../skills/easypresskit/scripts/lib/faults");

test("faults are told text by text and line by line, those of the call last, each with its place, and each once", () => {
  const faults = [
    fault("is no day", { file: "press.md", line: 14 }),
    fault('paper: "a5" is none'),
    fault("names no file", { file: "press.md", line: 9 }),
    fault("has no headline", { file: "release.md" }),
    fault("names no file", { file: "press.md", line: 9 }),
    fault("is too long", { file: "press.md" }),
  ];
  assert.equal(
    oneLine(faults),
    'press.md: is too long; press.md line 9: names no file; press.md line 14: is no day; release.md: has no headline; paper: "a5" is none',
  );
  assert.equal(asList(faults)[0], "Nothing was made. 5 things have to change:");
  assert.equal(asList(faults)[2], "- press.md line 9: names no file");
  assert.equal(asList(faults, "Nothing was read")[0], "Nothing was read. 5 things have to change:");
  assert.deepEqual(asList([faults[0]]), ["Nothing was made. 1 thing has to change:", "- press.md line 14: is no day"]);
});

test(
  "one fault of the call stands alone, as a sibling's refusal does, and of many the first 20 are told with " + "how many more there are",
  () => {
    assert.deepEqual(asList([fault('There is no file "a.md"')]), ['There is no file "a.md"']);
    const many = Array.from({ length: MOST + 7 }, (_, i) => fault("does not do", { file: "press.md", line: i * 3 + 1 }));
    assert.equal(asList(many).length, MOST + 2);
    assert.match(asList(many).join("\n"), /^Nothing was made\. 27 things .*\n[\s\S]*\n- press\.md line 58: does not do\n- and 7 more$/);
    assert.match(oneLine(many), /; and 7 more$/);
  },
);

test(
  "stopAt throws all faults there are in one error and nothing where there are none, and a note is about " +
    "one of the words the report knows",
  () => {
    stopAt([]);
    assert.throws(
      () => stopAt([fault("a"), fault("b")]),
      (err) => err instanceof Faults && err.faults.length === 2 && err.message === "a; b",
    );
    assert.deepEqual(refusal("a", { file: "press.md" }).faults, [{ words: "a", file: "press.md", line: null }]);
    assert.deepEqual(note("gap", "no price", { file: "press.md", line: 3 }), {
      about: "gap",
      words: "no price",
      file: "press.md",
      line: 3,
    });
    assert.throws(() => note("weather", "rain"), /^Error: no note is about weather$/);
    assert.equal(new Set(ABOUT).size, ABOUT.length);
  },
);
