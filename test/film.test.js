"use strict";

// lib/film.js: what a film says beside its pictures and its sound is written over where
// it stands, what cannot be cleaned so is refused, and the clean film plays in Chrome.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { desk, closeDesk, given } = require("./desk");
const { FILM, box, numbers, part, tracks, changed, withTrack, pictures } = require("./made-films");
const { studio } = require(path.join(LIB, "chrome"));
const { cleanFilm, readClean, filmFault } = require(path.join(LIB, "film"));
const { openPictures } = require(path.join(LIB, "page-pictures"));

const skip = WITHOUT_CHROME;
test.after(closeDesk);

const asGiven = (bytes, name = "film.mp4") => ({ ...given(name, bytes), kind: name.endsWith("mov") ? "mov" : "mp4", size: bytes.length });
const cleaned = async (bytes, name) => {
  const film = await cleanFilm(await desk(), asGiven(bytes, name));
  return { ...film, bytes: readClean(film, 0, film.size) };
};
// What is refused is refused before a browser is asked for anything.
const refused = async (bytes, words) => {
  const nobody = new Proxy({}, { get: () => assert.fail("a browser was asked") });
  await assert.rejects(cleanFilm(nobody, asGiven(bytes)), (err) => {
    const [{ words: said, file, line }] = err.faults;
    assert.match(said, words);
    assert.match(said, /^film\.mp4 /);
    assert.deepEqual([file, line], ["press.md", 7]);
    return true;
  });
};
const ANEW = "export it once more as MP4 from a video program";
const store = (bytes) => bytes.subarray(bytes.indexOf("mdat"), bytes.indexOf("moov") - 4);

test("a film loses its place, its hour, its words and what nobody knows, and no picture moves", { skip }, async () => {
  const bytes = changed((boxes) => {
    const moov = part(boxes, "moov");
    moov.inside.push({ type: "GPSm", body: Buffer.from("GEHEIM in the film") });
    moov.inside.push({ type: "udta", body: box("\u00a9mod", "GEHEIM model") });
    tracks(boxes)[0].inside.push({ type: "uuid", body: Buffer.from("GEHEIM in the track") });
    part([tracks(boxes)[0]], "trak", "mdia", "hdlr").body.write("GEHEIM-name", 24);
    // Behind the last row of a table.
    const rows = part([tracks(boxes)[0]], "trak", "mdia", "minf", "stbl", "stsc");
    rows.body = Buffer.concat([rows.body, Buffer.from("GEHEIM rows")]);
    const coding = part([tracks(boxes)[0]], "trak", "mdia", "minf", "stbl", "stsd").body;
    coding.write("GEHE", 8 + 8 + 12);
    coding.write("\x0dGEHEIM coder", 8 + 8 + 42);
    // Behind all pictures, where no table points.
    const pictured = part(boxes, "mdat");
    pictured.body = Buffer.concat([pictured.body, Buffer.from("GEHEIM behind the pictures")]);
    boxes.push({ type: "free", body: Buffer.from("GEHEIM free") }, { type: "GoPr", body: Buffer.from("GEHEIM camera") });
    boxes[0].body.write("GEHE", 8);
  });
  assert.equal(bytes.toString("latin1").split("GEHE").length, 13);
  const got = await cleaned(bytes);
  assert.ok(!got.bytes.includes("GEHE"), "a planted word is left");
  assert.equal(got.bytes.length, bytes.length);
  assert.ok(got.bytes.includes(store(FILM)), "the pictures are other ones");
  assert.ok(!got.bytes.includes("+41"));
  assert.deepEqual([...got.held].sort(), ["camera", "editing data", "hour", "place", "words"]);
  assert.deepEqual([got.ext, got.label, got.mime, got.w, got.h, Math.round(got.seconds)], ["mp4", "MP4", "video/mp4", 96, 64, 2]);
  assert.deepEqual([got.still[0], got.still[1], got.notes], [0xff, 0xd8, []]);
  for (const place of ["mvhd", "tkhd", "mdhd"]) {
    const at = got.bytes.indexOf(place) + 8;
    assert.deepEqual([place, got.bytes.readUInt32BE(at), got.bytes.readUInt32BE(at + 4)], [place, 0, 0]);
  }
});

