"use strict";

// Loaded with --require before the kit: one file of the kit is spoiled on its way to the disk,
// in the way OWN_FAULT names, as a mistake in the kit's own code would. What it looks at after
// has to find it.

const path = require("node:path");
const { readFileSync } = require("node:fs");
const folder = require("../../skills/easypresskit/scripts/lib/folder");

const EXIF = Buffer.from("ffe1000e457869660000", "hex");
const replaced = (find, by) => (bytes) => Buffer.from(bytes.toString("latin1").replace(find, by), "latin1");
// [which file, its bytes as they go to the disk]
const SPOILED = {
  word: [/index\.html$/, replaced(/<th scope="row">[^<]*<\/th>/, '<th scope="row"></th>')],
  // The page breaks no word, as where a browser would not.
  wide: [/press\.css$/, replaced(/overflow-wrap:anywhere/g, "overflow-wrap:normal")],
  link: [/index\.html$/, replaced('href="#facts"', 'href="#figures"')],
  camera: [/dusk\.jpg$/, (bytes) => Buffer.concat([bytes.subarray(0, 2), EXIF, Buffer.alloc(6), bytes.subarray(2)])],
  computer: [/press\.css$/, (bytes) => Buffer.concat([bytes, Buffer.from("/* /home/somebody/kit/press.css */")])],
  sheet: [/fact-sheet\.pdf$/, (bytes) => bytes.subarray(0, bytes.length / 2)],
  // As long as what it takes the place of, as a PDF is read by where its parts begin.
  program: [/fact-sheet\.pdf$/, replaced("/Lang (en)", "/Q(file:a)")],
  zip: [/\.zip$/, (piece) => Buffer.from(piece, 0).map((byte) => byte ^ 1)],
};

const { begin } = folder;
const [which, spoil] = SPOILED[process.env.OWN_FAULT] || [];
folder.begin = (plan) => {
  const run = begin(plan);
  const { write, open } = run;
  // Two files that no step of the kit knows of.
  if (process.env.OWN_FAULT === "stranger") write("press/lost.txt", Buffer.from("nobody leads here"));
  if (process.env.OWN_FAULT === "day") write("embargoed/lost.txt", Buffer.from("no day in its name"));
  if (!which) return run;
  run.write = (name, bytes) => write(name, which.test(name) ? spoil(Buffer.from(bytes)) : bytes);
  run.open = (name) => {
    const file = open(name);
    let pieces = 0;
    // One piece in the middle, so that what is written stays a ZIP.
    return which.test(name) ? { ...file, write: (piece) => file.write(++pieces === 4 ? spoil(piece) : piece) } : file;
  };
  return run;
};
