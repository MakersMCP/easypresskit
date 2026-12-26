"use strict";

// What the two PDFs share, the fact sheet and the release: the sides of the paper, the head
// of the document with its fonts, the files beside it, the line at the top and the contact.

const { isFlat, logoFor } = require("./arrange");
const { facesCss, stackOf } = require("./fonts");
const { baseOf, isTall, isJapanese, logoMove } = require("./presscss");
const { logoAlt, ltr, saysName, shortAddress } = require("./markup");
const { escapeHtml } = require("./inline");

// Width and height in millimeters.
const PAPERS = { a4: [210, 297], letter: [215.9, 279.4] };

const paperLogo = (k) => logoFor(k.logos, "#ffffff");
// Its file on paper: a drawing that is slow there goes as the PNG drawn of it (logos.js).
const paperFile = ({ drawn, bytes, ext }) => (drawn ? { bytes: drawn, ext: "png" } : { bytes, ext });

// The family stacks of headings and body. Arabic goes to the computer's font first where the
// given one has none, as single letters of another font would stand in the middle of its words.
const headStack = (k) => stackOf(k.printFonts.head, k.lang, { whole: k.isWholeOnPaper });
const bodyStack = (k) => stackOf(k.printFonts.body, k.lang, { systemFirst: k.rtl && !k.arabicBody, whole: k.isWholeOnPaper });
const headWeight = (k) => (k.printFonts.head ? k.printFonts.head.weight : 700);

// The files beside such a page, by the names it has for them.
function paperFiles(k, { picture = false } = {}) {
  const files = {};
  for (const { file, bytes, ext } of k.printFonts.faces) files[`fonts/${file}`] = { bytes, mime: `font/${ext}` };
  const logo = paperLogo(k);
  if (logo) {
    const { bytes, ext } = paperFile(logo);
    files[`logo.${ext}`] = { bytes, mime: ext === "svg" ? "image/svg+xml" : `image/${ext}` };
  }
  if (picture && k.pictures.length) files["print.jpg"] = { bytes: k.pictures[0].print.bytes, mime: "image/jpeg" };
  return files;
}

// The whole document: `css` and `body` are the sheet's or the release's own.
function paperDocument(k, { title, css, body }) {
  return [
    "<!doctype html>", `<html lang="${escapeHtml(k.lang)}" dir="${k.rtl ? "rtl" : "ltr"}">`, "<head>", '<meta charset="utf-8">',
    `<title>${escapeHtml(title)}</title>`, "<style>", facesCss(k.printFonts, "fonts/"),
    `*{box-sizing:border-box;margin:0;padding:0}
a{color:inherit}
bdi{unicode-bidi:isolate}
.nb{white-space:nowrap}
body{font-family:${bodyStack(k)};color:${k.theme.paper.ink};background:#fff;overflow-wrap:anywhere;-webkit-print-color-adjust:exact${
  isJapanese(k.lang) ? ";word-break:auto-phrase" : ""}}
h1{font-family:${headStack(k)};font-weight:${headWeight(k)}}
.top{display:flex;justify-content:space-between;align-items:center;color:${k.theme.paper.soft}}
.top>:last-child,.whole{overflow-wrap:break-word}
.top img{object-fit:contain;object-position:${k.rtl ? "right" : "left"};display:block}`,
    css, "</style>", "</head>", "<body>", body, "</body>", "</html>", "",
  ].join("\n");
}

// The line at the top: the logo, or else the words given for it, and what this is. On the fact
// sheet a logo that says the name is its heading.
function topLine(k, write, kind, instead) {
  const logo = paperLogo(k);
  const image = logo && `<img src="logo.${paperFile(logo).ext}" alt="${escapeHtml(logoAlt(logo, k))}">`;
  const isHeading = kind === "sheet" && saysName(logo, k);
  return `<div class="top">${isHeading ? `<h1>${image}</h1>` : image || `<span>${instead}</span>`}<span>${write.own(kind)}</span></div>`;
}
// Its look, `wide` being the most millimeters it takes. Paper is white, whatever the page is.
function logoCss(k, wide) {
  const logo = paperLogo(k);
  if (!logo) return "";
  const move = logoMove(logo, { rtl: k.rtl, ground: "#ffffff" });
  return `.top img{height:${isFlat(logo) ? 8.5 : 13}mm;max-width:${wide}mm;${move}}`;
}

const embargoLine = (k) => (k.embargo ? `<p class="emb">${escapeHtml(k.embargo.line)}</p>` : "");

// Mail and telephone run from the left in every language. The mail is a link, as a PDF is read
// on a screen too, and stands in one line: its column takes the room from the other, up to
// WHOLE letters, which leave both of them some.
const WHOLE = 60;
function contactLines(write, { name, role, mail, phone }) {
  const address = mail && `<a${mail.length > WHOLE ? "" : ' class="whole"'} href="mailto:${escapeHtml(mail)}">${ltr(mail)}</a>`;
  return [name && write.text(name), role && write.text(role), address, phone && ltr(phone)].filter(Boolean).join("<br>");
}
// The address of the page, and under an embargo from when it leads somewhere.
const addressOf = ({ page, embargo }) =>
  `<a href="${escapeHtml(page)}">${ltr(shortAddress(page))}</a>${embargo ? ` ${escapeHtml(embargo.opens)}` : ""}`;

module.exports = {
  PAPERS, baseOf, isTall, paperLogo, headStack, headWeight, bodyStack, paperFiles, paperDocument, topLine, logoCss, embargoLine,
  contactLines, addressOf,
};
