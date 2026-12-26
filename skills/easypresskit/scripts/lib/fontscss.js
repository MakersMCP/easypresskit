"use strict";

// Reads a fonts.css as easyfontkit writes it, each @font-face with its file and the family of
// each role, and what the fonts.json beside it says of the licenses. easycarouselkit's
// lib/fontscss.js without the part that writes one. A fonts.css can come from anywhere, so
// nothing it names outside its own folder is opened, and what it names there is told by its
// first bytes (fontfile.js).

const fs = require("node:fs");
const path = require("node:path");
const { named, readText, readJson } = require("./files");
const { refusal } = require("./faults");
const { fontKind } = require("./fontfile");
const { oneLine } = require("./text");
const { withoutKeys } = require("./keys");

// The most a fonts.css and a fonts.json hold.
const TEXT_MOST = 4 * 1024 * 1024;
// The most faces read of one. A family of Google's for Japanese, Chinese or Korean has some
// 120 for each weight.
const FACES_MOST = 2000;

const RANGE = /^U\+[0-9a-f?]{1,6}(?:-[0-9a-f]{1,6})?(?:\s*,\s*U\+[0-9a-f?]{1,6}(?:-[0-9a-f]{1,6})?)*$/i;
const STRETCH = /^\d{1,3}(?:\.\d{1,2})?%(?: \d{1,3}(?:\.\d{1,2})?%)?$/;

const object = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const own = (value, name) => (object(value) && Object.hasOwn(value, name) ? value[name] : undefined);
const listOf = (value) => (Array.isArray(value) ? value : []);

// A fact of a kit's file as text on one line, not too long for one. "" for what is no text.
function factOf(value, most = 120) {
  const one = typeof value === "string" ? oneLine(value.slice(0, most * 4)) : "";
  return one.length > most ? `${one.slice(0, most - 3).trim()}...` : one;
}

// Two names of one family: the same but for case and the spaces around them.
const sameName = (a, b) => typeof a === "string" && typeof b === "string" && a.trim().toLowerCase() === b.trim().toLowerCase();

// A family's name as a page can have it, or "" for one no font has. It goes into the CSS of
// the page, so nothing that ends a string or a rule there can be in it.
const FAMILY = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.+&-]{0,59}$/u;
function familyOf(name) {
  const one = typeof name === "string" ? oneLine(name) : "";
  return FAMILY.test(one) ? one : "";
}

// ─── CSS, as far as a fonts.css goes ──────────────────────────────────────

// Its comments are out, and its blocks are taken with their declarations, split at a ; or a }
// that stands in no string, no url() and no comment, with the escapes of a string, an unquoted
// url and a name decoded. So a } in a string ends no rule, and a file named in
// url("files/a(1).woff2") is read as a browser reads it. One pass from the start to the end,
// so a file that never closes a string, a url() or a block is read once.

const SPACE = /^[ \t\n\f\r]$/;
const isSpace = (character) => SPACE.test(character || "");

// The character a backslash escape gives, the backslash standing before `from`:
// [character, index after the escape].
function escapeAt(text, from) {
  const digits = /^[0-9a-fA-F]{1,6}/.exec(text.slice(from, from + 6));
  if (digits) {
    let end = from + digits[0].length;
    if (text[end] === "\r" && text[end + 1] === "\n") end += 2;
    else if (isSpace(text[end])) end += 1;
    const point = parseInt(digits[0], 16);
    const none = point === 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff);
    return [none ? "\u{fffd}" : String.fromCodePoint(point), end];
  }
  if (from >= text.length) return ["", from];
  const one = String.fromCodePoint(text.codePointAt(from));
  return [one, from + one.length];
}

// The string that opens with the quote at `from`: [its text, index after its closing quote].
// A line break no backslash takes ends it, as it does in CSS, and so does the end of the text.
function stringAt(text, from) {
  const quote = text[from];
  let out = "";
  let at = from + 1;
  while (at < text.length) {
    if (text[at] === quote) return [out, at + 1];
    if (text[at] === "\n") return [out, at];
    if (text[at] !== "\\") out += text[at++];
    else if (text[at + 1] === "\n") at += 2;
    else {
      const [one, next] = escapeAt(text, at + 1);
      out += one;
      at = next;
    }
  }
  return [out, at];
}

// The url() whose bracket opens before `from`: [the address, index after its closing bracket].
function urlAt(text, from) {
  let at = from;
  while (isSpace(text[at])) at++;
  let out = "";
  if (text[at] === '"' || text[at] === "'") {
    [out, at] = stringAt(text, at);
    while (at < text.length && text[at] !== ")") at++;
    return [out, Math.min(at + 1, text.length)];
  }
  while (at < text.length && text[at] !== ")") {
    if (text[at] !== "\\") out += text[at++];
    else {
      const [one, next] = escapeAt(text, at + 1);
      out += one;
      at = next;
    }
  }
  return [out.trim(), Math.min(at + 1, text.length)];
}

