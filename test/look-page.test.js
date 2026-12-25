"use strict";

// The press page in the real Chrome, at the three widths and on paper: nothing stands outside
// the page or over something else, no picture is drawn larger than it is, and all are loaded.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { NAMES, lookOf, besideOf } = require("./firms");
const { pageOf, cssOf } = require(path.join(LIB, "look"));
const { studio } = require(path.join(LIB, "chrome"));

const chrome = { skip: WITHOUT_CHROME, timeout: 60_000 };
let browser;
test.before(async () => {
  if (!WITHOUT_CHROME) browser = await studio();
});
test.after(() => browser && browser.close());

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 360, height: 740, mobile: true },
];
async function opened(k, use) {
  const files = { ...besideOf(k), "press.css": { bytes: Buffer.from(cssOf(k)), mime: "text/css" } };
  const page = await browser.openPage(pageOf(k), { ...WIDTHS[0], files });
  try {
    return await use(page);
  } finally {
    await page.close();
  }
}

// Runs in the page: what of it is wrong, as lines.
const WRONG = `(() => {
  const wrong = [];
  const wide = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > wide) wrong.push("the page is " + document.documentElement.scrollWidth + " wide");
  const seen = [...document.querySelectorAll("h1,h2,h3,p,td,th,li,figure,img,video")].filter((one) => one.getClientRects().length);
  const name = (one) => one.tagName + " " + (one.textContent || one.getAttribute("src") || "").trim().slice(0, 30);
  for (const one of seen) {
    const { left, right } = one.getBoundingClientRect();
    if (left < -1 || right > wide + 1) wrong.push(name(one) + " stands outside");
    const isCut = one.clientWidth && one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflow !== "visible";
    if (isCut) wrong.push(name(one) + " is cut");
  }
  for (const one of document.images) {
    const { width } = one.getBoundingClientRect();
    if (!one.complete || !one.naturalWidth) wrong.push(name(one) + " is not loaded");
    const isPicture = one.closest(".row,.wide,.first,.key");
    if (isPicture && width > one.getAttribute("width") * 1.01) wrong.push(name(one) + " is drawn larger than it is");
  }
  const figures = [...document.querySelectorAll("figure,.contact,.zip,section")].filter((one) => one.getClientRects().length);
  for (const one of figures) for (const other of figures) {
    if (one === other || one.contains(other) || other.contains(one)) continue;
    const [a, b] = [one.getBoundingClientRect(), other.getBoundingClientRect()];
    const [across, down] = [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)];
    if (across > 1 && down > 1) wrong.push(name(one) + " stands over " + name(other));
  }
  return wrong;
})()`;

for (const name of NAMES) {
  test(`the page of ${name} is whole at 1440, 768 and 360 px and on paper`, chrome, () =>
    opened(lookOf(name), async (page) => {
      for (const width of WIDTHS) {
        await page.resize(width);
        assert.deepEqual(await page.evaluate(WRONG), [], `${width.width} px`);
      }
      // A page of A4 less its margins, as paper is laid out.
      await page.resize({ width: 680, height: 960 });
      await page.media({ media: "print" });
      assert.deepEqual(await page.evaluate(WRONG), [], "on paper");
    }),
  );
}

test("small pictures end at their own width, on paper too, and do not stand over each other", chrome, () => {
  const k = lookOf("lanternfish");
  const small = ({ web, print, ...one }, at) => ({ ...one, web: [web[0]], print, w: 700 - at * 60, h: 500 });
  return opened({ ...k, pictures: k.pictures.map(small) }, async (page) => {
    assert.deepEqual(await page.evaluate(WRONG), []);
    await page.resize({ width: 680, height: 960 });
    await page.media({ media: "print" });
    assert.deepEqual(await page.evaluate(WRONG), []);
  });
});

test(
  "three logos stand in one line where there is room, else two and the last over the whole width, and one alone fills it",
  chrome,
  () => {
    const k = lookOf("lanternfish");
    const three = Array.from({ length: 3 }, () => k.logos[0]);
    const lines = `(() => {
    const plates = [...document.querySelectorAll(".swatch")].map((one) => one.getBoundingClientRect());
    const all = document.querySelector(".swatches").getBoundingClientRect().width;
    return plates.map(({ top, width }) => [Math.round(top - plates[0].top) > 0, Math.round((width / all) * 10)]);
  })()`;
    return opened({ ...k, logos: three }, async (page) => {
      assert.deepEqual(await page.evaluate(lines), [
        [false, 3],
        [false, 3],
        [false, 3],
      ]);
      await page.resize(WIDTHS[1]);
      assert.deepEqual(
        (await page.evaluate(lines)).map(([down, wide]) => [down, wide >= 9]),
        [
          [false, false],
          [false, false],
          [true, true],
        ],
      );
    }).then(() => opened(k, async (page) => assert.equal((await page.evaluate(lines))[0][1], 10)));
  },
);

test("a picture far below the window that waits to be scrolled to is loaded when a page is given", chrome, async () => {
  const { bytes, mime } = Object.values(besideOf(lookOf("fernmoor"))).at(0) || {
    bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
    mime: "image/svg+xml",
  };
  const html = '<!doctype html><div style="height:9000px"></div><img src="a" loading="lazy" width="9" height="9">';
  const from = Date.now();
  const page = await browser.openPage(html, { ...WIDTHS[0], files: { a: { bytes, mime } } });
  assert.equal(await page.evaluate("document.images[0].naturalWidth"), 9);
  assert.ok(Date.now() - from < 20_000);
  await page.close();
});

test("in Arabic the page is mirrored: the headings of its parts stand at the right", chrome, () =>
  opened(lookOf("qandil"), async (page) => {
    const [heading, whole] = await page.evaluate(`[document.querySelector("section h2").getBoundingClientRect().right, innerWidth]`);
    assert.ok(heading > whole * 0.7, `${heading} of ${whole}`);
  }),
);
