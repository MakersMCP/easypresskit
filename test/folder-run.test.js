"use strict";

// What a run does in its folder (lib/folder.js): its files come in a hidden folder and
// move out of it whole, a run that fails leaves everything as it was, and one that was
// killed is found by the next.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { folder, WORK_NAME, make, all, holds, refusal, failure, sum, writeKit, kitIn, left } = require("./folder-helpers");

const WINDOWS = process.platform === "win32";

// Runs `step` with renameSync replaced by what `make` gives for the real one.
function withRename(replace, step) {
  const { renameSync } = fs;
  fs.renameSync = replace(renameSync);
  try {
    return step();
  } finally {
    fs.renameSync = renameSync;
  }
}
const thrown = (step) => {
  try {
    step();
  } catch (err) {
    return err;
  }
  return assert.fail("nothing was thrown");
};

test(
  "a run's files come in a hidden folder nobody else may write in and move out of it whole, presskit.json " +
    "last, with the size and the SHA-256 of each",
  () => {
    const run = folder.begin(folder.choose("whole/kit"));
    if (!WINDOWS)
      for (const at of [WORK_NAME, `${WORK_NAME}/new`]) assert.equal(fs.statSync(path.join("whole/kit", at)).mode & 0o022, 0, at);
    assert.deepEqual(run.write("page.jpg", "one"), { file: "page.jpg", bytes: 3, sha256: sum("one") });
    const film = run.open("press/film/a.mp4");
    for (const piece of ["a", "bc"]) film.write(Buffer.from(piece));
    assert.deepEqual(film.end(), { file: "press/film/a.mp4", bytes: 3, sha256: sum("abc") });
    for (const name of ["press/pictures/web/a-800.webp", "aside/still.png", "PRESSKIT.md", "presskit.json"]) run.write(name, name);
    assert.equal(run.read("press/pictures/web/a-800.webp").toString(), "press/pictures/web/a-800.webp");
    assert.equal(run.read("aside/still.png").toString(), "aside/still.png");
    assert.equal(run.readPart("press/film/a.mp4", 1, 99).toString(), "bc");
    assert.deepEqual(
      all("whole/kit").filter((name) => !name.startsWith(WORK_NAME)),
      [],
    );
    const moved = [];
    const noting = (real) => (from, to) => {
      if (!moved.includes(path.basename(to))) moved.push(path.basename(to));
      return real(from, to);
    };
    withRename(noting, () => folder.finish(run));
    // The order they move in is the one the disk is asked in.
    assert.deepEqual(moved, ["PRESSKIT.md", "page.jpg", "press", "presskit.json"]);
    assert.deepEqual(all("whole/kit"), [
      "PRESSKIT.md",
      "page.jpg",
      "press",
      "press/film",
      "press/film/a.mp4",
      "press/pictures",
      "press/pictures/web",
      "press/pictures/web/a-800.webp",
      "presskit.json",
    ]);
    const files = ["page.jpg", "press/film/a.mp4", "press/pictures/web/a-800.webp", "PRESSKIT.md", "presskit.json"];
    assert.deepEqual(
      run.files().map((each) => each.file),
      files,
    );
  },
);

test("a folder set aside is no part of what the run hands over, and its files can still be read", () => {
  const run = folder.begin(folder.choose("aside"));
  run.write("press/index.html", "a page");
  run.write("press/pictures/a.jpg", "a picture");
  run.setAside("press");
  assert.equal(run.read("aside/press/pictures/a.jpg").toString(), "a picture");
  run.write("press-page.zip", "all of it");
  run.write("presskit.json", "{}");
  assert.deepEqual(
    run.files().map((each) => each.file),
    ["press-page.zip", "presskit.json"],
  );
  folder.finish(run);
  assert.deepEqual(all("aside"), ["press-page.zip", "presskit.json"]);
});

test("a run writes no file outside its folder or in one it does not know, whatever its name, and never one twice", () => {
  const run = folder.begin(folder.choose("names"));
  const wrong = [
    "../a",
    "a/b",
    "press/../a",
    "/etc/a",
    "press/fonts/..",
    "press/fonts/",
    "",
    "press\\a",
    "a\0b",
    "n".repeat(256),
    "aside/b/a",
  ];
  for (const name of wrong) assert.throws(() => run.write(name, "x"), /^Error: easypresskit does not write a file named /, name);
  run.write("press/index.html", "one");
  assert.throws(
    () => run.write("press/index.html", "two"),
    (err) => err.code === "EEXIST",
  );
  folder.fail(run, new Error("x"));
  assert.equal(fs.existsSync("names"), false);
});

test("a run that fails takes away its files and the folders it made, and leaves an empty folder and an earlier kit as they were", () => {
  make("fails/there");
  kitIn("fails/kit");
  const before = holds("fails/kit");
  for (const out of ["fails/new/deep", "fails/there", "fails/kit"]) {
    const run = folder.begin(folder.choose(out));
    run.write("press/pictures/a.jpg", "a");
    run.open("press/film/a.mp4").write(Buffer.from("a"));
    assert.equal(folder.fail(run, new Error("it broke")).message, "it broke");
  }
  assert.deepEqual(fs.readdirSync("fails").sort(), ["kit", "there"]);
  assert.deepEqual([all("fails/there"), holds("fails/kit")], [[], before]);
});

