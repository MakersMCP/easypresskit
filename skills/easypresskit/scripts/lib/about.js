"use strict";

// The two plain texts of the ZIP. about-these-files.txt says all that the page says, as a
// writer who got the ZIP by mail, or under an embargo, has no page: whose files these are, who
// answers the press, the facts, and of each picture what it shows and who took it. The other
// is the release, to copy from.
//
// They are in the language of the kit, with its own words, and are files of plain lines.

const { plain, linksIn } = require("./inline");
const { creditWords, shortAddress, commaOf, stopOf, colonOf } = require("./markup");
const { dayWords } = require("./days");
const { asOfWords, partWord, say } = require("./words");

// A line of words, and behind it the addresses that a link in it leads to and does not show.
function lineOf(text, k) {
  const shown = plain(text);
  const hidden = linksIn(text).map((to) => to.replace(/^(?:mailto|tel):/, "")).filter((to) => !shown.includes(shortAddress(to)));
  return hidden.length ? `${shown} (${hidden.join(commaOf(k))})` : shown;
}

const blockLines = (k) => (block) => {
  if (block.items) return [block.items.map((item, at) => `${block.k === "ol" ? `${at + 1}.` : "-"} ${lineOf(item, k)}`).join("\n")];
  if (block.k === "quote") return [quoteLines(block)];
  return [lineOf(block.text, k)];
};
const quoteLines = ({ quote, by }) => [`"${plain(quote)}"`, by].filter(Boolean).join("\n");
const blocks = (list, k) => list.flatMap(blockLines(k)).join("\n\n");

// The address of the page, and under an embargo from when it leads somewhere.
const addressOf = ({ page, embargo }) => (page && embargo ? `${page} (${embargo.opens})` : page);

// What a picture shows, and behind it who took it, parted by the language's own signs.
function captioned(k, { caption, credit }) {
  const isEnded = !caption || /[.!?。؟…]$/.test(caption);
  if (!credit) return isEnded || !stopOf(k).trim() ? caption : `${caption}.`;
  return `${caption}${caption && (isEnded ? " " : stopOf(k))}${creditWords(credit, k)}`;
}

const contact = (k) => ({ name, role, mail, phone, when }) =>
  [[name, role].filter(Boolean).join(commaOf(k)), mail, phone, when].filter(Boolean).join("\n");

// The parts in the order a writer asks for them, each [heading, words].
function partsOf(k) {
  const { press, files } = k;
  const heading = (part) => press.heads[part] || partWord(part, k.lang);
  const article = ({ title, to, rest }) => [title, rest, to].filter(Boolean).join("\n");
  const person = ({ name, role, blocks: words }) =>
    [[name, role].filter(Boolean).join(commaOf(k)), blocks(words, k)].filter(Boolean).join("\n");
  const pictures = [...k.pictures, ...k.portraits.map((one) => ({ ...one, caption: one.caption || press.people[one.person].name }))];
  const logo = ({ file, on, caption }) => `${file}\n${caption || say(k.words, on === "dark" ? "onDark" : "onLight")}`;
  // A film is too large for the ZIP: the page has it.
  return [
    [heading("contact"), [...press.contacts.map(contact(k)), blocks(press.contactWords, k)].filter(Boolean).join("\n\n")],
    [heading("facts"), press.facts.map(({ label, value }) => `${label}${colonOf(k)}${lineOf(value, k)}`).join("\n")],
    [heading("terms"), blocks(press.terms, k)],
    [heading("pictures"), pictures.map((one) => `${one.zipName}\n${captioned(k, one)}`).join("\n\n")],
    [heading("logos"), k.logos.map(logo).join("\n\n")],
    [heading("texts"), press.texts.map(({ title, blocks: words }) => [title, blocks(words, k)].filter(Boolean).join("\n\n")).join("\n\n")],
    [heading("people"), press.people.map(person).join("\n\n")],
    [heading("quotes"), press.quotes.map(quoteLines).join("\n\n")],
    [heading("film"), k.film ? [captioned(k, k.film), k.film.link || addressOf(k) || k.film.file].filter(Boolean).join("\n") : ""],
    [heading("coverage"), press.coverage.map(article).join("\n\n")],
    [say(k.words, "release"), files.releasePdf ? [k.release.head, files.releasePdf, files.releaseText].join("\n") : ""],
    [say(k.words, "sheet"), files.sheet],
  ].filter(([, words]) => words);
}

function aboutText(k) {
  const day = asOfWords(k.words, k.lang, dayWords(k.asOf, k.lang));
  const head = [
    k.embargo ? k.embargo.line : "", [k.press.name, plain(k.press.line)].filter(Boolean).join("\n"),
    [`${say(k.words, "kit")}${colonOf(k)}${k.press.name}`, day, addressOf(k)].filter(Boolean).join("\n"),
  ].filter(Boolean);
  const parts = partsOf(k).map(([heading, words]) => `${heading}\n${"=".repeat(Math.min(60, heading.length))}\n\n${words}`);
  return `${[...head, ...parts].join("\n\n\n")}\n`;
}

function releaseText(k) {
  const { release, press } = k;
  const named = press.contacts.some(({ mail }) => mail && release.text.includes(mail));
  const lines = [
    k.embargo ? k.embargo.line : "", ...release.when.map(({ text }) => text), release.head, release.sub, blocks(release.blocks, k),
    ...(named ? [] : press.contacts.map(contact(k))), addressOf(k),
  ];
  return `${lines.filter(Boolean).join("\n\n")}\n`;
}

module.exports = { aboutText, releaseText };
