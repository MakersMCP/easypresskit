"use strict";

// How long a path a run takes can be, and the names it makes. Linux takes no path
// of 4096 bytes or more, as PATH_MAX counts the NUL that ends it, and what a name
// may be is its disk's to say: 255 bytes on ext4, 255 characters of UTF-16 on
// NTFS. So every path a run is given is held to what leaves room for the longest
// path the run then makes or reads inside it, and every name in it to 255
// characters, in three steps: what a value says by itself in build()
// (givenFaults), which looks at nothing else; what the folder the run starts in
// makes of it (startRefusal); and what the system and the disk take (diskFaults),
// asked once the parameters are taken, still before any work. After
// easycaptionkit's lib/paths.js. The folder a run makes by default is named from
// the kit's name, which can stand in a file, so it is judged once that is read
// (defaultRefusal).

const fs = require("node:fs");
const path = require("node:path");
const { cut } = require("./params");
const { slug } = require("./text");
const { withoutKeys } = require("./keys");

const PATH_MOST = 4095;
// The most characters of a name given in a path.
const NAME_MOST = 255;
// The most letters of a file's name the kit makes, all of them ASCII: the day of an
// embargo, the kit's name, a caption, a number and the width of a small copy, or a
// font's family and style (freeName).
const MADE_MOST = 160;

// The hidden folder a run works in, in the folder it writes (folder.js).
const WORK_NAME = ".easypresskit-work";
// The deepest path a run makes in its folder.
const OUT_ROOM = `/${WORK_NAME}/earlier/embargoed/pictures/web/`.length + MADE_MOST;
// What the kit's default folder may get behind its name.
const DEFAULT_MORE = "-999".length;

const bytes = (text) => Buffer.byteLength(String(text), "utf8");

const AS_FILE = { most: PATH_MOST, what: "a file", why: "the most a system takes" };
const inside = (name, what, why) => ({ most: PATH_MOST - name.length, own: name.length, what, why });
const BOUNDS = {
  file: AS_FILE,
  files: inside("", "a file or a folder", "the most a system takes"),
  brand: inside("/_brand.yml", "a brand kit", "as a run reads _brand.yml in it"),
  fonts: inside("/fonts.json", "a font kit", "as a run reads fonts.json in it"),
  before: inside("/presskit.json", "an earlier press kit", "as a run reads presskit.json in it"),
  check: inside("/index.html", "a folder", "as a check reads index.html in it"),
  out: {
    most: PATH_MOST - OUT_ROOM, own: OUT_ROOM, makes: true, what: "a folder",
    why: `as a run makes files up to ${OUT_ROOM} bytes deeper in it`,
  },
};

// A value as a refusal quotes it: an address, which is no path of this computer, without what
// can be a key in it. What a check is given may be meant as one also where it has no "https://".
const quotedValue = (label, value) => cut(withoutKeys(value, { isAddress: label === "check" }));

const pastBound = (label, value, n, { most, what, why }) =>
  `${label}: ${what} may have a whole path of ${most} bytes at most, ${why}; give one with a shorter path, ` +
  `as this one has ${n}: ${quotedValue(label, value)}`;

// Why `value` as it is given is past its bound before it is read as a path, or "":
// a value of 60 MB is refused so, with no whole path made of it.
const tooLong = (label, value, bound) => (bytes(value) > bound.most ? pastBound(label, value, bytes(value), bound) : "");

// A name like https://example.com/press.md. Making a kit loads nothing, so an address
// given where it reads a file is refused with what to do.
const ADDRESS = /^[a-z][a-z0-9+.-]*:\/\//i;
// One without its scheme, as //ada:word@example.com/x: a folder made of it would have the
// password in its name.
const WITH_LOGIN = /^[\\/]{2}[^\\/]*:.*@/;
const INSTEAD = {
  brand: "make a brand folder from that site with easybrandkit first",
  fonts: "make a font folder from that site with easyfontkit first",
  before: "give the folder of the earlier kit",
};

