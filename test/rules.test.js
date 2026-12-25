"use strict";

// lib/rules.js: what the rules find in a page's words, and what they must not take for it.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { judgeWords, linksOf, homeLink, mailsIn, speltIn } = require(path.join(LIB, "rules"));
const { readPage } = require(path.join(LIB, "readpage"));
const { dayWords } = require(path.join(LIB, "days"));
const { pageOf } = require(path.join(LIB, "look"));
const { GAP_LINES, LANGUAGES, pageWords } = require(path.join(LIB, "words"));
const { lookOf } = require("./firms");

const NOW = Date.UTC(2026, 11, 24);
const BASE = "https://lanternfish.example/press";
const judge = (...lines) => judgeWords({ lines, links: [], cf: false }, { now: NOW });
const quote = (what, ...lines) => judge(...lines).byRules.find((one) => one.what === what)?.quote ?? "";

test("a mail address is found wherever it stands, and what only looks like one is none", () => {
  for (const [text, mails] of [
    ["Write to press@lanternfish.example.", ["press@lanternfish.example"]],
    ["(Press.Team+uk@mail.lanternfish.example), PRESS.TEAM+UK@mail.lanternfish.example", ["Press.Team+uk@mail.lanternfish.example"]],
    ["取材はpress@lanternfish.exampleまで", ["press@lanternfish.example"]],
    ["logo@2x.png and icon@3x.webp", []],
    ["@lanternfish on films, @ada@social.example elsewhere", []],
    ["a@b, a@b., .@b.example, a.@b.example, a@-b.example, a@b..example, 5 @ 3 euros", []],
    [`${"a".repeat(65)}@b.example, a@${"b".repeat(64)}.example, a@${"b.".repeat(130)}example`, []],
    [`${"a".repeat(64)}@b.example`, [`${"a".repeat(64)}@b.example`]],
  ])
    assert.deepEqual(mailsIn(text), mails, text.slice(0, 60));
});

test("those for the press stand first, a link that writes one counts, and one hidden by Cloudflare is not missing", () => {
  const page = readPage(
    `<p>shop@lanternfish.example, repress@lanternfish.example</p>
    <a href="mailto:Ada%20Lind%20%3Cpr@lanternfish.example%3E?subject=x@y.example">us</a>
    <a href="mailto:media.uk@lanternfish.example,%zz">us</a>`, BASE);
  const { mails, notFound } = judgeWords(page, { now: NOW });
  assert.deepEqual(mails, [
    "pr@lanternfish.example", "media.uk@lanternfish.example", "repress@lanternfish.example", "shop@lanternfish.example",
  ]);
  assert.ok(!notFound.includes("mail"));
  assert.ok(judge("words").notFound.includes("mail"));
  assert.ok(!judgeWords({ lines: ["words"], links: [], cf: true }, { now: NOW }).notFound.includes("mail"));
});

test("an address spelt out needs a sign for the at and one for the dot", () => {
  for (const [line, spelt] of [
    ["mail press [at] lanternfish [dot] example now", "press [at] lanternfish [dot] example"],
    ["press(at)lanternfish.example", "press(at)lanternfish.example"],
    ["press at lanternfish dot example", "press at lanternfish dot example"],
    ["presse (ät) lanternfish (punkt) example", "presse (ät) lanternfish (punkt) example"],
    ["press at mail dot lanternfish dot example", "press at mail dot lanternfish dot example"],
    ["and at home. Since 2021 at work", ""],
    ["look at lanternfish.example for more", ""],
    ["we met at the dot of nine", ""],
    ["press [at] lanternfish", ""],
  ])
    assert.equal(speltIn(line), spelt, line);
  assert.equal(quote("mail, spelt out", "press at lanternfish dot example"), "press at lanternfish dot example");
  assert.equal(quote("mail, spelt out", "press at lanternfish dot example or shop@lanternfish.example"), "", "a real one says more");
});

test("a price is a word for it and money near by, or a word for nothing", () => {
  for (const line of [
    "Price: 89 euros", "89 € price including tax", "Der Preis: 89,- €", "Fiyat: 1.299 TL", "価格 8,900円", "Pricing starts at USD 10",
    "USD: 10.99",
    "Price: free", "It costs $5 a month", "Verkaufspreis 89 Euro",
  ])
    assert.equal(quote("price", line), line);
  assert.equal(quote("price", "Price", "89 €"), "Price / 89 €");
  for (const lines of [
    ["Free delivery from 69 €"], ["The price of a good night"], ["Price"], ["Price list for all of our lights", "and much more",
      "89 €"],
    ["Our prices are fair", "Raised 5 euros"], [`price ${"x ".repeat(100)} 89 €`],
  ])
    assert.equal(quote("price", ...lines), "", lines[0]);
});

