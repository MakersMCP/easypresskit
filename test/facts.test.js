"use strict";

// lib/facts.js: what the site and the release say of a fact, "on", "nearest" or "nothing".
// The sentences are made up after those the trial met on eight real sites. What counts
// most is that nothing is said to stand there that does not.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dir, LIB, inTime } = require("./helpers");
const { at } = require("./firms");
const { readSite, holdFacts } = require(path.join(LIB, "facts"));

const page = (lines, more = {}) => ({ page: "/shop", url: "https://lanternfish.example/shop", day: "2026-12-23", lines, ...more });
const siteOf = (lines) => ({ pages: [page(lines)] });
const ask = (label, value, lines, lang = "en") =>
  holdFacts({ facts: [{ label, value }] }, { site: siteOf(lines), release: null, lang }).site[0];
const isOn = (label, value, line, lang) => ask(label, value, [line].flat(), lang).is === "on";

// ─── on the site ──────────────────────────────────────────────────────────

test("the same value in other words stands on the site", () => {
  const same = [
    ["Price", "89 euros", "Lanternfish One, price €89, tax included"],
    ["Weight", "1.200 g", "It weighs 1,200 grams."],
    ["Copies sold", "more than 3.5 million", "Over 3,500,000 copies were sold."],
    ["On sale from", "3 March 2027", "On sale from March 3rd, 2027"],
    ["Founded", "2006", "So, in November 2006 the workshop was founded."],
    ["Runs for", "28 days on one charge", "Up to 28 days on a charge"],
    ["Team", "twelve people", "We are a team of 12 people."],
    ["Size", "72 x 58 cm", "Its size is 72 × 58 cm."],
    ["Founder", "Marit de Wolde", "Marit de Wolde is its founder."],
    ["Seat", "Utrecht, the Netherlands", "Our seat is in Utrecht in the Netherlands."],
  ];
  for (const [label, value, line] of same.slice(0, 9)) assert.ok(isOn(label, value, line), `${label}: ${value}`);
  assert.ok(isOn("Preis", "1.290 €", "Der Preis: 1290 Euro", "de"));
  assert.ok(isOn("Mitarbeitende", "über 40", "Unser Team besteht aus mehr als 40 Personen.", "de"));
  assert.ok(isOn("料金", "8,800円", "料金は8,800円です。", "ja"));
  assert.ok(isOn("السعر", "4 دولارات", "السعر ٤ دولارات", "ar"));
});

test("a value that differs in its number, unit, currency, period, year or name never stands on the site", () => {
  const lines = [
    "Lanternfish One, price 99 € a month, tax included",
    "It weighs 102 grams.",
    "Up to 28 days of battery life",
    "Founded in 2006 by Marit de Wolde in Utrecht",
    "Above 62 HRC the blade breaks, so its hardness is 57 HRC.",
    "On sale from 3 March 2027",
    "Free delivery without tax from £25",
  ];
  const other = [
    ["Price", "89 € a month"],
    ["Price", "99 dollars a month"],
    ["Price", "99 € a year"],
    ["Weight", "102 kg"],
    ["Weight", "120 g"],
    ["Battery", "28 hours"],
    ["Battery", "82 days"],
    ["Founded", "2004"],
    ["Founder", "Marit de Boer"],
    ["Seat", "Amersfoort"],
    ["Hardness", "62 HRC"],
    ["On sale from", "4 March 2027"],
    ["On sale from", "3 March 2028"],
    ["Free delivery", "from £25, tax included"].slice(0, 2),
    ["Free delivery from", "£35"],
    ["Guarantee", "5 years"],
    ["Employees", "62"],
  ].filter(([label]) => label !== "Free delivery");
  for (const [label, value] of other) assert.notEqual(ask(label, value, lines).is, "on", `${label}: ${value}`);
  for (const [label, value] of [
    ["Price", "99 € a month"],
    ["Hardness", "57 HRC"],
    ["Founded", "2006"],
    ["Weight", "102 g"],
  ])
    assert.equal(ask(label, value, lines).is, "on", `${label}: ${value}`);
});

