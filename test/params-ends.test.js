"use strict";

// The last words of a run reach a reader that is slow, and a run whose reader is
// gone or takes nothing ends anyway with its own exit code; and what the file of
// parameters is on every disk, its descriptor and its close.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawn, spawnSync } = require("node:child_process");
const { dir, CLI, FULL } = require("./helpers");
const { write, kit, asNamed, leftAs, removedAs, HOW, KNOWN, NO_PRESS, notThere, noFile } = require("./params-kit");

test("the words of a --params-once run that fails once it took its parameters, asked for as JSON, reach a reader that reads stdout late whole, on a pipe that is full, and say the file was removed", { skip: process.platform !== "linux" ? "it sets a pipe's size, as Linux lets it" : false }, (t) => {
  if (spawnSync("python3", ["-c", "import fcntl; fcntl.F_SETPIPE_SZ"]).status !== 0) {
    t.diagnostic("no python3 that sets a pipe's size here: not tried");
    return;
  }
  const missing = path.join(dir, "late-once-missing.md");
  const job = write("late-once.json", { press: missing, paper: "letter", json: true });
  const r = JSON.parse(spawnSync("python3", ["-c", FULL, "stdout", "-", process.execPath, CLI, "--params-once", job], { cwd: dir, encoding: "utf8", timeout: 300000 }).stdout);
  assert.deepEqual(r, { code: 2, filler: true, after: `${JSON.stringify({ ok: false, error: `${noFile(missing)}${removedAs(job)}` })}\n` });
  assert.ok(!fs.existsSync(job));
});

// A reader of stdin, a pipe that does not wait, in a process of its own: it
// starts after the ms of its first argument, then takes 4 KiB each time the
// ms of its second have passed, and prints how much it took.
const SLOW_READER = `
const fs = require("node:fs");
const [start, every] = process.argv.slice(1).map(Number);
const buf = Buffer.alloc(4096);
const pause = new Int32Array(new SharedArrayBuffer(4));
let got = 0;
Atomics.wait(pause, 0, 0, start);
for (;;) {
  let n;
  try {
    n = fs.readSync(0, buf, 0, buf.length, null);
  } catch (err) {
    if (err.code !== "EAGAIN") throw err;
    Atomics.wait(pause, 0, 0, every);
    continue;
  }
  if (!n) break;
  got += n;
  Atomics.wait(pause, 0, 0, every);
}
process.stdout.write(String(got));
`;

test("writeAll, which the last words before a signal ends the run go through, writes all of a text into a pipe that is full while its reader takes what is there, and gives up once the reader has taken nothing for its wait", { skip: process.platform === "win32" && "named pipes" }, async () => {
  const { writeAll } = require("../skills/easypresskit/scripts/lib/params");
  const fifo = path.join(dir, "write-all-fifo");
  assert.equal(spawnSync("mkfifo", [fifo]).status, 0);
  const { O_RDONLY, O_WRONLY, O_NONBLOCK } = fs.constants;
  const reader = fs.openSync(fifo, O_RDONLY | O_NONBLOCK);
  const writer = fs.openSync(fifo, O_WRONLY | O_NONBLOCK);
  // The pipe filled first, as a reader busy elsewhere leaves it.
  let filled = 0;
  for (;;) {
    try {
      filled += fs.writeSync(writer, Buffer.alloc(4096, 0x2e));
    } catch (err) {
      if (err.code !== "EAGAIN") throw err;
      break;
    }
  }
  // Nobody reads: it gives up once its wait is over, and holds no longer.
  const started = Date.now();
  assert.equal(writeAll(writer, "words", 300), false);
  assert.ok(Date.now() - started < 15_000, `${Date.now() - started} ms`);
  // A reader that reads slowly gets every byte, though it takes it longer
  // than the wait, here 3 s, as the wait starts again with each write that
  // went: 4 KiB every 60 ms take it about 7 s.
  const child = spawn(process.execPath, ["-e", SLOW_READER, "100", "60"], { stdio: [reader, "pipe", "inherit"] });
  fs.closeSync(reader);
  let took = "";
  child.stdout.on("data", (d) => (took += d));
  const ended = new Promise((resolve) => child.on("close", resolve));
  const text = "w".repeat(400000);
  const began = Date.now();
  let wrote;
  let spent;
  try {
    wrote = writeAll(writer, text, 3000);
    spent = Date.now() - began;
  } finally {
    // The reader ends once the pipe is closed, whatever writeAll did.
    fs.closeSync(writer);
  }
  assert.equal(wrote, true);
  assert.ok(spent > 3000, `${spent} ms`);
  assert.equal(await ended, 0);
  assert.equal(Number(took), filled + text.length);
});

