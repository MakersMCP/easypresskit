"use strict";

// Reading the files a run is given: press.md, a release, what other kits wrote, fonts,
// pictures and films. Each as a regular file, never through a link by its name and
// never waited at, never more of it than such a file can hold, in UTF-8 where it
// is text, and saying where a JSON file stops being JSON. Every refusal here is
// one of the call (faults.js), as another file has to be given or the file put
// right.

const crypto = require("node:crypto");
const fs = require("node:fs");
const { ofFile, keepGiven, changedGiven } = require("./given");
const { notFile } = require("./errors");
const { refusal } = require("./faults");
const { withoutKeys } = require("./keys");
const { why, cut } = require("./params");
const { shown } = require("./text");

// The name of a file or a folder as a message has it: on one line, with no
// character that hides, and no longer than a person reads.
const named = (file) => shown(cut(file, 200));

// What stands at a path, as lstatSync or statSync tells it, or null: nothing does below a
// file, nor on a share that Windows cannot reach, for which it answers UNKNOWN. A folder on
// the way that this user may not look into is told as that.
function lookOrNull(look, at) {
  try {
    return fs[look](at, { throwIfNoEntry: false }) || null;
  } catch (err) {
    if (err.code === "ENOTDIR" || err.code === "UNKNOWN") return null;
    if (err.code === "EACCES" || err.code === "EPERM") throw refusal(`Cannot look at ${named(withoutKeys(at))}: ${why(err)}`);
    throw err;
  }
}

const cannotRead = (file, words, code) => Object.assign(refusal(`Cannot read ${named(file)}: ${words}`), { code });

// A number of bytes in words: "64 KiB", "3.4 MiB".
function sizeText(bytes) {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  const [n, unit] = bytes < 1048576 ? [bytes / 1024, "KiB"] : [bytes / 1048576, "MiB"];
  return `${Math.round(n * 10) / 10} ${unit}`;
}

// What `read(fd, stat)` gives of a file, opened once it is told to be one. A
// link by the name is refused, as the kit was given that name and not the file it
// leads to, which can be any file of this computer where the link came with a
// project. `again` says that the run reads the file more than once: then a
// change of it up to the run's end is told too (given.js, changed()).
function opened(file, read, { again = false } = {}) {
  let stat;
  try {
    stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) throw cannotRead(file, "it is a link; give the file it leads to", "ELOOP");
    if (stat.isDirectory()) throw cannotRead(file, "it is a folder", "EISDIR");
    if (notFile(stat)) throw cannotRead(file, `it is ${notFile(stat)}, not a file`, "ENOTFILE");
    const other = keepGiven(file, { once: !again });
    if (other) throw cannotRead(file, other, "ECHANGED");
    const got = ofFile(file, read, { follow: false });
    if (got === null) throw cannotRead(file, "it is no file any more", "ENOTFILE");
    return got;
  } catch (err) {
    throw err.faults ? err : cannotRead(file, why(err), err.code);
  }
}

// The bytes of a file of at most `most`, `what` being what it is given as, as
// "a press.md". A file that grows while it is read is refused as one too large.
function readBytes(file, most, what, options) {
  return opened(
    file,
    (fd, { size }) => {
      const over = (words) => cannotRead(file, `it holds ${words}, and ${what} may hold ${sizeText(most)}`, "EFBIG");
      // One a little larger would be told as "4 MiB" of 4 MiB.
      if (size > most) throw over(sizeText(size) === sizeText(most) ? "more" : sizeText(size));
      const chunks = [];
      let total = 0;
      for (;;) {
        const chunk = Buffer.allocUnsafe(Math.max(1024, Math.min(1 << 20, size - total + 1)));
        const n = fs.readSync(fd, chunk, 0, chunk.length, null);
        if (n === 0) return Buffer.concat(chunks);
        total += n;
        if (total > most) throw over("more");
        chunks.push(chunk.subarray(0, n));
      }
    },
    options,
  );
}

// The first `count` bytes of a file, or all it has, and how many it holds: what
// tells a picture or a font by its content before the whole of it is read.
const readHead = (file, count, options) =>
  opened(
    file,
    (fd, { size }) => {
      const head = Buffer.alloc(Math.min(count, size));
      return { head: head.subarray(0, fs.readSync(fd, head, 0, head.length, 0)), size };
    },
    options,
  );

// A text file without its byte order mark. One that is not UTF-8 is refused and
// not read as something else, as each letter past ASCII would be another on the
// page.
function readText(file, most, what, options) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(readBytes(file, most, what, options));
  } catch (err) {
    throw err.faults ? err : cannotRead(file, "it is not UTF-8 text; save it as UTF-8", "ENOTUTF8");
  }
}

// How deep and how large a JSON file of a kit goes: brand.json, fonts.json and
// presskit.json nest six levels at most, and hold some thousand lists and objects.
const DEEPEST = 32;
const OPENED = 100_000;

// The value of a JSON file, its size and shape judged before JSON.parse makes
// anything of it. Its members are taken with Object.hasOwn alone, as the file can
// have any name in it.
function readJson(file, most, what, options) {
  const text = readText(file, most, what, options);
  if (jsonShape(text, { most: OPENED, deepest: DEEPEST }).over)
    throw cannotRead(file, `it holds more lists and objects than ${what} has`, "ESHAPE");
  try {
    return JSON.parse(text);
  } catch (err) {
    throw cannotRead(file, `it is not JSON${jsonProblem(err, text)}`, "ENOTJSON");
  }
}

