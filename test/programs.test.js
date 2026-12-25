"use strict";

// lib/programs.js: the program a run uses is found and asked its version before any
// work, and of one that does not answer only what is certain is said. The programs
// here are small shell scripts.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { getSystemErrorName } = require("node:util");
const { dir } = require("./helpers");
const programs = require("../skills/easypresskit/scripts/lib/programs");
const { forgetPrograms } = require("../skills/easypresskit/scripts/lib/program");

const posix = { skip: process.platform === "win32" && "the programs here are shell scripts" };
const VARIABLE = "EASYPRESSKIT_TEST_TOOL";
const spec = { name: "Tool", variable: VARIABLE, args: ["--version"], answers: (stdout) => stdout.startsWith("Tool "), names: ["kit-tool", "kit-tool-stable"], none: "easypresskit needs Tool, and none was found.", advice: { variable: "Set it to one that runs.", found: "Install Tool.", late: "Run it again." } };

let made = 0;
// A folder with `body` as a program by `name` in it.
function folderWith(body, { name = "kit-tool", mode = 0o755 } = {}) {
  const folder = path.join(dir, `tools-${++made}`);
  fs.mkdirSync(folder);
  if (body !== null) fs.writeFileSync(path.join(folder, name), body, { mode });
  return folder;
}
async function found(folders, value, limit) {
  const { PATH } = process.env;
  process.env.PATH = `${folders.join(":")}:/usr/bin:/bin`;
  if (value !== undefined) process.env[VARIABLE] = value;
  forgetPrograms();
  try {
    return await programs.find(spec, limit);
  } finally {
    process.env.PATH = PATH;
    delete process.env[VARIABLE];
  }
}
const GOOD = "#!/bin/sh\necho Tool 1.0\n";

test("the first program on PATH that runs and answers as itself is taken, past a folder and a file that may not be run, by its second name too, and locate names the same one", posix, async () => {
  const good = folderWith(GOOD);
  const shut = folderWith(GOOD, { mode: 0o644 });
  const inWay = folderWith(null);
  fs.mkdirSync(path.join(inWay, "kit-tool"));
  const got = await found([inWay, shut, good]);
  assert.deepEqual([got.file, got.stdout], [path.join(good, "kit-tool"), "Tool 1.0\n"]);
  const second = folderWith(GOOD, { name: "kit-tool-stable" });
  assert.equal((await found([second])).file, path.join(second, "kit-tool-stable"));
  process.env[VARIABLE] = path.join(good, "kit-tool");
  try {
    assert.equal(programs.locate(spec), path.join(good, "kit-tool"));
  } finally {
    delete process.env[VARIABLE];
  }
});

test("one a variable names is the only one looked at, as a whole path or by a bare name on PATH, and a relative path in it is refused", posix, async () => {
  const good = folderWith(GOOD);
  assert.equal((await found([], path.join(good, "kit-tool"))).file, path.join(good, "kit-tool"));
  assert.equal((await found([good], "kit-tool")).file, path.join(good, "kit-tool"));
  await assert.rejects(found([good], "./kit-tool"), new RegExp(`^Error: easypresskit needs Tool, and ${VARIABLE} is \\./kit-tool, a path from no folder in particular`));
  await assert.rejects(found([good], "/nowhere/tool"), { message: `easypresskit needs Tool, and ${VARIABLE} points to /nowhere/tool, where there is none. Set it to one that runs.` });
  await assert.rejects(found([good], "no-such-tool"), { message: `easypresskit needs Tool, and ${VARIABLE} names no-such-tool, which is in no folder your PATH gives as a whole path. Set it to one that runs.` });
  await assert.rejects(found([]), { message: spec.none });
});

test("a program that does not answer as itself is told with its place, the first line it printed and how it ended, and one that gives no answer is stopped once its time is up", posix, async () => {
  const other = folderWith("#!/bin/sh\necho Something else >&2\nexit 3\n");
  await assert.rejects(found([other]), { message: `easypresskit needs Tool, and the kit-tool on PATH, ${path.join(other, "kit-tool")}, did not run as Tool: it printed "Something else" and exited with 3. Install Tool.` });
  const slow = folderWith("#!/bin/sh\nexec sleep 60\n");
  const began = Date.now();
  await assert.rejects(found([slow], undefined, 300), { message: `easypresskit could not check Tool, ${path.join(slow, "kit-tool")}: it gave no answer in 0.3 s when asked its version, as on a machine short of memory. Run it again.` });
  assert.ok(Date.now() - began < 30000);
});

test("a line a program printed is quoted with its control characters written out and a long one cut in its middle", () => {
  assert.equal(programs.quoted("a\tb\x1b[31m\u200bé"), '"a\\tb\\x1b[31m\\u200bé"');
  assert.equal(programs.quoted(`${"a".repeat(150)}${"b".repeat(100)}`), `"${"a".repeat(120)}...${"b".repeat(80)}"`);
});

test("a start that fails during the work is told in the system's words, also for an error Node has no name for", { skip: process.platform !== "linux" && "Linux's error numbers" }, () => {
  const failed = (n) => Object.assign(new Error("spawn"), { errno: -n, code: getSystemErrorName(-n) });
  assert.equal(programs.startFailure("/opt/tool", failed(80)).message, "easypresskit could not start tool, /opt/tool, again: accessing a corrupted shared library. Check that it is still there and may be run, and run easypresskit again.");
  assert.match(programs.startFailure("/opt/tool", failed(12), "Tool").message, /^easypresskit could not start Tool: /);
});
