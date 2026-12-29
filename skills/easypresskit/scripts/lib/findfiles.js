"use strict";

// The files press.md names, found by their names and told by their first bytes, before
// Chrome starts: photos and screenshots, portraits, logos and a film. What cannot be
// taken is said with the way out, all of it at once and each with its line.
//
// A picture is called what press.md calls it, by its name or as "picture 3" where that
// is its place in "files", and never by the name of the file that was read: that one can
// say what is meant for nobody, as "customer-until-march.jpg" does.

const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { readBytes, readHead, digest, named } = require("./files");
const { ofFile, keepGiven } = require("./given");
const { fault, note } = require("./faults");
const { withoutKeys } = require("./keys");
const { read, kindOf } = require("./meta");
const { grouped, shown } = require("./text");

const MB = 1e6;
const PICTURE_MOST = 64 * MB;
const DRAWING_MOST = 2 * MB;
const FILM_MOST = 200 * MB;
// 60 million points take Chrome 1.5 GB. The longer side ends where WebP does, and
// Chrome cuts a copy of a longer one without a word.
const POINTS_MOST = 60e6;
const SIDE_MOST = 16383;
// All pictures of a run together: 242 s and 2.0 GB on two processors.
const TOGETHER_MOST = 750e6;
// Chrome draws a JPEG of 99 passes and none of 100, but goes over all of them several times
// before it says so: 257 s for 39,000 empty ones in 3.6 MB. A camera and a drawing program
// write 1 to 12.
const SCANS_MOST = 99;
const BRAND_LOGOS_MOST = 4;

// ─── by their names ───────────────────────────────────────────────────────

// A name with each kind of space as one and its letters in one form: a Mac writes é as
// two signs, and puts a narrow space before the "PM" of a screenshot.
const alike = (name) => name.normalize("NFC").replace(/\p{Zs}/gu, " ");

// The entry of a folder that has this name, or else the first that reads the same.
function entryOf(folder, name) {
  try {
    fs.lstatSync(path.join(folder, name));
    return name;
  } catch {
    // Looked for among all of them.
  }
  try {
    return fs.readdirSync(folder).find((entry) => alike(entry) === alike(name));
  } catch {
    return undefined;
  }
}

// The file below a folder by a name that may have folders in it, as { path }, { leads:
// true } for one whose links lead out of that folder, or null.
function below(folder, parts) {
  let at = folder;
  for (const part of parts) {
    const entry = entryOf(at, part);
    if (entry === undefined) return null;
    at = path.join(at, entry);
  }
  try {
    const [real, home] = [fs.realpathSync(at), fs.realpathSync(folder)];
    const way = path.relative(home, real);
    return way.split(path.sep)[0] === ".." || path.isAbsolute(way) ? { leads: true } : { path: real };
  } catch {
    return null;
  }
}

const isFolder = (file) => {
  try {
    return fs.statSync(file).isDirectory();
  } catch {
    return false;
  }
};

// A name beside press.md, then in each of `files`: a folder that has it, or a file of
// that name.
function lookFor(name, { base, files }) {
  const parts = name.split("/").filter((part) => part !== "." && part !== "");
  if (!parts.length) return null;
  for (const place of [base, ...files]) {
    const whole = path.resolve(place);
    let found = null;
    if (place === base || isFolder(whole)) found = below(whole, parts);
    else if (alike(`/${whole.split(path.sep).join("/")}`).endsWith(alike(`/${parts.join("/")}`))) found = { path: whole };
    if (found) return found;
  }
  return null;
}

function decoded(ref) {
  try {
    return decodeURIComponent(ref);
  } catch {
    return ref;
  }
}

// Where the file of a name lies, { path, called }, or { fault }.
function placeOf(ref, what, where) {
  const { files, press } = where;
  if (/^\d{1,9}$/.test(ref)) {
    const count = files.length;
    const file = files[Number(ref) - 1];
    if (file === undefined) return { fault: `there is no number ${Number(ref)} in files, which has ${count}` };
    if (isFolder(file)) return { fault: `number ${Number(ref)} in files is a folder; name the file in it` };
    return { path: path.resolve(file), called: `${what} ${Number(ref)}` };
  }
  if (/^(?:[a-z][a-z\d+.-]+:|\/\/)/i.test(ref)) return { fault: `the file of this ${what} is an address; download it and name the file` };
  if (/^(?:[/\\~]|[a-z]:)/i.test(ref) || ref.split(/[/\\]/).includes(".."))
    return { fault: `the file of this ${what} is named by a path that leads elsewhere; name it by its place beside ${press} or in files` };
  // One that is there with "%20" in its name is that one.
  const found = lookFor(ref, where) || (ref.includes("%") ? lookFor(decoded(ref), where) : null);
  const called = named(ref.replace(/^(?:\.\/)+/, ""));
  if (found && found.path) return { path: found.path, called };
  if (found) return { fault: `${called} is a link that leads out of its folder; put the file itself there` };
  return {
    fault: files.length
      ? `${called} is neither beside ${press} nor in files, which has ${files.length}; ` +
        'name it by its place there, as ![...](1 "Photo: ...")'
      : `${called} is not beside ${press}; write its name as it is, or give its folder in files`,
  };
}

