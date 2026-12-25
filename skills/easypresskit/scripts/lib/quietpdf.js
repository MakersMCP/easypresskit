"use strict";

// A PDF of Chrome's that says of itself what the kit says and nothing of the computer it was
// made on: the title and the day stay, the names of the programs and the hour go, and the
// numbers the browser gave the parts of its page, which are others in every run, are counted
// from one. So the same words give the same file.
//
// All that is written over in place and nothing gets longer or shorter, so every offset of the
// file's table stays true; the fonts, which are packed anew, come last (quietfonts.js). What is
// changed is found by that table and never by a search through the file, as the words of a
// release could hold anything.

const { objectsOf } = require("./pdf");
const { quietFonts } = require("./quietfonts");

const refuse = (words) => {
  throw new Error(`The PDF Chrome wrote ${words}`);
};

// ─── what it says about itself ────────────────────────────────────────────

const PROGRAMS = new Set(["Creator", "Producer", "ModDate"]);
const ENTRY = /\s*\/([^\s()<>[\]{}/%]+)\s*(\((?:[^\\()]|\\[^])*\)|<[\da-f\s]*>)/giy;

// The entries of the dictionary that tells of the file: [{ name, value, from, to }], their
// places counted in the file.
function factsOf(objects) {
  const text = objects.textOf(objects.info);
  const open = /^\d+ 0 obj\s*<</.exec(text);
  if (!open) refuse("does not say what it is");
  const at = objects.at(objects.info);
  const facts = [];
  ENTRY.lastIndex = open[0].length;
  let end = ENTRY.lastIndex;
  for (let one; (one = ENTRY.exec(text)); end = ENTRY.lastIndex) {
    facts.push({ name: one[1], value: one[2], from: at + one.index, to: at + ENTRY.lastIndex });
  }
  if (!/^\s*>>/.test(text.slice(end))) refuse("tells of itself in a way that cannot be read");
  return facts;
}

// A string of the file as words: in brackets or in hex, two bytes a letter where it begins
// with their mark.
function wordsOf(value) {
  const signs = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
  const letter = (_, octal, sign) => (octal ? String.fromCharCode(parseInt(octal, 8) & 255) : (signs[sign] ?? sign));
  const bytes = value.startsWith("<")
    ? Buffer.from(value.slice(1, -1).replace(/\s/g, ""), "hex")
    : Buffer.from(value.slice(1, -1).replace(/\\(?:([0-7]{1,3})|([^]))/g, letter), "latin1");
  const isWide = bytes.length > 1 && bytes.length % 2 === 0 && bytes.readUInt16BE(0) === 0xfeff;
  return isWide ? bytes.subarray(2).swap16().toString("utf16le") : bytes.toString("latin1");
}

function quietFacts(pdf, objects, { title, day }) {
  const facts = factsOf(objects);
  const put = ({ from, to }, words) => void pdf.write(words.padEnd(to - from), from, "latin1");
  const told = facts.find(({ name }) => name === "Title");
  if (!told || wordsOf(told.value) !== title) refuse("does not have its title");
  for (const one of facts) if (PROGRAMS.has(one.name)) put(one, "");
  const made = facts.find(({ name }) => name === "CreationDate");
  if (made) put(made, `\n/CreationDate (D:${day.replace(/-/g, "")})`);
}

// ─── the numbers of its parts ─────────────────────────────────────────────

// The head of a table row has a name, "node00000123", that its cells call it by, and a tree
// lists all of them in order. The number is the browser's own count of the parts of all pages
// it has opened. In a string of the user's a bracket has a backslash before it, so none of
// these can be words.
const NAMED = /\/(?:ID|Headers|Names|Limits) ?(?:\[[^\]]*\]|\([^)]*\))/g;
const NUMBER = /\(node(\d{8})\)/g;
const DIGITS = "(node".length;

// Where each of these numbers stands in the file: [{ at, number }].
function numbersIn(objects) {
  const found = [];
  for (const object of objects.numbers()) {
    // Only what stands before the packed part of an object is text.
    const [text] = objects.textOf(object).split(/\bstream\r?\n/, 1);
    if (!text.includes("(node")) continue;
    for (const named of text.matchAll(NAMED)) {
      for (const one of named[0].matchAll(NUMBER)) {
        found.push({ at: objects.at(object) + named.index + one.index + DIGITS, number: one[1] });
      }
    }
  }
  return found;
}

// Each number becomes its place among all of them. The order stays what it was, so the tree,
// which has several leaves in a long table and is searched by it, stays a sorted one.
function quietNumbers(pdf, objects) {
  const found = numbersIn(objects);
  const order = [...new Set(found.map(({ number }) => number))].sort();
  const places = new Map(order.map((number, at) => [number, String(at + 1).padStart(8, "0")]));
  for (const { at, number } of found) pdf.write(places.get(number), at, "latin1");
}

// ─── both ─────────────────────────────────────────────────────────────────

// The PDF without the names of programs, the hour, the browser's numbers and what its fonts
// say of themselves. `title` is what its page is called, `day` the day the kit is of, "2027-02-01".
function quiet(pdf, { title, day }) {
  const objects = objectsOf(pdf);
  if (!objects || !Number.isInteger(objects.info)) refuse("is in another form than this kit reads");
  quietFacts(pdf, objects, { title, day });
  quietNumbers(pdf, objects);
  return quietFonts(pdf);
}

module.exports = { quiet };
