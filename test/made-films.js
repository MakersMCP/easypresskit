"use strict";

// Films to clean, made of the small one in fixtures/film.mp4 (moving stripes and a tone of
// two seconds, made with ffmpeg) by changing its boxes. Its tables stand behind its
// pictures, so that a table can grow and no picture moves.

const fs = require("node:fs");
const path = require("node:path");

const FILM = fs.readFileSync(path.join(__dirname, "fixtures", "film.mp4"));
const HOLDERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf"]);

const box = (type, ...parts) => {
  const body = Buffer.concat(parts.map((part) => (Buffer.isBuffer(part) ? part : Buffer.from(part, "latin1"))));
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length, 0);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, body]);
};
const numbers = (...all) => Buffer.concat(all.map((n) => Buffer.from([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])));

// A film as a tree, [{ type, body, inside }], and as bytes again.
function parsed(bytes) {
  const boxes = [];
  for (let at = 0; at < bytes.length; ) {
    const size = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    const body = Buffer.from(bytes.subarray(at + 8, at + size));
    boxes.push(HOLDERS.has(type) ? { type, inside: parsed(body) } : { type, body });
    at += size;
  }
  return boxes;
}
const written = (boxes) => Buffer.concat(boxes.map(({ type, body, inside }) => box(type, inside ? written(inside) : body)));
// The part of a tree by its names, the first of each.
const part = (boxes, ...names) =>
  names.reduce((at, name) => (Array.isArray(at) ? at : at.inside).find(({ type }) => type === name), boxes);
const tracks = (boxes) => part(boxes, "moov").inside.filter(({ type }) => type === "trak");

// The film with its tree changed.
function changed(change) {
  const boxes = parsed(FILM);
  change(boxes);
  return written(boxes);
}
// A track more, that says it holds `kind`.
const withTrack = (kind, from = 1) =>
  changed((boxes) => {
    const [more] = parsed(written([tracks(boxes)[from]]));
    part([more], "trak", "mdia", "hdlr").body.write(kind, 8, "latin1");
    part(boxes, "moov").inside.push(more);
  });
// Where each picture of the film begins and how long it is.
function pictures() {
  const [video] = tracks(parsed(FILM));
  const [sizes, first] = ["stsz", "stco"].map((name) => part([video], "trak", "mdia", "minf", "stbl", name).body);
  return { at: first.readUInt32BE(8), size: sizes.readUInt32BE(12) };
}

module.exports = { FILM, box, numbers, parsed, part, tracks, changed, withTrack, pictures };
