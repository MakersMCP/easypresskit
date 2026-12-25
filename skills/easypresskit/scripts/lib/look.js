"use strict";

// The press page: one HTML file without a script and without an address outside its folder,
// whose parts stand in the order the arrangement asks for (arrange.js) and whose look is
// presscss.js. What a writer needs first stands first: the name and the sentence, who answers
// the press, everything in one file.
//
// Nothing here is measured, so the sizes of files made after the page stand in it as @@ZIP@@,
// @@SHEET@@ and @@RELEASE@@, which make.js puts in.

const { arrange, isFlat, logoFor, shapeOf } = require("./arrange");
const { cssOf, baseOf } = require("./presscss");
const { ltr, commaOf, stopOf, colonOf, writers, saysName, logoAlt, halves, shortAddress, documentOf } = require("./markup");
const { plain, escapeHtml } = require("./inline");
const { dayWords } = require("./days");
const { grouped, letters, size, wordCount } = require("./text");
const { asOfWords, say, isGeneric } = require("./words");

const ORDER = {
  band: ["facts", "pictures", "film", "terms", "logos", "texts", "people", "quotes", "release", "coverage"],
  side: ["facts", "pictures", "terms", "texts", "people", "quotes", "release", "film", "coverage", "logos"],
  screens: ["facts", "texts", "film", "pictures", "logos", "quotes", "release", "coverage", "people", "terms"],
};

// The pictures of the ZIP have a longer side of 3,000 px at most.
const IN_ZIP = 3000;

const classes = (names) => {
  const all = names.filter(Boolean).join(" ");
  return all ? ` class="${all}"` : "";
};
const sidesOf = ({ w, h }) => `${Math.round(w)} \u00d7 ${Math.round(h)}`;

// ─── the name and the logo ────────────────────────────────────────────────

// The logo of the head, and on white paper another one where that cannot be seen there. The
// heading of the page is its name, in letters or as the logo that says it.
function headLogo(k, name) {
  const [shown, printed] = [logoFor(k.logos, k.theme.ground), logoFor(k.logos, "#ffffff")];
  const image = (logo, on) => {
    const tag = saysName(logo, k) ? "h1" : "p";
    return `<${tag}${classes(["flush", "logo", isFlat(logo) && "flat", on])}><img src="logos/${logo.file}" ` +
      `alt="${escapeHtml(logoAlt(logo, k))}" width="${Math.round(logo.w)}" height="${Math.round(logo.h)}"></${tag}>`;
  };
  if (!shown) return "";
  if (printed === shown) return image(shown, "");
  return `${image(shown, "screen")}${printed ? image(printed, "paper") : name("paper")}`;
}

// ─── the parts ────────────────────────────────────────────────────────────

function factsPart(k, write) {
  const { facts } = k.press;
  if (!facts.length) return "";
  const few = facts.length < 7;
  const rows = (list) => list.map(({ label, value }) => `<tr><th scope="row">${write.text(label)}</th><td>${write.html(value)}</td></tr>`);
  const table = (list) => `<table><tbody>${rows(list).join("")}</tbody></table>`;
  const tables = (few ? [facts] : halves(facts, 26)).map(table).join("");
  const about = `<span>${ltr("PDF, @@SHEET@@")}</span>`;
  const sheet = k.files.sheet ? `<p class="above files">${write.link(k.files.sheet, write.own("sheet"))} ${about}</p>` : "";
  return `<div class="facts"><div${classes(["tables", few && "few"])}>${tables}</div></div>${sheet}`;
}

// How long a text is: its words and letters, and in a language without spaces its letters.
function countOf({ words }, k, write) {
  const number = (count) => (k.rtl ? grouped(count) : new Intl.NumberFormat(k.lang).format(count));
  const long = write.own("letters", { n: number(letters(words)) });
  return ["ja", "zh"].includes(baseOf(k.lang)) ? long : `${write.own("words", { n: number(wordCount(words)) })}${commaOf(k)}${long}`;
}

