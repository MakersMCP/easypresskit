"use strict";

// What rules find in the words of a press page: mail addresses, a price, a day of release,
// who made the pictures, and the links that may hold more. A rule errs, most of all in
// other languages, so what one finds is quoted for somebody to look at, and what none
// finds is "not found by our rules" and never "missing".
//
// Each rule walks out from its sign, the "@", a currency, a word, over so many letters and
// no more. As patterns over a whole line four of them held one word of 100,000 letters for
// 10 to 20 s. What a pattern is still used for here is bounded or goes forward alone.

const { days, toCome } = require("./days");
const { CURRENCY_WORDS } = require("./quantity");
const { oneLine } = require("./text");
const { keysOut, loginsOf, loginsOut } = require("./keys");
const { readPage } = require("./readpage");
const { LANGUAGES, WORDS } = require("./words");

const QUOTE_MOST = 200;
// How far from its word the money or the day is looked for.
const NEAR_MONEY = 150;
const NEAR_DAY = 50;
// A line shorter than this can be a label whose value stands on the next.
const LABEL_MOST = 40;
// and nothing but this stands behind its word: "Prices (EU):".
const LABEL_END = /^\p{L}{0,3} ?(?:\([^()]{0,30}\))? ?[:：]?$/u;
// How many places of one rule are looked at closely on a page.
const LOOKED_AT = 2000;
// How much of a page the days are looked for in.
const DAYS_IN = 1_000_000;

// ─── mail addresses ───────────────────────────────────────────────────────

const LOCAL = /[a-z0-9._%+-]/i;
const DOMAIN = /[a-z0-9.-]/i;
// "logo@2x.png" is a file.
const PICTURE_END = /^(?:png|jpe?g|gif|svg|webp|avif|css|js)$/i;

// Where the letters `kind` takes end, going from `at` by `way`, `most` of them.
function walk(text, at, way, kind, most) {
  let steps = 0;
  while (steps < most && at >= 0 && at < text.length && kind.test(text[at])) {
    at += way;
    steps++;
  }
  return at;
}

const isDomain = (labels) =>
  labels.length > 1 &&
  labels.every((label) => label && label.length < 64 && !label.startsWith("-") && !label.endsWith("-")) &&
  /^[a-z]{2,24}$/i.test(labels.at(-1)) &&
  !PICTURE_END.test(labels.at(-1));

// The mail addresses in a text, each once, as written: from each "@", 64 letters before it
// and 254 behind, which are the most an address has.
function mailsIn(text) {
  const found = new Map();
  for (let at = text.indexOf("@"); at >= 0; at = text.indexOf("@", at + 1)) {
    const from = walk(text, at - 1, -1, LOCAL, 65) + 1;
    const local = text.slice(from, at).replace(/^[.%+-]{1,65}/, "");
    // More letters than an address has, or a name on Mastodon, "@ada@example.social".
    if (!local || at - from > 64 || local.endsWith(".") || text[from - 1] === "@") continue;
    const end = walk(text, at + 1, 1, DOMAIN, 255);
    if (end - at > 255 || text[end] === "@") continue;
    const domain = text.slice(at + 1, end).replace(/[.-]{1,3}$/, "");
    if (!isDomain(domain.split("."))) continue;
    const mail = `${local}@${domain}`;
    if (!found.has(mail.toLowerCase())) found.set(mail.toLowerCase(), mail);
  }
  return [...found.values()];
}

// The address a link that writes a mail names.
function mailsOf(link) {
  const raw = link.raw.trim();
  if (!/^mailto:/i.test(raw)) return [];
  const to = raw.slice(7, 600).split("?")[0];
  try {
    return mailsIn(decodeURIComponent(to));
  } catch {
    return mailsIn(to);
  }
}