test("a day of release is a word for it with a day or a year behind it, and no press release's own day", () => {
  for (const line of [
    "On sale from 3 March 2027", "Released 2024", "Release date: December 5th, 2025", "Erscheint am 3. März", "Çıkış tarihi: 3 Mart 2027",
    "Date de sortie : 3 mars 2027", "November 2006 \u2013 Released Lanternfish", "発売日 2027年3月3日",
  ])
    assert.equal(quote("day of release", line), line);
  assert.equal(quote("day of release", "Release Date", "5 December 2025"), "Release Date / 5 December 2025");
  for (const lines of [
    ["Press release, 12 May 2026"], ["Released to 12 cities"], ["Launch", "one word more", "2024"], ["Lanternfish was founded in 2021"],
    ["Released a light", "October 2007"],
  ])
    assert.equal(quote("day of release", ...lines), "", lines[0]);
});

test("the words for a credit are known in each of the ten languages, also with a year or a dot before the name", () => {
  for (const line of [
    "Fotocredits: \u2022 2019 Ada Lind \u2022 2018 Bo Vik", "Fotocredit: Ada Lind", "Bildcredits: 2021 Ada Lind", "Bildquelle: Ada Lind",
    "Fotoğraf kaynağı: Ada Lind", "Crédits photographiques : Ada Lind", "Crédits photos : Ada Lind", "Créditos fotográficos: Ada Lind",
    "Créditos de las fotos: Ada Lind", "Créditos das fotos: Ada Lind", "Crediti fotografici: Ada Lind", "Crediti foto: Ada Lind",
    "Beeldcredits: Ada Lind", "Fotoverantwoording: Ada Lind", "画像提供：青木", "写真クレジット：青木", "مصدر الصورة: آدا ليند", "تصوير: آدا ليند",
  ])
    assert.equal(quote("credits", line), line);
  assert.equal(quote("credits", "Bildcredits", "Ada Lind"), "Bildcredits / Ada Lind");
  for (const line of ["Photo credits: 2019", "Crediti formativi: 12", "The credits went to 12 cities"])
    assert.equal(quote("credits", line), "", line);
});

test("a weight in pounds and the coast in Spanish are no price, and pounds that something costs are one", () => {
  for (const line of [
    "At what cost? He lost 20 pounds in a year.", "Our pricing is on request. The case weighs 3 pounds.",
    "The price of speed: it weighs 12 pounds and folds.", "Costa Rica trip, 300 dollars", "La costa 2027: 12 euros por noche",
    "Hotel Costa 89 euro", "A high price for a bag that weighs 12 pounds", "Preis auf Anfrage. Es wiegt 3 Pfund.",
  ])
    assert.equal(quote("price", line), "", line);
  for (const line of [
    "Price: 89 pounds", "It costs 89 pounds and weighs 92 g", "Prices start at 12.50 pounds a month", "Price: from 89 to 99 pounds",
    "89 pounds is the price", "The lamp costs just under 89 pounds", "Prix : 89 livres", "La lampada costa 89 euro", "Costa solo 89 euro.",
    "La lampada costa circa \u20ac 89", "The case weighs 3 pounds. The price is \u00a389.",
  ])
    assert.equal(quote("price", line), line);
  assert.equal(quote("price", "Price", "89 pounds"), "Price / 89 pounds");
});

test("what this kit writes on a page is found by its own check in each of the ten languages: price, credit, mail and day of sale", () => {
  const money = ["89 euros", "12 pounds a month", "1,299 TL", "240 dirham", "9,800\u5186", "240 \u062f\u0631\u0647\u0645\u0627"];
  for (const language of LANGUAGES) {
    const k = lookOf("lanternfish");
    const one = (at) => ({ ...k.pictures[at], credit: at ? "Tom Ferrow" : "Ada Lind" });
    const people = [{ name: "Tom Ferrow", role: "", blocks: [], portrait: null }];
    for (const price of money) {
      const label = (key) => GAP_LINES[language][key].replace(/ ?[:\uff1a]$/, "");
      const facts = [{ label: label("price"), value: price }, { label: label("sale"), value: dayWords("2027-03-09", language) }];
      const look = { ...k, lang: language, rtl: language === "ar", words: pageWords(language).words, film: null, release: null };
      const own = { ...look, logos: [], press: { ...k.press, facts, texts: [], quotes: [], coverage: [], terms: [], people } };
      const shown = [{ ...own, pictures: [one(0), one(1)], portraits: [] }, { ...own, pictures: [], portraits: [{ ...one(1),
        person: 0 }] }];
      for (const page of shown) {
        const { notFound } = judgeWords(readPage(pageOf(page), BASE), { now: NOW });
        assert.deepEqual(notFound, [], `${language}, ${price}`);
      }
    }
  }
});