// The SHA-256 of some bytes or a text, as presskit.json has it.
const digest = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

// Refuses a run one of whose files is no longer the one it was given, asked once
// the last of them is read: a picture exported once more to its name while the
// run worked. Only a file read with `again` is asked about.
function stillGiven() {
  const other = changedGiven();
  if (other) throw cannotRead(other.file, other.why, "ECHANGED");
}

// How many lists and objects a JSON text opens, and how deep they nest,
// found in one pass that steps over its strings and makes nothing of it,
// so that a text of millions of them, or of thousands opened one inside
// another, is told before JSON.parse makes them all, or badAt keeps a
// stack of them. The
// pass stops once either passes `most` or `deepest`. { opened, deepest,
// over }.
function jsonShape(text, { most = Infinity, deepest = Infinity } = {}) {
  let opened = 0;
  let depth = 0;
  let deep = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 0x22) {
      // To the quote that ends the string, one no backslash escapes.
      for (i++; i < text.length; i++) {
        const d = text.charCodeAt(i);
        if (d === 0x5c) i++;
        else if (d === 0x22) break;
      }
    } else if (c === 0x7b || c === 0x5b) {
      opened++;
      if (++depth > deep) deep = depth;
      if (opened > most || deep > deepest) return { opened, deepest: deep, over: true };
    } else if ((c === 0x7d || c === 0x5d) && depth > 0) depth--;
  }
  return { opened, deepest: deep, over: false };
}

// Where JSON text stops being JSON: the position of the first character
// a JSON reader cannot take there, or the end of the text when it stops
// short. -1 when it is all JSON. Walked with a stack rather than by
// recursion, so a deep nesting cannot overflow.
function badAt(text) {
  let i = 0;
  const n = text.length;
  const skip = () => {
    while (i < n && (text[i] === " " || text[i] === "\t" || text[i] === "\n" || text[i] === "\r")) i++;
  };
  // A string from its opening quote; false at the character that breaks it.
  const string = () => {
    i++;
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 0x22) {
        i++;
        return true;
      }
      if (c < 0x20) return false;
      if (c === 0x5c) {
        const e = text[i + 1];
        if (e === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
            i += 2;
            while (i < n && /[0-9a-fA-F]/.test(text[i])) i++;
            return false;
          }
          i += 6;
        } else if (e !== undefined && '"\\/bfnrt'.includes(e)) i += 2;
        else {
          i++;
          return false;
        }
      } else i++;
    }
    return false;
  };
  const value = () => {
    const c = text[i];
    if (c === '"') return string();
    for (const word of ["true", "false", "null"]) {
      if (c !== word[0]) continue;
      for (const letter of word) {
        if (text[i] !== letter) return false;
        i++;
      }
      return true;
    }
    const m = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(i, i + 400));
    if (!m) return false;
    // A number cut short, like 1. or -, breaks where it stops.
    i += m[0].length;
    return !/^[.eE\d]/.test(text[i] || "");
  };
  const stack = [];
  for (;;) {
    skip();
    if (i >= n) return n;
    if (text[i] === "{" || text[i] === "[") {
      stack.push(text[i]);
      i++;
      skip();
      if (text[i] === (stack[stack.length - 1] === "{" ? "}" : "]")) {
        stack.pop();
        i++;
      } else {
        if (stack[stack.length - 1] === "{") {
          if (text[i] !== '"') return i < n ? i : n;
          if (!string()) return Math.min(i, n);
          skip();
          if (text[i] !== ":") return i < n ? i : n;
          i++;
        }
        continue;
      }
    } else if (!value()) return Math.min(i, n);
    // After a value: a comma and the next one, the end of what holds it, or
    // the end of the text.
    for (;;) {
      skip();
      if (!stack.length) return i < n ? i : -1;
      const open = stack[stack.length - 1];
      if (text[i] === ",") {
        i++;
        if (open === "{") {
          skip();
          if (text[i] !== '"') return i < n ? i : n;
          if (!string()) return Math.min(i, n);
          skip();
          if (text[i] !== ":") return i < n ? i : n;
          i++;
        }
        break;
      }
      if (text[i] === (open === "{" ? "}" : "]")) {
        stack.pop();
        i++;
        continue;
      }
      return i < n ? i : n;
    }
  }
}

// "at line 7, column 17: Expected ',' or '}' after property value", from
// JSON.parse's error and the text it read. Where the error gives no
// position, as for a word typed without quotes, it is found in the text.
// What the error quotes of the text is left out: it can hold a line break
// or any other character the file has.
function jsonProblem(err, text) {
  const message = String((err && err.message) || err);
  const m = /^(.*?(?: after JSON)?)(?: in JSON)? at position (\d+)/.exec(message);
  const at = m ? Number(m[2]) : badAt(text);
  const why = (m ? m[1] : message.replace(/, (?:\.\.\.)?".*$/s, "").replace(/^(Unexpected end of JSON input).*$/s, "$1")).replace(
    /[\u0000-\u001f\u007f]+/g,
    " ",
  );
  if (at < 0) return `: ${why}`;
  const before = text.slice(0, at);
  const line = before.split("\n").length;
  const column = Array.from(before.slice(before.lastIndexOf("\n") + 1)).length + 1;
  return ` at line ${line}, column ${column}: ${why}`;
}

module.exports = { named, lookOrNull, readBytes, readHead, readText, readJson, digest, stillGiven, sizeText, jsonShape };
