"use strict";

// The earlier kits beside the folder a run writes (lib/beside.js), and what a call hears of
// them that forgets the hour one of them waits for, or says that it was lifted.
//
// Each program that starts many runs gives each a folder of its own, so the kit is called here
// as such a program calls it: `out` given and new each time, the parameters over stdin.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dir, LIB, WITHOUT_CHROME, withParams } = require("./helpers");
const { smallKit, make, well, lineWith, SMALL } = require("./whole");
const { kitsBeside, leftOut, MOST } = require(path.join(LIB, "beside"));

const posix = process.platform === "win32" && "links and rights are tried on Linux and macOS";
const HOUR = "2099-03-03 08:00 Europe/Istanbul";
const UNTIL = "3 March 2099, 08:00 in Istanbul (05:00 UTC)";
const BROKEN = "none that can be started";

// A folder with presskit.json as a run writes it, as far as the look reads it.
function kitAt(at, { name = "Lanternfish One", embargo = null, page = !embargo, more = {} } = {}) {
  fs.mkdirSync(at, { recursive: true });
  const files = [{ name: page ? "press/index.html" : "embargoed/index.html", bytes: 1, sha256: "0".repeat(64) }];
  const settings = { embargo: embargo && { given: embargo } };
  fs.writeFileSync(path.join(at, "presskit.json"), JSON.stringify({ kit: "easypresskit", format: 1, name, settings, files, given: {}, ...more }));
}
const room = (name) => {
  const at = path.join(dir, name);
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, "press.md"), SMALL.replace(/\n## Pictures[^]*/, ""));
  return at;
};
// A run that is refused before a browser is asked for, or that goes on to it and finds none:
// what the call was refused with, or "".
function refusedIn(at, params) {
  const env = { ...process.env, CHROME_PATH: "/bin/false" };
  const run = withParams({ press: "press.md", lang: "en", ...params }, { cwd: at, env });
  if (run.status === 2) return run.stderr.split("\n").find((line) => line.startsWith("easypresskit: ")).slice("easypresskit: ".length);
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr, /CHROME_PATH/, BROKEN);
  return "";
}
const forgot = (kit, name = "Lanternfish One") =>
  `The earlier kit in ${kit}, of \`${name}\`, is under embargo until ${UNTIL}, and this call has no embargo. ` +
  `Add "embargo": "${HOUR}". Ask whether it was lifted; if it was, give "embargo": "lifted"`;

test("a call that forgets the hour is refused whatever folder it gives, and whatever the earlier kit's is called", () => {
  const at = room("forgets");
  assert.equal(refusedIn(at, { out: "easypresskit-3" }), "");
  kitAt(path.join(at, "easypresskit"), {});
  kitAt(path.join(at, "easypresskit-2"), { embargo: HOUR });
  assert.equal(refusedIn(at, { out: "easypresskit-3" }), forgot("easypresskit-2"));
  // Named as `out` is, so that the folder is found from where the program stands.
  const whole = path.join(fs.realpathSync(at), "easypresskit-3");
  assert.equal(refusedIn(at, { out: whole }), forgot(path.join(path.dirname(whole), "easypresskit-2")));
  assert.equal(refusedIn(at, {}), forgot("easypresskit-2"));
  // The hour itself, and a call that says it was lifted, go on.
  assert.equal(refusedIn(at, { out: "easypresskit-3", embargo: HOUR }), "");
  assert.equal(refusedIn(at, { out: "easypresskit-3", embargo: "lifted" }), "");
  // In a folder of a name the user gave.
  fs.renameSync(path.join(at, "easypresskit-2"), path.join(at, "for the six"));
  assert.equal(refusedIn(at, { out: "easypresskit-3" }), forgot("for the six"));
  assert.equal(refusedIn(at, {}), forgot("for the six"));
});

test("with an earlier kit named one beside it refuses nothing, and that earlier kit still does", () => {
  const at = room("named");
  kitAt(path.join(at, "public"), {});
  kitAt(path.join(at, "held"), { embargo: HOUR });
  assert.equal(refusedIn(at, { out: "new", before: "public" }), "");
  assert.equal(refusedIn(at, { out: "new", before: "held" }), forgot("held"));
  assert.equal(refusedIn(at, { out: "new", before: path.join("held", "presskit.json") }), forgot("held"));
  assert.equal(refusedIn(at, { out: "new", before: "held", embargo: "lifted" }), "");
});

