"use strict";

// lib/readpage.js: a page's words, links and pictures as somebody without a browser gets
// them, on the pages that earlier readers lost words of or never ended at.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { readPage } = require(path.join(LIB, "readpage"));
const { textOf, signs } = require(path.join(LIB, "htmlsigns"));

const BASE = "https://lanternfish.example/press/";
const read = (html, base = BASE) => readPage(html, base);
const lines = (html) => read(html).lines;

test("words come line by line, with the marks of headings, lists and the cells of a row", () => {
  const page = read(`<!DOCTYPE html><html lang="en-GB"><head><title> Lanternfish &amp; Co </title><style>p { color: red }</style></head>
    <body><h1>Lanternfish One</h1><p>A light<br>for bicycles.</p><ul><li>Price: 89 euros<li>Weight: 220 g</ul>
    <table><tr><th>Battery</th><td>14 hours</td></tr></table><dl><dt>Made in</dt><dd>Utrecht</dd></dl>
    <pre>one
two</pre><p>  </p><li></li></body></html>`);
  assert.equal(page.title, "Lanternfish & Co");
  assert.equal(page.lang, "en-GB");
  assert.deepEqual(page.lines, [
    "# Lanternfish One", "A light", "for bicycles.", "- Price: 89 euros", "- Weight: 220 g", "Battery | 14 hours", "Made in",
    "Utrecht", "one", "two",
  ]);
  assert.equal(page.letters, page.lines.map((line) => line.replace(/^(?:#+|-) /, "")).join(" ").length);
});

test("a title in capitals, one that never closes and one with a tag in it are read, and the page behind them too", () => {
  assert.deepEqual([read("<TITLE>Press</TITLE><p>words").title, lines("<TITLE>Press</TITLE><p>words")], ["Press", ["words"]]);
  const open = read("<title>Press kit<p>words <b>here</b>");
  assert.deepEqual([open.title, open.lines], ["Press kit", ["words here"]]);
  assert.equal(read("<title>a < b</title>").title, "a < b");
});

test("what a browser runs, keeps for later or draws is none of the words, and ends where a browser ends it", () => {
  for (const inside of [
    "<script>if (i<n && a<b) document.write('<p>no</p>');</script>",
    "<SCRIPT>no</SCRIPT >",
    "<script>'</scripture>' no</script>",
    "<script><!-- <script>no</script> no --></script>",
    "<style>p::after { content: '<p>no' }</style>",
    "<!-- no <p>no</p> -->", "<!--> <!---> <!-- no --!>", "<?php no ?>", "<!no>",
    "<noscript>no</noscript>", "<template><p>no</p></template>", "<select><option>no</select>", "<textarea>no</textarea>",
    "<svg><text>no</text><title>no</title></svg>", "<iframe>no</iframe>",
  ]) {
    assert.deepEqual(lines(`<p>before</p>${inside}<p>after</p>`), ["before", "after"], inside);
  }
  // An attribute may hold the sign that ends a tag.
  assert.deepEqual(lines('<p title="a > b" data-x=\'>\'>words</p>'), ["words"]);
  assert.deepEqual(lines("<p>5 < 6 and 7 <8, a<3"), ["5 < 6 and 7 <8, a<3"]);
});

test("an element that never closes takes none of the page's words with it", () => {
  assert.deepEqual(lines("<p>before <noscript>within<p>after"), ["before within", "after"]);
  assert.deepEqual(lines("<svg><path><p>after</p>"), ["after"], "a paragraph ends a drawing");
  assert.deepEqual(lines("<svg/><p>after</p>"), ["after"]);
  assert.deepEqual(lines("<select><template><svg>words"), ["words"]);
  assert.deepEqual(lines("words<!-- no end"), ["words"]);
  assert.deepEqual(lines("words<script>no end"), ["words"]);
});

test("a space stands between any two boxes, and none within a word", () => {
  assert.deepEqual(lines("<small>Press mail</small><b>hello@lanternfish.example</b>"), ["Press mail hello@lanternfish.example"]);
  assert.deepEqual(lines("<div>Price</div><div>89 euros</div>"), ["Price", "89 euros"]);
  assert.deepEqual(lines("<p>Lantern<b>fish</b> One<sup>2</sup>, <i>new</i>."), ["Lanternfish One2, new."]);
  // A headline whose letters fly in one by one.
  const flying = [..."Lantern"].map((letter) => `<span>${letter}</span>`).join("");
  assert.deepEqual(lines(`<h1>${flying}</h1>`), ["# Lantern"]);
  assert.deepEqual(lines("<span>A</span><span>new</span><span>light</span>"), ["A new light"]);
});

test("every named sign of HTML is the letter it stands for", () => {
  assert.equal(signs().all.size, 2125);
  assert.equal(signs().bare.size, 106);
  assert.deepEqual(lines("<p>caf&eacute; &ecirc;tre 5&deg; &euro;89 &hellip; &nbsp;x&zwnj;"), ["café être 5° €89 … x"]);
  for (const [html, text] of [
    ["&amp;lt;", "&lt;"], ["&copy 2027 &copy2027", "© 2027 ©2027"], ["&notit; &notin;", "¬it; ∉"], ["&#8364;&#x20AC;&#X20ac", "€€€"],
    ["&#150;&#151;", "\u2013\u2014"], ["&#0;&#x110000;&#xD800;", "\ufffd\ufffd\ufffd"], ["&;&#;&#x;&none;&", "&;&#;&#x;&none;&"],
    ["&NotEqualTilde;", "\u2242\u0338"], ["&CounterClockwiseContourIntegral;", "\u2233"],
  ])
    assert.equal(textOf(html), text, html);
  assert.equal(textOf("?a=1&copy=2&lt=3&amp;b=4&lt", { inside: true }), "?a=1&copy=2&lt=3&b=4<");
});

test("links come whole, with their words or those of a picture or a sign in them", () => {
  const { links } = read(
    `<p>one<p><a href="kit.zip" download>The <b>kit</b></a> <a href="//cdn.example/a.svg"><img src="a.png" alt="Logo"></a>
    <a href="/shop" aria-label="Shop"></a><a href="#top"><svg><title>Up</title></svg></a><a name="x">no address</a>
    <a href="http://[">broken</a><a href="JavaScript:void(0)">js</a>`);
  assert.deepEqual(links.map(({ href, text, alt, download }) => [href, text, alt, download]), [
    ["https://lanternfish.example/press/kit.zip", "The kit", "", true],
    ["https://cdn.example/a.svg", "", "Logo", false],
    ["https://lanternfish.example/shop", "", "Shop", false],
    ["https://lanternfish.example/press/#top", "", "Up", false],
    ["", "no address", "", false],
    ["", "broken", "", false],
    ["javascript:void(0)", "js", "", false],
  ]);
  assert.equal(links[0].after, 1);
  assert.equal(links[0].raw, "kit.zip");
  // The address the page itself says it goes by, wherever it stands.
  assert.equal(read('<a href="a.zip">a</a><base href="/files/">').links[0].href, "https://lanternfish.example/files/a.zip");
  const long = read(`<a href="a.zip">${"word ".repeat(500)}</a>`).links[0];
  assert.ok(long.text.length > 290 && long.text.length <= 300);
});

test("pictures come with their largest size, films with their address, and Cloudflare's hiding is seen", () => {
  const page = read(`<img src="s.jpg" srcset="a.jpg 412w,b.jpg 824w, c.jpg 640w" alt="In the rain" width="8" height="6px">
    <a href="big.jpg"><img data-src="lazy.jpg" src="data:image/gif;base64,R0"></a><img srcset="one,1.jpg, two.jpg 2x">
    <video src="film.mp4"><source src="film.webm">no words</video><iframe src="https://films.example/1"></iframe>
    <a href="/cdn-cgi/l/email-protection#1a">[email]</a><script></script><script>x</script><svg></svg>`);
  assert.deepEqual(page.pictures.map(({ src, set, alt, w, h, inLink }) => [src, set, alt, w, h, inLink].join(" ")), [
    `${BASE}s.jpg ${BASE}b.jpg In the rain 8 6 `, `${BASE}lazy.jpg   0 0 ${BASE}big.jpg`, ` ${BASE}two.jpg  0 0 `,
  ]);
  assert.deepEqual(page.media, [
    { tag: "video", src: `${BASE}film.mp4`, set: "" }, { tag: "source", src: `${BASE}film.webm`, set: "" },
    { tag: "iframe", src: "https://films.example/1", set: "" },
  ]);
  assert.deepEqual(read('<picture><source srcset="s.webp 1x, l.webp 2x"><img src="s.jpg"></picture>').media,
    [{ tag: "source", src: "", set: `${BASE}l.webp` }]);
  assert.deepEqual([page.cf, page.scripts, page.inlineSvg], [true, 2, 1]);
  assert.equal(read('<span class="__cf_email__" data-cfemail="1a">x</span>').cf, true);
  assert.equal(read("<p>words").cf, false);
});

test("a field for a password counts where nobody hides it, and the lines of its form are known", () => {
  const field = '<form>Name <input name=n> <input type="Password"></form>';
  const asks = (html) => read(html).password;
  for (const html of [field, `<div style="color:red">${field}</div>`, `<div hidden><div></div></div>${field}`, `<dialog open>${field}</dialog>`,
    `<p hidden>a<p>${field}`, `<div style="display:none">a</div>${field}`, "<input type=password>"]) assert.equal(asks(html), true, html);
  for (const html of [`<div style="display:none">${field}</div>`, `<div STYLE="margin:0; Display : None !important"><div>x</div>${field}</div>`,
    `<section hidden>${field}</section>`, `<div style="visibility:hidden">${field}</div>`, `<dialog>${field}</dialog>`,
    "<input type=password hidden>", '<input type=password style="display:none">', "<input type=text>"]) assert.equal(asks(html), false, html);
  assert.deepEqual(read(`<p>a<p>b${field}<p>c<form>search<input></form>`).forms, [[2, 3]]);
  assert.deepEqual(read("<p>a<form><p>b<input type=password><p>c").forms, [[1, 3]]);
});

test("a field for a password that a style sheet hides is not one that is shown, by the rule that counts in a browser", () => {
  const LOGIN = '<div class="box login" id="login"><form><input type="password" class="field"></form></div>';
  const asks = (text, html = LOGIN) => readPage(html, BASE, { sheets: [{ text, media: "" }] }).password;
  for (const css of [
    ".login{display:none}", "#login { visibility : hidden }", "div.box.login{color:red;display:none}", ".a,.login , .b{display:none}",
    ".field{display:none}", "input{display:none}", "/* } */.x{content:'}'}.login{display:none}", '@charset "utf-8";.login{display:none}',
    "@layer utilities{.login{display:none}}", ".box{display:grid}.login{display:none}", "#login{display:none}.login{display:block}",
    ".login{display:none!important}.login{display:block}", ".login{display:none}.open .login{display:block}",
    ".login{display:none}.login.is-open{display:block}", ".login{display:none}@media print{.login{display:block}}",
    "@media screen{.login{display:none}}", "@media print , all{.login{display:none}}",
  ]) assert.equal(asks(css), false, css);
  for (const css of [
    "", ".other{display:none}", ".login.other{display:none}", ".page .login{display:none}", ".login:target{display:none}",
    ".login{display:none}.login{display:flex}", ".login{display:none}@media (min-width:60em){.login{display:block}}",
    "@media (max-width:40em){.login{display:none}}", "@media print{.login{display:none}}", "@media not print{.login{display:none}}", "/* .login{display:none}", ".a{.login{display:none}}",
  ]) assert.equal(asks(css), true, css);
  assert.equal(asks(".login{display:none}", LOGIN.replace("<div", '<div style="display:block"')), true);
  assert.equal(asks(".md\\:off{display:none}", LOGIN.replace("box login", "md:off")), false);
  // The media of a whole sheet counts as an "@media" around its rules does, and a sheet that forgot a bracket ends with it.
  const by = (...sheets) => readPage(LOGIN, BASE, { sheets: sheets.map(([media, text]) => ({ media, text })) }).password;
  const [HIDES, SHOWS] = [".login{display:none}", ".login{display:block}"];
  for (const media of ["", "all", "screen", "only screen", "print, screen"]) assert.equal(by([media, HIDES]), false, media);
  for (const media of ["(max-width:768px)", "only screen and (max-width: 768px)", "print", "print, handheld", "not screen"])
    assert.equal(by([media, HIDES]), true, media);
  assert.deepEqual([by(["", HIDES], ["(min-width:60em)", SHOWS]), by(["", HIDES], ["print", SHOWS])], [true, false]);
  assert.deepEqual([by(["", ".a{"], ["", HIDES]), by(["", HIDES], ["", SHOWS]), by(["", SHOWS], ["", HIDES])], [false, true, false]);
  assert.deepEqual(readPage(`<link rel="stylesheet" href="a.css" media="(max-width:9em)"><link rel="stylesheet" media="print" href="b.css">
    <style>.x{}</style><link rel="icon" href="c.css"><style media="print">.y{}</style><link rel="stylesheet" href="d.css">`, BASE).sheets,
  [{ href: `${BASE}a.css`, text: "", media: "(max-width:9em)" }, { href: "", text: ".x{}", media: "" }, { href: `${BASE}d.css`, text: "", media: "" }]);
});

test("all addresses of a page together hold four million letters at most, the links' before the pictures'", () => {
  const base = `http://lanternfish.example/${"a".repeat(4000)}/`;
  const many = (one) => Array.from({ length: 20_000 }, (_, n) => one(n)).join("");
  const page = readPage(`<base href="${base}">${many((n) => `<a href="${n}.zip">x</a>`)}${many((n) => `<img src="${n}.jpg">`)}`);
  const held = [...page.links.flatMap(({ href, raw }) => [href, raw]), ...page.pictures.flatMap(({ src, set, inLink }) => [src, set, inLink])];
  assert.ok(held.join("").length <= 4_000_000, String(held.join("").length));
  assert.ok(page.links.length > 900 && page.links.length < 1000, String(page.links.length));
  assert.deepEqual([page.links[7].href, page.pictures, page.over], [`${base}7.zip`, [], true]);
  // A page of 20,000 links as they are is kept whole.
  const usual = readPage(many((n) => `<a href="/press/pictures/lanternfish-${n}.jpg">x</a>`), "https://www.lanternfish.example/press");
  assert.deepEqual([usual.links.length, usual.over], [20_000, false]);
});

test("hidden signs of others are out of every line and title", () => {
  const page = read("<title>a\u202eb\u200bc</title><p>pay\u202e\u2066 us\u0000\u0007 now</p><a href=a.zip>k\u200bit</a>");
  assert.deepEqual([page.title, page.lines, page.links[0].text], ["abc", ["pay us now", "kit"], "kit"]);
});

test("the paths of a computer in a page's code are counted, and no address of a site", () => {
  const html = `<img src="file:///Users/ada/a.png"><p>/Users/ada/Desktop/kit/ and C:\\Users\\ada\\kit
    <a href="https://lanternfish.example/home/ada/Documents/x">x</a><a href="/home/lights/">x</a>
    <a href="/home/lights/more/all">x</a>`;
  assert.equal(read(html).paths, 3);
});
