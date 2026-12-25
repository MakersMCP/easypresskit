"use strict";

// The folder a run writes: a kit's or a check's. It is one that is not there yet, an
// empty one, or what an earlier run of the same kind made, which is replaced once the
// new one is whole. earlier.js tells what an earlier run made from what is somebody's
// own; everything else is refused before any work, and the refusal names the next free
// folder beside it.
//
// All a run makes goes into a hidden folder in it first, `.easypresskit-work`, which
// nobody else may write in, and moves out of it once everything is there, presskit.json
// or check.json last. Where an earlier kit is replaced, its files move into the hidden
// folder right before, and what is to be moved is written down there before the first
// move. The folder's one name is also the lock: of two runs into one folder the second
// finds it there. A run that fails or is stopped takes away what it made, and puts an
// earlier kit back. Of a run that was killed, the next one into the folder takes away
// what that run alone had made and says so; a file of an earlier kit in it is never
// taken away: that is refused, with where it waits. Each folder is held by what it is
// and not by its name (running.js), after easycaptionkit's caption.js and
// easybrandkit's run.js.

const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ofFile, homeOf, forgetGiven } = require("./given");
const { stillGiven, digest, named } = require("./files");
const { refusal } = require("./faults");
const { holdWay } = require("./links");
const { WORK_NAME, NAME_MOST } = require("./paths");
const { why } = require("./params");
const { KINDS, contents, byComputer, readRecord } = require("./earlier");
const { stopAll, inside, isFolder, hold, letGo, lostOn, lostWords, wayTo, byNames } = require("./running");
const { makeFolderIn, makeOwnFolder, writeFileIn, readFileIn, rename, removeHeld } = require("./running");
const { terminal, toJson, shown, list } = require("./text");
const { dayWords } = require("./days");

// The folders a kit has in it, those inside another after it. A run makes one as its
// first file goes in, and nothing else ever makes a folder there. A check has none.
const WEB = ["press", "embargoed"];
const FOLDERS = WEB.flatMap((web) => ["", "/fonts", "/film", "/logos", "/pictures", "/pictures/web"].map((name) => web + name));

// ─── which folder ─────────────────────────────────────────────────────────

// The name itself and no link followed, or null; below a file nothing is there.
function lookAt(at) {
  try {
    return fs.lstatSync(at, { throwIfNoEntry: false }) || null;
  } catch (err) {
    if (err.code === "ENOTDIR") return null;
    throw err;
  }
}
const exists = (at) => lookAt(at) !== null;

// The next free folder beside `given`, named as `given` names it: kit-2 for kit, and
// kit-3 for kit-2 where that is one of a row that kit begins, so that ios-18 gets
// ios-18-2. A name for the folder a run works in, as ".", is none to put a number
// behind, so one inside it is named.
function nextFree(given, free = (at) => !exists(at)) {
  const last = path.basename(given);
  if (["", ".", ".."].includes(last)) {
    const inner = path.join(given, "easypresskit-press");
    return free(path.resolve(inner)) ? inner : nextFree(inner, free);
  }
  const row = /^(.+)-(\d{1,3})$/.exec(last);
  const at = (name) => path.join(path.dirname(given), name);
  const inRow = row && Number(row[2]) >= 2 && exists(path.resolve(at(row[1])));
  const [stem, from] = inRow ? [row[1], Number(row[2]) + 1] : [last, 2];
  // A name as long as a disk takes has no room for a number.
  let short = stem;
  while (Buffer.byteLength(short) > NAME_MOST - "-999".length) short = Array.from(short).slice(0, -1).join("");
  for (let n = from; ; n++) if (free(path.resolve(at(`${short}-${n}`)))) return at(`${short}-${n}`);
}

const insteadOf = (given) => `give a folder that is not there yet, such as ${named(nextFree(given))}`;

const wayOut = (given, files) => holdWay(given, { kit: "easypresskit", files, shown: named, homeOf });
function sure(plan, made = true) {
  const words = plan.way.wrong({ made });
  if (words) throw refusal(`Cannot write to ${named(plan.given)}: ${words}`);
}