// One text to take over, its title above it. A title such as "Short" says no more than the
// count does and stands on its line.
function takeOf(one, k, write, { tag = "h3", name = "h-text" } = {}) {
  const count = countOf(one, k, write);
  const small = !one.title || isGeneric(one.title);
  const head = small
    ? `<p class="n">${one.title ? `${write.text(one.title)}${commaOf(k)}` : ""}${count}</p>`
    : `<${tag}${classes([name])}>${write.text(one.title)}</${tag}><p class="n">${count}</p>`;
  return `<div class="take">${head}<div class="all">${write.blocks(one.blocks)}</div></div>`;
}

function peoplePart(k, write) {
  const person = ({ name, role, blocks, portrait }, at) => {
    const picture = k.portraits.find((one) => one.person === at);
    const alt = picture && ((portrait && portrait.caption) || name);
    const face = picture && `<a href="pictures/${picture.file}"><img src="pictures/web/${picture.web[0].file}" width="${picture.w}" ` +
      `height="${picture.h}" alt="${escapeHtml(alt)}" loading="lazy"></a>`;
    const about = picture && `${picture.label}, ${sidesOf(picture)}, ${size(picture.size, k.lang)}`;
    const files = picture && `<p class="files">${write.file(`pictures/${picture.file}`, about)}` +
      `${picture.credit ? `<span>${write.credit(picture.credit)}</span>` : ""}</p>`;
    const words = `<h3 class="h-person name">${write.text(name)}</h3>${role ? `<p class="soft">${write.text(role)}</p>` : ""}`;
    const inside = `${face || ""}<div>${words}${write.blocks(blocks)}${files || ""}</div>`;
    return `<div${classes(["person", picture && "face", picture && `w${picture.w}`])}>${inside}</div>`;
  };
  return k.press.people.length ? `<div class="people">${k.press.people.map(person).join("")}</div>` : "";
}

function logosPart(k, write) {
  const plate = (logo, at) => {
    const { file, png, on, caption, label } = logo;
    const image = `<img src="logos/${file}" alt="${escapeHtml(logoAlt(logo, k))}" width="${Math.round(logo.w)}" ` +
      `height="${Math.round(logo.h)}" loading="lazy">`;
    const files = png
      ? `<a href="logos/${file}">${label}</a>${write.file(`logos/${png.file}`, `PNG, ${sidesOf(png)}`)}`
      : write.file(`logos/${file}`, `${label}, ${sidesOf(logo)}`);
    const words = caption ? write.text(caption) : write.own(on === "dark" ? "onDark" : "onLight");
    return `<figure><div${classes(["swatch", on === "dark" && "d", `s${at}`])}>${image}</div><figcaption>${words}</figcaption>` +
      `<p class="files">${files}</p></figure>`;
  };
  return k.logos.length ? `<div class="plates"><div class="swatches">${k.logos.map(plate).join("")}</div></div>` : "";
}

// The address of a file beside the page, whose own address may name the folder or a file in it.
const addressIn = (page, file) => new URL(file, /(?:\/|\.html?)$/i.test(new URL(page).pathname) ? page : `${page}/`).href;

// The release on the page: its headline, its sentence, its first paragraph and the way to the
// whole of it.
function releasePart(k, write) {
  const { release, files } = k;
  if (!release) return "";
  const first = release.blocks.find((one) => one.k === "p") || release.blocks[0];
  const isCut = release.blocks.length > 1;
  const when = release.when.map(({ text }) => `<p class="tight soft">${write.text(text)}</p>`).join("");
  const sub = release.sub ? `<p><strong>${write.text(release.sub)}</strong></p>` : "";
  const whole = write.link(files.releaseHtml, write.own(isCut ? "whole" : "release"));
  const links = `${whole}${write.file(files.releasePdf, "PDF, @@RELEASE@@")}`;
  // On paper no link leads there, so its address stands in letters.
  const opens = k.embargo ? ` ${escapeHtml(k.embargo.opens)}` : "";
  const address = k.page ? `<p class="paper">${ltr(shortAddress(addressIn(k.page, files.releaseHtml)))}${opens}</p>` : "";
  return `<div class="release">${when}<h3>${write.text(release.head, true)}</h3>${sub}${first ? write.block(first) : ""}` +
    `<p class="above files">${links}</p>${address}</div>`;
}

