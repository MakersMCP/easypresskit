"use strict";

// Loaded with --require before the kit: the write number DISK_FULL of the run finds no room,
// and so does each after it. The run says at its end in DISK_FULL_LOG how many there were.

const fs = require("node:fs");

const { DISK_FULL: full, DISK_FULL_LOG: log } = process.env;
let count = 0;
for (const name of ["writeFileSync", "writeSync"]) {
  const real = fs[name];
  fs[name] = (to, ...more) => {
    // What the kit says, and Chrome's own profile, are not files of the kit.
    if (to === 1 || to === 2 || !fromFolder()) return real.call(fs, to, ...more);
    count += 1;
    if (count >= Number(full)) throw Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC", errno: -28 });
    return real.call(fs, to, ...more);
  };
}
// writeFileSync() and writeSync() of Node may call each other, so a write is one of the kit's
// where its folder.js or running.js stands right above it.
function fromFolder() {
  const [, , , above = ""] = new Error("x").stack.split("\n");
  return /[\\/](folder|running)\.js:/.test(above);
}
process.on("exit", () => fs.appendFileSync(log, `${count}\n`));