// The parts of a value: each string, url() and name, decoded, and each comma, as
// { kind: "string" | "url" | "name" | ",", text }.
function partsOf(value) {
  const parts = [];
  let name = "";
  const add = (kind, text) => {
    if (name) parts.push({ kind: "name", text: name });
    name = "";
    if (kind) parts.push({ kind, text });
  };
  for (let at = 0; at < value.length; ) {
    const one = value[at];
    let text;
    if (one === '"' || one === "'") {
      [text, at] = stringAt(value, at);
      add("string", text);
    } else if (!name && /^url\(/i.test(value.slice(at, at + 4))) {
      [text, at] = urlAt(value, at + 4);
      add("url", text);
    } else if (one === "\\") {
      [text, at] = escapeAt(value, at + 1);
      name += text;
    } else {
      if (one === "," || isSpace(one)) add(one === "," ? "," : "", one);
      else name += one;
      at++;
    }
  }
  add();
  return parts;
}

// The first family a value names: a string, or names one after another, which CSS takes with
// a space between them. "" for anything else.
function firstFamily(value) {
  const parts = partsOf(value || "");
  const comma = parts.findIndex(({ kind }) => kind === ",");
  const first = comma < 0 ? parts : parts.slice(0, comma);
  if (first.length === 1 && first[0].kind === "string") return first[0].text;
  return first.every(({ kind }) => kind === "name") ? first.map(({ text }) => text).join(" ") : "";
}

// The blocks of a stylesheet, [{ prelude, declarations: Map }]: `prelude` is what stands
// before the {, and each value is kept by its name in small letters, the last of a name as
// CSS has it.
function blocksOf(css) {
  const blocks = [];
  const open = [];
  let text = "";
  const declare = () => {
    const colon = text.indexOf(":");
    if (open.length && colon > 0) open.at(-1).declarations.set(text.slice(0, colon).trim().toLowerCase(), text.slice(colon + 1).trim());
    text = "";
  };
  const take = (from, to) => {
    text += css.slice(from, to);
    return to;
  };
  for (let at = 0; at < css.length; ) {
    const one = css[at];
    if (one === "/" && css[at + 1] === "*") {
      const close = css.indexOf("*/", at + 2);
      at = close < 0 ? css.length : close + 2;
    } else if (one === '"' || one === "'") at = take(at, stringAt(css, at)[1]);
    else if (/^url\(/i.test(css.slice(at, at + 4)) && !/[\w-]/.test(css[at - 1] || "")) at = take(at, urlAt(css, at + 4)[1]);
    else if (one === "\\") at = take(at, at + 2);
    else {
      if (one === "{") {
        open.push({ prelude: text.trim(), declarations: new Map() });
        text = "";
      } else if (one === "}") {
        declare();
        if (open.length) blocks.push(open.pop());
      } else if (one === ";") declare();
      else text += one;
      at++;
    }
  }
  return blocks;
}

// ─── its faces ────────────────────────────────────────────────────────────

const WEIGHTS = new Map([["normal", 400], ["bold", 700], ["lighter", 300], ["bolder", 800]]);
function weightsOf(value) {
  const parts = String(value || "400").trim().toLowerCase().split(/\s+/);
  const weights = parts.map((one) => WEIGHTS.get(one) ?? Number(one)).filter((one) => one >= 1 && one <= 1000);
  return weights.length ? [Math.min(...weights), Math.max(...weights)] : [400, 400];
}

// A url() of fonts.css as a path: percent escapes decoded, or as it is where a % is no escape.
function pathOf(url) {
  const plain = url.replace(/[?#].*$/, "");
  try {
    return decodeURIComponent(plain);
  } catch {
    return plain;
  }
}

// A font file that fonts.css names, in its folder or under it and reached without a link:
// { file, name }, `file` being "" where there is none, or null for any other path, which is
// left out without looking at it.
function inKit(dir, given) {
  const full = given.includes("\0") ? dir : path.resolve(dir, given);
  const inside = path.relative(dir, full);
  if (!inside || inside === ".." || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) return null;
  const name = inside.split(path.sep).join("/");
  let at = dir;
  let stat = null;
  for (const part of inside.split(path.sep)) {
    at = path.join(at, part);
    try {
      stat = fs.lstatSync(at);
    } catch {
      return { file: "", name }; // not there, or a longer name than any can be
    }
    if (stat.isSymbolicLink()) return null;
  }
  return { file: stat.isFile() ? full : "", name };
}

// The files a run of faces names, each told by its first bytes once, as a file that holds
// every weight has a rule for each. `left` counts the faces that go without one, by reason.
function filesOf(dir) {
  const kinds = new Map();
  const left = { missing: new Set(), outside: 0, broken: new Set() };
  const kindOf = (file) => {
    if (!kinds.has(file)) kinds.set(file, fontKind(file));
    return kinds.get(file);
  };
  // The first file of a src that is a font: { path, name, ext, mime, format }, or null.
  const firstOf = (src) => {
    const urls = partsOf(src).filter(({ kind, text }) => kind === "url" && text && !/^(?:https?:|data:|\/\/)/i.test(text));
    const gone = [];
    for (const { text } of urls) {
      const found = inKit(dir, pathOf(text));
      if (!found) left.outside++;
      else if (!found.file) gone.push(found.name);
      else if (!kindOf(found.file)) left.broken.add(found.name);
      else return { path: found.file, name: found.name, ...kindOf(found.file) };
    }
    if (gone.length) left.missing.add(gone[0]);
    return null;
  };
  return { left, firstOf };
}

// One @font-face, or null where it names no family or no file. A range no browser takes is
// left out, as it would be there: the face then covers every letter it has.
function faceOf({ declarations }, firstOf) {
  const value = (name) => (declarations.get(name) || "").trim();
  const family = familyOf(firstFamily(value("font-family")));
  const file = family && firstOf(value("src"));
  if (!file) return null;
  const [range, stretch] = [value("unicode-range"), value("font-stretch")];
  return {
    family, ...file, weight: weightsOf(value("font-weight")), italic: /italic|oblique/i.test(value("font-style")),
    stretch: STRETCH.test(stretch) ? stretch : "", css: RANGE.test(range) ? range : "",
  };
}

// What a font folder holds, or a fonts.css by its own path:
//
//   faces     [{ family, path, name, ext, mime, format, weight: [100, 900], italic, stretch,
//             css }]: `path` whole, `name` from the folder, `css` its unicode-range or ""
//   roles     { heading: "Geist", body: "" }, the family each role names first
//   missing, broken   the names of font files that are not there, and that are none
//   outside   how many lead out of the folder
//   kit       what fonts.json holds, or null
function readFontsCss(given) {
  const stat = fs.statSync(given, { throwIfNoEntry: false });
  if (!stat) throw refusal(`There is no font folder ${named(withoutKeys(given))}; give the folder easyfontkit made`);
  const file = stat.isDirectory() ? path.join(given, "fonts.css") : given;
  if (!fs.lstatSync(file, { throwIfNoEntry: false }))
    throw refusal(`${named(given)} holds no fonts.css; give the folder easyfontkit made, or leave fonts out for the system's font`);
  if (file === given && !/\.css$/i.test(given))
    throw refusal(`${named(given)} is neither a font folder nor its fonts.css; give the folder easyfontkit made`);
  const blocks = blocksOf(readText(file, TEXT_MOST, "a fonts.css", { again: true }));
  const dir = path.dirname(path.resolve(file));
  const { left, firstOf } = filesOf(dir);
  const rules = blocks.filter(({ prelude }) => /^@font-face$/i.test(prelude)).slice(0, FACES_MOST);
  const faces = rules.map((rule) => faceOf(rule, firstOf)).filter(Boolean);
  const role = (name) => {
    const block = blocks.find(({ declarations }) => declarations.has(`--font-${name}`));
    return block ? familyOf(firstFamily(block.declarations.get(`--font-${name}`))) : "";
  };
  return {
    faces, roles: { heading: role("heading"), body: role("body") }, missing: [...left.missing], broken: [...left.broken],
    outside: left.outside, kit: kitBeside(dir),
  };
}

// fonts.json beside a fonts.css. One that is not there or cannot be read tells no license,
// and the fonts are used all the same.
function kitBeside(dir) {
  try {
    const kit = readJson(path.join(dir, "fonts.json"), TEXT_MOST, "a fonts.json", { again: true });
    return object(kit) ? kit : null;
  } catch (err) {
    if (err.faults) return null;
    throw err;
  }
}

// What fonts.json says of a family: { roles, status, name, maker }, or null where it does not
// know it. Its copyright and its basis are not taken: they can quote the font file, and a
// bought one may name its buyer there.
function familyIn(kit, family) {
  const entries = listOf(own(kit, "families"));
  const names = (entry) => [own(entry, "name"), ...listOf(own(entry, "cssNames"))];
  const entry = entries.find((one) => names(one).some((name) => sameName(name, family)));
  if (!entry) return null;
  const license = own(entry, "license");
  return {
    roles: listOf(own(entry, "roles")).filter((one) => typeof one === "string"),
    status: factOf(own(license, "status"), 20), name: factOf(own(license, "name")), maker: factOf(own(license, "maker")),
  };
}

// The families of fonts.json where it says of each that the site takes it from the visitor's
// computer and sends no file, else none.
function systemFamilies(kit) {
  const entries = listOf(own(kit, "families"));
  const isSystem = (entry) => factOf(own(own(entry, "license"), "status"), 20) === "system";
  return entries.length && entries.every(isSystem) ? entries.map((entry) => factOf(own(entry, "name"))).filter(Boolean) : [];
}

module.exports = { TEXT_MOST, readFontsCss, familyIn, systemFamilies, familyOf, sameName, factOf, object, own, listOf };
