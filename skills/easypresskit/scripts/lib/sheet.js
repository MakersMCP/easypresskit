"use strict";

// The fact sheet: one page, always. Its forms are tried in turn, each with the largest type
// that fits, and the one that shows most is taken. Where not even the last holds all facts
// there is no sheet, and it is told how many it would hold and which are the longest.

const { shapeOf } = require("./arrange");
const { writers, saysName, halves } = require("./markup");
const paper = require("./onpaper");
const { escapeHtml, plain } = require("./inline");
const { dayWords } = require("./days");
const { BROKEN } = require("./page-looks");
const { pagesOf } = require("./pdf");
const { quiet } = require("./quietpdf");
const { clusters, letters, wordCount } = require("./text");
const { asOfWords, say, isGeneric } = require("./words");

// In points: the type starts at MOST and goes down by STEP, to the least that can be read.
const MOST = 11;
const STEP = 0.25;
const LEAST = 8;
const leastOf = (lang) => ({ ar: 9, fa: 9, ur: 9, ja: 8.5, zh: 8.5, ko: 8.5 })[paper.baseOf(lang)] || LEAST;

// In millimeters, above, beside and below.
const AIRY = [15, 17, 13];
const DENSE = [11, 14, 9];
// A picture above the facts has the full width of the type and a height between these two, so
// that a photo of 3 to 2 and a screen of 16 to 10 may still stand there.
const HIGH = { least: 42, most: 118 };
// Pixels of a picture that is as wide as the page, about 100 to an inch: with less it is blurred.
const SHARP = 700;

// ─── what it holds ────────────────────────────────────────────────────────

// Whether a text has room beside the contact: 90 words of 640 letters, or 320 letters of a
// writing without spaces, whose letters are twice as wide and whose words nobody counts.
const hasRoom = (text, lang) =>
  (["ja", "zh"].includes(paper.baseOf(lang)) ? letters(text) <= 320 : wordCount(text) <= 90 && letters(text) <= 640);

// The longest of the kit's texts that has it.
function textFor({ press, words, lang }) {
  const short = press.texts.filter((one) => hasRoom(one.words, lang));
  const longest = short.sort((one, other) => letters(other.words) - letters(one.words))[0];
  if (!longest) return null;
  const generic = !longest.title || isGeneric(longest.title);
  return { title: generic ? say(words, "about", { name: press.name }) : longest.title, blocks: longest.blocks };
}

const typeWidth = (k) => paper.PAPERS[k.paper][0] - 2 * AIRY[1];

// The forms this kit can have, the best first.
function formsOf(k) {
  const [picture] = k.pictures;
  const high = picture ? typeWidth(k) / shapeOf(picture) : 0;
  const above = picture && high >= HIGH.least && high <= HIGH.most && picture.print.w >= SHARP;
  const inColumns = k.press.facts.length >= 8;
  const text = textFor(k);
  const pictures = [...(above ? ["above"] : []), ...(picture ? ["beside"] : []), ""];
  const forms = pictures.flatMap((place) => (inColumns ? [false, true] : [false]).map((two) => ({ place, two })));
  const all = forms.flatMap((form) => (text ? [{ ...form, text }, form] : [form]));
  return { forms: all, last: { place: "", two: inColumns, dense: true } };
}

const FORMS = { above: "wide picture above", beside: "picture beside the name", "": "no picture" };
// How much a form shows: above 9.5 pt larger type is worth nothing more, and a wide picture is
// worth more than any type.
const worth = ({ place, text }, pt) => Math.min(pt, 9.5) + ({ above: 2.2, beside: 1.2 }[place] || 0) + (text ? 0.6 : 0);

// ─── its page ─────────────────────────────────────────────────────────────

