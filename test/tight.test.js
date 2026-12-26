"use strict";

// lib/tight.js: a picture's file holds the parts it is drawn by, each with exactly the
// bytes its kind has, and nothing else. Each test plants something a list of names would
// not find.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { LIB, asSlow } = require("./helpers");
const made = require("./made-pictures");
const { profile, words, P3 } = require("./made-profiles");
const { cleanParts, wholeParts, partFault, fileFault } = require(path.join(LIB, "tight"));
const { partsOf, read, jpegTurn } = require(path.join(LIB, "meta"));

const { latin, u16, u32, exif, somewhere, CAMERA, jpeg, JFIF, app1, xmp, xmpPart, png, webp, jpegPart, pngPart } = made;
const SECRET = "Lanternfish until 17 March";
const holds = (bytes) => bytes.includes(SECRET);
const icc = (bytes) => jpegPart(0xe2, Buffer.concat([latin("ICC_PROFILE\0"), Buffer.from([1, 1]), bytes]));

// The file is clean, holds nothing of the secret, is the same the second time and passes
// where it is read again; the one that was given does not pass.
async function cleaned(given) {
  assert.ok(holds(given), "nothing was planted");
  assert.notEqual(await fileFault(given), "");
  const clean = await wholeParts(given);
  assert.ok(!holds(clean), "it is still there");
  assert.equal(await fileFault(clean), "");
  assert.ok((await wholeParts(clean)).equals(clean));
  return clean;
}

test("a JPEG keeps what draws it, and loses its EXIF, words, comments and what is behind its end", async () => {
  const camera = app1(exif({ first: CAMERA, more: [[0xa431, "text", `${SECRET}\0`]], place: somewhere() }));
  const plain = jpeg({ before: [JFIF] });
  const given = jpeg({
    before: [JFIF, camera, xmpPart(xmp(`dc:title="${SECRET}"`)), jpegPart(0xfe, latin(SECRET)), jpegPart(0xe7, latin(SECRET))],
    behind: SECRET,
  });
  assert.deepEqual(await cleaned(given), plain);
  assert.ok(cleanParts(plain).equals(plain), "a clean file is another one afterwards");
});

test("a part longer than its kind, a table nothing is drawn by, a count of lines and a small copy go", async () => {
  const adobe = Buffer.concat([latin("Adobe\0d\0\0\0\0"), Buffer.from([1])]);
  const mixed = partsOf(await cleaned(jpeg({ before: [jpegPart(0xee, Buffer.concat([adobe, latin(SECRET)]))] }))).parts;
  assert.deepEqual(mixed.find(({ name }) => name === "Adobe").body, adobe);
  const numbers = Buffer.concat([Buffer.from([3]), latin(SECRET.padEnd(64))]);
  await cleaned(jpeg({ more: [jpegPart(0xdb, numbers)] }));
  const codes = Buffer.concat([Buffer.from([0x13]), Buffer.alloc(15), Buffer.from([SECRET.length]), latin(SECRET)]);
  await cleaned(jpeg({ more: [jpegPart(0xc4, codes)] }));
  // The same number twice: the one that is written over is drawn by nobody.
  const first = Buffer.concat([Buffer.from([0]), latin(SECRET.padEnd(64))]);
  await cleaned(jpeg({ before: [jpegPart(0xdb, first)] }));
  await cleaned(jpeg({ more: [jpegPart(0xdc, latin(SECRET))] }));
  // Two counts of restarts: the first is over before anything is drawn.
  const counts = partsOf(cleanParts(jpeg({ more: [jpegPart(0xdd, latin("SE")), jpegPart(0xdd, u16(0))] }))).parts;
  assert.deepEqual(counts.filter(({ mark }) => mark === 0xdd).map(({ body }) => [...body]), [[0, 0]]);
  const small = Buffer.concat([latin("JFIF\0"), Buffer.from([1, 1, 0, 0, 1, 0, 1, 3, 3]), latin(SECRET.padEnd(27))]);
  await cleaned(jpeg({ before: [jpegPart(0xe0, small)] }));
});

test("the turn a camera noted stays, in 36 bytes that say nothing else", async () => {
  const given = jpeg({ before: [app1(exif({ first: [[0x0112, "short", 6], [0x013b, "text", `${SECRET}\0`]] }))] });
  const clean = await cleaned(given);
  assert.equal(read(clean).turn, 6);
  assert.deepEqual(partsOf(clean).parts[0].body, jpegTurn(6).subarray(4));
});

