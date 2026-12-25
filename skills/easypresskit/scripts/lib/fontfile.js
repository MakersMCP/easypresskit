"use strict";

// What a font file is, told by its first bytes and never by its name, and its bytes. The
// name says nothing: a shop hands out "webfont.woff2" that is a TTF, and a film can be named
// as a font. easycarouselkit's lib/fontfile.js with this kit's bound.

const { readHead, readBytes, named } = require("./files");
const { refusal } = require("./faults");

// The most one font file holds here. A family with every letter of Japanese has some 9 MB.
const MOST = 20 * 1024 * 1024;

// By the four bytes a font file starts with: the ending of its copy, the type a page is
// handed it with, and the name CSS has for it in format(). A collection of fonts (ttcf) is
// none of them, as no browser takes one from a page.
const KINDS = new Map([
  ["wOF2", { ext: "woff2", mime: "font/woff2", format: "woff2" }],
  ["wOFF", { ext: "woff", mime: "font/woff", format: "woff" }],
  ["\u0000\u0001\u0000\u0000", { ext: "ttf", mime: "font/ttf", format: "truetype" }],
  ["true", { ext: "ttf", mime: "font/ttf", format: "truetype" }],
  ["OTTO", { ext: "otf", mime: "font/otf", format: "opentype" }],
]);

// { ext, mime, format } of a font file, or null for a file that is none. Four bytes of it are
// read, so a film named as a font is told without reading it.
function fontKind(file) {
  const { head, size } = readHead(file, 4, { again: true });
  const kind = KINDS.get(head.toString("latin1"));
  if (!kind) return null;
  if (size > MOST) throw refusal(`Cannot read ${named(file)}: it holds more than the ${MOST / 1048576} MB a font file may have`);
  return kind;
}

const readFont = (file) => readBytes(file, MOST, "a font file", { again: true });

module.exports = { MOST, fontKind, readFont };
