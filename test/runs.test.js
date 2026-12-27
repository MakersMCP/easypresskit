"use strict";

// Runs of the kit itself, each a process of its own that is stopped, killed or meets
// another one, with the reading, cleaning and drawing stood in for
// (fixtures/stand-ins.js): what is left of each in its folder, and what the next one
// says.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawn, spawnSync } = require("node:child_process");
const { dir, CLI } = require("./helpers");

const posix = { skip: process.platform === "win32" && "needs a POSIX signal", timeout: 60000 };
const STAND_INS = path.join(__dirname, "fixtures", "stand-ins.js");
const HIDDEN = ".easypresskit-work";
const LAID = "Reading press.md...\nLaying out the page...\n";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (is) => {
  for (const began = Date.now(); !is(); await wait(10)) assert.ok(Date.now() - began < 40_000, `still waited for after 40 s: ${is}`);
};
const all = (name) => fs.readdirSync(name, { recursive: true }).map(String).sort();
const read = (...names) => fs.readFileSync(path.join(...names), "utf8");
// One that has ended and that no process has taken up yet (state Z) is gone too: the first
// process of a container on GitHub's machines takes up none.
const alive = (pid) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, "latin1");
    return stat[stat.lastIndexOf(")") + 2] !== "Z";
  } catch {
    return process.platform !== "linux";
  }
};

// A folder of its own with a press.md of that name in it.
function place(name, title = "Lanternfish One") {
  const at = path.join(dir, name);
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, "press.md"), `# ${title}\n\nA lamp for bicycles.\n`);
  return at;
}
const kit = (at, argv, env = {}) =>
  spawnSync(process.execPath, ["--require", STAND_INS, CLI, ...argv], {
    cwd: at,
    encoding: "utf8",
    timeout: 60000,
    env: { ...process.env, ...env },
  });

// A run held once it has written its page: { child, ended, held(), go(), pid() of what
// stands in for Chrome }. None is left by a test that failed.
let runs = 0;
const children = [];
process.on("exit", () => children.forEach((child) => child.kill("SIGKILL")));
function start(at, argv) {
  const mark = path.join(dir, `mark-${++runs}`);
  const env = { ...process.env, STAND_IN_CHILD: `${mark}-child`, STAND_IN_HOLD: mark };
  const child = spawn(process.execPath, ["--require", STAND_INS, CLI, ...argv], { cwd: at, env, stdio: ["ignore", "pipe", "pipe"] });
  children.push(child);
  const out = { stdout: "", stderr: "" };
  for (const name of ["stdout", "stderr"]) child[name].on("data", (data) => (out[name] += data));
  const ended = new Promise((resolve) => child.on("close", (code, signal) => resolve({ code, signal, ...out })));
  const held = () => until(() => fs.existsSync(mark));
  return { child, ended, held, go: () => fs.writeFileSync(`${mark}.go`, ""), pid: () => Number(read(`${mark}-child`)) };
}

test(
  "a run makes the folder the name gives and says each step, or its values as JSON alone; a second one " +
    "takes the next name, and into the first it replaces the kit",
  () => {
    const at = place("line");
    const first = kit(at, ["press.md"]);
    assert.deepEqual(
      [first.status, first.stderr, first.stdout],
      [0, LAID, "Made the press kit for Lanternfish One in easypresskit-lanternfish-one\n"],
    );
    assert.deepEqual(
      all(path.join(at, "easypresskit-lanternfish-one")),
      [
        "PRESSKIT.md",
        "press",
        "press/film",
        "press/film/a.mp4",
        "press/index.html",
        "press/pictures",
        "press/pictures/a.jpg",
        "presskit.json",
      ].map((name) => path.normalize(name)),
    );
    const second = kit(at, ["press.md", "--json"]);
    assert.deepEqual([second.status, second.stderr], [0, ""]);
    assert.deepEqual(JSON.parse(second.stdout), { ok: true, dir: "easypresskit-lanternfish-one-2", name: "Lanternfish One" });
    place("line", "Lanternfish Two");
    assert.equal(kit(at, ["press.md", "--out", "easypresskit-lanternfish-one"]).status, 0);
    assert.equal(read(at, "easypresskit-lanternfish-one", "press", "index.html"), "<title>Lanternfish Two</title>");
  },
);

