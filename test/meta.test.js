"use strict";

// lib/meta.js: what a picture's file says of itself, on the smallest files that hold it.

const assert = require("node:assert/strict");
const path = require("node:path");
const zlib = require("node:zlib");
const test = require("node:test");
const { LIB, inTime } = require("./helpers");
const made = require("./made-pictures");
const { HELD, kindOf, read, partsOf, exif, crc32, jpegTurn, pngTurn } = require(path.join(LIB, "meta"));

const { latin, somewhere, CAMERA, jpeg, app1, xmpPart, jpegPart, png, pngPart, webp, lossless, riffPart, heic } = made;
const held = (bytes) => read(bytes).held;

test("a picture is told by its first bytes, whatever its name, and what is none gives nothing", () => {
  for (const [bytes, kind] of [
    [jpeg(), "jpeg"],
    [png(), "png"],
    [webp(), "webp"],
    [heic(), "heic"],
    [Buffer.concat([Buffer.alloc(4), latin("ftypavif"), Buffer.alloc(8)]), "avif"],
    [Buffer.concat([Buffer.alloc(4), latin("ftypisom"), Buffer.alloc(8)]), "mp4"],
    [latin("GIF89a and more of it"), ""],
    [latin("RIFF    WAVE and more"), ""],
    [Buffer.alloc(0), ""],
    [Buffer.from([0xff, 0xd8]), ""],
  ])
    assert.equal(kindOf(bytes), kind);
  assert.equal(read(latin("no picture at all")), null);
});

test("the sides, the turn and what the head says of the pixels are read of each kind", () => {
  const facts = ({ kind, w, h, turn, turned, clear, lossless: exact, animated, whole }) => ({
    kind,
    w,
    h,
    turn,
    turned,
    clear,
    exact,
    animated,
    whole,
  });
  const plain = { turn: 1, turned: false, clear: false, exact: false, animated: false, whole: true };
  assert.deepEqual(facts(read(jpeg())), { ...plain, kind: "jpeg", w: 8, h: 8 });
  assert.deepEqual(facts(read(png({ w: 30, h: 20 }))), { ...plain, kind: "png", w: 30, h: 20, exact: true });
  assert.deepEqual(facts(read(png({ color: [1, 2, 3, 0] }))), { ...plain, kind: "png", w: 8, h: 8, exact: true, clear: true });
  assert.equal(read(png({ before: [pngPart("tRNS", Buffer.alloc(6))] })).clear, true);
  assert.equal(read(png({ before: [pngPart("acTL", Buffer.alloc(8))] })).animated, true);
  assert.deepEqual(facts(read(webp())), { ...plain, kind: "webp", w: 1, h: 1 });
  assert.deepEqual(facts(read(lossless())), { ...plain, kind: "webp", w: 1, h: 1, exact: true, clear: true });
  assert.deepEqual(facts(read(webp({ flags: 0x12, w: 4000, h: 3000, more: [riffPart("ANIM", Buffer.alloc(6))] }))), {
    ...plain,
    kind: "webp",
    w: 4000,
    h: 3000,
    clear: true,
    animated: true,
  });
  assert.deepEqual(facts(read(heic({ turned: 3 }))), { ...plain, kind: "heic", w: 4032, h: 3024, turn: 6, turned: true });
  for (const [turn, is] of [
    [6, 6],
    [8, 8],
    [3, 3],
    [0, 1],
    [9, 1],
  ]) {
    const tiff = made.exif({ first: [[0x0112, "short", turn]] });
    for (const bytes of [
      jpeg({ before: [app1(tiff)] }),
      png({ before: [pngPart("eXIf", tiff)] }),
      webp({ more: [riffPart("EXIF", tiff)] }),
    ]) {
      assert.deepEqual([read(bytes).turn, read(bytes).turned, read(bytes).held], [is, is > 4, []]);
    }
  }
});

test("what an EXIF part holds is told by kind, in both orders of its bytes, in each kind of file that can carry one", () => {
  const all = {
    first: [...CAMERA, [0x010e, "text", "On the pier\0"]],
    more: [
      [0xa431, "text", "A-0007\0"],
      [0x927c, "bytes", [1, 2, 3, 4, 5, 6]],
      [0x9286, "bytes", [...latin("ASCII\0\0\0hello")]],
    ],
    place: somewhere(),
    copy: [
      [0x0201, "long", 8],
      [0x0202, "long", 100],
    ],
  };
  const want = ["place", "camera", "serial number", "hour", "small copy", "maker's notes", "words"];
  for (const little of [false, true]) {
    const tiff = made.exif({ ...all, little });
    for (const bytes of [
      jpeg({ before: [app1(tiff)] }),
      png({ before: [pngPart("eXIf", tiff)] }),
      webp({ more: [riffPart("EXIF", tiff)] }),
      webp({ more: [riffPart("EXIF", Buffer.concat([latin("Exif\0\0"), tiff]))] }),
      heic({ tiff }),
    ])
      assert.deepEqual(held(bytes), want, `${kindOf(bytes)} ${little}`);
  }
  assert.ok(want.every((kind) => HELD.includes(kind)));
});