// Those for the press before those for customers, else as they stand on the page.
const forPress = (mail) => {
  const local = mail.slice(0, mail.lastIndexOf("@")).toLowerCase();
  return /press|media|medien|medya|basin|prensa|stampa/.test(local) || /(?:^|[._+-])(?:pr|pers)(?:$|[._+-])/.test(local);
};
function mailsOn(page) {
  const all = new Map();
  for (const mail of [...page.links.flatMap(mailsOf), ...mailsIn(page.lines.join("\n"))])
    if (!all.has(mail.toLowerCase())) all.set(mail.toLowerCase(), mail);
  const mails = [...all.values()];
  return [...mails.filter(forPress), ...mails.filter((mail) => !forPress(mail))];
}

// Whether a mail address stands on a page outside its forms for a password: the one that a page
// before a login names in there is for whoever has forgotten it.
function hasOwnMail(page) {
  const isOutside = (at) => !page.forms.some(([from, to]) => at >= from && at < to);
  const links = page.links.filter(({ after }) => isOutside(after));
  return mailsOn({ links, lines: page.lines.filter((_, at) => isOutside(at)) }).length > 0;
}

// An address written out against programs, "press (at) example (dot) com": with a sign for
// the at and one for the dot, or a real dot behind an at in brackets. " at " alone is a
// word of any sentence: "and at home. Since".
const AT_WORD = "(?:at|ät|arobase|chiocciola|arroba)";
const DOT_WORD = "(?:dot|punkt|punto|point|ponto|nokta)";
const AT = new RegExp(`[[({] ?${AT_WORD} ?[\\])}]| at `, "gi");
const DOTTED = new RegExp(` ?[[({] ?${DOT_WORD} ?[\\])}] ?| dot `, "iy");
const LOCAL_WORD = /[\w.+-]/;
const DOMAIN_WORD = /[\w-]/;
function speltIn(line) {
  AT.lastIndex = 0;
  for (let sign = AT.exec(line); sign; sign = AT.exec(line)) {
    const bracketed = sign[0] !== sign[0].trim() ? false : true;
    const before = bracketed && line[sign.index - 1] === " " ? sign.index - 2 : sign.index - 1;
    const from = walk(line, before, -1, LOCAL_WORD, 65) + 1;
    const end = speltDomain(line, sign.index + sign[0].length, bracketed);
    if (from <= before && before - from < 64 && end) return line.slice(from, end);
    // The space behind one " at " is the one before the next.
    AT.lastIndex = sign.index + sign[0].length - 1;
  }
  return "";
}
// "We met at the dot of nine."
const ARTICLE = /^(?:the|an?|this|that|its|our|each)$/i;
// Where a domain in words ends, or 0.
function speltDomain(line, from, bracketed) {
  let at = bracketed && line[from] === " " ? from + 1 : from;
  for (let dots = 0; dots <= 4; dots++) {
    const start = at;
    at = walk(line, at, 1, DOMAIN_WORD, 64);
    if (at === start || at - start > 63 || (!bracketed && ARTICLE.test(line.slice(start, at)))) return 0;
    DOTTED.lastIndex = at;
    const dot = DOTTED.exec(line);
    if (dot) at += dot[0].length;
    else if (bracketed && line[at] === "." && DOMAIN_WORD.test(line[at + 1] || "")) at++;
    else return dots && /^[a-z]{2,24}$/i.test(line.slice(start, at)) ? at : 0;
  }
  return 0;
}

// ─── the words ────────────────────────────────────────────────────────────

const START = "(?<![\\p{L}\\p{N}])";
const END = "(?!\\p{L})";

const PRICE_WORDS =
  `${START}(?:pric(?:e|ing)|(?:verkaufs|laden)?preis|kostet|costs?${END}|fiyat|prix|coûte|precio|cuesta|preço|custa${END}` +
  `|prezzo|costa${END}|prijs|kost${END})|価格|السعر`;
