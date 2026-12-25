"use strict";

// lib/quietfonts.js: a PDF put together here with a font that says who bought it comes out with
// the font's four names, and every place its table tells is right again.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { LIB } = require("./helpers");
const { bought, NAMES, BUYER, TTF } = require("./made-fonts");
const { quietFonts } = require(path.join(LIB, "quietfonts"));
const { objectsOf } = require(path.join(LIB, "pdf"));
const { nameIds } = require(path.join(LIB, "nameless"));

const LONG = NAMES.map(([id, words]) => [id, words === BUYER ? `${BUYER} ${"and more ".repeat(300)}` : words]);
const packed = (font) => {
  const bytes = zlib.deflateSync(font);
  return `<</Filter /FlateDecode\n/Length ${bytes.length}\n/Length1 ${font.length}>> stream\n${bytes.toString("latin1")}\nendstream`;
};
// Two fonts between other objects, the table in two runs.
function pdfOf(...fonts) {
  const objects = ["<</Title (Water)>>", "<</Type /Catalog>>"];
  for (const font of fonts) objects.push(packed(font), `<</Type /FontDescriptor\n/FontFile2 ${objects.length + 1} 0 R>>`);
  objects.push("<</Last 1>>");
  let text = "%PDF-1.4\n";
  const rows = objects.map((body, at) => {
    const row = `${String(text.length).padStart(10, "0")} 00000 n \n`;
    text += `${at + 1} 0 obj\n${body}\nendobj\n`;
    return row;
  });
  const table = `xref\n0 2\n0000000000 65535 f \n${rows[0]}2 ${rows.length - 1}\n${rows.slice(1).join("")}`;
  const start = text.length;
  const trailer = `trailer\n<</Size ${rows.length + 1}\n/Root 2 0 R\n/Info 1 0 R>>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(text + table + trailer, "latin1");
}
function fontsIn(pdf) {
  const objects = objectsOf(pdf);
  assert.ok(objects, "the table is where the end says");
  for (const number of objects.numbers().slice(1)) assert.ok(objects.at(number) > 0, `object ${number} is where the table says`);
  return [...pdf.toString("latin1").matchAll(/\/FontFile2 (\d+) 0 R/g)].map(([, number]) => {
    const head = objects.textOf(Number(number));
    const from = objects.at(Number(number)) + head.indexOf("stream\n") + 7;
    const end = from + Number(/\/Length (\d+)/.exec(head)[1]);
    assert.equal(pdf.toString("latin1", end, end + 10), "\nendstream");
    return zlib.inflateSync(pdf.subarray(from, end));
  });
}

test("the names of a buyer go out of each font of a PDF, and the table still leads to every object", () => {
  const given = pdfOf(bought({ list: LONG }), bought({ list: LONG }));
  assert.ok(fontsIn(given).every((font) => font.includes(Buffer.from(BUYER, "utf16le").swap16())));
  const out = quietFonts(given);
  assert.ok(out.length < given.length);
  for (const font of fontsIn(out)) {
    assert.ok(nameIds(font).every((id) => [1, 2, 4, 6, 16, 17].includes(id)));
    assert.equal(font.length, bought({ list: LONG }).length);
  }
  assert.match(objectsOf(out).textOf(7), /\/Last 1/);
});

test("a PDF whose fonts have no other names stays as it is, one without a table of names too", () => {
  const plain = quietFonts(pdfOf(bought({ list: LONG })));
  assert.ok(quietFonts(plain).equals(plain));
  const outlines = pdfOf(Buffer.from("\x01\0\x04\x01 outlines alone", "latin1"));
  assert.ok(quietFonts(outlines).equals(outlines));
  assert.ok(TTF.length > 0);
});
