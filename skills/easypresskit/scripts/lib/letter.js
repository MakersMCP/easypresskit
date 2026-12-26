"use strict";

// The release twice: as a page of its own, whose words can be taken over from it, and as a
// PDF whose type is made a little smaller where that brings it onto one page.

const { isFlat, logoFor } = require("./arrange");
const { writers, logoAlt, namesContact, documentOf } = require("./markup");
const paper = require("./onpaper");
const { widthOfLetter } = require("./presscss");
const { escapeHtml } = require("./inline");
const { pagesOf } = require("./pdf");
const { quiet } = require("./quietpdf");
const { clusters, oneLine } = require("./text");
const { say } = require("./words");

// ─── the page ─────────────────────────────────────────────────────────────

function pageLogo(k, write) {
  const logo = logoFor(k.logos, k.theme.ground);
  if (!logo) return `<p class="h-maker name">${write.text(k.press.name)}</p>`;
  return `<p class="flush logo${isFlat(logo) ? " flat" : ""}${k.theme.dark ? " screen" : ""}"><img src="logos/${logo.file}" ` +
    `alt="${escapeHtml(logoAlt(logo, k))}" width="${Math.round(logo.w)}" height="${Math.round(logo.h)}"></p>`;
}

// The release's own page (contract 7).
function releasePage(k) {
  const write = writers(k);
  const { press, release, files } = k;
  const when = release.when.map(({ text }) => `<p class="tight soft">${write.text(text)}</p>`).join("");
  const sub = release.sub ? `<p class="sub">${write.text(release.sub)}</p>` : "";
  const contacts = namesContact(k) ? "" : press.contacts.map(write.contact).join("");
  const end = contacts && `<div class="end"><h2 class="h-small">${write.heading("contact")}</h2>${contacts}</div>`;
  const links = `${write.link("index.html", write.own("kit"))}${write.file(files.releasePdf, "PDF, @@RELEASE@@")}`;
  const main = `<main class="letter">${pageLogo(k, write)}${when}<h1>${write.text(release.head, true)}</h1>${sub}` +
    `${write.blocks(release.blocks)}${end}<p class="above files">${links}</p></main>`;
  return documentOf(k, { title: release.head, main });
}

// ─── the PDF ──────────────────────────────────────────────────────────────

const MARGINS = { top: 18, side: 24, bottom: 22 };
const SIZES = [10.5, 10, 9.5];
// The most letters of the headline at the foot of a page, and the widest they may be, in em, as
// those of Japanese are twice as wide and the count of the pages stands beside them.
const FOOT = { letters: 78, wide: 48 };

const cssString = (text) => `"${text.replace(/["\\]/g, "\\$&").replace(/[\n<]/g, " ")}"`;

// What stands at the foot of a release of several pages: which page it is, and in the other
// corner what the pages are of.
function footOf(k) {
  const letters = clusters(oneLine(`${say(k.words, "release")}: ${k.release.head}`));
  let wide = 0;
  const past = letters.findIndex((letter, at) => at >= FOOT.letters || (wide += widthOfLetter(letter)) > FOOT.wide);
  return past < 0 ? letters.join("") : `${letters.slice(0, past - 3).join("").trimEnd()}...`;
}
function footCss(k) {
  const type = `font:8.5pt ${paper.bodyStack(k)};color:${k.theme.paper.soft};vertical-align:top;padding-top:6mm;white-space:nowrap`;
  const [words, pages] = [cssString(footOf(k)), 'counter(page) " / " counter(pages)'];
  const [left, right] = k.rtl ? [pages, words] : [words, pages];
  return `@bottom-left{content:${left};${type}}@bottom-right{content:${right};${type}}`;
}