const PRICE = new RegExp(PRICE_WORDS, "giu");
// What a price of nothing is called, right behind the word for it.
const NOTHING = "(?:free|kostenlos|gratis|ücretsiz|gratuit|grátis|無料)";
const FREE = new RegExp(`^\\p{L}{0,3} ?[:：]? ?${NOTHING}(?!\\p{L})`, "iu");
const FREE_AT_ALL = new RegExp(NOTHING, "iu");
// Money: a sign before its number, a sign or a word behind it, "89,- €" among them.
const MONEY = new RegExp(
  "[€$£₺¥] ?\\d" +
    `|(?<=\\d(?:[.,][-\\u2013\\u2014]{1,2})? ?)(?:[€$£₺¥]|(?:${CURRENCY_WORDS.join("|")})${END})` +
    `|${START}(?:USD|EUR|GBP|TRY|CHF|JPY) ?:? ?[€$£₺¥]?\\d`,
  "giu",
);

// These are weights or books as well: "12 pounds". They are money where the amount is what the word
// for a price is about, with a few words between and none of a weight: "Price: about 12 pounds".
const CAN_BE_OTHER = /^(?:pounds?|pfund|livres)$/i;
const OF_WEIGHT = "(?:wiegt|gewicht|weigh|weight|heavy|schwer|pèse|poids|lighter|lost|lose)";
const AMOUNT = "[\\p{L}\\p{Sc}~(]{0,4}\\d[\\d.,\\u2013-]{0,14}";
const BETWEEN = `(?:(?!${OF_WEIGHT})[^\\s!?:;]{0,24}[^\\s.!?:;] ){0,4}`;
const ABOUT_IT = new RegExp(`(?:${PRICE_WORDS})\\p{L}{0,3}(?: ?[:：/])? ?${BETWEEN}${AMOUNT} ?$`, "iu");
const WAS_IT = new RegExp(`^ (?:(?:is|was|as|ist|est) )?(?:(?:the|its|our|der|le) )?(?:${PRICE_WORDS})`, "iu");
const isMoney = (line, { 0: word, index }) =>
  !CAN_BE_OTHER.test(word) ||
  ABOUT_IT.test(line.slice(Math.max(0, index - NEAR_MONEY), index)) ||
  WAS_IT.test(line.slice(index + word.length, index + word.length + 40));

// "Costa" is the coast in Spanish and a name: the Italian verb has its amount right behind it, and
// begins small but for the first word of a sentence.
const COSTA_OF_MONEY = new RegExp(
  `^ (?:\\p{L}{2,9} ){0,2}(?:[€$£] ?\\d|\\d[\\d.,]{0,14} ?(?:[€$£]|(?:${CURRENCY_WORDS.join("|")})${END}))`,
  "iu",
);
function isPriceWord(line, { 0: word, index }) {
  if (!/^costa$/i.test(word)) return true;
  if (word !== "costa" && !/(?:^|[.!?:/]) ?$/.test(line.slice(Math.max(0, index - 3), index))) return false;
  return COSTA_OF_MONEY.test(line.slice(index + word.length, index + word.length + 60));
}

// A row of a list of prices: "USD: 10.99".
const PRICE_ROW = /^(?:USD|EUR|GBP|CAD|AUD|JPY|CHF|TRY) ?[:：] ?\d/;

// The price on a line: a word for it and money at most so many letters from it, on either
// side. Both lists go forward together, so a line with a thousand of each is one walk.
function priceOn(line) {
  if (PRICE_ROW.test(line)) return { from: 0, to: line.length, word: 0 };
  // No money without a number, and most lines of a page have none.
  const money = /\d/.test(line) ? [...line.matchAll(MONEY)].filter((one) => isMoney(line, one)).map((one) => one.index) : [];
  const free = FREE_AT_ALL.test(line);
  if (!money.length && !free) return null;
  let next = 0;
  for (const word of line.matchAll(PRICE)) {
    if (!isPriceWord(line, word)) continue;
    const end = word.index + word[0].length;
    if (free && FREE.test(line.slice(end, end + 30))) return { from: word.index, to: end + 30, word: end };
    while (next < money.length && money[next] < word.index - NEAR_MONEY) next++;
    if (next < money.length && money[next] <= end + NEAR_MONEY)
      return { from: Math.min(word.index, money[next]), to: Math.max(end, money[next]) + 12, word: end };
  }
  return null;
}

