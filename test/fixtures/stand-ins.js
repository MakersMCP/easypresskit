"use strict";

// Loaded with --require before the kit: stands in for the files that read the words,
// clean the pictures and draw the pages, so that a run goes through all its steps, its
// folder, its hidden folder and its answer, in a moment and without a browser. What a
// run does with what these give back is the kit's own (easypresskit.js and folder.js),
// and each gives back the shapes the real ones do.
//
//   STAND_IN_HOLD=<file>  the run stops in the middle of its work, once it has written
//                         a page: it makes <file> and goes on when <file>.go is there
//   STAND_IN_CHILD=<file> what stands in for Chrome is a process that would go on for
//                         two minutes, its number in <file>
//   STAND_IN_KILL=<n>     the run is killed right after its move number <n>, counted
//                         from the first file that goes in or aside
//   STAND_IN_NOW=<ms>     what the clock says
//
// In press.md a line with FAULT is one that has to be put right, a line with BREAK one
// the page fails at, and "## Late" is read for longer than a reader has.

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const lib = (name) => require(path.join(__dirname, "../../skills/easypresskit/scripts/lib", name));
const { fault, refusal } = lib("faults");
const { STAND_IN_HOLD: HOLD, STAND_IN_CHILD: CHILD, STAND_IN_KILL: KILL, STAND_IN_NOW: NOW } = process.env;
if (NOW) Date.now = () => Number(NOW);

// ─── the words ────────────────────────────────────────────────────────────

function readPress(text, { file }) {
  const lines = text.split("\n");
  const faults = lines.flatMap((line, at) => (line.includes("FAULT") ? [fault("does not do", { file, line: at + 1 })] : []));
  const press = {
    name: (/^# (.*)/.exec(lines[0]) || [])[1] || "",
    line: lines[2] || "",
    words: "The page is for the press and it is in English.",
    headings: ["Facts"],
    breaks: text.includes("BREAK"),
    contacts: [],
    facts: [],
    pictures: [],
    logos: [],
    film: null,
  };
  if (!press.name) faults.push(fault('begin with "# " and the name', { file, line: 1 }));
  return { press, faults, notes: [] };
}
const readRelease = (text) => ({ release: { head: text.split("\n")[0].slice(2) }, faults: [], notes: [] });
Object.assign(lib("pressmd"), { readPress });
Object.assign(lib("releasemd"), { readRelease });

const { readInThread } = lib("worker");
Object.assign(lib("worker"), {
  async readInThread(file, reader, given, options) {
    if (given[0].includes("## Late")) return readInThread("days.js", "days", ["3 march ".repeat(5e6)], { ...options, time: 50 });
    return { readPress, readRelease }[reader](...given);
  },
});

Object.assign(lib("embargo"), {
  judgeEmbargo(value) {
    if (value === "lifted") return { isLifted: true };
    const parts = /^(\S+) (\S+) (\S+)$/.exec(value);
    if (!parts) throw new Error('write it as "2027-03-03 08:00 Europe/Istanbul"');
    return { day: parts[1], time: parts[2], zone: parts[3] };
  },
  placeEmbargo: (form) => ({ embargo: { ...form, over: false }, faults: [], notes: [] }),
  hoursOf: () => ({ faults: [], notes: [] }),
});

// ─── what is given ────────────────────────────────────────────────────────

const found = (more) => ({ ...more, faults: [], notes: [] });
Object.assign(lib("brand"), {
  readBrand(brand) {
    if (brand !== null && !fs.existsSync(brand)) throw refusal(`There is no folder "${brand}"`);
    return found({ name: "", logos: [] });
  },
});
Object.assign(lib("facts"), { readSite: () => found({ pages: [] }) });
Object.assign(lib("fonts"), { readFonts: () => found({ faces: [] }) });
Object.assign(lib("pictures"), { findFiles: () => found({ pictures: [], logos: [], film: null }) });
Object.assign(lib("compare"), {
  readBefore(given) {
    return { given, record: lib("files").readJson(path.join(given, "presskit.json"), 1e6, "an earlier kit") };
  },
});

// ─── the browser and what it draws ────────────────────────────────────────

Object.assign(lib("chrome"), {
  chromeReady: async () => {},
  async studio() {
    let child = null;
    if (CHILD) {
      child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 120000)"], { stdio: "ignore" });
      lib("running").track(child);
      fs.writeFileSync(CHILD, String(child.pid));
    }
    return { version: "Stand-in 1.0", close: async () => void (child && child.kill()) };
  },
});

// Two minutes at most, so that none stays behind a test that ended early.
const there = async (file) => {
  const began = Date.now();
  const past = () => Number(process.hrtime.bigint() / 1000000n);
  const from = past();
  while (!fs.existsSync(file) && began && past() - from < 120000) await new Promise((resolve) => setTimeout(resolve, 10));
};
const step = async () => {};
Object.assign(lib("make"), {
  cleanFiles: step,
  findLetters: step,
  checkPages: step,
  async layOut({ run, press, embargo, log }) {
    log("Laying out the page");
    const web = embargo ? "embargoed" : "press";
    run.write(`${web}/index.html`, `<title>${press.name}</title>`);
    if (HOLD) {
      fs.writeFileSync(HOLD, "");
      await there(`${HOLD}.go`);
    }
    if (press.breaks) throw new Error("the drawing broke");
    run.write(`${web}/pictures/a.jpg`, `picture of ${press.name}`);
    const film = run.open(`${web}/film/a.mp4`);
    for (const piece of ["one ", "two"]) film.write(Buffer.from(piece));
    film.end();
  },
  async pack({ run, press, version }) {
    run.write("PRESSKIT.md", `# ${press.name}\n`);
    const files = run.files().map(({ file, ...rest }) => ({ name: file, ...rest }));
    const record = { kit: "easypresskit", version, format: 1, name: press.name, files };
    run.write("presskit.json", `${JSON.stringify(record)}\n`);
  },
  report: async ({ run, press, notes }) => ({
    text: [`Made the press kit for ${press.name} in ${run.given}`, ...notes.map(({ words }) => words)].join("\n"),
    json: { dir: run.given, name: press.name },
  }),
});

Object.assign(lib("check"), {
  readPlace: async (target) => ({
    target,
    toFix: String(target.folder || target.url).includes("broken") ? ["a.zip answers 404"] : [],
    inPart: false,
  }),
  writtenOf: () => [
    { file: "CHECK.md", text: "# A check\n" },
    { file: "page.md", text: "words\n" },
    { file: "check.json", text: `${JSON.stringify({ kit: "easypresskit", format: 1 })}\n` },
  ],
  answerOf: (check, { dir }) => ({ text: `Checked into ${dir}`, json: { dir, to_fix: check.toFix } }),
});

// ─── killed on the way ────────────────────────────────────────────────────

// Every move of a run is a rename (running.js), made while an earlier kit goes aside and
// the new one goes in.
if (KILL) {
  const { renameSync } = fs;
  let moves = 0;
  fs.renameSync = (from, to) => {
    renameSync(from, to);
    if (++moves === Number(KILL)) process.kill(process.pid, "SIGKILL");
  };
}
