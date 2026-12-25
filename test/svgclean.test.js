"use strict";

// lib/svgclean.js and lib/svgtidy.js: a drawing becomes one that holds a drawing and
// nothing else, or is refused with the true reason. fixtures/vectors/kept has drawings as
// the programs people draw with write them, the ones of easybrandkit, and
// fixtures/vectors/clean what easybrandkit's own cleaner makes of each: the first step of
// this one has to give the same, letter by letter, as both kits are to share the file.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { desk, closeDesk } = require("./desk");
const { cleanDrawing, holdsCode, SVG_FILE, WHY_NONE } = require(path.join(LIB, "svgclean"));
const { pathOf, pointsOf } = require(path.join(LIB, "svgtidy"));

const skip = WITHOUT_CHROME;
test.after(closeDesk);

const VECTORS = path.join(__dirname, "fixtures", "vectors");
const read = (...name) => fs.readFileSync(path.join(VECTORS, ...name), "utf8");
const SVG = 'xmlns="http://www.w3.org/2000/svg"';
const file = (body, more = 'viewBox="0 0 400 200"') => `<svg ${SVG} ${more}>${body}</svg>`;
const RECT = '<rect x="20" y="20" width="360" height="160" fill="#224488"/>';
const DOT = '<circle cx="200" cy="100" r="50" fill="#ffcc33"/>';
const NOTHING = { picture: () => assert.fail("a picture"), font: () => assert.fail("a font") };
const clean = async (text, inside = NOTHING) => cleanDrawing(await desk(), text, inside);
const words = async (text) => {
  const got = await clean(text);
  assert.equal(got.why, undefined, text);
  return got;
};

test("the first step gives what easybrandkit's cleaner gives, of each of its own drawings", { skip }, async () => {
  const on = await desk();
  const files = fs.readdirSync(path.join(VECTORS, "kept"));
  assert.equal(files.length, 12);
  for (const name of files) {
    const got = await on.apart(SVG_FILE, read("kept", name));
    assert.equal(got, read("clean", name), name);
    assert.equal(holdsCode(got), false, name);
  }
  assert.deepEqual(Object.keys(WHY_NONE), ["address", "motion", "unknown"]);
  for (const why of Object.values(WHY_NONE)) assert.doesNotMatch(why, /easy\w+kit/);
});

test("the last look takes no text with anything in it but a drawing", () => {
  const own = (body) => `<svg ${SVG}>${body}</svg>`;
  assert.equal(holdsCode(own('<rect width="9" height="9" fill="#abc"/>')), false);
  const bad = [
    "<!-- a -->", "<script/>", '<rect onclick="a()"/>', '<a href="x"/>', '<use href="https://a.example/x"/>', '<use href="&#104;ttps:a"/>',
    '<image href="data:image/svg+xml;base64,AAAA"/>', "<style>@import 'a'</style>", '<rect style="fill:url(//a.example)"/>',
    '<rect data-name="x"/>', "<foreignObject/>", '<animate attributeName="href"/>', "<![CDATA[a]]>", "<rect",
  ];
  for (const body of bad) assert.equal(holdsCode(own(body)), true, body);
});

test("a drawing that cannot be taken is refused with its own reason", { skip }, async () => {
  const cases = [
    ["is no valid XML", file(RECT).replace("/>", ">")],
    ["is no valid XML", "a word"],
    ["does not say that it is an SVG", file(RECT).replace(SVG, "")],
    ["has neither a viewBox nor a width and a height", file(RECT, "")],
    ["has neither a viewBox nor a width and a height", file(RECT, 'width="0" height="20"')],
    ["has neither a viewBox nor a width and a height", file(RECT, 'viewBox="0 0 0 20" width="100%" height="100%"')],
    ["holds a part of a web page (foreignObject)", file("<foreignObject/>")],
    ["draws a part from an address outside the file", file('<image href="logo.png" width="9" height="9"/>')],
    ["draws a part from an address outside the file", file('<use href="https://tidewell.example/a.svg#a"/>')],
    ["draws a part from an address outside the file", file(`<style>@im\\port "a.css";</style>${RECT}`)],
    ["draws a part from an address outside the file", file(`<style>rect{fill:u\\72l(//tidewell.example/a)}</style>${RECT}`)],
    ["draws a part from an address outside the file", `<?xml-stylesheet href="a.css"?>${file(RECT)}`],
    ["holds a drawing inside a picture", file(`<image href="data:image/svg+xml,${encodeURIComponent(file(RECT))}" width="9" height="9"/>`)],
    ["holds a picture that is no JPEG, PNG or WebP", file('<image href="data:image/gif;base64,R0lGOD" width="9" height="9"/>')],
    ["has words in it without their font", file('<text y="50" font-family="Inter">Lanternfish</text>')],
    ["has words in it without their font", file("<text>a</text>")],
    ["shows nothing", file("")],
    ["shows nothing", file('<rect width="9" height="9" display="none"/>')],
    ["holds something that is no plain drawing", file(`<style>rect{all:unset}</style>${RECT}`)],
  ];
  for (const [why, text] of cases) {
    const got = await clean(text);
    assert.ok(String(got.why).startsWith(why), `${text}\n${got.why}`);
  }
  assert.match((await clean(cases[14][1])).why, /turn the words into outlines in the drawing program$/);
});

