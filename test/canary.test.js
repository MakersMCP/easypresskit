"use strict";

// No outside value on a command line: each way easypresskit starts, --params - on stdin,
// --params-once and --params with a file, and a copy of the skill run as an assistant runs it,
// with a canary, a word of its own, in every outside value: the words of press.md and of the
// release, the names of their files, of the pictures, the logo and the folders, the fonts of the
// brand and of the font folder, the labels and the out folders. While they run, /proc is read
// every 50 ms; a preload notes every program the kit starts, which sees what 50 ms misses; and
// strace, where it is here, every program Chrome starts or tries to start. No process holds the
// canary in its command line or its environment, with no exception, as Chrome gets all of it
// through its pipe. Chrome's profile, which stands on its command line, is under TMPDIR, which
// holds no canary. A --params-once file is gone before the first program starts.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawn, spawnSync } = require("node:child_process");
const { dir, CLI, LIB, WITHOUT_CHROME } = require("./helpers");
const { sq } = require("./chrome-helpers");
const { material, PHOTO, LOGO, SMALL } = require("./whole");
const { TTF } = require("./made-fonts");
const { findChrome } = require(path.join(LIB, "chrome"));

const skip = (process.platform !== "linux" && "reads /proc") || WITHOUT_CHROME;
const PRELOAD = path.join(__dirname, "fixtures", "canary-spawns.js");
// Where a run may write the user's words: its report, its record, the pages, and what is
// packed in the PDFs and the ZIP.
const HOLDS = /^(PRESSKIT\.md|presskit\.json|press\/.*\.(html|css|txt|zip|pdf|jpg|png)|check\.json|CHECK\.md|page\.md)$/;

// The command SKILL.md gives, in its words, with the copy's folder and the file of
// parameters in the places it leaves for them.
function commandOfSkill(skill, params) {
  const text = fs.readFileSync(path.join(skill, "SKILL.md"), "utf8");
  const [, command] = /^```bash\n(.+)\n```$/m.exec(text);
  const [program, ...words] = command.split(/ (?![^<]*>)/).map((word) => word.replace("<skill>", skill).replace("<that file>", params));
  assert.equal(program, "node");
  return words;
}

// Why strace may not follow a program and all it starts here, or "". It stops them at
// their starts of programs alone (--seccomp-bpf, strace 5.3), not at each call of the
// system.
function noStrace() {
  const args = ["-f", "--seccomp-bpf", "-qq", "-e", "trace=execve", "-o", "/dev/null", "--", "true"];
  const probe = spawnSync("strace", args, { encoding: "utf8", timeout: 30_000 });
  return probe.status === 0 ? "" : `no strace that may follow a program here: ${String(probe.stderr || probe.error).trim()}`;
}

// Chrome under strace, by a script CHROME_PATH names: a file for each process, `log`
// and its number, so that no line of one is cut by another's.
function tracedChrome(log) {
  const wrapper = `${log}-chrome`;
  const trace = `strace -f -ff --seccomp-bpf -qq -s 65536 -e trace=execve,execveat -e signal=none -o ${sq(log)}`;
  fs.writeFileSync(wrapper, `#!/bin/sh\nexec ${trace} -- ${sq(findChrome())} "$@"\n`, { mode: 0o755 });
  return wrapper;
}

function startsIn(log) {
  const names = fs.readdirSync(path.dirname(log)).filter((name) => name.startsWith(`${path.basename(log)}.`));
  const lines = names.flatMap((name) => fs.readFileSync(path.join(path.dirname(log), name), "utf8").split("\n"));
  return lines.filter((line) => line.startsWith("exec"));
}

// A file of /proc, or "" for a process that ended or is another user's.
function proc(pid, name) {
  try {
    return fs.readFileSync(`/proc/${pid}/${name}`, "utf8");
  } catch {
    return "";
  }
}