// A regular file of another user that this user may read: one of the
// system's, or, for root, one root gives to user 1; null where none is.
function otherUsersFile() {
  if (typeof process.getuid !== "function") return null;
  if (process.getuid() === 0) {
    const file = path.join(dir, "root-gave.json");
    fs.writeFileSync(file, "{}");
    fs.chownSync(file, 1, 1);
    return file;
  }
  return ["/etc/passwd", "/etc/hosts", "/etc/hostname"].find((file) => {
    try {
      fs.accessSync(file, fs.constants.R_OK);
      const st = fs.lstatSync(file);
      return st.isFile() && st.uid !== process.getuid();
    } catch {
      return false;
    }
  }) || null;
}

test("the rules a file of parameters keeps hold for the descriptor opened on every run, as where a disk hands a new file a removed one's inode number: a named pipe and another user's file opened at the name in place of the file looked at, given its dev and ino by a preload, are refused for their kind and their owner, and the name is left as it was", { skip: process.platform === "win32" && "named pipes and owners as POSIX has them" }, (t) => {
  const same = path.join(__dirname, "fixtures", "same-ino.js");
  const run = (job, as) => spawnSync(process.execPath, ["--require", same, CLI, "--params-once", job], { cwd: dir, encoding: "utf8", timeout: 240000, killSignal: "SIGKILL", env: { ...process.env, SAME_INO_NAME: job, SAME_INO_AS: as } });
  // A named pipe made at the name.
  const piped = write("same-ino-fifo.json", { press: NO_PRESS, paper: "letter" });
  const r = run(piped, "fifo");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr, `easypresskit: --params-once ${asNamed(piped)} is a named pipe, not a file, and ${asNamed(piped)} was left as it was\n`);
  assert.ok(fs.lstatSync(piped).isFIFO());
  // Another user's file, opened in the place of the one looked at.
  const theirs = otherUsersFile();
  if (!theirs) {
    t.diagnostic("no file of another user that this user may read here: the owner is not tried");
    return;
  }
  const job = write("same-ino-owner.json", { press: NO_PRESS, paper: "letter" });
  const before = fs.readFileSync(job);
  const o = run(job, theirs);
  assert.equal(o.status, 2, o.stderr);
  assert.equal(o.stderr, `easypresskit: --params-once ${asNamed(job)} belongs to another user: easypresskit reads parameters only from a file of the user it runs as, and ${asNamed(job)} was left as it was\n`);
  assert.ok(fs.readFileSync(job).equals(before));
});

// Why no user namespace can be made here in which root gives a file to
// another user, or null where one can: unshare --map-auto maps this user's
// subordinate ids, and root there needs CAP_CHOWN, which Ubuntu 24.04's
// AppArmor rule for unprivileged user namespaces takes away, as on
// GitHub's ubuntu-24.04 runners, where the chown failed with EPERM.
function noOtherUser() {
  if (process.platform !== "linux") return "user namespaces are Linux's";
  const probe = path.join(dir, "userns-probe");
  const r = spawnSync("unshare", ["--user", "--map-auto", "--map-root-user", process.execPath, "-e", "const fs = require('node:fs'); const f = process.argv[1]; fs.writeFileSync(f, ''); try { fs.chownSync(f, 1, 1); } finally { fs.rmSync(f); }", probe], { encoding: "utf8", timeout: 240000, killSignal: "SIGKILL" });
  fs.rmSync(probe, { force: true });
  if (r.error) return `unshare could not be run here (${r.error.code})`;
  if (r.status === 0) return null;
  const said = r.stderr.split("\n").map((line) => line.trim()).find((line) => /^(unshare|Error):/.test(line)) || `exit ${r.status}`;
  return `no user namespace here in which root may give a file to another user: ${said.replace(` '${probe}'`, "").slice(0, 160)}`;
}