// ─── by their first bytes ─────────────────────────────────────────────────

const HEIC = [
  "On an iPhone: Settings, Camera, Formats, Most Compatible.",
  "On a Mac: Preview, File, Export, JPEG, or sips -s format jpeg photo.heic --out photo.jpg.",
  "On Linux: heif-convert photo.heic photo.jpg",
].join(" ");
const OTHERS = [
  [/^(?:II\*\0|MM\0\*|II\x55\0|IIRO|FUJIFILMCCD-RAW)/, "is a TIFF or a raw photo; export it as a JPEG in full size"],
  [/^8BPS/, "is a Photoshop file; export it as PNG or JPEG"],
  [/^%PDF-/, "is a PDF; export the page as PNG, a logo as SVG"],
  [/^GIF8/, "is a GIF; give a still as PNG, a film as MP4"],
  [/^BM/, "is a BMP; export it as PNG"],
  [/^(?:\xff\n|\0\0\0\x0cJXL )/, "is a JPEG XL, which few programs open; export it as JPEG"],
  [/^\0\0\0\x0cjP {2}/, "is a JPEG 2000, which few programs open; export it as JPEG"],
  [/^PK\x03\x04/, "is a ZIP or an office file; give the pictures in it one by one"],
  [/^%!PS/, "is a PostScript file; export it as SVG or PNG"],
];
const FILM_BOXES = new Set(["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot"]);

// Whether bytes begin as an SVG does: its root first, but for a byte order mark, the line
// of XML, comments and a document type. In UTF-16 it is none, as no program writes one.
function isSvg(head) {
  let text = head.subarray(0, 65536).toString("utf8").replace(/^\ufeff/, "");
  for (;;) {
    const rest = text.replace(/^\s+/, "").replace(/^<\?[^>]*\?>|^<!--[\s\S]*?-->|^<!DOCTYPE[^>[]*(?:\[[^\]]*\]\s*)?>/i, "");
    if (rest === text) return /^<(?:[\w-]+:)?svg[\s/>]/.test(text);
    text = rest;
  }
}

// "jpeg", "png", "webp", "svg" or "film" by a file's first bytes, or { fault }.
function kindOrFault(head) {
  if (!head.length) return { fault: "is empty" };
  const kind = kindOf(head);
  if (["jpeg", "png", "webp"].includes(kind)) return kind;
  if (kind === "heic") return { fault: `is a HEIC photo, which browsers and many writers cannot open; give it as a JPEG. ${HEIC}` };
  if (kind === "avif") return { fault: "is an AVIF picture, which many writers cannot open; export it as JPEG or PNG" };
  if (FILM_BOXES.has(head.toString("latin1", 4, 8))) return "film";
  const other = OTHERS.find(([start]) => start.test(head.toString("latin1", 0, 16)));
  if (other) return { fault: other[1] };
  return isSvg(head) ? "svg" : { fault: "is no picture that can be read; give a JPEG, PNG or WebP" };
}

// Why a file of one kind is none for its part of press.md, or "".
const WRONG = {
  picture: { svg: 'is a drawing; put it under "## Logos", or export it as PNG', film: 'is a film; it goes under "## Film"' },
  logo: {
    webp: "is a WebP, which many programs cannot open; give the logo as SVG or PNG",
    film: 'is a film; it goes under "## Film"',
  },
  film: {
    jpeg: 'is a picture; it goes under "## Pictures"', png: 'is a picture; it goes under "## Pictures"',
    webp: 'is a picture; it goes under "## Pictures"', svg: "is a drawing; a film is an MP4",
  },
};

const megabytes = (bytes) => Math.ceil(bytes / MB);