function sheetCss(k, { place, two, dense, text }) {
  const [w, h] = paper.PAPERS[k.paper];
  const [above, side, below] = dense ? DENSE : AIRY;
  const { soft, line, ink } = k.theme.paper;
  const tall = paper.isTall(k.lang);
  const shape = place ? shapeOf(k.pictures[0]) : 1;
  const beside = Math.min(shape < 1 ? 44 : 62, 62 * shape);
  const labels = two || k.press.facts.some(({ label }) => clusters(label).length > 22) ? 34 : 30;
  return `@page{size:${w}mm ${h}mm;margin:0}
html{--pt:10}
body{font-size:calc(var(--pt)*1pt);line-height:${paper.baseOf(k.lang) === "ar" ? 1.62 : tall ? 1.6 : 1.42}}
.page{width:${w}mm;height:${h - 0.1}mm;padding:${above}mm ${side}mm ${below}mm;display:flex;flex-direction:column;overflow:hidden}
.page>*{flex:none}
.emb{font-size:9pt;font-weight:700;margin-bottom:5mm;padding-bottom:2.5mm;border-bottom:.5mm solid ${ink}}
.top{font-size:9pt;min-height:6mm}
${paper.logoCss(k, 70)}
h1{font-size:26pt;line-height:${tall ? 1.35 : 1.12};letter-spacing:${tall ? 0 : "-.01em"};margin-top:9mm;overflow-wrap:anywhere}
.top h1{font-size:inherit;line-height:0;margin:0}
.said{font-family:${paper.headStack(k)};font-weight:${paper.headWeight(k)};font-size:${place === "beside" ? 17 : 19}pt;
  line-height:${tall ? 1.45 : 1.24};letter-spacing:${tall ? 0 : "-.01em"};margin-top:9mm;max-width:150mm;text-wrap:pretty;
  overflow-wrap:anywhere}
.line{font-size:13pt;line-height:${tall ? 1.6 : 1.38};margin-top:2.5mm;max-width:150mm;text-wrap:pretty;overflow-wrap:anywhere}
figure{overflow:hidden}
figure img{width:100%;height:100%;object-fit:contain;display:block}
.wide{height:${((w - 2 * side) / shape).toFixed(2)}mm;margin-top:7mm}
.head{display:grid;grid-template-columns:minmax(0,1fr) ${beside.toFixed(2)}mm;column-gap:9mm;margin-top:9mm;align-items:start}
.head h1,.head .said{margin-top:0}
.head figure{height:${(beside / shape).toFixed(2)}mm}
.lost img{border:.25mm solid ${line}}
.facts{display:grid;grid-template-columns:${two ? "minmax(0,1fr) minmax(0,1fr)" : "minmax(0,1fr)"};column-gap:9mm;margin-top:7mm}
table{border-collapse:collapse;width:100%;align-self:start;font-variant-numeric:lining-nums}
th,td{text-align:start;vertical-align:baseline;padding:${dense ? 0.3 : 0.42}em 0;border-top:.25mm solid ${line};overflow-wrap:anywhere;
  hyphens:auto}
tr:first-child>*{border-top:.5mm solid ${ink}}
th{font-weight:400;color:${soft};width:${labels}%;padding-inline-end:3mm;overflow-wrap:break-word}
td{text-wrap:pretty}
.foot{display:grid;grid-template-columns:${text ? "1.55fr 1fr" : "1fr"};column-gap:9mm;margin-top:7mm}
h2{font-size:1em;font-weight:700;margin-bottom:.3em}
.foot p{text-wrap:pretty}
.foot p+p{margin-top:.6em}
.foot ul,.foot ol{padding-inline-start:1.2em}
.end{margin-top:auto;padding-top:4mm;display:flex;justify-content:space-between;gap:6mm;font-size:8pt;color:${soft}}
.end>:first-child{overflow-wrap:break-word}`;
}

function sheetBody(k, { place, two, text }) {
  const write = writers(k);
  const { press } = k;
  const row = ({ label, value }) => `<tr><th scope="row">${write.text(label)}</th><td>${write.html(value)}</td></tr>`;
  const tables = (two ? halves(press.facts, paper.baseOf(k.lang) === "ja" ? 18 : 30) : [press.facts])
    .map((facts) => `<table><tbody>${facts.map(row).join("")}</tbody></table>`).join("");
  const picture = place && `<figure class="${place === "above" ? "wide" : "beside"}${k.pictures[0].lostPaper ? " lost" : ""}">` +
    `<img src="print.jpg" alt="${escapeHtml(k.pictures[0].caption)}"></figure>`;
  const line = write.text(plain(press.line));
  const isNamed = saysName(paper.paperLogo(k), k);
  const name = isNamed ? `<p class="said">${line}</p>` : `<h1>${write.text(press.name)}</h1><p class="line">${line}</p>`;
  const [contact] = press.contacts;
  const reach = contact ? `<p>${paper.contactLines(write, contact)}</p>` : write.blocks(press.contactWords);
  const foot = [
    text && `<div><h2>${write.text(text.title)}</h2>${write.blocks(text.blocks)}</div>`,
    reach && `<div><h2>${write.heading("contact")}</h2>${reach}</div>`,
  ].filter(Boolean).join("");
  const address = k.page ? `<span>${paper.addressOf(k)}</span>` : "";
  return `<div class="page">${paper.embargoLine(k)}${paper.topLine(k, write, "sheet", "")}
${place === "beside" ? `<div class="head"><div>${name}</div>${picture}</div>` : `${name}${picture}`}
<div class="facts">${tables}</div>
${foot && `<div class="foot">${foot}</div>`}
<div class="end"><span>${write.text(asOfWords(k.words, k.lang, dayWords(k.asOf, k.lang)))}</span>${address}</div></div>`;
}

