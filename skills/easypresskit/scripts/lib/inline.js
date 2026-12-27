"use strict";

// The inside of a line of press.md or a release: **heavier**, *slanted*, a link, a mail
// address and a web address that stand by themselves. Read as one walk from sign to
// sign, in time that grows with the length of the line, as a paragraph can be 100,000
// bytes of one sign (no pattern here goes back over a line). Written again as plain
// words or as HTML.
//
// A line is a list of pieces:
//   { k: "t", t }        words
//   { k: "a", t, to }    a link: its words and its address, "mailto:" before a mail's
//   { k: "b", in }       heavier, with the pieces inside
//   { k: "i", in }       slanted, with the pieces inside

const { FROM_THE_RIGHT } = require("./text");

const DEEPEST = 3;
// The longest address the walk looks for the end of.
const LONGEST = 2048;

const LETTER = /[\p{L}\p{N}]/u;
const SPACE = /\s/;

// ---- Addresses that stand by themselves

const MAIL_NAME = /[A-Za-z0-9._%+\-]/;
const HOST_LETTER = /[\p{L}\p{N}.-]/u;

// The mail address around the @ at `at`, as { from, to }, or null. Walked to both
// sides, 64 letters and 253 at most, the most a name and a host have.
function mailAround(text, at) {
  let from = at;
  while (from > 0 && at - from < 64 && MAIL_NAME.test(text[from - 1])) from--;
  let to = at + 1;
  while (to < text.length && to - at <= 253 && HOST_LETTER.test(text[to])) to++;
  while (to > at + 1 && /[.-]/.test(text[to - 1])) to--;
  const host = text.slice(at + 1, to);
  const dot = host.lastIndexOf(".");
  const whole = from < at && dot > 0 && /^\p{L}{2,}$/u.test(host.slice(dot + 1)) && !host.includes("..");
  return whole ? { from, to } : null;
}