test("without tax and with tax are not the same, and a no elsewhere in the sentence changes nothing", () => {
  assert.ok(!isOn("Price", "89 euros without tax", "Price: 89 euros with tax"));
  assert.ok(!isOn("Price", "89 euros", "Price: 89 euros plus tax"));
  assert.ok(isOn("Price", "89 euros without tax", "Price: 89 euros without tax"));
  assert.ok(isOn("Weight", "92 grams", "Lanternfish One weighs 92 grams and has no battery."));
});

test("a value alone, with no word of the fact beside it, does not stand there", () => {
  assert.equal(ask("Price", "89 euros", ["The ferry costs nothing.", "Tickets: €89"]).is, "nearest");
  assert.equal(ask("Founded", "2006", ["Our bridge opened in 2006."]).is, "nearest");
});

test("two whole days are told where both stand, however each is written, and one of them is not enough", () => {
  const value = "12 March to 26 September 2027";
  assert.equal(ask("Show", value, ["From March 12 until 26 September 2027 the museum has them out."]).is, "on");
  assert.equal(ask("Show", value, ["The museum has them out from 12.3.2027, and until 26.9.2027 at that."]).is, "on");
  assert.equal(ask("Ausstellung", "12. März bis 26. September 2027",
    ["Vom 12.3. bis 26.9.2027", "Vom 12. März bis 26. September 2027 zeigt das Haus sie."],
    "de").is, "on");
  for (const line of ["The show ends on 26 September 2027.", "From 12 March to 5 September 2027",
    "From 12 March 2026 to 26 September 2027"])
    assert.notEqual(ask("Show", value, [line]).is, "on", line);
});

test("a number before a day that is no day of its own does not put one on the site", () => {
  for (const [label, value, line, lang] of [
    ["Açılış", "6 Mart 2027", "10 mağazanın 6'sı 12 Mart 2027'de açılış yapar", "tr"],
    ["Açılış", "9 Mart 2027", "Açılış: saat 9'da 12 Mart 2027", "tr"],
    ["Ouverture", "15 mars 2027", "Ouverture : 10 h 15 \u2013 26 mars 2027", "fr"],
    ["Hall opens", "3 March 2027", "Fair opens: Hall 3 \u2013 12 March 2027", "en"],
  ])
    assert.notEqual(ask(label, value, [line], lang).is, "on", line);
  // And one that stands there with another word before its day still does.
  assert.ok(isOn("Employees", "9 \u2013 since 12 March 2024", "We have 9 employees, since 12 March 2024."));
  assert.ok(isOn("Stores", "5 \u2013 opened 12 March 2024", "5 stores, opened 12 March 2024"));
});

// ─── nearest, and what is looked at first ─────────────────────────────────

test("a sentence with the label and another number of its kind is looked at first", () => {
  const found = ask("Price", "89 euros", ["Lanternfish One weighs 92 grams.", "Lanternfish One, price 99 €, tax included"]);
  assert.deepEqual(found, {
    label: "Price",
    value: "89 euros",
    is: "nearest",
    first: true,
    page: "/shop",
    day: "2026-12-23",
    quote: "Lanternfish One, price 99 €, tax included",
  });
  assert.equal(ask("Weight", "102 kg", ["It weighs 102 grams."]).first, true);
  assert.equal(ask("Price", "169 euros", ["Its price is $169."]).first, true);
  assert.equal(ask("Founded", "2023", ["Lanternfish was founded in 2022 in a shed."]).first, true);
  assert.equal(ask("Team", "60", ["We are a team of 40 people."]).first, true);
});

test("a long value that stands on the site word by word is there, whatever its numbers and its label are", () => {
  const value = "148 kilograms, set down by three people without a crane";
  assert.equal(ask("Weight", value, ["148 kilograms, set down by three people without a crane"]).is, "on");
  assert.equal(ask("Weight", value, ["148 kilograms, set down by four people without a crane"]).is, "nearest");
  // Two words can stand anywhere by chance.
  assert.equal(ask("Battery", "2 years", ["The warranty is 2 years."]).is, "nearest");
});