// Why a JPEG of too many passes is not taken, or "". Told before Chrome has any part of it.
const scansFault = ({ scans = 0 }) =>
  scans > SCANS_MOST ? `is written in ${grouped(scans)} passes, which no browser draws; save it anew` : "";

// What the head of a picture's file rules out, or "".
function pictureFault({ w, h, animated, whole, crowded, scans }) {
  if (crowded) return "is made of more parts than any picture needs; export it once more";
  if (scansFault({ scans })) return scansFault({ scans });
  if (animated) return "is a moving picture; give a still as PNG or JPEG, a film as MP4";
  if (!whole || !w || !h) return "is cut short or broken; give the whole file";
  const long = Math.max(w, h);
  if (long > SIDE_MOST) return `is ${grouped(long)} px ${h === long ? "high" : "wide"}; cut it into parts`;
  if (w * h > POINTS_MOST) return `has ${grouped(w)} by ${grouped(h)} pixels; 60 million are the most, so export it smaller`;
  return "";
}

// A film is read once from end to end for its digest, and never held.
function digestOf(file) {
  const other = keepGiven(file);
  if (other) throw new Error(other);
  return ofFile(file, (fd) => {
    const hash = createHash("sha256");
    const piece = Buffer.allocUnsafe(1 << 20);
    for (let at = 0; ; ) {
      const count = fs.readSync(fd, piece, 0, piece.length, at);
      if (!count) return hash.digest("hex");
      hash.update(piece.subarray(0, count));
      at += count;
    }
  }, { follow: false });
}

const LIMITS = { picture: PICTURE_MOST, film: FILM_MOST };
// What a file is and holds, { kind, w, h, size, sha256 }, or { fault }.
function look(file, what) {
  const { head, size } = readHead(file, 65536, { again: true });
  const kind = kindOrFault(head);
  if (kind.fault) return kind;
  const wrong = WRONG[what][kind];
  if (wrong) return { fault: wrong };
  const most = kind === "svg" ? DRAWING_MOST : LIMITS[kind] || PICTURE_MOST;
  if (size > most) {
    const least = kind === "svg" ? "export it simpler" : kind === "film" ? "export it smaller, or give its address" : "export it smaller";
    return { fault: `holds ${megabytes(size)} MB; ${megabytes(most)} MB are the most, so ${least}` };
  }
  if (kind === "film") {
    const kindOfFilm = head.toString("latin1", 4, 10) !== "ftypqt" && head.toString("latin1", 4, 8) === "ftyp" ? "mp4" : "mov";
    return { kind: kindOfFilm, w: null, h: null, size, sha256: digestOf(file) };
  }
  const bytes = readBytes(file, most, "a picture", { again: true });
  const facts = { kind, size: bytes.length, sha256: digest(bytes) };
  // A drawing's sides are for Chrome to read.
  if (kind === "svg") return { ...facts, w: null, h: null };
  const said = read(bytes);
  // The sides as the picture is seen, turned as it says of itself.
  const seen = said && said.turned ? { ...said, w: said.h, h: said.w } : said;
  const why = seen ? pictureFault(seen) : "is cut short or broken; give the whole file";
  return why ? { fault: why } : { ...facts, w: seen.w, h: seen.h };
}

// ─── known from an earlier kit ────────────────────────────────────────────