test(
  "a disk with no room left ends the run in words that name the folder and what helps, wherever a file of " +
    "the run's meets it, and nothing stays",
  () => {
    const help = ', so nothing was written there: make room, or give a folder on another disk as "out"';
    const { writeFileSync, writeSync } = fs;
    const refusing =
      (told, at) =>
      (first, ...more) => {
        if (typeof first === "number" || path.basename(String(first)) === at)
          throw Object.assign(new Error("ENOSPC: no space left on device, write"), told);
        return writeFileSync(first, ...more);
      };
    for (const [told, at, words] of [
      [{ code: "ENOSPC" }, "page.jpg", "No space is left on the disk of full/new"],
      [{ code: "ENOSPC" }, "owner.json", "No space is left on the disk of full/new"],
      [{ code: "EDQUOT" }, "page.jpg", "The disk quota is used up on the disk of full/new"],
      [{ errno: -122, code: "Unknown system error -122" }, "a.mp4", "The disk quota is used up on the disk of full/new"],
      [{ code: "EFBIG" }, "a.mp4", "This system takes no file so large on the disk of full/new"],
    ]) {
      let run;
      let said;
      Object.assign(fs, { writeFileSync: refusing(told, at), writeSync: refusing(told, at) });
      try {
        run = folder.begin(folder.choose("full/new"));
        run.write("page.jpg", "one");
        run.open("press/film/a.mp4").write(Buffer.from("a"));
      } catch (err) {
        said = run ? folder.fail(run, err) : err;
      } finally {
        Object.assign(fs, { writeFileSync, writeSync });
      }
      assert.equal(said.message, words + help, at);
      assert.equal(said.faults, undefined);
      assert.equal(fs.existsSync("full"), false);
    }
  },
);

test(
  "what comes into the folder or is changed in the earlier kit while a run works, and an input that " +
    "changed, end it with nothing moved",
  () => {
    const end = 'changed while the run worked, so none of its files went in: look at that folder, and run it again or with another "out"';
    const working = (name) => {
      const run = folder.begin(folder.choose(name));
      writeKit(run, { "press/index.html": "new" });
      return run;
    };
    for (const [name, file, there] of [
      ["came/empty", "mine.txt", false],
      ["came/kit", "press/b.jpg", true],
      ["came/hand", "press/index.html", true],
    ]) {
      if (there) kitIn(name);
      const run = working(name);
      make(name, { [file]: "mine" });
      const before = holds(name);
      assert.throws(() => folder.finish(run), failure(`${file} in ${name} ${end}`));
      folder.fail(run, new Error("x"));
      for (const each of all(name)) assert.ok(!each.startsWith(WORK_NAME), each);
      for (const [each, text] of Object.entries(holds(name))) assert.equal(text, before[each], each);
      assert.equal(fs.readFileSync(path.join(name, file), "utf8"), "mine");
    }
    const { readBytes } = require(path.join(LIB, "files"));
    fs.writeFileSync("given.md", "# One");
    // A file read more than once, as a picture is, has to stay as it was.
    readBytes("given.md", 100, "a text", { again: true });
    const run = working("came/input");
    fs.writeFileSync("given.md", "# Two of them");
    assert.throws(() => folder.finish(run), failure(/given\.md/));
    folder.fail(run, new Error("x"));
    assert.equal(fs.existsSync("came/input"), false);
  },
);

test("a move that fails is undone, whichever it is: the earlier kit stands there as it was, and nothing of the new one", () => {
  kitIn("undone");
  const before = holds("undone");
  // Three of the earlier kit go aside, then three come in.
  for (let which = 1; which <= 6; which++) {
    const run = folder.begin(folder.choose("undone"));
    writeKit(run, { "press/index.html": "new", "PRESSKIT.md": "# New" });
    let count = 0;
    const failing = (real) => (from, to) => {
      if (++count === which) throw Object.assign(new Error("ENOSPC: no space left on device, rename"), { code: "ENOSPC" });
      return real(from, to);
    };
    const said = withRename(failing, () => thrown(() => folder.finish(run)));
    assert.equal(
      said.message,
      "Could not move the files into undone: no space is left on the disk. The folder is as it was",
      String(which),
    );
    assert.equal(folder.fail(run, said), said);
    assert.deepEqual(holds("undone"), before, String(which));
  }
});

test("where a file of the earlier kit cannot be moved back either, it is named and stays, and the next run says where it waits", () => {
  kitIn("stuck");
  const run = folder.begin(folder.choose("stuck"));
  writeKit(run, { "press/index.html": "new" });
  let count = 0;
  // The third move fails, and so does the one that takes the second back.
  const failing = (real) => (from, to) => {
    if ([3, 4].includes(++count)) throw Object.assign(new Error("EIO: i/o error, rename"), { code: "EIO" });
    return real(from, to);
  };
  const said = withRename(failing, () => thrown(() => folder.finish(run)));
  assert.match(said.message, /^Could not move the files into stuck: .*\. \.easypresskit-work\/earlier\/press could not be moved back$/);
  folder.fail(run, said);
  assert.equal(fs.readFileSync(path.join("stuck", WORK_NAME, "earlier/press/index.html"), "utf8"), "a page");
});

