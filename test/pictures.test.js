"use strict";

// lib/pictures.js: a photo made clean by its parts or drawn anew, and proven beside the
// one that was given, in Chrome.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { desk, closeDesk, photo, given, colorAt } = require("./desk");
const made = require("./made-pictures");
const { profile, P3, words } = require("./made-profiles");
const { cleanPicture, cleanFile } = require(path.join(LIB, "pictures"));
const { openPictures, TOGETHER } = require(path.join(LIB, "page-pictures"));
const { takeFiles } = require(path.join(LIB, "cleanfiles"));
const { readPress } = require(path.join(LIB, "pressmd"));
const { studio } = require(path.join(LIB, "chrome"));
const { fileFault } = require(path.join(LIB, "tight"));
const { rightsOf } = require(path.join(LIB, "credit"));
const { partsOf, read, isFrame, jpegTurn } = require(path.join(LIB, "meta"));

const { latin, exif, app1, somewhere, CAMERA, xmp, xmpPart, jpegPart, pngPart, png } = made;
const skip = WITHOUT_CHROME;
test.after(closeDesk);

const ABOUT = {
  caption: "A lamp on a handlebar", credit: "", terms: "Free for press use", page: "https://lanternfish.example/press",
  grounds: ["#fbf7ef", "#ffffff"],
};
// Puts parts behind the first two bytes of a JPEG.
const withParts = (bytes, ...parts) => Buffer.concat([bytes.subarray(0, 2), ...parts, bytes.subarray(2)]);
const icc = (bytes) => jpegPart(0xe2, Buffer.concat([latin("ICC_PROFILE\0"), Buffer.from([1, 1]), bytes]));
const coded = (bytes) => {
  const { at, end } = partsOf(bytes).parts.find(({ mark }) => mark === 0xda);
  return bytes.subarray(at, end);
};

test("a photo loses its place, its camera and its words, keeps every pixel and gets its copies", { skip }, async () => {
  const camera = app1(exif({ first: [...CAMERA, [0x013b, "text", "Ada Lind\0"]], place: somewhere() }));
  const said = [xmpPart(xmp('dc:title="until March"')), jpegPart(0xfe, latin("ask legal"))];
  const bytes = withParts(await photo("jpeg", { w: 3200, h: 2000 }), camera, ...said);
  const got = await cleanPicture(await desk(), given("a.jpg", Buffer.concat([bytes, latin("a film behind it")])), ABOUT);
  assert.deepEqual([got.how, got.why, got.kind, got.ext, got.label, got.w, got.h], ["parts", "", "jpeg", "jpg", "JPEG", 3200, 2000]);
  assert.deepEqual(got.held, ["place", "camera", "hour", "words", "editing data", "something behind the end"]);
  assert.ok(coded(got.bytes).equals(coded(bytes)), "the coded picture is another one");
  for (const words2 of ["Acme", "until March", "ask legal", "a film"]) assert.ok(!got.bytes.includes(words2), words2);
  assert.deepEqual(got.from, { creator: "Ada Lind", credit: "", rights: "" });
  assert.deepEqual(rightsOf(got.bytes), { creator: "Ada Lind", credit: "Ada Lind", rights: "", caption: "A lamp on a handlebar" });
  assert.deepEqual(got.web.map(({ w, h, bytes: copy }) => [w, h, read(copy).kind]), [[800, 500, "webp"], [1600, 1000, "webp"]]);
  assert.deepEqual([got.print.w, got.print.h, read(got.print.bytes).kind], [1600, 1000, "jpeg"]);
  assert.deepEqual([got.zip.w, got.zip.h, got.zip.ext], [3000, 1875, "jpg"]);
  assert.equal(rightsOf(got.zip.bytes).creator, "Ada Lind");
  const files = [got.bytes, got.print.bytes, got.zip.bytes, ...got.web.map((one) => one.bytes)];
  for (const file of files) assert.equal(await fileFault(file), "");
  assert.deepEqual([got.clear, got.lost], [false, [false, false]]);
});