test("a profile keeps its colors and not its words, in a JPEG and in a PNG", async () => {
  const other = profile({ ...P3, desc: words("Screen of Ada Lind") });
  const hidden = other.toString("latin1");
  assert.ok(hidden.replaceAll("\0", "").includes("Ada Lind"));
  const clean = await wholeParts(jpeg({ before: [icc(other)] }));
  assert.ok(!clean.toString("latin1").replaceAll("\0", "").includes("Ada Lind"));
  assert.equal(await fileFault(clean), "");
  assert.equal(await fileFault(jpeg({ before: [icc(other)] })), "more than the picture needs");
  const inPng = (name, body) => png({ before: [pngPart("iCCP", Buffer.concat([latin(`${name}\0\0`), zlib.deflateSync(body)]))] });
  const drawn = await cleaned(inPng(SECRET, other));
  const part = partsOf(drawn).parts.find(({ name }) => name === "iCCP");
  assert.match(part.body.toString("latin1"), /^icc\0/);
  assert.ok(!zlib.inflateSync(part.body.subarray(5)).toString("latin1").replaceAll("\0", "").includes("Ada Lind"));
});

test("words in the coded picture, a cut file and a frame no browser draws are no case for cleaning by parts", () => {
  assert.throws(() => cleanParts(jpeg({ coded: latin(SECRET) })), /words in the coded picture/);
  const whole = jpeg();
  assert.throws(() => cleanParts(whole.subarray(0, whole.length - 2)), /cut short/);
  const lossless = Buffer.from(whole);
  lossless[lossless.indexOf(Buffer.from([0xff, 0xc0])) + 1] = 0xc3;
  assert.throws(() => cleanParts(lossless), /no browser draws/);
  assert.throws(() => cleanParts(webp()), /do not tell/);
});

// The coded bytes of a flat picture or of a straight gradient come again and again, and are letters often:
// the first four are out of files that ffmpeg and Pillow wrote.
test("a few coded bytes that come again and again are no words, however long the row, and words before or behind them are", () => {
  const again = (bytes, times) => latin(bytes.repeat(times));
  for (const coded of [again("C@-", 325), again("$PL", 160), again("0l ", 150), again("YPT4)", 18), again("C@-$PL0l YPT4)x", 4), again("Q", 5000)]) {
    const whole = jpeg({ coded });
    assert.ok(cleanParts(whole).includes(coded), coded.toString().slice(0, 30));
  }
  const turning = Buffer.concat([again("C@-", 20), again("YPT4)", 12), again("$PL", 20)]);
  assert.ok(cleanParts(jpeg({ coded: turning })).includes(turning));
  for (const coded of [`${"C@-".repeat(40)}${SECRET}`, `${SECRET}${"YPT4)".repeat(30)}`, `${"$PL".repeat(9)}${SECRET}${"$PL".repeat(9)}`])
    assert.throws(() => cleanParts(jpeg({ coded: latin(coded) })), /words in the coded picture/, coded);
});

test("a PNG loses its words, a part longer than its kind, a second stream in its picture and what is behind its end", async () => {
  await cleaned(png({ before: [pngPart("tEXt", latin(`Author\0${SECRET}`))], after: [pngPart("tIME", Buffer.alloc(7))], behind: SECRET }));
  await cleaned(png({ before: [pngPart("gAMA", Buffer.concat([u32(45455), latin(SECRET)]))] }));
  await cleaned(png({ after: [pngPart("IDAT", latin(SECRET))] }));
  const kept = png({ before: [pngPart("gAMA", u32(45455)), pngPart("pHYs", Buffer.concat([u32(2835), u32(2835), Buffer.from([1])]))] });
  assert.ok((await wholeParts(kept)).equals(kept));
  const long = png({ before: [pngPart("gAMA", Buffer.concat([u32(45455), Buffer.from([1, 2, 3])]))] });
  assert.equal(partsOf(await wholeParts(long)).parts.some(({ name }) => name === "gAMA"), false);
  const spelled = png({ before: [pngPart("cHRM", latin(SECRET.padEnd(32)))] });
  await cleaned(spelled);
});

test("a PNG whose picture unpacks to less or more than its sides call for is told, and never held whole", async () => {
  const whole = png({ w: 64, h: 64 });
  const said = (w, h) => {
    const bytes = Buffer.from(whole);
    pngPart("IHDR", Buffer.concat([u32(w), u32(h), bytes.subarray(24, 29)])).copy(bytes, 8);
    return bytes;
  };
  await assert.rejects(wholeParts(said(64, 63)), /unpacks to more/);
  await assert.rejects(wholeParts(said(64, 65)), /unpacks to less/);
  assert.equal(await fileFault(said(64, 63)), "a picture that unpacks to more than its sides call for");
  // 400 MB of noughts in 400 KB: the count stops at the 192 bytes this picture has.
  const bomb = zlib.deflateSync(Buffer.alloc(400e6), { level: 1 });
  const before = process.memoryUsage.rss();
  // Of all threads, as it is unpacked in another one.
  const begun = process.cpuUsage();
  await assert.rejects(wholeParts(Buffer.concat([
    whole.subarray(0, 33), pngPart("IDAT", bomb), pngPart("IEND", Buffer.alloc(0)),
  ])), /unpacks to more/);
  const { user, system } = process.cpuUsage(begun);
  assert.ok(user + system < 1000 * asSlow(1000), `${user + system} microseconds`);
  assert.ok(process.memoryUsage.rss() - before < 100e6, "it was held whole");
});