test(
  "what has to be put right in the words, the call and the files ends the run with one list and code 2, a " +
    "page that breaks with 1, and no folder of either stays",
  () => {
    const at = place("ends");
    fs.writeFileSync(path.join(at, "wrong.md"), "# One\nFAULT\n\nFAULT too");
    fs.mkdirSync(path.join(at, "mine"));
    fs.writeFileSync(path.join(at, "mine", "notes.txt"), "");
    const before = all(at);
    const wrong = kit(at, ["wrong.md", "--brand", "nowhere", "--out", "mine"]);
    assert.deepEqual([wrong.status, wrong.stdout], [2, ""]);
    assert.equal(
      wrong.stderr,
      "Reading wrong.md...\neasypresskit: Nothing was made. 4 things have to change:\n- wrong.md line 2: does " +
        "not do\n- wrong.md line 4: does not do\n" +
        "- mine holds notes.txt, which easypresskit did not write, and nothing of yours is replaced: give a " +
        "folder that is not there yet, such as mine-2\n" +
        '- There is no folder "nowhere"\n',
    );
    const one = "wrong.md line 2: does not do; wrong.md line 4: does not do";
    assert.deepEqual(JSON.parse(kit(at, ["wrong.md", "--json"]).stdout), { ok: false, error: one });
    fs.writeFileSync(path.join(at, "breaks.md"), "# One\nBREAK");
    const broken = kit(at, ["breaks.md", "--out", "deep/kit"]);
    assert.deepEqual(
      [broken.status, broken.stdout, broken.stderr],
      [1, "", "Reading breaks.md...\nLaying out the page...\neasypresskit: the drawing broke\n"],
    );
    fs.rmSync(path.join(at, "breaks.md"));
    assert.deepEqual(all(at), before);
    // A file of parameters that went is told below such a list, and behind a refusal that stands alone.
    const once = (parameters) => {
      fs.writeFileSync(path.join(at, "job.json"), JSON.stringify(parameters));
      return kit(at, ["--params-once", "job.json"]).stderr;
    };
    assert.ok(
      once({ press: "wrong.md" }).endsWith("- wrong.md line 4: does not do\njob.json was removed; write a new one for the next run\n"),
    );
    assert.ok(once({ press: "press.md", brand: "nowhere" }).endsWith('There is no folder "nowhere", and job.json was removed\n'));
    // Judged with the call itself, a text's faults leave it where it was.
    const left = once({ press: "# One\nFAULT\nFAULT" });
    assert.ok(left.startsWith("easypresskit: Nothing was made. 2 things have to change:\n- press.md line 2: does not do\n"), left);
    assert.ok(left.endsWith("- press.md line 3: does not do\njob.json was left as it was\n"), left);
    assert.ok(fs.existsSync(path.join(at, "job.json")));
  },
);

test("a text that is no UTF-8, holds a zero byte, is not there or is read too long is refused in the design's words", () => {
  const at = place("texts");
  const of = (name, content) => {
    if (content !== null) fs.writeFileSync(path.join(at, name), content);
    const run = kit(at, [name]);
    assert.equal(run.status, 2, run.stderr);
    return run.stderr.split("\n").slice(1).join("\n");
  };
  assert.equal(of("latin.md", Buffer.from("# Caf\xe9", "latin1")), "easypresskit: latin.md is no plain text in UTF-8; save it as one\n");
  assert.equal(of("zero.md", "# One\0"), "easypresskit: zero.md is no plain text in UTF-8; save it as one\n");
  const none = 'There is no file "none.md". Write it first: "# " and the name, one sentence, then the parts, each under "## "';
  assert.equal(of("none.md", null), `easypresskit: ${none}\n`);
  assert.match(of("late.md", "# One\n## Late"), /^easypresskit: late\.md takes too long to read; write it simpler, in plain Markdown\n$/);
  assert.match(
    of("large.md", `# One\n${"a b ".repeat(30_000)}`),
    /large\.md: it holds 120,006 bytes, and 100,000 are the most|Cannot read large\.md: /,
  );
  assert.match(of("line.md", `# One\n\n${"a b ".repeat(2_500)}`), /line\.md line 3: it is 10,000 characters long, and 8,000 are the most/);
});

test("a check writes its three files, and ends with code 1 where it found something to fix", () => {
  const at = place("checks");
  for (const name of ["site", "broken"]) fs.mkdirSync(path.join(at, name));
  const good = kit(at, ["--check", "site"]);
  assert.deepEqual([good.status, good.stdout, good.stderr], [0, "Checked into easypresskit-check-site\n", ""]);
  assert.deepEqual(all(path.join(at, "easypresskit-check-site")), ["CHECK.md", "check.json", "page.md"]);
  const bad = kit(at, ["--check", "broken", "--json"]);
  assert.deepEqual(
    [bad.status, JSON.parse(bad.stdout)],
    [1, { ok: true, dir: "easypresskit-check-broken", to_fix: ["a.zip answers 404"] }],
  );
  const none = kit(at, ["--check", "lanternfish.example"]);
  assert.deepEqual(
    [none.status, none.stderr],
    [2, 'easypresskit: "lanternfish.example" is no folder here; an address begins with https://\n'],
  );
  assert.equal(
    kit(at, ["--check", "https://www.lanternfish.example:8443/press"]).stdout,
    "Checked into easypresskit-check-lanternfish.example\n",
  );
});

