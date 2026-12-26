"use strict";

// A whole kit: what lies in its folder, what the ZIP holds, what the record says, and the
// same call under an embargo, before its hour and after it.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { WITHOUT_CHROME, withParams } = require("./helpers");
const { material, smallKit, make, everyFile, unzipped, SMALL } = require("./whole");

const chrome = { skip: WITHOUT_CHROME, timeout: 120_000 };
const sum = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const of = (files, start) => Object.keys(files).filter((name) => name.startsWith(start));
const RELEASE = `# A light that opens with one screw

Utrecht, 1 February 2027. Lanternfish shows its first light today.

> The first thing we drew was the screw.
> Marit de Wolde, founder
`;

test("a kit is a folder to upload, a report, a record and two pictures to look at, and the record has the sum of each", chrome, () => {
  const at = smallKit("whole");
  fs.writeFileSync(path.join(at, "release.md"), RELEASE);
  // A whole path as the folder: the answer says it, and nothing in the kit does.
  const given = { release: "release.md", page: "https://lanternfish.example/press", files: [at], out: path.join(at, "kit") };
  const { code, out, err, kit } = make(at, given);
  assert.equal(code, 0, err);
  const files = everyFile(kit);
  const top = [...new Set(Object.keys(files).map((name) => name.split("/")[0]))].sort();
  assert.deepEqual(top, ["PRESSKIT.md", "page.jpg", "press", "presskit.json", "prints.jpg"]);
  for (const name of ["index.html", "press.css", "lanternfish-one-press-kit.zip", "lanternfish-one-fact-sheet.pdf"])
    assert.ok(files[`press/${name}`], name);
  assert.equal(of(files, "press/logos/").length, 2);
  const record = JSON.parse(files["presskit.json"]);
  const others = Object.keys(files).filter((name) => name !== "presskit.json").sort();
  assert.deepEqual(record.files.map(({ name }) => name).sort(), others);
  for (const { name, bytes, sha256 } of record.files) assert.deepEqual([bytes, sha256], [files[name].length, sum(files[name])], name);
  assert.ok(out.includes("\nLook at page.jpg and prints.jpg before you hand the kit on. page.jpg has the whole page in its phone "));
  assert.ok(out.startsWith(`Made the press kit for Lanternfish One in ${kit}. Upload the folder press/ as a whole.\n`), out);
  assert.match(files["PRESSKIT.md"].toString(),
    /^# The press kit of Lanternfish One\n\nThis report and presskit\.json .*\n\nMade the press kit for Lanternfish One in kit\. /);
  for (const name of ["PRESSKIT.md", "presskit.json"]) assert.equal(files[name].includes(at), false, name);
  assert.doesNotMatch(out + files["PRESSKIT.md"], /undefined|\[object|NaN|@@/);
  assert.equal(err.includes("\n    at "), false);

  // The ZIP has a text on top, two folders, and in them the very files that lie beside it.
  const zip = unzipped(files["press/lanternfish-one-press-kit.zip"]);
  const names = Object.keys(zip);
  const papers = ["fact-sheet.pdf", "press-release.pdf", "press-release.txt"].map((one) => `lanternfish-one-${one}`);
  const kinds = ["about-these-files.txt", "logos", "pictures", ...papers];
  assert.deepEqual([...new Set(names.map((name) => name.split("/")[0]))].sort(), kinds.sort());
  const beside = new Set(Object.values(files).map(sum));
  const alone = names.filter((name) => !beside.has(sum(zip[name])));
  // The texts for a writer are in the ZIP alone.
  assert.ok(alone.every((name) => name.endsWith(".txt")), alone.join(", "));
  for (const kind of [".jpg", ".svg", ".png", ".pdf", ".txt"]) assert.ok(names.some((name) => name.endsWith(kind)), kind);
});

test(
  "before its hour a kit under embargo has no press/, and the hour or the day stands on all that leaves it; " +
    "after it the same call makes press/",
  chrome, () => {
    const at = smallKit("embargo");
    fs.writeFileSync(path.join(at, "release.md"), RELEASE.replace("Utrecht, 1 February", "Utrecht, 3 March"));
    const now = path.join(__dirname, "fixtures", "clock.js");
    const call = { release: "release.md", embargo: "2027-03-03 08:00 Europe/Amsterdam" };
    const held = make(at, call, { load: now, env: { CLOCK_NOW: String(Date.UTC(2027, 1, 1)) } });
    assert.equal(held.code, 0, held.err);
    const first = /^Made the press kit for .*, under embargo until Wednesday, 3 March 2027, 08:00 in Amsterdam \(07:00 UTC\)\./;
    assert.match(held.out, first);
    assert.match(held.out,
      /\nSend embargoed\/embargoed-until-\S+-press-kit\.zip by mail to people who agreed to wait; put nothing of this folder/);
    const files = everyFile(held.kit);
    assert.deepEqual(of(files, "press/"), []);
    for (const name of of(files, "embargoed/")) {
      if (name.split("/").length === 2 && /\.(zip|pdf)$/.test(name)) assert.match(name, /embargo.*2027-03-03|2027-03-03.*embargo/, name);
      if (name.endsWith(".html")) assert.match(files[name].toString(), /class="embargo"/, name);
    }
    const [zip] = of(files, "embargoed/").filter((name) => name.endsWith(".zip"));
    for (const [name, bytes] of Object.entries(unzipped(files[zip])))
      if (name.endsWith(".txt")) assert.match(bytes.toString(), /embargo/i, name);

    const after = make(at, call, { load: now, env: { CLOCK_NOW: String(Date.UTC(2027, 2, 3, 7, 1)) } });
    assert.equal(after.code, 0, after.err);
    const open = everyFile(after.kit);
    assert.deepEqual(of(open, "embargoed/"), []);
    assert.ok(open["press/index.html"]);
    assert.ok(!Object.keys(open).some((name) => /embargo|2027-03-03/i.test(name)));
    assert.doesNotMatch(open["press/index.html"].toString(), /embargo/i);
    // Told once, and the report beside the page is no file that went.
    assert.equal(after.out.match(/is over: the clock here says/g).length, 1);
    assert.doesNotMatch(after.out, /PRESSKIT\.md is not in this kit/);
  },
);

test("page-zip gives the folder of the page as one file with every file of it, the ZIP and the sheet beside it", chrome, () => {
  const at = smallKit("in-one");
  const plain = make(at, { out: "plain" });
  const { code, err, kit } = make(at, { "page-zip": true });
  assert.equal(code, 0, plain.err + err);
  const files = everyFile(kit);
  assert.deepEqual(of(files, "press/"), []);
  const inside = unzipped(files["press-page.zip"]);
  const before = everyFile(plain.kit);
  const page = of(before, "press/");
  assert.deepEqual(Object.keys(inside).sort(), page);
  for (const name of page) assert.equal(sum(inside[name]), sum(before[name]), name);
  for (const name of ["lanternfish-one-press-kit.zip", "lanternfish-one-fact-sheet.pdf"])
    assert.equal(sum(files[name]), sum(before[`press/${name}`]), name);
});

test("a kit called for over stdin is told how to change it with no file of parameters and no command", chrome, () => {
  const at = smallKit("piped");
  const { status, stdout, stderr } = withParams({ press: "press.md", out: "kit" }, { cwd: at });
  assert.equal(status, 0, stderr);
  const [how, call] = stdout.trimEnd().split("\n").slice(-2);
  assert.equal(how, "To change something, change press.md and make this call again:");
  assert.deepEqual(JSON.parse(call), { press: "press.md", before: "kit" });
  const json = withParams({ press: "press.md", out: "kit-2", json: true }, { cwd: at });
  assert.equal(json.status, 0, json.stderr);
  const report = fs.readFileSync(path.join(at, "kit", "PRESSKIT.md"), "utf8");
  for (const text of [stdout, json.stdout, report]) assert.doesNotMatch(text, /--params|npx|node |new file/);
});

test("a name, a sentence and a contact with one fact make a kit too, with no part that has nothing in it", chrome, () => {
  const at = material("bare", { "press.md": SMALL.replace(/- Weight[^]*/, "") });
  const { code, err, kit } = make(at);
  assert.equal(code, 0, err);
  const files = everyFile(kit);
  assert.deepEqual([of(files, "press/pictures/"), of(files, "press/logos/")], [[], []]);
  const headings = [...files["press/index.html"].toString().matchAll(/<h2[^>]*>([^<]*)</g)].map(([, words]) => words);
  assert.ok(headings.length <= 3, headings.join(", "));
});