test("the rules a file of parameters keeps, a regular file of this user's of 64 MiB at most, hold for the file opened, not only the name looked at: a file of another user, readable to all, put at the name between the look and the open, which ext4 gives the inode number of the one removed, is refused for its owner and left, in a user namespace where root inside may give a file to another user", { skip: noOtherUser() || false }, (t) => {
  const folder = path.join(dir, "other-user");
  fs.mkdirSync(folder);
  const job = path.join(folder, "job.json");
  fs.writeFileSync(job, JSON.stringify({ press: NO_PRESS, paper: "letter" }));
  // Before the run opens the name: the file removed and made again, until
  // the new one has the number of the one removed, given to user 1.
  const hook = path.join(folder, "hook.js");
  const marks = path.join(folder, "reused");
  fs.writeFileSync(hook, `"use strict";
const fs = require("node:fs");
const open = fs.openSync;
let done = false;
fs.openSync = function (name, ...rest) {
  if (!done && String(name) === ${JSON.stringify(job)}) {
    done = true;
    const ino = fs.lstatSync(name).ino;
    fs.unlinkSync(name);
    for (let i = 0; i < 200; i++) {
      fs.writeFileSync(name, '{"press": "theirs.md", "paper": "letter"}');
      if (fs.lstatSync(name).ino === ino) {
        fs.writeFileSync(${JSON.stringify(marks)}, "yes");
        break;
      }
      fs.renameSync(name, name + "." + i);
    }
    // Readable to all, whatever the umask there, so the kit opens it and
    // the rule of the owner on the descriptor opened is what refuses it.
    fs.chmodSync(name, 0o644);
    fs.chownSync(name, 1, 1);
  }
  return open.call(this, name, ...rest);
};
`);
  const r = spawnSync("unshare", ["--user", "--map-auto", "--map-root-user", process.execPath, "--require", hook, CLI, "--params-once", job], { cwd: folder, encoding: "utf8", timeout: 240000, killSignal: "SIGKILL" });
  if (!fs.existsSync(marks)) {
    t.skip("this disk gave the new file another inode number, as tmpfs can: the case is not reached");
    return;
  }
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr, `easypresskit: --params-once ${asNamed(job)} belongs to another user: easypresskit reads parameters only from a file of the user it runs as${leftAs(job)}\n`);
  assert.ok(fs.existsSync(job));
});

test("a read that fails is said in words, never in Node's own, a text that is not UTF-8 is refused before any removal, and the stats a file is tied by are bigints, so two file ids that differ past 2 ** 53 are told apart", { skip: process.platform !== "linux" && "reads /proc" }, () => {
  // /proc's files, which the system will not read as files.
  for (const [file, said] of [["/proc/self/mem", "it gave an input or output error"], ["/proc/self/pagemap", "it cannot be read as a file"]]) {
    const r = kit(["--params", file]);
    assert.equal(r.status, 2, r.stderr);
    assert.equal(r.stderr, `easypresskit: Cannot read ${file}: ${said}\n`);
  }
  // Latin-1, as a name typed on another system: no name read in its place.
  const latin = path.join(dir, "latin.json");
  fs.writeFileSync(latin, Buffer.from('{"press": "caf\xe9.md", "paper": "letter"}', "latin1"));
  const r = kit(["--params-once", latin]);
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr, `easypresskit: --params-once ${asNamed(latin)} is not UTF-8 text: ${HOW}${leftAs(latin)}\n`);
  assert.ok(fs.existsSync(latin));
  const stdin = kit(["--params", "-"], { input: Buffer.from('{"press": "caf\xe9.md", "paper": "letter"}', "latin1") });
  assert.equal(stdin.stderr, `easypresskit: What --params - read on stdin is not UTF-8 text: ${HOW}\n`);
  // File ids past 2 ** 53, as NTFS gives, that differ only in their low
  // bits: one for the name looked at, the next for the file opened.
  const lie = path.join(dir, "ino-lie.js");
  const job = write("ino.json", { press: NO_PRESS, paper: "letter" });
  fs.writeFileSync(lie, `"use strict";
const fs = require("node:fs");
const { lstatSync, fstatSync, openSync } = fs;
let fd = null;
const big = (st, ino) => { st.ino = typeof st.ino === "bigint" ? ino : Number(ino); return st; };
fs.openSync = function (name, ...rest) { const got = openSync.call(this, name, ...rest); if (String(name) === ${JSON.stringify(job)}) fd = got; return got; };
fs.lstatSync = function (name, ...rest) { const st = lstatSync.call(this, name, ...rest); return String(name) === ${JSON.stringify(job)} && st ? big(st, 2n ** 60n + 1n) : st; };
fs.fstatSync = function (of, ...rest) { const st = fstatSync.call(this, of, ...rest); return of === fd ? big(st, 2n ** 60n + 2n) : st; };
`);
  const told = spawnSync(process.execPath, ["--require", lie, CLI, "--params-once", job], { cwd: dir, encoding: "utf8" });
  assert.equal(told.status, 2, told.stderr);
  assert.equal(told.stderr, `easypresskit: --params-once ${asNamed(job)} changed while it was opened, so it is not read${leftAs(job)}\n`);
});