const titleOf = (k) => `${k.press.name}: ${say(k.words, "sheet")}`;
const sheetOf = (k, form) => paper.paperDocument(k, { title: titleOf(k), css: sheetCss(k, form), body: sheetBody(k, form) });

// ─── the largest type that fits ───────────────────────────────────────────

// Runs in the page: the largest type, in points, at which it holds everything, found by
// halving, or 0. The page is left with it.
const FIT = `((least, most, step) => {
  const page = document.querySelector(".page");
  const isOver = (pt) => {
    document.documentElement.style.setProperty("--pt", pt);
    return page.scrollHeight > page.clientHeight || page.scrollWidth > page.clientWidth || ${BROKEN} ||
      [...document.querySelectorAll("th,td,h1,.line,p,.end")].some((one) => one.scrollWidth > one.clientWidth + 1);
  };
  let [from, to, best] = [0, Math.round((most - least) / step), -1];
  while (from <= to) {
    const middle = (from + to) >> 1;
    if (isOver(least + middle * step)) to = middle - 1;
    else [best, from] = [middle, middle + 1];
  }
  const pt = best < 0 ? 0 : least + best * step;
  isOver(pt || least);
  return pt;
})`;

// Opens the sheet in this form and gives its page with the type it fits at to `then`.
async function withSheet(k, form, studio, then) {
  const files = paper.paperFiles(k, { picture: form.place !== "" });
  const page = await studio.openPage(sheetOf(k, form), { width: 1000, height: 1200, files });
  try {
    return await then(page, await page.evaluate(`${FIT}(${form.dense ? LEAST : leastOf(k.lang)}, ${MOST}, ${STEP})`));
  } finally {
    await page.close();
  }
}
const typeOf = (k, form, studio) => withSheet(k, form, studio, (page, pt) => pt);

async function bestForm(k, studio) {
  const { forms, last } = formsOf(k);
  let best = null;
  for (const form of forms) {
    // Not even the largest type would make this one the best.
    if (best && worth(form, MOST) <= best.worth) continue;
    const pt = await typeOf(k, form, studio);
    if (pt && (!best || worth(form, pt) > best.worth)) best = { form, worth: worth(form, pt) };
  }
  if (best) return best.form;
  return (await typeOf(k, last, studio)) ? last : null;
}

// How many of the facts the sheet would hold, from the first on, and the three longest.
async function toldOf(k, studio) {
  const { facts } = k.press;
  let [from, to] = [0, facts.length - 1];
  while (from < to) {
    const middle = (from + to + 1) >> 1;
    const less = { ...k, press: { ...k.press, facts: facts.slice(0, middle) } };
    if (await typeOf(less, formsOf(less).last, studio)) from = middle;
    else to = middle - 1;
  }
  const long = ({ label, value }) => clusters(label).length + clusters(plain(value)).length;
  const longest = [...facts].sort((one, other) => long(other) - long(one)).slice(0, 3).map(({ label }) => label);
  return { pdf: null, holds: from, of: facts.length, longest };
}

// { pdf, pages: 1, pt, form, prints }, or { pdf: null, holds, of, longest }.
async function drawSheet(k, studio) {
  const form = await bestForm(k, studio);
  if (!form) return toldOf(k, studio);
  return withSheet(k, form, studio, async (page, pt) => {
    const pdf = await page.print();
    const pages = pagesOf(pdf);
    if (!pages || pages.length !== 1) throw new Error("The fact sheet did not come out as one page");
    const [width, height] = paper.PAPERS[k.paper];
    const html = sheetOf(k, form).replace("html{--pt:10}", `html{--pt:${pt}}`);
    const prints = { html, files: paper.paperFiles(k, { picture: form.place !== "" }), width, height, margins: null, pages: 1, foot: null };
    return { pdf: quiet(pdf, { title: titleOf(k), day: k.asOf }), pages: 1, pt, form: FORMS[form.place], prints };
  });
}

module.exports = { drawSheet, formsOf };