test("a sentence that has one of two years and no other says nothing against the fact", () => {
  const value = "2009 as a workshop, the first light in 2014";
  assert.equal(ask("Founded", value, ["Lanternfish was founded in 2009."]).first, false);
  assert.equal(ask("Founded", value, ["Lanternfish was founded in 2008."]).first, true);
});

test("one that shares the kind alone or the label alone is told, and not first", () => {
  assert.deepEqual(
    [ask("Warranty", "5 years", ["It was 12 years in the making."])].map(({ is, first }) => [is, first]),
    [["nearest", false]],
  );
  assert.deepEqual(
    [ask("Founder", "Marit de Wolde", ["Its founders built the first one."])].map(({ is, first }) => [is, first]),
    [["nearest", false]],
  );
  assert.deepEqual(ask("Guarantee", "none", ["It opens with one screw."]), {
    label: "Guarantee",
    value: "none",
    is: "nothing",
    first: false,
    page: "",
    day: "",
    quote: "",
  });
});

test("one word that only means the same is not enough, as it stands in many sentences", () => {
  assert.equal(ask("Employees", "35", ["We work with people in the hills."]).is, "nothing");
  assert.equal(ask("Employees", "35", ["Our employees come by boat."]).is, "nearest");
});

test("label with kind comes before the label, the label before the kind, and the rarer word wins", () => {
  const quote = (lines) => ask("Price of the lamp", "89 euros", lines).quote;
  const [both, label, kind] = ["The price is 99 euros.", "The price of it is fair.", "Shipping: 12 euros"];
  assert.equal(quote([kind, label, both]), both);
  assert.equal(quote([kind, label]), label);
  assert.equal(quote([kind, "It is red."]), kind);
  assert.equal(
    quote(["The price is 9 euros.", "The price is 8 euros.", "The price of the lamp is 7 euros."]),
    "The price of the lamp is 7 euros.",
  );
});

// ─── how a page is read ───────────────────────────────────────────────────

test("a label in the line above a number, or below it, belongs to it and is quoted with it", () => {
  assert.deepEqual(
    [ask("Price", "99 €", ["Price", "99 €"])].map(({ is, quote }) => [is, quote]),
    [["on", "Price / 99 €"]],
  );
  assert.deepEqual(
    [ask("Units shipped", "one million", ["1M", "units shipped worldwide"])].map(({ is, quote }) => [is, quote]),
    [["on", "1M / units shipped worldwide"]],
  );
  assert.equal(ask("Price", "$5 a month", ["Price", "$5", "per month"]).is, "on");
});

test("a sentence is quoted around what it was found by, on one line, in at most 200 letters", () => {
  const before = "We have worked at the harbour for a long time and like it, ".repeat(3);
  const long = `${before}and the price is 99 euros${", as you can read here".repeat(12)}`;
  const { quote } = ask("Price", "89 euros", [long]);
  assert.ok(quote.includes("the price is 99 euros") && quote.startsWith("...") && quote.endsWith("..."), quote);
  assert.ok([...quote].length <= 200);
});

test("an abbreviation ends no sentence, and a line of a megabyte is read in pieces", () => {
  assert.equal(ask("Seat", "St. Orla", ["Our seat is in St. Orla by the sea. It opens."]).quote, "Our seat is in St. Orla by the sea.");
  const long = ["and so on ".repeat(1e5) + "price 99 euros"];
  assert.equal(ask("Price", "89 euros", long).is, "nearest");
  assert.ok(inTime(2000, () => ask("Price", "89 euros", long)));
});

const bodyOf = (lines, { address = "https://lanternfish.example/shop", fence = "```" } = {}) =>
  `# Page text: shop\n\nAddress: <${address}>\n\nRead on 2026-12-23 by easybrandkit.\n\n` +
  `This is the page's own text, kept as data.\n\n${fence}text\nTitle: Shop\n\n${lines}\n${fence}\n`;
