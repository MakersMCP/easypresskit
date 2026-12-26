"use strict";

// lib/shots.js: page.jpg and prints.jpg, small enough to go through makersmcp as they are and
// large enough to be read there.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { lookOf, besideOf } = require("./firms");
const { studio } = require(path.join(LIB, "chrome"));
const { pageOf, cssOf } = require(path.join(LIB, "look"));
const { drawLetter } = require(path.join(LIB, "letter"));
const { drawSheet } = require(path.join(LIB, "sheet"));
const { shootPage, shootPrints, planOf, PAGE, PRINTS } = require(path.join(LIB, "shots"));
const { read } = require(path.join(LIB, "meta"));

const chrome = { skip: WITHOUT_CHROME, timeout: 60_000 };
let browser;
test.before(async () => {
  if (!WITHOUT_CHROME) browser = await studio();
});
test.after(() => browser && browser.close());

const kit = (name) => ({ ...lookOf(name), brandName: "" });
const isBound = (bytes, { side, most }) => {
  const { kind, w, h } = read(bytes);
  assert.equal(kind, "jpeg");
  assert.ok(Math.max(w, h) <= side && bytes.length <= most, `${w} x ${h}, ${bytes.length} bytes`);
  return { w, h };
};

test("a page of any length is drawn at half its size or larger, in columns that fit the picture", () => {
  for (const [wide, phone] of [
    [900, 1500],
    [3000, 5000],
    [5000, 9000],
    [9000, 16_000],
    [30_000, 60_000],
  ]) {
    const plan = planOf(wide, phone);
    assert.ok(plan.scale >= 0.5, `${wide} ${plan.scale}`);
    assert.ok((plan.wide * 1476 + plan.phone * 396 + 36) * plan.scale <= PAGE.side + 1, JSON.stringify(plan));
    assert.ok((plan.high + 84) * plan.scale + 18 <= PAGE.side + 1, JSON.stringify(plan));
  }
});

test("page.jpg and prints.jpg of a kit stay under 300 KB together and 1,600 px", chrome, async () => {
  const k = kit("lanternfish");
  const beside = { ...besideOf(k), "press.css": { bytes: Buffer.from(cssOf(k)), mime: "text/css" } };
  const { bytes: page, shown } = await shootPage(browser, { html: pageOf(k), beside });
  const { h } = isBound(page, PAGE);
  assert.ok(h > 600);
  // This page is longer than the picture is high at the width of a computer.
  assert.deepEqual(shown.map(({ on }) => on), ["on a computer", "on a phone"]);
  assert.ok(shown[0].share > 30 && shown[0].share < 100 && shown[1].share === 100, JSON.stringify(shown));
  const small = "<!doctype html><title>x</title><p>A page of one line.</p>";
  assert.deepEqual((await shootPage(browser, { html: small, beside: {} })).shown.map(({ share }) => share), [100, 100]);
  const prints = await shootPrints(browser, [(await drawSheet(k, browser)).prints, (await drawLetter(k, browser)).prints]);
  const { w } = isBound(prints, PRINTS);
  assert.ok(w > 1000);
  assert.ok(page.length + prints.length <= 300 * 1024);
});

// How dark the middle of a picture is there, from 0 to 255, asked in Chrome.
async function lightAt(bytes, places) {
  const page = await browser.openPage('<!doctype html><img src="a.jpg">', {
    width: 400,
    height: 400,
    files: { "a.jpg": { bytes, mime: "image/jpeg" } },
  });
  const light = await page.evaluate(`(() => {
    const [image] = document.images;
    const [width, height] = [image.naturalWidth, image.naturalHeight];
    const pen = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d");
    pen.drawImage(image, 0, 0);
    return ${JSON.stringify(places)}.map(([x, y]) => pen.getImageData(Math.round(x * width), Math.round(y * height), 1, 1).data[0]);
  })()`);
  await page.close();
  return light;
}

test(
  "photos so full that a JPEG would be larger are drawn at a lower quality, and a page too long is shown in part and says so",
  chrome,
  async () => {
    const noise =
      '<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="900"><filter id="a"><feTurbulence baseFrequency=".9"/></filter>' +
      '<rect width="1440" height="900" filter="url(#a)"/></svg>';
    const html = `<!doctype html><title>x</title><style>body{margin:0}img{width:100%}</style>${'<img src="n.svg">'.repeat(4)}<p>End</p>`;
    const beside = { "n.svg": { bytes: Buffer.from(noise), mime: "image/svg+xml" } };
    isBound((await shootPage(browser, { html, beside })).bytes, PAGE);
    const long = '<!doctype html><title>x</title><body style="margin:0;background:#fff"><div style="height:30000px"></div>';
    const { bytes, shown } = await shootPage(browser, { html: long, beside: {} });
    isBound(bytes, PAGE);
    assert.ok(shown.every(({ share }) => share > 0 && share < 100), JSON.stringify(shown));
    // The page is white and the ground gray, and the page goes to the foot of the picture.
    const [page, ground] = await lightAt(bytes, [
      [0.3, 0.95],
      [0.004, 0.95],
    ]);
    assert.ok(page > 245 && ground < 230, `${page} ${ground}`);
  },
);