test("a refusal or a run whose reader went away ends with the kit's own exit code and no trace of Node's, stdout's reader or stderr's, as into | true: a refusal of the parameters asked for as JSON, one after flags, the help, the version and an outline that is not there", async () => {
  const job = write("pipe-gone.json", { json: true, press: "a.md", wat: 1 });
  const gone = (argv, closing) => new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...argv], { cwd: dir, stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    if (closing === "stdout") {
      child.stdout.destroy();
      child.stderr.on("data", (d) => (stderr += d));
    } else {
      child.stderr.destroy();
      child.stdout.on("data", () => {});
    }
    child.on("close", (status) => resolve({ status, stderr }));
  });
  for (const [argv, status] of [[["--params-once", job], 2], [["a.md", "--paper", "letter", "--wat", "--json"], 2], [["--help"], 0], [["--version"], 0], [[NO_PRESS, "--paper", "letter"], 2]]) {
    for (const closing of ["stdout", "stderr"]) {
      const r = await gone(argv, closing);
      assert.equal(r.status, status, `${argv.join(" ")} with ${closing} gone: ${r.stderr}`);
      assert.doesNotMatch(r.stderr, /Unhandled 'error' event|EPIPE|node:internal/, `${argv.join(" ")} with ${closing} gone`);
    }
  }
});

// Runs a program with its stdout on a pipe of one page that is full before
// it starts and that nobody reads: how it ended, its exit code, or null
// where it still ran after 120 s and was killed, and the ms it took.
const NEVER = `
import fcntl, json, os, subprocess, sys, time
r, w = os.pipe()
fcntl.fcntl(w, fcntl.F_SETPIPE_SZ, 4096)
os.write(w, b"f" * fcntl.fcntl(w, fcntl.F_GETPIPE_SZ))
began = time.monotonic()
child = subprocess.Popen(sys.argv[1:], stdin=subprocess.DEVNULL, stdout=w, stderr=subprocess.DEVNULL)
os.close(w)
try:
    code = child.wait(timeout=120)
except subprocess.TimeoutExpired:
    child.kill()
    child.wait()
    code = None
sys.stdout.write(json.dumps({"code": code, "ms": (time.monotonic() - began) * 1000}))
`;

test("a run that ends by its exit code with words still held for a reader that takes none of them ends anyway once the reader has taken nothing for 10 s, as writeAll gives up, with its own exit code: a refusal and a failure asked for as JSON, into a stdout that is full and never read", { skip: process.platform !== "linux" ? "it sets a pipe's size, as Linux lets it" : false }, (t) => {
  if (spawnSync("python3", ["-c", "import fcntl; fcntl.F_SETPIPE_SZ"]).status !== 0) {
    t.diagnostic("no python3 that sets a pipe's size here: not tried");
    return;
  }
  // A failure as the test makes it, before any work.
  const fails = path.join(__dirname, "fixtures", "fails-long.js");
  const job = write("held-words.json", { press: "a.md", out: "held-out", json: true });
  for (const [argv, status] of [[[CLI, "a.md", "--paper", "letter", "--json", "--bogus"], 2], [["--require", fails, CLI, "--params", job], 1]]) {
    const r = JSON.parse(spawnSync("python3", ["-c", NEVER, process.execPath, ...argv], { cwd: dir, encoding: "utf8", timeout: 360000, env: { ...process.env, FAILS_LONG: "100" } }).stdout);
    assert.equal(r.code, status, `${argv.join(" ")}: ${JSON.stringify(r)}`);
    assert.ok(r.ms >= 9000 && r.ms < 90000, `${argv.join(" ")}: ${r.ms} ms`);
  }
});

