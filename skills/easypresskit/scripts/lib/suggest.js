"use strict";

// How a run the kit suggests is written: the program as this one was started, and the
// parameters as JSON, so that no name of the user's ever stands in a command line. As
// easycaptionkit's report.js has it.

const fs = require("node:fs");
const path = require("node:path");
const { onPath } = require("./programs");
const { UNSHOWN } = require("./unseen");
const version = require("./version");

const KIT = "easypresskit";

// Text as a Markdown code span: fenced by one backtick more than the longest run of
// them in it, so a ` in a path does not end it, and copied whole, nothing of the
// sentence around it comes with it.
function code(text) {
  const longest = Math.max(0, ...(String(text).match(/`+/g) || []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const pad = /^`|`$/.test(text) ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

// A value as a shell takes it: as it is when it holds only plain letters, else in
// single quotes, inside which sh, bash and zsh expand nothing. Control characters go in
// $'...' as the bytes of their UTF-8, so the command stays on one line. On Windows the
// command is run by cmd, PowerShell or Git Bash, and a value goes in double quotes,
// which all three take, unless one of them would still read something inside them; then
// in single quotes, each doubled as PowerShell reads it.
function quote(value, platform = process.platform) {
  const text = String(value);
  if (platform === "win32") {
    if (/^[\w.:/-]+$/.test(text)) return text;
    if (/[$`"%\u201c\u201d\u201e]|\\\\|\\$/.test(text)) return `'${text.replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&")}'`;
    return `"${text}"`;
  }
  if (/^[\w./:@%+=,-]+$/.test(text)) return text;
  const bytes = (c) => [...Buffer.from(c, "utf8")].map((b) => `\\x${b.toString(16).padStart(2, "0")}`).join("");
  if (/[\u0000-\u001f\u007f-\u009f]/.test(text))
    return `$'${text.replace(/\\/g, "\\\\").replace(/['!\u0000-\u001f\u007f-\u009f]/g, bytes)}'`;
  return `'${text.replace(/'/g, "'\\''")}'`;
}

const real = (file) => {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return path.resolve(file);
  }
};

// The script from the folder the run was started in, with ./ or ../ before it, so that
// no name reads as an option; one on another drive of Windows stays whole.
function fromStart(file) {
  const start = process.cwd();
  const out = (rel) => rel === ".." || rel.startsWith(`..${path.sep}`);
  let rel = path.relative(start, path.resolve(file));
  if (out(rel)) rel = path.relative(real(start), real(file));
  return path.isAbsolute(rel) || out(rel) ? rel : `.${path.sep}${rel}`;
}

// npx with this version, so that a change is made by the version that made the
// kit, wherever it is made: npx goes on running a copy it fetched before unless a
// version is named, and @latest can be a later one.
const NPX = `npx ${KIT}@${version}`;

// The program a printed command starts with, as a person can start it on their own
// computer: the command npm install -g puts on PATH by its name; a project's own copy
// that npx or an npm script runs now with npx; any other copy under a node_modules
// folder, npx's own among them and the ones makersmcp starts by their whole paths, which
// no other computer has, with npx and this version; and a skill's folder or a checkout
// with node and its script. `script` is the file node runs.
function programOf(script = process.argv[1] || "", { pathTo = onPath, env = process.env } = {}) {
  if (!script) return NPX;
  const parts = (file) => String(file).split(/[\\/]/).filter(Boolean);
  const within = (name) => [script, real(script)].some((file) => parts(file).includes(name));
  if (within("_npx")) return NPX;
  const npmBin = (dir) => parts(dir).slice(-2).join("/") === "node_modules/.bin";
  const named = pathTo(KIT, { skip: npmBin });
  if (named && !npmBin(path.dirname(named)) && real(named) === real(script)) return KIT;
  if ((env.npm_command || env.npm_lifecycle_event) && npmBin(path.dirname(script))) return `npx ${KIT}`;
  if (within("node_modules")) return NPX;
  return `node ${quote(fromStart(script))}`;
}

// Parameters on one line. Every character JSON leaves as it is that would end a code
// span or act on what shows it, a backtick, a control character, a line separator and
// one no screen shows, is written as its \u escape, which JSON reads as that character.
const ESCAPED = new RegExp(String.raw`[\x60\p{Cc}\u{2028}\u{2029}${UNSHOWN}]`, "gu");
const paramsJson = (object) =>
  JSON.stringify(object).replace(ESCAPED, (ch) =>
    Array.from({ length: ch.length }, (_, i) => `\\u${ch.charCodeAt(i).toString(16).padStart(4, "0")}`).join(""),
  );

module.exports = { NPX, code, quote, programOf, paramsJson };