test("a clean film is read in any pieces as in one", { skip }, async () => {
  const film = await cleanFilm(await desk(), asGiven(FILM, "film.mov"));
  assert.equal(film.ext, "mov");
  const whole = readClean(film, 0, film.size);
  for (const step of [1000, 4096, 7777]) {
    const pieces = [];
    for (let at = 0; at < film.size; at += step) pieces.push(readClean(film, at, Math.min(film.size, at + step)));
    assert.ok(Buffer.concat(pieces).equals(whole), String(step));
  }
  assert.ok(!whole.equals(FILM));
  assert.equal(await filmFault(film.from), "more than its pictures and its sound");
  assert.equal(await filmFault(asGiven(whole).path), "");
  assert.match(await filmFault(asGiven(whole.subarray(0, 900)).path), /cut short/);
  assert.ok(fs.readFileSync(film.from).equals(FILM), "the file that was given is another one");
});

test("a note a camera writes between the pictures goes, the remark of x264 stays", { skip }, async () => {
  assert.ok((await cleaned(FILM)).bytes.includes("x264 - core"));
  const { at } = pictures();
  const bytes = Buffer.from(FILM);
  // Length of 4 bytes, the kind 6, a note of kind 5, its length, 16 bytes of whose it is.
  assert.deepEqual([bytes[at + 4] & 31, bytes[at + 5]], [6, 5]);
  const own = bytes.indexOf("dc45e9bde6d948b7962cd820d923eeef", 0, "hex");
  bytes.write("a camera's place", own, "latin1");
  bytes.write("GEHEIM 41.01 29.02", own + 16, "latin1");
  const got = await cleaned(bytes);
  assert.ok(!got.bytes.includes("GEHEIM") && !got.bytes.includes("a camera's"));
  // The same behind the remark of x264, in one part with it: the remark is cut short for it.
  const second = Buffer.from(FILM);
  const long = second.readUInt32BE(at) - 2;
  second[at + 6] = 40;
  Buffer.concat([Buffer.from([5, 255]), Buffer.from("a camera's place GEHEIM")]).copy(second, at + 7 + 40);
  assert.ok(long > 300);
  assert.ok(!(await cleaned(second)).bytes.includes("GEHEIM"));
  assert.equal(got.bytes[at + 4], 12);
  assert.ok(got.held.includes("editing data"));
  const still = (await cleaned(FILM)).still;
  assert.ok(got.still.equals(still), "the film shows something else");
});

// A film as Chrome plays one on a busy computer, in the page: it says that it is at a moment
// ("seeked") before the picture of that moment is there to be drawn. `drawn` tells which
// moment each picture that was drawn is of, in hundredths of the film.
const LATE_FILM = `(() => {
  const make = document.createElement.bind(document);
  const draw = OffscreenCanvasRenderingContext2D.prototype.drawImage;
  globalThis.drawn = [];
  OffscreenCanvasRenderingContext2D.prototype.drawImage = function (film, ...more) {
    globalThis.drawn.push(film.stands);
    return draw.call(this, film, ...more);
  };
  document.createElement = (kind) => {
    if (kind !== "video") return make(kind);
    const film = Object.assign(make("canvas"), { videoWidth: 300, videoHeight: 150, duration: 100, stands: 0, load() {} });
    film.getContext("2d").fillRect(0, 0, 10, 10);
    let told = [];
    film.requestVideoFrameCallback = (tell) => told.push(tell);
    Object.defineProperty(film, "src", { set: () => setTimeout(() => film.dispatchEvent(new Event("loadeddata"))) });
    Object.defineProperty(film, "currentTime", { set: (at) => {
      setTimeout(() => film.dispatchEvent(new Event("seeked")), 5);
      setTimeout(() => {
        film.stands = Math.round(at);
        for (const tell of told.splice(0)) tell();
      }, 60);
    } });
    return film;
  };
})()`;
test("the still of a film is looked for in the picture of each moment, not in the one before it", { skip }, async () => {
  const chrome = await studio();
  try {
    let page = null;
    const own = await openPictures({ openPage: async (...call) => (page = await chrome.openPage(...call)) });
    await page.evaluate(LATE_FILM);
    const { why, still } = await own.run("filmSeen", "late", 60_000);
    assert.deepEqual([why, still.w, still.h, await page.evaluate("drawn")], ["", 300, 150, [15, 30, 45, 60, 75]]);
    await own.close();
  } finally {
    await chrome.close();
  }
});