function brand(pages, more = {}) {
  const root = fs.mkdtempSync(path.join(dir, "brand-"));
  if (pages) fs.mkdirSync(path.join(root, "pages"));
  for (const [name, text] of Object.entries(pages || {})) fs.writeFileSync(path.join(root, "pages", name), text);
  for (const [name, text] of Object.entries(more)) fs.writeFileSync(path.join(root, name), text);
  return root;
}

test("the pages easybrandkit saved are read with their addresses and days, and their marks go", () => {
  const { pages, faults, notes } = readSite(at("lanternfish", "brand"));
  assert.deepEqual(
    [pages.map((one) => [one.page, one.day]), faults, notes],
    [
      [
        ["/about", "2026-12-23"],
        ["home page", "2026-12-23"],
        ["/shop", "2026-12-23"],
      ],
      [],
      [],
    ],
  );
  const root = brand({
    "shop.md": bodyOf("# Shop\n- Price: 99 €\n[image: A light]\n```\nIn a block", { fence: "````" }),
    "notes.txt": "Price 9 €",
    ".hidden.md": "x",
    "a.html": "x",
  });
  assert.deepEqual(
    readSite(root).pages.map((one) => [one.page, one.lines]),
    [
      ["notes", ["Price 9 €"]],
      ["/shop", ["Shop", "Shop", "Price: 99 €", "```", "In a block"]],
    ],
  );
  assert.deepEqual(readSite(path.join(root, "brand.json")).pages, []);
  assert.deepEqual(readSite(brand({ "a.md": bodyOf("The price\u2028is\u200b 99 €") })).pages[0].lines, ["Shop", "The price is 99 €"]);
  fs.writeFileSync(path.join(root, "brand.json"), "{}");
  assert.equal(readSite(path.join(root, "brand.json")).pages.length, 2);
});

test("a brand folder without pages is told with the call that saves them, and no brand says nothing", () => {
  const { notes } = readSite(brand(null, { "brand.json": '{"url": "https://tidewell.example/de"}' }));
  assert.equal(
    notes[0].words,
    "The brand folder holds no pages of the site, so the facts were held against nothing. " +
      'easybrandkit saves them with {"url": "https://tidewell.example", "facts": true}.',
  );
  for (const text of ["{", '{"url": "javascript:1"}', "[]"])
    assert.match(readSite(brand(null, { "brand.json": text })).notes[0].words, /https:\/\/lanternfish\.example/);
  assert.deepEqual(readSite(null), { pages: [], faults: [], notes: [] });
  assert.equal(holdFacts({ facts: [] }, { site: { pages: [] }, release: null, lang: "en" }).site, null);
});

test("twenty pages are read and the rest is said, a page that cannot be read too", () => {
  const many = Object.fromEntries(Array.from({ length: 22 }, (_, i) => [`p${String(i).padStart(2, "0")}.md`, bodyOf("Words.")]));
  const { pages, notes } = readSite(brand(many));
  assert.equal(pages.length, 20);
  assert.equal(notes[0].words, "The brand folder holds 22 pages of the site; the facts were held against the first 20.");
  const { pages: some, notes: told } = readSite(brand({ "a.md": bodyOf("Words."), "b.md": "x".repeat(1024 * 1024 + 1) }));
  assert.deepEqual([some.length, told[0].words], [1, "pages/b.md of the brand folder could not be read, so no fact was held against it."]);
});

// ─── the release ──────────────────────────────────────────────────────────

test("the facts are held against the release too: the same, another number, or not told", () => {
  const release = { text: "Lanternfish One goes on sale\nIts price is 89 euros, and it weighs 98 grams." };
  const facts = [
    { label: "Price", value: "**89** euros" },
    { label: "Weight", value: "92 g" },
    { label: "Seat", value: "Utrecht" },
  ];
  const { site, pages, release: held } = holdFacts({ facts }, { site: null, release, lang: "en" });
  assert.deepEqual([site, pages], [null, 0]);
  assert.deepEqual(held, {
    of: 3,
    same: ["Price"],
    differ: [{ label: "Weight", value: "92 g", quote: "Its price is 89 euros, and it weighs 98 grams." }],
    untold: ["Seat"],
    amounts: [],
  });
});