function filmPart(k, write) {
  const { film, lang } = k;
  if (!film) return "";
  if (film.link) return `<p>${write.link(film.link, write.text(film.caption))}</p>`;
  const words = `${write.text(film.caption)}${film.credit ? `${behind(film.caption, k)}${write.credit(film.credit)}` : ""}`;
  return `<figure class="film"><video controls preload="none" poster="film/${film.poster}" width="${film.w}" height="${film.h}">` +
    `<source src="film/${film.file}" type="${film.mime}"></video><figcaption>${words}</figcaption>` +
    `<p class="files">${write.file(`film/${film.file}`, `${film.label}, ${sidesOf(film)}, ${size(film.size, lang)}`)}</p></figure>`;
}

function coveragePart({ press }, write) {
  const line = ({ title, to, rest }) => {
    const head = to ? write.link(to, write.text(title)) : write.text(title);
    return `<li>${head}${rest ? `<br><span class="soft">${write.text(rest)}</span>` : ""}</li>`;
  };
  return press.coverage.length ? `<ul class="cover">${press.coverage.map(line).join("")}</ul>` : "";
}

// ─── the pictures ─────────────────────────────────────────────────────────

// What stands between a caption and its credit: a stop, where the caption has none of its own.
const behind = (caption, k) => (/[.!?\u3002\u061f\u2026]$/.test(caption) ? " " : stopOf(k));

// How the pictures of a kit are told of: `one` the credit all share, which then stands once
// above them and with the first alone, and `alike` whether all have one kind and size.
function sharedOf(pictures) {
  const credits = new Set(pictures.map(({ credit }) => credit));
  const kinds = new Set(pictures.map((one) => `${one.label}, ${sidesOf(one)}`));
  return { one: credits.size === 1 && pictures.length > 1 ? pictures[0].credit : "", alike: pictures.length > 5 && kinds.size === 1 };
}

function figureOf(picture, k, write, { name, first = false, share, shared }) {
  const { file, web, w, h, label, caption, credit, lost, lostPaper } = picture;
  const sizes = share === 100 ? "100vw"
    : first ? `(max-width: 58rem) 100vw, ${share}vw` : `(max-width: 36rem) ${/\bup\b/.test(name) ? 50 : 100}vw, ${share}vw`;
  const widths = web.map((one) => `pictures/web/${one.file} ${one.w}w`).join(", ");
  const when = first ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"';
  const image = `<img src="pictures/web/${web.at(-1).file}" srcset="${widths}" sizes="${sizes}" width="${w}" height="${h}" ` +
    `alt="${escapeHtml(caption)}" ${when}>`;
  const by = credit && (first || !shared.one) ? `${behind(caption, k)}${write.credit(credit)}` : "";
  const about = `${shared.alike ? label : `${label}, ${sidesOf(picture)}`}, ${size(picture.size, k.lang)}`;
  return `<figure${classes([name, `w${w}`, lost && "lost", lostPaper && "lostp"])}><a href="pictures/${file}">${image}</a>` +
    `<figcaption>${write.text(caption)}${by}</figcaption><p class="files">${write.file(`pictures/${file}`, about)}</p></figure>`;
}

// The rows of all but the first, `part` being how much of the window's width they have.
function rowsPart({ rows, pairs, odd, upright }, k, write, { part, shared }) {
  const line = (row, at) => {
    const isUp = (one) => shapeOf(one) < 0.95 && (pairs || row.pictures.filter((other) => shapeOf(other) < 0.95).length > 1);
    const share = (one) => Math.max(8, Math.round((part * shapeOf(one)) / Math.max(row.sum, row.capped ? 2 : 0.1)));
    const name = (one) => `r${Math.round(shapeOf(one) * 100)}${isUp(one) ? " up" : ""}`;
    const figures = row.pictures.map((one) => figureOf(one, k, write, { name: name(one), share: share(one), shared }));
    return `<div class="row row${at}">${figures.join("")}</div>`;
  };
  return `<div${classes(["pics", pairs && "pairs", odd && "odd", pairs && upright && "tallest"])}>${rows.map(line).join("")}</div>`;
}

