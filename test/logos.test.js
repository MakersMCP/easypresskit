"use strict";

// lib/logos.js: a logo as SVG, PNG or JPEG made clean, with a large PNG beside a drawing,
// and what a page needs to know of how it looks.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { desk, closeDesk, given, photo } = require("./desk");
const made = require("./made-pictures");
const { woff2, bought, BUYER } = require("./made-fonts");
const { cleanLogo } = require(path.join(LIB, "logos"));
const { takeLogos } = require(path.join(LIB, "cleanfiles"));
const { paperFiles } = require(path.join(LIB, "onpaper"));
const { readPress } = require(path.join(LIB, "pressmd"));
const { fileFault } = require(path.join(LIB, "tight"));
const { read } = require(path.join(LIB, "meta"));

const { app1, exif, somewhere, png } = made;
const skip = WITHOUT_CHROME;
test.after(closeDesk);

const SVG = 'xmlns="http://www.w3.org/2000/svg"';
const file = (body, more = 'viewBox="0 0 300 100"') => `<svg ${SVG} ${more}>${body}</svg>`;
const MARK = '<path fill="#123c4a" d="M30 10H270V90H30z"/>';
const cleaned = async (name, bytes, theme) => {
  const kind = { svg: "svg", png: "png", jpg: "jpeg" }[name.split(".").at(-1)];
  return cleanLogo(await desk(), { ...given(name, Buffer.from(bytes)), kind }, { theme });
};
const wordsOf = ({ notes }) => notes.map(({ words }) => words);

test("a drawing comes out clean, with a PNG of 2,400 points, its ink and its margins", { skip }, async () => {
  const got = await cleaned("logo.svg", `\ufeff${file(MARK)}`);
  assert.deepEqual([got.kind, got.ext, got.label, got.w, got.h, got.how], ["svg", "svg", "SVG", 300, 100, "parts"]);
  assert.deepEqual([got.ink, got.on, got.ground, got.held, got.hidden, got.unseen], ["#123c4a", "light", null, [], 0, 0]);
  assert.ok(Math.abs(got.left - 0.1) < 0.01 && Math.abs(got.right - 0.1) < 0.01, `${got.left} ${got.right}`);
  assert.deepEqual([got.png.w, got.png.h], [2400, 800]);
  assert.deepEqual([read(got.png.bytes).kind, await fileFault(got.png.bytes)], ["png", ""]);
  assert.deepEqual(got.notes, []);
  // Yellow with black lines: on a dark page the lines are gone.
  const signs = '<path fill="#ffcd04" stroke="#000" stroke-width="9" d="M30 10H270V90H30z"/>';
  assert.equal((await cleaned("signs.svg", file(signs))).on, "light");
  const badge = '<rect width="300" height="100" fill="#0b5fa9"/><path fill="#fff" d="M30 20H270V70H30z"/>';
  assert.equal((await cleaned("badge.svg", file(`<g transform="translate(9 0)">${badge}</g>`))).on, "light");
  assert.equal((await cleaned("pale.svg", file(MARK.replace("#123c4a", "#cccccc")))).on, "dark");
  const tall = await cleaned("tall.svg", file(MARK, 'viewBox="30 10 80 160"'));
  assert.deepEqual([tall.png.w, tall.png.h], [1200, 2400]);
});

test("a drawing that holds a JPEG of too many passes is refused before any part of it is drawn", async () => {
  const never = new Proxy({}, { get: (_, name) => () => assert.fail(`the desk was asked to ${String(name)}`) });
  const inside = (scans, address) => {
    const data = `${address}${made.passes(scans).toString("base64").replace(/(.{76})/g, "$1\n")}`;
    return file(`${MARK}<image width="9" height="9" href="${data}"/>`);
  };
  const clean = (text) => cleanLogo(never, { ...given("logo.svg", Buffer.from(text)), kind: "svg" });
  for (const address of ["data:image/jpeg;base64,", "DATA:image/jpg;base64,"])
    await assert.rejects(clean(inside(100, address)), /logo\.svg holds a picture that is written in 100 passes, which no browser draws; save it anew$/);
  await assert.rejects(clean(inside(99, "data:image/jpeg;base64,")), /the desk was asked/);
});

