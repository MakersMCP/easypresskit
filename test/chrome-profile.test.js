"use strict";

// What goes once Chrome has ended, and what a run that was killed left: the
// profile, the folder of its socket, and nothing else, whatever links lie there.
// Taken over from easycaptionkit with lib/chrome.js.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawn, spawnSync } = require("node:child_process");
const { dir, LIB } = require("./helpers");
const { CHROME_JS, skip, sq, standIn, within, holds } = require("./chrome-helpers");

// A profile as one Chrome left it as it was killed, in `tmp`: its links lead
// to a folder of the socket by `named`, in `at`, that holds `more` too.
function leftProfile(tmp, name, { at = tmp, named = "com.google.Chrome.aB3xYz", cookie = "1234567890", folderCookie = cookie, more = [] } = {}) {
  const profile = path.join(tmp, name);
  fs.mkdirSync(profile, { recursive: true });
  fs.writeFileSync(path.join(profile, "Local State"), "{}");
  const folder = path.join(at, named);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "SingletonSocket"), "");
  fs.symlinkSync(folderCookie, path.join(folder, "SingletonCookie"));
  for (const file of more) fs.writeFileSync(path.join(folder, file), "the user's own");
  fs.symlinkSync(path.join(folder, "SingletonSocket"), path.join(profile, "SingletonSocket"));
  fs.symlinkSync(cookie, path.join(profile, "SingletonCookie"));
  return { profile, folder };
}

test("a profile's links take away the folder of its own Chrome's socket alone: a folder elsewhere, one by another name, one of another Chrome and one behind a link stay as they are, and in the socket's own nothing goes but what Chrome made", { skip }, () => {
  const { removeProfile, socketFolder } = require(CHROME_JS);
  const root = path.join(dir, "planted");
  const tmp = path.join(root, "tmp");
  const elsewhere = path.join(root, "elsewhere");
  const own = leftProfile(tmp, "easypresskit-chrome-Own001");
  assert.equal(socketFolder(own.profile), own.folder);
  removeProfile(own.profile);
  assert.deepEqual(holds(tmp), []);
  for (const [label, options] of [
    ["elsewhere", { at: elsewhere, more: ["thesis.txt"] }],
    ["another name", { named: "my-project", more: ["thesis.txt"] }],
    ["a name that starts as Chrome's", { named: "com.google.Chrome.aB3xYz.of.mine" }],
    ["another Chrome's", { folderCookie: "987" }],
  ]) {
    const { profile, folder } = leftProfile(tmp, "easypresskit-chrome-Odd001", options);
    const before = holds(folder);
    assert.equal(socketFolder(profile), "", label);
    removeProfile(profile);
    assert.equal(fs.existsSync(profile), false, label);
    assert.deepEqual(holds(folder), before, label);
    fs.rmSync(folder, { recursive: true });
  }
  // A link by the name of the socket's folder, to a folder made as one.
  const through = leftProfile(tmp, "easypresskit-chrome-Odd002", { at: elsewhere });
  fs.symlinkSync(through.folder, path.join(tmp, "com.google.Chrome.linked"));
  fs.rmSync(path.join(through.profile, "SingletonSocket"));
  fs.symlinkSync(path.join(tmp, "com.google.Chrome.linked", "SingletonSocket"), path.join(through.profile, "SingletonSocket"));
  removeProfile(through.profile);
  assert.deepEqual(holds(through.folder), ["SingletonCookie", "SingletonSocket"]);
  assert.deepEqual(holds(tmp), ["com.google.Chrome.linked"]);
  // Given as it was read while Chrome was up, and a link since.
  fs.mkdirSync(path.join(tmp, "easypresskit-chrome-Odd003"));
  removeProfile(path.join(tmp, "easypresskit-chrome-Odd003"), path.join(tmp, "com.google.Chrome.linked"));
  assert.deepEqual(holds(through.folder), ["SingletonCookie", "SingletonSocket"]);
  fs.unlinkSync(path.join(tmp, "com.google.Chrome.linked"));
  // What is not Chrome's in the folder stays, and the folder with it.
  const kept = leftProfile(tmp, "easypresskit-chrome-Own002", { more: ["notes.txt"] });
  removeProfile(kept.profile);
  assert.deepEqual(holds(tmp), ["com.google.Chrome.aB3xYz", path.join("com.google.Chrome.aB3xYz", "notes.txt")]);
});