// The line above them: the credit they share, and their size where it is one.
function sharedLine({ one, alike }, k, write) {
  if (!one && !alike) return "";
  const [{ label, w, h }] = k.pictures;
  const all = alike ? `${write.own("allOne", { n: k.pictures.length, kind: label })}${commaOf(k)}${ltr(sidesOf({ w, h }))}` : "";
  return `<p class="below soft">${one ? `${write.credit(one)}${alike ? stopOf(k) : ""}` : ""}${all}</p>`;
}

// ─── the contact and the ZIP ──────────────────────────────────────────────

function reachPart(k, write) {
  const { press, files, words, logos, release } = k;
  const pictures = [...k.pictures, ...k.portraits];
  const isLarger = pictures.some(({ w, h }) => Math.max(w, h) > IN_ZIP);
  const inside = [
    files.sheet && say(words, "sheet"), release && say(words, "release"), logos.length && say(words, "logos"),
    pictures.length && say(words, "pics", { n: pictures.length }),
    isLarger && say(words, "upTo", { n: new Intl.NumberFormat(k.rtl ? "en" : k.lang).format(IN_ZIP) }),
  ].filter(Boolean);
  // The count of the pictures stays with its word.
  const names = inside.map((one) => write.text(one.replace(" (", "\u00a0("))).join(commaOf(k));
  const list = names && `<p class="soft inside">${names}</p>`;
  const about = `<span class="soft nb">(${ltr("ZIP, @@ZIP@@")})</span>`;
  const zip = files.zip ? `<p class="zip">${write.link(files.zip, write.own("kit"))} ${about}</p>${list}` : "";
  const more = press.contactWords.length ? `<div class="more">${write.blocks(press.contactWords)}</div>` : "";
  const people = `${press.contacts.map(write.contact).join("")}${more}`;
  const title = people ? `<h2 class="h-small">${write.heading("contact")}</h2>` : "";
  return `<div class="reach" id="contact">${title}${people}${zip}</div>`;
}

// ─── the way through the page ─────────────────────────────────────────────

// The languages a press page is most often there in, by the names it has for them.
const LANGUAGES = {
  english: "en", deutsch: "de", german: "de", türkçe: "tr", turkish: "tr", français: "fr", french: "fr", español: "es", spanish: "es",
  português: "pt", portuguese: "pt", italiano: "it", italian: "it", nederlands: "nl", dutch: "nl", "日本語": "ja", japanese: "ja",
  "العربية": "ar", arabic: "ar",
};
function languageLinks({ press }) {
  return press.languages.map(({ title, to }) => {
    const tag = LANGUAGES[title.toLowerCase()];
    return `<li><a href="${escapeHtml(to)}"${tag ? ` lang="${tag}" hreflang="${tag}"` : ""}>${escapeHtml(title)}</a></li>`;
  });
}
const listed = (name, items) => (items.length ? `<nav${classes([name])}><ul>${items.join("")}</ul></nav>` : "");

// ─── all of it ────────────────────────────────────────────────────────────

// The parts that have something in them, by name, and their order. The terms stand under the
// pictures they are for, but in screens, and at the end where there are none.
function partsOf(k, write, { layout, hero, rows, ...arranged }) {
  const isWall = layout === "screens";
  const shared = sharedOf(k.pictures);
  const terms = write.blocks(k.press.terms);
  const under = terms && !isWall && rows.length > 0;
  const beside = under ? `<div class="terms" id="terms"><h3 class="h-small">${write.heading("terms")}</h3>${terms}</div>` : "";
  const wall = rows.length ? rowsPart({ rows, ...arranged }, k, write, { part: isWall ? 92 : 56, shared }) : "";
  const grid = wall && `${sharedLine(shared, k, write)}${wall}`;
  const have = {
    facts: factsPart(k, write), pictures: grid && `${grid}${beside}`, logos: logosPart(k, write),
    texts: k.press.texts.map((one) => takeOf(one, k, write)).join(""), people: peoplePart(k, write),
    quotes: k.press.quotes.map(write.quote).join(""), release: releasePart(k, write), film: filmPart(k, write),
    coverage: coveragePart(k, write), terms: under ? "" : terms,
  };
  const order = ORDER[layout].filter((name) => have[name]);
  if (have.terms && !isWall) order.push(...order.splice(order.indexOf("terms"), 1));
  return { have, order, shared, isFirst: hero };
}