// A PNG with a palette: `colors` are its bytes, each point the number of one.
function painted(colors, points, { clear = null, laced = 0, depth = 8 } = {}) {
  const line = (row) => Buffer.from([0, ...row]);
  const head = Buffer.concat([u32((points[0].length * 8) / depth), u32(points.length), Buffer.from([depth, 3, 0, 0, laced])]);
  return Buffer.concat([
    png().subarray(0, 8),
    pngPart("IHDR", head),
    pngPart("PLTE", colors),
    ...(clear ? [pngPart("tRNS", Buffer.from(clear))] : []),
    pngPart("IDAT", zlib.deflateSync(Buffer.concat(points.map(line)))),
    pngPart("IEND", Buffer.alloc(0)),
  ]);
}

test("a color of a palette that no point has can hold nothing, and one that has stays", async () => {
  const hidden = latin(SECRET.padEnd(27));
  const given = painted(Buffer.concat([Buffer.from([200, 10, 10]), hidden, Buffer.from([10, 10, 200])]), [[0, 10], [10, 0]]);
  const clean = await cleaned(given);
  const palette = partsOf(clean).parts.find(({ name }) => name === "PLTE").body;
  assert.deepEqual([...palette.subarray(0, 3), ...palette.subarray(30)], [200, 10, 10, 10, 10, 200]);
  assert.deepEqual(palette.subarray(3, 30), Buffer.alloc(27));
  // A color that is clear and drawn: what lies under it is for whoever draws it anew.
  await assert.rejects(wholeParts(painted(Buffer.alloc(6, 90), [[0, 1]], { clear: [0] })), /made clear/);
  const unused = await wholeParts(painted(Buffer.alloc(6, 90), [[0, 0]], { clear: [255, 0] }));
  assert.ok(!partsOf(unused).parts.some(({ name }) => name === "tRNS"));
  // Points of one bit, eight of them in a byte.
  const small = await wholeParts(painted(Buffer.from([1, 2, 3, 65, 66, 67]), [[0], [0]], { depth: 1 }));
  assert.deepEqual([...partsOf(small).parts.find(({ name }) => name === "PLTE").body], [1, 2, 3, 0, 0, 0]);
});

test("each part is judged by itself, by its kind and its bytes", () => {
  const partOf = (bytes, name) => partsOf(bytes).parts.find((part) => part.name === name);
  assert.equal(partFault("jpeg", partOf(jpeg({ before: [JFIF] }), "JFIF")), "");
  assert.notEqual(partFault("jpeg", partOf(jpeg({ before: [jpegPart(0xfe, latin("x"))] }), "comment")), "");
  assert.notEqual(partFault("jpeg", partOf(jpeg({ before: [app1(exif({ first: CAMERA }))] }), "EXIF")), "");
  assert.equal(partFault("jpeg", partOf(jpeg({ before: [jpegTurn(3)] }), "EXIF")), "");
  assert.notEqual(partFault("png", partOf(png({ before: [pngPart("tEXt", latin("a\0b"))] }), "tEXt")), "");
  assert.notEqual(partFault("png", partOf(png({ before: [pngPart("quXx", latin("a"))] }), "quXx")), "");
  assert.notEqual(partFault("png", { name: "toString", body: Buffer.alloc(0) }), "");
  assert.notEqual(partFault("webp", { name: "EXIF", body: Buffer.alloc(4) }), "");
  // One more byte than the kit writes, with no letter in it.
  const head = partOf(jpeg({ before: [JFIF] }), "JFIF");
  assert.notEqual(partFault("jpeg", { ...head, body: Buffer.concat([head.body, Buffer.from([7])]) }), "");
  assert.notEqual(partFault("gif", { name: "", body: null }), "");
});

test("a scan names its tables, and one that is not made of whole tables is refused", () => {
  const short = jpeg({ more: [jpegPart(0xdb, Buffer.concat([Buffer.from([1]), Buffer.alloc(20)]))] });
  assert.throws(() => cleanParts(short), /another length/);
  const whole = jpeg();
  const scan = partsOf(whole).parts.find(({ mark }) => mark === 0xda);
  const spare = jpegPart(0xda, Buffer.concat([scan.body, Buffer.from([1, 2, 3])]));
  const coded = whole.subarray(scan.at + 4 + scan.body.length);
  assert.throws(() => cleanParts(Buffer.concat([whole.subarray(0, scan.at), spare, coded])), /another length than its colors/);
  const restarts = jpeg({ more: [jpegPart(0xdd, Buffer.concat([u16(0), latin(SECRET)]))] });
  assert.throws(() => cleanParts(restarts), /another length/);
});
