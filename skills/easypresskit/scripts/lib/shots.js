"use strict";

// The two pictures to look at before the kit goes on: page.jpg, the page as a wide window and
// a phone show it, and prints.jpg, the fact sheet and the pages of the release.
//
// They are small on purpose. An assistant that gets them through makersmcp gets 300 KB of
// pictures at most and sees none larger than 1,568 px, so page.jpg is drawn at that size and
// its type is drawn at the size it is read at. A page that is too long for words to stay
// readable there is not shown to its end, and the picture says so itself.

const { escapeHtml } = require("./inline");
const { size: sizeOf } = require("./text");

// The longer side in pixels and the bytes at most.
const PAGE = { side: 1568, most: 180 * 1024 };
const PRINTS = { side: 1600, most: 110 * 1024 };
const PRINTS_MOST = 4;
// The least a page of 17 px type is drawn at. A page of many photos may come out 15 % smaller yet to stay
// under its bytes, where its words could still be read; smaller was not tried.
const LEAST = 0.5;
const [WIDE, PHONE] = [1440, 360];
// Between two columns, and above them, in pixels of the page; and what comes to that above them,
// in pixels of the picture. The words there say what a column is. They stand right above it and
// go on in a second line where it is narrow, for which there is room at LEAST too.
const [GAP, LINE] = [36, 48];
const FREE = 18;
const UNDER = 5;
const GROUND = "#d8d8d8";

// ─── JPEGs of a bounded size ──────────────────────────────────────────────

const QUALITIES = [82, 74, 66, 58, 50];

// The page `page` of `width` by `height` as a JPEG of `most` bytes at most: at a lower quality
// first, then smaller.
async function jpegOf(page, { width, height, most }) {
  for (let scale = 1; scale > 0.2; scale *= 0.85) {
    for (const quality of QUALITIES) {
      const bytes = await page.shot({ width, height, scale, format: "jpeg", quality });
      if (bytes.length <= most) return bytes;
    }
  }
  throw new Error(`A picture of the kit does not come under ${sizeOf(most)}`);
}

// Pieces on a grey ground as one JPEG. Each piece is { bytes, x, y, width, height }, or words
// that stand at the foot of such a place, { words, x, y, width, height }.
async function composed(studio, pieces, { width, height, most, type = 14 }) {
  const files = {};
  const drawn = pieces.map(({ bytes, words, x, y, width: w, height: h }, at) => {
    const place = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
    if (words) return `<p style="${place}">${escapeHtml(words)}</p>`;
    files[`${at}.png`] = { bytes, mime: "image/png" };
    return `<img src="${at}.png" style="${place}">`;
  });
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:${GROUND}}img,p{position:absolute;margin:0}
p{display:flex;align-items:flex-end;font:600 ${type}px/1.2 system-ui,sans-serif;color:#222}</style>${drawn.join("")}`;
  const page = await studio.openPage(html, { width: Math.ceil(width), height: Math.ceil(height), files });
  try {
    return await jpegOf(page, { width: Math.ceil(width), height: Math.ceil(height), most });
  } finally {
    await page.close();
  }
}

// ─── the page ─────────────────────────────────────────────────────────────

// Runs in the page: every picture loaded, also those a reader would have to scroll to, and
// drawn at the size it has now. A picture taken before that has holes in it.
const SETTLED = `(async () => {
  for (const image of document.images) image.loading = "eager";
  await document.fonts.ready;
  await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  return document.documentElement.scrollHeight;
})()`;

// Runs in the page: the ends of columns of `high` pixels, each moved up by 30 % of that at most
// to the place that cuts the fewest lines of text and pictures, then the fewest whole parts.
const ENDS = `((high, whole) => {
  const placed = ({ top, bottom }) => [top + scrollY, bottom + scrollY];
  const parts = [...document.querySelectorAll("p,li,tr,h1,h2,h3,h4,figcaption")].map((one) => placed(one.getBoundingClientRect()));
  const solid = [...document.querySelectorAll("img,video,.swatch")].map((one) => placed(one.getBoundingClientRect()));
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode()) {
    range.selectNodeContents(texts.currentNode);
    solid.push(...[...range.getClientRects()].map(placed));
  }
  // The rows of a table touch each other at a part of a pixel, which is no cut.
  const cutBy = (list, at) => list.filter(([top, bottom]) => top < at - 1 && bottom > at + 1).length;
  const calm = (from, to) => {
    const near = [...parts, ...solid].map(([top]) => Math.floor(top)).filter((top) => top > from && top > to - 0.3 * high && top < to);
    const places = [to, ...new Set(near)].map((at) => [cutBy(solid, at), cutBy(parts, at), -at]);
    places.sort((one, other) => one[0] - other[0] || one[1] - other[1] || one[2] - other[2]);
    return -places[0][2];
  };
  const ends = [];
  for (let from = 0; from < whole && ends.length < 40; from = ends.at(-1)) {
    ends.push(whole - from <= high ? whole : calm(from, from + high));
  }
  return ends;
})`;