test("a place of noughts is none, and a tag that is there and empty holds nothing", () => {
  const of = (options) => held(jpeg({ before: [app1(made.exif(options))] }));
  assert.deepEqual(of({ place: somewhere() }), ["place"]);
  assert.deepEqual(of({ place: somewhere(0, 0) }), []);
  // On the meridian, or on the line, it is one.
  assert.deepEqual(of({ place: somewhere(0, 5) }), ["place"]);
  assert.deepEqual(
    of({
      first: [
        [0x010f, "text", "    \0"],
        [0x8298, "text", "\0\0"],
      ],
      more: [
        [0xa431, "text", "\0\0\0\0\0\0"],
        [0x9286, "bytes", [...latin("ASCII\0\0\0        ")]],
      ],
    }),
    [],
  );
  // Its lists can name each other, or lead out of the part.
  const round = made.exif({ first: [[0x8769, "long", 8]] });
  assert.deepEqual([...exif(round).held], []);
  assert.deepEqual(exif(latin("MM\0*\xff\xff\xff\xff")), { turn: 1, held: new Set() });
});

test(
  "XMP is editing data, and a place, a serial number, a camera and an hour in it are told too, packed in a " +
    "PNG as well; without a value they are none",
  () => {
    const text = made.xmp('exif:GPSLatitude="52,5.0N" aux:SerialNumber="7" tiff:Model="Box 2" xmp:CreateDate="2027-02-01"');
    const all = ["place", "camera", "serial number", "hour", "editing data"];
    const international = (packed) =>
      pngPart(
        "iTXt",
        Buffer.concat([latin(`XML:com.adobe.xmp\0${packed ? "\x01" : "\0"}\0\0\0`), packed ? zlib.deflateSync(latin(text)) : latin(text)]),
      );
    for (const bytes of [
      jpeg({ before: [xmpPart(text)] }),
      png({ after: [international(false)] }),
      png({ after: [international(true)] }),
      webp({ more: [riffPart("XMP ", latin(text))] }),
      jpeg({ before: [xmpPart("<exif:GPSLatitude>52,5.0N</exif:GPSLatitude>")] }),
    ])
      assert.deepEqual(held(bytes), bytes.includes("Description") || bytes.includes("com.adobe.xmp") ? all : ["place", "editing data"]);
    assert.deepEqual(held(jpeg({ before: [xmpPart(made.xmp('exif:GPSLatitude="0,0.0N" aux:SerialNumber=""'))] })), ["editing data"]);
  },
);

test("every other part that says something beside the picture is told, and what stands behind the end", () => {
  assert.deepEqual(held(jpeg({ before: [made.JFIF] })), []);
  for (const [bytes, want] of [
    [jpeg({ before: [jpegPart(0xfe, latin("by Ada"))] }), ["words"]],
    [jpeg({ before: [jpegPart(0xe0, Buffer.concat([made.JFIF.subarray(4), Buffer.alloc(3)]))] }), ["small copy"]],
    [jpeg({ before: [jpegPart(0xe2, latin("MPF\0more"))] }), ["small copy"]],
    [jpeg({ before: [jpegPart(0xed, latin("Photoshop 3.0\x008BIM"))] }), ["editing data"]],
    [jpeg({ before: [jpegPart(0xeb, latin("JP\0 of a tool"))] }), ["editing data"]],
    [jpeg({ behind: "PK and more" }), ["something behind the end"]],
    [png({ after: [pngPart("tIME", Buffer.alloc(7))] }), ["hour"]],
    [png({ after: [pngPart("tEXt", latin("Author\0Ada"))] }), ["words"]],
    [png({ after: [pngPart("caBX", latin("signed"))] }), ["editing data"]],
    [png({ behind: "more" }), ["something behind the end"]],
    [webp({ more: [riffPart("ABCD", latin("own"))] }), ["editing data"]],
    [webp({ behind: "more" }), ["something behind the end"]],
  ])
    assert.deepEqual(held(bytes), want);
});

test("a file cut anywhere throws nothing and says that it is not whole, and the head of one gives its sides and its place", () => {
  const tiff = made.exif({ first: CAMERA, place: somewhere() });
  const files = [
    jpeg({ before: [app1(tiff)] }),
    png({ before: [pngPart("eXIf", tiff)] }),
    webp({ more: [riffPart("EXIF", tiff)] }),
    lossless(),
    heic({ tiff }),
  ];
  for (const bytes of files) {
    assert.equal(read(bytes).whole, true, kindOf(bytes));
    for (let end = 0; end < bytes.length; end++) {
      const found = read(bytes.subarray(0, end));
      if (found) assert.equal(found.whole, false, `${kindOf(bytes)} of ${end} bytes`);
    }
    // Every byte of it changed on its own, too.
    for (let at = 0; at < bytes.length; at++) {
      const other = Buffer.from(bytes);
      other[at] ^= 0xff;
      read(other);
    }
  }
  const large = jpeg({ before: [app1(tiff)], coded: Buffer.alloc(100_000, 0x3f) });
  const head = read(large.subarray(0, 65_536));
  assert.deepEqual([head.w, head.h, head.whole, head.held], [8, 8, false, ["place", "camera", "hour"]]);
});

