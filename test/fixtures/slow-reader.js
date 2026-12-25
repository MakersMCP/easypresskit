"use strict";

// Readers for the test of lib/worker.js, which loads them by their place beside its own
// file. Each does what a reader of a stranger's words can end up in.

module.exports = {
  gives: (...given) => ({ given, thread: require("node:worker_threads").threadId }),
  faults() {
    const { Faults, fault } = require("../../skills/easypresskit/scripts/lib/faults");
    throw new Faults([fault("says nothing", { file: "press.md", line: 9 }), fault("is too long", { file: "press.md", line: 12 })]);
  },
  breaks: () => null.name,
  // Each of these goes on for minutes, in one call of a pattern or of a method.
  pattern: () => /(a+)+$/.exec(`${"a".repeat(40)}!`),
  mail: () => /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/i.exec("a".repeat(5e6)),
  // The V8 of Node 24 looks for the "x" first, so there is one, and what stands before it can be
  // cut into runs in more ways than it can try.
  lookbehind: () => /(?<=a(?:\s+)+)x/.exec(" ".repeat(60) + "x"),
  rounds() {
    for (;;);
  },
  memory() {
    const all = [];
    for (;;) all.push(new Array(1e5).fill({ a: all.length }));
  },
  leaves: () => process.exit(0),
  // As one that gets no core of a busy computer: time goes by and it does not work.
  waits: (ms) => (Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms), "read"),
};