test("a folder that a helper of Chrome makes again as it ends, at the name of the profile or of the folder Chrome was asked its version in, goes too, with what is in it", { skip }, () => {
  const { chrome, folder, tmp } = standIn("made-again");
  // The first time one of the two goes, it is there again with a file in it. The
  // first is moved away, as a disk can give the next one the number of one that
  // is gone.
  const again = path.join(folder, "again.js");
  fs.writeFileSync(again, `const fs = require("node:fs");
const { rmSync } = fs;
const seen = new Set();
fs.rmSync = (at, options) => {
  if (seen.has(at) || !/easypresskit-(?:ask|chrome)-\\w{6}(?:.[0-9a-f]{16})?$/.test(at)) return rmSync(at, options);
  seen.add(at);
  fs.renameSync(at, \`${path.join(folder, "gone")}-\${process.pid}-\${seen.size}\`);
  fs.mkdirSync(at);
  fs.writeFileSync(at + "/settings.dat", "");
};
process.on("exit", () => console.log(seen.size));
`);
  for (const mode of [0o1777, 0o755, 0o777]) {
    fs.chmodSync(tmp, mode);
    const r = spawnSync(process.execPath, ["--require", again, "-e", `require(${JSON.stringify(CHROME_JS)}).launch({ width: 320, height: 240 }).catch((err) => console.log(err.message));`], { encoding: "utf8", timeout: 60_000, env: { ...process.env, CHROME_PATH: chrome, TMPDIR: tmp } });
    assert.equal(r.stdout, "Chrome stopped (exit 1)\n2\n", r.stderr);
    assert.deepEqual(fs.readdirSync(tmp), [], mode.toString(8));
  }
});

test("the sweep of what killed runs left takes a folder by a profile's name only with the file each profile has, an empty one, and the empty folder Chrome was asked its version in, and never goes where a planted profile's links lead", { skip }, () => {
  const { clearOldProfiles } = require(CHROME_JS);
  const root = path.join(dir, "sweep");
  const tmp = path.join(root, "tmp");
  fs.mkdirSync(tmp, { recursive: true, mode: 0o755 });
  const victim = path.join(root, "photos");
  const planted = leftProfile(tmp, "easypresskit-chrome-Plant1", { at: victim, more: ["wedding.jpg"] });
  const left = leftProfile(tmp, "easypresskit-chrome-Left01", { named: "com.google.Chrome.Left01" });
  const mine = path.join(tmp, "easypresskit-chrome-Notes1");
  fs.mkdirSync(mine);
  fs.writeFileSync(path.join(mine, "notes.txt"), "the user's own");
  for (const name of ["easypresskit-chrome-Empty1", "easypresskit-ask-Empty1", "easypresskit-ask-toolong"]) fs.mkdirSync(path.join(tmp, name));
  const asked = path.join(tmp, "easypresskit-ask-Files1");
  fs.mkdirSync(asked);
  fs.writeFileSync(path.join(asked, "a file"), "");
  // Nothing is a day old yet.
  const before = holds(tmp);
  clearOldProfiles(tmp);
  assert.deepEqual(holds(tmp), before);
  // Nor does any go where others may give another folder its name.
  fs.chmodSync(tmp, 0o777);
  clearOldProfiles(tmp, Date.now() + 2 * 24 * 3600 * 1000);
  assert.deepEqual(holds(tmp), before);
  fs.chmodSync(tmp, 0o755);
  clearOldProfiles(tmp, Date.now() + 2 * 24 * 3600 * 1000);
  assert.deepEqual(holds(tmp), ["easypresskit-ask-Files1", path.join("easypresskit-ask-Files1", "a file"), "easypresskit-ask-toolong", "easypresskit-chrome-Notes1", path.join("easypresskit-chrome-Notes1", "notes.txt")]);
  assert.deepEqual([planted.profile, left.profile, left.folder].filter((folder) => fs.existsSync(folder)), []);
  assert.deepEqual(holds(victim), ["com.google.Chrome.aB3xYz", ...["SingletonCookie", "SingletonSocket", "wedding.jpg"].map((name) => path.join("com.google.Chrome.aB3xYz", name))]);
});

