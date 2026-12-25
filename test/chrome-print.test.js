"use strict";

// What the kit asks of the real Chrome beside what its siblings do: a page printed as a PDF
// whose words are read back, a picture of a part of it, the look for a dark screen, a film
// handed over in parts, and one browser that starts anew in the middle of the work.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { read } = require(path.join(LIB, "meta"));
const { pagesOf, withoutOrigin } = require(path.join(LIB, "pdf"));
const { studio, partOf, PART, HANDED_MOST } = require(path.join(LIB, "chrome"));
const { withoutLetters } = require(path.join(LIB, "fonts"));

const chrome = { skip: WITHOUT_CHROME, timeout: 60_000 };
const SIZE = { width: 400, height: 300 };
const page = (body, style = "") =>
  `<!doctype html><html lang="en"><meta name="viewport" ` +
  `content="width=device-width"><title>x</title><style>body{margin:0}${style}</style>${body}`;
let browser;
test.before(async () => {
  if (!WITHOUT_CHROME) browser = await studio();
});
test.after(() => browser && browser.close());

test(
  "a page is printed on the paper its own CSS names, and its words are read back from the file, Arabic ones too, and Japanese ones " +
    "where this computer has a font for them",
  chrome,
  async () => {
    const style = '@page{size:A4;margin:16mm 15mm;@bottom-right{content:counter(page) "/" counter(pages)}}h1{break-before:page}';
    // GitHub's machines have none: boxes would stand there, whose words are not all in the
    // file, and a kit is refused before it comes to that.
    const japanese = "\u81ea\u8ee2\u8eca\u306e\u30e9\u30a4\u30c8";
    const { none } = await withoutLetters(browser, { faces: [], head: null, body: null }, japanese);
    const drawn = none.length ? "" : japanese;
    const words =
      "<p>Offices &amp; fillings, 89&nbsp;euros</p><p lang=ar dir=rtl>\u0645\u0635\u0628\u0627\u062d " +
      `\u062f\u0631\u0627\u062c\u0629</p><p lang=ja>${drawn}</p><h1>Second</h1>`;
    const open = await browser.openPage(page(words, style), SIZE);
    const pdf = withoutOrigin(await open.print());
    await open.close();
    const pages = pagesOf(pdf);
    assert.deepEqual(
      pages.map(({ width, height }) => [Math.round(width), Math.round(height)]),
      [
        [595, 842],
        [595, 842],
      ],
    );
    const plain = pages.map((each) => each.words.replace(/\s/g, ""));
    for (const part of [
      "Offices&fillings,89euros",
      "\u0645\u0635\u0628\u0627\u062d",
      "\u062f\u0631\u0627\u062c\u0629",
      drawn,
      "1/2",
    ])
      assert.ok(plain[0].includes(part), `${part}: ${plain[0]}`);
    assert.ok(plain[1].includes("Second") && plain[1].includes("2/2"), plain[1]);
    for (const origin of ["HeadlessChrome", "CreationDate", "D:20"]) assert.equal(pdf.includes(origin), false, origin);
  },
);

test(
  "a part of a page is drawn as a picture, below the window too, at so many pixels to a point, as PNG, JPEG or WebP",
  chrome,
  async () => {
    const open = await browser.openPage(page('<div style="height:2000px;background:#c00"></div>'), SIZE);
    for (const format of ["png", "jpeg", "webp"]) {
      const shot = read(await open.shot({ x: 0, y: 1500, width: 200, height: 100, scale: 2, format, quality: 80 }));
      assert.deepEqual([shot.kind, shot.w, shot.h, shot.whole], [format, 400, 200, true]);
    }
    await open.resize({ width: 390, height: 600, scale: 1, mobile: true });
    assert.equal(await open.evaluate("innerWidth"), 390);
    const isDark = "matchMedia('(prefers-color-scheme: dark)').matches";
    assert.equal(await open.evaluate(isDark), false);
    await open.media({ dark: true });
    assert.equal(await open.evaluate(isDark), true);
    await open.media({ media: "print", dark: false });
    assert.deepEqual(await open.evaluate(`[${isDark}, matchMedia('print').matches]`), [false, true]);
    await open.close();
  },
);

test(
  "a film larger than one message is handed over in the parts its player asks for, each read as it is asked, and a whole of it is refused",
  chrome,
  async () => {
    const size = HANDED_MOST + 10;
    const asked = [];
    const film = {
      size,
      mime: "video/mp4",
      read: (from, to) => (asked.push([from, to]), Buffer.alloc(to - from, from === 0 ? 1 : 2)),
    };
    const open = await browser.openPage(page(""), { ...SIZE, files: { "a.mp4": film } });
    const part = (range) =>
      open.evaluate(
        `fetch("a.mp4", { headers: { Range: "${range}" } }).then(async (r) => [r.status, ` +
          `r.headers.get("content-range"), (await r.arrayBuffer()).byteLength])`,
      );
    assert.deepEqual(await part("bytes=0-"), [206, `bytes 0-${PART - 1}/${size}`, PART]);
    assert.deepEqual(await part(`bytes=${size - 5}-`), [206, `bytes ${size - 5}-${size - 1}/${size}`, 5]);
    assert.deepEqual(await part("bytes=10-19"), [206, `bytes 10-19/${size}`, 10]);
    assert.deepEqual(await part(`bytes=${size}-`), [416, `bytes */${size}`, 0]);
    assert.deepEqual(asked, [
      [0, PART],
      [size - 5, size],
      [10, 20],
    ]);
    await open.close();
    assert.throws(() => partOf(film), /it holds 65 MB, more than the 64 MB one message takes/);
  },
);

test(
  "a browser that starts anew in the middle of the work goes on under the same name, with nothing of the one before",
  chrome,
  async () => {
    const before = await browser.openPage(page(""), SIZE);
    await browser.again();
    await assert.rejects(before.evaluate("1"));
    const after = await browser.openPage(page("<p>on</p>"), SIZE);
    assert.equal(await after.evaluate("document.body.textContent"), "on");
    assert.match(browser.version, /\d+\.\d+/);
    await after.close();
  },
);