test(
  "what a killed run alone had made is taken away by the next run into that folder, by out and by the " +
    "default name, and it is said; under an embargo so",
  () => {
    left("killed/kit");
    left("killed/secret", { web: "embargoed" });
    assert.equal(folder.byDefault("killed/kit").given, "killed/kit");
    for (const [plan, said] of [
      [
        folder.choose("killed/secret"),
        "A run that was stopped on 3 March had left a kit under embargo here in a hidden folder; it is gone now.",
      ],
      [folder.byDefault("killed/kit"), "A run that was stopped on 3 March had left its files here in a hidden folder; they are gone now."],
    ]) {
      const run = folder.begin(plan);
      assert.equal(run.said, said);
      writeKit(run, { "press/index.html": "new" });
      folder.finish(run);
      assert.deepEqual(all(run.given), ["press", "press/index.html", "presskit.json"]);
    }
  },
);

test("a killed run's folder with something in it no run made stays with it, and the refusal says so", () => {
  left("odd");
  make(path.join("odd", WORK_NAME, "mine"));
  assert.throws(
    () => folder.begin(folder.choose("odd")),
    /^Faults: Cannot write to odd: a stopped run left \.easypresskit-work there, and .* \(it holds \w+\); remove it, or give /,
  );
  assert.ok(fs.existsSync(path.join("odd", WORK_NAME, "mine")));
});

test(
  "a hidden folder that holds an earlier kit's file is never taken away, and the refusal says where the " +
    "files wait and what that run brought in",
  () => {
    kitIn("pieces");
    left("pieces");
    const hidden = path.join("pieces", WORK_NAME);
    fs.mkdirSync(path.join(hidden, "earlier"));
    for (const name of ["press", "presskit.json"]) fs.renameSync(path.join("pieces", name), path.join(hidden, "earlier", name));
    fs.writeFileSync(path.join(hidden, "moves.json"), JSON.stringify({ new: ["press", "page.jpg", "../../x", "PRESSKIT.md"] }));
    fs.renameSync(path.join(hidden, "new/press"), "pieces/press");
    const before = holds("pieces");
    const words =
      "pieces holds an earlier press kit in pieces: a run that was stopped had set its files aside in pieces/.easypresskit-work/earlier. " +
      "First move press out of it, which that run brought in, then move those files back into pieces, remove " +
      ".easypresskit-work and run again, " +
      "or give a folder that is not there yet, such as pieces-2";
    assert.throws(() => folder.choose("pieces"), refusal(words));
    assert.equal(folder.byDefault("pieces").given, "pieces-2");
    assert.deepEqual(holds("pieces"), before);
  },
);

test(
  "a folder in a place that makes none, as /proc, is refused in words and does not go round without end",
  {
    skip: process.platform !== "linux" && "needs /proc",
    timeout: 30000,
  },
  () => {
    const { accessSync } = fs;
    // As for root, whom the look before any work stops nowhere.
    fs.accessSync = () => {};
    try {
      const plan = folder.choose("/proc/easypresskit/kit");
      assert.throws(() => folder.begin(plan), /^Faults: Cannot write to \/proc\/easypresskit\/kit: no such file$/);
    } finally {
      fs.accessSync = accessSync;
    }
  },
);

test(
  "others can neither read a run's files before they are in place nor put any there, whatever the umask lets them",
  {
    skip: WINDOWS && "no such modes on Windows",
  },
  () => {
    const before = process.umask(0);
    try {
      const run = folder.begin(folder.choose("open"));
      assert.equal(fs.statSync(path.join("open", WORK_NAME, "new")).mode & 0o777, 0o700);
      assert.equal(fs.statSync(path.join("open", WORK_NAME, "aside")).mode & 0o777, 0o700);
      assert.equal(fs.statSync(path.join("open", WORK_NAME)).mode & 0o022, 0);
      writeKit(run);
      folder.finish(run);
    } finally {
      process.umask(before);
    }
    assert.equal(fs.statSync("open/press/index.html").mode & 0o777, 0o666);
  },
);

test(
  "a folder that comes to have the name of the one a run works in is left as it was, and the run says its own was moved away",
  {
    skip: process.platform !== "linux" && "folders are held by what they are on Linux",
  },
  () => {
    make("held");
    const run = folder.begin(folder.choose("held"));
    writeKit(run);
    fs.renameSync("held", "held-away");
    make("held", { "mine.txt": "mine" });
    const err = folder.fail(
      run,
      thrown(() => folder.finish(run)),
    );
    assert.match(
      err.message,
      /^Cannot write to held: another folder came in its place while the run worked\. .*, and nothing was moved or removed through it$/,
    );
    assert.deepEqual(all("held"), ["mine.txt"]);
  },
);
