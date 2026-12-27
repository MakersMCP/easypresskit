"use strict";

// The check of a folder (lib/check.js, checkfolder.js): a page a browser saved, one that is
// not online yet, and a kit; and a whole run of the program on one.

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { LIB, cli, withParams, dir } = require("./helpers");
const { zip } = require("./made-zips");
const { jpeg, exif, somewhere, app1 } = require("./made-pictures");
const { readPlace, writtenOf, answerOf } = require(path.join(LIB, "check"));
const { MOST } = require(path.join(LIB, "checkfolder"));

const posix = { skip: process.platform === "win32" };
const NOW = Date.UTC(2026, 11, 24, 12);
const WORDS = `<h1>Lanternfish One</h1><p>${"A small light for bicycles. ".repeat(12)}</p>`;
const placed = jpeg({ before: [app1(exif({ place: somewhere() }))] });

let made = 0;
// A folder of its own with these files, by their paths in it.
function folder(files, name = `saved ${++made}`) {
  const root = path.join(dir, name);
  for (const [file, held] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), held);
  }
  return root;
}
const check = (root) => readPlace({ folder: root }, { log() {}, now: NOW });
const refused = async (root) => (await check(root).then(() => assert.fail("it was read"), (err) => err)).message;

test("a page and what lies beside it are measured, and what it points to that is not there is told", async () => {
  const root = folder(
    {
      "Lanternfish press.html": `${WORDS}<p>press@lanternfish.example</p>
        <a href="Lanternfish%20press_files/kit.zip?x=1">Kit</a> <a href="./Lanternfish press_files/logo.svg">Logo</a>
        <img src="Lanternfish press_files/a.jpg" srcset="Lanternfish%20press_files/large.jpg 2x"> <img src="pictures/b.jpg">
        <a href="/robots.zip">x</a> <a href="../outside.zip">x</a> <a href="shop">Shop</a>
        <a href="http://lanternfish.example/more.zip">x</a>
        <a href="100%.zip">x</a> <video src="film.mp4"></video><a href="file:///Users/ada/kit.zip">x</a>
        <a href="/Users/ada/Desktop/x">x</a>`,
      "Lanternfish press_files/kit.zip": zip([["logo.svg"]]),
      "Lanternfish press_files/logo.svg": "<svg/>",
      "Lanternfish press_files/a.jpg": placed,
      "Lanternfish press_files/unused.jpg": jpeg(),
      "Lanternfish press_files/style.css": "p {}",
      "100%.zip": zip([]),
      ".hidden.jpg": placed,
    },
    "saved page",
  );
  const found = await check(root);
  assert.equal(found.first, `saved page, read 24 December 2026: ${found.letters} letters, 5 files.`);
  assert.deepEqual(new Set(found.toFix), new Set([
    "1 of 2 photos says where it was taken: `Lanternfish press_files/a.jpg`",
    "the page points to `pictures/b.jpg`, which is not in the folder",
    "the page points to `Lanternfish press_files/large.jpg`, which is not in the folder",
    "the page points to `film.mp4`, which is not in the folder",
  ]));
  assert.deepEqual(found.measured, [
    "mail address that stands there without a script: `press@lanternfish.example`",
    "logos: linked as SVG: 1, in a ZIP: 1",
    "`100%.zip`: 1\u00a0KB, 0 files",
    "`Lanternfish press_files/kit.zip`: 1\u00a0KB, 1 file: `logo.svg`",
    "the page holds 2 paths of a computer",
  ]);
  assert.deepEqual(found.notes, [
    "The page links to 1 file on the web; a check of a folder asks for none of them.",
    "The page points to 1 file out of the folder, which a check of a folder does not look at. A check of the page's address looks at them.",
    'The page points to 1 file by an address that begins with "/", which a check of a folder does not look at. ' +
      "A check of the page's address looks at them.",
  ]);
  const text = answerOf(found, { dir: "x", said: "gone now" }).text;
  assert.match(text,
    /\nNot looked at: films, the words in PDFs and ZIPs, pages behind links, how the page looks\.\ngone now\nYour next call/);
  const record = JSON.parse(writtenOf(found)[2].text);
  assert.deepEqual([record.page, record.files[0].name, record.files[0].path, record.files[0].url],
    ["saved page", "100%.zip", "100%.zip", undefined]);
  assert.ok(!JSON.stringify(record).includes(dir), "no path of this computer");
});