// Whether the folder `given`, or the one it would be made in, can be written in, as
// far as a look tells it before any work.
function mayWrite(plan) {
  const cannot = (words) => refusal(`Cannot write to ${named(plan.given)}: ${words}`);
  let at = plan.dir;
  while (!fs.existsSync(at)) {
    const link = lookAt(at);
    if (link && link.isSymbolicLink()) throw cannot(`${named(at)} is a link to ${named(fs.readlinkSync(at))}, which is not there`);
    if (path.dirname(at) === at) throw cannot("the drive or share is not there");
    at = path.dirname(at);
  }
  try {
    if (!fs.statSync(at).isDirectory()) throw cannot(at === plan.dir ? "it is a file" : `${named(at)} is a file, not a folder`);
    fs.accessSync(at, fs.constants.W_OK);
  } catch (err) {
    throw err.faults ? err : cannot(why(err));
  }
}

const busy = (plan) =>
  refusal(`Another easypresskit run is writing to ${named(plan.given)}: wait for it to end, or ${insteadOf(plan.given)}`);

// Judges the folder `out` names, before any work, and gives the plan begin() takes:
//
//   dir, given   the folder as a whole path, and as the user or the kit named it
//   kind         "kit" or "check"
//   earlier      { names, record } of the earlier run of ours that is replaced, `names`
//                being what stands in the folder itself and `record` its presskit.json
//                or check.json; null where the folder is new or empty
//   passed       [{ given, record }]: the kits of ours a default name went past
//
// Every way the folder cannot be used is a refusal of the call. `files` are the paths of
// what the run was given, by which links.js tells a link that leads out of them, and
// `embargo` says that the call has one: no press/ that may be online is replaced then.
function choose(given, { kind = "kit", files = [], embargo = false } = {}) {
  const plan = { dir: path.resolve(given), given, way: wayOut(given, files), kind, files, embargo, named: true, earlier: null, passed: [] };
  sure(plan, false);
  mayWrite(plan);
  if (fs.existsSync(plan.dir)) look(plan);
  return plan;
}

// The folder a run makes where none is given: `name`, or the first of -2 and on that is
// free. One that holds nothing but the rest of a killed run is free. It is only taken as
// begin() makes it, as another run can come first.
function byDefault(name, { kind = "kit", files = [], embargo = false } = {}) {
  const passed = [];
  const free = (at) => {
    if (!exists(at) || onlyRest(at)) return true;
    const record = kind === "kit" && isFolder(at) ? readRecord(at, KINDS.kit) : null;
    if (record) passed.push({ given: path.relative(process.cwd(), at) || at, record });
    return false;
  };
  const given = free(path.resolve(name)) ? name : nextFree(name, free);
  const plan = {
    dir: path.resolve(given), given, way: wayOut(given, files), kind, files, embargo, named: false, name, earlier: null, passed,
  };
  sure(plan, false);
  mayWrite(plan);
  return plan;
}

// ─── the hidden folder ────────────────────────────────────────────────────

const inNew = (hidden) => ["new", ...FOLDERS.map((name) => path.join("new", ...name.split("/")))].map((name) => path.join(hidden, name));
const markOf = (hidden) => path.join(hidden, "owner.json");
const movesOf = (hidden) => path.join(hidden, "moves.json");
const asideOf = (hidden) => path.join(hidden, "aside");
const earlierOf = (hidden) => path.join(hidden, "earlier");
const DAY = 24 * 3600 * 1000;
// How long a hidden folder without its mark may be one that a run just made.
const FRESH = 5000;

// The folders under one, itself first, as far as a kit nests; no link is followed.
function foldersUnder(base, depth = 6) {
  if (!isFolder(base)) return [];
  const below = depth ? fs.readdirSync(inside(base), { withFileTypes: true }).filter((entry) => entry.isDirectory()) : [];
  return [base, ...below.flatMap((entry) => foldersUnder(path.join(base, entry.name), depth - 1))];
}

// Takes a hidden folder away with what a run put there: what it made, what it kept
// aside and, once that is replaced, the earlier kit. Deepest first, as a folder goes
// once what is in it is gone. What no run made stays, and the folder with it.
function removeWork(hidden) {
  const kept = [asideOf(hidden), earlierOf(hidden)].flatMap((base) => foldersUnder(base));
  for (const folder of kept) hold(folder);
  try {
    removeHeld(hidden, [...inNew(hidden).reverse(), ...kept.reverse()], markOf(hidden));
  } finally {
    kept.forEach(letGo);
  }
}