test("a drawing that moves is refused, whichever way it does", { skip }, async () => {
  const turn = "transform:rotate(9deg)";
  const moving = [
    '<rect width="9" height="9"><animate attributeName="x" to="9" dur="1s"/></rect>',
    '<rect width="9" height="9"><animateTransform attributeName="transform" type="rotate" to="9" dur="1s"/></rect>',
    '<rect width="9" height="9"><animateMotion path="M0 0h9" dur="1s"/></rect>',
    '<rect width="9" height="9"><animateColor attributeName="fill" to="red" dur="1s"/></rect>',
    '<rect width="9" height="9"><set attributeName="x" to="9" begin="1s"/></rect>',
    '<rect width="9" height="9"><discard begin="1s"/></rect>',
    `<style>@keyframes a{to{${turn}}}rect{animation:a 1s}</style>${RECT}`,
    `<style>@-webkit-keyframes a{to{${turn}}}</style>${RECT}`,
    `<style>@key\\66rames a{to{${turn}}}</style>${RECT}`,
    '<rect width="9" height="9" style="animation-name:a"/>',
    '<rect width="9" height="9" style="fill:red; -webkit-animation : a 2s"/>',
  ];
  for (const body of moving) assert.equal((await clean(file(body))).why, "moves; give a still drawing", body);
  await words(file(`<style>rect{animation:none;transition:fill 1s}</style>${RECT}`));
});

test("copies of copies are counted before any is drawn, and those in a ring are none", { skip }, async () => {
  const levels = (many, deep) => {
    const row = (n) => `<g id="g${n}">${`<use href="#g${n + 1}"/>`.repeat(many)}</g>`;
    const rows = Array.from({ length: deep }, (_, n) => row(n)).join("");
    return file(`<defs><rect id="g${deep}" width="9" height="9"/>${rows}</defs><use href="#g0"/>`);
  };
  const began = Date.now();
  const MANY = "comes to more than 20,000 parts once all its copies (use) are drawn; export it simpler";
  assert.equal((await clean(levels(10, 9))).why, MANY);
  assert.match((await clean(levels(2, 1000))).why, /^comes to more than 20,000 parts/);
  assert.ok(Date.now() - began < 2000, "they were drawn");
  await words(levels(3, 3));
  const ring = `<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>${RECT}`;
  assert.notEqual((await clean(file(ring))).why, MANY);
  assert.match((await clean(file("<path d='M0 0h9'/>".repeat(20001)))).why, /^comes to more than 20,000 parts/);
});

test("a drawing that hangs is ended at its time, and the next one is cleaned", { skip }, async () => {
  const blurs = '<feGaussianBlur stdDeviation="40"/>'.repeat(300);
  const filter = `<filter id="f" x="-10" y="-10" width="21" height="21">${blurs}</filter>`;
  const nested = `${'<g filter="url(#f)">'.repeat(12)}${RECT}${"</g>".repeat(12)}`;
  const began = Date.now();
  assert.equal((await clean(file(`<defs>${filter}</defs>${nested}`))).why,
    "took more than 20 seconds to draw here; run again once the computer is less busy, or export it simpler");
  assert.ok(Date.now() - began < 60_000, `${Date.now() - began} ms`);
  assert.match((await words(file(RECT))).text, /<rect/);
});

