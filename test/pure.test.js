"use strict";

// That the kit's main script loads, and its build() judges a call, with no
// act on anything outside the call: makersmcp and MakersMCP-Api load the
// script as a module, not as main, and judge each call with its readObject
// and build before any job. test/fixtures/pure.js watches every way out of
// the process; the first tests hold that it sees each of them, with small
// kits of its own made here, and the last holds the kit to it.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { dir } = require("./helpers");
const { REFUSALS, TAKEN, TEXTS, argvOf } = require("./cases");
const { readArgv, readObject, build } = require("../skills/easypresskit/scripts/easypresskit");

const CLI = path.resolve(__dirname, "../skills/easypresskit/scripts/easypresskit.js");
const PURE = path.join(__dirname, "fixtures", "pure.js");

// The fixture's report on `script` over `corpus`, run in a process of its
// own, with the flags `node` where a test gives any; its stderr is part of
// it.
function purity(script, corpus, node = []) {
  const file = path.join(dir, `${path.basename(script)}.corpus.json`);
  fs.writeFileSync(file, JSON.stringify(corpus));
  const run = spawnSync(process.execPath, [...node, PURE, script, file], { encoding: "utf8", timeout: 120000 });
  assert.equal(run.status, 0, run.stderr);
  return { ...JSON.parse(run.stdout), stderr: run.stderr };
}

// A kit of the fixture's own in a folder of its own, beside a JSON file and
// a module to load: `top` runs as it loads, and its build runs the act its
// call names.
function kitWith(name, top, acts = []) {
  const folder = path.join(dir, `kit-${name}`);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "data.json"), "{}");
  fs.writeFileSync(path.join(folder, "data.mjs"), "export default 1;\n");
  const script = path.join(folder, "kit.js");
  fs.writeFileSync(
    script,
    `"use strict";
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const dns = require("node:dns");
const tty = require("node:tty");
const v8 = require("node:v8");
const path = require("node:path");
const crypto = require("node:crypto");
const child_process = require("node:child_process");
const worker_threads = require("node:worker_threads");
${top}
const ACTS = [${acts.map((code) => `() => ${code}`).join(",\n")}];
module.exports = {
  readObject: (object) => object,
  readArgv: (argv) => ({ act: Number(argv[0]) }),
  build: (record) => (record.act === undefined ? { pure: true } : ACTS[record.act]()),
};
`,
  );
  return script;
}