test("one written so that only the tidied drawing shows it is refused there", { skip }, async () => {
  const hidden = `data:image/jpeg;base64,&#x20;${made.passes(101).toString("base64")}`.replace("jpeg", "&#106;peg");
  await assert.rejects(cleaned("logo.svg", file(`${MARK}<image width="9" height="9" href="${hidden}"/>`)),
    /logo\.svg holds a picture that is written in 101 passes, which no browser draws; save it anew$/);
});

test("what was hidden, dark or cannot be seen is told with the logo's name", { skip }, async () => {
  const hidden = await cleaned("logo.svg", file(`${MARK}<g display="none">${MARK}</g><path d="M0 0h9v9z" opacity="0"/>`));
  assert.deepEqual([hidden.hidden, wordsOf(hidden)], [2, ["logo.svg had 2 hidden parts; they are out. Look at the logo."]]);
  const one = await cleaned("logo.svg", file(`${MARK}<g display="none">${MARK}</g>`));
  assert.deepEqual(wordsOf(one), ["logo.svg had 1 hidden part; it is out. Look at the logo."]);
  const dark = await cleaned("logo.svg", file(`<style>@media (prefers-color-scheme:dark){path{fill:#fff}}</style>${MARK}`));
  assert.deepEqual(wordsOf(dark), ["logo.svg changes its colors in the dark; the light form was taken. Look at the logo."]);
  const under = await cleaned("logo.svg", file(`<circle cx="99" cy="50" r="9"/>${MARK}`));
  assert.deepEqual([under.unseen, wordsOf(under)], [1, ["logo.svg: 1 shape cannot be seen in the drawing: look at the logo."]]);
  const many = await cleaned("logo.svg", file(`${MARK}${'<path fill="red" d="M40 40h9v9z"/>'.repeat(249)}`));
  assert.match(wordsOf(many).at(-1), /^logo\.svg has 250 shapes; whether each can be seen was looked at for 200 of them\.$/);
});

test("a refusal names the logo and the line of press.md", { skip }, async () => {
  const refused = async (text, words) =>
    assert.rejects(cleaned("logo.svg", text), (err) => {
      const [{ words: said, file: from, line }] = err.faults;
      assert.match(said, words);
      assert.deepEqual([from, line], ["press.md", 7]);
      return true;
    });
  await refused(file('<text y="50">Lanternfish</text>'), /^logo\.svg has words in it without their font/);
  await refused(file(MARK, ""), /^logo\.svg has neither a viewBox/);
  await refused(file(""), /^logo\.svg shows nothing/);
});

