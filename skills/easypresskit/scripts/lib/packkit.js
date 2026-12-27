"use strict";

// The ZIP for writers and press-page.zip, each read back from the disk and held against the
// files it was made from, and the two pictures to look at before the kit goes on.

const { createHash } = require("node:crypto");
const { cssOf } = require("./look");
const { withWholeSigns } = require("./signs");
const { shootPage, shootPrints } = require("./shots");
const { writeZip, readZip } = require("./zip");
const { besideOf } = require("./checkkit");
const { digest } = require("./files");

async function pack(job) {
  const { look, run, web, log, studio } = job;
  log("Packing the ZIP");
  const zip = `${web}/${look.files.zip}`;
  packed(job, zip, job.entries);
  job.zipSize = run.files().find(({ file }) => file === zip).bytes;
  log("Drawing the pictures to look at");
  // The page asks each reader's computer for its first font. This one's can lack letters, or
  // set the stroke of a ≠ beside it, and then the picture shows the page as a computer that has
  // them does.
  const { isWholeOnPaper: whole, signs } = look;
  const drawn = () => ({ "press.css": { bytes: Buffer.from(cssOf({ ...look, whole, shownSigns: signs })), mime: "text/css" } });
  const files = { ...besideOf(job), ...(whole || signs.css ? drawn() : {}) };
  const html = withWholeSigns(run.read(`${web}/index.html`).toString("utf8"));
  const shot = await shootPage(studio, { html, beside: files });
  run.write("page.jpg", shot.bytes);
  job.shown = shot.shown;
  const prints = [job.sheet, job.letter].filter(Boolean).map((one) => one.prints);
  if (prints.length) run.write("prints.jpg", await shootPrints(studio, prints));
  if (job.call.pageZip && !job.running) packPage(job);
}

// Writes a ZIP and reads it back: each entry has to be the file it came from.
function packed({ run, asOf }, name, entries) {
  const out = run.open(name);
  writeZip(out, entries, { day: asOf });
  const written = out.end();
  const back = readZip({ size: written.bytes, read: (from, to) => run.readPart(name, from, to) });
  const wrong = back.length !== entries.length || back.some((one) => {
    const from = entries.find((entry) => entry.name === one.name);
    return !from || digestOf(run, name, one.from, one.size) !== (from.bytes ? digest(from.bytes) : digestOf(run, from.file, 0, from.size));
  });
  if (wrong) throw new Error(`${name} does not hold what was put into it`);
}

// The SHA-256 of a part of a file, read in pieces.
const PIECE = 1 << 24;
function digestOf(run, file, from, long) {
  const sum = createHash("sha256");
  for (let at = 0; at < long; at += PIECE) sum.update(run.readPart(file, from + at, from + Math.min(long, at + PIECE)));
  return sum.digest("hex");
}

// press-page.zip in place of press/, with what a writer gets by mail beside it.
function packPage(job) {
  const { run, look } = job;
  const inside = run.files().filter(({ file }) => file.startsWith("press/"));
  const entries = inside.map(({ file, bytes }) => ({ name: file, file, size: bytes, read: (from, to) => run.readPart(file, from, to) }));
  packed(job, "press-page.zip", entries);
  for (const file of [look.files.zip, look.files.sheet, look.files.releasePdf].filter(Boolean)) {
    // A piece at a time, as the ZIP for writers holds every picture and can be gigabytes.
    const { bytes: long } = inside.find((one) => one.file === `press/${file}`);
    const out = run.open(file);
    for (let at = 0; at < long; at += PIECE) out.write(run.readPart(`press/${file}`, at, Math.min(long, at + PIECE)));
    out.end();
  }
  run.setAside("press");
  job.inPage = inside;
}

module.exports = { pack, packPage };
