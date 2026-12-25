"use strict";

// The paths a run takes (lib/paths.js), held as whole paths from the folder it
// starts in to what leaves room for what it makes or reads in them, and every name in
// them to 255 characters and to what its own disk takes, before any work; and the
// names the kit makes itself, of its default folder and of every file.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { dir, CLI } = require("./helpers");
const { cut } = require("../skills/easypresskit/scripts/lib/params");
const {
  PATH_MOST,
  MADE_MOST,
  OUT_ROOM,
  BOUNDS,
  defaultName,
  defaultRefusal,
  startRefusal,
  rootName,
  rootIn,
  defaultCheckName,
  freeName,
} = require("../skills/easypresskit/scripts/lib/paths");

const linux = { skip: process.platform !== "linux" && "the paths here are Linux's" };
const bytes = (text) => Buffer.byteLength(text);

// A path under `from` whose whole path is `most` bytes, of names of at most 200
// bytes with é and 🎬 in them.
function deep(from, most) {
  let at = from;
  for (let need = most - bytes(at); need > 0; need = most - bytes(at)) {
    let take = Math.min(201, need);
    if (need - take > 0 && need - take < 8) take -= 8;
    at = path.join(at, take > 7 ? `é🎬${"x".repeat(take - 7)}` : "x".repeat(take - 1));
  }
  assert.equal(bytes(at), most);
  return at;
}

const call = (more) => ({
  press: null,
  release: null,
  brand: null,
  fonts: null,
  files: null,
  before: null,
  out: null,
  check: null,
  ...more,
});
const calls = {
  file: [(at) => call({ press: { file: at } }), "press"],
  files: [(at) => call({ files: ["shots", at] }), "files, item 2,"],
  brand: [(brand) => call({ brand }), "brand"],
  fonts: [(fonts) => call({ fonts }), "fonts"],
  before: [(before) => call({ before }), "before"],
  check: [(folder) => call({ check: { folder } }), "check"],
  out: [(out) => call({ out }), "out"],
};

test("each path is taken at its bound and refused one byte past it, as a whole path from the folder the run starts in", linux, () => {
  assert.deepEqual(Object.fromEntries(Object.entries(BOUNDS).map(([name, { most }]) => [name, most])), {
    file: 4095,
    files: 4095,
    brand: 4084,
    fonts: 4084,
    before: 4081,
    check: 4084,
    out: PATH_MOST - OUT_ROOM,
  });
  process.chdir(dir);
  for (const [name, [make, label]] of Object.entries(calls)) {
    const { most } = BOUNDS[name];
    const at = deep(dir, most);
    assert.equal(startRefusal(make(at)), "", name);
    assert.equal(startRefusal(make(path.relative(dir, at))), "", name);
    const past = deep(dir, most + 1);
    for (const given of [past, path.relative(dir, past)]) {
      const said = startRefusal(make(given));
      const from = `${label}: ${BOUNDS[name].what} may have a whole path of ${most} bytes at most, `;
      assert.ok(said.startsWith(from) && said.endsWith(`as this one has ${most + 1}: ${cut(given)}`), said);
    }
  }
});

test(
  "through the command line a path past its bound is refused as the parameters are taken, and their file is left as it was",
  linux,
  () => {
    // As it is given it is within the bound, and as a whole path it is not.
    const out = path.relative(dir, deep(dir, BOUNDS.out.most + 1));
    const job = path.join(dir, "job.json");
    fs.writeFileSync(job, JSON.stringify({ press: "a.md", out }));
    const r = spawnSync(process.execPath, [CLI, "--params-once", job], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^easypresskit: out: a folder may have a whole path of \d+ bytes at most, .* was left as it was\n$/);
    assert.ok(fs.existsSync(job));
  },
);

test("a run into a folder at its bound makes its deepest file there", linux, () => {
  const folder = require("../skills/easypresskit/scripts/lib/folder");
  const at = deep(dir, BOUNDS.out.most);
  const run = folder.begin(folder.choose(at));
  const name = `press/pictures/web/${"l".repeat(MADE_MOST)}`;
  run.write(name, "a picture");
  run.write("presskit.json", "{}");
  folder.finish(run);
  assert.deepEqual(fs.readdirSync(at).sort(), ["press", "presskit.json"]);
  assert.equal(fs.readFileSync(path.join(at, name), "utf8"), "a picture");
});

test(
  "a name its own disk does not take is told before any work, though 255 characters of it are taken, and no folder is made",
  linux,
  (t) => {
    const name = "é".repeat(130);
    const before = fs.readdirSync(dir).sort();
    const run = (params) =>
      spawnSync(process.execPath, [CLI, "--params", "-"], { cwd: dir, encoding: "utf8", input: JSON.stringify(params) });
    const takes = (() => {
      try {
        return fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false }) === undefined;
      } catch {
        return false;
      }
    })();
    if (takes) return t.skip("the disk of the temp folder takes a name of 260 bytes");
    for (const params of [{ press: "a.md", out: `new/${name}` }, { press: name }]) {
      const r = run(params);
      assert.equal(r.status, 2);
      assert.equal(
        r.stderr,
        `easypresskit: ${params.out ? "out" : "press"} holds a name of 260 bytes, longer than its disk takes; ` +
          `give one with shorter names: ${cut(name)}\n`,
      );
    }
    assert.deepEqual(fs.readdirSync(dir).sort(), before);
  },
);

