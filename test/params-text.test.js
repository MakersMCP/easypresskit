"use strict";

// The text of the parameters (lib/params.js): what is refused before it is
// parsed, and in how much time and memory. How a refusal shows a value is in
// params-values.test.js.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { dir, CLI } = require("./helpers");
const { runParams, asNamed, HOW, KNOWN, NO_PRESS, notThere } = require("./params-kit");
const { ownMs, plainPass } = require("./fixtures/plain-pass");

// The most of its main thread's own time a kit may take to refuse 60 MB of
// parameters before JSON.parse meets them, counted in plain passes over a
// text of the same length, which the kit's own process makes right after
// (test/fixtures/used.js and plain-pass.js). No number of seconds holds on
// every machine (kit lessons 8.17): in a container on a loaded host, whose
// virtual processors' waits for the host count as the thread's own time, a
// refusal that takes half a second here took 11.8 s, while JSON.parse of
// such a text takes 5 s to 23 s here. The pass is lengthened as the refusal
// is, so the count of passes stays.
//
// Measured on 2026-12-22 on an AMD EPYC 7453 of 24 virtual processors with
// Node 22.22, beside other suites at a load of 60 and with 40 spinning
// processes more at one of 110, which came to the same, and with Node 24.22
// at one of 110. A plain pass over 60 million characters takes 0.17 s, 0.13
// s with Node 24. In such passes:
//
//                                    the refusal   JSON.parse   with Node 24
//   60 million nested brackets       2.5 to 2.9    62 to 63     2.3 and 45
//   5.2 million members              2.6 to 2.7    26 to 40     1.8 and 40
//   as many in an object inside      2.8 to 3.3    39 to 47     2.3 and 49
//   20 million empty objects         2.3 to 3.1    125 to 135   2.5 and 49
//   30 million numbers               2.4 to 3.0    7
//   60 million brackets in a string  3.0 to 3.6    0.5
//   30 million escaped quotes        3.7 to 4.3    0.9
//
// So 12: nearly three times the longest refusal, and less than half of the
// fastest JSON.parse of the shapes the pass before it is there for. For the
// last three the time tells nothing, as JSON.parse reads them quickly too:
// the lists of numbers are held by the memory, the heap of 256 MB and the
// 512 MB in all, which the values JSON.parse makes of them, 0.9 GB, do not
// fit in, as those of the shapes above them do not either; and the pass
// over the quotes by its count of calls of indexOf (the test of anything
// but an object at the top). A parse of a string alone, of 60 MB, costs
// little and is held by nothing here. The 60 s are only a guard against a
// refusal that never ends.
const REFUSAL_PASSES = 12;
const HANG_MS = 60000;

// The kit given `length` characters of parameters it refuses with exit code
// 2, in a process of its own with a heap of 256 MB, held to REFUSAL_PASSES
// and to 512 MB of memory in all, which it writes as a diagnostic of the test
// `t`. A run over the passes is made again, three at most, and one within
// them is enough: a machine with more to do than processors can hold one run
// up, as it did one of 30 million numbers to 27 passes in a container, where
// the runs before and after took 2 to 3, but not a refusal that JSON.parse
// comes before, which is over them each time. Gives the run back.
function refusedInTime(t, name, length, argv, options = {}, runs = 3) {
  const log = path.join(dir, "used.json");
  fs.rmSync(log, { force: true });
  const r = spawnSync(process.execPath, ["--max-old-space-size=256", "--require", path.join(__dirname, "fixtures", "used.js"), CLI, ...argv], { cwd: dir, encoding: "utf8", timeout: 300000, killSignal: "SIGKILL", ...options, env: { ...process.env, USED_LOG: log, USED_LENGTH: String(length) } });
  assert.equal(r.signal, null, `${name}\n${r.stderr.slice(0, 600)}`);
  assert.equal(r.status, 2, `${name}\n${r.stderr.slice(0, 600)}`);
  const { ms, rss, pass } = JSON.parse(fs.readFileSync(log, "utf8"));
  t.diagnostic(`${name.slice(0, 50)}: ${Math.round(ms)} ms of the thread, ${(ms / pass).toFixed(1)} plain passes, ${Math.round(rss / 1048576)} MiB`);
  assert.ok(rss < 512 * 1048576, `${name}: ${rss} bytes`);
  const within = ms < Math.min(HANG_MS, REFUSAL_PASSES * pass);
  if (!within && runs > 1) return refusedInTime(t, name, length, argv, options, runs - 1);
  assert.ok(within, `${name}: ${Math.round(ms)} ms, ${(ms / pass).toFixed(1)} plain passes of ${Math.round(pass)} ms`);
  return r;
}

