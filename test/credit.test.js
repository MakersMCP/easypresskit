"use strict";

// lib/credit.js: who took a picture and whose it is, read out of its file and written
// into the clean one.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { LIB, inTime } = require("./helpers");
const made = require("./made-pictures");
const { rightsOf, withCredit, creditFault } = require(path.join(LIB, "credit"));
const { fileFault } = require(path.join(LIB, "tight"));
const { partsOf } = require(path.join(LIB, "meta"));

const { latin, u16, exif, jpeg, app1, xmpPart, png, webp, lossless, riffPart, jpegPart, pngPart } = made;
const NONE = { creator: "", credit: "", rights: "", caption: "" };
const HEAD = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description rdf:about=""';
const elements = (inside, more = "") => `${HEAD}${more}>${inside}</rdf:Description></rdf:RDF></x:xmpmeta>`;
const row = (one) => `<rdf:li xml:lang="x-default">${one}</rdf:li>`;
const list = (name, ...items) => `<${name}><rdf:Alt>${items.map(row).join("")}</rdf:Alt></${name}>`;
const record = (number, words) => Buffer.concat([Buffer.from([0x1c, 2, number]), u16(Buffer.byteLength(words)), Buffer.from(words)]);
function iptc(...records) {
  const data = Buffer.concat(records);
  const long = Buffer.alloc(4);
  long.writeUInt32BE(data.length);
  const head = [latin("Photoshop 3.0\0"), latin("8BIM"), u16(0x0404), u16(0), long];
  return jpegPart(0xed, Buffer.concat([...head, data, Buffer.alloc(data.length & 1)]));
}

test("the words of a file are read from its XMP as elements, as attributes, from IPTC and from EXIF", () => {
  const rights = list("dc:rights", "© 2027 Tidewell &amp;amp; more");
  const inside = list("dc:creator", "Ada Lind", "Kai Tan") + rights + list("dc:description", "A lamp");
  const packet = Buffer.from(elements(inside, ' photoshop:Credit="Tidewell"')).toString("latin1");
  assert.deepEqual(rightsOf(jpeg({ before: [xmpPart(packet)] })), {
    creator: "Ada Lind, Kai Tan", credit: "Tidewell", rights: "© 2027 Tidewell &amp; more", caption: "A lamp",
  });
  assert.equal(rightsOf(jpeg({ before: [xmpPart(elements("<dc:creator>Ada Lind</dc:creator>"))] })).creator, "Ada Lind");
  const records = [record(80, "Ada Lind"), record(110, "Tidewell"), record(116, "© Tidewell"), record(120, "A lamp")];
  assert.deepEqual(rightsOf(jpeg({ before: [iptc(...records)] })), {
    creator: "Ada Lind", credit: "Tidewell", rights: "© Tidewell", caption: "A lamp",
  });
  const tiff = exif({ first: [[0x013b, "text", "Ada Lind\0"], [0x8298, "text", "Ada Lind 2027\0Tidewell\0"]] });
  assert.deepEqual(rightsOf(jpeg({ before: [app1(tiff)] })), { ...NONE, creator: "Ada Lind", rights: "Ada Lind 2027, Tidewell" });
  assert.equal(rightsOf(jpeg({ before: [app1(exif({ first: [[0x013b, "text", "Kai\0"]], little: true }))] })).creator, "Kai");
  assert.deepEqual(rightsOf(jpeg()), NONE);
});

test("a PNG's and a WebP's words are read as well, packed ones too", () => {
  const text = Buffer.from(elements(list("dc:rights", "© Ada Lind")));
  const part = (packed, bytes) => pngPart("iTXt", Buffer.concat([latin(`XML:com.adobe.xmp\0${packed ? "\x01" : "\0"}\0\0\0`), bytes]));
  assert.equal(rightsOf(png({ before: [part(false, text)] })).rights, "© Ada Lind");
  assert.equal(rightsOf(png({ before: [part(true, zlib.deflateSync(text))] })).rights, "© Ada Lind");
  assert.equal(rightsOf(webp({ flags: 4, more: [riffPart("XMP ", text)] })).rights, "© Ada Lind");
  const camera = exif({ first: [[0x013b, "text", "Kai Tan\0"]] });
  assert.equal(rightsOf(png({ before: [pngPart("eXIf", camera)] })).creator, "Kai Tan");
  // One that unpacks to more than is read has none.
  const bomb = zlib.deflateSync(Buffer.concat([text, Buffer.alloc(40e6, 32)]));
  assert.equal(rightsOf(png({ before: [part(true, bomb)] })).rights, "");
});