// The parts of a page of screens: the facts beside the texts where the two are of one height,
// then the wall, then people and terms side by side.
function wallOf(k, write, { have, order }, { section, title }) {
  const beside = have.facts && have.texts && k.press.facts.length <= 16;
  const left = order.filter((name) => !(beside && ["facts", "texts"].includes(name)) && !["people", "terms"].includes(name));
  const { texts } = k.press;
  const alone = texts.some((one) => one.title && !isGeneric(one.title));
  const named = () => texts.map((one) => takeOf(one, k, write, { tag: "h2", name: "" })).join("");
  const words = alone ? named() : `<h2>${title("texts")}</h2>${have.texts}`;
  const both = `<div class="two"><section id="facts"><h2>${title("facts")}</h2>${have.facts}</section>` +
    `<section id="texts">${words}</section></div>`;
  const endOf = (name) => `<div id="${name}"><h2>${title(name)}</h2>${have[name]}</div>`;
  const ends = ["people", "terms"].filter((name) => have[name]).map(endOf);
  return `${beside ? both : ""}${left.map(section).join("\n")}${ends.length ? `<section class="end">${ends.join("")}</section>` : ""}`;
}

// index.html of the page `k` (contract 7).
function pageOf(k) {
  const write = writers(k);
  const arranged = arrange(k.pictures);
  const { layout } = arranged;
  const parts = partsOf(k, write, arranged);
  const title = (name) => (name === "release" ? write.own("release") : write.heading(name));
  const section = (name) => `<section id="${name}"><h2>${title(name)}</h2><div>${parts.have[name]}</div></section>`;
  const links = parts.order.filter((name) => name !== "terms").map((name) => `<li><a href="#${name}">${title(name)}</a></li>`);
  const tongues = languageLinks(k);
  const nav = links.length + tongues.length > 1 ? listed("", [...links, ...(layout === "side" ? [] : tongues)]) : "";

  const logo = logoFor(k.logos, k.theme.ground);
  const named = saysName(logo, k);
  const nameAs = (style) => (on) => `<h1${classes(["name", style, "flush", on])}>${write.text(k.press.name)}</h1>`;
  const image = headLogo(k, layout === "band" && !named ? () => "" : nameAs("h-word"));
  const lead = write.text(plain(k.press.line), true);
  const day = write.text(asOfWords(k.words, k.lang, dayWords(k.asOf, k.lang)));
  const whose = named ? `${write.text(k.press.name)}${colonOf(k)}` : "";
  const stamp = `<p class="soft stamp">${whose}${write.own("kit")}${stopOf(k)}<span class="nb">${day}</span></p>`;
  const reach = reachPart(k, write);
  const first = (name, share) =>
    (arranged.hero ? figureOf(k.pictures[0], k, write, { name, first: true, share, shared: parts.shared }) : "");
  const all = () => parts.order.map(section).join("\n");
  const said = `<p class="said">${lead}</p>`;
  const large = named ? said : `<h1>${write.text(k.press.name)}</h1><p class="lead">${lead}</p>`;

  const mains = {
    band: () => `<header class="top">${image || "<span></span>"}${nav}</header><main><div class="hero"><div>` +
      `${large}${stamp}</div>${reach}</div>` +
      `${first("wide", 100)}${all()}</main>`,
    side: () => `<header class="top">${listed("tongues", tongues)}${image}${named ? "" : nameAs("h-word side-name")("")}${stamp}</header>` +
      `<main>${said}<aside>${reach}${nav}</aside><div class="rest">${first("first", 60)}${all()}</div></main>`,
    screens: () => `<header class="top">${image || nameAs("h-word")("")}${nav}</header><main><div class="two open"><div>` +
      `${image && !named ? nameAs("h-word")("") : ""}<p class="lead">${lead}</p>${stamp}</div>${reach}</div>${first("key", 100)}` +
      `${wallOf(k, write, parts, { section, title })}</main>`,
  };
  const main = `<div class="wrap">${mains[layout]()}</div>`;
  return documentOf(k, { title: `${k.press.name}: ${say(k.words, "kit")}`, main, about: plain(k.press.line) });
}

module.exports = { pageOf, cssOf };