test("a JPEG of 99 passes is cleaned as any other, and Chrome is not given one of more", { skip, timeout: 60_000 }, async () => {
  const many = made.passes(99);
  const got = await cleanFile(await desk(), many);
  assert.deepEqual([got.kind, got.w, got.h, got.fault], ["jpeg", 64, 64, undefined]);
  const never = { give: () => assert.fail("it was given"), run: () => assert.fail("it was drawn") };
  assert.deepEqual(await cleanFile(never, made.passes(100)), { fault: "is written in 100 passes, which no browser draws; save it anew" });
});

test("all steps of a desk have one time together, and end at it, in whatever step they are", { skip, timeout: 60_000 }, async () => {
  const chrome = await studio();
  try {
    const own = await openPictures(chrome, { time: 1500 });
    const began = performance.now();
    assert.equal(await own.apart("() => 7"), 7);
    await assert.rejects(own.apart("() => new Promise(() => {})"), { outOfTime: true });
    assert.ok(performance.now() - began < 20_000);
    // A timer may fire before the clock has come to its end, as if the clock went back here:
    // what is over stays over.
    const { now } = performance;
    performance.now = () => now.call(performance) - 500;
    for (const next of [() => own.run("letGo"), () => own.within(9000, () => own.run("letGo"))]) await assert.rejects(next(), { outOfTime: true });
    await own.close();
  } finally {
    delete performance.now;
    await chrome.close();
  }
});

// The first two are colors that stopped a kit until 0.1.2, whole: their few coded bytes are letters.
test("a picture that is one straight gradient, or flat, is cleaned like any other", { skip }, async () => {
  const grounds = [
    [[232, 82, 175], [205, 248, 77]], [[205, 248, 77], [232, 82, 175]], [[20, 24, 60], [90, 120, 220]], [[255, 214, 10], [255, 90, 60]],
    [[91, 69, 255], [255, 106, 61]], [[17, 17, 20], [120, 120, 130]], [[76, 175, 125], [177, 156, 245]], [[250, 250, 250], [200, 210, 230]],
  ];
  const on = await desk();
  for (const [top, foot] of grounds) {
    const of = (x, y) => top.map((from, n) => Math.round(from + ((foot[n] - from) * y) / 629));
    const got = await cleanPicture(on, given("ground.png", png({ w: 1200, h: 630, of })), ABOUT);
    assert.deepEqual([got.how, got.web.length], ["parts", 2], `${top} to ${foot}`);
  }
});

test("a run whose pictures took longer than their time ends with what it was at, and one that failed names it too", { skip, timeout: 60_000 }, async () => {
  const chrome = await studio();
  try {
    const one = { ...given("b.jpg", await photo()), kind: "jpeg", w: 640, h: 400, size: 1, source: "", name: "", was: "" };
    const job = {
      studio: chrome, press: readPress("# Lanternfish One\n\nA light.\n", { file: "press.md" }).press, release: null,
      names: { press: "press.md", release: null }, before: null, call: {}, theme: { ground: "#ffffff" }, language: { tag: "en" }, root: "lanternfish-one",
      prefix: "", web: "press", notes: [], faults: [], log() {}, found: { pictures: [one, one, one], logos: [], film: null },
      run: { write: () => assert.fail("a file was written") },
    };
    await assert.rejects(takeFiles(job, { time: 1 }), {
      message: "the pictures, logos and the film took more than 0 minutes together, and the run was at picture 1 of 3, b.jpg. " +
        "Give fewer or smaller ones, or run again once the computer is less busy",
    });
    const failing = (error) => ({ ...job, run: { write: () => { throw error; } } });
    await assert.rejects(takeFiles(failing(new Error("words in the coded picture"))), { message: "picture 1 of 3, b.jpg: words in the coded picture" });
    // What the disk says has nothing to do with the picture.
    const full = Object.assign(new Error("no space is left"), { code: "ENOSPC" });
    await assert.rejects(takeFiles(failing(full)), { message: "no space is left" });
    assert.equal(TOGETHER, 20 * 60 * 1000);
  } finally {
    await chrome.close();
  }
});