test("a text nested more than 8 levels deep is refused before JSON.parse meets it, by one pass that skips each string with its escapes: 60 MB of brackets is refused in the time of a few plain passes over the text and a heap of 256 MB, where JSON.parse took 62 of them and 3.2 GB, and as much inside a string passes that pass", (t) => {
  const { outOfBounds, DEEPEST } = require("../skills/easypresskit/scripts/lib/params");
  assert.equal(DEEPEST, 8);
  for (const [text, deep] of [
    // Eight levels are taken, nine are not.
    [`{"a": ${"[".repeat(7)}1${"]".repeat(7)}}`, false],
    [`{"a": ${"[".repeat(8)}1${"]".repeat(8)}}`, true],
    // A bracket inside a string, as after an escaped quote or an escaped
    // backslash, or in a member's name, is no level.
    [`{"a": "${"[".repeat(20)}"}`, false],
    [`{"a": "\\\\\\"${"[".repeat(20)}"}`, false],
    [`{"a\\"${"[".repeat(20)}": 1}`, false],
    // A string that ends after an escaped backslash, or two, ends there.
    [`{"a": "\\\\", "b": ${"[".repeat(8)}1${"]".repeat(8)}}`, true],
    [`{"a": "x\\\\\\\\", "b": ${"[".repeat(8)}1${"]".repeat(8)}}`, true],
    // Many on one level are one level.
    [`[${"{}, ".repeat(100)}{}]`, false],
    // A string with no end, which JSON.parse refuses.
    [`{"a": "${"[".repeat(20)}`, false],
  ]) assert.equal(outOfBounds(text), deep ? "nested" : null, text);
  // Through the kit.
  for (const [text, said] of [
    [`{"press": ${"[".repeat(30e6)}${"]".repeat(30e6)}}`, "What --params - read on stdin is nested more than 8 levels deep, deeper than any parameters go"],
    [JSON.stringify({ press: `${"[".repeat(30e6)}${"]".repeat(30e6)}` }), `press: a file may have a whole path of 4095 bytes at most, the most a system takes; give one with a shorter path, as this one has 60000000: ${"[".repeat(100)}...`],
  ]) {
    const r = refusedInTime(t, said, text.length, ["--params", "-"], { input: text });
    assert.equal(r.stderr, `easypresskit: ${said}\n`);
  }
});

test("an object of more than 64 members is refused before JSON.parse meets it, by the same pass, which counts the colons on its first level: 5.2 million members in 60 MB are refused in the time of a few plain passes over the text and a heap of 256 MB, where JSON.parse alone took 26 of them or more, and with the check of each member 27 s and 1.56 GB, and an object of 64 members is still read", (t) => {
  const { outOfBounds, MEMBERS } = require("../skills/easypresskit/scripts/lib/params");
  assert.equal(MEMBERS, 64);
  const object = (n) => `{${Array.from({ length: n }, (_, i) => `"m${i}": {"a": 1, "b": [1, 2], "c": "x:y"}`).join(", ")}}`;
  assert.equal(outOfBounds(object(64)), null);
  assert.equal(outOfBounds(object(65)), "members");
  // A list's members, the members of an object inside, and a colon in a
  // string or a name are not counted.
  assert.equal(outOfBounds(`[${Array.from({ length: 100 }, () => '{"a": 1}').join(", ")}]`), null);
  assert.equal(outOfBounds(`{"a": "${":".repeat(100)}", "b": {${Array.from({ length: 100 }, (_, i) => `"n${i}": 1`).join(", ")}}, "c\\":${":".repeat(100)}": 1}`), null);
  // Through the kit.
  const file = path.join(dir, "members.json");
  const parts = [];
  for (let i = 0; i < 5.2e6; i++) parts.push(`"${i.toString(36).padStart(5, "0")}":123`);
  fs.writeFileSync(file, `{${parts.join(",")}}`);
  parts.length = 0;
  try {
    const r = refusedInTime(t, "5.2 million members", fs.statSync(file).size, ["--params", file]);
    assert.equal(r.stderr, `easypresskit: --params ${asNamed(file)} holds more than 64 members, more than any parameters have\n`);
  } finally {
    fs.rmSync(file, { force: true });
  }
  // 64 members are read, here one member given again and again, as
  // JSON.parse keeps the last, and the run goes on to its press.md; 65 are
  // not.
  const many = (n) => `{"press": "${NO_PRESS}", "paper": "a4"${', "lang": "en"'.repeat(n - 2)}}`;
  const at = runParams(many(64));
  assert.equal(at.status, 2, at.stderr);
  assert.equal(at.stderr, notThere());
  const over = runParams(many(65));
  assert.equal(over.status, 2, over.stderr);
  assert.equal(over.stderr, "easypresskit: What --params - read on stdin holds more than 64 members, more than any parameters have\n");
});

