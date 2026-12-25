"use strict";

// lib/quietpdf.js on PDFs put together here: what a file says of itself, and the numbers of its
// parts. Chrome's own are held by letter.test.js.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { quiet } = require(path.join(LIB, "quietpdf"));

const DATE = "(D:20261224071500+00'00')";
const MADE_BY = "/Creator (HeadlessChrome/155 \\(X11\\))\n/Producer (Skia/PDF m155)";
const FACTS = `<</Title (Water)\n${MADE_BY}\n/CreationDate ${DATE}\n/ModDate ${DATE}>>`;
const ABOUT = { title: "Water", day: "2027-02-01" };

// A PDF of these objects, the first of which holds the facts.
function pdfOf(...objects) {
  let text = "%PDF-1.4\n";
  const rows = ["0000000000 65535 f \n"];
  objects.forEach((body, at) => {
    rows.push(`${String(text.length).padStart(10, "0")} 00000 n \n`);
    text += `${at + 1} 0 obj\n${body}\nendobj\n`;
  });
  const start = text.length;
  text += `xref\n0 ${rows.length}\n${rows.join("")}trailer\n<</Size ${rows.length}\n/Root 2 0 R\n/Info 1 0 R>>\n`;
  text += `startxref\n${start}\n%%EOF\n`;
  return Buffer.from(text, "latin1");
}

test("the programs and the hour go, the title and the day stay, and the file is as long as it was", () => {
  const pdf = pdfOf(FACTS, "<</Type /Catalog>>");
  const out = quiet(Buffer.from(pdf), ABOUT);
  const text = out.toString("latin1");
  assert.equal(out.length, pdf.length);
  for (const gone of ["Chrome", "Skia", "0715", "ModDate"]) assert.ok(!text.includes(gone), gone);
  assert.ok(text.includes("/Title (Water)") && text.includes("/CreationDate (D:20270201)"));
  assert.ok(text.endsWith(pdf.toString("latin1").split("endobj\n").slice(1).join("endobj\n")));
});

test("the browser's numbers are counted from one in their order, in names alone and never in words or packed bytes", () => {
  const head = (id) => `<</Type /StructElem /ID (node${id})>>`;
  const cell = "<</A <</O /Table /Headers [(node00000731) (node00000044)]>> /ActualText (\\(node00000731\\) stays)>>";
  const leaf = "<</Limits [(node00000044) (node00000731)] /Names [(node00000044) 2 0 R (node00000731) 3 0 R]>>";
  const packed = "<</Length 20>> stream\n/ID (node00000731)..\nendstream";
  const text = quiet(pdfOf(FACTS, head("00000731"), head("00000044"), cell, leaf, packed), ABOUT).toString("latin1");
  assert.ok(text.includes("/ID (node00000002)") && text.includes("/ID (node00000001)"));
  assert.ok(text.includes("/Headers [(node00000002) (node00000001)]"));
  assert.ok(text.includes("/Limits [(node00000001) (node00000002)] /Names [(node00000001) 2 0 R (node00000002) 3 0 R]"));
  assert.ok(text.includes("\\(node00000731\\) stays") && text.includes("stream\n/ID (node00000731)"));
});

test("a title in letters beyond Latin is read in both ways a PDF writes it, and another title is an error", () => {
  const title = "Tidewell \u6c34 (2027)";
  const hex = Buffer.from(title, "utf16le").swap16().toString("hex");
  assert.ok(quiet(pdfOf(FACTS.replace("(Water)", `<FEFF${hex}>`)), { ...ABOUT, title }));
  assert.ok(quiet(pdfOf(FACTS.replace("(Water)", "(Water \\(wells\\) \\101)")), { ...ABOUT, title: "Water (wells) A" }));
  assert.throws(() => quiet(pdfOf(FACTS), { ...ABOUT, title: "Salt" }), /does not have its title/);
});

test("a PDF whose facts cannot be read is an error and never given back as it was", () => {
  for (const wrong of [FACTS.replace("(Skia/PDF m155)", "9 0 R"), "[]", FACTS.replace(">>", "")])
    assert.throws(() => quiet(pdfOf(wrong), ABOUT), /^Error: The PDF Chrome wrote /);
  assert.throws(() => quiet(Buffer.from("%PDF-1.7\n"), ABOUT), /in another form/);
});
