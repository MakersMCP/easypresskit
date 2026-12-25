"use strict";

// A second and a third call of one kit, each a whole run: what was asked once is not asked again.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { WITHOUT_CHROME } = require("./helpers");
const { smallKit, make, well, lineWith, SMALL, TALL } = require("./whole");

const chrome = { skip: WITHOUT_CHROME, timeout: 120_000 };
const PEOPLE = "Are people to be seen in these pictures, and did they agree to be shown?";
const GAPS = ["day of sale", "founding year", "seat", "a logo for dark grounds", "what may be done with the pictures and texts"];
const recordOf = (kit) => JSON.parse(fs.readFileSync(path.join(kit, "presskit.json"), "utf8"));
const callIn = (out) => JSON.parse(out.trim().split("\n").at(-1));

test("what an earlier kit asked is not asked again in a second and a third call, and a new picture is asked about alone", chrome, () => {
  const at = smallKit("again");
  const first = well(make(at, { out: "one" }));
  assert.deepEqual(lineWith(first.out, PEOPLE), [`${PEOPLE} handlebar.jpg`]);
  assert.equal(lineWith(first.out, "less than 2,480 pixels").length, 1);
  assert.equal(lineWith(first.out, "Still not given").length, 0);

  const second = well(make(at, { before: "one", out: "two" }));
  for (const words of [PEOPLE, "2,480", "Ask or look", "in print, not for a full page"])
    assert.deepEqual(lineWith(second.out, words), [], words);
  assert.deepEqual(lineWith(second.out, "Still not given"), [`Still not given: ${GAPS.join(", ")}`]);
  assert.doesNotMatch(second.out, /: add "/);
  const report = fs.readFileSync(path.join(second.kit, "PRESSKIT.md"), "utf8");
  assert.ok(report.includes(`- Still not given: ${GAPS.join(", ")}\n`) && !report.includes(PEOPLE));
  // The record has all of it as it was, for the call after this one.
  assert.deepEqual([recordOf(second.kit).gaps, recordOf(second.kit).ask], [recordOf(first.kit).gaps, recordOf(first.kit).ask]);

  fs.writeFileSync(path.join(at, "tall.jpg"), TALL);
  fs.writeFileSync(path.join(at, "press.md"), SMALL.replace("- Weight", "- On sale from: 3 March 2027\n- Weight")
    .replace("\n## Logos", "![At the workshop door](tall.jpg)\n\n## Logos"));
  const third = well(make(at, { ...callIn(second.out), out: "three" }));
  assert.deepEqual(lineWith(third.out, PEOPLE), [`${PEOPLE} tall.jpg`]);
  assert.deepEqual(lineWith(third.out, "who took"), ['who took tall.jpg: add "Photo: name" behind the file\'s name']);
  assert.deepEqual(lineWith(third.out, "Still not given"), [`Still not given: ${GAPS.slice(1).join(", ")}`]);
});
