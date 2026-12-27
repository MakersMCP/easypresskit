"use strict";

// The reading of a press page on the web, for check.js: the page itself, from a home page
// the press page it leads to, and of each file that hangs on it the first 64 KB. Every
// address goes through fetch.js, so to the public internet alone but for the address given. Of a
// page with a field for a password its style sheets are read too, as they may hide it.

const { get, unready } = require("./fetch");
const { guardFor, refusedAddresses } = require("./address");
const { readInThread } = require("./worker");
const { headOf } = require("./head");
const { zipNames } = require("./zipnames");
const { isRoot, homeLink } = require("./rules");
const { refusal } = require("./faults");
const { isWeb, withoutHash, nameOf, isFileLink, addressFault } = require("./pagelinks");
const { some } = require("./checklines");
const { keysOut, pathOf } = require("./keys");
const { quoted, short, count, shown } = require("./text");

const MOST = {
  page: 5_000_000, pageTime: 20_000, sheet: 1_000_000,
  files: 60, atOnce: 6, head: 65_536, fileTime: 5_000,
  bytes: 20_000_000, time: 90_000, readTime: 10_000,
};

// ─── what is said of an address ───────────────────────────────────────────

// An address as a line has it: host and path, without what stands behind a "?", which can
// be a key somebody was given.
function placeOf(address) {
  const { path } = pathOf(address);
  return short(`${new URL(address).host}${path === "/" ? "" : path.replace(/\/$/, "")}`, 77);
}

// Why an address gave nothing, in words that say no more than was seen.
const SYSTEM = new Map([
  ["ECONNREFUSED", "the connection was refused"], ["ECONNRESET", "the connection was closed"],
  ["ECONNABORTED", "the connection was closed"],
  ["ENOTFOUND", "its host was not found"], ["EHOSTUNREACH", "its host cannot be reached from here"],
  ["ENETUNREACH", "its host cannot be reached from here"], ["ETIMEDOUT", "no answer in time"],
]);
function whyOf(err) {
  if (err.unfound) return "its host was not found";
  if (err.refused) return `it ${err.message}`;
  if (/^(?:TimeoutError|AbortError)$/.test(err.name) || err.code === "ABORT_ERR") return "no answer in time";
  if (/^more than \d redirects$/.test(err.message)) return err.message;
  if (SYSTEM.has(err.code)) return SYSTEM.get(err.code);
  if (/CERT|SELF_SIGNED|TLS|SSL|EPROTO/.test(err.code || "")) return "its certificate could not be checked";
  return `no answer (${/^[A-Z_0-9]{2,40}$/.test(err.code || "") ? err.code : "an error of the connection"})`;
}

// Whether a browser may well get what a program did not.
const turnsAway = (status) => [401, 403, 405, 406, 429].includes(status) || status >= 500;
const BY_HAND =
  "Some sites turn programs away and answer a browser: open the page in one, save it whole into a new folder, " +
  'and check that folder on your own computer with {"check": "<that folder>"}.';

// ─── the page ─────────────────────────────────────────────────────────────

const KIND_WORDS = new Map([["pdf", "a PDF"], ["zip", "a ZIP"], ["jpeg", "a picture"], ["png", "a picture"], ["svg", "a drawing"]]);
const isHtml = ({ headers }, kind) =>
  kind === "html" || (/html/i.test(headers["content-type"] || "") && ["text", "", "svg"].includes(kind));