test("a picture inside a drawing loses its place, and one that is broken refuses it", { skip }, async () => {
  const jpeg = await photo("jpeg", { w: 320, h: 200 });
  const camera = Buffer.concat([jpeg.subarray(0, 2), app1(exif({ place: somewhere() })), jpeg.subarray(2)]);
  const holding = (bytes) => file(`<image width="300" height="100" href="data:image/jpeg;base64,${bytes.toString("base64")}"/>`);
  const got = await cleaned("logo.svg", holding(camera));
  const [, inside] = /base64,([^"]*)"/.exec(got.bytes.toString());
  assert.deepEqual(read(Buffer.from(inside, "base64")).held, []);
  assert.ok(read(camera).held.includes("place"));
  assert.deepEqual(wordsOf(got), ["a picture inside logo.svg held the place it was taken; that went"]);
  await assert.rejects(cleaned("logo.svg", holding(camera.subarray(0, 3000))), /logo\.svg holds a broken picture; export it again/);
  // Sides that a file only says it has.
  const wide = png({ w: 4, h: 4, color: [9, 9, 9] });
  wide.writeUInt32BE(20000, 16);
  await assert.rejects(cleaned("logo.svg", holding(wide)), /logo\.svg holds a (?:picture of too many pixels|broken picture)/);
});

test("a font inside a drawing loses the names of who bought it", { skip }, async () => {
  // A file of this kind is as long as a multiple of four, or no browser opens it.
  const packed = woff2(bought());
  const font = Buffer.concat([packed, Buffer.alloc(-packed.length & 3)]);
  font.writeUInt32BE(font.length, 8);
  assert.ok(BUYER);
  const styles = `@font-face{font-family:"${BUYER}";src:url(data:font/woff2;base64,${font.toString("base64")})}`;
  const word = `<text y="60" font-size="50" font-family="'${BUYER}'">Lantern</text>`;
  const got = await cleaned("logo.svg", file(`<style>${styles}</style>${word}`));
  assert.ok(!got.bytes.includes(BUYER));
  const [, inside] = /base64,([^")]*)/.exec(got.bytes.toString());
  assert.notEqual(inside, font.toString("base64"));
  assert.match(got.bytes.toString(), /font-family: f1/);
  const broken = `@font-face{font-family:a;src:url(data:font/woff2;base64,${font.subarray(0, 900).toString("base64")})}`;
  const text = file(`<style>${broken}</style><text y="60" font-size="50" font-family="a">Lantern</text>`);
  await assert.rejects(cleaned("logo.svg", text), /logo\.svg holds a font whose names cannot be taken out; turn the words into outlines/);
});

test("a PNG or JPEG logo is taken, and a ground of its own is told once", { skip }, async () => {
  const shape = (color) => (x, y) => (x > 20 && x < 60 && y > 10 && y < 30 ? [255, 255, 255, 255] : color);
  const clear = await cleaned("logo.png", png({ w: 80, h: 40, color: [0, 0, 0, 0], of: shape([0, 0, 0, 0]) }));
  assert.deepEqual([clear.ext, clear.png, clear.on, clear.ink, clear.ground], ["png", null, "dark", "#ffffff", null]);
  const anew = "logo.png has clear points, under which colors can lie, and was drawn anew; it looks the same and is another file.";
  assert.deepEqual(wordsOf(clear), [anew]);
  const own = png({ w: 80, h: 40, color: [0, 0, 0], of: (x, y) => shape([12, 34, 56, 255])(x, y).slice(0, 3) });
  const grounded = await cleaned("logo.png", own);
  assert.deepEqual([grounded.on, grounded.ground], ["dark", "#0c2238"]);
  assert.deepEqual(wordsOf(grounded), ["logo.png has a ground of its own, #0c2238; one with a clear ground stands on any page."]);
  assert.deepEqual((await cleaned("logo.png", own, { ground: "#0c2238" })).notes, []);
  const squares = png({ w: 160, h: 80, color: [0, 0, 0], of: (x, y) => {
    if (x > 40 && x < 120 && y > 20 && y < 60) return [18, 60, 74];
    return ((x >> 3) + (y >> 3)) % 2 ? [204, 204, 204] : [255, 255, 255];
  } });
  const painted = /^logo\.png has the grey and white squares painted in that a program shows for clear/;
  assert.match(wordsOf(await cleaned("logo.png", squares))[0], painted);
  const jpeg = await cleaned("logo.jpg", await photo("jpeg", { w: 320, h: 200 }));
  assert.deepEqual([jpeg.ext, jpeg.label], ["jpg", "JPEG"]);
});

test("a drawing that is slow on paper goes there as the PNG drawn of it, and any other as it is", { skip }, async () => {
  const dashed = MARK.replace("<path", '<path stroke="#123c4a" stroke-dasharray="4 2"');
  const shadow = `<filter id="f"><feOffset dx="2"/></filter>${MARK.replace("<path", '<path filter="url(#f)"')}`;
  const many = '<path fill="#123c4a" d="M30 10H270V90H30z"/>'.repeat(2_001);
  const plain = [MARK, MARK.replace("<path", '<path stroke="#123c4a" stroke-dasharray="none"'), MARK.replace("<path", '<path style="stroke-dasharray:none"')];
  for (const [body, isHeavy] of [[dashed, true], [shadow, true], [many, true], ...plain.map((one) => [one, false])]) {
    const logo = await cleaned("logo.svg", file(body));
    assert.equal(Boolean(logo.drawn), isHeavy, body.slice(0, 90));
    // 13 mm high at 600 points to an inch.
    if (isHeavy) assert.deepEqual([read(logo.drawn).w, read(logo.drawn).h], [921, 307]);
    const k = { logos: [logo], printFonts: { faces: [] } };
    const [[name, given]] = Object.entries(paperFiles(k));
    assert.deepEqual([name, given.mime], isHeavy ? ["logo.png", "image/png"] : ["logo.svg", "image/svg+xml"]);
    assert.ok(given.bytes.equals(isHeavy ? logo.drawn : logo.bytes));
  }
});

// The logos of a run of which the first takes longer than all of them have together.
const blurs = '<feGaussianBlur stdDeviation="40"/>'.repeat(300);
const HANGS = file(`<defs><filter id="f" x="-10" y="-10" width="21" height="21">${blurs}</filter></defs>` +
  `${'<g filter="url(#f)">'.repeat(12)}${MARK}${"</g>".repeat(12)}`);
async function run(fromBrand, { bodies = [HANGS, file(MARK)], time = 1_500 } = {}) {
  const one = (name, bytes) => ({ ...given(name, Buffer.from(bytes)), kind: "svg", source: "", name: "", caption: "", fromBrand });
  const logged = [];
  const { press } = readPress("# Lanternfish One\n\nA light.\n", { file: "press.md" });
  const job = { press, found: { logos: bodies.map((body, at) => one(["slow.svg", "next.svg"][at], body)) }, theme: { ground: "#ffffff" },
    run: { write: (name) => ({ file: name }) }, web: "press", root: "lanternfish-one", language: { tag: "en" }, before: null,
    prefix: "", usedNames: new Set(), wordsNow: [], about: new Map(), went: [], faults: [], notes: [], log: (words) => logged.push(words) };
  await takeLogos(job, await desk(), { time }).catch((err) => (job.ended = err.message));
  return { job, logged };
}

test("the first logo that is too slow ends the run by its name, and none behind it is opened", { skip, timeout: 60_000 }, async () => {
  const { job, logged } = await run(false);
  assert.equal(job.ended, "press.md line 7: slow.svg takes too long to draw here; save it simpler, or give it as a PNG");
  assert.deepEqual(logged, ["Cleaning slow.svg"]);
});

test("a logo of the brand's folder that is too slow is left out, told, and none of the brand's behind it is opened", { skip, timeout: 60_000 }, async () => {
  const { job, logged } = await run(true);
  assert.deepEqual([job.ended, job.logos, logged], [undefined, [], ["Cleaning slow.svg"]]);
  assert.match(wordsOf(job)[0],
    /^slow\.svg of the brand's folder takes too long to draw here; .*\. It was left out, and next\.svg behind it was not looked at; name it under "## Logos" to have it\.$/);
  assert.equal(wordsOf(job).length, 1);
  // Alone in its folder it has nothing behind it.
  assert.match(wordsOf((await run(true, { bodies: [HANGS] })).job)[0], /\. It was left out\.$/);
});

test("drawings that take too long together are told so, and the one the run was at is not called slow", { skip, timeout: 60_000 }, async () => {
  const { job } = await run(false, { bodies: [file(MARK), HANGS], time: 6_000 });
  assert.equal(job.logos.length, 1);
  assert.equal(job.ended, "the drawings took more than 6 seconds together, and the run was at next.svg; save them simpler, or give them as PNGs");
});
