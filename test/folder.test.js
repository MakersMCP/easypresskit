"use strict";

// Which folder a run writes (lib/folder.js, lib/earlier.js): one that is not there or is
// empty, and an earlier kit or check of ours nobody changed. Everything else is refused
// before any work, with the next free folder named.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { spawn } = require("node:child_process");
const { dir } = require("./helpers");
const { folder, WORK_NAME, make, all, holds, refusal, KIT, writeKit, kitIn, checkIn, left, recently } = require("./folder-helpers");

const WINDOWS = process.platform === "win32";
const posix = { skip: WINDOWS && "needs links and modes of a POSIX system" };
const instead = (name) => `give a folder that is not there yet, such as ${name}`;

test(
  "the next free folder is named beside the one that is taken: -2 and on, the next of a row for one in it, " +
    "and a number of the name's own stays",
  () => {
    for (const name of ["next/kit", "next/kit-3", "next/row", "next/row-2", "next/ios-18", "next/taken", "next/taken-2", "next/taken-3"])
      make(name);
    assert.equal(folder.nextFree("next/kit"), "next/kit-2");
    assert.equal(folder.nextFree("next/taken"), "next/taken-4");
    assert.equal(folder.nextFree("next/row-2"), "next/row-3");
    assert.equal(folder.nextFree("next/ios-18"), "next/ios-18-2");
    assert.equal(folder.nextFree("."), "easypresskit-press");
    assert.equal(folder.nextFree(path.resolve("next/kit")), path.resolve("next/kit-2"));
    assert.equal(folder.nextFree(`next/${"n".repeat(255)}`), `next/${"n".repeat(251)}-2`);
  },
);

test(
  "a folder that is not there or is empty is taken, and a file, a link, one below a file and one that may not be written in are refused",
  posix,
  () => {
    make("choose/empty");
    fs.writeFileSync("choose/file", "");
    fs.symlinkSync("nowhere", "choose/link");
    assert.deepEqual([folder.choose("choose/empty").dir, folder.choose("choose/empty").earlier], [path.resolve("choose/empty"), null]);
    assert.equal(folder.choose("choose/new/deep").named, true);
    assert.equal(fs.existsSync("choose/new"), false);
    assert.throws(() => folder.choose("choose/file"), refusal("Cannot write to choose/file: it is a file"));
    assert.throws(
      () => folder.choose("choose/file/in"),
      refusal(`Cannot write to choose/file/in: ${path.resolve("choose/file")} is a file, not a folder`),
    );
    assert.throws(
      () => folder.choose("choose/link"),
      /^Faults: Cannot write to choose\/link: it is a link, and easypresskit writes to no folder that is one/,
    );
    if (process.getuid() === 0) return;
    make("choose/shut");
    fs.chmodSync("choose/shut", 0o555);
    assert.throws(() => folder.choose("choose/shut/new"), refusal("Cannot write to choose/shut/new: permission denied"));
  },
);

test("a folder that is a link out of the folder the run starts in is refused before any work, and by its real path taken", posix, () => {
  const elsewhere = fs.mkdtempSync(path.join(dir, "elsewhere-"));
  make("led");
  fs.symlinkSync(elsewhere, "led/out");
  process.chdir("led");
  try {
    assert.throws(
      () => folder.choose("out/kit"),
      /^Faults: Cannot write to out\/kit: out, on its way, is a link that leads out of the folder /,
    );
    assert.deepEqual(all(elsewhere), []);
    const real = path.join(fs.realpathSync(elsewhere), "kit");
    assert.equal(folder.choose(real).dir, real);
  } finally {
    process.chdir(dir);
  }
});

test(
  "an earlier kit is replaced once the new one is whole: its files go, also those the new one does not " +
    "have, and nothing else stays behind",
  () => {
    kitIn("replaced");
    const first = holds("replaced");
    const plan = folder.choose("replaced");
    assert.deepEqual([plan.earlier.names.sort(), plan.earlier.record.name], [["PRESSKIT.md", "press", "presskit.json"], "Lanternfish One"]);
    const run = folder.begin(plan);
    writeKit(run, { "press/index.html": "another page", "PRESSKIT.md": "# Another" });
    // Until the end the earlier one stands there as it was.
    const { [`${WORK_NAME}/owner.json`]: mark, ...there } = holds("replaced");
    assert.ok(mark);
    for (const name of Object.keys(first)) assert.equal(there[name], first[name], name);
    folder.finish(run);
    assert.deepEqual(all("replaced"), ["PRESSKIT.md", "press", "press/index.html", "presskit.json"]);
    assert.equal(fs.readFileSync("replaced/press/index.html", "utf8"), "another page");
  },
);

test("a kit whose files lie in press-page.zip is told from its folder's, and one under an embargo gives way to one without", () => {
  const run = folder.begin(folder.choose("packed"));
  run.write("press-page.zip", "all of it");
  const [{ file, ...rest }] = run.files();
  const inside = { ...rest, name: "press/index.html", in: file };
  run.write("presskit.json", JSON.stringify({ kit: "easypresskit", format: 1, files: [{ name: file, ...rest }, inside] }));
  folder.finish(run);
  assert.equal(folder.choose("packed").earlier.names.length, 2);
  kitIn("lifted", { "embargoed/index.html": "a page" }, { embargo: true });
  kitIn("lifted");
  assert.deepEqual(
    all("lifted").filter((name) => !name.includes("/")),
    ["PRESSKIT.md", "press", "presskit.json"],
  );
});