// The page's bytes as text, in the letters it says it is written in: by its first bytes,
// by its head or by its first tags.
function textOf({ headers, body }) {
  if (body[0] === 0xff && body[1] === 0xfe) return new TextDecoder("utf-16le").decode(body);
  if (body[0] === 0xfe && body[1] === 0xff) return new TextDecoder("utf-16be").decode(body);
  const marked = body[0] === 0xef && body[1] === 0xbb && body[2] === 0xbf;
  const said = (text) => /charset ?= ?["']?([\w-]{1,40})/i.exec(text)?.[1];
  const named = marked ? "utf-8" : said((headers["content-type"] || "").slice(0, 200)) || said(body.toString("latin1", 0, 4096)) || "utf-8";
  try {
    return new TextDecoder(named).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

const EMPTY = {
  title: "", lang: "", lines: [], letters: 0, links: [], pictures: [], media: [], cf: false, password: false, forms: [], scripts: 0,
  inlineSvg: 0, paths: 0, sheets: [],
};
const UNSAID = { byRules: [], notFound: [], mails: [], days: [] };

// The words of a page and what the rules find in them, out of a thread that is ended at its
// time: { page, said, ended }, `ended` where it was.
async function readWords(html, base, { now, texts = null, time = MOST.readTime }) {
  try {
    return { ...(await readInThread("rules.js", "readAndJudge", [html, base, { now, texts }], { time })), ended: false };
  } catch (err) {
    if (!err.late && !err.large) throw err;
    return { page: EMPTY, said: UNSAID, ended: true };
  }
}

// The same with the style sheets the page names, where it has a field for a password that they may
// hide: `load` gives the text of one by its address, or "". What was read stays where they take
// too long.
async function readWithSheets(read, html, base, { now, load }) {
  if (!read.page.password || !read.page.sheets.length) return read;
  const texts = Object.fromEntries(await Promise.all(read.page.sheets.map(async (address) => [address, await load(address)])));
  const again = await readWords(html, base, { now, texts });
  return again.ended ? read : again;
}

const cutWhy = (cut) =>
  ({
    size: `it is larger than ${MOST.page / 1e6} MB`,
    time: `it had not come whole after ${MOST.pageTime / 1000} s`,
    host: "the connection broke before its end",
  })[cut] || "";
const partLine = (why) => `This page was read only in part: ${why}. So nothing is called missing here.`;

// One check's way to the web: the rule, the time and the bytes that are left.
function visitor(address) {
  const began = Date.now();
  const guard = guardFor(address, { refused: refusedAddresses() });
  const left = () => MOST.time - (Date.now() - began);
  const way = { spent: 0, left, usedUp: () => left() < 500 || way.spent >= MOST.bytes };
  way.get = async (url, { most = MOST.head, time = MOST.fileTime, headers } = {}) => {
    const answer = await get(url, { guard, most, headers, signal: AbortSignal.timeout(Math.max(1, Math.min(time, left()))) });
    way.spent += answer.body.length;
    return answer;
  };
  way.page = (url) => way.get(url, { most: MOST.page, time: MOST.pageTime });
  return way;
}

// The page at the address given, or the run is refused: nothing was read.
async function openPage(way, address) {
  const at = shown(placeOf(address));
  let answer;
  try {
    answer = await way.page(address);
  } catch (err) {
    const why = whyOf(err);
    const hint = err.refused || /not found|redirects/.test(why) ? "Look in a browser whether the address is right." : BY_HAND;
    throw refusal(`${at} could not be read: ${why}. ${hint}`);
  }
  if (answer.status !== 200) {
    const hint = turnsAway(answer.status) ? BY_HAND : "Look in a browser whether the address is right.";
    throw refusal(`${at} answered ${answer.status}. ${hint}`);
  }
  const { kind } = headOf(answer.body, answer.whole);
  if (!answer.body.length) throw refusal(`${at} answered with nothing, not one byte. ${BY_HAND}`);
  if (!isHtml(answer, kind))
    throw refusal(`${at} is ${KIND_WORDS.get(kind) || "a file"} and no web page. Give the address of the page that links to it.`);
  return answer;
}

// From a home page to the press page its link leads to: { answer, read, notes }. The link
// is followed once, and no address is guessed.
async function fromHome(way, answer, read, { now, given }) {
  const link = homeLink(read.page, answer.url);
  const stay = (notes) => ({ answer, read, notes });
  if (!link) return stay(["This is a home page with no link called Press or Media, so it was read itself."]);
  const called = quoted(keysOut(link.text || link.alt, link.href) || "without words", 77);
  const failed = (why) => stay([`This is a home page; its link ${called} led to a page that ${why}, so the home page was read itself.`]);
  let next;
  try {
    next = await way.page(link.href);
  } catch (err) {
    return failed(`could not be read (${whyOf(err)})`);
  }
  if (next.status !== 200) return failed(`answered ${next.status}`);
  if (!isHtml(next, headOf(next.body, next.whole).kind)) return failed("is no web page");
  const led = `${given} is the home page; its link ${called} led to ${quoted(placeOf(next.url), 77)}, and that was checked.`;
  return { answer: next, read: await readWords(textOf(next), next.url, { now }), notes: [led] };
}

// Whether two addresses are of one page: another scheme, "www." and a slash at the end make no
// other one, and what stands behind "?" is told nowhere.
const pageOf = (address) => {
  const { hostname, port, pathname } = new URL(address);
  return `${hostname.toLowerCase().replace(/^www\./, "")}:${port} ${pathname.replace(/\/$/, "")}`;
};
// The line on an address that leads on to another page, as a site does that asks for a login first.
function ledOn(given, address) {
  if (pageOf(given) === pageOf(address)) return [];
  return [`${shown(placeOf(given))} led on to ${quoted(placeOf(address), 77)}, and that one was read. Look whether it is the page you mean.`];
}

// ─── the files ────────────────────────────────────────────────────────────

// The files that hang on a page, each address once: those it links to, then those it shows,
// a picture in the largest size it is offered in.
function filesOf(page, address) {
  const files = new Map();
  const add = (href, from, words) => {
    if (!isWeb(href) || withoutHash(href) === withoutHash(address)) return;
    const url = withoutHash(href);
    const known = files.get(url);
    if (known) known.words ||= words;
    else files.set(url, { name: nameOf(url), url, from, words });
  };
  for (const link of page.links) if (isWeb(link.href) && isFileLink(link)) add(link.href, "link", link.text || link.alt);
  for (const { set, src, alt } of page.pictures) add(set || src, "picture", alt);
  return [...files.values()];
}

// How many bytes a file has, by what the host says of it, 0 where it does not say.
function sizeOf({ status, headers, body, whole }) {
  if (whole && status === 200) return body.length;
  const said = status === 206 ? /\/(\d{1,15})$/.exec(headers["content-range"] || "")?.[1] : headers["content-length"];
  return headers["content-encoding"] && status === 200 ? 0 : Number(said) || 0;
}

const EMPTY_FILE = { state: "not asked", status: 0, kind: "", bytes: 0, w: 0, h: 0, gps: false, zip: null, why: "" };

// Asks for the first bytes of one file and puts what they tell into its entry. One that the
// rule does not let go was never asked for, unless its host answered with a redirect.
async function lookAt(way, file) {
  let answer;
  try {
    // Unpacked bytes, as a part of a packed file is no part of the file.
    answer = await way.get(file.url, { headers: { range: `bytes=0-${MOST.head - 1}`, "accept-encoding": "identity" } });
  } catch (err) {
    const isUnasked = err.refused && !err.unfound && !err.asked;
    return Object.assign(file, { state: isUnasked ? "not asked" : "silent", why: whyOf(err) });
  }
  const { status, body } = answer;
  file.status = status;
  if (status === 404 || status === 410) return Object.assign(file, { state: "no" });
  if (status !== 200 && status !== 206) return Object.assign(file, { state: "silent", why: String(status) });
  if (!body.length && !answer.whole) return Object.assign(file, { state: "silent", why: "no answer in time" });
  const bytes = sizeOf(answer);
  const { kind, w, h, gps } = headOf(body, answer.whole && bytes === body.length);
  Object.assign(file, { state: kind === "html" && file.from === "link" ? "page" : "ok", kind, bytes, w, h, gps });
  if (kind === "zip") file.zip = zipNames({ head: body, tail: await tailOf(way, file, answer), size: bytes });
}

// The last bytes of a ZIP, or null where the host gives no parts of a file.
async function tailOf(way, { url, bytes }, { status, body }) {
  if (status !== 206 || bytes <= body.length || way.usedUp()) return null;
  const from = bytes - Math.min(bytes, MOST.head);
  try {
    const range = `bytes=${from}-${bytes - 1}`;
    const answer = await way.get(url, { headers: { range, "accept-encoding": "identity" } });
    const right = answer.status === 206 && answer.headers["content-range"] === `bytes ${from}-${bytes - 1}/${bytes}`;
    return right && answer.whole ? answer.body : null;
  } catch {
    return null;
  }
}

// The text of a style sheet, or "" where none came.
async function sheetAt(way, address) {
  if (way.usedUp() || addressFault(address)) return "";
  try {
    const { status, body } = await way.get(address, { most: MOST.sheet });
    return status === 200 ? body.toString("utf8") : "";
  } catch {
    return "";
  }
}

// Asks for each file but those whose address is at fault, which say so from the start.
async function lookAtAll(way, files) {
  const waiting = files.filter(({ why }) => !why);
  const one = async () => {
    for (let file = waiting.shift(); file; file = waiting.shift()) if (!way.usedUp()) await lookAt(way, file);
  };
  await Promise.all(Array.from({ length: MOST.atOnce }, one));
}

// ─── the whole ────────────────────────────────────────────────────────────

// The files a check did not get to, as a line names them.
const namesOf = (files) => some(files.map(({ name }) => name), 6);

// Reads the page at `given` and what hangs on it: { address, at, page, said, files, inPart,
// notes }. `address` is where its redirects and a home page's link led, `at` that as a line
// has it, in a code span where the site chose it.
async function readWeb(given, { log = () => {}, now }) {
  const cannot = unready();
  if (cannot) throw refusal(cannot);
  const way = visitor(given);
  log("reading the page");
  let answer = await openPage(way, given);
  let read = await readWords(textOf(answer), answer.url, { now });
  let notes = [];
  const further = ledOn(given, answer.url);
  const first = shown(placeOf(given));
  // The first page of press.lanternfish.example is a press page.
  const isPress = /^(?:press|media|presse|newsroom|brand)\./i.test(new URL(answer.url).host);
  if (new URL(given).pathname === "/" && isRoot(new URL(answer.url)) && !isPress && !read.ended)
    ({ answer, read, notes } = await fromHome(way, answer, read, { now, given: first }));
  notes.unshift(...further);
  const load = (address) => sheetAt(way, address);
  const { page, said, ended } = await readWithSheets(read, textOf(answer), answer.url, { now, load });
  const why = [ended ? `its reader was ended after ${MOST.readTime / 1000} s` : "", cutWhy(answer.cut)].filter(Boolean).join(", and ");
  if (why) notes.push(partLine(why));
  const all = filesOf(page, answer.url);
  const files = all.slice(0, MOST.files).map((file) => ({ ...file, ...EMPTY_FILE, why: addressFault(file.url) }));
  if (all.length > files.length)
    notes.push(
      `${all.length} files hang on this page, and ${MOST.files} were looked at, those it links to first. ` +
        `Not looked at: ${namesOf(all.slice(files.length))}.`,
    );
  log(`asking for the first bytes of ${count(files.length, "file")}`);
  await lookAtAll(way, files);
  const unasked = files.filter(({ state, why }) => state === "not asked" && !why);
  if (unasked.length) {
    const [were, them] = unasked.length === 1 ? ["was", "it"] : ["were", "them"];
    notes.push(
      `${count(unasked.length, "file")} ${were} not asked for, as the time or the bytes of one check were used up: ` +
        `${namesOf(unasked)}. Try ${them} in a browser.`,
    );
  }
  const at = shown(placeOf(answer.url));
  return { address: answer.url, at: at === first ? at : quoted(at, 77), page, said, files, inPart: Boolean(why), notes };
}

module.exports = { readWeb, readWords, readWithSheets, partLine, textOf, MOST, EMPTY_FILE };