test("params.js says at its top what a kit gives it, (a) to (h), so another kit takes the file as it is but for KIT and HOW: notFile() is given a stat of bigints, spellingAt() keeps the usage from a refusal of the parameters, the kit's own signal listeners come once the parameters are taken, every write error is quiet, writeAll() cannot give up on a blocking descriptor, and main ends by its exit code, never by process.exit() after writing", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "skills", "easypresskit", "scripts", "lib", "params.js"), "utf8");
  const head = source.slice(0, source.indexOf('const fs = require("node:fs");'));
  // The comment's lines as one text.
  const flat = head.replace(/\s*\n\/\/\s*/g, " ");
  for (const item of [
    "(a) ./errors, exporting ArgumentError(message)",
    "notFile(stat), what a file is that is no regular file or folder in words, for a stat of bigints (its methods, as isFIFO(), work on one; arithmetic on stat.mode throws)",
    "(b) paramsForm(argv, valued)",
    "spellingAt(argv, valued), which tells a run of the parameters even where paramsForm() threw, so its refusal comes without the usage of the flags.",
    "(c) to takeParams(), a take() that is synchronous",
    "(d) once takeParams() resolves",
    "and the kit's own listeners for SIGINT, SIGTERM and SIGHUP, as takeParams() holds those signals across the removal and sends the first that came again once it is over",
    "(e) every message printed with its control characters escaped",
    "(f) first thing in main, before any write: listeners for 'error' on process.stdout and process.stderr that throw nothing, so a reader gone (EPIPE), a terminal gone (EIO) or a full disk (ENOSPC) ends the run with its own exit code and no trace of Node's;",
    "writeAll() cannot give up on a descriptor that stays blocking: a terminal (one stopped by Ctrl-S holds it), a file and a pipe on Windows.",
    "(g) none of the old API",
    "(h) main ends by process.exitCode and return, never by process.exit() after writing, which cuts what a pipe has not taken yet (64 KiB);",
  ]) assert.ok(flat.includes(item), item);
  assert.ok(flat.indexOf("(g) ") < flat.indexOf("(h) "), "(g) before (h)");
  // Nothing of easypresskit's but its name and its example, and musicfit's verify's
  // measure the file gives as the reason for a bound.
  const rest = source.replace(/^const KIT = .*$/m, "").replace(/^const HOW = .*$/m, "");
  assert.deepEqual(rest.match(/(easypresskit|musicfit)\S*/gi), ["musicfit's"]);
  assert.doesNotMatch(rest, /track|cues|fitted|seams|FIT\.md|beat|ffmpeg/i);
  // The kit's ./errors: an argument it refuses exits with 2, and what a
  // file is that is no regular file is told for a stat of bigints.
  const { ArgumentError, notFile } = require("../skills/easypresskit/scripts/lib/errors");
  assert.equal(new ArgumentError("x").exitCode, 2);
  assert.equal(notFile(fs.lstatSync(path.join(__dirname, "fixtures"), { bigint: true })), null);
  assert.equal(notFile(fs.lstatSync("/dev/null", { bigint: true })), "a device");
});