test("a link nobody outside can follow and one that holds a password are faults of a page in a folder too", async () => {
  const found = await check(folder({ "index.html": `${WORDS}<a href="http://localhost:3000/kit.zip?key=planted">Kit</a>
    <a href="https://ada:planted@files.example/all.zip">All</a> <a href="own.zip">Own</a>`, "own.zip": zip([]) }));
  assert.deepEqual(found.toFix, [
    "`kit.zip` is linked at an address nobody outside can open",
    "the link to `all.zip` holds a user name and a password, which everybody who opens the page can read",
  ]);
  assert.deepEqual(found.notes, []);
  assert.doesNotMatch(writtenOf(found).map(({ text }) => text).join("\n"), /planted/);
});

test("a login that a style sheet in the folder hides is not told", async () => {
  const page = `<link rel="stylesheet" href="my%20files/shop.css"><form class="login"><input type="password"></form>${WORDS}`;
  const told = async (css) => (await check(folder({ "index.html": page, "my files/shop.css": css }))).toFix.length;
  assert.deepEqual([await told(".login{display:none}"), await told(".login{color:red}")], [0, 1]);
  // One for phones alone hides it on no other screen.
  const phones = page.replace("<link", '<link media="only screen and (max-width: 768px)"');
  assert.match((await check(folder({ "index.html": phones, "my files/shop.css": ".login{display:none}" }))).toFix[0], /^the page asks for a password/);
});

test("a file that a page in a folder points to by a name with a \"?\" in it is told without what stands behind it", async () => {
  const found = await check(folder({ "index.html": `${WORDS}<a href="photo.jpg%3Ftoken=PLANTED%26n=1.jpg">Photo</a>` }));
  assert.deepEqual(found.toFix, ["the page points to `photo.jpg`, which is not in the folder"]);
});

test("the page is the one nearest the top, index.html before others, and the choice is said", async () => {
  const root = folder({ "deep/index.html": "<p>deep", "about.html": "<p>about", "index.html": `${WORDS}<p>top`, "kit/a.htm": "x" });
  const found = await check(root);
  assert.equal(found.page.lines.at(-1), "top");
  assert.deepEqual(found.notes, ["The folder holds 4 web pages, and `index.html` was read."]);
});

test("of a kit its press/ is checked, or embargoed/ before its hour", async () => {
  const kit = (part) =>
    folder({ "presskit.json": "{}", "PRESSKIT.md": "x", "page.html": "<p>no", [`${part}/index.html`]: WORDS,
    [`${part}/a.jpg`]: jpeg() });
  for (const part of ["press", "embargoed"]) {
    const found = await check(kit(part));
    assert.deepEqual(found.files.map(({ name }) => name), ["a.jpg"]);
    assert.deepEqual(found.notes, [`This is a kit of easypresskit, so its folder ${part}/ was checked.`]);
  }
});

test("a folder without a page is refused with what to do", async () => {
  assert.match(await refused(folder({ "a.jpg": jpeg() }, "no page")),
    /^There is no web page in the folder no page, no file whose name ends in \.html\. Give /);
  assert.match(await refused(path.join(dir, "not there")), /^The folder not there could not be read \(ENOENT\)$/);
});

test("past its bounds a folder is read in part, and nothing of it is called missing", async (t) => {
  const usual = { ...MOST };
  t.after(() => Object.assign(MOST, usual));
  const page = `${WORDS}<img src="gone.jpg">`;
  const part = (why) => [`This folder was read only in part: ${why}. So nothing is called missing here.`];
  const wide = folder({ "index.html": page, ...Object.fromEntries(Array.from({ length: 8 }, (_, n) => [`${n}.jpg`, jpeg()])) });
  MOST.files = 5;
  let found = await check(wide);
  assert.deepEqual([found.inPart, found.toFix, found.notFound, found.notes], [true, [], [], part("it holds more than 5 files")]);
  Object.assign(MOST, usual, { bytes: 1 });
  assert.deepEqual((await check(wide)).notes, part(`its files hold more than ${1 / 1024 ** 3} GB`));
  Object.assign(MOST, usual, { time: -1 });
  assert.deepEqual((await check(wide)).notes, part("its 8 files were not all read after -0.001 s"));
  Object.assign(MOST, usual);
  found = await check(folder({ "index.html": page, "1/2/3/4/5/a.jpg": jpeg() }));
  assert.equal(found.inPart, false);
  found = await check(folder({ "index.html": page, "1/2/3/4/5/6/a.jpg": jpeg() }));
  assert.deepEqual(found.notes, part("it is more than 5 folders deep"));
});

test("of a large file the two ends are read, and a link is not followed", { skip: process.platform === "win32" }, async (t) => {
  const { whole } = MOST;
  t.after(() => (MOST.whole = whole));
  MOST.whole = 100_000;
  const root = folder({ "index.html": `${WORDS}<a href="kit.zip">Kit</a>`,
    "kit.zip": zip([["a.bin", Buffer.alloc(300_000)], ["b.txt"]]) });
  fs.symlinkSync("/etc", path.join(root, "etc"));
  fs.symlinkSync("/etc/hostname", path.join(root, "name.jpg"));
  const found = await check(root);
  assert.deepEqual(found.files.map(({ name }) => name), ["kit.zip"]);
  assert.deepEqual(found.measured, ["`kit.zip`: 300\u00a0KB, 2 files: `a.bin`, `b.txt`"]);
});