// Where a web address that begins at `at` ends: at a space or a sign no address has,
// without the point or the bracket of the sentence around it.
function webEnd(text, at) {
  let to = at;
  let open = 0;
  while (to < text.length && to - at < LONGEST && !/[\s<>"“”„«»`、。，]/.test(text[to])) {
    if (text[to] === "(") open++;
    if (text[to] === ")" && --open < 0) break;
    to++;
  }
  while (to > at && /[.,;:!?'’*_]/.test(text[to - 1])) to--;
  return to;
}

// Words with the addresses in them as links.
function withAddresses(text) {
  const out = [];
  let done = 0;
  const link = (from, to, address) => {
    if (from > done) out.push({ k: "t", t: text.slice(done, from) });
    out.push({ k: "a", t: text.slice(from, to), to: address });
    done = to;
  };
  const sign = /https?:\/\/|@/gi;
  for (let found = sign.exec(text); found; found = sign.exec(text)) {
    if (found[0] === "@") {
      const mail = mailAround(text, found.index);
      if (mail && mail.from >= done) link(mail.from, mail.to, `mailto:${text.slice(mail.from, mail.to)}`);
    } else if (found.index >= done && (found.index === 0 || !LETTER.test(text[found.index - 1]))) {
      // The end is looked for only where an address can begin, as each look can take 2,048 letters.
      const to = webEnd(text, found.index);
      if (to > found.index + found[0].length) link(found.index, to, text.slice(found.index, to));
    }
    sign.lastIndex = Math.max(sign.lastIndex, done);
  }
  if (done < text.length) out.push({ k: "t", t: text.slice(done) });
  return out;
}

// ---- The walk

// The places at which a mark can close: no space before it, and for one of a single
// sign no letter behind it and no second one beside it. Asked with places that only
// grow, so the whole walk passes each once.
function closers(text, mark) {
  const single = mark.length === 1;
  const places = [];
  for (let at = text.indexOf(mark); at >= 0; at = text.indexOf(mark, at + mark.length)) {
    // The last two of three: ***both*** is heavier around slanted.
    if (!single && text[at + 2] === mark[0]) at++;
    if (at === 0 || SPACE.test(text[at - 1])) continue;
    if (single && (text[at - 1] === mark || text[at + 1] === mark || LETTER.test(text[at + 1] || " "))) continue;
    places.push(at);
  }
  let next = 0;
  return (from) => {
    while (next < places.length && places[next] < from) next++;
    return next < places.length ? places[next] : -1;
  };
}

// The address of a link from behind its "(": { address, end }, `end` being behind the
// ")", or null. One pair of brackets may stand in it, and words in quotes behind it.
function target(text, from) {
  let at = from;
  while (at < text.length && text[at] === " " && at - from < 8) at++;
  const angled = text[at] === "<";
  if (angled) at++;
  const start = at;
  let open = 0;
  for (; at < text.length && at - start < LONGEST; at++) {
    const sign = text[at];
    if (angled ? sign === ">" : SPACE.test(sign) || sign === "<" || sign === ">") break;
    if (!angled && sign === "(" && ++open > 1) return null;
    if (!angled && sign === ")" && --open < 0) break;
  }
  const address = text.slice(start, at);
  if (angled && text[at] !== ">") return null;
  if (angled) at++;
  const rest = /^\s{0,8}(?:["“][^"”]{0,300}["”]\s{0,8})?\)/.exec(text.slice(at, at + 330));
  return address && rest ? { address, end: at + rest[0].length } : null;
}

// Words between two brackets that hold no other, and the address behind them.
function linkAt(text, at, bracket) {
  const close = bracket(at + 1);
  if (close <= at + 1 || text[close + 1] !== "(" || text.slice(at + 1, close).includes("[")) return null;
  const to = target(text, close + 2);
  return to && { words: text.slice(at + 1, close), to: to.address, end: to.end };
}

// <https://...>, <mailto:...> or <name@place.example>, up to its ">".
function angledAt(text, at) {
  const end = text.slice(at, at + LONGEST).indexOf(">");
  const inside = end > 1 ? text.slice(at + 1, at + end) : "";
  if (!inside || /[\s<]/.test(inside)) return null;
  const web = /^https?:\/\/./i.test(inside);
  const mail = inside.replace(/^mailto:/i, "");
  const sign = mail.indexOf("@");
  const isMail = sign > 0 && mail.indexOf(".", sign + 2) > 0;
  if (!web && !isMail) return null;
  return { words: web ? inside : mail, to: web ? inside : `mailto:${mail}`, end: at + end + 1 };
}

function read(text, depth) {
  // Most lines have no mark, and nothing has to be looked for in them but addresses.
  if (!/[\\`*_[<]/.test(text)) return withAddresses(text);
  const out = [];
  let words = "";
  const flush = () => {
    if (words) out.push(...withAddresses(words));
    words = "";
  };
  const next = { "**": closers(text, "**"), __: closers(text, "__"), "*": closers(text, "*"), _: closers(text, "_") };
  const bracket = placesOf(text, "]");
  const tick = placesOf(text, "`");
  let at = 0;
  while (at < text.length) {
    const sign = text[at];
    if (sign === "\\" && /[\\`*_[\]()#+.!<>-]/.test(text[at + 1] || "")) {
      words += text[at + 1];
      at += 2;
      continue;
    }
    if (sign === "`" && tick(at + 1) > at + 1) {
      words += text.slice(at + 1, tick(at + 1));
      at = tick(at + 1) + 1;
      continue;
    }
    const link = sign === "[" ? linkAt(text, at, bracket) : sign === "<" ? angledAt(text, at) : null;
    if (link) {
      flush();
      out.push({ k: "a", t: plain(read(link.words, depth + 1)), to: link.to });
      at = link.end;
      continue;
    }
    if (sign === "*" || sign === "_") {
      // A line to fill in, "______", is no mark, and neither is one in the innermost words.
      const run = runOf(text, at);
      if (run > 3 || depth >= DEEPEST) {
        words += text.slice(at, at + run);
        at += run;
        continue;
      }
      const mark = text[at + 1] === sign ? sign + sign : sign;
      const begins = !SPACE.test(text[at + mark.length] || " ") && (mark.length > 1 || at === 0 || !LETTER.test(text[at - 1]));
      const end = begins ? next[mark](at + mark.length + 1) : -1;
      if (end > 0) {
        flush();
        out.push({ k: mark.length > 1 ? "b" : "i", in: read(text.slice(at + mark.length, end), depth + 1) });
        at = end + mark.length;
        continue;
      }
      words += mark;
      at += mark.length;
      continue;
    }
    words += sign;
    at++;
  }
  flush();
  return out;
}

// How many of the sign at `at` stand together.
function runOf(text, at) {
  let end = at + 1;
  while (text[end] === text[at]) end++;
  return end - at;
}

// The next place of a sign from `from` on, or -1, for a walk that only goes on.
function placesOf(text, sign) {
  let at = -2;
  return (from) => {
    if (at === -1 || at >= from) return at;
    at = text.indexOf(sign, from);
    return at;
  };
}

const inline = (text) => read(String(text), 0);

const pieces = (given) => (typeof given === "string" ? inline(given) : given);

// The words of a line alone, as a report, an attribute or a count takes them.
function plain(given) {
  return pieces(given)
    .map((piece) => (piece.in ? plain(piece.in) : piece.t))
    .join("");
}

// The addresses of a line's links, in their order.
const linksIn = (given) => pieces(given).flatMap((piece) => (piece.k === "a" ? [piece.to] : piece.in ? linksIn(piece.in) : []));

// ---- Whether an address leads to the public internet, by its form alone

const AT_HOME = /^(?:localhost|.*\.(?:localhost|local|internal|lan|home|test|invalid)|\d{1,3}(?:\.\d{1,3}){3}|\[.*\])$/i;

// Whether a number is a public address, by the ranges address.js has. That one asks Node what is
// an address, and build() may ask nothing but itself; a URL writes them all in one form. An
// address of IPv6 that holds one of IPv4 counts as none, as only a network's own machine writes it.
const INSIDE = [
  "0/8", "10/8", "100.64/10", "127/8", "169.254/16", "172.16/12", "192.0.0/24", "192.0.2/24", "192.88.99/24", "192.168/16",
  "198.18/15", "198.51.100/24", "203.0.113/24", "224/3",
].map((range) => range.split("/"));
const asNumber = (address) => [0, 1, 2, 3].reduce((all, at) => all * 256 + Number(address.split(".")[at] || 0), 0);
function isPublicNumber(host) {
  if (/^\d+(?:\.\d+){3}$/.test(host)) {
    const sameFront = (one, other, bits) => Math.floor(one / 2 ** (32 - bits)) === Math.floor(other / 2 ** (32 - bits));
    return !INSIDE.some(([from, bits]) => sameFront(asNumber(host), asNumber(from), Number(bits)));
  }
  return /^\[[23][0-9a-f]{3}:/i.test(host) && !/^\[(?:2001:(?::|0:|2:(?::|0:)|db8:)|2002:|3fff:(?:0?[0-9a-f]{1,3})?:)/i.test(host);
}

// "inside" for the host of a computer or of a home network, "number" for a public address that
// is written as one, else "". A host may end in dots, and each of them is taken off, as a
// connection to it goes to the same place without them.
function hostKind({ hostname }) {
  const host = hostname.replace(/\.+$/, "");
  if (isPublicNumber(host)) return "number";
  return AT_HOME.test(host) || !host.includes(".") ? "inside" : "";
}

// Why an address is none a reader can open, to follow "the address in this line", or "".
function linkFault(address) {
  if (/^mailto:/i.test(address)) {
    const mail = address.slice(7);
    const found = mailAround(mail, mail.indexOf("@"));
    return found && found.from === 0 && found.to === mail.length ? "" : "is no mail address; write name@place.example";
  }
  let url;
  try {
    url = new URL(address);
  } catch {
    return "is no web address; write https://...";
  }
  if (!/^https?:$/.test(url.protocol)) return "is no web address; write https://...";
  if (url.username || url.password) return "holds a user name or a password; write it without";
  const kind = hostKind(url);
  if (kind === "inside") return "is one of a computer or a home network, which nobody outside can open; write the public one";
  return kind === "number" ? "is a number and no name; write the site's name" : "";
}

// ---- As HTML

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// A number stays with the short word behind it, a day with its month, but a year goes
// on as any word does.
const BEFORE_WORD = /(?<!\d[.,]?)(\d+(?:[.,]\d+)*) (?=\p{L}{1,10}(?:[\s,.;:)]|$)|[%€$£₺])/gu;
const BEFORE_MONTH = /(?<!\d)(\d{1,2}\.) (?=\p{Lu}\p{L}{2,} \d{4})/gu;
const hold = (text) =>
  String(text)
    .replace(BEFORE_WORD, (whole, number) => (/^(19|20)\d\d$/.test(number) ? whole : `${number}\u00a0`))
    .replace(BEFORE_MONTH, "$1\u00a0");

// French sets a space before ; : ! ? and inside « », which must not break.
const tie = (text) => String(text).replace(/(?<=\S) (?=[:;!?»](?:\s|$|\p{P}))/gu, "\u00a0").replace(/« /g, "«\u00a0");

// A name in Latin letters inside words written from the right keeps its own direction, all of
// it: "Marlow & Reed" in two pieces would stand there as "Reed & Marlow", and "Photo: Ada" as
// "Ada :Photo". A code like "LF-1" never breaks at its dash.
const OF_NAME = "\\p{Script=Latin}\\p{Mn}";
// So does a number with its unit behind it, "128 GB", "72 x 58 mm" and "-5 °C": the space
// between them would else part it, and the unit stand before the number. "in" with a
// Latin word behind it is the English word, as in "2026 in Dubai". "2:30", "12 000" and
// "1'200" are one number each, and the piece never begins in the middle of one: its halves
// would change places.
const UNIT =
  "[KkMGT]i?B|[KkMG]B/s|[kMG]b(?:ps|it/s)|[kMG]?Hz|m?Ah|m?A|[mk]?V|[mkM]?Wh?|[mk]?g|lbs?|oz|km/h|mph|[nµ\u03bccmk]?m|ft" +
  "|[mkMG]?[\u03a9\u2126]|inch(?:es)?|in(?![ \u00a0]\\p{Script=Latin})|[mcd]?[lL]|k?J|k?cal|Nm?|[hk]?Pa|bar|psi|dBA?|lm|lx|lux|cd|nits?" +
  "|px|[dp]pi|fps|MP|rpm|hp|HP|h|min|m?s|USD|EUR|GBP|TRY|CHF|JPY|AED|SAR|QAR|KWD|BHD|OMR|JOD|EGP";
const DIGIT = "[\\d٠-٩]";
const GAP = "[ \u00a0\u202f]";
// Three digits behind a space belong to the one to three before it: "12 000", not "2026 128 GB".
const THREE = `${GAP}(?=${DIGIT}{3}(?!${DIGIT}))`;
const LEAD = `(?<!${DIGIT})${DIGIT}{1,3}`;
const NUMBER = `${DIGIT}{1,12}(?:(?:[.,٫٬:'\u2019]|(?<=${LEAD})${THREE})${DIGIT}{1,12}){0,4}`;
const MEASURED =
  `(?<![\\p{L}\\p{Mn}\\p{N}_&;#@./,-]|${DIGIT}[:'\u2019٫٬\u2013\u2212\u00d7]|${LEAD}${THREE})[-+\u2212±]?` +
  `${NUMBER}(?:${GAP}?[x×\u2013-]${GAP}?${NUMBER}){0,3}${GAP}?` +
  `(?:°(?=[CF](?![\\p{L}\\p{Nd}]))|(?=(?:${UNIT})(?![\\p{L}\\p{Nd}])))`;
// Behind the colon of a Latin word its value: another one, "USB: Type-C", or a number up to the next
// comma or the end, "LCD: 5.5 mm". A number with a word of the page's writing behind it stays with
// that word instead, as it can be its unit.
const VALUE_ENDS = `[ \u00a0]*(?:[,\u060c;\u061b!?\u061f()](?!\\d)|\\.(?!\\S)|$)|(?<=\\p{Script=Latin})[ \u00a0]+(?=${FROM_THE_RIGHT})`;
const VALUE = `(?=\\p{Script=Latin})|(?=[-+\u2212±]?\\d)(?:(?!${FROM_THE_RIGHT})[^]){1,60}?(?<!\\s)(?=${VALUE_ENDS})`;
const LATIN = new RegExp(
  `(?:${MEASURED}(?:[mkMG]?[\u03a9\u2126]|[\u00b5\u03bc]?\\p{Script=Latin})|(?<![${OF_NAME}\\w&;#@./])\\p{Script=Latin})` +
    `[${OF_NAME}0-9]*` +
    `(?:(?:(?:[ .\u00a0'\u2019-]+|[ \u00a0]?[&+/\u00d7][ \u00a0]?)[${OF_NAME}0-9]|[ \u00a0]?: (?:${VALUE}))[${OF_NAME}0-9]*)*` +
    `(?:(?<=[ .][A-Z])\\.|[+#]{1,2}|[²³])?(?![${OF_NAME}\\w@])`,
  "gu",
);
const CODE = /(?<![\w&;#-])([A-Z]{1,4}-\d{1,4})(?![\w-])/g;

// Words as HTML text. `rtl`: the page is written from the right; `loose`: leave the
// spaces after numbers as they are.
function words(text, { rtl = false, loose = false } = {}) {
  const held = tie(loose ? String(text) : hold(text));
  if (!rtl) return escapeHtml(held).replace(CODE, '<span class="nb">$1</span>');
  let out = "";
  let done = 0;
  for (const found of held.matchAll(LATIN)) {
    out += `${escapeHtml(held.slice(done, found.index))}<bdi dir="ltr">${escapeHtml(found[0])}</bdi>`;
    done = found.index + found[0].length;
  }
  return out + escapeHtml(held.slice(done));
}

// A line as HTML. A mail address stands between the two marks that keep Cloudflare from
// hiding it behind a script.
function html(given, options = {}) {
  return pieces(given)
    .map((piece) => {
      if (piece.k === "t") return words(piece.t, options);
      if (piece.k === "b") return `<strong>${html(piece.in, options)}</strong>`;
      if (piece.k === "i") return `<em>${html(piece.in, options)}</em>`;
      const to = escapeHtml(piece.to);
      if (/^mailto:/i.test(piece.to)) return `<!--email_off--><a href="${to}">${escapeHtml(piece.t)}</a><!--/email_off-->`;
      // An address written out is one piece, as its signs would change places.
      const isAddress = options.rtl && piece.t === piece.to;
      return `<a href="${to}">${isAddress ? `<bdi dir="ltr">${to}</bdi>` : words(piece.t, options)}</a>`;
    })
    .join("");
}

module.exports = { inline, plain, linksIn, linkFault, hostKind, mailAround, escapeHtml, hold, tie, words, html };
