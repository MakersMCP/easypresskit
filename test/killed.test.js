"use strict";

// A run that ends after any single move of its files: what lies on the disk then is never
// without the earlier kit, and the next run says where that is, or that all is done.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dir, WITHOUT_CHROME } = require("./helpers");
const { smallKit, make, everyFile, SMALL } = require("./whole");

const HIDDEN = ".easypresskit-work";
const EACH = path.join(__dirname, "fixtures", "each-move.js");
const skip = WITHOUT_CHROME || (process.platform === "win32" && "SIGKILL is of other systems");

test("after each single move the earlier kit is there whole, in its place or in the hidden folder", { skip, timeout: 120_000 }, () => {
  const at = smallKit("killed");
  const first = make(at);
  assert.equal(first.code, 0, first.err);
  const earlier = everyFile(first.kit);
  fs.writeFileSync(path.join(at, "press.md"), SMALL.replaceAll("89 euros", "95 euros"));
  const to = path.join(dir, "killed-moves");
  const second = make(at, {}, { load: EACH, env: { EACH_MOVE: first.kit, EACH_MOVE_TO: to } });
  assert.equal(second.code, 0, second.err);
  const now = everyFile(second.kit);
  assert.ok(!earlier["press/index.html"].equals(now["press/index.html"]));

  const stops = fs.readdirSync(to).map(Number).sort((a, b) => a - b);
  // Five names of the earlier kit go aside, five come in.
  assert.equal(stops.length, 10);
  for (const stop of stops) {
    const files = everyFile(path.join(to, String(stop)));
    const kept = (name) => files[`${HIDDEN}/earlier/${name}`] || files[name];
    for (const [name, bytes] of Object.entries(earlier)) assert.ok(kept(name) && kept(name).equals(bytes), `${name} after move ${stop}`);
    assert.equal(Boolean(files["presskit.json"]) && files["presskit.json"].equals(now["presskit.json"]), stop === stops.length);
  }

  // What the next run into such a folder says, by three of them: refused with the way back,
  // or, once the last file was in place, the rest taken away.
  for (const stop of [1, 7]) {
    fs.cpSync(path.join(to, String(stop)), path.join(at, `stop-${stop}`), { recursive: true });
    const next = make(at, { out: `stop-${stop}` });
    assert.equal(next.code, 2, next.out);
    assert.match(next.err, /holds an earlier press kit in pieces: a run that was stopped had set its files aside in /);
    assert.ok(next.err.includes(`stop-${stop}/${HIDDEN}/earlier`), next.err);
  }
});

test("a run killed itself leaves the same, and after the last move the next one takes the rest away", { skip, timeout: 120_000 }, () => {
  const at = smallKit("killed-itself");
  const env = { EACH_MOVE: path.join(at, "kit"), EACH_MOVE_TO: path.join(dir, "killed-itself-moves"), EACH_MOVE_KILL: "5" };
  // The first kit has no earlier one: its fifth move is the last.
  assert.equal(make(at, {}, { load: EACH, env }).signal, "SIGKILL");
  assert.ok(fs.existsSync(path.join(at, "kit", HIDDEN)));
  const next = make(at);
  assert.equal(next.code, 0, next.err);
  assert.match(next.out, /A run that was stopped on .* had left its files here in a hidden folder; they are gone now/);
  assert.equal(fs.existsSync(path.join(at, "kit", HIDDEN)), false);
});