// Every 50 ms, each process this user may read. One that holds the canary is named by
// its number, its program and which argument or variable holds it, never by their text,
// which would carry this computer's own variables into a test's log. It counts how
// often it read /proc through and notes whether it met the kit and Chrome, told by
// `marker` in their environment: a watcher that sees nothing fails the test.
function watcher(canary, { marker, scripts }) {
  const seen = new Set();
  const met = new Set();
  let scans = 0;
  const look = () => {
    for (const pid of fs.readdirSync("/proc").filter((name) => /^\d+$/.test(name))) {
      const args = proc(pid, "cmdline").split("\0");
      const variables = proc(pid, "environ").split("\0");
      const program = path.basename(args[0]);
      if (variables.includes(marker)) {
        if (args.some((arg) => scripts.includes(arg))) met.add("kit");
        if (/chrom/i.test(program)) met.add("Chrome");
      }
      args.forEach((arg, at) => arg.includes(canary) && seen.add(`${pid} ${program}: argument ${at}`));
      for (const variable of variables) if (variable.includes(canary)) seen.add(`${pid} ${program}: variable ${variable.split("=")[0]}`);
    }
    scans += 1;
  };
  look();
  const timer = setInterval(look, 50);
  return () => {
    clearInterval(timer);
    look();
    return { seen: [...seen], scans, met: [...met].sort() };
  };
}