test(
  "a run started in a folder that is gone is refused in words, and in one too deep for the default folder told so once the words are read",
  linux,
  () => {
    const gone = path.join(dir, "gone");
    fs.mkdirSync(gone);
    const r = spawnSync("sh", ["-c", 'rmdir "$PWD" && exec "$0" "$@"', process.execPath, CLI, "a.md"], { cwd: gone, encoding: "utf8" });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /^easypresskit: The folder easypresskit was started in is not there any more: run it from one that is there\n/);
    const at = deep(dir, BOUNDS.out.most - "-999".length - bytes("/easypresskit-one"));
    fs.mkdirSync(at, { recursive: true });
    process.chdir(at);
    try {
      assert.equal(defaultRefusal("easypresskit-one"), "");
      assert.match(
        defaultRefusal("easypresskit-once"),
        /^The folder a run makes here by default has a whole path of \d+ bytes, .*; give "out", a folder with a shorter path: /,
      );
    } finally {
      process.chdir(dir);
    }
  },
);

test(
  "the default folder is named from the kit's name in small plain letters, German with its two vowels, and " +
    "is called press where nothing of the name can be written so",
  () => {
    for (const [name, root] of [
      ["What's new in 0.3.2", "whats-new-in-0-3-2"],
      ["Café şarkısı, İstanbul", "cafe-sarkisi-istanbul"],
      ["../../etc", "etc"],
      ["👋 Hi", "hi"],
      ["水漏れ", "press"],
      ["!?", "press"],
      ["a".repeat(50), "a".repeat(32)],
      ["Lanternfish One for everybody on wheels", "lanternfish-one-for-everybody"],
    ])
      assert.equal(rootName(name), root, name);
    assert.equal(rootName("Grüne Lampe", { german: true }), "gruene-lampe");
    assert.equal(rootName("灯台", { page: "https://www.hoshi-mado.example/press" }), "hoshi-mado");
    assert.equal(rootName("灯台", { page: null }), "press");
    assert.equal(defaultName("lanternfish-one"), "easypresskit-lanternfish-one");
    for (const [target, name] of [
      [{ url: "https://www.Lanternfish.example:8443/a" }, "lanternfish.example"],
      [{ url: "https://[2001:db8::1]/" }, "2001-db8-1"],
      [{ folder: "sites/Lanternfish site/" }, "lanternfish-site"],
      [{ folder: "図" }, "page"],
    ])
      assert.equal(defaultCheckName(target), `easypresskit-check-${name}`);
  },
);

test(
  "a name the kit makes is one every system takes, gets a number where it is there in any capitals, and is " +
    "never longer than the bound, the day of an embargo before it",
  () => {
    const taken = new Set();
    const names = ["Lamp", "lamp", "LAMP"].map((stem) => freeName(stem, ".jpg", taken));
    assert.deepEqual(names, ["Lamp.jpg", "lamp-2.jpg", "LAMP-3.jpg"]);
    assert.deepEqual(
      ["con", "com1", "", "nul"].map((stem) => freeName(stem, ".png", new Set())),
      ["file-con.png", "file-com1.png", "file.png", "file-nul.png"],
    );
    const prefix = "embargoed-until-2027-03-03-";
    const long = new Set();
    for (let n = 0; n < 12; n++) {
      const name = freeName("b".repeat(300), ".webp", long, { prefix });
      assert.ok(name.startsWith(prefix) && name.endsWith(".webp") && name.length <= MADE_MOST, name);
    }
    assert.equal(long.size, 12);
  },
);

test("the start of the files' names is read out of an earlier kit's ZIP, and only in the form this kit gives it", () => {
  const from = (...names) => rootIn({ files: names.map((name) => ({ name })) });
  assert.equal(from("press/index.html", "press/lanternfish-one-press-kit.zip"), "lanternfish-one");
  assert.equal(from("embargoed/embargoed-until-2027-03-03-lanternfish-one-press-kit.zip"), "lanternfish-one");
  assert.equal(from("lanternfish-one-press-kit.zip"), "lanternfish-one");
  assert.equal(from("press/press-kit.zip"), "press");
  // The record can be anybody's.
  const long = `${"a".repeat(33)}-press-kit.zip`;
  for (const name of ["Lantern-press-kit.zip", "a b-press-kit.zip", "<b>-press-kit.zip", "-press-kit.zip", long, "kit.zip"])
    assert.equal(from(name), "", name);
  for (const record of [{}, { files: "x" }, { files: [null, 7, { name: 7 }, {}] }]) assert.equal(rootIn(record), "");
});