test("press.md's credit wins over the file's, whose it is stays, and its caption goes", { skip }, async () => {
  const said =
    "><dc:creator><rdf:Seq><rdf:li>Kai Tan</rdf:li></rdf:Seq></dc:creator>" +
    "<dc:rights><rdf:Alt><rdf:li>(c) Tidewell</rdf:li></rdf:Alt></dc:rights>" +
    "<dc:description><rdf:Alt><rdf:li>for the board alone</rdf:li></rdf:Alt></dc:description></rdf:Description";
  const bytes = withParts(await photo(), xmpPart(xmp(said).replace("Description/>", "Description>")));
  assert.equal(rightsOf(bytes).caption, "for the board alone");
  const got = await cleanPicture(await desk(), given("b.jpg", bytes), { ...ABOUT, credit: "Photo: Ada Lind" });
  assert.deepEqual(got.from, { creator: "", credit: "", rights: "(c) Tidewell" });
  assert.deepEqual(rightsOf(got.bytes), {
    creator: "Ada Lind", credit: "Photo: Ada Lind", rights: "(c) Tidewell", caption: "A lamp on a handlebar",
  });
  assert.equal(got.zip, null);
  assert.deepEqual(got.web.map(({ w }) => w), [640]);
});

test("the proof lets one step of 255 pass, and finds two, a lost profile and another turn", { skip }, async () => {
  const on = await desk();
  const points = (more) => png({ w: 32, h: 700, of: (x, y) => [100 + x, 90, 60 + (x === 30 && y === 690 ? more : 0)] });
  const changed = async (more) => (await cleanFile(on, points(0), () => points(more))).how;
  assert.equal(await changed(0), "parts");
  assert.equal(await changed(1), "parts");
  assert.equal(await changed(2), "drawn");

  const plain = await photo();
  const wide = withParts(plain, icc(profile({ ...P3, desc: words("Kai's screen") })));
  const right = await cleanFile(on, wide);
  assert.equal(right.how, "parts");
  assert.ok(partsOf(right.bytes).parts.some(({ name }) => name === "ICC"), "its profile went");
  const bare = (clean) => {
    const others = partsOf(clean).parts.filter(({ name }) => name !== "ICC");
    return Buffer.concat([clean.subarray(0, 2), ...others.map(({ at, end }) => clean.subarray(at, end))]);
  };
  const lost = await cleanFile(on, wide, bare);
  assert.deepEqual([lost.how, lost.why], ["drawn", "could not be cleaned by its parts"]);

  const turned = withParts(plain, app1(exif({ first: [[0x0112, "short", 6]] })));
  const kept = await cleanFile(on, turned);
  assert.deepEqual([kept.how, kept.w, kept.h, read(kept.bytes).turn], ["parts", 400, 640, 6]);
  const other = (clean) => withParts(plain, jpegTurn(clean ? 8 : 1));
  assert.equal((await cleanFile(on, turned, other)).how, "drawn");
});

test("a picture drawn anew is the same to look at, upright, and holds nothing of its file", { skip }, async () => {
  const on = await desk();
  const bytes = withParts(await photo(), app1(exif({ first: [[0x0112, "short", 6]] })));
  const got = await cleanFile(on, bytes, () => bytes);
  assert.deepEqual([got.how, got.w, got.h, read(got.bytes).turn], ["drawn", 400, 640, 1]);
  assert.equal(await fileFault(got.bytes), "");
  const [first, second] = [await colorAt(bytes, "image/jpeg", 200, 300), await colorAt(got.bytes, "image/jpeg", 200, 300)];
  assert.ok(first.every((value, k) => Math.abs(value - second[k]) < 12), `${first} and ${second}`);
});

