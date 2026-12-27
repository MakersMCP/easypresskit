"use strict";

// lib/inline.js: the inside of a line, read in one walk and written as words or as HTML.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME, inTime } = require("./helpers");
const { inline, plain, linksIn, linkFault, hostKind, html, words, escapeHtml } = require(path.join(LIB, "inline"));
const { isPublicAddress } = require(path.join(LIB, "address"));

const cf = (link) => `<!--email_off-->${link}<!--/email_off-->`;

test("heavier, slanted, a link with its address and one that stands by itself are read, and a sign that closes nothing stays", () => {
  assert.equal(html("**heavier** and *slanted*, 2 * 3 * 4"), "<strong>heavier</strong> and <em>slanted</em>, 2 * 3 * 4");
  assert.equal(
    html("see [our **site**](https://lanternfish.example/a_(b))"),
    'see <a href="https://lanternfish.example/a_(b)">our site</a>',
  );
  assert.deepEqual(linksIn("at https://lanternfish.example/press. Or a@lanternfish.example, <https://x.example>"), [
    "https://lanternfish.example/press",
    "mailto:a@lanternfish.example",
    "https://x.example",
  ]);
  assert.equal(plain("**heavier** [words](https://x.example) *open"), "heavier words *open");
});

test("nothing in a line becomes HTML of its own", () => {
  for (const text of [
    "<script>alert(1)</script>",
    '"><img src=x onerror=1>',
    "[a](javascript:alert(1))",
    '[a](https://x.example/"onclick="1)',
    "&lt;b&gt;",
  ]) {
    const out = html(text).replace(/<a href="[^"<>]*">|<\/a>|<\/?(?:strong|em)>|<!--\/?email_off-->/g, "");
    assert.doesNotMatch(out, /[<>"]/, text);
  }
});

test("a mail address stands between the two marks that keep a host's script off it", () => {
  assert.equal(html("a@lanternfish.example"), cf('<a href="mailto:a@lanternfish.example">a@lanternfish.example</a>'));
});

test("an address nobody outside can open is told, without its own words", () => {
  for (const address of [
    "http://10.0.0.1/",
    "https://localhost/",
    "http://lanternfish.local",
    "https://[::1]/",
    "https://a:b@x.example",
    "javascript:x",
    "ftp://x.example",
    "press.html",
  ]) {
    const said = linkFault(address);
    assert.match(said, /^(?:is|holds|leads) /, address);
    assert.ok(!said.includes(address), address);
  }
  for (const address of ["https://lanternfish.example/a?b=1", "http://lanternfish.example", "mailto:a@lanternfish.example"])
    assert.equal(linkFault(address), "", address);
});

test("a host with dots at its end is judged as the one without them, and a public number is told as one", () => {
  const inside = "is one of a computer or a home network, which nobody outside can open; write the public one";
  for (const host of ["127.0.0.1", "localhost", "10.0.0.5", "169.254.169.254", "router.home", "intranet", "192.0.2.7"])
    for (const dots of ["", ".", "..", "..."]) assert.equal(linkFault(`http://${host}${dots}/latest/`), inside, host + dots);
  for (const host of ["[::1]", "[fe80::1]", "[::ffff:10.0.0.5]", "0x7f.1"]) assert.equal(linkFault(`http://${host}/`), inside, host);
  const number = "is a number and no name; write the site's name";
  for (const host of ["8.8.8.8", "8.8.8.8..", "0x08080808", "[2606:4700::1111]"])
    assert.equal(linkFault(`https://${host}/press`), number, host);
  assert.equal(linkFault("https://lanternfish.example../press"), "");
});

test("a number is public here where it is by the ranges the kit holds a connection against", () => {
  const starts = "0.0.0.0 10.0.0.0 100.64.0.0 127.0.0.0 169.254.0.0 172.16.0.0 192.0.0.0 192.0.2.0 192.88.99.0 192.168.0.0 198.18.0.0 198.51.100.0 203.0.113.0 224.0.0.0 240.0.0.0"
    .split(" ").map((one) => one.split(".").reduce((all, part) => all * 256 + Number(part), 0));
  const ends = [10, 100.5, 128, 170, 172.125, 192.1, 193, 198.078125, 203.5].map((one) => one * 2 ** 24);
  const numbers = [...starts.flatMap((at) => [at - 1, at, at + 255, at + 256, at + 65_536, at + 2 ** 20, at + 2 ** 22, at + 2 ** 24]), ...ends];
  for (const at of numbers.filter((one) => one >= 0 && one < 2 ** 32)) {
    const address = [24, 16, 8, 0].map((bits) => Math.floor(at / 2 ** bits) % 256).join(".");
    assert.equal(hostKind({ hostname: address }), isPublicAddress(address) ? "number" : "inside", address);
  }
  for (const address of ["2606:4700::1111", "2a00:1450::1", "2001:4860:4860::8888", "2001::1", "2001:2::1", "2001:2:0:1::1", "2001:2:1::1", "2001:db8::1", "2002:a00:5::", "3fff::1",
    "3fff:fff::1", "3fff:1000::1", "::1", "fe80::1", "fc00::1", "ff02::1", "5f00::1", "64:ff9b:1::1", "100::1"])
    assert.equal(hostKind(new URL(`http://[${address}]/`)), isPublicAddress(address) ? "number" : "inside", address);
});

test("100,000 bytes of any one sign are read in well under a second", { timeout: 180_000 }, () => {
  inline("a");
  for (const sign of ["*", "**a", "[", "[a](", "[a](x", "<", "<https://", "a@", "@",
    "https://a", "a: 1", "a: 1 ", "https://.", "https://)", "https://'", "_", "* ", " *", "]", "(", "a.b@c.", "1", "1.", "1 ", "1 x ", "1-", "1 G"]) {
    const text = sign.repeat(Math.floor(100_000 / sign.length));
    // "**a" takes 200 ms where this was set, twice what half of it takes, and every other sign under 50.
    assert.ok(inTime(500, () => [html(text), html(text, { rtl: true })]), sign);
  }
});

const NAMES = ["Marlow & Reed", "AT&T", "R&D", "A/B", "Black & Decker", "Foo + Bar", "Café Müller", "C++", "Ben & Jerry\u2019s",
  "Otter Bag 4"];
// Numbers with their units, as facts and texts have them.
const MEASURED = ["128 GB", "65 W", "5 km", "3,400 mAh", "3.5 kg", "72 x 58 x 31 mm", "1920 \u00d7 1080 px", "5\u201310 km", "-5 \u00b0C", "120 km/h",
  "42 m\u00b2", "89 EUR", "6.7 in", "65 W USB-C", "2:30 h", "1:45:30 h", "12 000 km", "12\u00a0000 km", "12\u202f000 mAh", "1 200 000 km", "1\u2019200 g",
  "12 000\u201315 000 km", "10:30-12:30 h", "16:9 px", "1:1000 m", "5 \u00b5m", "5 \u03bcm", "5 \u03a9", "10 k\u03a9"];

const VALUES = ["USB: 3.2", "Wi-Fi: 6E", "LCD: 5.5 mm", "LCD: 5,5 mm", "LCD: 80%", "Marlow: 10 \u20ac", "Marlow: 12:30", "Nord: -5 \u00b0C"];

test("a name in Latin letters is one piece among words from the right, with the signs in it", () => {
  for (const name of NAMES)
    assert.equal(words(`\u0635\u0648\u0631 ${name}\u060c \u062b\u0645`, { rtl: true }),
      `\u0635\u0648\u0631 <bdi dir="ltr">${escapeHtml(name)}</bdi>\u060c \u062b\u0645`);
  // A word of its own before a name, as "Photo: Can" has it, stays before it.
  for (const line of ["Photo: Can Yılmaz", "USB: Type-C", "Marlow & Reed: Nord"])
    assert.equal(words(`\u0635\u0648\u0631 ${line}`, { rtl: true }), `\u0635\u0648\u0631 <bdi dir="ltr">${escapeHtml(line)}</bdi>`);
  assert.equal(words("Marlow: \u062b\u0645", { rtl: true }), '<bdi dir="ltr">Marlow</bdi>: \u062b\u0645');
  // So does one before a number, up to the comma, but where a word of the page's writing stands behind that.
  const said = (text) => words(text, { rtl: true }).replace(/\u00a0/g, " ");
  for (const line of VALUES) assert.equal(said(`${line}, \u062b\u0645`), `<bdi dir="ltr">${line}</bdi>, \u062b\u0645`);
  assert.equal(said("LCD: 5.5 mm \u062b\u0645"), '<bdi dir="ltr">LCD: 5.5 mm</bdi> \u062b\u0645');
  assert.equal(said("USB: 3.2."), '<bdi dir="ltr">USB: 3.2</bdi>.');
  assert.equal(said("USB: 3 \u0645\u062a\u0631"), '<bdi dir="ltr">USB</bdi>: 3 \u0645\u062a\u0631');
  assert.equal(html("https://manara.example/a?b=1&c=2", { rtl: true }),
    '<a href="https://manara.example/a?b=1&amp;c=2"><bdi dir="ltr">https://manara.example/a?b=1&amp;c=2</bdi></a>');
  assert.equal(words("Lind, Moor", { rtl: true }), '<bdi dir="ltr">Lind</bdi>, <bdi dir="ltr">Moor</bdi>');
  assert.equal(words("Marlow & \u062b\u0645", { rtl: true }), '<bdi dir="ltr">Marlow</bdi> &amp; \u062b\u0645');
});

test("a number with its unit is one piece among words from the right, and one beside a name or a year is none", () => {
  const said = (text, options) => words(text, { rtl: true, ...options }).replace(/\u00a0/g, " ");
  for (const text of MEASURED) {
    const wanted = `\u0633\u0639\u0629 <bdi dir="ltr">${escapeHtml(text).replace(/\u00a0/g, " ")}</bdi>\u060c \u062b\u0645`;
    assert.equal(said(`\u0633\u0639\u0629 ${text}\u060c \u062b\u0645`), wanted, text);
    assert.equal(said(`\u0633\u0639\u0629 ${text}\u060c \u062b\u0645`, { loose: true }), wanted, text);
  }
  assert.equal(said("\u0661\u0662\u0668 GB"), '<bdi dir="ltr">\u0661\u0662\u0668 GB</bdi>');
  assert.equal(said("128 GB, 65 W"), '<bdi dir="ltr">128 GB</bdi>, <bdi dir="ltr">65 W</bdi>');
  for (const [text, wanted] of [
    ["\u0641\u064a 2026 Marlow & Reed", '\u0641\u064a 2026 <bdi dir="ltr">Marlow &amp; Reed</bdi>'],
    ["5 Marlow", '5 <bdi dir="ltr">Marlow</bdi>'],
    ["2026 in Dubai", '2026 <bdi dir="ltr">in Dubai</bdi>'],
    ["5 \u0643\u0645", "5 \u0643\u0645"],
    ["\u0641\u064a 2026 128 GB", '\u0641\u064a 2026 <bdi dir="ltr">128 GB</bdi>'],
    // A number that cannot be read whole is left whole: no piece begins in the middle of it.
    ["/12 000 km", '/12 000 <bdi dir="ltr">km</bdi>'],
    ["1:2:3:4:5:6:7 h", '1:2:3:4:5:6:7 <bdi dir="ltr">h</bdi>'],
  ])
    assert.equal(said(text), wanted);
  assert.equal(words("128 GB", {}), "128\u00a0GB");
});

test("its letters are drawn in their order, from the left", { skip: WITHOUT_CHROME, timeout: 60_000 }, async () => {
  const { studio } = require(path.join(LIB, "chrome"));
  const browser = await studio();
  try {
    const all = [...NAMES, ...MEASURED, "Photo: Can Yılmaz", "USB: Type-C", "LCD: 5.5 mm", "Wi-Fi: 6E"];
    const lines = all.map((name) =>
      `<p>${words(`\u0635\u0648\u0631 \u0645\u0646 ${name} \u0641\u064a \u062f\u0628\u064a`, { rtl: true })}</p>`);
    const page = await browser.openPage(`<!doctype html><html lang="ar" dir="rtl"><body>${lines.join("")}</body></html>`, { width: 900,
      height: 900 });
    const drawn = await page.evaluate(`[...document.querySelectorAll("p")].map((line) => {
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      const [letters, range] = [[], document.createRange()];
      for (let node; (node = walker.nextNode()); )
        for (let at = 0; at < node.data.length; at++) {
          range.setStart(node, at);
          range.setEnd(node, at + 1);
          letters.push([node.data[at], range.getBoundingClientRect().left]);
        }
      return letters.sort(([, one], [, other]) => one - other).map(([letter]) => letter).join("");
    })`);
    all.forEach((name, at) => assert.ok(drawn[at].replace(/\u00a0/g, " ").includes(` ${name.replace(/\u00a0/g, " ")} `), `${name}: ${drawn[at]}`));
  } finally {
    await browser.close();
  }
});
