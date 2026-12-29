"use strict";

// lib/keys.js: what can be a key in an address is left out, of one that somebody typed, also
// a little wrong, and of those in the words of a page.

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");
const { dir, CLI, LIB, withParams } = require("./helpers");
const { withoutKeys, loginsOut, keysOut, pathOf, nameIn } = require(path.join(LIB, "keys"));

const UNSEEN = "\u200b";
// [as it was typed, as a refusal quotes it], each meant as an address.
const TYPED = [
  ["https://files.example/x", "https://files.example/x"], ["https:/ada:PLANTED@files.example/x", "https:/...@files.example/x"],
  ["//ada:PLANTED@files.example/x", "//...@files.example/x"], ['"https://ada:PLANTED@files.example/x"', '"https://...@files.example/x"'],
  [`${UNSEEN}https://ada:PLANTED@files.example/x`, `${UNSEEN}https://...@files.example/x`], ["https://PLANTED@files.example/a@2x.png", "https://...@files.example/a@2x.png"],
  ["ada:PLANTED@files.example/x", "...@files.example/x"], ["https:ada:PLANTED@files.example/x", "...@files.example/x"],
  ["files.example/x#k=PLANTED", "files.example/x#..."], ["files.example/x?k=PLANTED", "files.example/x?..."],
  ["ftp://ada:PLANTED@files.example/a?key=PLANTED#PLANTED", "ftp://...@files.example/a?..."], ["https://ada:PLAN#TED@files.example", "https://...@files.example"],
];

test("an address somebody typed is quoted without its keys, also where it is a little wrong", () => {
  for (const [typed, quoted] of TYPED) assert.equal(withoutKeys(typed, { isAddress: true }), quoted);
});

test("the name of a file or a folder is quoted as it is", () => {
  for (const name of ["press.md", "work/C# tools/press.md", "/srv/ada@home/press.md", "C:\\Users\\ada@home\\press.md", "C:/ada@home/press.md",
    "Talk 10:30 @ the bench.md", "https:", "what?", "//server/share/notes: draft @ home", "\\\\?\\C:\\Users\\ada@home\\photos", "//?/C:/Users/ada@home/photos"]) {
    assert.equal(withoutKeys(name), name);
    assert.equal(withoutKeys(name, { isFile: true }), name);
  }
  assert.equal(withoutKeys("What next? draft.md", { isFile: true }), "What next? draft.md");
  assert.equal(withoutKeys("https://files.example/x?k=PLANTED", { isFile: true }), "https://files.example/x?...");
  const run = spawnSync(process.execPath, [CLI, "What next? draft.md", "b.md", "--json"], { cwd: dir, encoding: "utf8", timeout: 120000 });
  assert.match(run.stdout + run.stderr, /What next\? draft\.md, b\.md/);
  const none = withParams({ press: "# Lanternfish One\n\nA light.\n\n## Facts\n\n- Price: 89 euros\n", lang: "en", files: ["Q3? final"] });
  assert.match(none.stderr, /files: there is nothing at Q3\? final/);
});

test("a value of 60 MB is read once and no more", () => {
  for (const value of ["a".repeat(60_000_000), ":@".repeat(30_000_000), `https://${"a?".repeat(30_000_000)}`]) {
    const began = performance.now();
    withoutKeys(value, { isAddress: true });
    assert.ok(performance.now() - began < 2_000, value.slice(0, 20));
  }
});

test("a refusal of the program quotes no key, for a check, the page and both texts, as words and as JSON", () => {
  for (const [typed] of TYPED.filter(([one]) => one.includes("PLANTED"))) {
    const calls = [{ check: typed }, { press: "# Lanternfish One\n\nA light.\n", page: typed }, { press: `${typed}.md` },
      { press: "# Lanternfish One\n\nA light.\n\n## Facts\n\n- Price: 89 euros\n", lang: "en", release: `${typed}.md` }];
    for (const call of calls)
      for (const json of [false, true]) {
        const isName = !("check" in call || "page" in call);
        // A file may have a "#" in its name, so there it is quoted.
        if (isName && /^files\.example\/x#/.test(typed)) continue;
        const run = withParams({ ...call, json });
        assert.equal(run.status, 2, run.stderr);
        assert.doesNotMatch(run.stderr + run.stdout, /PLAN|TED/, JSON.stringify(call));
      }
  }
});

test("a file or a folder of a call is quoted without the password of an address given for it, also where Windows looks for its host", () => {
  const press = ["# Lanternfish One\n\nA light.\n\n## Facts\n\n- Price: 89 euros\n", "--lang", "en"];
  for (const typed of ["//ada:PLANTED@files.example/x", "\\\\ada:PLANTED@files.example\\x", "//ada:PLAN/TED@files.example/x"]) {
    const calls = [["--check", typed], ["--check", __dirname, "--out", typed], [typed, "b.md"], [`--file=${typed}`],
      ...["--brand", "--fonts", "--before", "--files", "--out"].map((name) => [...press, name, typed])];
    for (const argv of calls) for (const SHARE_ANSWERS of ["UNKNOWN", "EPERM"]) {
      const args = ["--require", path.join(__dirname, "fixtures", "no-share.js"), CLI, ...argv, "--json"];
      const run = spawnSync(process.execPath, args, { cwd: dir, encoding: "utf8", timeout: 120000, env: { ...process.env, SHARE_ANSWERS } });
      assert.equal(run.status, 2, run.stderr);
      assert.doesNotMatch(run.stderr + run.stdout, /PLAN|TED/, argv.join(" "));
    }
  }
});

test("the words of a page keep all but the keys of their addresses", () => {
  for (const [words, without] of [
    ["see http://ada:PLANTED@files.example/a?k=1, now", "see http://...@files.example/a?k=1, now"], ["Mail:press@lanternfish.example", "Mail:press@lanternfish.example"],
    ["https://films.example/@ada and //x", "https://films.example/@ada and //x"], ["either // or @ada", "either // or @ada"],
    ["//a@b.example //c:d@e.example", "//...@b.example //...@e.example"],
  ]) assert.equal(loginsOut(words), without);
  assert.equal(loginsOut("by ada:word@files.example", ["ada:word@"]), "by ...@files.example");
  assert.equal(keysOut("What now? See https://a.example/b?c=d#e and c.zip%3Fd"), "What now? See https://a.example/b?... and c.zip%3Fd");
  assert.equal(keysOut("a.example/b?c=d&e=ü#f", "https://a.example/b?c=d&e=ü#f"), "a.example/b?...#...");
  assert.equal(keysOut("Press kit", "https://press@a.example/?p"), "Press kit");
});

test("a path and a name end at a \"?\" that is written as a part of them, and a name keeps its \"#\"", () => {
  const of = (rest) => pathOf(`https://a.example/${rest}`);
  assert.deepEqual([of("a/kit.zip%3Fk=1"), of("a/kit.zip%253Fk=1"), of("kit.zip%23k=1"), of("Take%20%231.jpg"), of("C%23/kit.zip?k=1")], [
    { path: "/a/kit.zip", isCut: true }, { path: "/a/kit.zip", isCut: true }, { path: "/kit.zip", isCut: true },
    { path: "/Take%20%231.jpg", isCut: false }, { path: "/C%23/kit.zip", isCut: false }]);
  assert.deepEqual(["kit.zip?k=1", "kit.zip%3Fk=1", "kit.zip#k=1", "Take #1.jpg", "kit.zip"].map(nameIn), ["kit.zip", "kit.zip", "kit.zip", "Take #1.jpg", "kit.zip"]);
});