test(
  "a run stopped by a signal ends by it, or by its code where the signal would write a core file, says " +
    "that nothing was written, on stdout too where JSON was asked for, ends the browser and leaves an " +
    "earlier kit as it was",
  posix,
  async () => {
    const byName = "easypresskit-lanternfish-one";
    // Raised again, the two with a code would write a core file (lib/folder.js CORE).
    for (const [signal, argv, out, code = null] of [
      ["SIGTERM", ["--json"], byName],
      ["SIGINT", ["--out", "deep/kit"], "deep/kit"],
      ["SIGHUP", ["--out", "there"], "there"],
      ["SIGQUIT", ["--json"], byName, 131],
      ["SIGXCPU", [], byName, 152],
      ["SIGUSR2", [], byName],
      ["SIGALRM", [], byName],
    ]) {
      const at = place(`stop-${signal}`);
      if (out === "there") kit(at, ["press.md", "--out", "there"]);
      const before = all(at);
      const run = start(at, ["press.md", ...argv]);
      await run.held();
      assert.ok(fs.existsSync(path.join(at, out, HIDDEN, "new", "press", "index.html")));
      run.child.kill(signal);
      const end = await run.ended;
      const said = `stopped, so nothing was written to ${out}`;
      const json = argv[0] === "--json";
      assert.deepEqual([end.signal, end.code, end.stderr], [code ? null : signal, code, `${json ? "" : LAID}easypresskit: ${said}\n`]);
      assert.equal(end.stdout, json ? `${JSON.stringify({ ok: false, error: said })}\n` : "");
      await until(() => !alive(run.pid()));
      assert.deepEqual(all(at), before);
    }
  },
);

// Its DNS gives no answer: here the lookup holds one of Node.js's threads as the
// system's does, at a pipe nobody opens, so that only a run that waits for no thread ends.
// AS_FIRST stands for the first process of a container, which a signal raised again does not end.
const HELD = `const fs = require("node:fs");
require("node:dns").promises.lookup = () => new Promise(() => {
  fs.open(process.env.HELD_PIPE, "r", () => {});
  fs.writeSync(2, "looking\\n");
});
if (process.env.AS_FIRST) process.kill = () => true;
`;
test(
  "a check stopped by a signal that ends it by its code ends while the system still looks up a name",
  { ...posix, skip: posix.skip || (typeof process.execve !== "function" && "Node.js before 22.15 waits for the system") },
  async () => {
    const at = place("held");
    const [preload, pipe, browser] = ["held.js", "pipe", "browser"].map((name) => path.join(at, name));
    fs.writeFileSync(preload, HELD);
    assert.equal(spawnSync("mkfifo", [pipe]).status, 0);
    fs.writeFileSync(browser, "#!/bin/sh\n", { mode: 0o755 });
    const before = all(at);
    for (const [signal, code, AS_FIRST = ""] of [["SIGQUIT", 131], ["SIGXCPU", 152], ["SIGTERM", 143, "1"]]) {
      const child = spawn(process.execPath, ["--require", preload, CLI, "--check", "https://dead.example/press"], {
        cwd: at,
        env: { ...process.env, HELD_PIPE: pipe, AS_FIRST, CHROME_PATH: browser },
        stdio: ["ignore", "ignore", "pipe"],
      });
      const late = setTimeout(() => child.kill("SIGKILL"), 15_000);
      let said = "";
      child.stderr.on("data", (chunk) => {
        if (!said.includes("looking") && `${said}${chunk}`.includes("looking")) child.kill(signal);
        said += chunk;
      });
      const ended = await new Promise((resolve) => child.once("close", (...was) => resolve(was)));
      clearTimeout(late);
      assert.deepEqual(ended, [code, null], said);
      assert.match(said, /\neasypresskit: stopped[^\n]*\n$/);
      assert.deepEqual(all(at), before, signal);
    }
  },
);

