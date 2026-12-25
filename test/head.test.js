"use strict";

// lib/head.js: what the first bytes of a file tell, on files made for it.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { jpeg, png, webp, heic, app1, exif, somewhere, latin, jpegPart } = require("./made-pictures");
const { zip } = require("./made-zips");
const { headOf } = require(path.join(LIB, "head"));

const kind = (bytes) => headOf(Buffer.from(bytes), true).kind;

test("a file's kind is told by its first bytes and never by its name", () => {
  for (const [bytes, is] of [
    [jpeg(), "jpeg"], [png(), "png"], [webp(), "webp"], [heic(), "heic"], [zip([["a.txt"]]), "zip"], ["%PDF-1.7\n", "pdf"],
    ["%!PS-Adobe-3.1 EPSF-3.0", "eps"], [latin("\u00c5\u00d0\u00d3\u00c6 "), "eps"], ["GIF89a\u0008\u0000\u0006\u0000", "gif"],
    ["Rar!\u001a\u0007", "rar"], ["8BPS\u0000\u0001", "psd"], ["MM\u0000*", "tiff"], ["", ""], [Buffer.from([1, 2, 3, 0, 5]), ""],
  ])
    assert.equal(kind(bytes), is, String(bytes.slice(0, 8)));
});

test("a drawing and a web page are told by their first tag, behind whatever stands before it", () => {
  for (const [text, is] of [
    ["<svg xmlns='http://www.w3.org/2000/svg'/>", "svg"],
    ["\ufeff<?xml version='1.0'?>\n<!-- made > by > hand --><!DOCTYPE svg PUBLIC '-//W3C' [ <!ENTITY a 'b>'> ]>\n<svg>", "svg"],
    ["<svg:svg xmlns:svg='http://www.w3.org/2000/svg'/>", "svg"],
    ["\n <!doctype HTML><p>words", "html"], ["<!-- x --><HTML lang=en>", "html"], ["<head>", "html"],
    ["<?xml version='1.0'?><!DOCTYPE html><html>", "html"],
    ["<p>an <svg> in words", "text"], ["<rss><svg>", "text"], ["words of any kind, Größe", "text"], ["<svgs>", "text"],
    ["<!-- no end <svg>", "text"],
  ])
    assert.equal(kind(text), is, text);
});

test("a picture's sides are those it is shown with, and a place counts only where its numbers are not all zero", () => {
  const placed = app1(exif({ place: somewhere() }));
  const nowhere = app1(exif({ place: somewhere(0, 0) }));
  assert.deepEqual(headOf(jpeg({ before: [placed] }), true), { kind: "jpeg", w: 8, h: 8, gps: true, whole: true });
  assert.equal(headOf(jpeg({ before: [nowhere] }), true).gps, false);
  const turned = app1(exif({ first: [[0x112, "short", [6]]] }));
  const { w, h } = headOf(jpeg({ before: [turned], lines: 16 }), true);
  assert.deepEqual([w, h], [16, 8]);
  assert.deepEqual(headOf(png({ w: 30, h: 20 }), false), { kind: "png", w: 30, h: 20, gps: false, whole: false });
  assert.deepEqual([headOf(latin("GIF89a\u0008\u0000\u0006\u0000"), true)].map((one) => [one.w, one.h]), [[8, 6]]);
});

test("the head of a picture alone gives what it reaches, and never throws", () => {
  const large = jpeg({ before: [app1(exif({ place: somewhere() })),
    ...Array.from({ length: 2 }, () => jpegPart(0xe2, Buffer.alloc(40_000)))] });
  const cut = headOf(large.subarray(0, 65_536), false);
  assert.deepEqual([cut.kind, cut.w, cut.gps, cut.whole], ["jpeg", 0, true, false]);
  for (const bytes of [jpeg({ before: [app1(exif({ place: somewhere() }))] }), png(), webp(), heic(),
    Buffer.from("<!DOCTYPE svg [<svg")])
    for (let most = 0; most < bytes.length; most++) assert.doesNotThrow(() => headOf(bytes.subarray(0, most), false));
});