function refusal(label, value, bound) {
  const early = tooLong(label, value, bound);
  if (early) return early;
  if (String(value).includes("\0")) return `${label} holds a NUL character, which no file's name has`;
  if (bound.makes && (ADDRESS.test(value) || WITH_LOGIN.test(value)))
    return `${label} takes a folder of this computer, as nothing is put online here, not ${quotedValue(label, value)}`;
  if (ADDRESS.test(value)) {
    const instead = INSTEAD[label] || "download it and give its path";
    return `${label} takes ${bound.what} of this computer, and making a kit loads nothing from an address: ${instead}, not ${quotedValue(label, value)}`;
  }
  // A name ends at the system's own separator: on Linux and macOS a \ is a letter
  // of it.
  const name = String(value)
    .split(path.sep === "\\" ? /[\\/]/ : "/")
    .find((part) => part.length > NAME_MOST);
  if (!name) return "";
  const more = `longer than the ${NAME_MOST} a disk takes; give one with shorter names`;
  return `${label} holds a name of ${name.length} characters, ${more}: ${quotedValue(label, name)}`;
}

// Why the disk of the path `value` does not take it, or "": the whole path, with
// the room a run takes in a folder (`own`), longer than the system takes, as macOS
// takes none of 1024 bytes, or a name in it longer than that disk takes. The disk
// is asked with lstat, which answers ENAMETOOLONG where making the file would and
// makes nothing. A name past a folder that is not there is not looked at, so each
// is asked for right under the nearest one that is.
function longForDisk(label, value, { own = 0, makes = false }) {
  const past = (file) => {
    try {
      fs.lstatSync(file);
      return false;
    } catch (err) {
      return err.code === "ENAMETOOLONG";
    }
  };
  const whole = path.resolve(String(value));
  const names = [];
  let at = whole;
  while (!fs.existsSync(at) && path.dirname(at) !== at) {
    names.unshift(path.basename(at));
    at = path.dirname(at);
  }
  const size = bytes(whole);
  const rest = size + own - bytes(at);
  if (past(`${at}${`${path.sep}a`.repeat(rest >> 1)}${"a".repeat(rest % 2)}`)) {
    const more = own ? `, ${size + own} with what a run ${makes ? "makes" : "reads"} in it` : "";
    return `${label} is ${size} bytes as a whole path${more}, longer than the system takes; give one with a shorter path: ${quotedValue(label, value)}`;
  }
  // A folder a run makes is made on that disk with every name in it. A file it
  // reads can be on another, as one that is not mounted now, so the first name that
  // is not there says all there is: the file is not there.
  const name = (makes ? names : names.slice(0, 1)).find((each) => past(path.join(at, each)));
  if (name === undefined) return "";
  return `${label} holds a name of ${bytes(name)} bytes, longer than its disk takes; give one with shorter names: ${quotedValue(label, name)}`;
}

// The paths of a call as build() makes it, each with its label and its bound.
const pathsOf = (call) =>
  [
    ["press", call.press && call.press.file, BOUNDS.file],
    ["release", call.release && call.release.file, BOUNDS.file],
    ["check", call.check && call.check.folder, BOUNDS.check],
    ["brand", call.brand, BOUNDS.brand],
    ["fonts", call.fonts, BOUNDS.fonts],
    ...(call.files || []).map((one, at) => [`files, item ${at + 1},`, one, BOUNDS.files]),
    ["before", call.before, BOUNDS.before],
    ["out", call.out, BOUNDS.out],
  ].filter(([, value]) => value !== null && value !== undefined);

const askAll = (call, ask) => pathsOf(call).map(([label, value, bound]) => ask(label, value, bound)).filter(Boolean);

// Why each path of a call cannot be taken by what it holds itself: a list of words.
const givenFaults = (call) => askAll(call, refusal);

// Why no run can start in the folder this one was started in, or "".
function folderRefusal() {
  try {
    process.cwd();
    return "";
  } catch (err) {
    if (err.code === "ENOENT") return "The folder easypresskit was started in is not there any more: run it from one that is there";
    if (["ENOBUFS", "ERANGE", "ENAMETOOLONG"].includes(err.code))
      return "The folder easypresskit was started in has a path longer than the system takes: run it from a folder nearer the root";
    const reason = err.code || err.message;
    return `The system does not give the path of the folder easypresskit was started in (${reason}): run it from another folder`;
  }
}

// Why a call cannot start in the folder the run was started in, or "": that folder
// itself, or the whole path one of its paths has from there.
const startRefusal = (call) =>
  folderRefusal() ||
  askAll(call, (label, value, bound) => {
    const size = bytes(path.resolve(String(value)));
    return size > bound.most ? pastBound(label, value, size, bound) : "";
  })[0] ||
  "";