test("a track beside one of pictures and one of sound is refused", async () => {
  const beside = new RegExp(`carries a track beside its picture and sound, as phones write their places into one; ${ANEW}`);
  for (const kind of ["meta", "text", "tmcd", "sbtl", "GEHE"]) await refused(withTrack(kind), beside);
  await refused(withTrack("soun"), new RegExp(`has more than one track of sound; ${ANEW}`));
  await refused(withTrack("vide", 0), new RegExp(`has more than one track of pictures; ${ANEW}`));
  const off = changed((boxes) => (part([tracks(boxes)[1]], "trak", "tkhd").body[3] = 2));
  await refused(off, new RegExp(`has a track that is turned off, which no player shows; ${ANEW}`));
  const none = changed((boxes) => part(boxes, "moov").inside.splice(part(boxes, "moov").inside.indexOf(tracks(boxes)[0]), 1));
  await refused(none, new RegExp(`has no picture in it; ${ANEW}`));
});

test("a film cut without coding it anew is refused with what it still holds", { skip }, async () => {
  const cut = (from, length) =>
    changed((boxes) => {
      const scale = part([tracks(boxes)[0]], "trak", "mdia", "mdhd").body.readUInt32BE(12);
      part([tracks(boxes)[0]], "trak", "edts", "elst").body = Buffer.concat([numbers(0, 1, length, from * scale), numbers(65536)]);
    });
  await refused(cut(1, 1000), new RegExp(`holds 1 second that a player leaves out; ${ANEW}`));
  await refused(cut(0, 500), new RegExp(`holds 2 seconds that a player leaves out; ${ANEW}`));
  assert.equal((await cleaned(cut(0.4, 1600))).w, 96);
  // The same second shown twice does not make up for the one that is not.
  const twice = changed((boxes) => {
    const list = part([tracks(boxes)[0]], "trak", "edts", "elst");
    list.body = numbers(0, 2, 1000, 0, 65536, 1000, 0, 65536);
  });
  await refused(twice, /holds 1 second that/);
});

test("a film that is cut short, in pieces or in another file is refused", async () => {
  const BROKEN = /is cut short or broken; give the whole file/;
  await refused(FILM.subarray(0, 5000), BROKEN);
  await refused(FILM.subarray(0, FILM.length - 40), BROKEN);
  await refused(changed((boxes) => boxes.splice(boxes.findIndex(({ type }) => type === "moov"), 1)), BROKEN);
  await refused(changed((boxes) => (part(boxes, "mdat").body = part(boxes, "mdat").body.subarray(0, 900))), BROKEN);
  const chunks = (boxes) => part([tracks(boxes)[0]], "trak", "mdia", "minf", "stbl", "stco").body;
  await refused(changed((boxes) => chunks(boxes).writeUInt32BE(4e9, 8)), BROKEN);
  await refused(changed((boxes) => chunks(boxes).writeUInt32BE(4e9, 4)), BROKEN);
  // Sound that is said to lie outside the store.
  const heard = (boxes) => part([tracks(boxes)[1]], "trak", "mdia", "minf", "stbl", "stco").body;
  await refused(changed((boxes) => heard(boxes).writeUInt32BE(4, 8)), BROKEN);
  const pieces = changed((boxes) => boxes.push({ type: "moof", body: Buffer.alloc(8) }));
  await refused(pieces, new RegExp(`is written in pieces, as a recorder does; ${ANEW}`));
  const elsewhere = (boxes) => (part([tracks(boxes)[0]], "trak", "mdia", "minf", "dinf", "dref").body = Buffer.concat([
    numbers(0, 1), box("url ", numbers(0), "file:///home/GEHEIM\0"),
  ]));
  await refused(changed(elsewhere), new RegExp(`has its pictures in another file; ${ANEW}`));
});

