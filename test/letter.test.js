"use strict";

// lib/letter.js: the release as a PDF, in the real Chrome.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { lookOf } = require("./firms");
const { studio } = require(path.join(LIB, "chrome"));
const { drawLetter } = require(path.join(LIB, "letter"));
const { pagesOf } = require(path.join(LIB, "pdf"));

const chrome = { skip: WITHOUT_CHROME, timeout: 60_000 };
let browser;
test.before(async () => {
  if (!WITHOUT_CHROME) browser = await studio();
});
test.after(() => browser && browser.close());

const tight = (text) => text.replace(/\s/g, "");
const SAID =
  "Lanternfish puts a lamp on the handlebar that nobody has to charge and that burns as long as somebody rides through the rain at night ";
// A release of so many words, in paragraphs of about sixty.
function written(count, more = []) {
  const words = SAID.repeat(Math.ceil(count / 20))
    .trim()
    .split(" ")
    .slice(0, count);
  const blocks = [];
  for (let at = 0; at < count; at += 60) blocks.push({ k: "p", text: `${words.slice(at, at + 60).join(" ")}.` });
  const all = [...blocks, ...more];
  return { head: "A lamp that nobody has to charge", sub: "", when: [], blocks: all, text: all.map(({ text = "" }) => text).join("\n") };
}
const kit = (release, more = {}) => ({ ...lookOf("lanternfish"), brandName: "", release, ...more });

test(
  "323 words come onto one page, 594 onto two with their number and what they are of at the foot, at no less than 9.5 pt",
  chrome,
  async () => {
    const short = await drawLetter(kit(written(323)), browser);
    assert.deepEqual([short.pages, short.pt], [1, 10.5]);
    assert.ok(!/1 ?\/ ?1/.test(pagesOf(short.pdf)[0].words));
    const long = await drawLetter(kit(written(594)), browser);
    const pages = pagesOf(long.pdf);
    assert.deepEqual([long.pages, pages.length, long.pt], [2, 2, 10.5]);
    pages.forEach(({ words }, at) => {
      assert.ok(tight(words).includes(`${at + 1}/2`), words);
      assert.ok(tight(words).includes("Pressrelease:Alampthatnobodyhastocharge"), words);
    });
  },
);

test("a release a little too long for one page is set smaller, and says so by its size", chrome, async () => {
  const sizes = [];
  for (const count of [380, 420, 460, 500])
    sizes.push(await drawLetter(kit(written(count)), browser).then(({ pages, pt }) => `${pages} ${pt}`));
  assert.ok(
    sizes.some((one) => one === "1 10" || one === "1 9.5"),
    sizes.join(", "),
  );
  for (const one of sizes) assert.match(one, /^(?:1 (?:10\.5|10|9\.5)|2 10\.5)$/);
});

test(
  "1,500 words are all there and in their order, the file says nothing of the computer, and the same words give the same bytes",
  chrome,
  async () => {
    const k = kit(
      written(1500, [
        { k: "quote", quote: "It burns.", by: "Marit Solberg" },
        { k: "ul", items: ["one", "two"] },
      ]),
    );
    const first = await drawLetter(k, browser);
    const words = tight(
      pagesOf(first.pdf)
        .map((page) => page.words.replace(/Press release: .*?\d \/ \d/s, ""))
        .join(""),
    );
    let from = 0;
    for (const { text } of k.release.blocks.filter((one) => one.k === "p")) {
      const at = words.indexOf(tight(text).slice(-80), from);
      assert.ok(at >= from, text.slice(0, 40));
      from = at;
    }
    const text = first.pdf.toString("latin1");
    assert.ok(!/Chrome|Skia|Linux|Mozilla|ModDate|\/home\/|\/tmp\/|file:|easypresskit\.invalid/.test(text));
    assert.match(text, /\/CreationDate \(D:20270201\)/);
    const ids = [...text.matchAll(/\/ID ?\(node(\d{8})\)/g)].map(([, id]) => Number(id));
    assert.deepEqual(
      ids,
      [...ids].sort((a, b) => a - b),
    );
    await browser.openPage("<!doctype html><table><tr><th>x<td>y</table>", { width: 300, height: 300 }).then((page) => page.close());
    assert.ok((await drawLetter(k, browser)).pdf.equals(first.pdf));
  },
);

test("the headline at the foot of a page ends before the count of the pages, however wide its letters are", chrome, async () => {
  const footOf = async (head, more = {}) => {
    const { pages, prints } = await drawLetter(kit({ ...written(594), head }, more), browser);
    assert.equal(pages, 2, head);
    return prints.foot.words;
  };
  const plain = "A lamp that nobody has to charge and that burns all night";
  assert.equal(await footOf(plain), `Press release: ${plain}`);
  const cut = await footOf(`${plain} for as long as you ride`);
  assert.equal([...cut].length, 78);
  assert.match(cut, /^Press release: A lamp .*\.\.\.$/);
  // Letters twice as wide: half as many.
  const wide = await footOf("充電のいらない自転車のランプ".repeat(8));
  assert.match(wide, /\.\.\.$/);
  assert.ok([...wide].length <= 56, wide);
  assert.ok([...(await footOf("WWWW MMMM ".repeat(12).trim()))].length < 70);
});