test(
  "of two runs into one folder the second is refused with exit code 2 while the first works, and two with " +
    "no out each make a folder of their own",
  posix,
  async () => {
    const at = place("two");
    const first = start(at, ["press.md", "--out", "kit"]);
    await first.held();
    const second = kit(at, ["press.md", "--out", "kit"]);
    const busy = "Another easypresskit run is writing to kit: wait for it to end, or give a folder that is not there yet, such as kit-2";
    assert.deepEqual([second.status, second.stdout, second.stderr], [2, "", `Reading press.md...\neasypresskit: ${busy}\n`]);
    first.go();
    assert.equal((await first.ended).code, 0);

    const each = [1, 2, 3].map(() => start(at, ["press.md"]));
    await Promise.all(each.map((run) => run.held()));
    for (const run of each) run.go();
    const ends = await Promise.all(each.map((run) => run.ended));
    const made = ["", "-2", "-3"].map((more) => `Made the press kit for Lanternfish One in easypresskit-lanternfish-one${more}\n`);
    assert.deepEqual(ends.map((end) => end.stdout).sort(), made.sort());
  },
);

test("a file that comes into the folder while the run works ends it with code 1, and that file alone stays", posix, async () => {
  const at = place("came");
  const run = start(at, ["press.md", "--out", "kit"]);
  await run.held();
  fs.writeFileSync(path.join(at, "kit", "mine.txt"), "mine");
  run.go();
  const end = await run.ended;
  assert.deepEqual([end.code, end.stdout], [1, ""]);
  assert.match(end.stderr, /\neasypresskit: mine\.txt in kit changed while the run worked, so none of its files went in: /);
  assert.deepEqual(all(at), ["kit", path.join("kit", "mine.txt"), "press.md"]);
  await until(() => !alive(run.pid()));
});

test(
  "a run killed right after any of its moves never costs the earlier kit: it waits in the hidden folder " +
    "until every file of the new one is in place",
  posix,
  () => {
    const at = place("killed");
    const first = () => read(at, "kit", "press", "index.html");
    // Three of the earlier kit go aside, three come in; before the first nothing moved.
    for (let move = 1; move <= 6; move++) {
      fs.rmSync(path.join(at, "kit"), { recursive: true, force: true });
      place("killed", "Lanternfish One");
      assert.equal(kit(at, ["press.md", "--out", "kit"]).status, 0);
      place("killed", "Lanternfish Two");
      const killed = spawnSync(process.execPath, ["--require", STAND_INS, CLI, "press.md", "--out", "kit"], {
        cwd: at,
        encoding: "utf8",
        env: { ...process.env, STAND_IN_KILL: String(move) },
      });
      assert.equal(killed.signal, "SIGKILL");
      const waiting = path.join(at, "kit", HIDDEN, "earlier");
      const next = kit(at, ["press.md", "--out", "kit"]);
      if (move === 6) {
        assert.match(
          next.stdout,
          /^Made the press kit for Lanternfish Two in kit\nCompared with .*\nA run that was stopped on .* had left its files here in/,
        );
        assert.equal(first(), "<title>Lanternfish Two</title>");
        assert.equal(fs.existsSync(path.join(at, "kit", HIDDEN)), false);
        continue;
      }
      assert.equal(next.status, 2, String(move));
      assert.match(
        next.stderr,
        /kit holds an earlier press kit in pieces: a run that was stopped had set its files aside in kit\/\.easypresskit-work\/earlier\. /,
      );
      // Done as the refusal says, the earlier kit is whole again and can be replaced.
      const moves = JSON.parse(read(at, "kit", HIDDEN, "moves.json"));
      const brought = (/First move (.*) out of it/.exec(next.stderr) || ["", ""])[1].split(/, | and /).filter(Boolean);
      assert.deepEqual(brought, moves.new.slice(0, move - 3 > 0 ? move - 3 : 0));
      for (const name of brought) fs.rmSync(path.join(at, "kit", name), { recursive: true });
      for (const name of fs.readdirSync(waiting)) fs.renameSync(path.join(waiting, name), path.join(at, "kit", name));
      fs.rmSync(path.join(at, "kit", HIDDEN), { recursive: true });
      assert.equal(first(), "<title>Lanternfish One</title>");
      assert.equal(kit(at, ["press.md", "--out", "kit"]).status, 0);
    }
  },
);

test(
  "a run killed before its first move leaves its hidden folder alone, and the next run into that folder takes it away and says so",
  posix,
  async () => {
    const at = place("early");
    const run = start(at, ["press.md"]);
    await run.held();
    run.child.kill("SIGKILL");
    await run.ended;
    process.kill(run.pid(), "SIGKILL");
    const made = path.join(at, "easypresskit-lanternfish-one");
    assert.deepEqual(fs.readdirSync(made), [HIDDEN]);
    const next = kit(at, ["press.md"]);
    assert.match(
      next.stdout,
      /in easypresskit-lanternfish-one\nA run that was stopped on \d+ \w+ had left its files here in .*; they are gone now\.\n$/,
    );
    assert.equal(fs.existsSync(path.join(made, HIDDEN)), false);
  },
);
