"use strict";

// lib/look.js, presscss.js and markup.js: what stands on the page and in its CSS. That it can be
// seen as it should is look-page.test.js.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { NAMES, lookOf } = require("./firms");
const { pageOf, cssOf } = require(path.join(LIB, "look"));
const { releasePage } = require(path.join(LIB, "letter"));
const { pageWords } = require(path.join(LIB, "words"));
const { logoCss } = require(path.join(LIB, "onpaper"));
const { aboutText } = require(path.join(LIB, "about"));
const { placeEmbargo } = require(path.join(LIB, "embargo"));

const sample = (name, more = {}) => ({ ...lookOf(name), brandName: "", ...more });
const partsIn = (html) => [...html.matchAll(/<section id="(\w+)"/g)].map(([, name]) => name);
const count = (text, piece) => text.split(piece).length - 1;
const LOGO = {
  on: "light",
  ink: "#16211e",
  ground: null,
  caption: "",
  label: "SVG",
  ext: "svg",
  bytes: Buffer.alloc(0),
  png: null,
  left: 0,
  right: 0,
};
const logo = (more) => ({ ...LOGO, file: "a.svg", w: 160, h: 40, ...more });

test("a page runs no script, holds no style of an element's own and names no address outside its folder but the user's links", () => {
  for (const name of NAMES) {
    const k = sample(name);
    for (const html of [pageOf(k), ...(k.release ? [releasePage(k)] : [])]) {
      assert.ok(!/<script|<style|\sstyle=|\son\w+=|@import|javascript:/i.test(html), name);
      assert.ok(html.includes("default-src 'none'"));
      for (const [, at] of html.matchAll(/(?:src|srcset|poster|href)="([^"]+)"/g))
        assert.ok(/^(?:https:|mailto:|tel:|#|[\w./-]+(?: \d+w)?(?:, |$))/.test(at), at);
      assert.ok(!/<(?:img|video|source|link)[^>]*https?:/.test(html), name);
      assert.ok(!/undefined|null|NaN|\[object/.test(html), name);
    }
  }
});

test("in the CSS no word is set in capitals, no side is named left or right on the page, and nothing is loaded from elsewhere", () => {
  for (const name of NAMES) {
    const css = cssOf(sample(name));
    assert.ok(!/uppercase|small-caps/i.test(css), name);
    assert.ok(
      !/(?:margin|padding|border)-(?:left|right)|text-align:(?:left|right)|float:|gradient|box-shadow|border-radius/.test(css),
      name,
    );
    assert.ok(!/@import|url\((?!"?fonts\/)/.test(css), name);
    assert.ok(!/undefined|NaN/.test(css), name);
  }
});

test("a credit all pictures share stands once above them and with the first, and different ones each with their own", () => {
  const k = sample("lanternfish");
  const one = pageOf({ ...k, pictures: k.pictures.map((picture) => ({ ...picture, credit: "Photo: Ines Moor" })) });
  assert.equal(count(one, "Photo: Ines Moor"), 2);
  const own = pageOf({ ...k, pictures: k.pictures.map((picture, at) => ({ ...picture, credit: `Photo: Ines Moor ${at}` })) });
  assert.equal(count(own, "Photo: Ines Moor"), k.pictures.length);
});

test("the name stands large but where the logo in the head says it", () => {
  const k = sample("lanternfish");
  const { name } = k.press;
  const large = (more) => {
    const html = pageOf({ ...k, ...more });
    return html.includes(`<h1>${name}</h1>`) || html.includes(`h-word flush">${name}</p>`);
  };
  assert.equal(large({ logos: [logo()], brandName: name }), false);
  assert.equal(large({ logos: [logo()], brandName: "Tidewell Group" }), true);
  assert.equal(large({ logos: [logo({ caption: `${name}, logo for light grounds` })], brandName: "Tidewell Group" }), false);
  // Nobody says what this one shows, and a caption that says "Logo" says no more.
  for (const caption of ["", "Logo", "Logo for light backgrounds"]) {
    assert.equal(large({ logos: [logo({ caption })], brandName: "" }), true, caption);
    assert.equal(large({ logos: [logo({ caption })], brandName: name }), false, caption);
  }
  assert.equal(large({ logos: [logo({ caption: "The fish alone" })], brandName: name }), true);
  assert.equal(large({ logos: [logo({ w: 40 })], brandName: name }), true);
  assert.equal(large({ logos: [logo({ ink: "#fffdf8" })], brandName: name }), true);
  assert.equal(large({ logos: [], brandName: name }), true);
});

test("a logo says the name where its caption is the name, and not where that is a part of a word or of a sentence", () => {
  const k = sample("lanternfish");
  const says = (name, caption) => {
    const page = pageOf({ ...k, press: { ...k.press, name }, brandName: "", logos: [logo({ caption, ink: k.theme.ink })] });
    const heading = page.match(/<h1[^>]*>[^]*?<\/h1>/)[0];
    const alt = page.match(/<(?:p|h1)[^>]*logo[^>]*><img[^>]*alt="([^"]*)"/)[1];
    assert.equal(alt, (heading.includes("<img") ? name : caption).replace("&", "&amp;"), caption);
    return heading.includes("<img");
  };
  for (const [name, caption] of [
    ["Ada", "Logo of Canada Lamps"], ["Art", "Partridge logo"], ["Reed", "Marlow & Reed"],
    ["Lanternfish One", "Logo of the firm behind Lanternfish One"], ["Lanternfish", "Lanternfish One"],
    ["One", "Lanternfish One, wordmark"],
    ["Two", "The logo in two colours"],
    ["\u30e9\u30f3\u30bf\u30f3", "\u30e9\u30f3\u30bf\u30f3\u30d5\u30a3\u30c3\u30b7\u30e5\u306e\u30ed\u30b4"],
  ])
    assert.equal(says(name, caption), false, caption);
  for (const [name, caption] of [
    ["Ada", "Ada"], ["Ada", "The Ada logo, white on black"], ["Lanternfish One", "Logo of Lanternfish One for light backgrounds"],
    ["Lanternfish One", "LanternfishOne"], ["Marlow & Reed", "Marlow & Reed, wordmark in two colours"],
    ["Ada", "Ada-Logo f\u00fcr hellen Hintergrund"],
    ["\u307b\u3057\u307e\u3069", "\u307b\u3057\u307e\u3069\u306e\u30ed\u30b4"],
  ])
    assert.equal(says(name, caption), true, caption);
});

test("the heading of the page is its name in every arrangement, in letters or as the logo that says it, and there is one", () => {
  for (const [name, layout] of [["lanternfish", ""], ["tidewell", ""], ["lanternfish", "side"]]) {
    const k = sample(name);
    const pictures = layout === "side" ? [900, 1700, 700, 1300].map((w, at) => ({ ...k.pictures[0], w, h: 1000,
      file: `${at}.png` })) : k.pictures;
    const headings = (logos) => pageOf({ ...k, pictures, logos }).match(/<h1[^>]*>[^]*?<\/h1>/g).filter((one) => !/ paper"/.test(one));
    const says = [logo({ caption: `${k.press.name} logo`, ink: k.theme.ink })];
    for (const logos of [says, [], [logo({ caption: "The fish alone", ink: k.theme.ink })]]) {
      const [heading, ...more] = headings(logos);
      assert.equal(more.length, 0, name);
      assert.ok(logos === says ? heading.includes(`alt="${k.press.name}"`) : heading.includes(`>${k.press.name}</h1>`), heading);
    }
  }
});

test("a logo is described by its own caption, and by the name of the product only where it says that", () => {
  const k = sample("lanternfish");
  const altIn = (html) => html.match(/<(?:p|h1)[^>]*logo[^>]*><img[^>]*alt="([^"]*)"/)[1];
  const alts = (caption) => [pageOf, releasePage].map((page) => altIn(page({ ...k, logos: [logo({ caption })] })));
  assert.deepEqual(alts("Tidewell, the makers"), ["Tidewell, the makers", "Tidewell, the makers"]);
  assert.deepEqual(alts(`${k.press.name}, dark ink`), [k.press.name, k.press.name]);
  assert.deepEqual(alts(""), [k.press.name, k.press.name]);
  // Words that say no more than that it is a logo stand under none, and tell all the same what it says.
  const kit = (said) => ({ ...k, logos: [logo({ caption: "", said })] });
  const inPlate = (said) => /class="swatch[^>]*><img[^>]*alt="([^"]*)"/.exec(pageOf(kit(said)))[1];
  assert.deepEqual([k.press.name, "Logo"].map((said) => altIn(pageOf(kit(said)))), [k.press.name, "Logo"]);
  assert.deepEqual([k.press.name, "Logo"].map(inPlate), [k.press.name, "Logo"]);
  assert.match(pageOf(kit(k.press.name)), /<h1[^>]*logo/);
  assert.match(pageOf(kit("Logo")), new RegExp(`<h1[^>]*>${k.press.name}</h1>`));
});

test("a drawing on a ground of its own moves to the edge of the words where that ground is the page's, and only there", () => {
  const k = sample("lanternfish");
  const moved = (ground, more = {}) =>
    (/\.logo:not\(\.paper\) img\{transform:translateX\(([^)]+)%\)/.exec(cssOf({ ...k, ...more, logos: [logo({ ground, left: 0.1,
      right: 0.2 })] })) || [])[1];
  assert.equal(moved(k.theme.ground), "-10.00");
  assert.equal(moved(k.theme.ground, { rtl: true }), "20.00");
  assert.equal(moved(null), "-10.00");
  assert.equal(moved("#eeeeee", { theme: { ...k.theme, ground: "#f2f2f2" } }), undefined);
  // On the two PDFs, whose ground is white.
  const onPaper = (ground, more) => (/translateX\(([^)]+)%\)/.exec(logoCss({ ...k, ...more, logos: [logo({ ground, left: 0.1,
    right: 0.2 })] }, 70)) ||
    [])[1];
  assert.deepEqual([onPaper("#ffffff"), onPaper(null), onPaper("#ffffff", { rtl: true }), onPaper("#f7f4ee")], ["-10.00", "-10.00",
    "20.00", undefined]);
});

test("on paper the release is named with the address of its own page", () => {
  const k = sample("lanternfish");
  const address = (page) => (/<p class="paper"><bdi dir="ltr">([^<]+)/.exec(pageOf({ ...k, page })) || [])[1];
  const file = k.files.releaseHtml;
  assert.equal(address("https://lanternfish.example/press"), `lanternfish.example/press/${file}`);
  assert.equal(address("https://lanternfish.example/press/"), `lanternfish.example/press/${file}`);
  assert.equal(address("https://lanternfish.example/press/index.html"), `lanternfish.example/press/${file}`);
  assert.equal(address(""), undefined);
  assert.ok(!/#release[,{]/.test(cssOf(k).split("@media print")[1]));
});

test("facts stand in two columns, in one, or with the label above, as their longest words ask", () => {
  const k = sample("lanternfish");
  const widths = (label, value) => {
    const css = cssOf({ ...k, press: { ...k.press, facts: [{ label, value }] } });
    const rules = { min: "\\.tables:not\\(\\.few\\)\\{", max: "\\.tables tr" };
    return Object.entries(rules).map(([end, rule]) =>
      Number(new RegExp(`@container \\(${end}-width:([\\d.]+)rem\\)\\{\\n${rule}`).exec(css)[1]));
  };
  const [two, stacked] = widths("Price", "89 euros");
  assert.ok(two === 30 && stacked < 9, `${two} ${stacked}`);
  const long = widths("Rindfleischetikettierungsüberwachungsgesetz", "89 Euro");
  assert.ok(long[0] > 55 && long[1] > 26, String(long));
  assert.deepEqual(widths("Web", "x".repeat(24)), widths("Web", "x".repeat(90)), "an address is broken anyway");
  assert.deepEqual(widths("価格", "14,800円"), widths("価格はこちらに書いてある", "14,800円"));
});

test("a credit, a fact, a person and an hour are parted by each language's own signs, on the page and in the text for writers", () => {
  const written = (tag) => {
    const k = sample("lanternfish");
    const press = {
      ...k.press, contacts: [{ name: "Marit", role: "Lind", mail: "", phone: "", when: "", tel: "" }], facts: [{ label: "A", value: "1" }],
    };
    const pictures = [{ ...k.pictures[0], caption: "B", credit: "Ada" }];
    const one = { ...k, lang: tag, rtl: tag === "ar", words: pageWords(tag).words, press, pictures };
    return { page: pageOf(one).replace(/<\/?bdi[^>]*>/g, ""), about: aboutText(one) };
  };
  for (const [tag, credit, fact, person] of [
    ["en", "B. Picture: Ada", "A: 1", "Marit, Lind"], ["fr", "B. Photo\u00a0: Ada", "A\u00a0: 1", "Marit, Lind"],
    ["ja", "B\u3000写真：Ada", "A：1", "Marit、Lind"], ["ar", "B. تصوير: Ada", "A: 1", "Marit، Lind"],
  ]) {
    const { page, about } = written(tag);
    for (const words of [credit, fact, person]) assert.ok(about.includes(words), `${tag}: ${words}\n${about}`);
    assert.ok(page.includes(credit), `${tag}: ${credit}`);
  }
  // One that brings its own word in other letters than the page's is one piece, in its own order.
  const drawnAs = (credit) => pageOf({ ...sample("lanternfish"), lang: "ar", rtl: true, words: pageWords("ar").words,
    pictures: [{ ...sample("lanternfish").pictures[0], caption: "\u0635\u0648\u0631", credit }] });
  for (const credit of ["Photo: Can", "Photo: Can Yılmaz, Studio Nord", "\u00a9 2027 Can Yılmaz"])
    assert.ok(drawnAs(credit).includes(`. <bdi dir="ltr">${credit}</bdi>`), credit);
  // So is one before which the kit sets such a word, as it has none in Hebrew.
  const hebrew = pageOf({ ...sample("lanternfish"), lang: "he", rtl: true,
    pictures: [{ ...sample("lanternfish").pictures[0], caption: "\u05d0", credit: "Can Yılmaz, Studio Nord" }] });
  assert.ok(hebrew.includes('<bdi dir="ltr">Picture: Can Yılmaz, Studio Nord</bdi>'));
  assert.ok(drawnAs("Can Yılmaz").includes('\u062a\u0635\u0648\u064a\u0631: <bdi dir="ltr">Can Yılmaz</bdi>'));
  assert.ok(drawnAs("\u062a\u0635\u0648\u064a\u0631: Can Yılmaz").includes('\u062a\u0635\u0648\u064a\u0631: <bdi dir="ltr">Can Yılmaz</bdi>'));
  const utc = (tag) => placeEmbargo({ day: "2027-02-01", time: "01:00", zone: "Asia/Tokyo" },
    { now: Date.UTC(2026, 11, 24), language: { tag }, words: pageWords(tag).words }).embargo.line;
  assert.match(utc("ja"), /2027年1月31日 16:00 UTC/);
  assert.match(utc("ar"), /2027، 16:00 UTC/);
  assert.match(utc("en"), /31 January 2027, 16:00 UTC/);
});

test("the parts stand in the order of the arrangement, the menu names each of them, and an empty part is not there", () => {
  const band = pageOf(sample("lanternfish"));
  assert.deepEqual(
    partsIn(band),
    ["facts", "pictures", "film", "terms", "logos", "texts", "people", "quotes", "release", "coverage"].filter((one) =>
      partsIn(band).includes(one),
    ),
  );
  assert.ok(partsIn(band).length >= 9);
  for (const name of NAMES) {
    const html = pageOf(sample(name));
    const ids = new Set([...html.matchAll(/\sid="(\w+)"/g)].map(([, id]) => id));
    for (const [, to] of html.matchAll(/href="#(\w+)"/g)) assert.ok(ids.has(to), `${name} #${to}`);
  }
  assert.deepEqual(partsIn(pageOf(sample("fernmoor"))), ["facts"]);
});

test("words of the user's stand on the page as words, whatever signs are in them", () => {
  const k = sample("fernmoor");
  const wrong = '<img src=x onerror=alert(1)>"&';
  const press = {
    ...k.press,
    name: wrong,
    line: wrong,
    facts: [{ label: wrong, value: wrong, line: 3 }],
    contacts: [{ name: wrong, role: wrong, mail: "a@tidewell.example", phone: "", when: wrong, tel: "" }],
  };
  const html = pageOf({ ...k, press, logos: [logo({ caption: wrong })] });
  assert.ok(!/<img src=x/.test(html));
  assert.ok(count(html, "&lt;img src=x onerror=alert(1)&gt;") >= 7);
});

test("an embargo stands above all else and asks not to be listed, and an address or a number runs from the left in Arabic", () => {
  const held = pageOf(sample("tidewell"));
  assert.match(held, /<body>\n<p class="embargo">/);
  assert.ok(held.includes('<meta name="robots" content="noindex">'));
  assert.ok(!pageOf(sample("lanternfish")).includes("noindex"));
  const arabic = pageOf(sample("qandil"));
  assert.match(arabic, /<html lang="ar" dir="rtl">/);
  assert.match(arabic, /<bdi dir="ltr">[^<]+@[^<]+<\/bdi>/);
});

test("Japanese has its own comma, colon and space, and French its space before a colon", () => {
  const k = sample("hoshimado", { logos: [logo({ caption: "ほしまどのロゴ" })] });
  const html = pageOf(k);
  assert.ok(html.includes(`${k.press.name}\uff1a`) && html.includes("\u3001"));
  assert.ok(pageOf(sample("fernmoor", { lang: "fr", words: pageWords("fr").words, logos: [logo()],
    brandName: lookOf("fernmoor").press.name })).includes("\u00a0: "));
});

test("the ZIP's line tells what is in it, and that pictures are smaller there where one is larger than 3,000 px", () => {
  const k = sample("lanternfish");
  const list = (more) => /<p class="soft inside">(.*?)<\/p>/.exec(pageOf({ ...k, ...more }))[1];
  assert.match(list({}), /Fact sheet.*Press release.*Logo.*\(4\)/);
  assert.ok(!list({}).includes("3,000"));
  assert.ok(list({ pictures: [{ ...k.pictures[0], w: 6000, h: 4000 }] }).includes("3,000"));
  assert.ok(!pageOf({ ...k, files: { ...k.files, sheet: "" } }).includes("@@SHEET@@"));
});

test("the page of the release holds all its words, the contact once, and the way back", () => {
  const k = sample("lanternfish");
  const html = releasePage(k);
  const bare = (text) =>
    text
      .replace(/<[^>]+>/g, "")
      .replace(/&\w+;/g, "")
      .replace(/[^\p{L}\p{N}]/gu, "");
  for (const { text } of k.release.blocks.filter((one) => one.k === "p")) assert.ok(bare(html).includes(bare(text).slice(0, 60)), text);
  assert.ok(html.includes('href="index.html"') && html.includes("PDF, @@RELEASE@@"));
  const [contact] = k.press.contacts;
  const named = releasePage({ ...k, release: { ...k.release, text: `${k.release.text} ${contact.mail}` } });
  assert.deepEqual([count(html, `mailto:${contact.mail}`), count(named, `mailto:${contact.mail}`)], [1, 0]);
});