test("lines coded below the last one a head names are found, in a JPEG and in a PNG", { skip }, async () => {
  const on = await desk();
  const cut = (bytes, lines) => {
    const out = Buffer.from(bytes);
    out.writeUInt16BE(lines, partsOf(out).parts.find(({ mark }) => isFrame(mark)).at + 5);
    return out;
  };
  const whole = await photo("jpeg", { w: 640, h: 416 });
  assert.equal((await cleanFile(on, whole)).how, "parts");
  const hidden = await cleanFile(on, cut(whole, 240));
  assert.deepEqual([hidden.how, hidden.h], ["drawn", 240]);
  const tall = await photo("png", { w: 640, h: 416 });
  const head = Buffer.from(tall.subarray(16, 29));
  head.writeUInt32BE(240, 4);
  const less = Buffer.concat([tall.subarray(0, 8), pngPart("IHDR", head), tall.subarray(33)]);
  assert.deepEqual([(await cleanFile(on, tall)).how, (await cleanFile(on, less)).how], ["parts", "drawn"]);
});

test("colors under clear points go, in a PNG and in a WebP, and a WebP is always drawn anew", { skip }, async () => {
  const on = await desk();
  const under = png({ w: 64, h: 64, color: [0, 0, 0, 0], of: (x, y) => [200, 30 + (y % 9), 90, x < 32 ? 0 : 255] });
  const packed = (bytes) => {
    const data = partsOf(bytes).parts.filter(({ name }) => name === "IDAT");
    return zlib.inflateSync(Buffer.concat(data.map(({ body }) => body)));
  };
  assert.ok(packed(under).includes(Buffer.from([200, 33, 90, 0])));
  const clean = await cleanFile(on, under);
  assert.deepEqual([clean.how, clean.why, clean.kind], ["drawn", "has clear points, under which colors can lie,", "png"]);
  assert.deepEqual(await colorAt(clean.bytes, "image/png", 60, 33), [200, 36, 90, 255]);
  // Told by the file itself: its clear half is noughts, however its lines are filtered.
  assert.ok(!packed(clean.bytes).includes(Buffer.from([200, 33, 90, 0])));
  const lossy = await cleanFile(on, await photo("webp"));
  assert.deepEqual([lossy.how, lossy.kind, lossy.why], ["drawn", "webp", "is a WebP, whose file can hold more than it shows,"]);
  const clear = await cleanFile(on, await photo("webp", { clear: true }));
  assert.deepEqual([clear.how, clear.kind], ["drawn", "png"]);
});

test("a picture that Chrome draws only a part of, or that changed meanwhile, is refused with its line", { skip }, async () => {
  const on = await desk();
  const whole = await photo();
  const tall = await photo("png");
  const coding = Buffer.concat(partsOf(tall).parts.filter(({ name }) => name === "IDAT").map(({ body }) => body));
  const half = Buffer.concat([
    tall.subarray(0, 33), pngPart("IDAT", coding.subarray(0, coding.length >> 1)), pngPart("IEND", Buffer.alloc(0)),
  ]);
  assert.ok(read(half).whole, "it is told by its head already");
  await assert.rejects(cleanPicture(on, given("half.png", half), ABOUT), ({ faults: [one] }) => {
    assert.deepEqual(one, { words: "half.png is cut short or broken; give the whole file", file: "press.md", line: 7 });
    return true;
  });
  const other = { ...given("other.jpg", whole), sha256: "0".repeat(64) };
  await assert.rejects(cleanPicture(on, other, ABOUT), /other\.jpg was changed while the kit was being made/);
});

test("a white edge is lost on white, and a soft picture is told from a sharp one", { skip }, async () => {
  const on = await desk();
  const lamp = png({ w: 400, h: 300, of: (x, y) => (x > 100 && x < 300 && y > 80 && y < 220 ? [20, 60, 90] : [255, 255, 255]) });
  const seen = await cleanPicture(on, given("lamp.png", lamp), { ...ABOUT, grounds: ["#102030", "#ffffff"] });
  assert.deepEqual(seen.lost, [false, true]);
  const soft = png({ w: 400, h: 300, of: (x, y) => [x >> 1, y >> 1, 90] });
  const sharp = png({ w: 400, h: 300, of: (x, y) => ((x >> 2) + (y >> 2)) % 2 ? [20, 60, 90] : [240, 230, 200] });
  const of = async (bytes) => (await cleanPicture(on, given("s.png", bytes), ABOUT)).sharp;
  const [low, high] = [await of(soft), await of(sharp)];
  assert.ok(low < 12 && high > 100, `${low} and ${high}`);
});