// How many columns the two pages get, and how high: those with the largest drawing. Where that
// is under LEAST the type is kept at LEAST and the columns are as many as there is room for.
function planOf(wideHigh, phoneHigh) {
  let best = null;
  for (let wide = 1; wide <= 8; wide++) {
    for (let phone = 1; phone <= 12; phone++) {
      // An end is moved up to a calm place, so a column gets a little more than its share.
      const high = Math.max(wideHigh / wide, phoneHigh / phone) * (wide + phone > 2 ? 1.08 : 1);
      const width = wide * (WIDE + GAP) + phone * (PHONE + GAP) + GAP;
      const scale = Math.min(1, PAGE.side / width, (PAGE.side - FREE) / (high + LINE + GAP));
      if (!best || scale > best.scale) best = { wide, phone, high, scale };
    }
  }
  if (best.scale >= LEAST) return best;
  const side = PAGE.side / LEAST;
  const high = (PAGE.side - FREE) / LEAST - LINE - GAP;
  const wide = Math.max(1, Math.floor((side - GAP - (PHONE + GAP)) / (WIDE + GAP)));
  const phone = Math.max(1, Math.floor((side - GAP - wide * (WIDE + GAP)) / (PHONE + GAP)));
  return { wide, phone, high, scale: LEAST };
}

// The page at one width in `most` columns of `high`: [{ bytes, high }], and how far it goes.
async function columnsOf(page, { width, whole, high, most, scale }) {
  const ends = (await page.evaluate(`${ENDS}(${Math.round(high)}, ${whole})`)).slice(0, most);
  const columns = [];
  for (const [at, end] of ends.entries()) {
    const from = at ? ends[at - 1] : 0;
    columns.push({ bytes: await page.shot({ y: from, width, height: end - from, scale }), high: end - from });
  }
  return { columns, shown: ends.at(-1) };
}

const PLACES = [
  { width: WIDE, height: 900, mobile: false, on: "on a computer", called: "On a computer, 1,440 px wide" },
  { width: PHONE, height: 740, mobile: true, on: "on a phone", called: "On a phone, 360 px wide" },
];
// How much of the page a picture of it shows, in percent, and 100 for all of it alone.
const shareOf = (shown, whole) => (shown >= whole ? 100 : Math.min(99, Math.round((shown / whole) * 100)));
// The phone's column is the last and goes down furthest: what is not in it is not in the picture.
const toldOf = ({ called, mobile }, share) =>
  (share === 100 ? `${called}, to its end` : `${called}: its first ${share} %${mobile ? ". Open index.html for the rest" : ""}`);

// page.jpg: the page `html` with the files `beside` it, at 1,440 px and on a phone, as
// { bytes, shown }: of each, "on a phone", how many percent of it the picture shows.
async function shootPage(studio, { html, beside }) {
  const page = await studio.openPage(html, { width: WIDE, height: 900, files: beside });
  try {
    const heights = [];
    for (const place of PLACES) {
      await page.resize(place);
      heights.push(await page.evaluate(SETTLED));
    }
    const plan = planOf(...heights);
    const { scale, high } = plan;
    const pieces = [];
    const told = [];
    let x = GAP;
    let tallest = 0;
    for (const [at, place] of PLACES.entries()) {
      await page.resize(place);
      const whole = await page.evaluate(SETTLED);
      const { columns, shown } = await columnsOf(page, { width: place.width, whole, high, most: at ? plan.phone : plan.wide, scale });
      told.push({ on: place.on, share: shareOf(shown, whole) });
      const across = columns.length * (place.width + GAP) - GAP;
      pieces.push({ words: toldOf(place, told.at(-1).share), x: x * scale, y: 0, width: across * scale, height: LINE * scale + FREE - UNDER });
      for (const { bytes, high: long } of columns) {
        pieces.push({ bytes, x: x * scale, y: LINE * scale + FREE, width: place.width * scale, height: long * scale });
        x += place.width + GAP;
        tallest = Math.max(tallest, long);
      }
    }
    const sides = { width: x * scale, height: (tallest + LINE + GAP) * scale + FREE };
    return { bytes: await composed(studio, pieces, { ...sides, most: PAGE.most }), shown: told };
  } finally {
    await page.close();
  }
}