// Each act of a build, as the fixture names it, beside the code that makes
// it.
const BUILD_ACTS = [
  ["os.tmpdir()", /^build: os\.tmpdir\(\)$/],
  ["os.homedir()", /^build: os\.homedir\(\)$/],
  ["os.userInfo()", /^build: os\.userInfo\(\)$/],
  ['fetch("http://127.0.0.1:9/")', /^build: globalThis\.fetch\(http:\/\/127\.0\.0\.1:9\/\)$/],
  ['globalThis[Symbol.for("undici.globalDispatcher.1")].dispatch({ origin: "http://127.0.0.1:9", path: "/", method: "GET" }, {})', /^build: undici\.dispatch\(\)$/],
  ['require("./data.json")', /^build: module\._load\(\.\/data\.json\)$/],
  ['require("node:path")', /^build: module\._load\(node:path\)$/],
  // By the loader's own function in Node 22, by its hooks in Node 24.
  ['require.resolve("./data.json")', /^build: module(\._resolveFilename| resolved)\(\.\/data\.json\)$/],
  ['process.getBuiltinModule("node:fs")', /^build: process\.getBuiltinModule\(node:fs\)$/],
  ['import("./data.mjs")', /^build: module resolved\(\.\/data\.mjs\)$/],
  ["process.env.HOME", /^build: process\.env\.HOME read$/],
  ['"HOME" in process.env', /^build: process\.env\.HOME asked$/],
  ["Object.keys(process.env)", /^build: process\.env listed$/],
  ['(process.env.EASYPRESSKIT_PURE = "1")', /^build: process\.env\.EASYPRESSKIT_PURE set$/],
  ['child_process.execFileSync("true")', /^build: child_process\.execFileSync\(true\)$/],
  ['new worker_threads.Worker("0", { eval: true })', /^build: new worker_threads\.Worker\(0\)$/],
  ['net.connect(9, "127.0.0.1")', /^build: net\.connect\(9\)$/],
  ["fs.readFileSync(__filename)", /^build: fs\.readFileSync\(\//],
  ["fs.promises.readFile(__filename)", /^build: fs\/promises\.readFile\(\//],
  ['dns.lookup("localhost", () => {})', /^build: dns\.lookup\(localhost\)$/],
  ["tty.isatty(1)", /^build: tty\.isatty\(1\)$/],
  ["v8.getHeapStatistics()", /^build: v8\.getHeapStatistics\(\)$/],
  ['process.stdout.write("x")', /^build: process\.stdout\.write$/],
  // Node's console takes back any throw of the stream it writes to, so the
  // act shows and the call goes on.
  ['console.error("x")', /^build: process\.stderr\.write$/, "goes on"],
  ["setTimeout(() => {}, 1)", /^build: \w+\.setTimeout\(\)$/],
  ["queueMicrotask(() => {})", /^build: globalThis\.queueMicrotask\(\)$/],
  ["process.nextTick(() => {})", /^build: process\.nextTick\(\)$/],
  ['process.on("exit", () => {})', /^build: process\.on\(exit\)$/],
  ['process.emit("exit")', /^build: process\.emit\(exit\)$/],
  ["process.cwd()", /^build: process\.cwd\(\)$/],
  ['path.resolve("x")', /^build: process\.cwd\(\)$/],
  ['process.chdir("/")', /^build: process\.chdir\(\/\)$/],
  ["process.umask()", /^build: process\.umask\(\)$/],
  ['process.binding("util")', /^build: process\.binding\(util\)$/],
  ['process.emitWarning("x")', /^build: process\.emitWarning\(x\)$/],
  ["process.report.getReport()", /^build: process\.report\.getReport\(\)$/],
  ["process.memoryUsage()", /^build: process\.memoryUsage\(\)$/],
  ["process.exit(0)", /^build: process\.exit\(0\)$/],
  ["process.kill(1, 0)", /^build: process\.kill\(1\)$/],
  ["process.pid", /^build: process\.pid read$/],
  ["process.argv", /^build: process\.argv read$/],
  ["process.hrtime.bigint()", /^build: process\.hrtime\.bigint\(\)$/],
  ["Date.now()", /^build: Date\.now\(\)$/],
  ["new Date()", /^build: new Date\(\)$/],
  ["Date()", /^build: Date\(\)$/],
  ["new Date(2026, 0, 1)", /^build: new Date\(2026\)$/],
  ["new Date(0).getHours()", /^build: Date\.prototype\.getHours\(\)$/],
  ["performance.now()", /^build: performance\.now\(\)$/],
  ["Math.random()", /^build: Math\.random\(\)$/],
  ["crypto.randomBytes(4)", /^build: crypto\.randomBytes\(4\)$/],
  ["crypto.randomUUID()", /^build: crypto\.randomUUID\(\)$/],
  ["globalThis.crypto.getRandomValues(new Uint8Array(4))", /^build: crypto(\.webcrypto)?\.getRandomValues\(\)$/],
  // Named by its algorithm, an object, so with nothing after the name.
  ['globalThis.crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"])', /^build: crypto\.subtle\.generateKey\(/],
  ['"a".localeCompare("b")', /^build: String\.prototype\.localeCompare\(b\)$/],
  ["(1234.5).toLocaleString()", /^build: Number\.prototype\.toLocaleString\(\)$/],
  ["new Intl.DateTimeFormat()", /^build: new Intl\.DateTimeFormat\(\)$/],
  ["navigator.hardwareConcurrency", /^build: navigator\.hardwareConcurrency read$/],
  ["navigator.language", /^build: navigator\.language read$/],
  // Classes Node gives through a getter, and the old names of crypto's
  // random bytes.
  ["new fs.ReadStream(__filename)", /^build: new fs\.ReadStream\(\//],
  ['new fs.WriteStream("/dev/null")', /^build: new fs\.WriteStream\(\/dev\/null\)$/],
  ['new net.Socket().connect(9, "127.0.0.1")', /^build: new net\.Socket\(\)$/],
  ["new dns.Resolver()", /^build: new dns\.Resolver\(\)$/],
  // The old names give the very function of randomBytes.
  ["crypto.pseudoRandomBytes(4)", /^build: crypto\.(pseudoRandomBytes|randomBytes)\(4\)$/],
  ["crypto.prng(4)", /^build: crypto\.(prng|randomBytes)\(4\)$/],
  ["module.constructor._stat(__filename)", /^build: module\._stat\(\//],
  // An act the build leaves queued, which runs once it has returned.
  ["void Promise.resolve().then(() => os.hostname())", /^build: os\.hostname\(\)$/, "goes on"],
];

test("the purity fixture finds each act a build makes, through its own module or through Node's code, the environment, the clock, the machine's time zone and language, randomness and a module loaded, and stubs each to throw, so the call ends otherwise", () => {
  const script = kitWith("build", "", BUILD_ACTS.map(([code]) => code));
  const report = purity(script, BUILD_ACTS.map((each, at) => ({ argv: [String(at)] })));
  assert.equal(report.loadError, undefined);
  assert.deepEqual([report.load.acts, report.load.changed], [[], []]);
  for (const [at, [code, found, goesOn]] of BUILD_ACTS.entries()) {
    assert.ok(report.build.acts.some((each) => found.test(each)), `${code}: ${found} in ${JSON.stringify(report.build.acts)}`);
    if (!goesOn) assert.match(report.build.outcomes[at].refused || "", /^PURE STUB /, code);
  }
});

test("the purity fixture finds what a load changes or does: a global by its name or by a symbol, a property of a built-in prototype, Error's stack settings, the process's title, exit code, folder, umask, environment, listeners and handles, a module's function and a loader's extension, and an act of the load", () => {
  const top = `globalThis[Symbol("leak")] = 1;
globalThis.leak = 1;
Array.prototype.leak = function () {};
Object.defineProperty(Object.prototype, "leak", { value: 1, configurable: true });
Error.stackTraceLimit = 50;
process.title = "easypresskit-pure";
process.exitCode = 3;
process.umask(0o077);
process.chdir(__dirname);
process.env.EASYPRESSKIT_PURE = "1";
process.on("exit", () => {});
void process.stdin;
net.createServer().listen(0, "127.0.0.1");
require("node:timers").setTimeout(() => {}, 1000000);
Object.prototype.polluted = 1;
JSON.parse = (text) => text;
void Promise.resolve().then(() => os.hostname());
fs.readFileSync = function readFileSync() {};
require.extensions[".leak"] = function () {};
os.tmpdir();
void process.env.HOME;
Error.prepareStackTrace = (error, frames) => String(frames.length);`;
  const report = purity(kitWith("load", top), [{ object: {} }]);
  assert.equal(report.loadError, undefined);
  for (const changed of ["globalThis.Symbol(leak)", "globalThis.leak", "Array.prototype.leak", "Object.prototype.leak", "Object.prototype.polluted", "JSON.parse", "Error.stackTraceLimit", "Error.prepareStackTrace", "process.title", "process.exitCode", "process.cwd()", "process.umask()", "process.env", "listeners", "module fs.readFileSync", "Module._extensions..leak"]) {
    assert.ok(report.load.changed.includes(changed), `${changed} in ${JSON.stringify(report.load.changed)}`);
  }
  for (const act of [/^load: process\.umask\(63\)$/, /^load: process\.chdir\(\//, /^load: process\.env\.EASYPRESSKIT_PURE set$/, /^load: process\.on\(exit\)$/, /^load: os\.tmpdir\(\)$/, /^load: process\.env\.HOME read$/, /^load: timers\.setTimeout\(\)$/, /^load: os\.hostname\(\)$/, /^load: new net\.Socket\(\)$/, /^load: net\.createServer\(\)$/]) {
    assert.ok(report.load.acts.some((each) => act.test(each)), `${act} in ${JSON.stringify(report.load.acts)}`);
  }
  // The server and the timer stay open; stdin's pipe may show as well.
  assert.match(report.load.changed.find((each) => each.startsWith("handles opened: ")) || "", /^handles opened: (PipeWrap, )?TCPServerWrap, Timeout$/);
  assert.match(report.stderr, /^pure\.js: the kit left [23] handles open \((PipeWrap, )?TCPServerWrap, Timeout\), so the fixture ends the process itself\n$/);
});

test("the purity fixture's own look at a property Node warns of, as fs.F_OK in Node 24, is no act of the load, and the script's look at one is", () => {
  // A property of os that warns in every version of Node.
  const old = path.join(dir, "old.js");
  fs.writeFileSync(
    old,
    `Object.defineProperty(require("node:os"), "OLD", {
  configurable: true,
  enumerable: true,
  get() {
    process.emitWarning("os.OLD is deprecated", "DeprecationWarning", "DEP_OLD");
    return 1;
  },
});
`,
  );
  const unread = purity(kitWith("old-unread", ""), [{ object: {} }], ["--require", old]);
  assert.deepEqual([unread.loadError, unread.load.acts, unread.load.changed, unread.build.acts, unread.stderr], [undefined, [], [], [], ""]);
  const read = purity(kitWith("old-read", "void os.OLD;"), [{ object: {} }], ["--require", old]);
  assert.equal(read.load.acts[0], "load: process.emitWarning(os.OLD is deprecated)");
});

test("the purity fixture ends on its own, with a clear word, where a kit leaves a handle open and a build waits on something outside the call, rather than wait for its caller's timeout", () => {
  const script = kitWith("waits", "setInterval(() => {}, 1000);", ["new Promise(() => {})", "Promise.resolve(1)"]);
  const report = purity(script, [{ argv: ["0"] }, { argv: ["1"] }]);
  assert.deepEqual(report.build.outcomes, [{ unsettled: true }, { taken: "1" }]);
  assert.deepEqual(report.build.acts, ["build: a promise not settled once the build's own work was done"]);
  assert.deepEqual([report.load.acts, report.load.changed], [["load: timers.setInterval()"], ["handles opened: Timeout"]]);
  assert.equal(report.stderr, "pure.js: the kit left a handle open (Timeout), so the fixture ends the process itself\n");
});

test("the purity fixture notes, as no act, what a load makes in memory and its reads of the clock, and keeps the clock an act in a build: at load a BlockList, an address, an Intl object, Date.now and the process's own clock are noted and a socket is an act; in a build Date.now and an Intl object are acts, refused, and a BlockList is noted and goes on", () => {
  const top = `const list = new net.BlockList();
list.addAddress("10.0.0.1");
net.SocketAddress.parse("127.0.0.1:80");
new net.SocketAddress({ address: "127.0.0.1", port: 80 });
const began = Date.now();
process.hrtime();
process.hrtime.bigint();
process.uptime();
const words = new Intl.Segmenter("en", { granularity: "word" });
const socket = new net.Socket();`;
  const report = purity(kitWith("noted", top, ["Date.now()", "new net.BlockList()", 'new Intl.Collator("en")']), [{ argv: ["0"] }, { argv: ["1"] }, { argv: ["2"] }]);
  assert.equal(report.loadError, undefined);
  // Each of them, and what Node's own code does for them in memory, as the
  // list's addAddress asks net.SocketAddress.isSocketAddress: nothing else.
  for (const each of ["load: new net.BlockList()", "load: net.SocketAddress.parse(127.0.0.1:80)", "load: new net.SocketAddress()", "load: Date.now()", "load: process.hrtime()", "load: process.hrtime.bigint()", "load: process.uptime()", "load: new Intl.Segmenter(en)"]) assert.ok(report.load.noted.includes(each), `${each} in ${JSON.stringify(report.load.noted)}`);
  for (const each of report.load.noted) assert.match(each, /^load: (new net\.BlockList\(\)|(new )?net\.SocketAddress\b.*|Date\.now\(\)|process\.(hrtime(\.bigint)?|uptime)\(\)|new Intl\.Segmenter\(en\))$/);
  assert.deepEqual([report.load.acts, report.load.changed], [["load: new net.Socket()"], []]);
  assert.deepEqual([report.build.acts, report.build.noted], [["build: Date.now()", "build: new Intl.Collator(en)"], ["build: new net.BlockList()"]]);
  assert.match(report.build.outcomes[0].refused, /^PURE STUB Date\.now\(\)$/);
  assert.ok(report.build.outcomes[1].taken !== undefined, JSON.stringify(report.build.outcomes[1]));
  assert.match(report.build.outcomes[2].refused, /^PURE STUB new Intl\.Collator\(en\)$/);
});

test("the purity fixture notes, as no act, an Intl.Segmenter of graphemes made in a build, and its segment() there, whether the Segmenter was made at load or in the build, as it splits a text the same whatever the machine's language, and the call goes on", () => {
  const top = 'const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });';
  const acts = ['Array.from(graphemes.segment("e\\u0301x"), (part) => part.segment).length', '[...new Intl.Segmenter("tr", { granularity: "grapheme" }).segment("ab")].length', "new Intl.Segmenter().segment(\"abc\").containing(1).index"];
  const report = purity(kitWith("graphemes", top, acts), acts.map((code, at) => ({ argv: [String(at)] })));
  assert.deepEqual(report.load, { acts: [], noted: ["load: new Intl.Segmenter()"], changed: [] });
  assert.deepEqual(report.build, {
    acts: [],
    noted: ["build: Intl.Segmenter.prototype.segment(e\u0301x)", "build: new Intl.Segmenter(tr)", "build: Intl.Segmenter.prototype.segment(ab)", "build: new Intl.Segmenter()", "build: Intl.Segmenter.prototype.segment(abc)"],
    changed: [],
    outcomes: [{ taken: "2" }, { taken: "2" }, { taken: "1" }],
  });
});

test("the purity fixture finds an Intl.Segmenter of words or sentences in a build, whose split can follow the machine's language, but notes one made for a language it is given, as \"en\", at load or there, and what it splits, as no act; the options a Segmenter gives, the machine's language among them, are one", () => {
  const top = `const words = new Intl.Segmenter(undefined, { granularity: "word" });
const english = new Intl.Segmenter("en", { granularity: "word" });
const graphemes = new Intl.Segmenter();`;
  const acts = [
    // Node has no such language, and goes by the machine's.
    ['new Intl.Segmenter("xx", { granularity: "word" })', "new Intl.Segmenter(xx)"],
    ['new Intl.Segmenter(undefined, { granularity: "word" })', "new Intl.Segmenter()"],
    ['new Intl.Segmenter(undefined, { granularity: "sentence" })', "new Intl.Segmenter()"],
    ['words.segment("a b")', "Intl.Segmenter.prototype.segment(a b)"],
    ["graphemes.resolvedOptions().locale", "Intl.Segmenter.prototype.resolvedOptions()"],
  ];
  const noted = [['[...english.segment("a b")].length', "Intl.Segmenter.prototype.segment(a b)", "3"], ['[...new Intl.Segmenter("en", { granularity: "word" }).segment("c")].length', "new Intl.Segmenter(en)", "1"]];
  const all = [...acts, ...noted].map(([code]) => code);
  const report = purity(kitWith("words", top, all), all.map((code, at) => ({ argv: [String(at)] })));
  assert.deepEqual(report.load, { acts: [], noted: ["load: new Intl.Segmenter()", "load: new Intl.Segmenter(en)", "load: new Intl.Segmenter()"], changed: [] });
  assert.deepEqual(report.build, {
    acts: acts.map(([, act]) => `build: ${act}`),
    noted: ["build: Intl.Segmenter.prototype.segment(a b)", "build: new Intl.Segmenter(en)", "build: Intl.Segmenter.prototype.segment(c)"],
    changed: [],
    outcomes: [...acts.map(([, act]) => ({ refused: `PURE STUB ${act}` })), ...noted.map(([, , taken]) => ({ taken }))],
  });
});

test("the purity fixture finds a Collator in a build, and every other object of Intl: made there, or made at load, where it is noted, and used there, a compare taken from it at load too", () => {
  const made = [
    ["new Intl.Collator()", '.compare("a", "b")', "Collator.prototype.compare read"],
    ["new Intl.DateTimeFormat()", ".format(0)", "DateTimeFormat.prototype.format read"],
    ["new Intl.NumberFormat()", ".format(1.5)", "NumberFormat.prototype.format read"],
    ["new Intl.PluralRules()", ".select(1)", "PluralRules.prototype.select(1)"],
    ["new Intl.ListFormat()", '.format(["a"])', "ListFormat.prototype.format()"],
    ["new Intl.RelativeTimeFormat()", '.format(1, "day")', "RelativeTimeFormat.prototype.format(1)"],
    ['new Intl.DisplayNames(undefined, { type: "region" })', '.of("TR")', "DisplayNames.prototype.of(TR)"],
    ['new Intl.Locale("en")', ".language", "Locale.prototype.language read"],
  ];
  const top = `const made = [${made.map(([code]) => code).join(", ")}];
const { compare } = made[0];`;
  const named = ([code]) => `${code.replace(/\(.*/, "")}(${code.includes('("en")') ? "en" : ""})`;
  const acts = [...made.map((each) => [each[0], named(each)]), ...made.map(([, use, act], at) => [`made[${at}]${use}`, `Intl.${act}`]), ['compare("a", "b")', "Intl.Collator.prototype.compare(a)"], ['Intl.getCanonicalLocales("en")', "Intl.getCanonicalLocales(en)"]];
  const report = purity(kitWith("intl", top, acts.map(([code]) => code)), acts.map((each, at) => ({ argv: [String(at)] })));
  assert.deepEqual(report.load, { acts: [], noted: made.map((each) => `load: ${named(each)}`), changed: [] });
  assert.deepEqual(report.build, { acts: acts.map(([, act]) => `build: ${act}`), noted: [], changed: [], outcomes: acts.map(([, act]) => ({ refused: `PURE STUB ${act}` })) });
});

test("the purity fixture outlives a load that ends the process, and says so, and finds nothing in a kit with no act", () => {
  const ends = purity(kitWith("ends", "process.exit(0);"), [{ object: {} }]);
  assert.match(ends.loadError, /^PURE STUB process\.exit\(0\)$/);
  assert.deepEqual(ends.load.acts, ["load: process.exit(0)"]);
  const clean = purity(kitWith("clean", "const leak = new Date(0).getTime() + Date.UTC(2026, 0, 1) + Number(\"1.5\");"), [{ object: {} }, { object: { a: 1 } }]);
  assert.deepEqual([clean.loadError, clean.load, clean.build.acts, clean.build.noted, clean.build.changed, clean.stderr], [undefined, { acts: [], noted: [], changed: [] }, [], [], [], ""]);
  assert.deepEqual(clean.build.outcomes, [{ taken: '{"pure":true}' }, { taken: '{"pure":true}' }]);
});

test("the fixture's report comes whole, however long it is", () => {
  const long = purity(kitWith("long", "", ['"x".repeat(600000)']), [{ argv: ["0"] }]);
  assert.equal(long.build.outcomes[0].taken.length, 600002);
});

test("easypresskit's build stays pure: easypresskit.js loaded in a process of its own, not as main, does no act and changes nothing, and its build over the calls of cases.js, through both readers, does no act, with each way out stubbed to throw, and ends each call as it does here", () => {
  const corpus = [];
  // The hour of an embargo is judged by the clock and by the zones of the machine:
  // test/judged.test.js holds that nothing is opened for one.
  const hasHour = ([{ embargo }]) => embargo && embargo !== "lifted";
  for (const [params, , only] of [...REFUSALS, ...TAKEN, ...TEXTS.filter((one) => !hasHour(one))]) {
    // What JSON writes of an object is what a program hands over.
    corpus.push({ object: JSON.parse(JSON.stringify(params)) });
    if (!only) corpus.push({ argv: argvOf(params) });
  }
  for (const args of [["--help"], ["-v"], ["--", "-1.md"], ["press.md", "--out", "-3", "--json"]]) corpus.push({ argv: args });
  const report = purity(CLI, corpus);
  assert.equal(report.loadError, undefined);
  assert.deepEqual(report.exports.filter((name) => ["readArgv", "readObject", "build"].includes(name)).sort(), ["build", "readArgv", "readObject"]);
  assert.deepEqual([report.load.acts, report.load.changed, report.build.acts, report.build.changed, report.stderr], [[], [], [], [], ""]);
  // Of what is no act there are the Segmenters of letters and of English words
  // alone, which split a text the same on every machine.
  for (const each of [...report.load.noted, ...report.build.noted]) assert.match(each, /^(load|build): (new Intl\.Segmenter\((en)?\)|Intl\.Segmenter\.prototype\.segment\([\s\S]*\))$/);
  // Each call ends there as here, where nothing is stubbed.
  const here = corpus.map(({ object, argv }) => {
    try {
      return { taken: JSON.stringify(build(object !== undefined ? readObject(object) : readArgv(argv))) };
    } catch (err) {
      return { refused: err.message };
    }
  });
  assert.deepEqual(report.build.outcomes, here);
  const refused = here.filter((outcome) => outcome.refused !== undefined).length;
  assert.ok(refused > 60 && here.length - refused > 20, `${refused} refused of ${here.length}`);
});
