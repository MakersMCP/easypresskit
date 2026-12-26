"use strict";

// What a run is stopped by before it makes anything: a value of the call, or words
// and files that have to be put right. Such a stop has the exit code 2, tells every
// fault at once, and leaves nothing written. Any other error is a failure of the run,
// with exit code 1.
//
// A fault is { words, file, line }: what is wrong and what to do, without a period at
// its end; the text it stands in as the answer names it, "press.md", or null for a
// value of the call; and its line there from 1, or null. It never quotes a value the
// kit read from a file (kit lessons 3.25), but for headings, labels, names of files
// and the release's own embargo line.

// The most faults one answer tells.
const MOST = 20;

const fault = (words, { file = null, line = null } = {}) => ({ words, file, line });

// Where a fault is, as "press.md line 9", "press.md" or "".
const place = ({ file, line }) => [file, line === null ? "" : `line ${line}`].filter(Boolean).join(" ");
const say = (one) => [place(one), one.words].filter(Boolean).join(": ");

// Text by text in the order each was first named, and by its lines in one; those of
// the call, which are of no text, last, as they can be long and the words are what a
// person reads on from. Faults of one place keep the order they were found in.
function inOrder(faults) {
  const files = [...new Set(faults.map((one) => one.file))].filter((file) => file !== null);
  const at = (file) => (file === null ? files.length : files.indexOf(file));
  return faults
    .map((one, found) => ({ one, found }))
    .sort((a, b) => at(a.one.file) - at(b.one.file) || (a.one.line || 0) - (b.one.line || 0) || a.found - b.found)
    .map(({ one }) => one);
}

// Each once: two builders can look at one line for the same thing.
function told(faults) {
  const all = [...new Set(inOrder(faults).map(say))];
  return all.length > MOST ? [...all.slice(0, MOST), `and ${all.length - MOST} more`] : all;
}

// All of them on one line, as another program gets them, which judges a call with
// build() and has no room for a list.
const oneLine = (faults) => told(faults).join("; ");

// All of them as a run of the kit prints them, a list of lines. One of the call alone
// stands by itself, as every refusal of the siblings does. `nothing` is what did not
// happen: "Nothing was made", or "Nothing was read" for a check.
function asList(faults, nothing = "Nothing was made") {
  const lines = told(faults);
  if (lines.length === 1 && !place(faults[0])) return lines;
  const all = new Set(faults.map(say)).size;
  return [`${nothing}. ${all === 1 ? "1 thing has" : `${all} things have`} to change:`, ...lines.map((line) => `- ${line}`)];
}

class Faults extends Error {
  constructor(faults) {
    super(oneLine(faults));
    this.name = "Faults";
    this.faults = faults;
  }
}

// One fault alone, to be thrown.
const refusal = (words, at) => new Faults([fault(words, at)]);

// What a run says about work that went well. `about` is the part of the answer it
// stands in, which report.js orders them by:
//
//   lifted  the very first line: an embargo that this call lifts before its hour
//   hold    what can keep the kit from going online: an embargo in the words, an earlier kit
//   first   what else to read first: the brand's font without a file, no press contact
//   read    how press.md was read: remarks left out, settings, unseen characters
//   gap     not given, and writers look for it
//   ask     ask or look
//   days    days still to come
//   out     taken out of the files
//   new     what is new since the earlier kit
//   files   of the files made: a sheet that is too full, a film over 25 MB
//
// `once`: a question that is not put again where an earlier kit put it in the same words.
const ABOUT = ["lifted", "hold", "first", "read", "gap", "ask", "days", "out", "new", "files"];
function note(about, words, { file = null, line = null, once = false } = {}) {
  if (!ABOUT.includes(about)) throw new Error(`no note is about ${about}`);
  return { about, words, file, line, ...(once ? { once } : {}) };
}

// Runs a step whose faults are told together with those of the others, and gives what
// it gives, or null where it found some it could not go on with.
async function gather({ faults }, step) {
  try {
    return await step();
  } catch (err) {
    if (!err.faults) throw err;
    faults.push(...err.faults);
    return null;
  }
}

// Throws all faults found, where there are any.
function stopAt(faults) {
  if (faults.length) throw new Faults(faults);
}

module.exports = { MOST, ABOUT, fault, note, Faults, refusal, gather, stopAt, oneLine, asList };