// What a file of a hidden folder holds as JSON, or null: read only as a file of its own
// of the few bytes a run writes there. A folder that came from someone else can
// hold a link or a named pipe by that name.
const MOST_NOTE = 16_384;
function noteOf(file) {
  const read = (fd, stat) => {
    if (stat.size > MOST_NOTE) return null;
    const bytes = Buffer.alloc(MOST_NOTE);
    return JSON.parse(bytes.toString("utf8", 0, fs.readSync(fd, bytes, 0, bytes.length, 0)));
  };
  try {
    return ofFile(file, read, { follow: false });
  } catch {
    return null;
  }
}
function ownerOf(hidden) {
  const owner = noteOf(markOf(hidden));
  return owner && Number.isInteger(owner.pid) && typeof owner.host === "string" && typeof owner.started === "string" ? owner : null;
}

// Whether a process has ended and only its number is left, as nobody took it up: the
// first process of many a container never does, so a run killed there answers for good.
function onlyNumber(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, "latin1");
    return "ZX".includes(stat[stat.lastIndexOf(")") + 2]);
  } catch {
    return false;
  }
}

// Whether the run that owns a hidden folder is still going: its process is alive on
// this computer. A run on another one, or in another container, cannot be asked, so
// its folder counts as live for a day.
function isLive(owner) {
  if (!(Date.now() - Date.parse(owner.started) < DAY)) return false;
  if (owner.host !== os.hostname()) return true;
  try {
    process.kill(owner.pid, 0);
    return !onlyNumber(owner.pid);
  } catch (err) {
    return err.code === "EPERM";
  }
}

// What stands at the hidden folder's name: "none", "live", "dead", or "strange" for
// what no run made: a file, a link, or a folder with something in it and no mark.
// `held` is one asked about by the descriptor it is held by, which is a link itself.
function stateOf(hidden, { held = false } = {}) {
  const stat = held ? fs.statSync(hidden) : lookAt(hidden);
  if (!stat) return "none";
  if (!stat.isDirectory()) return "strange";
  const owner = ownerOf(hidden);
  if (owner) return isLive(owner) ? "live" : "dead";
  try {
    if (fs.readdirSync(hidden).length) return "strange";
  } catch {
    // Another user's, shut to this one, as a run going on has it.
    return Date.now() - stat.mtimeMs < DAY ? "live" : "strange";
  }
  return Date.now() - stat.mtimeMs < FRESH ? "live" : "dead";
}

const holdsAnything = (folder) => {
  try {
    return fs.readdirSync(folder).length > 0;
  } catch {
    return exists(folder);
  }
};

// Whether a folder holds nothing but the rest of a killed run, and no file of an
// earlier kit in it.
function onlyRest(at) {
  try {
    const names = fs.readdirSync(at, { withFileTypes: true }).filter((entry) => entry.name !== WORK_NAME && !byComputer(entry));
    const hidden = path.join(at, WORK_NAME);
    return !names.length && stateOf(hidden) === "dead" && !holdsAnything(earlierOf(hidden));
  } catch {
    return false;
  }
}

// The refusal of a folder in which a killed run left an earlier kit in pieces: where its
// files wait and which of that run's own stand in their place, as it wrote them down
// before its first move.
function inPieces(plan) {
  const hidden = path.join(plan.dir, WORK_NAME);
  const moves = noteOf(movesOf(hidden));
  const known = KINDS[plan.kind];
  const brought = [moves && moves.new]
    .flat()
    .filter((name) => typeof name === "string" && known.top.test(name))
    .filter((name) => exists(path.join(plan.dir, name)) && !exists(path.join(hidden, "new", name)));
  const out = brought.length ? `move ${list(brought.map(named))} out of it, which that run brought in, ` : "";
  return refusal(
    `${named(plan.given)} holds ${known.an} in pieces: a run that was stopped had set its files aside in ` +
      `${named(path.join(plan.given, WORK_NAME, "earlier"))}. ${out ? `First ${out}then move` : "Move"} those files back into ` +
      `${named(plan.given)}, remove ${WORK_NAME} and run again, or ${insteadOf(plan.given)}`,
  );
}