function letterCss(k, { pt, foot }) {
  const [w, h] = paper.PAPERS[k.paper];
  const { soft, line, ink, mark } = k.theme.paper;
  const tall = paper.isTall(k.lang);
  return `@page{size:${w}mm ${h}mm;margin:${MARGINS.top}mm ${MARGINS.side}mm ${MARGINS.bottom}mm;${foot ? footCss(k) : ""}}
body{font-size:${pt}pt;line-height:${tall ? 1.7 : 1.52}}
.emb{font-weight:700;margin-bottom:6mm;padding-bottom:3mm;border-bottom:.5mm solid ${ink}}
.top{margin-bottom:12mm;font-size:9.5pt}
${paper.logoCss(k, 80)}
.when{font-weight:600}
.when+h1{margin-top:4mm}
h1{font-size:21pt;line-height:${tall ? 1.5 : 1.18};text-wrap:balance;break-after:avoid}
.sub{font-size:${pt + 1.5}pt;line-height:${tall ? 1.7 : 1.42};margin-top:3mm;text-wrap:pretty;font-weight:600}
main{margin-top:7mm}
p,li{orphans:3;widows:3;text-wrap:pretty}
main>*+*{margin-top:.85em}
h4{font-size:1.06em;font-weight:700;break-after:avoid;margin-top:1.5em!important}
h4+*{margin-top:.25em!important}
blockquote{break-inside:avoid;padding-inline-start:7mm;border-inline-start:.7mm solid ${mark}}
.by{color:${soft};font-size:.92em;margin-top:.2em}
ul,ol{padding-inline-start:5mm}
li+li{margin-top:.25em}
.end{break-inside:avoid;break-before:avoid;margin-top:9mm;padding-top:4mm;border-top:.3mm solid ${line};display:grid;
  grid-template-columns:1fr 1fr;column-gap:9mm;row-gap:3mm;font-size:.92em}
.end h2{font-size:1.06em;margin-bottom:.3em}`;
}

function letterBody(k) {
  const write = writers(k);
  const { press, release, page } = k;
  const contacts = namesContact(k) ? [] : press.contacts;
  const parts = [
    ...contacts.map((one) => `<div><h2>${write.heading("contact")}</h2><p>${paper.contactLines(write, one)}</p></div>`),
    ...(page ? [`<div><h2>${write.own("kit")}</h2><p>${paper.addressOf(k)}</p></div>`] : []),
  ];
  return [
    paper.embargoLine(k), paper.topLine(k, write, "release", `<b>${write.text(press.name)}</b>`),
    release.when.map(({ text }) => `<p class="when">${write.text(text)}</p>`).join(""), `<h1>${write.text(release.head, true)}</h1>`,
    release.sub ? `<p class="sub">${write.text(release.sub)}</p>` : "", `<main>${write.blocks(release.blocks)}</main>`,
    parts.length ? `<section class="end">${parts.join("")}</section>` : "",
  ].join("\n");
}

const letterOf = (k, how) => paper.paperDocument(k, { title: k.release.head, css: letterCss(k, how), body: letterBody(k) });

async function printed(studio, html, files) {
  const page = await studio.openPage(html, { width: 1000, height: 1200, files });
  try {
    const pdf = await page.print();
    const pages = pagesOf(pdf);
    if (!pages) throw new Error("The release's PDF cannot be read back");
    return { pdf, pages: pages.length };
  } finally {
    await page.close();
  }
}

// { pdf, pages, pt, prints }: the largest type of three that brings it onto one page, else the
// largest, with the pages counted at their foot. `prints` is what shots.js draws it from.
async function drawLetter(k, studio) {
  const files = paper.paperFiles(k);
  let drawn = null;
  let how = null;
  for (const pt of SIZES) {
    how = { pt, foot: false };
    drawn = await printed(studio, letterOf(k, how), files);
    if (drawn.pages === 1) break;
  }
  if (drawn.pages > 1) {
    how = { pt: SIZES[0], foot: true };
    drawn = await printed(studio, letterOf(k, how), files);
  }
  const [width, height] = paper.PAPERS[k.paper];
  const foot = how.foot ? { words: footOf(k), rtl: k.rtl, font: paper.bodyStack(k), color: k.theme.paper.soft } : null;
  const prints = { html: letterOf(k, how), files, width, height, margins: MARGINS, pages: drawn.pages, foot };
  return { pdf: quiet(drawn.pdf, { title: k.release.head, day: k.asOf }), pages: drawn.pages, pt: how.pt, prints };
}

module.exports = { releasePage, drawLetter };