const RELEASE = new RegExp(
  `${START}(?:release(?:d| date)?|launch(?:ed| date)?|out (?:on|now)|coming (?:out )?(?:in|on)|on sale|available (?:from|since)` +
    "|erschienen|erscheint|erscheinungsdatum|veröffentlicht|veröffentlichung(?:sdatum)?|verkaufsstart|erhältlich ab" +
    "|çıkış(?: tarihi)?|satışa|yayın tarihi|piyasaya" +
    "|a la venta|à venda|in vendita|te koop|en vente|sortie?s?|date de sortie" +
    "|lancée?|disponible (?:depuis|dès|desde)|lanzamiento|lanzad[oa]" +
    "|uscit[ao]|lanciat[oa]|disponibile dal|lançamento|lançad[oa]|verschenen|uitgebracht|verkrijgbaar vanaf)" +
    `${END}|発売日|リリース日|بدء البيع`,
  "giu",
);
// "Press release, 12 May 2026" is the day of a text.
const OF_PRESS = /(?:press|news|media)[ -]$/i;
const YEAR = /(?<!\d)(?:19[5-9]\d|20[0-4]\d)(?!\d)/;

const PICTURES =
  "(?:photo(?:s|graphs?|graphy|graphies)?|pictures?|images?|foto(?:s|grafie|grafia|graf|ğraf|ğraflar)?|bild(?:er)?|görsel(?:ler)?" +
  "|imagen|imágenes|imagem|imagens|immagin[ei]|beeld)";
// Words that speak of nothing but who made a picture, and those that need a colon and a name.
const OF_PICTURES = `(?:(?:(?:d[ae]s?|de las?|delle) )?${PICTURES}|photographiques?|fotogr[áa]ficos?|fotografic[io])`;
const CREDIT =
  `(?:${PICTURES}[- ]?(?:credits?|nachweise?|quellen?|rechte|verantwoording)|cr[ée]dit(?:[io]s?|s)?(?: ${OF_PICTURES})?` +
  "|(?:fotoğraf|görsel) kaynağı)";
const CREDITS = new RegExp(
  `${START}(?:${CREDIT}|courtesy(?: of)?) ?[:：©]|${START}photo(?:s|graphs?|graphy)? by (?=\\S)|© ?(?:photo|foto)` +
    "|(?:写真|画像)提供[:：]?|撮影[:：]|(?:写真|画像|フォト)クレジット[:：]|(?:(?:مصدر|حقوق) (?:الصورة|الصور)|تصوير) ?[:：]",
  "giu",
);
// Behind a stop, a comma or the size of a file, "JPEG, 1.2 MB Photo: Ada Lind", as this kit's own
// pages have it, and with the word they have for it in Japanese and in Arabic.
const OWN = LANGUAGES.map((language) => WORDS[language].credit).join("|");
const PICTURES_BY = new RegExp(
  `(?:^|[.;,(|/\\u3002\\u060c] ?|\\d ?[KMG](?:B|o) )(?:${PICTURES}|${OWN})(?: by| von| par| de)? ?[:：©]|(?:写真|画像|الصورة|صورة) ?[:：]`,
  "giu",
);
// A heading that is nothing but the word for a picture's credit.
const CREDITS_ALONE = new RegExp(`^(?:(?!crédits?$|credits?$)${CREDIT}|courtesy)$`, "iu");

