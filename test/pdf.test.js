"use strict";

// lib/pdf.js on files put together here: which entries go, what stays as it is, and the words
// of each page. A PDF of Chrome's own is held by chrome-print.test.js.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { LIB } = require("./helpers");
const { pagesOf, withoutOrigin } = require(path.join(LIB, "pdf"));

const DATE = "(D:20261224071500+00'00')";
const CHROME = "(Mozilla/5.0 \\(X11; Linux x86_64\\) HeadlessChrome/155)";
const FACTS = `<</Title (Water)\n/Creator ${CHROME}\n/Producer (Skia/PDF m155)\n/CreationDate ${DATE}\n/ModDate ${DATE}>>`;

// A PDF of these objects with its table and its trailer, `info` naming the facts' object.
function pdfOf(objects, { info = "/Info 1 0 R", table = (rows) => `xref\n0 ${rows.length}\n${rows.join("")}`, end = "\n%%EOF\n" } = {}) {
  let text = "%PDF-1.4\n";
  const rows = ["0000000000 65535 f \n"];
  objects.forEach((body, at) => {
    rows.push(`${String(text.length).padStart(10, "0")} 00000 n \n`);
    text += `${at + 1} 0 obj\n${body}\nendobj\n`;
  });
  const start = text.length;
  text += `${table(rows)}trailer\n<</Size ${rows.length}\n/Root 2 0 R\n${info}>>\nstartxref\n${start}${end}`;
  return text;
}
const gone = (text) => withoutOrigin(Buffer.from(text, "latin1")).toString("latin1");
const spaces = (text) => " ".repeat(text.length);

test("when a PDF was made and by what goes, as many spaces in its place, and all else stays", () => {
  const text = pdfOf([FACTS, "<</Type /Catalog>>"]);
  let wanted = text;
  for (const entry of [`\n/Creator ${CHROME}`, `\n/CreationDate ${DATE}`, `\n/ModDate ${DATE}`])
    wanted = wanted.replace(entry, spaces(entry));
  assert.notEqual(wanted, text);
  assert.equal(gone(text), wanted);
  assert.equal(gone(gone(text)), wanted);
  const hex = pdfOf(["<</Creator <FEFF0043>/Title <FEFF0057>>>"]);
  assert.equal(gone(hex), hex.replace("/Creator <FEFF0043>", spaces("/Creator <FEFF0043>")));
});

test("the facts are found by the table and never by a search: what looks like them elsewhere stays", () => {
  const other = `<</Title (a page about /CreationDate ${DATE.replace(/[()]/g, "\\$&")})/ModDate ${DATE}>>`;
  const early = pdfOf([other, FACTS, "<<>>"], { info: "/Info 2 0 R" });
  const got = gone(early);
  assert.ok(got.includes(other));
  assert.equal(got.split("/CreationDate").length, 2);
  // The table may come in runs of objects, and the one asked for stand in a later one.
  const runs = (rows) => `xref\n0 1\n${rows[0]}1 ${rows.length - 1}\n${rows.slice(1).join("")}`;
  assert.equal(gone(pdfOf([other, FACTS], { info: "/Info 2 0 R", table: runs })).split("/CreationDate").length, 2);
  // A title that holds an entry's name keeps it.
  const title = pdfOf([`<</Title (/ModDate ${DATE.replace(/[()]/g, "\\$&")})/ModDate ${DATE}>>`]);
  assert.equal(gone(title), title.replace(`/ModDate ${DATE}>>`, `${spaces(`/ModDate ${DATE}`)}>>`));
});

test("a PDF whose facts are not found or not in plain text stays as it is, and none is an error", () => {
  const others = [
    "",
    "%PDF-1.4\n",
    "startxref\n9\n%%EOF",
    "startxref\n99999999999999999999\n%%EOF",
    pdfOf([FACTS], { info: "" }),
    pdfOf([FACTS], { info: "/Info 7 0 R" }),
    pdfOf([FACTS], { info: "/Info 0 0 R" }),
    pdfOf([FACTS], { end: "9\n%%EOF" }),
    pdfOf([FACTS], { end: "" }),
    pdfOf([FACTS], { table: () => "1 0 obj <</Type /XRef>>\n" }),
    pdfOf([FACTS, "<<>>"], { info: "/Info 2 0 R" }),
    pdfOf([FACTS, FACTS], { table: (rows) => `xref\n0 2\n${rows[0]}${rows[2]}` }),
    pdfOf([FACTS.replace("/Producer (Skia/PDF m155)", "/Producer 9 0 R")]),
    pdfOf([FACTS.replace("/Producer (Skia/PDF m155)", "/Producer (Skia (PDF) m155)")]),
    pdfOf([FACTS.replace(/>>$/, "")]),
  ];
  for (const text of others) assert.equal(gone(text), text, text.slice(0, 200));
});

// A page of 100 by 200 with this drawing on it, and a stream as Chrome writes one.
const page = (contents, box = "0 0 100 200", more = "") => `<</Type /Page\n/MediaBox [${box}]\n${more}/Contents ${contents} 0 R>>`;
const stream = (drawing, more = "") => {
  const packed = zlib.deflateSync(drawing).toString("latin1");
  return `<<${more}/Filter /FlateDecode\n/Length ${packed.length}>> stream\n${packed}\nendstream`;
};
const CATALOG = "<</Type /Catalog\n/Pages 3 0 R>>";
const words = (text) => pagesOf(Buffer.from(text, "latin1"));
// The table of a font: codes of two bytes, 0041 for A and on, 0100 for the two letters fi,
// and one for a sign beyond the first 65,536.
const LETTERS = [
  "1 begincodespacerange",
  "<0000> <FFFF>",
  "endcodespacerange",
  "3 beginbfchar",
  "<0020> <0020>",
  "<0100> <00660069>",
  "<0101> <D83DDE00>",
  "endbfchar",
  "2 beginbfrange",
  "<0041> <005A> <0041>",
  "<0061> <007A> <0061>",
  "endbfrange",
].join("\n");
const code = (text) => `<${[...text].map((letter) => letter.charCodeAt(0).toString(16).padStart(4, "0")).join("")}>`;

