"use strict";

// The same as cmapcut.js for a WOFF2, which packs all tables of a font into one piece: it is
// unpacked, the table of letters is put in anew, and it is packed again. Every other table
// and its row in the head stay as they are, so nothing here has to know how a WOFF2 writes
// the outlines of letters in another way.

const zlib = require("node:zlib");
const { tableWithoutForms } = require("./cmapcut");
const { unpackWoff2 } = require("./nameless");

const CMAP = 0; // the number a WOFF2 has for the table of letters
const PLACES = { whole: 8, unpacked: 16, packed: 20, more: 24, head: 48 };

// A number as a WOFF2 writes one, seven bits in a byte.
function numberIn(value) {
  const bytes = [value & 127];
  for (let left = value >>> 7; left; left >>>= 7) bytes.unshift((left & 127) | 128);
  return Buffer.from(bytes);
}
const filled = (length) => length + (-length & 3);

// The font without the ready made Arabic forms, or the very font it was given where it has
// none of them.
function woff2WithoutForms(font) {
  const { start, tables, raw } = unpackWoff2(font);
  const letters = tables.find(({ tag }) => tag === CMAP || tag === "cmap");
  const table = letters && tableWithoutForms(raw.subarray(letters.from, letters.to));
  if (!table) return font;
  // The row of the table: a byte, its name where it is not told by a number, and its length.
  const [row] = letters.row;
  if (font[row] >> 6 !== 0) throw new Error("The font has its table of letters in a form that is not known");
  const named = (font[row] & 63) === 63 ? 5 : 1;
  const rows = Buffer.concat([
    font.subarray(PLACES.head, row + named), numberIn(table.length), font.subarray(letters.row[1], start),
  ]);
  const { BROTLI_PARAM_MODE, BROTLI_MODE_FONT, BROTLI_PARAM_QUALITY } = zlib.constants;
  const body = zlib.brotliCompressSync(Buffer.concat([raw.subarray(0, letters.from), table, raw.subarray(letters.to)]), {
    params: { [BROTLI_PARAM_MODE]: BROTLI_MODE_FONT, [BROTLI_PARAM_QUALITY]: 9 },
  });
  const head = Buffer.from(font.subarray(0, PLACES.head));
  const long = PLACES.head + rows.length + body.length;
  head.writeUInt32BE(filled(long), PLACES.whole);
  head.writeUInt32BE(head.readUInt32BE(PLACES.unpacked) - filled(letters.to - letters.from) + filled(table.length), PLACES.unpacked);
  head.writeUInt32BE(body.length, PLACES.packed);
  head.fill(0, PLACES.more); // a version and further data, which are left out
  return Buffer.concat([head, rows, body, Buffer.alloc(filled(long) - long)]);
}

module.exports = { woff2WithoutForms };