test("a credit names somebody", () => {
  for (const line of [
    "Photo: Ada Lind", "Bildnachweis: lanternfish", "Photos by Ada Lind", "Crédits photo : Ada Lind", "写真提供：青木", "© photo Ada Lind",
    "In the rain (Foto: Ada Lind)", "Image credit: @ada",
  ])
    assert.equal(quote("credits", line), line);
  assert.equal(quote("credits", "Photo credits", "Ada Lind"), "Photo credits / Ada Lind");
  for (const line of ["Photos: 12", "Interviews, facts or pictures: write to us", "Photos: write to us", "Credits", "Our pictures"])
    assert.equal(quote("credits", line), "", line);
});

test("a long line is quoted around what was found in it, 200 letters at most", () => {
  const long = `${"word ".repeat(100)}Released in 2026 ${"word ".repeat(100)}`.trim();
  const said = quote("day of release", long);
  assert.ok(said.length <= 200 && said.startsWith("...") && said.endsWith("...") && said.includes("Released in 2026"), said);
  const last = quote("day of release", `${"word ".repeat(100)}Released in 2026`);
  assert.ok(last.endsWith("Released in 2026"), last);
});

test("the days still to come are those with one reading, later than today", () => {
  const said = judge("On sale from 3 March 2027, seen 3 March 2025", "again 3 March 2027 and 1 January 2027",
    "03/04/2027, 24 December 2026, 5 May");
  assert.deepEqual(said.days, ["2027-01-01", "2027-03-03"]);
});

test("what no rule found is named, and what one found is not", () => {
  assert.deepEqual(judge("words").notFound, ["price", "mail", "day of release", "credits"]);
  assert.deepEqual(judge("Price: 89 euros", "a@b.example", "Released 2024", "Photo: Ada Lind").notFound, []);
});

test("links that may hold more are told by their words, their path or a store of files", () => {
  const found = (html, files = []) => linksOf(readPage(html, BASE), files, BASE).map(({ words, address }) => `${words}|${address}`);
  const link = (href, words) => `<a href="${href}">${words}</a>`;
  for (const [href, words] of [
    ["/document/45", "Download the media kit"], ["https://www.dropbox.com/sh/1", "Logo"], ["/a", "Pressemappe"],
    ["/a", "Our brand"], ["/a", "Logoları indir"],
    ["/about/logos/", "All we have"], ["https://drive.google.com/x", ""], ["/a", "プレスキット"],
  ])
    assert.deepEqual(found(link(href, words)), [`${words}|${new URL(href, BASE).href}`], words);
  for (const html of [
    link("/", "Company logo"), link("/en/", "Logo"), link("#logos", "Logos"), link("/a", "presskit()"),
    link("/a", "Brandenburg"), link("/a", "Analogous"),
    link("/a", "The words of a long link on our new logo"), link("mailto:a@b.example", "Media kit"),
    '<a href="https://social.example/us"><img src="a.png" alt="Social logo"></a>', link("/da/press", "Dansk"),
  ])
    assert.deepEqual(found(html), [], html);
  const kit = "https://lanternfish.example/kit.zip";
  assert.deepEqual(found(link("/kit.zip#a", "Media kit"), [{ url: kit }]), [], "a file that was opened");
  assert.deepEqual(found(link("/a", "Logo") + link("/a#b", "Logos")), ["Logo|https://lanternfish.example/a"]);
});

test("the press page of a home page is found by the words of its link, then by its path", () => {
  const home = "https://lanternfish.example/";
  const to = (html) => homeLink(readPage(html, home), home)?.href ?? null;
  for (const words of ["Press", "MEDIA", "Presse", "Basın", "Press kit", "Press & Media", "Newsroom", "Espace presse", "プレス",
    "Sala de prensa"])
    assert.equal(to(`<a href="/blog/press">Blog</a><a href="/x">${words}</a>`), `${home}x`, words);
  assert.equal(to('<a href="/shop">Shop</a><a href="/en/press-kit/">For writers</a>'), `${home}en/press-kit/`);
  assert.equal(to('<a href="https://press.lanternfish.example/">Press</a>'), "https://press.lanternfish.example/");
  for (const html of [
    '<a href="/a">Social media marketing for all</a>', '<a href="/">Press</a>', '<a href="/press.pdf">Press</a>',
    '<a href="mailto:a@b.example">Press</a>',
    '<a href="/a">Espresso</a>', '<a href="/pressure">Pump</a>',
  ])
    assert.equal(to(html), null, html);
});