test("anything but an object at the top of the parameters is refused at once, and the whole text holds at most 65,536 values, before JSON.parse: the verify's five shapes of 60 MB, a list of 20 million empty objects, an object holding 5.2 million members, one holding such a list, a list of 30 million numbers and an object holding one, and a string of 30 million escaped quotes, are each refused in words in the time of a few plain passes over the text and a heap of 256 MB, where they took up to 22 s and 1.9 GB, and the pass over the quotes walks them with a handful of calls of indexOf", (t) => {
  const { outOfBounds, VALUES } = require("../skills/easypresskit/scripts/lib/params");
  assert.equal(VALUES, 65536);
  // The values JSON.parse makes: 65,536 are taken, one more is not.
  assert.equal(outOfBounds(`{"a": [${Array(65534).fill(1).join(",")}]}`), null);
  assert.equal(outOfBounds(`{"a": [${Array(65535).fill(1).join(",")}]}`), "values");
  assert.equal(outOfBounds(`{"a": [${Array(32766).fill("{}").join(",")}]}`), null);
  assert.equal(outOfBounds(`{"a": [${Array(32767).fill("[1]").join(",")}]}`), null);
  assert.equal(outOfBounds(`{"a": [${Array(32768).fill("[1]").join(",")}]}`), "values");
  // A comma or a bracket in a string is none.
  assert.equal(outOfBounds(`{"a": "${",".repeat(70000)}", "b": "${"[{".repeat(40000)}"}`), null);
  const stdin = "What --params - read on stdin";
  const list = `holds a list, not one JSON object: ${HOW}`;
  const values = "holds more than 65,536 values, more than any parameters have";
  for (const [name, make, words] of [
    ["a list of 20 million empty objects", () => `[${"{},".repeat(20e6 - 1)}{}]`, list],
    ["an object holding 5.2 million members", () => `{"press": {${Array.from({ length: 5.2e6 }, (_, i) => `"${i.toString(36)}":1`).join(",")}}}`, values],
    ["an object holding a list of 20 million empty objects", () => `{"press": [${"{},".repeat(20e6 - 1)}{}]}`, values],
    ["a list of 30 million numbers", () => `[${"1,".repeat(30e6 - 1)}1]`, list],
    ["an object holding a list of 30 million numbers", () => `{"length": [${"1,".repeat(30e6 - 1)}1]}`, values],
  ]) {
    const text = make();
    const r = refusedInTime(t, name, text.length, ["--params", "-"], { input: text });
    assert.equal(r.stderr, `easypresskit: ${stdin} ${words}\n`, name);
  }
  // The pass itself over 30 million escaped quotes, in this process. It
  // walks the string from its first backslash, where going from quote to
  // quote by indexOf took a call for each quote and two to three times as
  // long: the calls are counted, as that work does not change with the
  // machine, and the pass is held to the same number of plain passes as a
  // refusal, in one of three runs too. It takes about one.
  const quotes = `{"press": "${'\\"'.repeat(30e6)}"}`;
  let passes = Infinity;
  for (let runs = 0; runs < 3 && passes >= REFUSAL_PASSES; runs++) {
    const before = ownMs();
    assert.equal(outOfBounds(quotes), null);
    passes = (ownMs() - before) / plainPass(quotes.length);
  }
  t.diagnostic(`the pass over the quotes: ${passes.toFixed(1)} plain passes`);
  assert.ok(passes < REFUSAL_PASSES, `the pass over the quotes: ${passes.toFixed(1)} plain passes`);
  const { indexOf } = String.prototype;
  let calls = 0;
  String.prototype.indexOf = function (...args) {
    calls++;
    return indexOf.apply(this, args);
  };
  try {
    assert.equal(outOfBounds(quotes), null);
  } finally {
    String.prototype.indexOf = indexOf;
  }
  assert.ok(calls < 10, `the pass called indexOf ${calls} times`);
  // 30 million escaped quotes in a string: passed over within the bound,
  // and the value then refused as the press.md it cannot be.
  const text = `{"press": "${'\\"'.repeat(30e6)}", "paper": "a4"}`;
  const r = refusedInTime(t, "escaped quotes", text.length, ["--params", "-"], { input: text });
  assert.equal(r.stderr, `easypresskit: press: a file may have a whole path of 4095 bytes at most, the most a system takes; give one with a shorter path, as this one has 30000000: ${'"'.repeat(100)}...\n`);
});

test("what the system said of a file is told in words, never as a bare code, and a loop of links on a name's way is told from a link at the name", () => {
  const { why } = require("../skills/easypresskit/scripts/lib/params");
  for (const [code, words] of [
    ["ENOENT", "no such file"],
    ["ENOTDIR", "no such file"],
    ["ENAMETOOLONG", "its path or a name in it is too long"],
    ["EACCES", "permission denied"],
    ["EPERM", "permission denied"],
    ["EISDIR", "it is a folder"],
    ["EROFS", "the disk is read-only"],
    ["EBUSY", "it is in use"],
    ["EIO", "it gave an input or output error"],
    ["EMFILE", "too many files are open"],
    ["ENOSPC", "no space is left on the disk"],
    ["EXDEV", "the system refused it (EXDEV)"],
  ]) assert.equal(why(Object.assign(new Error("x"), { code })), words, code);
  assert.equal(why(Object.assign(new Error("x"), { code: "ELOOP" })), "it is a link");
  assert.equal(why(Object.assign(new Error("x"), { code: "ELOOP" }), true), "its path goes round through links");
});

test("a refusal of the file of parameters or of its text, made before the object is read, goes to stderr only, json true or not, and once the object is read json true sends a refusal to stdout too", () => {
  for (const text of [`{"json": true, "press": ${"[".repeat(9)}1${"]".repeat(9)}}`, `{"json": true, ${Array.from({ length: 100000 }, (_, i) => `"m${i}": 1`).join(", ")}}`, '[{"json": true}]', '{"json": true,']) {
    const r = runParams(text);
    assert.equal(r.status, 2, r.stderr);
    assert.equal(r.stdout, "", text.slice(0, 40));
    assert.match(r.stderr, /^easypresskit: What --params - read on stdin /);
  }
  const after = runParams({ json: true, press: "a.md", wat: 1 });
  assert.equal(after.status, 2, after.stderr);
  assert.deepEqual(JSON.parse(after.stdout), { ok: false, error: `Unknown option: wat${KNOWN}` });
});
