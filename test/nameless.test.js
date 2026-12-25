"use strict";

// lib/nameless.js: a font without anybody's words, in each of its four kinds.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const test = require("node:test");
const { LIB } = require("./helpers");
const { TTF, BUYER, tables, fontOf, names, bought, woff, woff2 } = require("./made-fonts");
const { nameless, nameIds, fromWoff } = require(path.join(LIB, "nameless"));

const KEPT = [1, 2, 4, 6, 16, 17];
// Whether bytes hold the buyer in either way a font writes letters.
const holds = (bytes, words) => bytes.includes(Buffer.from(words, "latin1")) || bytes.includes(Buffer.from(words, "utf16le").swap16());
const nameOf = (font) => tables(font).find(({ tag }) => tag === "name").body;

test(
  "of a TTF, an OTF, a WOFF and a WOFF2 all names go but family, style, whole name and PostScript name, " +
    "and nothing of the others is left anywhere",
  () => {
    const font = bought();
    assert.ok(holds(font, BUYER));
    assert.deepEqual(nameIds(font), [0, 1, 2, 3, 4, 5, 6, 13, 16, 17, 256]);
    for (const given of [font, bought({ flavor: "OTTO" }), woff(font), woff2(font)]) {
      const out = nameless(given);
      assert.deepEqual(nameIds(out), KEPT);
      // A WOFF2 stays one, and the others are what their tables were.
      const packed = out.toString("latin1", 0, 4) === "wOF2";
      const bytes = packed ? zlib.brotliDecompressSync(out.subarray(startOf(out), startOf(out) + out.readUInt32BE(20))) : out;
      for (const words of ["Ada", "Licensed", "7731", "Copyright", "Version"]) assert.equal(holds(bytes, words), false, words);
      assert.ok(holds(bytes, "Lantern-Regular"));
    }
  },
);
// Where the packed bytes of the made WOFF2 begin, behind its rows of one, two or more bytes.
function startOf(font) {
  let at = 48;
  for (let n = font.readUInt16BE(12); n > 0; n--) {
    const flags = font[at++];
    if ((flags & 63) === 63) at += 4;
    while (font[at++] & 128);
  }
  return at;
}

test("no other table changes, its sums are true, and the table of names is as long as it was", () => {
  const font = bought();
  const before = tables(font);
  const after = tables(nameless(font));
  assert.deepEqual(
    after.map(({ tag }) => tag),
    before.map(({ tag }) => tag),
  );
  before.forEach(({ tag, body, sum }, n) => {
    if (tag !== "name") return assert.ok(after[n].body.equals(body) && after[n].sum === sum, tag);
    assert.equal(after[n].body.length, body.length);
    let own = 0;
    const filled = Buffer.concat([after[n].body, Buffer.alloc(-body.length & 3)]);
    for (let at = 0; at < filled.length; at += 4) own = (own + filled.readUInt32BE(at)) >>> 0;
    assert.equal(after[n].sum, own);
  });
  // A WOFF gives the TTF it was made of, but for the fonts' own order of things.
  assert.ok(
    fromWoff(woff(font))
      .subarray(12 + 16 * before.length)
      .equals(font.subarray(12 + 16 * before.length)),
  );
});

test(
  "a signature, which names who made the file, goes with the names, and so do bytes between and behind the " + "tables that no table names",
  () => {
    const signed = bought({ more: [{ tag: "DSIG", body: Buffer.from(`signed for ${BUYER}`) }] });
    assert.equal(holds(nameless(signed), "Ada"), false);
    assert.equal(holds(nameless(Buffer.concat([bought(), Buffer.from(BUYER)])), "Ada"), false);
    const list = tables(bought());
    const loose = Buffer.concat([list[0].body, Buffer.alloc(-list[0].body.length & 3), Buffer.from(`${BUYER}   `)]);
    // The first table is said to end before the buyer's name.
    const font = fontOf([{ ...list[0], body: loose }, ...list.slice(1)]);
    font.writeUInt32BE(list[0].body.length, 12 + 12);
    assert.ok(holds(font, "Ada"));
    assert.equal(holds(nameless(font), "Ada"), false);
  },
);

test("two names that share their bytes keep them where one of them is kept", () => {
  const table = names([
    [1, "Lantern"],
    [13, "Lantern"],
  ]);
  // The second row points at the first one's words.
  table.writeUInt16BE(0, 6 + 12 + 10);
  const out = nameless(fontOf([{ tag: "name", body: table }]));
  assert.deepEqual(nameIds(out), [1]);
  assert.ok(holds(nameOf(out), "Lantern"));
});

test("a real font keeps its names of the kept kinds, and one that has no table of names is as it was", () => {
  const file = fs.readFileSync(path.join(__dirname, "fixtures", "inter-latin-400.woff2"));
  assert.ok(nameIds(file).some((id) => !KEPT.includes(id)));
  assert.ok(nameIds(nameless(file)).length > 0 && nameIds(nameless(file)).every((id) => KEPT.includes(id)));
  assert.ok(nameIds(nameless(TTF)).every((id) => KEPT.includes(id)));
  const bare = fontOf(tables(TTF).filter(({ tag }) => tag !== "name"));
  assert.ok(nameless(bare).equals(bare));
});

test(
  "a font that cannot be read is an error and is never given back as it was: broken, cut short, a " +
    "collection, one that unpacks to more than 64 MB, and no font at all",
  () => {
    const font = bought();
    const whole = woff2(font);
    const collection = Buffer.from(whole);
    collection.write("ttcf", 4, "latin1");
    const broken = Buffer.from(whole);
    broken.fill(7, broken.length - 400, broken.length - 200);
    const large = Buffer.from(
      woff(
        fontOf([
          { tag: "name", body: names([[1, "Lantern"]]) },
          { tag: "zero", body: Buffer.alloc(70e6) },
        ]),
      ),
    );
    const packed = woff2(
      fontOf([
        { tag: "name", body: names([[1, "Lantern"]]) },
        { tag: "zero", body: Buffer.alloc(70e6) },
      ]),
    );
    for (const [bytes, words] of [
      [collection, /collection of fonts/],
      [broken, /./],
      [large, /./],
      [packed, /./],
      [Buffer.from("no font"), /is no TTF, OTF, WOFF or WOFF2/],
      [Buffer.alloc(0), /./],
      [font.subarray(0, 2000), /cut short/],
      [whole.subarray(0, 60), /./],
      [woff(font).subarray(0, 90), /cut short/],
    ])
      assert.throws(() => nameless(bytes), words);
  },
);