test("the words above a column are whole: in the picture, above the column, and beside each other", chrome, async () => {
  for (const height of [600, 2950, 30_000]) {
    const seen = [];
    const watched = {
      ...browser,
      openPage: async (...given) => {
        const page = await browser.openPage(...given);
        const { close } = page;
        page.close = async () => {
          seen.push(
            await page.evaluate(`(() => {
              const range = document.createRange();
              const place = ({ left, right, top, bottom }) => ({ left, right, top, bottom });
              const words = [...document.querySelectorAll("p")].map((one) => (range.selectNodeContents(one), place(range.getBoundingClientRect())));
              const columns = [...document.images].map((one) => place(one.getBoundingClientRect()));
              return { words, columns, wide: innerWidth };
            })()`),
          );
          return close.call(page);
        };
        return page;
      },
    };
    const html = `<!doctype html><title>x</title><body style="margin:0;background:#fff"><div style="height:${height}px"></div>`;
    await shootPage(watched, { html, beside: {} });
    const { words, columns, wide } = seen.find((one) => one.words.length === 2);
    const told = JSON.stringify({ height, words, wide });
    assert.ok(columns.length >= 2, told);
    for (const { left, right, top, bottom } of words) {
      assert.ok(left >= 0 && right <= wide && top >= 0 && right - left > 100, told);
      assert.ok(columns.every((column) => bottom <= column.top), told);
    }
    assert.ok(words[0].right < words[1].left, told);
  }
});

test("the answer says whether the phone column has the whole page, else where the rest is", () => {
  const { lookAt } = require(path.join(LIB, "answer"));
  const shown = (share) => [{ on: "on a computer", share: 40 }, { on: "on a phone", share }];
  const job = { sheet: {}, letter: null, web: "press", inPage: null };
  const FIRST = "Look at page.jpg and prints.jpg before you hand the kit on.";
  assert.equal(lookAt({ ...job, shown: shown(100) }), `${FIRST} page.jpg has the whole page in its phone column.`);
  const cut = `${FIRST} page.jpg has the first 62 % of the page in its phone column: open`;
  assert.equal(lookAt({ ...job, shown: shown(62) }), `${cut} press/index.html for the rest.`);
  assert.equal(lookAt({ ...job, web: "embargoed", shown: shown(62) }), `${cut} embargoed/index.html for the rest.`);
  assert.equal(lookAt({ ...job, inPage: [], shown: shown(62) }), `${cut} press/index.html of press-page.zip for the rest.`);
});

test("a column ends where it cuts no line of a table, however its rows lie on parts of a pixel", chrome, async () => {
  const row = '<tr><td style="padding:7.3px 0;font:17px/1.58 sans-serif;border-top:1px solid #000">Water and salt';
  const style = "<style>body{margin:0;background:#fff}table{width:100%;border-collapse:collapse}</style>";
  const html = `<!doctype html><title>x</title>${style}<table>${row.repeat(220)}</table>`;
  const cuts = [];
  const watched = {
    ...browser,
    openPage: async (...given) => {
      const page = await browser.openPage(...given);
      const { evaluate } = page;
      page.evaluate = async (expression, ...rest) => {
        const answer = await evaluate.call(page, expression, ...rest);
        if (Array.isArray(answer) && answer.length > 1 && answer.every(Number.isFinite)) {
          const rows = await evaluate.call(
            page,
            '[...document.querySelectorAll("tr")].map((one) => one.getBoundingClientRect().top + scrollY)',
          );
          for (const end of answer.slice(0, -1)) cuts.push(Math.min(...rows.map((top) => Math.abs(top - end))));
        }
        return answer;
      };
      return page;
    },
  };
  await shootPage(watched, { html, beside: {} });
  assert.ok(cuts.length > 0 && Math.max(...cuts) <= 1.5, cuts.join());
});

test("the pages of a release in prints.jpg are those of its PDF: as many, and the last one has its end", chrome, async () => {
  const k = kit("lanternfish");
  const words = "Lanternfish puts a lamp on the handlebar that nobody has to charge. ".repeat(12);
  const blocks = Array.from({ length: 9 }, () => ({ k: "p", text: words }));
  const { pages, prints } = await drawLetter({ ...k, release: { ...k.release, blocks } }, browser);
  assert.ok(pages > 1 && prints.pages === pages);
  assert.equal(pages, 3);
  const bytes = await shootPrints(browser, [prints]);
  isBound(bytes, PRINTS);
  // Beside each other, each with dark words in its first third.
  const across = (page, at) => (page + 0.15 + (at % 60) * 0.005) / 3;
  const places = (page) => Array.from({ length: 900 }, (_, at) => [across(page, at), 0.1 + Math.floor(at / 60) * 0.01]);
  for (const page of [0, 1, 2]) assert.ok(Math.min(...(await lightAt(bytes, places(page)))) < 150, `page ${page + 1} is empty there`);
});

test("a release that fills its only page stands in prints.jpg where it stands on its paper, in Arabic too", chrome, async () => {
  const k = kit("lanternfish");
  // Nothing dark is in the margin at the left, on any line.
  const margin = Array.from({ length: 6000 }, (_, at) => [0.018 + (at % 12) * 0.0025, 0.02 + Math.floor(at / 12) * 0.0019]);
  const words = (count) => Array.from({ length: count }, (_, at) => ["مصباح", "دراجة", "يضيء", "وحده"][at % 4]).join(" ");
  // The lengths at which the letters are set a step smaller, and the page is filled again.
  for (let count = 464; count <= 528; count += 8) {
    const release = { ...k.release, blocks: [{ k: "p", text: words(count) }] };
    const { pages, prints } = await drawLetter({ ...k, lang: "ar", rtl: true, release }, browser);
    assert.equal(pages, 1, `${count} words`);
    assert.ok(Math.min(...(await lightAt(await shootPrints(browser, [prints]), margin))) > 200, `${count} words stand in the margin`);
  }
});