test("a JPEG says in how many passes it is drawn, empty ones among them, and no other kind has any", () => {
  assert.deepEqual([1, 12, 101, 3000].map((scans) => read(made.passes(scans)).scans), [1, 12, 101, 3000]);
  assert.deepEqual([read(jpeg()).scans, read(png()).scans, read(webp()).scans], [1, undefined, undefined]);
});

test("the parts of a file reach from its head to its end without a gap, so that what may stay can be written again", () => {
  const tiff = made.exif({ first: CAMERA });
  for (const [bytes, from] of [
    [jpeg({ before: [made.JFIF, app1(tiff)] }), 2],
    [png({ before: [pngPart("eXIf", tiff)] }), 8],
    [webp({ more: [riffPart("EXIF", tiff)] }), 12],
  ]) {
    const { parts, end, whole } = partsOf(bytes);
    assert.deepEqual([whole, end, parts[0].at], [true, bytes.length, from]);
    parts.slice(1).forEach((part, n) => assert.equal(part.at, parts[n].end));
  }
  assert.deepEqual(
    partsOf(jpeg({ before: [made.JFIF, app1(tiff)] }))
      .parts.map(({ name }) => name)
      .filter(Boolean),
    ["JFIF", "EXIF"],
  );
});

test("a turn is written as the one thing of an EXIF part and read back, and the sum of bytes is the one zlib has, in pieces too", () => {
  assert.deepEqual([jpegTurn(6).length, pngTurn(6).length], [36, 38]);
  for (const bytes of [jpeg({ before: [jpegTurn(6)] }), png({ before: [pngTurn(6)] })])
    assert.deepEqual([read(bytes).turn, read(bytes).held], [6, []]);
  const bytes = Buffer.from(Array.from({ length: 1000 }, (_, at) => (at * 31) & 255));
  // The last four bytes of a gzip are its length, the four before them the sum.
  const packed = zlib.gzipSync(bytes);
  assert.equal(crc32(bytes), packed.readUInt32LE(packed.length - 8));
  assert.equal(crc32(bytes.subarray(300), crc32(bytes.subarray(0, 300))), crc32(bytes));
});

test("a file of more parts than any picture has is read no further, and quickly", () => {
  const long = 16 * 1024 * 1024;
  const filled = (part) => Buffer.alloc(long, part);
  const crowds = [
    jpeg({ before: [filled(Buffer.from([0xff, 0x01]))] }),
    jpeg({ before: [filled(jpegPart(0xe5, Buffer.alloc(0)))] }),
    png({ before: [filled(pngPart("abCd", Buffer.alloc(0)))] }),
    webp({ more: [filled(riffPart("ABCD", Buffer.alloc(0)))] }),
  ];
  for (const bytes of crowds) {
    assert.ok(inTime(200, () => read(bytes)), kindOf(bytes));
    const { crowded, whole } = read(bytes);
    assert.deepEqual([crowded, whole, partsOf(bytes).parts.length], [true, false, 40_000]);
  }
  // A picture of 64 MB that a program writes 4 KB at a time is none of them.
  const pieces = png({ before: Array.from({ length: 16_384 }, () => pngPart("IDAT", Buffer.alloc(1))) });
  assert.deepEqual([read(pieces).crowded, read(pieces).whole], [false, true]);
  assert.equal(read(jpeg()).crowded, false);
});

test("tags that all point to the same megabytes, and places without end, take no time", () => {
  const nothing = made.exif({ first: Array.from({ length: 512 }, () => [0x010f, "bytes", [0]]) });
  // Every tag says that its value is the whole of the file behind it.
  const tiff = Buffer.concat([nothing, Buffer.alloc(16 * 1024 * 1024)]);
  for (let entry = 0; entry < 512; entry++) {
    const at = tiff.readUInt32BE(4) + 2 + 12 * entry;
    tiff.writeUInt32BE(16 * 1024 * 1024, at + 4);
    tiff.writeUInt32BE(nothing.length, at + 8);
  }
  assert.ok(inTime(200, () => assert.deepEqual([...exif(tiff).held], [])));
  const small = tiff.subarray(0, 60_000);
  const parts = Array.from({ length: 200 }, () => app1(small));
  assert.ok(inTime(400, () => assert.deepEqual(held(jpeg({ before: parts })), ["editing data"])));
  // A photo of a page whose items say that each has 65,535 pieces of no length.
  const photo = heic();
  const [at, items] = [photo.indexOf("iloc") + 8, 6000];
  const places = Buffer.concat([Buffer.from([0, 0]), made.u16(items),
    ...Array.from({ length: items }, () => Buffer.from([0, 1, 0, 0, 255, 255]))]);
  const wide = Buffer.concat([photo.subarray(0, at), places, photo.subarray(at)]);
  wide.writeUInt32BE(8 + 4 + places.length, at - 8);
  wide.writeUInt32BE(wide.readUInt32BE(photo.indexOf("meta") - 4) + places.length, photo.indexOf("meta") - 4);
  assert.ok(inTime(200, () => read(wide)));
});
