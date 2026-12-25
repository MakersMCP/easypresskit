"use strict";

// What the first bytes of a file tell: its kind, by what they are and never by its name,
// and of a picture its sides and whether it says where it was taken. The check reads no
// more of a file than its first 64 KB, so what stands behind them is not told of.

const meta = require("./meta");

const latin = (bytes, from, to) => bytes.toString("latin1", from, to);

// Kinds told by a mark at a fixed place.
const MARKS = [
  ["zip", 0, "PK\u0003\u0004"], ["zip", 0, "PK\u0005\u0006"], ["pdf", 0, "%PDF"], ["eps", 0, "%!PS"],
  ["eps", 0, "\u00c5\u00d0\u00d3\u00c6"],
  ["gif", 0, "GIF8"], ["rar", 0, "Rar!"], ["7z", 0, "7z\u00bc\u00af\u0027\u001c"], ["psd", 0, "8BPS"], ["tiff", 0, "II*\0"],
  ["tiff", 0, "MM\0*"], ["webm", 0, "\u001aE\u00df\u00a3"], ["gzip", 0, "\u001f\u008b"],
];

// How far into a file of text its first tag is looked for.
const PROLOGUE = 16_384;

// Where the first tag of a file of text begins that is no declaration and no remark: from
// its start, one after the other, each looked for once. -1 where something else comes.
function firstTag(text) {
  let at = text.startsWith("\ufeff") ? 1 : 0;
  for (;;) {
    while (at < text.length && /\s/.test(text[at])) at++;
    if (text[at] !== "<") return -1;
    let end = 0;
    if (text.startsWith("<!--", at)) end = text.indexOf("-->", at + 4) + 3;
    else if (text[at + 1] === "?") end = text.indexOf("?>", at + 2) + 2;
    else if (text[at + 1] === "!") end = endOfDeclaration(text, at);
    else return at;
    if (end <= at) return -1;
    at = end;
  }
}
// Behind "<!DOCTYPE ...>", which can hold a list of its own in brackets, as Illustrator
// writes one.
function endOfDeclaration(text, from) {
  let inside = false;
  for (let at = from; at < text.length; at++) {
    if (text[at] === "[") inside = true;
    else if (text[at] === "]") inside = false;
    else if (text[at] === ">" && !inside) return at + 1;
  }
  return 0;
}

// "svg", "html", "text" for words of any other kind, or "" for bytes nobody here knows.
function kindOfText(bytes) {
  const wide = bytes.length > 1 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff));
  if (wide) return "text";
  const head = bytes.subarray(0, PROLOGUE);
  if (!head.length || head.includes(0)) return "";
  const text = head.toString("utf8");
  const at = firstTag(text);
  const tag = at < 0 ? "" : /^<([a-z][\w:-]{0,30})/i.exec(text.slice(at, at + 40))?.[1].toLowerCase() || "";
  if (tag === "svg" || tag.endsWith(":svg")) return "svg";
  if (/^\s*<!doctype html/i.test(text.replace("\ufeff", "")) || ["html", "head", "body"].includes(tag)) return "html";
  return text.includes("\ufffd") && !text.slice(0, 200).match(/^[\t\n\r\x20-\x7e]*$/) ? "" : "text";
}

// { kind, w, h, gps, whole }. `whole`: whether these are all the bytes of the file. `kind`
// is "" for one that is not known here. `w` and `h` are those the picture is shown with, 0
// where the bytes do not reach them; `gps` says that a place stands in it, and never one
// whose numbers are all zero, as cameras without a signal write them.
function headOf(bytes, whole) {
  const out = { kind: meta.kindOf(bytes), w: 0, h: 0, gps: false, whole: Boolean(whole) };
  const read = meta.read(bytes);
  if (read) {
    const { w, h, turned, held } = read;
    return { ...out, w: turned ? h : w, h: turned ? w : h, gps: held.includes("place") };
  }
  if (!out.kind) out.kind = (MARKS.find(([, at, mark]) => latin(bytes, at, at + mark.length) === mark) || [""])[0] || kindOfText(bytes);
  if (out.kind === "gif" && bytes.length >= 10) Object.assign(out, { w: bytes.readUInt16LE(6), h: bytes.readUInt16LE(8) });
  return out;
}

module.exports = { headOf };