// ─── the prints ───────────────────────────────────────────────────────────

const PER_MM = 96 / 25.4;

// Chrome draws no PDF without a window to read it in, so the pages of the release are laid out
// as columns of a page's height, which break where its paper breaks, by the same rules.
function asColumns({ html, width, height, margins, pages, foot }) {
  if (!margins) return html;
  const { top, side, bottom } = margins;
  const [inside, high] = [width - 2 * side, height - top - bottom];
  // One that fills its only page to the last line can come out a line longer on a screen, whose
  // letters stand at whole pixels: it goes on into the margin and not into a column beside it.
  const columns = pages > 1 ? `column-width:${inside}mm;column-gap:${2 * side}mm;column-fill:auto` : "";
  const style = `<style>html{background:#fff}body{width:${inside}mm;height:${high}mm;margin:${top}mm ${side}mm ${bottom}mm;
${columns}}
.foot-line{position:absolute;top:${height - bottom + 6}mm;width:${inside}mm;display:flex;justify-content:space-between;white-space:nowrap}
.foot-line{font:8.5pt ${foot ? foot.font : "sans-serif"};color:${foot ? foot.color : "#000"}}</style>`;
  const lines = Array.from({ length: foot ? pages : 0 }, (_, at) => {
    const place = foot.rtl ? `right:${at * width + side}mm` : `left:${at * width + side}mm`;
    const number = `<span dir="ltr">${at + 1} / ${pages}</span>`;
    return `<div class="foot-line" style="${place}"><span>${escapeHtml(foot.words)}</span>${number}</div>`;
  });
  return html.replace("</head>", `${style}</head>`).replace("</body>", `${lines.join("")}</body>`);
}

// The pages of one PDF as pictures, `scale` pixels to one of the page.
async function pagesOf(studio, prints, { most, scale }) {
  const [width, height] = [prints.width * PER_MM, prints.height * PER_MM];
  const count = Math.min(prints.pages, most);
  const page = await studio.openPage(asColumns(prints), { width: Math.ceil(width), height: Math.ceil(height), files: prints.files });
  try {
    const shots = [];
    const isRtl = prints.foot && prints.foot.rtl;
    for (let at = 0; at < count; at++) {
      const x = (isRtl ? -at : at) * width;
      shots.push({ bytes: await page.shot({ x, width, height, scale }), width: width * scale, height: height * scale });
    }
    return shots;
  } finally {
    await page.close();
  }
}

// prints.jpg: the pages of the PDFs beside each other, four at most, `list` being what
// drawSheet() and drawLetter() gave as `prints`.
async function shootPrints(studio, list) {
  const count = Math.min(PRINTS_MOST, list.reduce((all, { pages }) => all + pages, 0));
  const columns = count > 3 ? 2 : count;
  const lines = Math.ceil(count / columns);
  const [width, height] = [Math.max(...list.map((one) => one.width)) * PER_MM, Math.max(...list.map((one) => one.height)) * PER_MM];
  const gap = 24;
  const scale = Math.min((PRINTS.side - gap * (columns + 1)) / (columns * width), (PRINTS.side - gap * (lines + 1)) / (lines * height));
  const pieces = [];
  for (const prints of list) {
    for (const shot of await pagesOf(studio, prints, { most: count - pieces.length, scale })) {
      const [column, line] = [pieces.length % columns, Math.floor(pieces.length / columns)];
      pieces.push({ ...shot, x: gap + column * (width * scale + gap), y: gap + line * (height * scale + gap) });
    }
  }
  const all = { width: gap + columns * (width * scale + gap), height: gap + lines * (height * scale + gap), most: PRINTS.most };
  return composed(studio, pieces, all);
}

module.exports = { shootPage, shootPrints, planOf, PAGE, PRINTS };