// A day or a year at most so many letters behind a word for a release, or a year right
// before it, "November 2006 - Released".
const YEAR_BEFORE = /(?<!\d)(?:19[5-9]\d|20[0-4]\d) ?[:\u2013\u2014-]{1,2} ?$/;
function releaseOn(line, tries) {
  if (!/\d/.test(line)) return null;
  for (const word of line.matchAll(RELEASE)) {
    const end = word.index + word[0].length;
    const before = line.slice(Math.max(0, word.index - 9), word.index);
    if (OF_PRESS.test(before)) continue;
    if (YEAR_BEFORE.test(before)) return { from: word.index - before.length, to: end, word: end };
    const behind = line.slice(end, end + NEAR_DAY);
    if (!/\d/.test(behind) || tries.left-- <= 0) continue;
    if (YEAR.test(behind) || days(behind).length) return { from: word.index, to: end + behind.length, word: end };
  }
  return null;
}

// A dot of a list and a year may stand before the name, "Photo credits: • 2024 Ada Lind".
const NAME = /^[ :：©@"'•·]{0,4}(?:(?:19|20)\d\d[ ,:]{1,2})?\p{L}[\p{L}\p{M}.'-]/u;
const NAME_IN_CAPITALS = /^[ @"']{0,3}(?:\p{Lu}|\p{Lo})[\p{L}\p{M}.'-]/u;
// What each of these has: a colon, the sign, a "by", or a word that stands alone. Most lines of a
// page have none of it.
const MAY_CREDIT = /[:：©提]|by|cr[eé]dit|courtesy|nachweis|quelle|rechte|verantwoording|kaynağı/iu;
// Somebody's name begins behind it, so "Photos: 12" is none; in capitals behind a word for
// pictures alone, as "Photos: write to us" is none either.
function creditOn(line) {
  if (!MAY_CREDIT.test(line)) return null;
  for (const [words, name] of [[CREDITS, NAME], [PICTURES_BY, NAME_IN_CAPITALS]])
    for (const word of line.matchAll(words)) {
      const end = word.index + word[0].length;
      if (name.test(line.slice(end, end + 16))) return { from: word.index, to: end + 40, word: end };
    }
  return CREDITS_ALONE.test(line) ? { from: 0, to: line.length, alone: true } : null;
}

// ─── the first line a rule holds on ───────────────────────────────────────

// So much of a line around what was found that a person can judge it.
function around(line, { from, to }) {
  if (line.length <= QUOTE_MOST) return line;
  const most = QUOTE_MOST - 6; // three points on either side
  const start = Math.max(0, Math.min(Math.max(from - 60, to - most), from, line.length - most));
  return `${start ? "..." : ""}${line.slice(start, start + most)}${start + most < line.length ? "..." : ""}`;
}

// The quote of the first line `rule` holds on, or "". A short line that ends with the
// rule's word is read with the next one too, as "Release date" and its day stand in two
// boxes of a table.
function firstOn(lines, rule) {
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at];
    const found = rule(line);
    if (found && !found.alone) return around(line, found);
    const next = lines[at + 1];
    if (line.length >= LABEL_MOST || !next) continue;
    const both = `${line} / ${next.slice(0, QUOTE_MOST - LABEL_MOST - 3)}`;
    if (found) return both;
    const across = rule(both);
    if (across && across.from < line.length && LABEL_END.test(line.slice(across.word))) return both;
  }
  return "";
}