// Looks at the folder as it is: refuses one in which another run works, one that holds
// what is not ours and one an embargo has to keep away from, and tells what an earlier
// run made there. Gives the state of the hidden folder.
function look(plan) {
  const hidden = path.join(plan.dir, WORK_NAME);
  const state = stateOf(hidden);
  if (state === "live") throw busy(plan);
  let found;
  try {
    found = contents(plan.dir, plan.kind, { skip: WORK_NAME });
  } catch (err) {
    throw refusal(`Cannot write to ${named(plan.given)}: ${why(err)}`);
  }
  if (state === "dead" && holdsAnything(earlierOf(hidden)) && !found.whole) throw inPieces(plan);
  if (state === "strange") found = { foreign: WORK_NAME };
  if (found.foreign) throw refusal(`${named(plan.given)} holds ${wordsOf(found, plan)}`);
  if (found.changed) {
    throw refusal(
      `${named(path.join(plan.given, found.changed))} was changed by hand since that ${plan.kind} was made, ` +
        `and a run would undo that: ${insteadOf(plan.given)}`,
    );
  }
  const online = plan.embargo && found.names.find((name) => name === "press" || name === "press-page.zip");
  if (online) {
    throw refusal(
      `${named(plan.given)} holds ${online}${online === "press" ? "/" : ""}, which may be online, and this call has an embargo: ` +
        `give a folder of its own, such as ${named(nextFree(plan.given))}`,
    );
  }
  plan.earlier = found.names.length ? { names: found.names, record: found.record } : null;
  return state;
}

function wordsOf({ foreign, other }, plan) {
  if (other) return `${KINDS[other].an}, and ${KINDS[plan.kind].another} goes into a folder of its own: ${insteadOf(plan.given)}`;
  return `${named(foreign)}, which easypresskit did not write, and nothing of yours is replaced: ${insteadOf(plan.given)}`;
}

// Removes what a killed run left, and gives the words that say so. The hidden folder is
// held as it is looked at once more, so that none a run just made in its place goes.
function clear(plan) {
  const hidden = path.join(plan.dir, WORK_NAME);
  const folders = [hidden];
  hold(hidden);
  try {
    if (stateOf(inside(hidden), { held: true }) !== "dead") throw busy(plan);
    const owner = ownerOf(inside(hidden));
    const secret = isFolder(path.join(inside(hidden), "new", "embargoed"));
    for (const folder of inNew(hidden)) {
      if (!isFolder(folder)) continue;
      hold(folder);
      folders.push(folder);
    }
    removeWork(hidden);
    // What no run made in it stays, and the folder with it.
    if (lookAt(hidden)) throw new Error(`it holds ${fs.readdirSync(hidden).map(named)[0]}`);
    if (!owner) return "";
    const day = dayWords(new Date(owner.started).toISOString().slice(0, 10)).replace(/ \d{4}$/, "");
    const what = secret ? "a kit under embargo here in a hidden folder; it is" : "its files here in a hidden folder; they are";
    return `A run that was stopped on ${day} had left ${what} gone now.`;
  } catch (err) {
    if (err.faults) throw err;
    throw refusal(
      `Cannot write to ${named(plan.given)}: a stopped run left ${WORK_NAME} there, and it could not be removed ` +
        `(${byNames(why(err))}); remove it, or ${insteadOf(plan.given)}`,
    );
  } finally {
    folders.forEach(letGo);
  }
}

// ─── a run ────────────────────────────────────────────────────────────────

// The runs of this process that began and have not ended, how the last one that
// began is named, and whether a signal has stopped them.
const going = new Set();
const last = { given: null, done: false };
let stopping = false;
let asJson = false;