test(
  "what a computer puts into a folder by itself stops no run and goes with the kit it lies beside, and a " +
    "folder by such a name is somebody's",
  () => {
    const byComputer = { ".DS_Store": "a", "Thumbs.db": "b", "desktop.ini": "c" };
    make("system/there", byComputer);
    kitIn("system/there");
    assert.deepEqual(
      all("system/there").filter((name) => name in byComputer),
      Object.keys(byComputer),
    );
    make("system/there", { "press/.DS_Store": "a", "press/pictures/Thumbs.db": "b", "Desktop.ini": "c" });
    kitIn("system/there", { "press/index.html": "new" });
    assert.deepEqual(all("system/there"), ["press", "press/index.html", "presskit.json"]);
    // One that comes while the run works, as somebody looks at the folder, stops it neither.
    const run = folder.begin(folder.choose("system/there"));
    writeKit(run);
    make("system/there", { "press/.DS_Store": "a" });
    folder.finish(run);
    assert.equal(fs.readFileSync("system/there/press/index.html", "utf8"), KIT["press/index.html"]);
    // A folder by such a name is somebody's.
    make("system/folder/Thumbs.db/mine");
    assert.throws(
      () => folder.choose("system/folder"),
      /^Faults: system\/folder holds Thumbs\.db\/mine\/, which easypresskit did not write/,
    );
  },
);

test(
  "a file that is somebody's own is named with the next free folder and nothing is touched: beside a kit, " +
    "deep in it, an empty folder, a link and a kit of another",
  posix,
  () => {
    const refused = (name, foreign) => {
      const before = all(name);
      const words = `${name} holds ${foreign}, which easypresskit did not write, and nothing of yours is replaced: ${instead(`${name}-2`)}`;
      assert.throws(() => folder.choose(name), refusal(words));
      assert.deepEqual(all(name), before);
    };
    make("mine/notes", { "notes.txt": "mine" });
    refused("mine/notes", "notes.txt");
    make("mine/hidden", { ".env": "" });
    refused("mine/hidden", ".env");
    for (const [name, file] of [
      ["beside", "notes.txt"],
      ["deep", "press/pictures/b.jpg"],
    ]) {
      kitIn(`mine/${name}`);
      make(`mine/${name}`, { [file]: "mine" });
      refused(`mine/${name}`, file);
    }
    kitIn("mine/folder");
    make("mine/folder/press/empty");
    refused("mine/folder", "press/empty/");
    kitIn("mine/link");
    fs.symlinkSync("index.html", "mine/link/press/home.html");
    refused("mine/link", "press/home.html");
    // A presskit.json of anybody else, of a later format, that names a way out of the folder, or that is a link.
    const one = { name: "press/a.jpg", bytes: 1, sha256: "a".repeat(64) };
    const record = (wrong) => JSON.stringify({ kit: "easypresskit", format: 1, files: [{ ...one, ...wrong }] });
    make("mine/led", { "notes.txt": record({}) });
    make("mine/leads");
    fs.symlinkSync("../led/notes.txt", "mine/leads/presskit.json");
    refused("mine/leads", "presskit.json");
    for (const [at, text] of [
      '{"kit": "presskit", "files": []}',
      "not json",
      "[]",
      '{"kit": "easypresskit", "format": 2, "files": []}',
      record({ name: "../a" }),
      record({ name: "press\\..\\a" }),
      record({ bytes: "1" }),
      record({ sha256: "x" }),
      '{"kit": "easypresskit", "format": 1, "files": {"length": 0}}',
    ].entries()) {
      make(`mine/other-${at}`, { "presskit.json": text });
      refused(`mine/other-${at}`, "presskit.json");
    }
  },
);

test("a file of an earlier kit changed by hand is not undone, by its size or by one letter of it", () => {
  for (const [name, text] of [
    ["longer", "a page and more"],
    ["letter", "a pagE"],
  ]) {
    kitIn(`hand/${name}`);
    fs.writeFileSync(`hand/${name}/press/index.html`, text);
    const words = `hand/${name}/press/index.html was changed by hand since that kit was made, and a run would undo that: `;
    assert.throws(() => folder.choose(`hand/${name}`), refusal(words + instead(`hand/${name}-2`)));
  }
  // One that is gone is nothing to lose.
  kitIn("hand/gone");
  fs.rmSync("hand/gone/press/pictures/a.jpg");
  kitIn("hand/gone");
});

test("with an embargo in the call a kit that may be online is never replaced, and without one it is", () => {
  kitIn("online");
  const own = "give a folder of its own, such as online-2";
  assert.throws(
    () => folder.choose("online", { embargo: true }),
    refusal(`online holds press/, which may be online, and this call has an embargo: ${own}`),
  );
  kitIn("online-zip", { "press-page.zip": "all" });
  assert.throws(() => folder.choose("online-zip", { embargo: true }), /^Faults: online-zip holds press-page\.zip, which may be online/);
  assert.ok(folder.choose("online").earlier);
});