test("a write to stdout that fails ends the run with its own exit code and no trace of Node's: a terminal gone (EIO), as a pty closed on its other side gives, for a refusal, the help and the version, and a full disk (ENOSPC), as /dev/full gives, for the same", { skip: (process.platform !== "linux" && "/dev/full and a pty") || (spawnSync("python3", ["-c", "import os; os.openpty"]).status !== 0 && "no python3 to open a pty") }, () => {
  const job = write("write-fails.json", { json: true, press: "a.md", wat: 1 });
  // A pty whose other side is closed before the kit starts: every write
  // to it fails with EIO.
  const GONE = "import os, subprocess, sys\nm, s = os.openpty()\nos.close(m)\np = subprocess.Popen(sys.argv[1:], stdin=subprocess.DEVNULL, stdout=s, stderr=subprocess.PIPE)\nos.close(s)\nerr = p.stderr.read()\nsys.stderr.buffer.write(err)\nsys.exit(p.wait() & 255)\n";
  const cases = [[["--params", job], 2, `easypresskit: Unknown option: wat${KNOWN}\n`], [["--help"], 0, ""], [["--version"], 0, ""]];
  for (const [argv, status, said] of cases) {
    const r = spawnSync("python3", ["-c", GONE, process.execPath, CLI, ...argv], { cwd: dir, encoding: "utf8", timeout: 240000 });
    assert.equal(r.status, status, `${argv.join(" ")} on a terminal gone: ${r.stderr}`);
    assert.equal(r.stderr, said, `${argv.join(" ")} on a terminal gone`);
  }
  // /dev/full, where every write fails with ENOSPC.
  for (const [argv, status, said] of cases) {
    const full = fs.openSync("/dev/full", "w");
    try {
      const r = spawnSync(process.execPath, [CLI, ...argv], { cwd: dir, encoding: "utf8", stdio: ["ignore", full, "pipe"], timeout: 240000 });
      assert.equal(r.status, status, `${argv.join(" ")} into /dev/full: ${r.stderr}`);
      assert.equal(r.stderr, said, `${argv.join(" ")} into /dev/full`);
    } finally {
      fs.closeSync(full);
    }
  }
});

test("a close of the file of parameters that fails, as on a disk gone, never takes the place of the run's own words: a run with --params and with --params-once goes on, and a refusal keeps its words and what became of the file", () => {
  const hook = path.join(dir, "close-fails.js");
  fs.writeFileSync(hook, `"use strict";
const fs = require("node:fs");
const { openSync, closeSync } = fs;
const held = new Set();
fs.openSync = function (name, ...rest) {
  const fd = openSync.call(this, name, ...rest);
  if (/close-fails-[a-z-]+\\.json$/.test(String(name))) held.add(fd);
  return fd;
};
fs.closeSync = function (fd) {
  closeSync.call(this, fd);
  if (held.delete(fd)) throw Object.assign(new Error("EIO: i/o error, close"), { code: "EIO", errno: -5, syscall: "close" });
};
`);
  const run = (argv) => spawnSync(process.execPath, ["--require", hook, CLI, ...argv], { cwd: dir, encoding: "utf8" });
  for (const flag of ["--params", "--params-once"]) {
    const job = write(`close-fails-${flag.slice(2)}.json`, { press: NO_PRESS, paper: "letter" });
    const r = run([flag, job]);
    // Taken, the run went on to its press.md, which is not there.
    assert.equal(r.status, 2, `${flag}: ${r.stderr}`);
    assert.equal(r.stderr, notThere(flag === "--params-once" ? removedAs(job) : ""), flag);
    assert.equal(fs.existsSync(job), flag === "--params", flag);
    const wat = write(`close-fails-wat-${flag.slice(2)}.json`, { press: NO_PRESS, wat: 1 });
    const refused = run([flag, wat]);
    assert.equal(refused.status, 2, refused.stderr);
    assert.equal(refused.stderr, `easypresskit: Unknown option: wat${KNOWN}${flag === "--params-once" ? leftAs(wat) : ""}\n`);
    assert.ok(fs.existsSync(wat));
  }
});

test("a value cut() cut that ends a sentence keeps its dots, and the sentence its one period after the words of what became of a --params-once file: removed, and left as it was", async () => {
  const { removedWords, takeParams, paramsForm } = require("../skills/easypresskit/scripts/lib/params");
  const form = { flag: "--params-once", value: "job.json" };
  assert.equal(removedWords("Not taken: 999....", form), "Not taken: 999..., and job.json was removed.");
  assert.equal(removedWords("Not taken: 999...", form), "Not taken: 999..., and job.json was removed");
  assert.equal(removedWords("Not taken.", form), "Not taken, and job.json was removed.");
  assert.equal(removedWords("Not taken", form), "Not taken, and job.json was removed");
  const job = write("cut-period.json", { press: "a.md" });
  await assert.rejects(takeParams(paramsForm(["--params-once", job], new Set()), () => {
    throw new Error(`Not taken: ${"9".repeat(100)}....`);
  }), { message: `Not taken: ${"9".repeat(100)}..., and ${asNamed(job)} was left as it was.` });
  assert.ok(fs.existsSync(job));
});