test("a kit of another thing, one whose hour is over and a folder somebody else wrote stop nothing", () => {
  const at = room("others");
  kitAt(path.join(at, "easypresskit"), { name: "Tidewell", embargo: HOUR });
  kitAt(path.join(at, "easypresskit-2"), { embargo: "2020-03-03 08:00 Europe/Istanbul" });
  kitAt(path.join(at, "easypresskit-3"), { embargo: HOUR, more: { kit: "another" } });
  kitAt(path.join(at, "easypresskit-4"), { more: { name: 7, settings: { embargo: { given: HOUR } } } });
  assert.equal(refusedIn(at, { out: "easypresskit-5" }), "");
  // The same call again after the hour, with the hour it always had.
  const over = "2020-03-03 08:00 Europe/Istanbul";
  assert.match(refusedIn(at, { out: "easypresskit-5", embargo: over }), /^embargo: 3 March 2020, 08:00 in Istanbul was [\d,]+ days ago/);
});

test("a line of the release that holds it back is refused in a call that lifts the hour, without asking for one", () => {
  const at = room("line");
  kitAt(path.join(at, "held"), { embargo: HOUR });
  const release = "EMBARGOED UNTIL 3 MARCH 2099, 08:00\n\n# The light is here\n\nUtrecht. It is sold from today.\n";
  assert.equal(refusedIn(at, { out: "new", embargo: "lifted", release }),
    "Nothing was made. 1 thing has to change:");
  const run = withParams({ press: "press.md", lang: "en", out: "new", embargo: "lifted", release }, { cwd: at });
  assert.ok(run.stderr.includes('- release.md line 1: The release says "EMBARGOED UNTIL 3 MARCH 2099, 08:00" ' +
    "and this call says that the embargo was lifted: take that line out\n"), run.stderr);
});

