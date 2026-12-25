"use strict";

// A PDF whose fonts carry the four names a reader needs and nothing else their files say of
// themselves. The fonts of a call are made so before they are drawn with (fonts.js); this is
// for those of the computer, which Chrome puts in as they are, and one of which can have been
// bought by somebody too.
//
// A font is packed anew, so it gets another length: the length its object tells, the places in
// the table of the objects behind it and the place of that table are set with it.

const zlib = require("node:zlib");
const { objectsOf } = require("./pdf");
const { KEPT, nameless, nameIds } = require("./nameless");

const FONT = 64 * 1024 * 1024; // more than any font, unpacked

// Where the packed bytes of an object lie, and its length as it tells it: the kit goes on only
// with one that is written as Chrome writes it.
function packedAt(pdf, objects, number) {
  const from = objects.at(number);
  const [head, before, length] = /^([^]*?\/Length )(\d+)\b[^]*?>>\s*stream\r?\n/.exec(objects.textOf(number)) || [];
  if (from < 0 || !head || !/\/Filter \/FlateDecode\b/.test(head))
    throw new Error("A font in the PDF is written in another way than this kit reads");
  const start = from + Buffer.byteLength(head, "latin1");
  return { start, end: start + Number(length), length, lengthAt: from + before.length };
}

// The font with the four names alone, packed, or null where it has no others.
function packedWithout(pdf, { start, end }) {
  const font = zlib.inflateSync(pdf.subarray(start, end), { maxOutputLength: FONT });
  let ids;
  try {
    ids = nameIds(font);
  } catch {
    // The outlines of an OTF stand there alone, without a table of names.
    return null;
  }
  return ids.every((id) => KEPT.has(id)) ? null : zlib.deflateSync(nameless(font), { level: 9 });
}

// The PDF with `bytes` in the place of those from `start` to `end`.
function putIn(pdf, { start, end, length, lengthAt }, bytes) {
  const by = bytes.length - (end - start);
  const told = String(bytes.length);
  if (told.length > length.length) throw new Error("A font in the PDF got longer without its names");
  const head = Buffer.from(pdf.subarray(0, start));
  head.write(told.padEnd(length.length), lengthAt, "latin1");
  return moved(Buffer.concat([head, bytes, pdf.subarray(end)]), { after: start, by });
}

const ROW = /^\d{10}(?= \d{5} n)/;
// Sets each place behind `after` that the table and the end of the file tell by `by`.
function moved(pdf, { after, by }) {
  const tail = pdf.toString("latin1", pdf.length - 64);
  const [, before, place] = /^([^]*startxref\s+)(\d+)\s+%%EOF\s*$/.exec(tail);
  const table = Number(place) + by;
  const out = Buffer.concat([
    pdf.subarray(0, pdf.length - 64),
    Buffer.from(before + table + tail.slice(before.length + place.length), "latin1"),
  ]);
  const text = out.toString("latin1", table);
  let at = table + /^xref\s/.exec(text)[0].length;
  for (let run; (run = /^\d+ (\d+)\s/.exec(out.toString("latin1", at, at + 32))); ) {
    at += run[0].length;
    for (let row = 0; row < Number(run[1]); row++, at += 20) {
      const [old] = ROW.exec(out.toString("latin1", at, at + 20)) || [];
      if (old && Number(old) > after) out.write(String(Number(old) + by).padStart(10, "0"), at, "latin1");
    }
  }
  return out;
}

function quietFonts(pdf) {
  let out = pdf;
  for (const number of objectsOf(pdf).numbers()) {
    const objects = objectsOf(out);
    const [, font] = /\/FontFile[23]? (\d+) 0 R/.exec(objects.textOf(number).split(/\bstream\r?\n/, 1)[0]) || [];
    const place = font && packedAt(out, objects, Number(font));
    const bytes = place && packedWithout(out, place);
    if (bytes) out = putIn(out, place, bytes);
  }
  return out;
}

module.exports = { quietFonts };