// The kit's script, or a copy's, with its arguments, run to its end with the preload.
function runKit(words, { input = "", env }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--require", PRELOAD, ...words], { cwd: dir, env });
    let [stdout, stderr] = ["", ""];
    child.stdout.on("data", (piece) => (stdout += piece));
    child.stderr.on("data", (piece) => (stderr += piece));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

// The material with the canary in every word and name that can have it.
function materialOf(canary) {
  const words = SMALL.replaceAll("Lanternfish One", `Lanternfish ${canary}`)
    .replace("handlebar.jpg", `<handlebar ${canary}.jpg>`)
    .replace("logo.svg", `<logo ${canary}.svg>`)
    .replace("89 euros", `89 euros, ${canary}`);
  const release = `# ${canary} is here\n\nUtrecht, 1 February 2027. The light is called ${canary}.\n`;
  const face = `@font-face{font-family:"Fam ${canary}";font-weight:400;src:url("fam ${canary}.ttf")}`;
  const license = { status: "open", name: "SIL Open Font License" };
  return material(`canary ${canary}`, {
    [`words ${canary}.md`]: words,
    [`release ${canary}.md`]: release,
    [`pictures ${canary}/handlebar ${canary}.jpg`]: PHOTO,
    [`pictures ${canary}/logo ${canary}.svg`]: LOGO,
    [`fonts ${canary}/fonts.css`]: face,
    [`fonts ${canary}/fam ${canary}.ttf`]: TTF,
    [`fonts ${canary}/fonts.json`]: JSON.stringify({
      families: [{ name: `Fam ${canary}`, cssNames: [`Fam ${canary}`], roles: ["heading", "body"], license }],
    }),
    [`page ${canary}/index.html`]: `<title>${canary}</title><p>press@lanternfish.example ${canary}</p>`,
    words,
    release,
  });
}

test("no outside value stands on any process's command line or in its environment, however the kit is started", { skip }, async (t) => {
  const canary = `zqc${process.pid}k${Date.now().toString(36)}`;
  const base = materialOf(canary);
  const at = (name) => path.join(base, name.replace("CANARY", canary));

  // A copy of the skill, as an assistant has it.
  const skill = path.join(dir, "canary-skill");
  fs.cpSync(path.join(__dirname, "..", "skills", "easypresskit"), skill, { recursive: true });
  const copy = path.join(skill, "scripts", "easypresskit.js");
  const file = (name, content) => {
    fs.writeFileSync(path.join(dir, name), content);
    return path.join(dir, name);
  };
  const spawns = file("canary-spawns.log", "");
  const untraced = noStrace();
  if (untraced) t.diagnostic(`${untraced}: the programs Chrome starts are seen through /proc alone`);
  const log = path.join(dir, "canary-strace");
  const traced = untraced ? {} : { CHROME_PATH: tracedChrome(log) };
  const env = { ...process.env, CANARY_WORDS: file("canary-words.txt", canary), CANARY_SPAWNS: spawns, ...traced };

  const files = [at("pictures CANARY")];
  const [first, second, third] = ["one", "two", "three"].map((name) => at(`out CANARY ${name}`));
  const press = fs.readFileSync(at("words"), "utf8");
  const runs = [
    {
      label: "--params -, the words as text",
      how: "--params",
      object: { press, release: fs.readFileSync(at("release"), "utf8"), files, labels: [`kit: Press ${canary}`], out: first },
    },
    { label: "--params, a check of a folder", how: "--params", kept: true, object: { check: at("page CANARY"), out: third }, ends: [0, 1] },
    {
      label: "a copy of the skill by the command of its SKILL.md, files alone, and a change of the first",
      how: "--params-once",
      bySkill: true,
      object: {
        press: at("words CANARY.md"), release: at("release CANARY.md"), fonts: at("fonts CANARY"), files,
        before: first, json: true, out: second,
      },
    },
  ];
  const stop = watcher(canary, { marker: `CANARY_SPAWNS=${spawns}`, scripts: [CLI, copy] });
  const began = Date.now();
  let watched;
  try {
    for (const [number, { label, how, bySkill = false, kept = false, ends = [0], object }] of runs.entries()) {
      const json = JSON.stringify(object);
      const params = kept || how === "--params-once" ? file(`canary-params-${number}.json`, json) : "";
      const once = how === "--params-once" ? { SPAWNED_WATCH: params } : {};
      const command = bySkill ? commandOfSkill(skill, params) : [CLI, how, params || "-"];
      const { status, stderr } = await runKit(command, { input: params ? "" : json, env: { ...env, ...once } });
      assert.ok(ends.includes(status), `${label}: ${stderr}`);
      if (params) assert.equal(fs.existsSync(params), kept, `${label}: the file of parameters`);
    }
  } finally {
    watched = stop();
  }
  t.diagnostic(`/proc read through ${watched.scans} times in ${((Date.now() - began) / 1000).toFixed(1)} s`);
  assert.deepEqual(watched.seen, []);
  assert.deepEqual(watched.met, ["Chrome", "kit"]);
  assert.ok(watched.scans >= 20, `/proc was read ${watched.scans} times`);

  const started = fs.readFileSync(spawns, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const programs = [...new Set(started.map(({ program }) => program))].sort();
  t.diagnostic(`${started.length} programs started by the kit: ${programs.join(", ")}`);
  assert.deepEqual(started.filter(({ argv, env: held }) => argv || held), []);
  assert.deepEqual(started.filter(({ watched: there }) => there === true), []);
  assert.ok(programs.some((program) => /chrom/i.test(program)), "Chrome started");
  if (!untraced) {
    const starts = startsIn(log);
    t.diagnostic(`${starts.length} starts of programs by Chrome and its helpers`);
    assert.equal(starts.filter((line) => line.includes(canary)).length, 0);
    for (const own of ['"--user-data-dir=', '"--type=']) {
      assert.ok(starts.some((line) => line.includes(own)), `strace saw no start with ${own}`);
    }
  }

  // What the runs wrote, in UTF-8 and UTF-16, as a PDF has its title.
  const texts = [Buffer.from(canary), Buffer.from(canary, "utf16le"), Buffer.from(canary, "utf16le").swap16()];
  for (const out of [first, second, third]) {
    const wrote = fs.readdirSync(out, { recursive: true }).filter((name) => fs.statSync(path.join(out, name)).isFile());
    const holding = wrote.filter((name) => texts.some((text) => fs.readFileSync(path.join(out, name)).includes(text)));
    assert.deepEqual(holding.filter((name) => !HOLDS.test(name)), []);
    const reports = out === third ? ["page.md"] : ["PRESSKIT.md", "presskit.json", "press/index.html"];
    for (const report of reports) assert.ok(holding.includes(report), `${report} in ${holding}`);
  }
});