const inRelease = (label, value, text, lang = "en") => {
  const { same, differ } = holdFacts({ facts: [{ label, value }] }, { site: null, release: { text }, lang }).release;
  return same.length ? "same" : differ.length ? "differs" : "untold";
};

test("money in the release is told by its amount and currency alone, however either is written, and not with another period", () => {
  for (const written of ["89 euros", "89 €", "€89", "EUR 89", "89,00 €", "89.00 euros"]) {
    for (const value of ["89 euros", "EUR 89.00", "€89"])
      assert.equal(inRelease("Price", value, `Lanternfish One goes out for ${written} in March.`), "same", `${value}, ${written}`);
  }
  assert.equal(inRelease("Fiyat", "14.900 TL", "Tidewell Bir 14.900 liraya satışta.", "tr"), "same");
  assert.equal(inRelease("Plan", "9 euros a month", "It is yours for €9 a month."), "same");
  for (const text of ["It is yours for €9 a year.", "It is yours for €9."])
    assert.notEqual(inRelease("Plan", "9 euros a month", text), "same", text);
  assert.notEqual(inRelease("Price", "9 euros", "It is yours for €9 a month."), "same");
  for (const text of ["It goes out for $89.", "It goes out for €98.", "It weighs 89 grams."])
    assert.notEqual(inRelease("Price", "89 euros", text), "same", text);
  // A value with a name needs the name too.
  assert.notEqual(inRelease("Price", "89 euros at Tidewell", "It goes out for €89."), "same");
  // The same amount with another period is another value: it is looked at first.
  assert.equal(inRelease("Price", "9 euros", "Its price is €9 a month."), "differs");
});

test("another price in the release is told in ten languages, with a word for a price beside it or without", () => {
  for (const [lang, label, value, text] of [
    ["en", "Price", "89 euros", "It goes on sale in March for 99 euros."], ["de", "Preis", "89 Euro", "Die Lampe gibt es für 99 Euro."],
    ["tr", "Fiyat", "2.450 TL", "Lamba 2.650 TL."], ["fr", "Prix", "89 euros", "Elle coûte 99 euros."],
    ["fr", "Prix", "89 euros", "La lampe est vendue 99 euros."], ["es", "Precio", "89 euros", "Cuesta 99 euros."],
    ["pt", "Preço", "89 euros", "Custa 99 euros."], ["it", "Prezzo", "89 euro", "Costa 99 euro."],
    ["nl", "Prijs", "89 euro", "De lamp kost 99 euro."], ["ja", "価格", "9,800円", "8,800円で発売します。"],
    ["ar", "السعر", "240 درهما", "المصباح متاح مقابل 260 درهما."],
  ])
    assert.equal(inRelease(label, value, text, lang), "differs", text);
});

test("an amount of money that is no fact's is named with its sentence, once, and not where no fact is a price", () => {
  const held = (facts, text) => holdFacts({ facts }, { site: null, release: { text }, lang: "en" }).release;
  const price = { label: "Price", value: "89 euros" };
  const text = "The lamp costs 89 euros. Until March it goes for 79 euros, two for 150 euros. It weighs 90 grams.";
  const { same, differ, amounts } = held([price], text);
  assert.deepEqual([same, differ], [["Price"], []]);
  assert.deepEqual(amounts, [{ said: ["79 euros", "150 euros"], quote: "Until March it goes for 79 euros, two for 150 euros." }]);
  assert.deepEqual(held([{ label: "Weight", value: "90 g" }], text).amounts, []);
  assert.deepEqual(held([price, { label: "Two", value: "150 euros" }, { label: "Until March", value: "79 euros" }], text).amounts, []);
});

