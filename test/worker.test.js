"use strict";

// lib/worker.js: a reader in a thread of its own that is really ended at its time,
// whatever it is in the middle of.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { readInThread, TIME } = require(path.join(LIB, "worker"));

const FILE = path.join(__dirname, "fixtures", "slow-reader.js");
const failed = (run) =>
  run.then(
    () => assert.fail("it gave an answer"),
    (err) => err,
  );

test("a reader gives in its own thread what it would give here, and its faults and errors come through", async () => {
  const { given, thread } = await readInThread(FILE, "gives", ["a text", { file: "press.md" }]);
  assert.deepEqual(given, ["a text", { file: "press.md" }]);
  assert.notEqual(thread, 0);
  // One of the kit's own is named by its file in lib/.
  assert.equal((await readInThread("days.js", "days", ["3 March 2027"]))[0].iso[0], "2027-03-03");
  const wrong = await failed(readInThread(FILE, "faults", []));
  assert.equal(wrong.message, "press.md line 9: says nothing; press.md line 12: is too long");
  assert.equal(wrong.faults.length, 2);
  const broken = await failed(readInThread(FILE, "breaks", []));
  assert.match(broken.message, /Cannot read properties of null/);
  assert.match(broken.stack, /slow-reader\.js/);
  assert.equal(broken.faults, undefined);
});

test(
  "a reader that does not end is ended at its time, in the middle of a pattern that goes back over a line and of a loop without end",
  { timeout: 60000 },
  async () => {
    for (const reader of ["pattern", "mail", "lookbehind", "rounds"]) {
      const from = performance.now();
      const err = await failed(readInThread(FILE, reader, [], { time: 500 }));
      const took = performance.now() - from;
      assert.deepEqual([err.late, err.message], [true, `${reader} of slow-reader.js did not end within 0.5 s`]);
      assert.ok(took >= 495 && took < 10_000, `${reader}: ${took} ms`);
    }
    assert.equal(TIME, 10_000);
  },
);

test("a computer that lets a reader wait is no fault of what it reads: its time is what was worked, and by the clock ten times that", async () => {
  // The start of a thread is work as well, some tenths of a second on a slow computer.
  assert.equal(await readInThread(FILE, "waits", [2500], { time: 1000 }), "read");
  const from = performance.now();
  const err = await failed(readInThread(FILE, "waits", [60_000], { time: 1000 }));
  const took = performance.now() - from;
  assert.equal(err.late, true);
  assert.ok(took >= 9_995 && took < 40_000, `${took} ms`);
});

test("the thread is gone soon after its time, so that the process can end", { timeout: 60000 }, () => {
  const { spawnSync } = require("node:child_process");
  const code =
    `require(${JSON.stringify(path.join(LIB, "worker"))}).readInThread(${JSON.stringify(FILE)}, "pattern", ` +
    "[], { time: 300 }).catch((err) => console.log(err.late))";
  const run = spawnSync(process.execPath, ["-e", code], { encoding: "utf8", timeout: 20000 });
  assert.deepEqual([run.status, run.signal, run.stdout], [0, null, "true\n"]);
});

test(
  "a reader that takes more memory than one needs, or ends without an answer, is an error and not the end of the kit",
  { timeout: 60000 },
  async () => {
    assert.equal((await failed(readInThread(FILE, "memory", [], { time: 50_000 }))).large, true);
    assert.match((await failed(readInThread(FILE, "leaves", []))).message, /^leaves of slow-reader\.js ended without an answer$/);
  },
);