// A run can be killed outright as it removes its profile, by a second Ctrl-C or
// by what stops a job that takes too long. What is left is known for a profile
// by its Local State, so that goes last.
test("a profile's Local State goes last, once nothing else is in it, so the sweep takes one whose removal was cut short, or that held a name that would not go", { skip }, () => {
  const { removeProfile, clearOldProfiles } = require(CHROME_JS);
  const tmp = path.join(dir, "cut-short");
  fs.mkdirSync(tmp, { mode: 0o755 });
  const profile = path.join(tmp, "easypresskit-chrome-Half01");
  const lay = () => {
    for (const name of ["Default", "GrShaderCache", "config"]) {
      fs.mkdirSync(path.join(profile, name, "in"), { recursive: true });
      fs.writeFileSync(path.join(profile, name, "in", "a file"), "x");
    }
    for (const name of ["First Run", "Last Version", "Local State", "Variations"]) fs.writeFileSync(path.join(profile, name), "{}");
  };
  const real = fs.rmSync;
  // Every name there as each removal starts.
  lay();
  const seen = [];
  fs.rmSync = (at, options) => {
    if (at === profile || at === path.join(profile, "Local State")) seen.push(fs.readdirSync(profile));
    return real(at, options);
  };
  try {
    removeProfile(profile);
  } finally {
    fs.rmSync = real;
  }
  assert.deepEqual(seen, [["Local State"]]);
  assert.deepEqual(fs.readdirSync(tmp), []);
  // Whether the profile's name is its own yet is asked before each step.
  const { profile: asked, folder } = leftProfile(tmp, "easypresskit-chrome-Asked1");
  const steps = [];
  fs.rmSync = (at, options) => {
    steps.push(at === asked ? "the profile" : path.dirname(at) === folder ? "Chrome's folder" : "a name in the profile");
    return real(at, options);
  };
  try {
    removeProfile(asked, "", () => Boolean(steps.push("asked")));
  } finally {
    fs.rmSync = real;
  }
  assert.deepEqual(steps, ["asked", "Chrome's folder", "Chrome's folder", "asked", "a name in the profile", "asked", "a name in the profile", "asked", "the profile"]);
  assert.deepEqual(fs.readdirSync(tmp), []);
  // The process ends at the n-th removal.
  for (let most = 0, ended = true; ended; most++) {
    lay();
    ended = false;
    let calls = 0;
    fs.rmSync = (at, options) => {
      if (ended || calls++ === most) {
        ended = true;
        throw Object.assign(new Error("killed"), { code: "KILLED" });
      }
      return real(at, options);
    };
    try {
      removeProfile(profile);
    } catch (err) {
      assert.equal(err.code, "KILLED");
    } finally {
      fs.rmSync = real;
    }
    if (ended) assert.ok(fs.existsSync(path.join(profile, "Local State")), `at removal ${most + 1}`);
    clearOldProfiles(tmp, Date.now() + 2 * 24 * 3600 * 1000);
    assert.deepEqual(fs.readdirSync(tmp), [], `at removal ${most + 1}`);
  }
  // A name that will not go: every other one goes, and the profile is told.
  if (process.getuid && process.getuid() === 0) return;
  lay();
  const held = path.join(profile, "GrShaderCache", "in");
  fs.chmodSync(held, 0o500);
  try {
    assert.throws(() => removeProfile(profile), { code: "EACCES" });
    assert.deepEqual(fs.readdirSync(profile).sort(), ["GrShaderCache", "Local State"]);
  } finally {
    fs.chmodSync(held, 0o700);
  }
  clearOldProfiles(tmp, Date.now() + 2 * 24 * 3600 * 1000);
  assert.deepEqual(fs.readdirSync(tmp), []);
});

