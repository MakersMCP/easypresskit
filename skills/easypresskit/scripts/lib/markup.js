"use strict";

// The pieces of HTML that the page, the release's page and the two PDFs share: how a contact,
// a quote, a credit and a line of the kit's own words are written, in every language and in
// both directions. Every word of the user's goes through inline.js on its way in.

const { baseOf, isFlat } = require("./presscss");
const { html, plain, words: written, escapeHtml } = require("./inline");
const { clusters, isFromTheRight, oneLine } = require("./text");
const { say, creditOf, partWord, saysOnlyLogo, isLogoOf } = require("./words");

// The signs around a quote, by language.
const QUOTES = {
  de: ["\u201e", "\u201c"], ja: ["\u300c", "\u300d"], fr: ["\u00ab\u00a0", "\u00a0\u00bb"],
  ar: ["\u00ab", "\u00bb"], fa: ["\u00ab", "\u00bb"], es: ["\u00ab", "\u00bb"], it: ["\u00ab", "\u00bb"],
};

// What stands between the things of a list, between two sentences of the kit's own, and between
// a name and what is said of it.
const commaOf = (k) => (k.rtl ? "\u060c " : baseOf(k.lang) === "ja" ? "\u3001" : ", ");
const stopOf = (k) => (["ja", "zh"].includes(baseOf(k.lang)) ? "\u3000" : ". ");
const colonOf = (k) => ({ fr: "\u00a0: ", ja: "\uff1a", zh: "\uff1a" })[baseOf(k.lang)] || ": ";

// Something that runs from the left wherever it stands: an address, a number with its unit.
const ltr = (text) => `<bdi dir="ltr">${escapeHtml(text)}</bdi>`;

// The credit as it stands beside a picture: with the word it was given with, "Photo: ...",
// else with the page's own.
const creditWords = (credit, k) =>
  (creditOf(credit).word || /^[^:]{3,20}:\s/.test(credit) ? credit : `${say(k.words, "credit")}${colonOf(k)}${credit}`);

const bare = (text) => oneLine(text).toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "");

// What press.md says of a logo, whether it stands under it or not.
const wordsOf = ({ said, caption }) => said || caption || "";

// Whether the logo in the head says the name of the kit, so that the name need not stand large
// beside it: a wide one whose caption is this name, with no more than words for a logo. The logo
// of a firm on the page of its product is not this name, and of one that nothing is said of
// nobody knows.
function saysName(logo, k) {
  return Boolean(logo) && isFlat(logo) && (isLogoOf(k.press.name, wordsOf(logo)) || isNameGuessed(logo, k));
}
// Whether that is taken from the brand folder alone, being of a site of this name (`brandName`,
// "" where none was given): it is told, as nothing here reads what a drawing says. A caption that
// says what the logo shows, "The fish alone", ends it.
function isNameGuessed(logo, { press, brandName }) {
  const name = bare(press.name);
  if (!logo || !isFlat(logo) || !name || isLogoOf(press.name, wordsOf(logo))) return false;
  return bare(brandName || "") === name && saysOnlyLogo(wordsOf(logo));
}
// The words for a logo that cannot be seen: the name where it says that, else its own caption.
const logoAlt = (logo, k) => (saysName(logo, k) || !plain(wordsOf(logo)) ? k.press.name : plain(wordsOf(logo)));

