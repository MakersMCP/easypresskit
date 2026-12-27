"use strict";

// The reading of a press page out of a folder, for check.js: one a browser saved, one that
// is not online yet, or a kit this program made. The same is looked at as of a page on the
// web, and no site is asked for anything.

const fs = require("node:fs");
const path = require("node:path");
const { ofFile } = require("./given");
const { headOf } = require("./head");
const { zipNames } = require("./zipnames");
const { readWords, readWithSheets, partLine, textOf, MOST: WEB, EMPTY_FILE } = require("./checkweb");
const { NO_HOST, isWeb, isFileLink, addressFault } = require("./pagelinks");
const { FILE_END } = require("./rules");
const { nameIn } = require("./keys");
const { refusal } = require("./faults");
const { quoted, short, count, shown } = require("./text");

const MOST = { files: 2000, deep: 5, names: 50_000, whole: 64 * 1024 * 1024, ends: 65_536, bytes: 2 * 1024 ** 3, time: 90_000 };

// ─── what lies in it ──────────────────────────────────────────────────────

const isPage = (name) => /\.x?html?$/i.test(name);

// Every file, those nearest the top first, by its path in the folder with "/" between:
// { files, others, left }, `left` saying why some were passed over, or "". Links lead out of
// the folder and are not followed; names that begin with a dot are the computer's own. `others`
// has by its path what each thing is that is no file, for a page that points to it.
function inside(root) {
  const files = [];
  const others = new Map();
  let folders = [""];
  let left = "";
  let names = 0;
  for (let deep = 0; folders.length && !left; deep++) {
    const below = [];
    for (const folder of folders) {
      // Web pages first, so that the page is found however many pictures lie beside it.
      const order = (a, b) => isPage(b.name) - isPage(a.name) || (a.name < b.name ? -1 : 1);
      const all = fs.readdirSync(path.join(root, folder), { withFileTypes: true }).sort(order);
      names += all.length;
      for (const one of all) {
        if (one.name.startsWith(".")) continue;
        const at = folder ? `${folder}/${one.name}` : one.name;
        if (one.isDirectory()) below.push(at);
        else if (one.isFile()) files.push(at);
        if (!one.isFile()) others.set(at.normalize("NFC"), one.isSymbolicLink() ? LINK : one.isDirectory() ? "is a folder" : "is no file");
      }
      if (files.length > MOST.files || names > MOST.names) left = `it holds more than ${count(MOST.files, "file")}`;
      if (left) break;
    }
    if (below.length && deep >= MOST.deep) left ||= `it is more than ${MOST.deep} folders deep`;
    folders = below;
  }
  return { files: files.slice(0, MOST.files), others, left };
}
const LINK = "is a link, and links are not followed";

const isFolder = (at) => Boolean(fs.lstatSync(at, { throwIfNoEntry: false })?.isDirectory());

// Of a kit this program made, what goes online: press/, or embargoed/ until its hour.
function kitPart(root) {
  if (!fs.existsSync(path.join(root, "presskit.json"))) return "";
  return ["press", "embargoed"].find((name) => isFolder(path.join(root, name))) || "";
}

// The web page of a folder: the one nearest the top, index.html before others. A browser
// saves a page under its title.
function pageIn(files) {
  const pages = files.filter(isPage);
  const rank = (file) => (file.split("/").length - 1) * 2 + (/(?:^|\/)index\.html?$/i.test(file) ? 0 : 1);
  return { page: [...pages].sort((a, b) => rank(a) - rank(b))[0], pages };
}

// ─── one file ─────────────────────────────────────────────────────────────

function bytesAt(fd, from, most) {
  const bytes = Buffer.alloc(most);
  let done = 0;
  for (let n = 1; n && done < most; done += n) n = fs.readSync(fd, bytes, done, most - done, from + done);
  return bytes.subarray(0, done);
}

// { head, tail, size, read } of a file: the whole of it where that is little, else its two
// ends. null where it is no file or cannot be read.
function endsOf(file, whole = MOST.whole) {
  const read = (fd, { size }) => {
    if (size <= whole) return { head: bytesAt(fd, 0, size), tail: null, size, read: size };
    return { head: bytesAt(fd, 0, MOST.ends), tail: bytesAt(fd, size - MOST.ends, MOST.ends), size, read: 2 * MOST.ends };
  };
  try {
    return ofFile(file, read, { follow: false });
  } catch {
    return null;
  }
}