// Makes the folder of a plan where it is not there. The first folder missing is
// made by a plain mkdir, as a recursive one goes round without end in a place that
// answers ENOENT for every new folder, such as /proc (kit lessons 3.32). Returns the
// first folder made, or null; for a folder of the kit's own naming null means that
// another run came first.
function makeFolders(plan) {
  const missing = [];
  for (let at = plan.dir; !fs.existsSync(at) && path.dirname(at) !== at; at = path.dirname(at)) missing.unshift(at);
  let made = null;
  for (const at of missing) {
    try {
      fs.mkdirSync(at);
      made = made || at;
    } catch (err) {
      if (err.code === "EEXIST") continue;
      if (made) removeMade({ ...plan, made });
      throw err;
    }
  }
  return made;
}

// The folders a run made go, deepest first, as long as they are empty: what is in
// them otherwise is not this run's.
function removeMade({ dir, made, way }) {
  for (let at = dir; !way.wrong({ made: false }); at = path.dirname(at)) {
    try {
      fs.rmdirSync(at);
    } catch (err) {
      if (err.code !== "ENOENT") return;
    }
    if (at === made || path.dirname(at) === at) return;
  }
}

// Begins a run in the folder choose() or byDefault() gave: the folder is made where
// it is not there, and the hidden one in it. The run it returns is what all of its
// files go through. A name is "press/pictures/a.jpg", or "aside/a.jpg" for a file the
// run needs on its way alone, which never leaves the hidden folder:
//
//   dir, given, earlier, passed   as the plan has them
//   said          what is to be told of a killed run whose rest was taken away, or ""
//   write(name, bytes)   writes a file and returns { file, bytes, sha256 }
//   open(name)    the same for a file that comes in pieces: { write(piece), end() },
//                 end() returning what write() of the run does
//   read(name)    the bytes of a file written so far
//   readPart(name, from, to)   some of them, for a film and for the ZIP
//   placeOf(name)      where one lies now, for a film, which is read back from the disk
//   setAside(folder)   "press", taken out of what the run hands over, once it is packed
//                 as one file; its files are then read by "aside/press/..."
//   files()       every file written so far that is handed over, as write() returned
//                 it, in order
//
// Ended by finish() or, after an error, by fail().
function begin(plan) {
  watchExit();
  let at = plan;
  for (;;) {
    sure(at, false);
    const run = { ...at, made: null, hidden: "", work: "", written: [], said: "" };
    const rest = !at.named && exists(at.dir) && onlyRest(at.dir);
    try {
      run.made = makeFolders(at);
    } catch (err) {
      throw refusal(`Cannot write to ${named(at.given)}: ${why(err)}`);
    }
    if (!at.named && !run.made && !rest) {
      at = byDefault(at.name, at);
      continue;
    }
    start(run);
    return run;
  }
}

function start(run) {
  try {
    hold(run.dir);
    sure(run);
    const hidden = path.join(run.dir, WORK_NAME);
    if (look(run) === "dead") run.said = clear(run);
    sure(run);
    try {
      makeOwnFolder(hidden);
    } catch (err) {
      throw err.code === "EEXIST" ? busy(run) : err;
    }
    run.hidden = hidden;
    const owner = { pid: process.pid, host: os.hostname(), started: new Date().toISOString() };
    writeFileIn(markOf(hidden), `${JSON.stringify(owner)}\n`, 0o644);
    // What nobody may change before it goes to the out folder, whatever access that
    // gives it.
    run.work = path.join(hidden, "new");
    makeOwnFolder(run.work, 0o700);
    makeOwnFolder(asideOf(hidden), 0o700);
  } catch (err) {
    throw failed(run, err);
  }
  Object.assign(run, {
    write: (name, bytes) => write(run, name, bytes),
    open: (name) => open(run, name),
    read: (name) => readFileIn(fileOf(run, name)),
    readPart: (name, from, to) => readPart(fileOf(run, name), from, to),
    placeOf: (name) => fileOf(run, name),
    setAside: (folder) => setAside(run, folder),
    files: () => run.written.filter(({ file }) => !file.startsWith("aside/")).map((file) => ({ ...file })),
  });
  going.add(run);
  Object.assign(last, { given: run.given, done: false });
}

const fileOf = (run, name) =>
  name.startsWith("aside/") ? path.join(run.hidden, ...name.split("/")) : path.join(run.work, ...name.split("/"));