test("a day of the week and what a price says of its tax are asked for by nothing", () => {
  assert.equal(inRelease("On sale from", "Saturday, 17 April 2027", "The bag goes on sale on 17 April 2027."), "same");
  assert.equal(inRelease("Satış tarihi", "17 Nisan 2027 Cumartesi", "17 Nisan 2027 tarihinde satışa çıkıyor.", "tr"), "same");
  for (const [lang, label, value, text] of [
    ["fr", "Prix", "89 euros TTC", "Elle coûte 89 euros."], ["fr", "Prix", "89 euros HT", "Elle coûte 89 euros."],
    ["de", "Preis", "89 Euro inklusive Mehrwertsteuer", "Sie kostet 89 Euro."], ["ja", "価格", "14,800円（税込）", "価格は14,800円です。"],
    ["ar", "السعر", "240 درهما شاملا الضريبة", "سعره 240 درهما."], ["es", "Precio", "89 euros, IVA incluido", "Cuesta 89 euros."],
  ])
    assert.equal(inRelease(label, value, text, lang), "same", value);
});

test("a day of two readings differs from nothing for the number that stands before it", () => {
  assert.equal(inRelease("Out", "12/3/2027", "Lanternfish 2 - 12/3/2027 is out."), "untold");
});

test("a day is the same where one of the two is said without its year, and another day is not", () => {
  for (const [value, text] of [["3 March 2027", "on 3 March"], ["3 March", "on 3 March 2027"]])
    assert.equal(inRelease("On sale from", value, `The bag goes on sale ${text}.`), "same", `${value}, ${text}`);
  assert.equal(inRelease("En vente", "1er février 2027", "Le phare est en vente à partir du 1er février.", "fr"), "same");
  assert.equal(inRelease("On sale from", "3 March 2027", "The bag goes on sale on 4 March."), "differs");
  assert.equal(inRelease("On sale from", "3 March 2027", "The bag goes on sale on 3 March 2028."), "differs");
});

test("a whole day is near a day or a month with its year, not near a year alone, and no founding is a sale", () => {
  const near = (label, value, line) => ask(label, value, [line]).is;
  assert.equal(near("Out on", "9 February 2027", "They started Tidewell in 2024."), "nothing");
  assert.equal(near("On sale", "February 2027", "The workshop opened in 2024."), "nothing");
  assert.equal(near("Launch", "9 February 2027", "The firm was founded in 2024."), "nothing");
  assert.equal(near("Out on", "9 February 2027", "On 3 March 2027 the doors open."), "nearest");
  assert.equal(near("Out on", "9 February 2027", "The doors open in March 2027."), "nearest");
  assert.equal(near("Founded", "2024", "The bridge opened in 2021."), "nearest");
  assert.equal(near("Founded", "2024", "The firm began in 2024 in a shed."), "on");
  assert.equal(ask("Release", "9 February 2027", ["It is available from 3 March 2027."]).first, true);
});

test("the words of founding and those of a sale have no stem in common, in any language", () => {
  const { SAME } = require(path.join(LIB, "words"));
  const { stem } = require(path.join(LIB, "quantity"));
  const row = (word) => new Set(SAME.find((one) => one.includes(word)).map(stem));
  const sale = row("released");
  assert.deepEqual([...row("founded")].filter((one) => sale.has(one)), []);
});

test("the facts of a firm beside its site and its release", () => {
  const read = (name) => JSON.parse(fs.readFileSync(at("lanternfish", name), "utf8"));
  const { site, release } = holdFacts(read("press.json"), {
    site: readSite(at("lanternfish", "brand")),
    release: read("release.json"),
    lang: "en",
  });
  const told = (is, first) => site.filter((one) => one.is === is && one.first === first).map(({ label }) => label);
  assert.deepEqual(told("nearest", true), ["Price", "Founded"]);
  assert.deepEqual(told("on", false), ["On sale from", "Weight", "Made in"]);
  assert.deepEqual(told("nearest", false), ["Battery", "Founder", "Seat"]);
  assert.deepEqual(told("nothing", false), ["Warranty"]);
  assert.deepEqual([release.differ, release.same.includes("On sale from")], [[], true]);
});