test("a run of the program writes the three files, twice into one folder, and ends with 1 where something is to fix", () => {
  const root = folder({ "index.html": `${WORDS}<a href="gone.zip">x</a>` }, "lanternfish");
  const first = cli(["--check", root]);
  assert.equal(first.status, 1, first.stderr);
  assert.match(first.stdout, /^lanternfish, read .*\nTo fix\n {2}the page points to `gone\.zip`, which is not in the folder\n/);
  const out = path.join(dir, "easypresskit-check-lanternfish");
  assert.deepEqual(fs.readdirSync(out).sort(), ["CHECK.md", "check.json", "page.md"]);
  fs.writeFileSync(path.join(root, "gone.zip"), zip([["a.txt"]]));
  // The next call the answer itself names.
  const next = JSON.parse(first.stdout.trim().split("\n").at(-1));
  assert.deepEqual(next, { check: root, out: "easypresskit-check-lanternfish" });
  const second = withParams({ ...next, json: true });
  assert.equal(second.status, 0, second.stderr);
  const answer = JSON.parse(second.stdout);
  assert.deepEqual([answer.ok, answer.to_fix, answer.dir], [true, [], "easypresskit-check-lanternfish"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, "check.json"), "utf8")).to_fix, []);
  assert.equal(cli(["--check", folder({ "a.txt": "x" })]).status, 2);
});

test("a check called over stdin names no file of parameters and no command for the next call, printed and as JSON", () => {
  const root = folder({ "index.html": `${WORDS}<a href="gone.zip">Kit</a>` }, "piped");
  const printed = withParams({ check: root, out: "piped-check" });
  assert.equal(printed.status, 1, printed.stderr);
  assert.ok(printed.stdout.endsWith("\nOnce this is mended, make the same call again.\n"), printed.stdout);
  const json = withParams({ check: root, out: "piped-check", json: true });
  assert.equal(json.status, 1, json.stderr);
  for (const { stdout } of [printed, json]) assert.doesNotMatch(stdout, /--params|npx|node |new file|"check":\s*"/);
  // The two other ways of the parameters are told how to go on as before.
  const file = path.join(dir, "check-params.json");
  for (const flag of ["--params", "--params-once"]) {
    fs.writeFileSync(file, JSON.stringify({ check: root, out: "piped-check" }));
    const { stdout } = cli([flag, file]);
    assert.match(stdout, /\nYour next call, once this is mended: write .* --params-once <that file>:\n\{"check":".*"\}\n$/);
  }
});

test("what is there and is no file is told as what it is, for the page, its pictures and the folder that is given", posix, async () => {
  const names = ["link.jpg", "pipe.png", "dir.png", "far/a.jpg", "gone.jpg"];
  const root = folder({ "index.html": `${WORDS}${names.map((name) => `<img src="${name}">`).join("")}<img src="../../b.jpg">`,
    "dir.png/a.txt": "x" });
  fs.symlinkSync("/etc/hostname", path.join(root, "link.jpg"));
  fs.symlinkSync("/etc", path.join(root, "far"));
  execFileSync("mkfifo", [path.join(root, "pipe.png")]);
  const found = await check(root);
  assert.deepEqual(found.toFix, [
    "the page points to `link.jpg`, which is a link, and links are not followed",
    "the page points to `pipe.png`, which is no file",
    "the page points to `dir.png`, which is a folder",
    "the page points to `far/a.jpg`, which lies behind a link, and links are not followed",
    "the page points to `gone.jpg`, which is not in the folder",
  ]);
  assert.match(found.notes.join(), /^The page points to 1 file out of the folder/);
  const linked = folder({ "a.jpg": jpeg() }, "linked page");
  fs.symlinkSync(path.join(root, "index.html"), path.join(linked, "index.html"));
  assert.match(await refused(linked), /ends in \.html; index\.html is a link, and links are not followed\. Give /);
  fs.symlinkSync(root, path.join(dir, "site-link"));
  const said = (given) => cli(["--check", given]).stderr;
  assert.match(said("site-link"), /"site-link" is a link, which is not followed; give the folder it leads to\n$/);
  assert.match(said(path.join(root, "pipe.png")), /" is no folder; give the folder the page lies in\n$/);
  assert.match(said("not there"), /"not there" is no folder here; an address begins with https:/);
});