// The path of a file of the run's, its folder made where it is the first in it. A
// name is the kit's own words and numbers, so one that leads anywhere else is a fault
// of the kit.
function placeOf(run, name) {
  const at = name.lastIndexOf("/");
  const folder = name.slice(0, Math.max(at, 0));
  const file = name.slice(at + 1);
  const known = !folder || folder === "aside" || (run.kind === "kit" && FOLDERS.includes(folder));
  if (!known || !file || file === ".." || file === "." || file.length > NAME_MOST || /[\\/\0]/.test(file))
    throw new Error(`easypresskit does not write a file named ${named(name)}`);
  if (folder === "aside") return fileOf(run, name);
  let dir = run.work;
  for (const part of folder ? folder.split("/") : []) {
    dir = path.join(dir, part);
    if (!isFolder(dir)) makeFolderIn(dir);
  }
  return path.join(dir, file);
}

function write(run, name, content) {
  const bytes = Buffer.from(content);
  writeFileIn(placeOf(run, name), bytes);
  const entry = { file: name, bytes: bytes.length, sha256: digest(bytes) };
  run.written.push(entry);
  return { ...entry };
}

function open(run, name) {
  const fd = fs.openSync(wayTo(placeOf(run, name)), "wx", 0o666);
  const sum = createHash("sha256");
  let bytes = 0;
  run.pieces = [...(run.pieces || []), fd];
  return {
    write(piece) {
      for (let at = 0; at < piece.length; ) at += fs.writeSync(fd, piece, at, piece.length - at);
      sum.update(piece);
      bytes += piece.length;
    },
    end() {
      closePiece(run, fd);
      const entry = { file: name, bytes, sha256: sum.digest("hex") };
      run.written.push(entry);
      return { ...entry };
    },
  };
}
function closePiece(run, fd) {
  if (!(run.pieces || []).includes(fd)) return;
  run.pieces = run.pieces.filter((each) => each !== fd);
  fs.closeSync(fd);
}

function readPart(at, from, to) {
  const { O_RDONLY, O_NOFOLLOW = 0 } = fs.constants;
  const fd = fs.openSync(wayTo(at), O_RDONLY | O_NOFOLLOW);
  try {
    const bytes = Buffer.alloc(Math.max(0, Math.min(to, fs.fstatSync(fd).size) - from));
    let done = 0;
    while (done < bytes.length) {
      const n = fs.readSync(fd, bytes, done, bytes.length - done, from + done);
      if (!n) break;
      done += n;
    }
    return bytes.subarray(0, done);
  } finally {
    fs.closeSync(fd);
  }
}

// Folders that are held inside one that moves are let go of first, as they are then no
// longer where the run knows them.
function letGoInside(run, folder) {
  const below = path.join(run.work, folder) + path.sep;
  for (const each of inNew(run.hidden).reverse()) if (each.startsWith(below)) letGo(each);
}

function setAside(run, folder) {
  letGoInside(run, folder);
  rename(path.join(run.work, folder), path.join(asideOf(run.hidden), folder));
  letGo(path.join(asideOf(run.hidden), folder));
  run.written = run.written.map((one) => (one.file.startsWith(`${folder}/`) ? { ...one, file: `aside/${one.file}` } : one));
}

// ─── its end ──────────────────────────────────────────────────────────────

// Moves the finished files into the folder, presskit.json or check.json last, so that a
// folder with one in it is whole; before that an earlier kit's files into the hidden
// folder. What is to be moved is written down before the first move. Where something
// came into the folder meanwhile, or one of the files the run was given changed, nothing
// is moved. A move that fails is undone, and those before it.
function finish(run) {
  const { record } = KINDS[run.kind];
  try {
    sure(run);
    stillGiven();
    sameAsBefore(run);
  } catch (err) {
    // No fault of the call: it happened while the run worked.
    throw new Error(err.message);
  }
  const inOrder = (names) => [...names].sort((a, b) => (a === record) - (b === record) || (a < b ? -1 : 1));
  for (const folder of inNew(run.hidden).slice(1).reverse()) letGo(folder);
  const names = inOrder(fs.readdirSync(inside(run.work)));
  const old = inOrder(run.earlier ? run.earlier.names : []);
  const place = (name) => path.join(run.dir, name);
  const moves = [
    ...old.map((name) => [place(name), path.join(earlierOf(run.hidden), name)]),
    ...names.map((name) => [path.join(run.work, name), place(name)]),
  ];
  const done = [];
  try {
    writeFileIn(movesOf(run.hidden), `${JSON.stringify({ earlier: old, new: names })}\n`, 0o644);
    if (old.length) makeOwnFolder(earlierOf(run.hidden), 0o700);
    for (const [from, to] of moves) {
      sure(run);
      if (exists(wayTo(to))) throw new Error(`${named(path.basename(to))} came into the folder meanwhile`);
      rename(from, to);
      done.push([from, to]);
    }
  } catch (err) {
    throw notMoved(run, err, done);
  }
  if (last.given === run.given) last.done = true;
  try {
    removeWork(run.hidden);
  } catch {
    // The files are in place; a hidden folder with what was replaced is all that stays,
    // and the next run into the folder takes it away.
  }
  release(run);
}

