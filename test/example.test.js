"use strict";

// The example in the repository: the call its README names makes the kit that stands beside
// it, out of what was given there. The sizes of the files differ with the fonts and the
// browser of a computer, and nothing else may.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dir, cli, WITHOUT_CHROME } = require("./helpers");

const EXAMPLE = path.join(__dirname, "..", "example");
const text = (...names) => fs.readFileSync(path.join(...names), "utf8");
const filesIn = (folder) =>
  fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    .sort();
const AGAIN = "the kit makes another one now: run the call of example/README.md there, and look at what comes out";

test("the example is what the kit makes of it, by the call its README names", { skip: WITHOUT_CHROME }, () => {
  const [, call] = /^```bash\nnpx easypresskit@latest ([^\n]+) --out kit\n```$/m.exec(text(EXAMPLE, "README.md"));
  const out = path.join(dir, "example-kit");
  const run = cli([...call.split(" "), "--out", out], { cwd: EXAMPLE });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(filesIn(out), filesIn(path.join(EXAMPLE, "kit")), AGAIN);
  for (const name of ["index.html", "press.css", "lanternfish-one-press-release.html"]) {
    const [made, stands] = [out, path.join(EXAMPLE, "kit")].map((kit) => text(kit, "press", name).replace(/\d+(?:\.\d+)?\s[KM]B/g, "N KB"));
    assert.equal(made, stands, `${name}: ${AGAIN}`);
  }
});

test("what the example's README links to is there, and nothing in the example names a place of this computer", () => {
  const links = [...text(EXAMPLE, "README.md").matchAll(/\]\(([^)]+)\)/g)].map(([, to]) => to).filter((to) => !/^https:/.test(to));
  assert.ok(links.length >= 8, links.join(", "));
  for (const to of links) assert.ok(fs.existsSync(path.join(EXAMPLE, to)), to);
  for (const name of filesIn(EXAMPLE).filter((one) => /\.(?:md|json|html|css|svg|yml)$/.test(one)))
    assert.doesNotMatch(text(EXAMPLE, name), /\/(?:home|Users|tmp)\/|[A-Z]:\\/, name);
});