test("words go from every place of a drawing where nobody sees them", { skip }, async () => {
  const cases = [
    `<path d="M20,20H380V180H20Z SECRET" fill="#224488"/>`,
    `<g systemLanguage="en, SECRET">${RECT}</g>`,
    `<style>.SECRET{fill:#224488}</style><rect class="SECRET more" width="90" height="90"/>`,
    `<style>.a{will-change:SECRET;--SECRET:1;--a:SECRET;fill:#224488;font-family:SECRET}</style><rect class="a" width="90" height="90"/>`,
    `<g font-family="SECRET" data-name="SECRET" aria-label="SECRET" id="SECRET">${RECT}</g>`,
    `<title>SECRET</title><desc>SECRET</desc><metadata><a xmlns="urn:x">SECRET</a></metadata>${RECT}`,
    `<!-- SECRET -->${RECT} SECRET `,
    `<style>/* SECRET */ .SECRET{fill:red} @media (max-width:SECRET){rect{fill:red}} rect{fill:#224488}</style>${RECT}`,
    `<filter id="SECRET"><feOffset in="SourceGraphic" dx="1" result="SECRET"/><feMerge><feMergeNode in="SECRET"/></feMerge></filter>` +
      `<g filter="url(#SECRET)">${RECT}</g>`,
    `<linearGradient id="SECRET-1"><stop stop-color="red"/></linearGradient><rect width="90" height="90" fill="url(#SECRET-1)"/>`,
    `<style>rect{--SECRET:#224488;fill:var(--SECRET)}</style><rect width="90" height="90"/>`,
    `<style>rect{--a:SECRET;--b:#224488;fill:var(--b);stroke:var(--a)}</style><rect width="90" height="90"/>`,
    `<g transform="translate(1 1)" stroke-linecap="SECRET" fill-rule="evenodd" preserveAspectRatio="SECRET">${RECT}</g>`,
    `${RECT}<text x="-900" y="-900">SECRET</text>`,
    `${RECT}<g display="none"><text>SECRET</text></g>`,
    `<polyline points="20,20 380,20 380,180" fill="#224488" class="SECRET"/>`,
    `<style>secret, rect, .SECRET{fill:#224488} rect:not(secret){fill:#224488}</style>${RECT}`,
  ];
  for (const body of cases) {
    const got = await words(file(body));
    assert.doesNotMatch(got.text, /secret/i, body);
    assert.doesNotMatch(got.text, /<!--|data-|aria-/, body);
  }
});

test("what a drawing program keeps for itself in a file goes without a word", { skip }, async () => {
  assert.match(read("kept", "illustrator.svg"), /<foreignObject requiredExtensions=/);
  const got = await words(read("kept", "illustrator.svg"));
  assert.doesNotMatch(got.text, /foreignObject|i:|adobe|SVGID|Layer/i);
  assert.equal(got.hidden, 0);
});

test("what is drawn stays: a path with only a marker, a shadow, a part that is used", { skip }, async () => {
  const marker = '<marker id="m" markerWidth="9" markerHeight="9"><circle cx="4" cy="4" r="4" fill="red"/></marker>';
  const line = `${marker}<path d="M20 100H200H380" fill="none" marker-mid="url(#m)"/>${RECT}`;
  const lined = await words(file(line));
  assert.match(lined.text, /<path [^>]*marker-mid="url\(#p1\)"/);
  assert.equal(lined.hidden, 0);
  const shadow =
    '<filter id="f" x="-9" width="20" y="-9" height="20"><feOffset dx="400"/></filter>' +
    '<rect x="-390" y="9" width="90" height="90" filter="url(#f)"/>';
  assert.match((await words(file(shadow))).text, /x="-390"/);
  const used = `<defs><g id="mark">${DOT}</g></defs><use href="#mark"/><symbol id="s" viewBox="0 0 9 9">${RECT}</symbol>`;
  const got = await words(file(used));
  assert.match(got.text, /<g id="p1"><circle[\s\S]*<use href="#p1"/);
  assert.doesNotMatch(got.text, /symbol/);
  assert.equal(got.hidden, 1);
});

test("hidden parts are taken out and counted, each way there is to hide one", { skip }, async () => {
  const hiding = [
    'display="none"', 'visibility="hidden"', 'opacity="0"', 'style="display:none"', 'fill="none"', 'fill-opacity="0"',
    'transform="translate(900 0)"', 'fill="none" stroke="red" stroke-width="0"', 'fill="transparent"',
  ];
  for (const how of hiding) {
    const got = await words(file(`${RECT}<path d="M5 7h9v9z" ${how}/>`));
    assert.equal(got.hidden, 1, how);
    assert.doesNotMatch(got.text, /M5 7/, how);
  }
  const layers = await words(file(`${RECT}<g display="none">${DOT}${DOT}</g><g style="opacity:0">${DOT}</g>`));
  assert.equal(layers.hidden, 2);
  assert.doesNotMatch(layers.text, /circle/);
  // One that is seen inside a hidden one.
  assert.match((await words(file(`${RECT}<g visibility="hidden"><circle r="50" visibility="visible"/></g>`))).text, /<circle/);
});

test("the light form of a drawing with a dark one is taken, and said", { skip }, async () => {
  const styles =
    "path{fill:#224488}@media (prefers-color-scheme:dark){path{fill:#ffffff}}" +
    "@media (prefers-color-scheme:light){path{stroke:#112233}}";
  const got = await words(file(`<style>${styles}@media (max-width:1px){path{stroke-width:3}}</style><path d="M9 9h99v99z"/>`));
  assert.equal(got.dark, true);
  assert.doesNotMatch(got.text, /@media|255/);
  assert.match(got.text, /stroke: rgb\(17, 34, 51\)/);
  assert.equal((await words(file(RECT))).dark, false);
});

