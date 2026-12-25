"use strict";

// A disk that is full at a write of a run, for those of an even number (full.js).

const test = require("node:test");
const { WITHOUT_CHROME } = require("./helpers");
const { fullAtEachWrite } = require("./full");

const chrome = { skip: WITHOUT_CHROME, timeout: 180_000 };
test("a disk that is full at any write of an even number ends the run in words and nothing of it stays", chrome, async (t) => {
  t.diagnostic(`${await fullAtEachWrite(2)} writes in a run`);
});