function lookAt(entry, { head, tail, size }) {
  const { kind, w, h, gps } = headOf(head, head.length === size);
  Object.assign(entry, { state: "ok", kind, bytes: size, w, h, gps });
  if (kind === "zip") entry.zip = zipNames({ head, tail, size });
}

// ─── what the page points to ──────────────────────────────────────────────

// The page is read as if it lay so deep in a site that is none, so that an address which
// goes out of the folder, by "../" or by a "/" in front, is seen to.
const SITE = `https://${NO_HOST}`;
const DEEP = "/a/b/c/d/e/f/g/h/";
const baseOf = (file) => SITE + DEEP + file.split("/").map(encodeURIComponent).join("/");

// The file in the folder an address leads to: { names, out, isAbove }, the ways its name can be
// read, `out` where it leads out of the folder, `isAbove` by "../" and not by a "/" in front.
// null for one that is on the web.
function placeIn(address) {
  if (!address.startsWith(`${SITE}/`)) return null;
  const { pathname } = new URL(address);
  const out = !pathname.startsWith(DEEP);
  const raw = pathname.slice(out ? 1 : DEEP.length);
  const names = [raw];
  try {
    names.unshift(decodeURIComponent(raw));
  } catch {
    // It holds a "%" that is one.
  }
  return { names, out, isAbove: out && pathname.startsWith("/a/b/") };
}

// By file, what the page says of it: { from, words }; what it points to that is not there, as
// [{ name, why }], only of what lies in the folder by its address and has the name of a file;
// and how many such names lead out of the folder.
function pointed(page, { files, others }) {
  const own = new Map(files.map((file) => [file.normalize("NFC"), file]));
  const [uses, missing, above, fromTop] = [new Map(), new Map(), new Set(), new Set()];
  const note = (address, from, words) => {
    const place = placeIn(address);
    if (!place) return;
    const file = place.names.map((name) => own.get(name.normalize("NFC"))).find(Boolean);
    const [name] = place.names;
    if (file) {
      const known = uses.get(file);
      if (known) known.words ||= words;
      else uses.set(file, { from, words });
    } else if (place.out) {
      if (from === "picture" || FILE_END.test(name)) (place.isAbove ? above : fromTop).add(name);
    } else if (FILE_END.test(name)) missing.set(name, whyMissing(place.names, others));
  };
  for (const { href, text, alt } of page.links) note(href, "link", text || alt);
  for (const { src, set, alt } of page.pictures) for (const one of [src, set]) if (one) note(one, "picture", alt);
  for (const { src } of page.media) if (src) note(src, "picture", "");
  return { uses, missing: [...missing].map(([name, why]) => ({ name: nameIn(name), why })), above: above.size, fromTop: fromTop.size };
}
// Why a name that a page points to is no file of the folder: it is there as something else,
// lies behind a link, or is not there.
function whyMissing(names, others) {
  for (const name of names.map((one) => one.normalize("NFC"))) {
    if (others.has(name)) return others.get(name);
    const steps = name.split("/");
    if (steps.some((_, n) => n && others.get(steps.slice(0, n).join("/")) === LINK))
      return "lies behind a link, and links are not followed";
  }
  return "is not in the folder";
}
const ADDRESS_HELPS = "A check of the page's address looks at them";
function outLines({ above, fromTop }) {
  const line = (n, how) => `The page points to ${count(n, "file")} ${how}, which a check of a folder does not look at. ${ADDRESS_HELPS}.`;
  return [...(above ? [line(above, "out of the folder")] : []), ...(fromTop ? [line(fromTop, 'by an address that begins with "/"')] : [])];
}

// The text of a style sheet of the page that lies in the folder, or "".
function sheetIn(home, files, address) {
  const place = placeIn(address);
  const file = place && files.find((one) => place.names.some((name) => one.normalize("NFC") === name.normalize("NFC")));
  const ends = file ? endsOf(path.join(home, file), WEB.sheet) : null;
  return ends && !ends.tail ? ends.head.toString("utf8") : "";
}