// The writers of one kit: each gives HTML.
function writers(k) {
  const { words, rtl } = k;
  const text = (value, loose = false) => written(String(value), { rtl, loose });
  const own = (key, values) => text(say(words, key, values));
  // The heading of a part, in the words of press.md, or in the language's own where it has none.
  const heading = (part) => text(k.press.heads[part] || partWord(part, k.lang));
  const link = (to, inside) => `<a href="${escapeHtml(to)}">${inside}</a>`;

  function block(one) {
    if (one.items) return `<${one.k}>${one.items.map((item) => `<li>${html(item, { rtl })}</li>`).join("")}</${one.k}>`;
    if (one.k === "h") return `<h4>${text(one.text)}</h4>`;
    return one.k === "quote" ? quote(one) : `<p>${html(one.text, { rtl })}</p>`;
  }
  function quote({ quote: said, by }) {
    const [open, close] = QUOTES[baseOf(k.lang)] || ["\u201c", "\u201d"];
    return `<blockquote><p>${open}${text(plain(said), true)}${close}</p>${by ? `<p class="by soft">${text(by)}</p>` : ""}</blockquote>`;
  }
  const blocks = (list) => list.map(block).join("\n");

  // A mail address stands between the two marks that keep Cloudflare from hiding it behind a
  // script, as this page has none.
  const mail = (address) =>
    `<!--email_off--><a href="mailto:${escapeHtml(address)}">${ltr(address)}</a><!--/email_off-->`;
  const phone = (contact) => (contact.tel ? `<a href="tel:${escapeHtml(contact.tel)}">${ltr(contact.phone)}</a>` : ltr(contact.phone));
  // The lines of a contact, each with its class, those that are given.
  const contactLines = (contact) => [
    [contact.name && text(contact.name), "name"], [contact.role && text(contact.role), "soft"], [contact.mail && mail(contact.mail), ""],
    [contact.phone && phone(contact), ""], [contact.when && text(contact.when), "soft"],
  ].filter(([inside]) => inside);
  const contact = (one) =>
    `<div class="contact">${contactLines(one).map(([inside, name]) => `<p${name ? ` class="${name}"` : ""}>${inside}</p>`).join("")}</div>`;

  // A file to take: what it is and how large, as "JPEG, 2700 × 1600, 3.4 MB".
  const file = (to, about) => link(to, ltr(about));
  // In a page written from the right a credit with no letter of its writing, "Photo: Can Yılmaz,
  // Studio Nord", is one piece: a name after its comma would else stand before the word. The word
  // can be the kit's own, as it has none in Hebrew.
  const credit = (one) => {
    const line = creditWords(one, k);
    return rtl && !isFromTheRight(line) ? `<bdi dir="ltr">${written(line)}</bdi>` : text(line);
  };
  return { text, own, heading, link, block, blocks, quote, contact, contactLines, file, credit, html: (value) => html(value, { rtl }) };
}

// Whether the contact stands in a text already, by its mail address or its telephone.
function namesContact({ press, release }) {
  const digits = (text) => text.replace(/\D/g, "");
  const holds = ({ mail, phone }) =>
    (mail && release.text.includes(mail)) || (digits(phone) && digits(release.text).includes(digits(phone)));
  return press.contacts.some(holds);
}

// Facts in two columns of about one height, in their order: each is as many lines high as its
// value needs, `per` letters being in one.
function halves(facts, per) {
  const lines = facts.map(({ label, value }) => {
    const [long, short] = [clusters(plain(value)).length / per, clusters(label).length / 16];
    return Math.max(Math.ceil(long), Math.ceil(short)) + 0.6;
  });
  const all = lines.reduce((total, one) => total + one, 0);
  let at = 0;
  for (let high = 0; at < facts.length && high + lines[at] / 2 < all / 2; at++) high += lines[at];
  return [facts.slice(0, at), facts.slice(at)].filter((half) => half.length);
}

// An address as a reader types it: without https:// and the last slash.
const shortAddress = (address) => address.replace(/^https?:\/\//, "").replace(/\/$/, "");

const POLICY =
  "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'";

// A whole page of the kit. While an embargo runs it says so at its very top and asks not to be
// listed by search engines.
function documentOf(k, { title, main, about = "" }) {
  const { embargo } = k;
  return [
    "<!doctype html>", `<html lang="${escapeHtml(k.lang)}"${k.rtl ? ' dir="rtl"' : ""}>`, "<head>", '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    ...(embargo ? ['<meta name="robots" content="noindex">'] : []), `<title>${escapeHtml(title)}</title>`,
    ...(about ? [`<meta name="description" content="${escapeHtml(about)}">`] : []), '<link rel="stylesheet" href="press.css">', "</head>",
    "<body>", ...(embargo ? [`<p class="embargo">${escapeHtml(embargo.line)}</p>`] : []), main, "</body>", "</html>", "",
  ].join("\n");
}

module.exports = { ltr, commaOf, stopOf, colonOf, writers, saysName, isNameGuessed, logoAlt, namesContact, halves, shortAddress,
  creditWords, documentOf };