test("the paper is the one asked for, and in Arabic the page stands from the right with its address from the left", chrome, async () => {
  for (const [paper, sides] of [
    ["a4", [595, 842]],
    ["letter", [612, 792]],
  ]) {
    const { pdf } = await drawLetter(kit(written(60), { paper }), browser);
    const [{ width, height }] = pagesOf(pdf);
    assert.ok(Math.abs(width - sides[0]) < 1.5 && Math.abs(height - sides[1]) < 1.5, `${width} x ${height}`);
  }
  const k = { ...lookOf("qandil"), brandName: "" };
  const release = { ...written(1), head: k.press.name, blocks: k.press.texts[0].blocks, text: "" };
  const { pdf, prints } = await drawLetter({ ...k, release }, browser);
  assert.match(prints.html, /<html lang="ar" dir="rtl">/);
  assert.ok(tight(pagesOf(pdf)[0].words).includes(k.press.contacts[0].mail));
});

test("under an embargo the address of the page says from when it holds, on both papers and in both texts", chrome, async () => {
  const { drawSheet } = require(path.join(LIB, "sheet"));
  const { aboutText, releaseText } = require(path.join(LIB, "about"));
  const k = { ...lookOf("tidewell"), brandName: "", page: "https://tidewell.example/presse" };
  const said = async (one) => {
    const papers = await Promise.all([drawSheet(one, browser), drawLetter(one, browser)]);
    return [...papers.map(({ pdf }) => pagesOf(pdf).map(({ words }) => words).join(" ")), aboutText(one), releaseText(one)].map(tight);
  };
  const until = tight(`tidewell.example/presse${k.embargo.opens}`);
  const inText = tight(`tidewell.example/presse (${k.embargo.opens})`);
  const [sheet, letter, about, release] = await said(k);
  assert.ok(sheet.includes(until), sheet);
  assert.ok(letter.includes(until), letter);
  assert.ok(about.includes(inText) && release.includes(inText));
  for (const words of await said({ ...k, embargo: null }))
    assert.ok(words.includes("tidewell.example/presse") && !words.includes(tight(k.embargo.opens)), words);
});

test("an embargo stands on the first line, and the contact is not there twice where the release has it", chrome, async () => {
  const k = { ...lookOf("tidewell"), brandName: "" };
  const { pdf } = await drawLetter(k, browser);
  assert.ok(tight(pagesOf(pdf)[0].words).startsWith(tight(k.embargo.line)));
  const [contact] = lookOf("lanternfish").press.contacts;
  const own = written(20, [{ k: "p", text: `Write to ${contact.mail}` }]);
  const words = pagesOf((await drawLetter(kit(own), browser)).pdf)
    .map((page) => page.words)
    .join(" ");
  assert.equal(tight(words).split(contact.mail).length - 1, 1);
});

test("the line of an Arabic embargo is found in both PDFs, whose words come out in another order, and one that lacks it is told",
  chrome, async () => {
  const { drawSheet } = require(path.join(LIB, "sheet"));
  const { checkPdf } = require(path.join(LIB, "verify"));
  const { placeEmbargo } = require(path.join(LIB, "embargo"));
  const k = { ...lookOf("qandil"), brandName: "" };
  const { blocks, title } = k.press.texts[0];
  const release = { ...written(1), head: title || k.press.name, blocks, text: "" };
  const faultsOf = async (zone, isThere) => {
    const form = { day: "2027-02-01", time: "08:00", zone };
    const { embargo } = placeEmbargo(form, { now: Date.UTC(2026, 11, 24), language: { tag: "ar" }, words: k.words });
    const one = { ...k, release, embargo: isThere ? embargo : null };
    const pdfs = [(await drawSheet(one, browser)).pdf, (await drawLetter(one, browser)).pdf];
    return pdfs.map((pdf) => checkPdf(pdf, { pages: pagesOf(pdf).length, paper: k.paper, words: [], line: embargo.line,
      rtl: true }).faults);
  };
  // Monday has a lam with an alef behind it, Istanbul an alef with a sign under it.
  for (const zone of ["Africa/Cairo", "Europe/Istanbul", "Europe/Berlin", "America/Los_Angeles", "UTC"])
    assert.deepEqual(await faultsOf(zone, true), [[], []], zone);
  assert.deepEqual(await faultsOf("Africa/Cairo", false), [["it lacks the line of the embargo"], ["it lacks the line of the embargo"]]);
});