const own = (value, key) => (value && typeof value === "object" && Object.hasOwn(value, key) ? value[key] : undefined);
const isDigest = (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

// What an earlier kit called a file of the user's, `was` the caption it had there, and what
// it was made from: its clean pictures can be given again too. The record is another file's,
// so a name counts only as a plain one.
function knownIn(before, folder) {
  const files = own(own(before, "record"), "files");
  const known = new Map();
  for (const one of Array.isArray(files) ? files.slice(0, 2000) : []) {
    const [name, source, sum, alt] = [own(one, "name"), own(one, "source"), own(one, "sha256"), own(one, "alt")];
    if (typeof name !== "string" || !isDigest(source) || own(one, "of")) continue;
    const parts = name.split("/");
    const last = parts.pop();
    if (!parts.includes(folder) || parts.includes("web") || /[\\:]|^\.|^$/.test(last) || shown(last) !== last) continue;
    const was = typeof alt === "string" ? alt.slice(0, 2000) : "";
    for (const key of [source, sum]) if (isDigest(key) && !known.has(key)) known.set(key, { source, name: last, was });
  }
  return ({ sha256 }) => known.get(sha256) || { source: sha256, name: "", was: "" };
}

// ─── all of them ──────────────────────────────────────────────────────────

const FOLDERS = { picture: "pictures", logo: "logos", film: "film" };

function findFiles(press, { base, files, brand, before, names }) {
  const where = { base, files, press: names.press };
  const faults = [];
  const notes = [];
  const seen = new Map();
  // A file that is named twice, as one of the pictures and a portrait, is read once.
  const looked = (file, what) => {
    const key = `${what}:${file}`;
    if (!seen.has(key)) seen.set(key, lookSafely(file, what));
    return seen.get(key);
  };
  const find = (one, what, more = {}) => {
    const refuse = (words) => void faults.push(fault(words, { file: names.press, line: one.at }));
    const place = placeOf(one.ref, what, where);
    if (place.fault) return refuse(place.fault);
    const facts = looked(place.path, what);
    if (facts.fault) return refuse(`${place.called} ${facts.fault}`);
    const known = knownIn(before, FOLDERS[what])(facts);
    const { ref, at, caption, credit = "" } = one;
    const said = { file: names.press, ref, called: place.called, path: place.path, at, caption, credit: credit || "" };
    return { ...said, ...facts, ...known, ...more };
  };
  for (const given of files) if (!fs.existsSync(given)) faults.push(fault(`files: there is nothing at ${named(withoutKeys(given, { isFile: true }))}`));

  const people = press.people.flatMap(({ portrait }, person) => (portrait ? [{ ...portrait, person }] : []));
  const pictures = [...press.pictures.map((one) => ({ ...one, person: null })), ...people]
    .flatMap((one) => find(one, "picture", { person: one.person }) || []);
  const logos = press.logos.flatMap((one) => find(one, "logo", { fromBrand: false }) || []);
  if (!press.logos.length) logos.push(...logosOf(brand, { before, notes, looked }));
  const film = press.film && !press.film.link ? find(press.film, "film") || null : null;

  // One picture under two names is a slip nobody sees in press.md: it is taken once.
  const first = new Map();
  const once = pictures.filter(({ sha256, called, at, person }) => {
    if (person !== null || !first.has(sha256)) return person !== null || Boolean(first.set(sha256, { called, at }));
    const one = first.get(sha256);
    const words = `${one.called} in line ${one.at} and ${called} in line ${at} are the same picture; ` +
      `it was taken once, as line ${one.at} has it.`;
    notes.push(note("read", words, { file: names.press, line: at }));
    return false;
  });

  const points = once.reduce((all, { w, h }) => all + w * h, 0);
  if (points > TOGETHER_MOST) {
    const many = `the pictures have ${Math.ceil(points / 1e6)} million pixels together`;
    faults.push(fault(`${many}; ${TOGETHER_MOST / 1e6} million are the most, so give fewer or smaller ones`));
  }
  return { pictures: once, logos, film, faults, notes };
}

// look(), with what the system or a file changed meanwhile says, less the path of the
// file, which is the user's.
function lookSafely(file, what) {
  try {
    return look(file, what);
  } catch (err) {
    const words = err.faults ? err.faults[0].words : err.message;
    const from = words.indexOf(": ");
    return { fault: `cannot be read: ${err.faults && from >= 0 ? words.slice(from + 2) : words}` };
  }
}

// The logos of a brand's folder, where press.md names none. Its PNG was cut out of a page,
// with what stood behind it, so it is no file to print from.
function logosOf(brand, { before, notes, looked }) {
  const given = brand ? brand.logos : [];
  const drawings = given.filter(({ svg }) => svg).slice(0, BRAND_LOGOS_MOST);
  if (given.length && !drawings.length)
    notes.push(note("gap", "the logo: the brand's folder has it only as a PNG cut out of a page; ask for the original file as SVG"));
  return drawings.flatMap(({ path: file }) => {
    const called = named(path.basename(file));
    const facts = looked(path.resolve(file), "logo");
    if (facts.fault) {
      notes.push(note("ask", `${called} of the brand's folder ${facts.fault}. It was left out`, { once: true }));
      return [];
    }
    const said = { file: null, ref: called, called, path: path.resolve(file), at: null, caption: "", credit: "" };
    return [{ ...said, ...facts, ...knownIn(before, "logos")(facts), fromBrand: true }];
  });
}

module.exports = { findFiles, kindOrFault, isSvg, scansFault, POINTS_MOST, SIDE_MOST, TOGETHER_MOST, FILM_MOST };