// Refuses to go on where the folder is no longer as it was looked at before the work.
function sameAsBefore(run) {
  const before = run.earlier ? run.earlier.names : [];
  const now = contents(inside(run.dir), run.kind, { skip: WORK_NAME });
  const not = (names) => (name) => !names.includes(name);
  const came = now.foreign || now.changed || now.names.find(not(before)) || before.find(not(now.names));
  if (!came) return;
  throw new Error(
    `${named(came)} in ${named(run.given)} changed while the run worked, so none of its files went in: ` +
      `look at that folder, and run it again or with another "out"`,
  );
}

function notMoved(run, err, done) {
  const stay = [];
  for (const [from, to] of done.reverse()) {
    try {
      rename(to, from);
    } catch {
      stay.push(to);
    }
  }
  // Held once more, so that they go with the hidden folder.
  for (const folder of inNew(run.hidden).slice(1)) if (isFolder(folder)) hold(folder);
  const reason = fullWords(err) ? why(err) : byNames(err.message);
  // Where some of the earlier kit could not go back, the hidden folder stays with it.
  run.keep = stay.some((at) => at.startsWith(run.hidden));
  const names = stay.map((at) => named(path.relative(run.dir, at))).join(", ");
  const left = names ? `${names} could not be moved back` : "The folder is as it was";
  return new Error(`Could not move the files into ${named(run.given)}: ${reason}. ${left}`);
}

function release(run) {
  going.delete(run);
  for (const fd of run.pieces || []) closePiece(run, fd);
  [...inNew(run.hidden).reverse(), asideOf(run.hidden), earlierOf(run.hidden), run.hidden, run.dir].forEach(letGo);
  forgetGiven();
}

// Ends a run that did not end well: its hidden folder and the folders it made go.
// Gives what a message adds of a folder it worked in that is no longer there under
// its name, or "".
function abandon(run) {
  const lost = lostOn(run.work || run.hidden || run.dir);
  const gone = lostOn(run.dir);
  for (const fd of run.pieces || []) closePiece(run, fd);
  if (run.hidden && !run.keep && !holdsAnything(earlierOf(run.hidden))) {
    try {
      removeWork(run.hidden);
    } catch {
      // Gone with the next run into this folder.
    }
  }
  release(run);
  if (run.made && !gone) removeMade(run);
  return lost ? lostWords(lost) : "";
}
const also = (words) => (words ? `. ${words[0].toUpperCase()}${words.slice(1)}` : "");

// What the system's error says of a disk with no room, by its code, or "". Node has no
// name for a used up quota on some systems, only its number, 122.
const FULL = {
  ENOSPC: "No space is left on the disk of", EDQUOT: "The disk quota is used up on the disk of",
  EFBIG: "This system takes no file so large on the disk of",
};
const fullWords = (err) => FULL[err.errno === -122 ? "EDQUOT" : err.code] || "";

// The error of a run that ended by it, with the folders by their names. What the
// disk says as the folder is begun is a failure and no fault of the call. A code of
// the disk's comes only from what is written into the out folder: chrome.js tells of
// the temporary folder in words of its own.
function failed(run, err) {
  const lost = abandon(run);
  if (err.faults) return err;
  const full = fullWords(err);
  if (full) {
    return new Error(
      `${full} ${named(run.given)}, so nothing was written there: make room, or give a folder on another disk as "out"${also(lost)}`,
    );
  }
  err.message = byNames(err.message);
  delete err.lost;
  if (!err.message.includes(lost)) err.message += also(lost);
  return err;
}

