"use strict";

// lib/files.js: the files a run is given, read by their names and refused in words.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { dir } = require("./helpers");
const {
  readBytes,
  readHead,
  readText,
  readJson,
  digest,
  stillGiven,
  sizeText,
  jsonShape,
} = require("../skills/easypresskit/scripts/lib/files");

const at = (name) => path.join(dir, name);
const write = (name, content) => {
  fs.writeFileSync(at(name), content);
  return at(name);
};
const refused = (run) => {
  let said;
  assert.throws(run, (err) => {
    assert.equal(err.name, "Faults", err.stack);
    said = err;
    return true;
  });
  return said;
};

test("a text is read as UTF-8 with its byte order mark taken off, and one of another kind is refused", () => {
  assert.equal(readText(write("a.md", "\ufeff# Çay"), 100, "a text"), "# Çay");
  assert.match(refused(() => readText(write("latin.md", Buffer.from("Caf\xe9", "latin1")), 100, "a text")).message, /UTF-8/);
});

test(
  "a file past its bound, a folder, a link, a named pipe and one that is not there are each refused in " +
    "words, with the system's code, and none is waited for",
  { timeout: 30000 },
  () => {
    const file = write("ten", "0123456789");
    assert.equal(readBytes(file, 10, "a text").length, 10);
    assert.match(
      refused(() => readBytes(file, 9, "a text")).message,
      /^Cannot read .*ten: it holds 10 bytes, and a text may hold 9 bytes$/,
    );
    assert.equal(refused(() => readBytes(dir, 9, "a text")).code, "EISDIR");
    const none = refused(() => readBytes(at("none"), 9, "a text"));
    assert.deepEqual([none.code, none.message], ["ENOENT", `Cannot read ${at("none")}: no such file`]);
    if (process.platform === "win32") return;
    fs.symlinkSync(file, at("link"));
    assert.match(refused(() => readBytes(at("link"), 100, "a text")).message, /it is a link; give the file it leads to$/);
    assert.equal(spawnSync("mkfifo", [at("pipe")]).status, 0);
    assert.match(refused(() => readHead(at("pipe"), 4)).message, /it is a named pipe, not a file$/);
  },
);

test("the head of a file is read without the rest, with the size of all of it", () => {
  const { head, size } = readHead(write("head", "wOF2 and more"), 4);
  assert.deepEqual([head.toString(), size], ["wOF2", 13]);
  assert.equal(readHead(write("short", "ab"), 4).head.toString(), "ab");
});

test("JSON is refused in words where it is none, told where, with nothing of what it holds", () => {
  assert.deepEqual(readJson(write("a.json", '{"a": [1]}'), 100, "a brand"), { a: [1] });
  const wrong = refused(() => readJson(write("b.json", '{\n  "secret": word\n}'), 100, "a brand")).message;
  assert.match(wrong, /^Cannot read .*b\.json: /);
  assert.match(wrong, /line 2/);
  assert.doesNotMatch(wrong, /secret|word/);
  assert.equal(typeof jsonShape('{"a": [1]}'), "object");
});

test("a file read more than once has to stay as it was to the end of the run", () => {
  const file = write("again.png", "one");
  readBytes(file, 100, "a picture", { again: true });
  stillGiven();
  fs.writeFileSync(file, "another");
  assert.throws(() => stillGiven(), /again\.png/);
});

test("sizes are written for people, and a digest is the SHA-256 of the bytes", () => {
  assert.deepEqual([9, 65536, 1572864].map(sizeText), ["9 bytes", "64 KiB", "1.5 MiB"]);
  assert.equal(digest(Buffer.from("abc")), crypto.createHash("sha256").update("abc").digest("hex"));
});
