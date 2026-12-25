"use strict";

// A product that gets another name, each call a whole run: its files keep the names an earlier kit gave them.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { WITHOUT_CHROME } = require("./helpers");
const { smallKit, make, well, lineWith, everyFile, SMALL, TALL } = require("./whole");

const chrome = { skip: WITHOUT_CHROME, timeout: 120_000 };

test("a product under a new name keeps the names of its files with the earlier kit, those of new pictures too, and that is said once",
  chrome, () => {
    const at = smallKit("renamed");
    well(make(at, { out: "one" }));
    fs.writeFileSync(path.join(at, "tall.jpg"), TALL);
    fs.writeFileSync(path.join(at, "press.md"), SMALL.replace("# Lanternfish One", "# Lanternfish Two")
      .replace("![Lanternfish One on", "![Lanternfish Two on")
      .replace("\n## Logos", '![At the door](tall.jpg "Photo: Ada Lind")\n\n## Logos'));
    const KEEP = 'The files keep their names, so links to them live on; without "before" they get new ones.';
    const second = well(make(at, { before: "one", out: "two" }));
    assert.deepEqual(lineWith(second.out, "keep their names"), [KEEP]);
    const names = Object.keys(everyFile(second.kit)).filter((name) => /^press\/.*lanternfish/.test(name));
    assert.ok(names.includes("press/lanternfish-one-fact-sheet.pdf") && names.includes("press/pictures/lanternfish-one-at-the-door.jpg") &&
      names.includes("press/pictures/lanternfish-one-on-a-handlebar-at-dusk.jpg"));
    assert.deepEqual(names.filter((name) => !name.includes("lanternfish-one-")), []);
    assert.ok(second.out.includes("The name: \"Lanternfish One\" is now \"Lanternfish Two\"."));
    // The old name stands in each file's name and nowhere else.
    assert.match(second.out, /\n {2}"Lanternfish One" stands nowhere in press\/\.\n/);
    for (const words of ["in its name", "in their names", " is now lanternfish-", "links to the old name end"])
      assert.deepEqual(lineWith(second.out, words), []);

    // Into the folder of the earlier kit: which one it was held against is said.
    const third = well(make(at, { out: "one" }));
    const [compared, keep] = [lineWith(third.out, "Compared with"), lineWith(third.out, "keep their names")];
    assert.deepEqual(compared, ["Compared with the kit that stood in one, which this one replaced."]);
    assert.deepEqual(keep, ["The files keep their names, so links to them live on; in another folder they get new ones."]);
    const alone = well(make(at, { out: "four" }));
    assert.ok(everyFile(alone.kit)["press/lanternfish-two-fact-sheet.pdf"]);
    assert.doesNotMatch(alone.out, /keep their names|Compared with/);
  });
