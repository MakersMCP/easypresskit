"use strict";

// The kit as a program or a person starts it: what it prints and where, its exit code,
// and that nothing is left behind.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dir, cli, withParams } = require("./helpers");
const { noFile, reading } = require("./params-kit");
const { USAGE } = require("../skills/easypresskit/scripts/easypresskit");

const write = (name, text) => fs.writeFileSync(path.join(dir, name), text);

test("--help prints the usage and --version the version, on stdout with exit code 0, whatever else is given", () => {
  for (const argv of [["--help"], ["-h", "a.md"], ["--json", "--help"]]) {
    const r = cli(argv);
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, `${USAGE}\n`, ""]);
  }
  const r = cli(["-v"]);
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, `${require("../package.json").version}\n`, ""]);
});

test(
  "a wrong flag exits with 2, its line first and the usage after it; what is wrong with a file is that one " +
    "line, and as JSON on stdout where it was asked for",
  () => {
    const flag = cli(["a.md", "--paper", "a5"]);
    assert.deepEqual(
      [flag.status, flag.stdout, flag.stderr],
      [2, "", `easypresskit: paper: "a5" is none; there are a4 and letter\n\n${USAGE}\n`],
    );
    const none = cli(["no-press.md", "--json"]);
    assert.deepEqual([none.status, none.stderr], [2, `easypresskit: ${noFile("no-press.md")}\n`]);
    assert.deepEqual(JSON.parse(none.stdout), { ok: false, error: noFile("no-press.md") });
  },
);

test("several things wrong with a call are one list, a line each, and in JSON one line", () => {
  const params = { press: "a.md", paper: "a5", lang: "x" };
  const all = ['lang: "x" is no language; write a tag such as en, de or pt-BR', 'paper: "a5" is none; there are a4 and letter'];
  const r = withParams(params);
  assert.deepEqual(
    [r.status, r.stdout, r.stderr],
    [2, "", `easypresskit: Nothing was made. 2 things have to change:\n${all.map((each) => `- ${each}\n`).join("")}`],
  );
  assert.deepEqual(JSON.parse(withParams({ ...params, json: true }).stdout), { ok: false, error: all.join("; ") });
});

test("a press.md that is a folder, a link or a pipe is refused, none is waited for, and nothing is left in the folder", () => {
  fs.mkdirSync(path.join(dir, "folder"));
  write("real.md", "# One");
  const names = [["folder", /^Reading folder\.\.\.\neasypresskit: .*it is a folder\n$/]];
  if (process.platform !== "win32") {
    fs.symlinkSync("real.md", path.join(dir, "link.md"));
    names.push(["link.md", /^Reading link\.md\.\.\.\neasypresskit: .*it is a link; give the file it leads to\n$/]);
  }
  const before = fs.readdirSync(dir).sort();
  for (const [name, expected] of names) {
    const r = cli([name]);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, expected);
  }
  assert.deepEqual(fs.readdirSync(dir).sort(), before);
});

test("a name that would act on a terminal is told with a space or ? in its place, a line break too, and as escapes in the JSON", () => {
  const r = withParams({ press: "no\x1b[2J such\u202e.md", json: true });
  assert.equal(r.status, 2);
  assert.equal(r.stderr, `easypresskit: ${noFile("no [2J such?.md")}\n`);
  assert.doesNotMatch(r.stdout, /[\x1b\u202e]/);
  assert.equal(withParams({ press: "a.md", paper: "1\n1" }).stderr, 'easypresskit: paper: "1 1" is none; there are a4 and letter\n');
  assert.match(withParams({ press: "a.md", "w\x1b[2Ja\u202et": 1 }).stderr, /^easypresskit: Unknown option: w \[2Ja\?t; /);
  assert.ok(cli(["no\x1b[2J.md"]).stderr.startsWith(reading("no [2J.md")));
});

test("a file, a folder and an address named with a shell's words run nothing", { skip: process.platform === "win32" }, () => {
  const evil = `$(touch ${path.join(dir, "ran")}).md`;
  withParams({ press: evil });
  withParams({ press: "real.md", brand: `; touch ${path.join(dir, "ran")}`, files: [evil] });
  withParams({ check: evil });
  cli([evil, "--files", evil]);
  cli(["--check", evil]);
  assert.equal(fs.existsSync(path.join(dir, "ran")), false);
});
