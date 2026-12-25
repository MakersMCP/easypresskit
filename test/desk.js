"use strict";

// The desk pictures, drawings and films are looked at on, for the tests that clean one,
// and pictures with something to see in them, drawn there.

const path = require("node:path");
const fs = require("node:fs");
const { dir, LIB } = require("./helpers");
const { png } = require("./made-pictures");
const { studio } = require(path.join(LIB, "chrome"));
const { openPictures } = require(path.join(LIB, "page-pictures"));
const { digest } = require(path.join(LIB, "files"));

let shared = null;
// One browser for a file of tests, opened by the first that asks.
async function desk() {
  if (!shared) {
    const chrome = await studio();
    shared = { chrome, desk: await openPictures(chrome) };
  }
  return shared.desk;
}
async function closeDesk() {
  if (shared) await shared.chrome.close();
  shared = null;
}

const MIME = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

// A picture of soft hills and hard stripes in `kind`, drawn by Chrome: nothing in it is a
// photo of anybody's.
async function photo(kind = "jpeg", { w = 640, h = 400, clear = false } = {}) {
  const color = (x, y) => {
    const stripe = (x + y) % 32 < 16 ? 60 : 0;
    return [90 + Math.round((120 * x) / 160), 60 + stripe, 200 - y, ...(clear ? [x < 40 ? 0 : 255] : [])];
  };
  const small = png({ w: 160, h: 100, color: clear ? [0, 0, 0, 0] : [0, 0, 0], of: color });
  const on = await desk();
  await on.give({ small: { bytes: small, mime: "image/png" } });
  const [file] = await on.run("drawn", "small", [{ w, h, type: MIME[kind], quality: 0.9 }]);
  return on.take(file);
}

let count = 0;
// A picture as findFiles() gives it, from its bytes.
function given(name, bytes) {
  const file = path.join(dir, `given-${++count}-${name}`);
  fs.writeFileSync(file, bytes);
  const said = { file: "press.md", at: 7, caption: "A lamp", credit: "", person: null };
  return { ...said, ref: name, called: name, path: file, sha256: digest(bytes) };
}

// The colors at a place of a picture, [r, g, b, a].
async function colorAt(bytes, mime, x, y) {
  const on = await desk();
  const text = String(async (data, type, left, top) => {
    const image = new Image();
    image.src = `data:${type};base64,${data}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
    const pen = canvas.getContext("2d");
    pen.drawImage(image, 0, 0);
    return [...pen.getImageData(left, top, 1, 1).data];
  });
  return on.apart(text, bytes.toString("base64"), mime, x, y);
}

module.exports = { desk, closeDesk, photo, given, colorAt, MIME };