test("shapes nobody can see are counted, and those that were seen are not", { skip }, async () => {
  const hidden = '<circle cx="200" cy="100" r="5" fill="red"/>';
  const same = '<rect x="30" y="30" width="20" height="20" fill="#224488"/>';
  const got = await words(file(`${hidden}${RECT}${same}${DOT}`));
  assert.deepEqual([got.unseen, got.looked, got.shapes], [2, 4, 4]);
  const many = await words(file(`${RECT}${'<path d="M30 30h9"/>'.repeat(300)}`));
  assert.deepEqual([many.looked, many.shapes], [200, 301]);
});

test("pictures and fonts inside go through the kit's own hands", { skip }, async () => {
  const seen = [];
  const inside = {
    picture: async (bytes) => (seen.push(["picture", bytes.length]), { mime: "image/png", bytes }),
    font: (bytes) => (seen.push(["font", bytes.length]), { bytes }),
  };
  const picture = await clean(read("kept", "figma.svg"), inside);
  assert.equal(picture.why, undefined);
  const font = await clean(read("kept", "data-font.svg"), inside);
  assert.match(font.text, /font-family: f1/);
  assert.doesNotMatch(font.text, /Ebk/);
  // A rule before the font it names, and a font that no word is set in.
  const [face] = /@font-face\{[^}]*\}/.exec(read("kept", "data-font.svg"));
  const styles = `.a{font-family:EbkMark}${face}${face.replace("EbkMark", "Spare")}`;
  const later = await clean(file(`<style>${styles}</style><text class="a" y="90" font-size="80">A</text>`), inside);
  assert.equal(later.text.split("@font-face").length, 2);
  const local = read("kept", "data-font.svg").replace("src:", 'src:local("Kai Hand"),');
  assert.match(local, /local\("Kai Hand"\)[^]*format/);
  assert.doesNotMatch((await clean(local, inside)).text, /Kai|local|format/);
  assert.deepEqual(seen.map(([kind]) => kind), ["picture", "font", "font", "font"]);
  const refusing = { picture: () => ({ why: "holds a broken picture" }), font: () => ({ why: "holds a font" }) };
  assert.equal((await clean(read("kept", "figma.svg"), refusing)).why, "holds a broken picture");
  assert.equal((await clean(read("kept", "data-font.svg"), refusing)).why, "holds a font");
  // Drawn in some letter of this computer, before and after, so the look at it says nothing.
  const broken = { ...inside, font: (bytes) => ({ bytes: Buffer.concat([bytes.subarray(0, 40), Buffer.alloc(900)]) }) };
  assert.match((await clean(read("kept", "data-font.svg"), broken)).why, /^holds a font that no browser can open; turn the words/);
});

test("a clean drawing is cleaned to the same text again, with its sides", { skip }, async () => {
  for (const name of ["figma", "prefixed", "sketch", "svgo"]) {
    const inside = { picture: async (bytes) => ({ mime: "image/png", bytes }), font: NOTHING.font };
    const once = await clean(read("kept", `${name}.svg`), inside);
    const twice = await clean(once.text, inside);
    assert.equal(twice.text, once.text, name);
  }
  const sides = async (more) => {
    const { w, h } = await words(file(RECT, more));
    return [w, h];
  };
  assert.deepEqual(await sides('viewBox="0 0 400 200"'), [400, 200]);
  assert.deepEqual(await sides('viewBox="0 0 400 200" width="100"'), [100, 50]);
  assert.deepEqual(await sides('viewBox="0 0 400 200" width="100%" height="1in"'), [192, 96]);
  assert.deepEqual(await sides('width="300" height="200"'), [300, 200]);
});

test("a path is kept up to the first sign that is none of one", () => {
  const same = [
    "M0 0h9v9z", "m1-2.5.5e1,3L4 5 6 7z", "M0 0a1 1 0 01.5.5", "M0 0A25,25 0 1150,25z", "M1 2C3 4 5 6 7 8 9 1 2 3 4 5", "M0 0h1 2 3", "",
  ];
  for (const d of same) assert.equal(pathOf(d), d);
  const cut = [
    ["M0 0h9 KUNDE", "M0 0h9"], ["M0 0h9 a word", "M0 0h9"], ["L0 0", ""], ["M0 0L1", "M0 0"], ["M0 0h9 3 x", "M0 0h9 3"], ["a", ""],
  ];
  for (const [d, kept] of cut) assert.equal(pathOf(d), kept, d);
  assert.equal(pointsOf("1,2 3,4 a word", 4), "1,2 3,4");
  assert.equal(pointsOf("1,2 3,4 5", 4), "1,2 3,4");
});