// Chrome takes the links to its socket's folder out of its profile as it closes,
// and then the folder. One killed in between, as close() kills one that has not
// ended in two seconds, leaves the folder with nothing that names it.
test("the folder of the socket of a Chrome that is killed as it closes goes with its profile, though the profile does not name it any more", { skip }, async () => {
  const { launch } = require(CHROME_JS);
  const folder = path.join(dir, "closing");
  const tmp = path.join(folder, "tmp");
  fs.mkdirSync(tmp, { recursive: true });
  const chrome = path.join(folder, "chrome");
  // It hears on 3 and answers on 4, in JSON ended by a NUL, as Chrome does, and
  // has the socket beside the profile, as Chrome has it on a Mac.
  const script = `#!${process.execPath}
const fs = require("fs");
const path = require("path");
if (process.argv.includes("--version")) {
  console.log("Chromium 140.0.0.0, a stand-in");
  process.exit(0);
}
const profile = process.argv.find((a) => a.startsWith("--user-data-dir=")).slice("--user-data-dir=".length);
const socket = path.join(fs.mkdtempSync(path.join(path.dirname(profile), "org.chromium.Chromium.")), "SingletonSocket");
fs.writeFileSync(${JSON.stringify(path.join(folder, "socket"))}, path.dirname(socket));
fs.writeFileSync(socket, "");
for (const dir of [profile, path.dirname(socket)]) fs.symlinkSync("0123456789", path.join(dir, "SingletonCookie"));
fs.symlinkSync(socket, path.join(profile, "SingletonSocket"));
let heard = "";
fs.createReadStream(null, { fd: 3 }).on("data", (text) => {
  heard += text;
  for (let end; (end = heard.indexOf("\0")) >= 0; ) {
    const { id, method } = JSON.parse(heard.slice(0, end));
    heard = heard.slice(end + 1);
    if (method === "Browser.close") for (const name of ["SingletonSocket", "SingletonCookie"]) fs.unlinkSync(path.join(profile, name));
    else fs.writeSync(4, JSON.stringify({ id, result: {} }) + "\0");
  }
});
setInterval(() => {}, 1000);
`;
  fs.writeFileSync(chrome, script, { mode: 0o755 });
  const saved = { TMPDIR: process.env.TMPDIR, CHROME_PATH: process.env.CHROME_PATH };
  process.env.TMPDIR = tmp;
  process.env.CHROME_PATH = chrome;
  try {
    const browser = await launch({ width: 320, height: 240 });
    const socket = fs.readFileSync(path.join(folder, "socket"), "utf8");
    assert.deepEqual(fs.readdirSync(socket).sort(), ["SingletonCookie", "SingletonSocket"]);
    await browser.close();
    assert.equal(fs.existsSync(socket), false, socket);
    assert.deepEqual(fs.readdirSync(tmp), []);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

const onLinux = { skip: process.platform !== "linux" && "Chrome has such a process on Linux alone" };
const RUNS = "setTimeout(() => {}, 60000)";
const BROKER = ["-e", RUNS, "--", "--type=broker"];

// Whether a process still runs: one that has ended and that nobody has asked about does not.
const isRunning = (pid) => {
  try {
    return !/\) [ZX] /.test(fs.readFileSync(`/proc/${pid}/stat`, "latin1"));
  } catch {
    return false;
  }
};

test("a broker, which names no profile, goes with its Chrome once its helper has ended, and one whose helper runs, or in another process group, stays",
  onLinux, async (t) => {
    const { launch } = require(CHROME_JS);
    const { folder, chrome, tmp } = standIn("broker");
    const [left, kept] = ["left", "kept"].map((name) => path.join(folder, name));
    const started = [];
    t.after(() => started.filter(isRunning).forEach((pid) => process.kill(pid, "SIGKILL")));
    // Another Chrome's helper, with its broker, and a broker nobody started here.
    const helper = spawn(process.execPath, ["-e", `const broker = require("child_process").spawn(process.execPath, ${JSON.stringify(BROKER)}, { stdio: "ignore" });
      require("fs").writeFileSync(${JSON.stringify(kept)}, String(broker.pid)); ${RUNS}`, "--", "--type=gpu-process"], { stdio: "ignore" });
    const apart = spawn(process.execPath, BROKER, { stdio: "ignore", detached: true });
    started.push(helper.pid, apart.pid);
    while (!(fs.existsSync(kept) && fs.readFileSync(kept, "utf8"))) await new Promise((resolve) => setTimeout(resolve, 20));
    const its = Number(fs.readFileSync(kept, "utf8"));
    started.push(its);
    // A Chrome that ends at once and leaves its broker, as one that Ctrl-\ ended does.
    const script = `#!/bin/sh
[ "$1" = --version ] && { echo 'Chromium 140.0.0.0, a stand-in'; exit 0; }
${sq(process.execPath)} -e ${sq(RUNS)} -- --type=broker > /dev/null 2>&1 &
echo $! > ${sq(left)}
sleep 0.3
exit 1
`;
    fs.writeFileSync(chrome, script, { mode: 0o755 });
    await within({ TMPDIR: tmp, CHROME_PATH: chrome }, () => assert.rejects(launch({ width: 320, height: 240 }), /^Error: Chrome stopped \(exit 1\)/));
    const own = Number(fs.readFileSync(left, "utf8"));
    started.push(own);
    assert.equal(isRunning(own), false, "the broker of a Chrome that has ended");
    assert.deepEqual([helper.pid, its, apart.pid].map(isRunning), [true, true, true]);
  });

// Node 24's rmSync ends with no error, and the folder there, once a name in it
// goes away while it walks, as Chrome's helpers remove files as they end; and
// the error it throws for a folder in use has an empty code.
test("a folder rmSync leaves behind without a word, or finds busy, is removed again until it is gone, and one that cannot be is told", { skip }, () => {
  const { removeFolder } = require(path.join(LIB, "running"));
  const real = fs.rmSync;
  const folder = path.join(dir, "left-behind");
  const asked = (answers) => {
    fs.mkdirSync(path.join(folder, "in"), { recursive: true });
    let calls = 0;
    fs.rmSync = (dir, options) => {
      const answer = answers[calls++];
      if (answer) throw Object.assign(new Error(`${answer}: no`), { code: answer === "no code" ? "" : answer });
      return answer === "" ? undefined : real(dir, options);
    };
    try {
      removeFolder(folder);
      return [calls, fs.existsSync(folder)];
    } catch (err) {
      return [calls, fs.existsSync(folder), err.message];
    } finally {
      fs.rmSync = real;
    }
  };
  assert.deepEqual(asked([undefined]), [1, false]);
  assert.deepEqual(asked(["", "", undefined]), [3, false]);
  assert.deepEqual(asked(["EBUSY", "ENOTEMPTY", undefined]), [3, false]);
  assert.deepEqual(asked(["no code", "no code", undefined]), [3, false]);
  assert.deepEqual(asked(["EACCES"]), [1, true, "EACCES: no"]);
  assert.deepEqual(asked(Array(9).fill("")), [9, true, `${folder} could not be removed`]);
  assert.deepEqual(asked(Array(9).fill("EBUSY")), [9, true, "EBUSY: no"]);
  fs.rmSync(folder, { recursive: true });
  removeFolder(folder);
});