test("what a browser cannot play is refused", { skip }, async () => {
  const bytes = changed((boxes) => part([tracks(boxes)[0]], "trak", "mdia", "minf", "stbl", "stsd").body.write("xxxx", 12));
  await assert.rejects(cleaned(bytes), /film\.mp4 does not play in a browser; export it as MP4 \(H\.264\), which every browser plays/);
});

test("a film that did not play in its time is not said to be one no browser plays", { skip }, async () => {
  const real = await desk();
  const seen = async (name, wait) => {
    const bytes = name === "good" ? FILM : changed((boxes) => part([tracks(boxes)[0]], "trak", "mdia", "minf", "stbl", "stsd").body.write("xxxx", 12));
    await real.give({ [name]: { bytes, mime: "video/mp4" } });
    const { why, w } = await real.run("filmSeen", name, wait);
    return [why, w];
  };
  assert.deepEqual([await seen("good", 60_000), await seen("bad", 60_000), await seen("good", 0)], [["", 96], ["fault", undefined], ["slow", undefined]]);
  const told = (answer) => {
    const stand = { give: async () => {}, run: async () => answer, within: async (ms, work) => (answer.late ? answer : work()) };
    return cleanFilm(stand, asGiven(FILM)).then(() => assert.fail("taken"), (err) => err.faults[0].words);
  };
  const MP4 = "export it as MP4 (H.264), which every browser plays";
  for (const answer of [{ why: "fault" }, { late: true, broke: true }]) assert.equal(await told(answer), `film.mp4 does not play in a browser; ${MP4}`);
  for (const answer of [{ why: "slow" }, { late: true, broke: false }])
    assert.equal(await told(answer), `film.mp4 did not play here in its time; run again once the computer is less busy, or ${MP4}`);
});

test("a film of 199 MB is cleaned and played without being held, and its size is told", { skip }, async () => {
  const size = 199 * 1048576;
  const pad = size - FILM.length;
  const bytes = changed((boxes) => {
    for (const track of tracks(boxes)) {
      const { body } = part([track], "trak", "mdia", "minf", "stbl", "stco");
      for (let at = 8; at < body.length; at += 4) body.writeUInt32BE(body.readUInt32BE(at) + pad, at);
    }
  });
  const begins = bytes.indexOf("mdat") - 4;
  const one = asGiven(bytes.subarray(0, begins));
  const file = fs.openSync(one.path, "r+");
  fs.writeSync(file, Buffer.concat([numbers(pad), Buffer.from("freeGEHEIM")]), 0, 14, begins);
  fs.writeSync(file, bytes, begins, bytes.length - begins, begins + pad);
  fs.closeSync(file);
  const before = process.memoryUsage().rss;
  const film = await cleanFilm(await desk(), { ...one, size });
  assert.ok(process.memoryUsage().rss - before < 300 * 1048576, "the film was held");
  assert.ok(!readClean(film, begins, begins + 100).includes("GEHEIM"));
  assert.deepEqual([film.w, film.h], [96, 64]);
  assert.deepEqual(film.notes.map(({ about, words }) => [about, words]), [
    ["files", "Some hosts take no file of more than 25 MB; a link to where the film stands works as well."],
  ]);
  fs.rmSync(one.path);
});