const diskFaults = (call) => askAll(call, longForDisk);

// Why the folder a run would make by default cannot be made where the run was
// started, or "": asked once the name is known, before Chrome starts.
function defaultRefusal(name) {
  const whole = path.resolve(name);
  const most = BOUNDS.out.most - DEFAULT_MORE;
  if (bytes(whole) > most) {
    return (
      `The folder a run makes here by default has a whole path of ${bytes(whole)} bytes, and a run takes one of ${most} at most, ` +
      `as it makes files up to ${OUT_ROOM} bytes deeper in it; give "out", a folder with a shorter path: ${cut(whole)}`
    );
  }
  return longForDisk("The folder a run makes here by default", name, BOUNDS.out);
}

// ─── names the kit makes ──────────────────────────────────────────────────

const ROOT_LETTERS = 32;

// The kit's name as the start of every file's name, "lanternfish-one". Where nothing of it can
// be written in plain letters it is the name in `page`, the address the page will have, and
// without one "press". `german`: ä is written ae.
const rootName = (name, { german = false, page = null } = {}) =>
  slug(name, { most: ROOT_LETTERS, words: 8, german }) || (page && nameInHost(new URL(page).hostname)) || "press";
const ZIP_NAME = /^(?:embargoed-until-\d{4}-\d{2}-\d{2}-)?(?:([a-z0-9][a-z0-9-]*)-)?press-kit\.zip$/;
// The start of the files' names in an earlier kit, out of its presskit.json, or "": each kit
// names its ZIP by it. The record can be anybody's, so a name counts only as this kit gives them.
function rootIn(record) {
  const files = Array.isArray(record.files) ? record.files : [];
  const names = files.map((one) => (one && typeof one.name === "string" ? one.name.split("/").pop() : ""));
  const zip = names.map((name) => ZIP_NAME.exec(name)).find(Boolean);
  if (!zip) return "";
  const root = zip[1] || "press";
  return root.length <= ROOT_LETTERS ? root : "";
}
// Where an earlier kit lies, which is given by its folder or by the presskit.json in it.
const folderOf = (given) => (path.basename(given).toLowerCase() === "presskit.json" ? path.dirname(given) : given);
const nameInHost = (host) => slug(host.replace(/^www\./, "").split(".")[0], { most: ROOT_LETTERS });

// The folder a run makes where none is given.
const defaultName = (root) => `easypresskit-${root}`;

// The same for a check, from the page's host, or from the name of a folder. A host may
// hold what a shell acts on, so it keeps letters, digits, dots and dashes alone.
function defaultCheckName({ url = null, folder = null }) {
  const name = url
    ? new URL(url).hostname.toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9.-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "")
    : slug(path.basename(path.resolve(folder)));
  return `easypresskit-check-${name.slice(0, 200) || "page"}`;
}

// Names of Windows' devices, which no file there may have, whatever its ending.
const DEVICE = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

// The name `stem` and `ending`, as "lanternfish-one-logo-on-light" and ".svg", or the
// first of -2 and on that is not in `taken`, a Set of the names given so far, in small
// letters, as a Mac and Windows take a name in capitals for the same. It is put into the
// set. `prefix`, the day of an embargo, stands before it and is no part of the set.
function freeName(stem, ending, taken, { prefix = "" } = {}) {
  const plain = stem.slice(0, MADE_MOST - prefix.length - ending.length - DEFAULT_MORE - "-1600".length).replace(/-+$/, "");
  const safe = !plain || DEVICE.test(plain) ? `file${plain && `-${plain}`}` : plain;
  for (let n = 1; ; n++) {
    const name = `${safe}${n === 1 ? "" : `-${n}`}${ending}`;
    if (taken.has(name.toLowerCase())) continue;
    taken.add(name.toLowerCase());
    return `${prefix}${name}`;
  }
}

module.exports = {
  PATH_MOST, NAME_MOST, MADE_MOST, WORK_NAME, OUT_ROOM, BOUNDS, ADDRESS, DEVICE, tooLong, givenFaults, startRefusal, diskFaults,
  defaultRefusal, rootName, rootIn, folderOf, defaultName, defaultCheckName, freeName,
};