test("words of others are cleaned and cut", () => {
  const long = `Ada\u202e\u200b Lind\n${"x".repeat(900)}`;
  const { creator, rights } = rightsOf(jpeg({ before: [iptc(record(80, long), record(116, long))] }));
  assert.equal([...creator].length, 120);
  assert.equal([...rights].length, 500);
  assert.ok(!/[\u202e\u200b\n]/.test(creator + rights), JSON.stringify(creator.slice(0, 20)));
});

test("a text made to be read forever is read in no time", () => {
  const long = [
    "<x:xmpmeta ".repeat(75000), "<dc:creator>".repeat(70000), `<rdf:Description ${"a=".repeat(400000)}>`, "&amp;".repeat(160000),
  ];
  for (const text of long) {
    const bytes = webp({ flags: 4, more: [riffPart("XMP ", latin(text))] });
    assert.ok(inTime(200, () => rightsOf(bytes)), text.slice(0, 20));
  }
});

const WORDS = {
  creator: "Ada Lind", credit: 'Photo: Ada "Lind" & Co <x>', rights: "© 2027 Tidewell", caption: "ランプ, a lamp",
  terms: "Free for press use", url: "https://tidewell.example/press/",
};

test("the credit stands in the finished file, and reads as it was given", async () => {
  const { terms, url, ...own } = WORDS;
  for (const bytes of [jpeg({ before: [made.JFIF] }), png(), webp({ flags: 0 }), webp(), lossless()]) {
    const out = withCredit(bytes, WORDS);
    assert.deepEqual(rightsOf(out), own);
    assert.ok(out.includes(url) && out.includes(terms));
    assert.equal(await fileFault(out), "");
    assert.ok(partsOf(out).whole);
  }
  const { parts } = partsOf(withCredit(jpeg({ before: [made.JFIF] }), WORDS));
  assert.deepEqual(parts.slice(0, 3).map(({ name }) => name), ["JFIF", "XMP", "IPTC"]);
  // Programs that read no XMP read the records alone.
  const alone = jpeg({ before: [jpegPart(0xed, parts.find(({ name }) => name === "IPTC").body)] });
  assert.deepEqual(rightsOf(alone), own);
  const bare = jpeg();
  assert.ok(withCredit(bare, {}).equals(bare));
  // The head of a WebP says that words follow.
  assert.equal(withCredit(webp(), WORDS)[20] & 4, 4);
});

test("a credit with anything else in its part is told", () => {
  const out = withCredit(jpeg(), WORDS);
  const { parts } = partsOf(out);
  const [words, records] = [parts.find(({ name }) => name === "XMP"), parts.find(({ name }) => name === "IPTC")];
  assert.equal(creditFault("jpeg", words), "");
  assert.equal(creditFault("jpeg", records), "");
  const longer = words.body.toString().replace("</rdf:RDF>", '<rdf:Description xmpMM:History="x"/></rdf:RDF>');
  const more = { name: "XMP", body: Buffer.from(longer) };
  assert.equal(creditFault("jpeg", more), "more than the credit");
  const city = { name: "IPTC", body: Buffer.concat([records.body, record(90, "Utrecht")]) };
  assert.notEqual(creditFault("jpeg", city), "");
  assert.equal(creditFault("jpeg", { name: "EXIF", body: Buffer.alloc(0) }), null);
  assert.equal(creditFault("constructor", { name: "name", body: Buffer.alloc(0) }), null);
  assert.equal(creditFault("png", { name: "iTXt", body: latin("Comment\0\0\0\0\0by Ada") }), "words that are no credit");
});