// Files that belong to how a page is made and are nothing anybody takes.
const MAKES = /\.(?:x?html?|css|m?js|map|json|xml|txt|md|woff2?|ttf|otf|ico|download)$/i;

// A page that is there as a link only.
function linkedPage(others) {
  const page = [...others].find(([name, is]) => is === LINK && isPage(name));
  return page ? `; ${shown(short(page[0], 77))} is a link, and links are not followed` : "";
}

// ─── the whole ────────────────────────────────────────────────────────────

// Reads the folder as checkweb.js reads an address, and gives the same, and `missing`, what
// the page points to that is not in it.
async function readFolder(given, { log = () => {}, now }) {
  const began = Date.now();
  const root = path.resolve(given);
  const name = path.basename(root);
  const notes = [];
  let part;
  let found;
  try {
    part = kitPart(root);
    found = inside(path.join(root, part));
  } catch (err) {
    throw refusal(`The folder ${shown(short(name, 77))} could not be read (${err.code || "an error of the system"})`);
  }
  const home = path.join(root, part);
  if (part) notes.push(`This is a kit of easypresskit, so its folder ${part}/ was checked.`);
  const { page: file, pages } = pageIn(found.files);
  if (!file)
    throw refusal(
      `There is no web page in the folder ${shown(short(name, 77))}, no file whose name ends in .html${linkedPage(found.others)}. ` +
        "Give the folder the page was saved into, or the one it goes online from",
    );
  if (pages.length > 1) notes.push(`The folder holds ${pages.length} web pages, and ${quoted(file, 77)} was read.`);
  log("reading the page");
  const html = endsOf(path.join(home, file), WEB.page);
  if (!html) throw refusal(`${shown(short(file, 77))} in that folder could not be read`);
  const whole = html.size <= WEB.page;
  // Of a page past the bound the two ends alone are at hand: its beginning is read once more.
  const body = whole ? html.head : ofFile(path.join(home, file), (fd) => bytesAt(fd, 0, WEB.page), { follow: false });
  const [words, base] = [textOf({ headers: {}, body }), baseOf(file)];
  const load = (address) => sheetIn(home, found.files, address);
  const { page, said, ended } = await readWithSheets(await readWords(words, base, { now }), words, base, { now, load });
  const why = [ended ? `its reader was ended after ${WEB.readTime / 1000} s` : "", whole ? "" : `it is larger than ${WEB.page / 1e6} MB`];
  const cut = why.filter(Boolean).join(", and ");
  if (cut) notes.push(partLine(cut));
  const { uses, missing, ...out } = pointed(page, found);
  const files = found.files.filter((one) => !MAKES.test(one)).map((one) => ({
    name: one, path: one, ...(uses.get(one) || { from: "folder", words: "" }), ...EMPTY_FILE,
  }));
  const left = lookAtAll(home, files, began);
  if (found.left || left) notes.push(`This folder was read only in part: ${found.left || left}. So nothing is called missing here.`);
  const isAway = ({ href }) => isWeb(href) && !placeIn(href) && !addressFault(href);
  const onWeb = page.links.filter((link) => isAway(link) && isFileLink(link));
  const away = new Set(onWeb.map(({ href }) => href));
  if (away.size) notes.push(`The page links to ${count(away.size, "file")} on the web; a check of a folder asks for none of them.`);
  notes.push(...outLines(out));
  const inPart = Boolean(cut || found.left || left);
  return { address: "", folder: name, at: shown(short(name, 77)), page, said, files, missing: found.left ? [] : missing, inPart, notes };
}

// Looks at each file until the bytes or the time are used up, and says which it was, or "".
function lookAtAll(home, files, began) {
  let bytes = 0;
  for (const file of files) {
    if (Date.now() - began > MOST.time) return `its ${count(files.length, "file")} were not all read after ${MOST.time / 1000} s`;
    const ends = endsOf(path.join(home, file.path));
    if (!ends) {
      Object.assign(file, { state: "silent", why: "it could not be read" });
      continue;
    }
    lookAt(file, ends);
    bytes += ends.read;
    if (bytes > MOST.bytes) return `its files hold more than ${MOST.bytes / 1024 ** 3} GB`;
  }
  return "";
}

module.exports = { readFolder, MOST };
