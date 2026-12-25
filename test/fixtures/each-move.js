"use strict";

// Loaded with --require before the kit: after each move of a file into the folder or out of
// it, all that lies in the folder EACH_MOVE names is copied to EACH_MOVE_TO/<number>. That
// is what a computer switched off at that moment leaves on its disk. With EACH_MOVE_KILL the
// run is killed at that number too.

const fs = require("node:fs");
const path = require("node:path");

const { EACH_MOVE: from, EACH_MOVE_TO: to, EACH_MOVE_KILL: kill } = process.env;
const { renameSync } = fs;
let count = 0;
fs.renameSync = (...way) => {
  renameSync(...way);
  const hidden = path.join(from, ".easypresskit-work");
  // Before moves.json is written, files move inside the hidden folder alone.
  if (!fs.existsSync(path.join(hidden, "moves.json"))) return;
  count += 1;
  fs.cpSync(from, path.join(to, String(count)), { recursive: true, preserveTimestamps: true });
  if (Number(kill) === count) process.kill(process.pid, "SIGKILL");
};