const withoutMark = (line) => line.replace(/^(?:#{1,6}|-) /, "");

// What the rules find on a page:
//
//   byRules    [{ what: "price", quote }], each what at most once
//   notFound   those of price, mail, day of release and credits that none was found for
//   mails      the mail addresses that stand there without a script, those for the press first
//   days       the days on it still to come, ["2027-03-03"], in their order, for whoever
//              has only one reading; the first 1,000,000 letters are looked at
function judgeWords(page, { now }) {
  // No quote has what may be a key in an address, and no rule reads in there.
  const lines = page.lines.map((line) => keysOut(withoutMark(line)));
  const mails = mailsOn(page);
  const spelt = mails.length ? "" : firstOf(lines, speltIn);
  const tries = { left: LOOKED_AT };
  const quotes = [
    ["price", firstOn(lines, priceOn)],
    ["mail, spelt out", spelt],
    ["day of release", firstOn(lines, (line) => releaseOn(line, tries))],
    ["credits", firstOn(lines, creditOn)],
  ];
  const byRules = quotes.filter(([, quote]) => quote).map(([what, quote]) => ({ what, quote: oneLine(quote) }));
  const has = (what) => byRules.some((one) => one.what === what);
  const missing = {
    price: !has("price"),
    mail: !mails.length && !spelt && !page.cf,
    "day of release": !has("day of release"),
    credits: !has("credits"),
  };
  const today = new Date(now).toISOString().slice(0, 10);
  const isLater = (day) => day.iso.length === 1 && day.iso[0] !== today && toCome(day, today);
  const text = lines.join("\n").slice(0, DAYS_IN);
  const later = /\p{Nd}/u.test(text) ? days(text).filter(isLater) : [];
  return {
    byRules,
    notFound: Object.keys(missing).filter((what) => missing[what]),
    mails,
    days: [...new Set(later.map((day) => day.iso[0]))].sort().slice(0, 50),
  };
}
function firstOf(lines, rule) {
  for (const line of lines) {
    const found = rule(line);
    if (found) return found;
  }
  return "";
}

// ─── links ────────────────────────────────────────────────────────────────

const withoutHash = (address) => address.split("#")[0];
const lastOf = (pathname) => pathname.split("/").filter(Boolean).pop() || "";
const isWeb = (address) => /^https?:\/\//.test(address);
// A site's first page, one of a language among them, as "/en-us/".
const isRoot = (url) => /^\/(?:[a-z]{2}(?:[-_][a-z]{2,4})?\/?)?$/i.test(url.pathname) && !url.search;

const MORE = new RegExp(
  `${START}(?:logos?(?:type|types|pakket|lar\\p{L}{0,4})?|logotipos?` +
    "|(?:media|press|brand|marken)[- ]?(?:kits?|packs?|mappe)|presse(?:mappe|kit)|brand(?:ing)?" +
    "|(?:basın|medya) (?:kiti|paketi)|marka (?:kiti|kılavuzu)|(?:kit|dossier) (?:de )?(?:presse|prensa|imprensa|média|medios)" +
    `|cartella stampa|kit stampa|perskit|persmap)${END}|プレスキット|ロゴ|ブランドガイド|メディアキット`,
  "iu",
);

// Where people lay files for others to take: a link there may hold the whole kit, and on
// many a page it is a picture without a word.
const STORES = new RegExp(
  "(?:^|\\.)(?:drive\\.google\\.com|dropbox\\.com|box\\.com|1drv\\.ms|sharepoint\\.com|wetransfer\\.com|we\\.tl|brandfolder\\.com)$",
);

// A path that says it by itself, as of a link called "All we have".
const MORE_PATH = /\/(?:logos?|brand-?(?:assets|kit)|media-?kit|press-?kit)\/?$/i;

// The links whose own words, five at most, or whose path speak of a logo or a kit, and
// those to a store of files, whatever they are called: [{ words, address }], each address
// once. None that leads to this page, to the same page in another language, "/da/media-kit",
// or to a file of `files` that was opened. The picture in the head of a page that leads to
// the site's first page is called "logo" on most, and presskit() is the name of a tool.
function linksOf(page, files, address = "") {
  const known = new Set([address, ...files.map((file) => file.url || "")].map(withoutHash));
  const here = URL.canParse(address) ? new URL(address) : null;
  const own = here ? here.host : "";
  const last = here ? lastOf(here.pathname) : "";
  const found = new Map();
  for (const { href, text, alt } of page.links) {
    const words = text || alt;
    const to = withoutHash(href);
    if (!isWeb(to) || known.has(to) || found.has(to) || /presskit\(\)/i.test(words)) continue;
    const url = new URL(to);
    const called = words.length <= 60 && words.split(" ").length <= 5 && MORE.test(words);
    // A picture that leads to a firm's page elsewhere is often called its logo too.
    const pictured = !text && /logo/i.test(alt);
    const byWords = called && !pictured && !(url.host === own && isRoot(url));
    const byPath = MORE_PATH.test(url.pathname) && lastOf(url.pathname) !== last;
    if (!byWords && !byPath && !STORES.test(url.hostname)) continue;
    found.set(to, { words, address: to });
  }
  return [...found.values()];
}

// The ends of names of files that are given to be taken.
const FILE_END = new RegExp(
  "\\.(?:jpe?g|png|webp|gif|svg|avif|eps|ai|pdf|zip|rar|7z|mp4|mov|webm|heic|heif|tiff?|psd|docx?|pptx?|xlsx?)$",
  "i",
);

// What the link to a press page is called, and the path of one that is called otherwise.
const PRESS =
  "(?:press|media|presse|medien|newsroom|basın|basin|medya|prensa|stampa|imprensa|pers|プレス|報道(?:関係者の方へ|資料)?|صحافة)";
const CALLED = new RegExp(
  `^${PRESS}(?:[ -]?(?:kit|room|center|centre|corner|page|area|resources|info|bereich|mappe|kiti|odası|merkezi)` +
    `|(?: ?[&/] ?| and )${PRESS})?$` +
    "|press (?:kit|resources|&|room)|media kit|brand assets|basın kiti|medya kiti|pressebereich|für die presse|espace presse" +
    "|sala de prensa|área de prensa|sala stampa|area stampa|sala de imprensa",
  "iu",
);
const PLACE = new RegExp(
  "/(?:press|media|presse|newsroom|basin|medya|prensa|stampa|imprensa|press-?kit|media-?kit|brand)(?:[/._-][^/]*)?/?$",
  "i",
);

// The link of a home page that leads to its press page, or null: by its words first, by its
// path where none is called so.
function homeLink(page, address) {
  const home = new URL(address);
  const leads = ({ href }) => {
    if (!isWeb(href)) return false;
    const url = new URL(href);
    return !(url.host === home.host && isRoot(url)) && !FILE_END.test(url.pathname);
  };
  const links = page.links.filter(leads);
  const called = ({ text, alt }) => (text || alt).length <= 60 && CALLED.test(text || alt);
  return links.find(called) || links.find(({ href }) => PLACE.test(new URL(href).pathname)) || null;
}

// The reader and the rules, as check.js has them run in one thread that is ended at its
// time. A page with a field for a password is read once more with its style sheets, as they may
// hide the field: `texts` has those it names by their addresses. One that names some is given with
// the field until they were fetched, as one of them may show what a <style> hides. `page.sheets`
// is the addresses alone.
function readAndJudge(html, base, { now, texts = null }) {
  const read = readPage(html, base);
  const named = read.sheets.map(({ href }) => href).filter(Boolean);
  const isWhole = read.password && read.sheets.length > 0 && (texts || !named.length);
  const sheets = read.sheets.map(({ href, text, media }) => ({ media, text: href ? (texts || {})[href] || "" : text }));
  const page = isWhole ? readPage(html, base, { sheets }) : read;
  page.sheets = named;
  // Before a rule takes "word@files.example" for a mail address, and for page.md too.
  const shown = [...page.pictures, ...page.media].flatMap(({ src, set }) => [src, set]);
  const logins = loginsOf([...page.links.map(({ href }) => href), ...shown]);
  page.lines = page.lines.map((line) => loginsOut(line, logins));
  return { page, said: judgeWords(page, { now }) };
}

module.exports = { judgeWords, linksOf, homeLink, isRoot, mailsIn, hasOwnMail, speltIn, readAndJudge, FILE_END };