test("the words of each page are read through the tables of its fonts, in the order of the pages, with its sides", () => {
  const first = [
    "BT",
    "/F1 12 Tf",
    "1 0 0 -1 5 20 Tm",
    `${code("Lantern")} Tj`,
    "7.5 0 Td",
    "<0100> Tj",
    `${code("sh ")} Tj`,
    "ET",
    "/NonStruct <</MCID 1 >>BDC",
    "BT",
    `[${code("O")} -20 ${code("ne")}] TJ`,
    "ET",
    "EMC",
    "BT",
    "<0101> Tj",
    "ET",
    "",
  ].join("\n");
  const file = pdfOf([
    FACTS,
    CATALOG,
    "<</Type /Pages\n/Kids [4 0 R 5 0 R]\n/Count 3>>",
    "<</Type /Pages\n/Kids [6 0 R 7 0 R]\n/Count 2>>",
    page(8, "0 0 595 842", "/Resources <</Font <</F9 11 0 R>>>>\n"),
    page(9, undefined, "/Resources <</Font <</F1 11 0 R>>>>\n"),
    page(10),
    stream(`BT /F9 9 Tf ${code("Last")} Tj ET`),
    stream(first),
    stream("0 0 100 200 re f"),
    "<</Type /Font\n/ToUnicode 12 0 R>>",
    stream(LETTERS),
  ]);
  assert.deepEqual(words(file), [
    { width: 100, height: 200, words: "Lanternfish\nOne\n\u{1f600}" },
    { width: 100, height: 200, words: "" },
    { width: 595, height: 842, words: "Last" },
  ]);
});

test(
  "words that are drawn from their last letter, letters with words of their own beside them and a drawing " +
    "inside the page are read as they are copied out",
  () => {
    const drawing = [
      "/F1 9 Tf",
      `/ReversedChars BMC ${code("nretnaL")} Tj /Span<</ActualText <FEFF0078>>> BDC ${code("qq")} Tj EMC EMC`,
      `BT /Span<</ActualText (f\\(i\\051)>> BDC ${code("z")} Tj EMC ET`,
      "/X5 Do",
      `BT ${code("C")} Tj ET`,
      "BT <0999> Tj ET",
    ].join("\n");
    const file = pdfOf([
      FACTS,
      CATALOG,
      "<</Type /Pages\n/Kids [4 0 R]>>",
      page(5, undefined, "/Resources <</XObject <</X5 6 0 R>>\n/Font <</F1 7 0 R>>>>\n"),
      stream(drawing),
      stream(
        `BT /F2 9 Tf ${code("B")} Tj ET /X5 Do`,
        "/Type /XObject\n/Subtype /Form\n/Resources <</Font <</F2 7 0 R>>\n/XObject <</X5 6 0 R>>>>\n",
      ),
      "<</Type /Font\n/ToUnicode 8 0 R>>",
      stream(LETTERS),
    ]);
    const [{ words: read }] = words(file);
    assert.equal(read.split("\n")[0], "xLantern");
    assert.equal(read.split("\n")[1], "f(i)");
    // A drawing that puts in itself comes to an end.
    assert.deepEqual([...new Set(read.split("\n").slice(2))], ["B", "C", "\ufffd"]);
  },
);

test("a sign of several letters keeps them in their order where the words are drawn from their last letter", () => {
  const beside = "/Span<</ActualText <FEFF00660069>>> BDC <0999> Tj EMC";
  const drawing = [
    `${code("sec")} Tj <0100> Tj ${code("fo")} Tj`,
    `[${code("sec")} -20 <0100> ${code("fo")}] TJ`,
    `${code("sec")} Tj ${beside} ${code("fo")} Tj`,
  ].map((drawn) => `BT /F1 9 Tf /ReversedChars BMC ${drawn} EMC ET`);
  const file = pdfOf([
    FACTS,
    CATALOG,
    "<</Type /Pages\n/Kids [4 0 R]>>",
    page(5, undefined, "/Resources <</Font <</F1 6 0 R>>>>\n"),
    stream(drawing.join("\n")),
    "<</Type /Font\n/ToUnicode 7 0 R>>",
    stream(LETTERS),
  ]);
  assert.deepEqual(words(file)[0].words.split("\n"), ["offices", "offices", "offices"]);
  // As many programs copy it: the letters of the one sign the other way round.
  assert.deepEqual(pagesOf(Buffer.from(file, "latin1"), { turned: true })[0].words.split("\n"), ["ofifces", "ofifces", "ofifces"]);
});

test("a PDF that is written another way tells no words, and none is an error", () => {
  const pages = (kid, ...more) => pdfOf([FACTS, CATALOG, `<</Type /Pages\n/Kids [${kid}]>>`, ...more]);
  const others = [
    "",
    pdfOf([FACTS]),
    pages("9 0 R"),
    pages("4 0 R", "<</Type /Page\n/MediaBox [0 0 100 200]>>"),
    pages("4 0 R", page(5)),
    pages("4 0 R", page(5, "0 0 a b"), stream("q Q")),
    pages("4 0 R", page(5), "<</Length 3>> stream\nq Q\nendstream"),
    pages("4 0 R", page(5), stream("q Q").replace(/stream\n[^]{4}/, "stream\nnone")),
  ];
  for (const text of others) assert.equal(words(text), null, text.slice(0, 300));
});
