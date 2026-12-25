"use strict";

// test/helpers.js: a bound on reading time is so many milliseconds, and on a slower computer as
// many plain passes over a long text as those took where it was set.

const assert = require("node:assert/strict");
const test = require("node:test");
const { asSlow, inTime, overMs } = require("./helpers");
const { plainPass } = require("./fixtures/plain-pass");

test("a bound grows with the time one plain pass takes here and never falls under its number", () => {
  const pass = () => plainPass(1 << 24);
  assert.ok(asSlow(200) >= 200);
  // plainPass() goes over the text twice. A bound of 250 stands for five passes or 250 ms, one of 10
  // for a fifth of a pass or 10 ms: both hold on a computer of any speed that is slower than twenty of these.
  assert.ok(inTime(250, pass));
  assert.equal(overMs(250, pass), 0);
  assert.ok(!inTime(10, pass));
  assert.ok(overMs(10, pass) > 10);
});