// Ends a run by an error: Chrome first, as it would go on writing into its profile,
// then the files. Returns the error to be thrown.
function fail(run, err) {
  stopAll();
  return going.has(run) ? failed(run, err) : err;
}

// ─── a run stopped by a signal ────────────────────────────────────────────

// The signals that stop a run, with the code it ends with: those that end a process
// and can be caught, as Ctrl-C, Ctrl-\, a hang-up, and what a supervisor, a timer or a
// limit on processor time sends. Ctrl+Break sends SIGBREAK on Windows.
const SIGNALS = {
  SIGINT: 130, SIGTERM: 143, SIGHUP: 129,
  ...(process.platform === "win32" ? { SIGBREAK: 149 } : { SIGQUIT: 131, SIGUSR2: 140, SIGALRM: 142, SIGXCPU: 152 }),
};
// Raised again, these would write the whole process to a core file: the run ends with
// their code instead.
const CORE = new Set(["SIGQUIT", "SIGXCPU"]);
const watching = new Map();

// Written whole and at once, as the process ends next (lib/params.js writeAll()).
function say(fd, text) {
  try {
    require("./params").writeAll(fd, text);
  } catch {
    // Nobody is reading.
  }
}

// A run stopped with Ctrl-C or a kill ends Chrome, and its hidden folder and the
// folders it made go. It says so, and ends by that signal, so that a shell running
// the kit in a loop stops the loop too. Windows has no such signals; there the code
// says it, as it does for those of CORE.
function stopBySignal(signal) {
  if (stopping) return;
  stopping = true;
  stopAll();
  const lost = [...going].map(abandon).find(Boolean);
  const nothing = last.done ? "" : `stopped, so nothing was written to ${named(last.given || "")}${also(lost)}`;
  const message = last.given === null ? "stopped" : nothing;
  if (message && asJson) say(1, `${toJson({ ok: false, error: message })}\n`);
  if (message) say(2, `easypresskit: ${terminal(shown(message))}\n`);
  for (const [name, listener] of watching) process.removeListener(name, listener);
  watching.clear();
  if (process.platform !== "win32" && !CORE.has(signal) && process.listenerCount(signal) === 0) {
    process.kill(process.pid, signal);
    // Only reached when the signal does not end the process.
    setTimeout(() => process.exit(SIGNALS[signal] || 143), 500);
    return;
  }
  process.exit(SIGNALS[signal] || 143);
}

// For the command line: from here to the end of the process a signal stops the run
// as above, also in the moment after it failed over that signal, as when Ctrl-C
// reaches Chrome first.
function stopOnSignals({ json = false } = {}) {
  asJson = json;
  watchExit();
  if (watching.size) return;
  for (const signal of Object.keys(SIGNALS)) {
    const listener = () => stopBySignal(signal);
    watching.set(signal, listener);
    process.on(signal, listener);
  }
}

const stopped = () => stopping;
const began = () => last.given !== null;

// A process that ends while a run is going, by an error nothing caught, ends Chrome
// and leaves no folder either. One that ends with code 0 then had nothing left to
// wait for, as when Chrome went away and nothing said so: the run did not end well,
// and that is said, with code 1.
let watchingExit = false;
function watchExit() {
  if (watchingExit) return;
  watchingExit = true;
  process.on("exit", (code) => {
    const runs = [...going];
    stopAll();
    const lost = runs.map(abandon).find(Boolean);
    if (!runs.length || code || process.exitCode) return;
    const message = `the run ended before it was done, so nothing was written to ${named(runs[runs.length - 1].given)}${also(lost)}`;
    if (asJson) say(1, `${toJson({ ok: false, error: message })}\n`);
    say(2, `easypresskit: ${terminal(shown(message))}\n`);
    process.exitCode = 1;
  });
}

module.exports = { nextFree, choose, byDefault, begin, finish, fail, stopOnSignals, stopped, began };
