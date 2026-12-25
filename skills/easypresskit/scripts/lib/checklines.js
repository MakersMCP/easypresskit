"use strict";

// The lines of a check: what was measured of a page and of its files, each as it was seen
// and no further. Every name, every word of a link, every mail address and every host that
// came from the site stands in a code span of its own, on one line, 80 letters at most, so
// none of them can be taken for words of this program.

const { linksOf } = require("./rules");
const { dayWords } = require("./days");
const { quoted, count, list, size } = require("./text");

const span = (text) => quoted(text, 77);

// "`a`, `b` and 3 more", at most so many of them by name.
function some(items, most = 5) {
  const named = items.slice(0, most).map(span).join(", ");
  return items.length > most ? `${named} and ${items.length - most} more` : named;
}

const endOf = ({ name }) => /\.([a-z0-9]{1,5})$/i.exec(name)?.[1].toLowerCase() || "";
const PIXELS = new Set(["jpeg", "png", "webp", "gif", "heic", "avif", "tiff", "psd"]);
const PICTURE_ENDS = new Set(["jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "avif", "tif", "tiff"]);
const DRAWN_ENDS = new Set(["svg", "eps", "ai", "pdf"]);
const NO_PICTURE = new Set(["pdf", "zip", "mp4", "webm", "eps", "rar", "7z", "gzip", "text"]);
const KINDS = new Map([
  ["jpeg", "a JPEG"], ["png", "a PNG"], ["webp", "a WebP"], ["gif", "a GIF"], ["heic", "a HEIC photo"], ["avif", "an AVIF"],
  ["tiff", "a TIFF"], ["psd", "a Photoshop file"], ["pdf", "a PDF"], ["zip", "a ZIP"], ["svg", "an SVG"], ["eps", "an EPS"],
  ["mp4", "a film"], ["webm", "a film"], ["rar", "a RAR"], ["7z", "a 7z archive"], ["gzip", "a gzip file"], ["text", "a text"],
]);

// ─── to fix ───────────────────────────────────────────────────────────────

const LINES_MOST = 10;
// A line for each of the first ones, and one for the rest.
function each(items, line, rest) {
  const lines = items.slice(0, LINES_MOST).map(line);
  return items.length > LINES_MOST ? [...lines, rest(items.length - LINES_MOST)] : lines;
}

// A file under a name with which a program fails on it: a drawing that is pixels, a ZIP
// that is none, a picture that is none. An .ai begins as a PDF, and one kind of pixels
// under another's name opens everywhere.
function wrongName(file) {
  const { kind, state, from } = file;
  const end = endOf(file);
  if (state !== "ok" || from !== "link") return "";
  if (DRAWN_ENDS.has(end) && PIXELS.has(kind)) return `is ${KINDS.get(kind)} and not what its name says`;
  if (PICTURE_ENDS.has(end) && NO_PICTURE.has(kind)) return `is ${KINDS.get(kind)} and not what its name says`;
  if (end !== "zip" || kind === "zip") return "";
  if (KINDS.has(kind)) return `is ${KINDS.get(kind)} and not what its name says`;
  return file.bytes === 0 ? "" : "does not begin as a ZIP does";
}

function toFixOf({ files, missing = [] }) {
  const gone = files.filter(({ state }) => state === "no");
  const isPhoto = ({ kind, gps }) => gps || kind === "jpeg" || kind === "heic";
  const photos = files.filter((file) => file.state === "ok" && isPhoto(file));
  const placed = photos.filter(({ gps }) => gps).map(({ name }) => name);
  const wrong = files.map((file) => [file, wrongName(file)]).filter(([, words]) => words);
  const pages = files.filter(({ state }) => state === "page");
  const were = placed.length === 1 ? "says where it was taken" : "say where they were taken";
  return [
    ...each(gone, ({ name, status }) => `${span(name)} answers ${status}`, (n) => `${count(n, "more file")} answer 404 or 410`),
    ...(placed.length ? [`${placed.length} of ${count(photos.length, "photo")} ${were}: ${some(placed)}`] : []),
    ...each(wrong, ([{ name }, words]) => `${span(name)} ${words}`, (n) => `${count(n, "more file")} under a name of another kind`),
    ...each(
      pages,
      ({ name }) => `${span(name)} answered with a web page in place of the file`,
      (n) => `${count(n, "more file")} answered with a web page in place of it`,
    ),
    ...each(
      missing,
      ({ name, why }) => `the page points to ${span(name)}, which ${why}`,
      (n) => `${count(n, "more file")} it points to ${n === 1 ? "is" : "are"} not there as a file`,
    ),
  ];
}

// ─── measured ─────────────────────────────────────────────────────────────

const isLogo = ({ name, words }) => /logo|wordmark|ロゴ/i.test(`${name} ${words}`);
const isFile = ({ state, from }) => state === "ok" && from === "link";

function mailLines({ mails }, { cf }) {
  if (!mails.length) return cf ? ["the mail address shows only with a script, as Cloudflare hides it"] : [];
  const stand = mails.length === 1 ? "mail address that stands" : "mail addresses that stand";
  const lines = [`${stand} there without a script: ${some(mails, 3)}`];
  return cf ? [...lines, "another mail address shows only with a script, as Cloudflare hides it"] : lines;
}

// Which kinds the logos it links to come in, by what each file is; a drawing by its name too,
// as an .ai begins as a PDF.
const DRAWINGS = [["AI", (one) => endOf(one) === "ai"], ["EPS", (one) => one.kind === "eps"], ["PDF", (one) => one.kind === "pdf"]];
const IN_PIXELS = [["PNG", (one) => one.kind === "png"], ["JPEG", (one) => one.kind === "jpeg"], ["WebP", (one) => one.kind === "webp"]];
function logoLine(files) {
  const logos = files.filter((file) => isFile(file) && isLogo(file));
  const parts = [];
  const add = (all, kinds) => {
    const there = kinds.filter(([, is]) => all.some(is)).map(([kind]) => kind);
    const n = all.filter((one) => kinds.some(([, is]) => is(one))).length;
    if (n) parts.push(`as ${list(there, "or")}: ${n}`);
  };
  add(logos, [["SVG", (one) => one.kind === "svg"]]);
  add(logos, DRAWINGS);
  add(logos, IN_PIXELS);
  const packed = files.filter((file) => isFile(file) && file.zip?.names.some((name) => isLogo({ name, words: "" })));
  const linked = parts.length ? `linked ${parts.join(", ")}` : "";
  const zipped = packed.length ? `in a ZIP: ${packed.length}` : "";
  return linked || zipped ? [`logos: ${[linked, zipped].filter(Boolean).join(", ")}`] : [];
}

const LARGE = 2480;
function pictureLine(files) {
  const all = files.filter((file) => isFile(file) && PIXELS.has(file.kind) && !isLogo(file));
  if (!all.length) return [];
  const unknown = all.filter(({ w, h }) => !w || !h).length;
  const large = all.filter(({ w, h }) => Math.max(w, h) >= LARGE).length;
  const behind = unknown ? `; of ${unknown} the size in pixels was not found` : "";
  return [`${count(all.length, "picture")} to take, ${large || "none"} with 2,480 px or more${behind}`];
}

// What the computer that packed a ZIP left in it, and what is a ZIP inside and is not called one.
const JUNK = [["__MACOSX", /(?:^|[\\/])__MACOSX[\\/]/], [".DS_Store", /(?:^|[\\/])\.DS_Store$/], ["Thumbs.db", /(?:^|[\\/])Thumbs\.db$/i]];
const isJunk = (name) => JUNK.some(([, is]) => is.test(name));
const OTHER_ZIPS = new Set(["docx", "pptx", "xlsx", "odt", "odp", "ods", "epub", "jar", "apk", "pages", "key", "numbers", "sketch"]);

function zipLines({ name, bytes, zip }) {
  const told = `${span(name)}: ${bytes ? size(bytes) : "its size is not told"}`;
  if (!zip) return [`${told}, its list of names could not be read`];
  const real = zip.names.filter((one) => !isJunk(one));
  const names = real.slice(0, 4).map(span).join(", ");
  const behind = real.length > 4 ? `, among them ${names}` : names && `: ${names}`;
  const first = zip.count === 1 ? "the first file" : `the first ${zip.count} files`;
  const lines = [`${told}, ${zip.all ? count(zip.count, "file") : first}${behind}`];
  const junk = JUNK.filter(([, is]) => zip.names.some((one) => is.test(one))).map(([word]) => word);
  if (junk.length) lines.push(`${span(name)} carries leftovers of the computer that packed it (${junk.join(", ")})`);
  return lines;
}

// Where a link leads, as a person needs it: the path on the page's own site, else the host.
function towards(to, address) {
  const url = new URL(to);
  return url.host === (address && new URL(address).host) ? url.pathname : url.host.replace(/^www\./, "");
}
// The host a page out of a folder is read under, which is none (checkfolder.js).
const NO_HOST = "folder.invalid";
function moreLine({ page, files, address }) {
  const all = new Map();
  for (const { words, address: to } of linksOf(page, files, address)) {
    if (new URL(to).host === NO_HOST) continue;
    const said = `${words ? span(words) : "a link without words"} (${span(towards(to, address))})`;
    all.set(said, (all.get(said) || 0) + 1);
  }
  const lines = [...all].map(([said, n]) => (n > 1 ? `${said}, ${n} of them` : said));
  if (!lines.length) return [];
  return [`links that may hold more: ${lines.slice(0, 6).join("; ")}${lines.length > 6 ? `; and ${lines.length - 6} more` : ""}`];
}

function measuredOf(found) {
  const { page, said, files, address, judged } = found;
  const zips = files.filter((file) => file.state === "ok" && file.kind === "zip" && !OTHER_ZIPS.has(endOf(file)));
  const days = said.days.slice(0, 6).map((day) => dayWords(day)).join(", ");
  const more = said.days.length > 6 ? ` and ${said.days.length - 6} more` : "";
  return [
    ...(judged ? mailLines(said, page) : []),
    ...logoLine(files),
    ...pictureLine(files),
    ...zips.slice(0, LINES_MOST).flatMap(zipLines),
    ...(zips.length > LINES_MOST ? [count(zips.length - LINES_MOST, "more ZIP")] : []),
    ...moreLine(found),
    ...(!address && page.paths ? [`the page holds ${count(page.paths, "path")} of a computer`] : []),
    ...(judged && days ? [`days still to come on the page: ${days}${more}`] : []),
  ];
}

// Those that gave no answer that says anything of the file itself.
const silentOf = ({ files }) => files.filter(({ state }) => state === "silent").map(({ name, why }) => `${span(name)} (${why})`);

module.exports = { toFixOf, measuredOf, silentOf, NO_HOST };