// Two things whose names are the same once signs, accents and the marks of kana are left out.
const PAIRS = [["Lumen", "Lumen+"], ["C#", "C++"], ["Lamp 1.5", "Lamp 15"], ["ハス", "バス"]];
test("a kit of nearly this name under embargo refuses nothing, and one of this name in other capitals does", () => {
  for (const [at, [name, other]] of PAIRS.entries()) {
    const place = room(`pair-${at}`);
    kitAt(path.join(place, "held"), { name: other, embargo: HOUR });
    fs.writeFileSync(path.join(place, "press.md"), SMALL.replace("# Lanternfish One", `# ${name}`).replace(/\n## Pictures[^]*/, ""));
    assert.equal(refusedIn(place, { out: "new" }), "", name);
    assert.equal(refusedIn(place, { out: "new", embargo: "lifted" }), "", name);
  }
  const at = room("capitals");
  kitAt(path.join(at, "held"), { name: "LANTERNFISH\u2010ONE", embargo: HOUR });
  assert.equal(refusedIn(at, { out: "new" }), forgot("held", "LANTERNFISH\u2010ONE"));
});

// ─── the look itself ──────────────────────────────────────────────────────

const look = (at, name = "Lanternfish One", but = []) => kitsBeside(path.join(at, "new"), name, but);
const found = (...of) => look(...of).kits.filter(({ isNear }) => !isNear).map(({ given }) => path.relative(of[0], given));

test("a kit is one of the same thing by its name, in capitals or with a dash too, and not by its folder's", () => {
  const at = path.join(dir, "look");
  for (const [folder, name] of [["a", "Lanternfish One"], ["b", "LANTERNFISH-ONE"], ["c", "Lanternfish Two"], ["d", "ホシマド"], ["e", "\u2605"]])
    kitAt(path.join(at, folder), { name });
  kitAt(path.join(at, "new"), {});
  assert.deepEqual(found(at), ["a", "b"]);
  assert.deepEqual(found(at, "Lanternfish One", [path.join(at, "b")]), ["a"]);
  assert.deepEqual([found(at, "ホシマド"), found(at, "\u2605"), found(at, "\u2606")], [["d"], ["e"], []]);
  // The names as the folder a run writes was given.
  assert.deepEqual(kitsBeside(path.join(at, "new", "..", "new"), "Lanternfish Two").kits.map(({ given }) => given), [path.join(at, "c")]);
  assert.deepEqual(kitsBeside(path.join(dir, "nowhere", "new"), "Lanternfish One"), { kits: [], all: 0 });
});

test("signs, accents and the marks of kana make another name, which is nearly this one, and capitals, spaces and forms of a sign do not", () => {
  const at = path.join(dir, "names");
  const isNear = (name, other) => {
    kitAt(path.join(at, "a"), { name: other });
    const [kit] = look(at, name).kits;
    return kit && kit.isNear;
  };
  for (const [one, other] of [...PAIRS, ["Café", "Cafe"], ["R&D", "RD"]])
    assert.deepEqual([isNear(one, other), isNear(other, one)], [true, true], one);
  for (const [one, other] of [["Işık", "IŞIK"], ["Straße", "STRASSE"], ["Ada's Lamp", "Ada\u2019s  lamp"], ["Lamp-One", "Lamp\u2013one"],
    ["Ｌｕｍｅｎ＋", "Lumen+"], ["\u30cf\u3099ス", "バス"], ["ΦΩΣ", "φως"], ["İzmir", "izmir"]])
    assert.deepEqual([isNear(one, other), isNear(other, one)], [false, false], one);
  assert.equal(isNear("Lumen", "Lumenia"), undefined);
});

test("each kit is named by a path that leads to it from where the call was made", () => {
  const at = path.join(dir, "paths");
  kitAt(path.join(at, "p"), {});
  fs.mkdirSync(path.join(at, "new", "in"), { recursive: true });
  const start = process.cwd();
  try {
    for (const [from, given, named] of [["new", ".", "../p"], [".", "new/.", "p"], [".", "new", "p"], ["new", "../new", "../p"],
      [".", "./new/", "p"], ["new/in", "..", "../../p"], [".", path.join(at, "new"), path.join(at, "p")]]) {
      process.chdir(path.join(at, from));
      const [kit] = kitsBeside(given, "Lanternfish One").kits;
      assert.equal(kit.given, path.normalize(named), given);
      assert.ok(fs.existsSync(path.join(kit.given, "presskit.json")), given);
    }
  } finally {
    process.chdir(start);
  }
});

test("the look follows no link and waits for no pipe, and what it may not read stops nothing", { skip: posix }, () => {
  const at = path.join(dir, "shut");
  kitAt(path.join(dir, "elsewhere"), {});
  for (const folder of ["linked file", "pipe", "shut", "no json"]) fs.mkdirSync(path.join(at, folder), { recursive: true });
  fs.symlinkSync(path.join(dir, "elsewhere"), path.join(at, "linked folder"));
  fs.symlinkSync(path.join(dir, "elsewhere", "presskit.json"), path.join(at, "linked file", "presskit.json"));
  require("node:child_process").execFileSync("mkfifo", [path.join(at, "pipe", "presskit.json")]);
  fs.writeFileSync(path.join(at, "no json", "presskit.json"), "{");
  kitAt(path.join(at, "shut"), {});
  kitAt(path.join(at, "open"), {});
  fs.chmodSync(path.join(at, "shut"), 0);
  try {
    // Whoever may read all may read that one too.
    assert.deepEqual(found(at).filter((name) => name !== "shut"), ["open"]);
    fs.chmodSync(at, 0o300);
    assert.deepEqual(found(at).filter((name) => process.getuid() !== 0 || name === ""), []);
  } finally {
    fs.chmodSync(at, 0o700);
    fs.chmodSync(path.join(at, "shut"), 0o700);
  }
});

test("two hundred kits are looked into, those a run names by itself first, and where there are more that is said", () => {
  const at = path.join(dir, "many");
  assert.equal(MOST, 200);
  // Folders without a kit, the ones of checks among them, take no place.
  for (let n = 0; n < 250; n++) fs.mkdirSync(path.join(at, `client-${n}`), { recursive: true });
  for (let n = 0; n < 250; n++) {
    fs.mkdirSync(path.join(at, `easypresskit-check-${n}`));
    fs.writeFileSync(path.join(at, `easypresskit-check-${n}`, "check.json"), '{"kit":"easypresskit"}');
  }
  kitAt(path.join(at, "z"), {});
  assert.deepEqual([found(at), leftOut(look(at))], [["z"], ""]);
  for (let n = 0; n < MOST; n++) kitAt(path.join(at, `a-${n}`), { name: "Tidewell" });
  assert.deepEqual(found(at), []);
  assert.equal(leftOut(look(at)), "Only 200 of the 201 press kits in the folders beside this one were looked at for an earlier one of this name. " +
    "Another of them can still be under embargo, or be online without the hour.");
  kitAt(path.join(at, "easypresskit-9"), {});
  assert.deepEqual(found(at), ["easypresskit-9"]);
  for (const name of ["a-0", "a-1"]) fs.rmSync(path.join(at, name), { recursive: true });
  assert.deepEqual([found(at), leftOut(look(at))], [["easypresskit-9", "z"], ""]);
});

test("a kit under embargo is found beside any number of folders that hold none", () => {
  const at = room("clients");
  for (let n = 1; n <= 201; n++) fs.mkdirSync(path.join(at, `client-${n}`));
  kitAt(path.join(at, "spring launch"), { embargo: HOUR });
  assert.equal(refusedIn(at, { out: "new" }), forgot("spring launch"));
});

// ─── a whole run ──────────────────────────────────────────────────────────

test("a lifted hour is the answer's first line, and a kit under an hour beside a named one is told of", { skip: WITHOUT_CHROME, timeout: 120_000 }, () => {
  const at = smallKit("lifts");
  for (const name of ["easypresskit-2", "easypresskit-4"]) kitAt(path.join(at, name), { embargo: HOUR });
  well(make(at, { out: "easypresskit", embargo: "lifted" }));
  const lifted = well(make(at, { out: "easypresskit-5", embargo: "lifted", before: "easypresskit" }));
  const [first, second] = lifted.out.split("\n");
  const FIRST = new RegExp(`^This call lifts the embargo until ${UNTIL.replace(/[()]/g, "\\$&")}, under which easypresskit-2 and ` +
    "easypresskit-4 were made\\. That hour is not over: the clock here says \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} UTC\\.$");
  assert.match(first, FIRST);
  assert.equal(second, "Made the press kit for Lanternfish One in easypresskit-5. Upload the folder press/ as a whole.");
  assert.ok(fs.existsSync(path.join(lifted.kit, "press", "index.html")));
  const record = JSON.parse(fs.readFileSync(path.join(lifted.kit, "presskit.json"), "utf8"));
  assert.match(record.notes[0], FIRST);
  assert.equal(record.settings.embargo, null);
  // The same call again says the same.
  assert.equal(JSON.parse(lifted.out.trim().split("\n").at(-1)).embargo, "lifted");

  // Without the word, and with the public kit named, the two are told of under the heading.
  const told = well(make(at, { out: "easypresskit-6", before: "easypresskit" }));
  assert.match(told.out, /^Made the press kit/);
  assert.ok(told.out.includes(`\n\nRead these first\n  The earlier kits of this name in easypresskit-2 and easypresskit-4 are under embargo until ${UNTIL}, ` +
    `and this call has no embargo: if what is new there stands in this kit too, upload nothing and give "embargo": "${HOUR}".\n`), told.out);

  // Where no hour is still to come that is said, and nothing else comes of it.
  for (const name of ["easypresskit-2", "easypresskit-4"]) fs.rmSync(path.join(at, name), { recursive: true });
  const none = well(make(at, { out: "easypresskit-7", embargo: "lifted" }));
  assert.match(none.out, /^Made the press kit/);
  assert.equal(lineWith(none.out, "Nothing was lifted").length, 1);
});

test("under an embargo each earlier kit without the hour is named, the plain folder too", { skip: WITHOUT_CHROME, timeout: 120_000 }, () => {
  const at = smallKit("open-ones");
  for (const name of ["easypresskit", "easypresskit-2", "ours"]) kitAt(path.join(at, name), {});
  kitAt(path.join(at, "easypresskit-3"), { embargo: HOUR });
  const run = well(make(at, { out: "easypresskit-4", embargo: HOUR }));
  assert.deepEqual(lineWith(run.out, "without the hour"), [
    "easypresskit/press/, easypresskit-2/press/ and ours/press/ are earlier kits of this name without the hour: " +
      "do not upload them, and take them down if they are online."]);
  // With more than a person reads the report has them all.
  for (let n = 10; n < 20; n++) kitAt(path.join(at, `easypresskit-${n}`), {});
  const many = well(make(at, { out: "easypresskit-5", embargo: HOUR }));
  assert.match(lineWith(many.out, "without the hour")[0], /easypresskit-18\/press\/ and 3 more are earlier kits/);
  assert.match(fs.readFileSync(path.join(many.kit, "PRESSKIT.md"), "utf8"), /easypresskit-19\/press\/, easypresskit-2\/press\/ and ours\/press\/ are earlier/);
});

test("of kits of nearly this name the answer tells by their names, and leaves it to the user what they are", { skip: WITHOUT_CHROME, timeout: 180_000 }, () => {
  const at = smallKit("nearly");
  kitAt(path.join(at, "plus"), { name: "Lanternfish One+", embargo: HOUR });
  kitAt(path.join(at, "public"), { name: "Lanternfish.One" });
  const without = well(make(at, { out: "new" }));
  assert.deepEqual(lineWith(without.out, "nearly this name"), [
    `A kit of nearly this name, \`Lanternfish One+\` in plus, is under embargo until ${UNTIL}, and this call has no embargo: ` +
      `if one is of the same thing as this kit, upload nothing and give "embargo": "${HOUR}".`]);
  const held = well(make(at, { out: "held", embargo: HOUR }));
  assert.deepEqual(lineWith(held.out, "of nearly this name without"), [
    "public/press/ (`Lanternfish.One`) is a kit of nearly this name without the hour: if it is of the same thing as this one, " +
      "do not upload it, and take it down if it is online."]);
  // Past the kits that are looked into, that is among what is to be read first.
  for (let n = 0; n < MOST; n++) kitAt(path.join(at, `a-${n}`), { name: "Tidewell" });
  const many = well(make(at, { out: "many" }));
  assert.ok(many.out.includes("\n\nRead these first\n  Only 200 of the 204 press kits in the folders beside this one were looked at"), many.out);
});