test(
  "an earlier check is replaced where nothing but its three files lies there, and neither a kit nor a " + "check takes the other's place",
  () => {
    checkIn("checked");
    checkIn("checked");
    assert.deepEqual(all("checked"), ["CHECK.md", "check.json", "page.md"]);
    assert.throws(
      () => folder.choose("checked"),
      refusal(`checked holds an earlier check, and a press kit goes into a folder of its own: ${instead("checked-2")}`),
    );
    kitIn("made");
    assert.throws(
      () => folder.choose("made", { kind: "check" }),
      refusal(`made holds an earlier press kit, and a check goes into a folder of its own: ${instead("made-2")}`),
    );
    make("checked", { "notes.md": "mine" });
    assert.throws(() => folder.choose("checked", { kind: "check" }), /^Faults: checked holds notes\.md, which easypresskit did not write/);
  },
);

test(
  "the default folder is the name the kit gives, or the first of -2 and on that is free, also where " +
    "another run takes it first; the kits it went past are known",
  () => {
    assert.equal(folder.byDefault("easypresskit-tip").given, "easypresskit-tip");
    kitIn("easypresskit-tip");
    const plan = folder.byDefault("easypresskit-tip");
    assert.deepEqual(
      [plan.given, plan.passed.map((one) => [one.given, one.record.name])],
      ["easypresskit-tip-2", [["easypresskit-tip", "Lanternfish One"]]],
    );
    // An empty one by the name is somebody's too.
    make("easypresskit-tip-2");
    const run = folder.begin(plan);
    assert.equal(run.given, "easypresskit-tip-3");
    folder.fail(run, new Error("x"));
    assert.equal(fs.existsSync("easypresskit-tip-3"), false);
  },
);

test(
  "a folder another run is writing to is refused, one of another computer for a day, and what no run made " +
    "by the hidden folder's name is somebody's",
  () => {
    const run = folder.begin(folder.choose("busy"));
    const busy = refusal(`Another easypresskit run is writing to busy: wait for it to end, or ${instead("busy-2")}`);
    assert.throws(() => folder.choose("busy"), busy);
    // One that looked before the other began finds it too.
    assert.throws(() => folder.begin({ ...folder.choose("late"), dir: path.resolve("busy"), given: "busy" }), busy);
    assert.equal(folder.byDefault("busy").given, "busy-2");
    folder.fail(run, new Error("x"));

    const elsewhere = (hours) => ({ owner: { pid: 1, host: "another-computer", started: recently(hours) } });
    left("afar", elsewhere(1));
    assert.throws(() => folder.choose("afar"), /^Faults: Another easypresskit run is writing to afar/);
    fs.writeFileSync(path.join("afar", WORK_NAME, "owner.json"), JSON.stringify(elsewhere(25).owner));
    folder.choose("afar");

    make(path.join("strange", WORK_NAME), { "notes.txt": "mine" });
    for (const [at, owner] of ["{", "[]", '{"pid": "1"}', " ".repeat(20_000)].entries()) left(`odd-${at}`, { owner });
    for (const name of ["strange", "odd-0", "odd-1", "odd-2", "odd-3"]) {
      const foreign = new RegExp(`^Faults: ${name} holds \\.easypresskit-work, which easypresskit did not write`);
      assert.throws(() => folder.choose(name), foreign, name);
    }
  },
);

test(
  "a run that was killed is over where no process takes it up, though its number still answers",
  { skip: process.platform !== "linux" && "reads /proc", timeout: 60_000 },
  async () => {
    // What the shell turns into never asks for the child it started, and neither does the
    // first process of many a container. The shell itself does, before its next words, so the
    // child is ended once the shell has turned.
    const parent = spawn("/bin/sh", ["-c", "sleep 60 & echo $!; exec sleep 60"], { stdio: ["ignore", "pipe", "ignore"] });
    try {
      const pid = Number(await new Promise((resolve) => parent.stdout.once("data", resolve)));
      const told = (of, file) => fs.readFileSync(`/proc/${of}/${file}`, "latin1");
      const until = async (what, holds) => {
        for (const began = Date.now(); !holds(); await new Promise((resolve) => setTimeout(resolve, 5)))
          assert.ok(Date.now() - began < 40_000, what);
      };
      await until("the shell turns into the other program", () => told(parent.pid, "cmdline").startsWith("sleep"));
      process.kill(pid, "SIGKILL");
      await until("the child ends", () => /\) Z/.test(told(pid, "stat")));
      process.kill(pid, 0);
      const by = (number) => ({ owner: { pid: number, host: os.hostname(), started: recently() } });
      left("ended", by(pid));
      folder.choose("ended");
      left("going", by(parent.pid));
      assert.throws(() => folder.choose("going"), /^Faults: Another easypresskit run is writing to going/);
    } finally {
      parent.kill("SIGKILL");
    }
  },
);
