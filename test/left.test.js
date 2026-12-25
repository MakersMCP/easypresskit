"use strict";

// lib/leaks.js: a file with something in it that must not go out is found by its kind, one
// that is clean is not, and a name that stands in the user's own words is none.

const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { ownOf, leakIn } = require(path.join(LIB, "leaks"));
const { withCredit } = require(path.join(LIB, "credit"));
const { jpeg, JFIF, app1, exif, somewhere, png, pngPart, latin } = require("./made-pictures");
const { bought } = require("./made-fonts");

const own = ownOf({ texts: ["Lanternfish One, https://lanternfish.example/home/ and file: a word"], words: ["Press kit"] });
// Those of a computer nobody has.
const HERE = { ...own, paths: ["/srv/people/ada", "C:\\Users\\ada"], names: ["ada", "ada-laptop"] };
const leak = (name, content, about = HERE) => leakIn(name, Buffer.from(content), about);

test("a picture may hold its parts and the credit of the kit, and nothing else", async () => {
  const clean = jpeg({ before: [JFIF] });
  assert.equal(await leak("a.jpg", clean), "");
  assert.equal(await leak("a.jpg", withCredit(clean, { creator: "Joost Hak", credit: "Photo: Joost Hak", rights: "", caption: "x" })), "");
  assert.match(await leak("a.jpg", jpeg({ before: [JFIF, app1(exif({ place: somewhere() }))] })), /^holds /);
  assert.match(await leak("a.jpg", jpeg({ before: [JFIF], behind: "more" })), /^holds something behind its end/);
  assert.equal(await leak("a.png", png()), "");
  assert.match(await leak("a.png", png({ before: [pngPart("tEXt", latin("Comment\0x"))] })), /^holds /);
  assert.match(await leak("a.webp", "no picture at all"), /^holds /);
});

test("a drawing holds no code, no words about itself, and no picture or font that has them", async () => {
  const svg = (inside) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">${inside}</svg>`;
  const image = (bytes) => svg(`<image href="data:image/jpeg;base64,${bytes.toString("base64")}"/>`);
  const font = (bytes) => svg(`<style>@font-face{font-family:a;src:url("data:font/ttf;base64,${bytes.toString("base64")}")}</style>`);
  assert.equal(await leak("a.svg", svg('<path d="M0 0h9v9"/>')), "");
  assert.equal(await leak("a.svg", image(jpeg({ before: [JFIF] }))), "");
  assert.match(await leak("a.svg", svg("<script>1</script>")), /no drawing/);
  for (const words of ["<title>x</title>", "<desc>x</desc>", "<metadata/>", "<!-- x -->"])
    assert.match(await leak("a.svg", svg(words)), /words about itself|no drawing/, words);
  assert.match(await leak("a.svg", image(jpeg({ behind: "more" }))), /^holds something behind/);
  assert.match(await leak("a.svg", font(bought())), /words of its shop/);
});

test("no page, text or style holds a folder of this computer or the address of a file", async () => {
  for (const name of ["a.html", "a.css", "a.txt"]) {
    assert.match(await leak(name, "x /srv/people/ada/y"), /a folder of this computer/, name);
    for (const place of ["file:///x/y", "/home/marit/kit", "/Users/marit/kit", "C:\\Users\\marit"])
      assert.match(await leak(name, `x "${place}"`), /address of a file on a computer/, `${name} ${place}`);
    // What the user wrote is the user's.
    assert.equal(await leak(name, "https://lanternfish.example/home/ and file: a word, Profile: none"), "", name);
  }
});

test("the report and the record may quote any folder but one of this computer", async () => {
  assert.equal(await leak("PRESSKIT.md", "nearest on the site: `it lies in /home/you/kit`"), "");
  assert.match(await leak("PRESSKIT.md", "made in /srv/people/ada"), /a folder of this computer/);
  assert.match(await leak("presskit.json", JSON.stringify({ a: "C:\\Users\\ada" })), /a folder of this computer/);
});

test("the name of the user or the computer is found as a word of its own, and not in a tag or in another word", async () => {
  assert.match(await leak("a.html", "<p>made by Ada.</p>"), /name of this computer or of its user/);
  assert.match(await leak("a.txt", "ADA-LAPTOP"), /name of this computer or of its user/);
  assert.equal(await leak("a.html", '<p class="ada">Canada<!-- ada --></p>'), "");
});

test("a name that stands in the words of the kit is no leak, and neither is one of two letters", () => {
  const { username } = os.userInfo();
  const about = ownOf({ texts: [`by ${username.toUpperCase()}`], words: [os.hostname()] });
  assert.deepEqual(about.names, []);
  assert.ok(ownOf({ texts: [""], words: [""] }).names.length <= 2);
  assert.deepEqual(ownOf({ texts: [process.cwd()], words: [] }).paths.includes(process.cwd()), false);
});
