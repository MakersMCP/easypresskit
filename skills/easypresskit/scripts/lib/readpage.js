"use strict";

// Reads a page's HTML as somebody without a browser gets it: its words line by line, its
// links and its pictures. One walk from the first letter to the last, by the rules a
// browser parts a page by, so the time grows with the length of the page alone and what
// a browser takes for a script, a remark or a tag is none of the words here.
//
// Three readers of the same kind lost text or did not end before this one was written: at
// a title in capitals or without its end, at a script with "i<n" in it, at 400 KB of
// "<a ". So nothing here looks for the end of a thing twice: where one has none, that is
// kept in mind for the rest of the page.
//
// It runs in a thread of its own (worker.js) and gives plain data.

const { textOf } = require("./htmlsigns");
const { hiderOf, screensOf } = require("./hides");
const { oneLine } = require("./text");

// Elements that begin a line of their own and end the one before.
const BLOCKS = new Set(
  ("address article aside blockquote body br button caption center dd details dialog dir div dl dt fieldset figcaption figure " +
    "footer form h1 h2 h3 h4 h5 h6 header hgroup hr iframe legend li main menu nav ol optgroup option p pre search " +
    "section summary table tbody tfoot thead tr ul video audio").split(" "),
);
const HEADINGS = new Map(["h1", "h2", "h3", "h4", "h5", "h6"].map((name, at) => [name, `${"#".repeat(at + 1)} `]));

// Elements whose inside is no text of the page: what a browser runs, keeps for later or
// draws. Of the first kind the inside is not even HTML, and goes on to the element's own
// end whatever stands in it.
const RAW = new Set(["script", "style", "iframe", "noembed", "noframes", "xmp"]);
const PASSED = new Set(["noscript", "template", "svg", "select", "textarea", "video", "audio", "object"]);

// HTML that ends a drawing whose end was forgotten, as a browser has it.
const ENDS_SVG = new Set(
  ("b big blockquote body br center code dd div dl dt em embed h1 h2 h3 h4 h5 h6 head hr i img li listing menu meta nobr ol p pre " +
    "ruby s small span strong strike sub sup table tt u ul var").split(" "),
);
// Parts of a drawing that may hold HTML.
const HOLDS_HTML = new Set(["foreignobject", "desc", "title"]);

// The attributes anybody here asks for. No other one is kept.
const KEPT = new Set(
  ("alt aria-label class data-cfemail data-original data-src data-srcset data-lazy-src download height hidden href id lang media open " +
    "rel src srcset style type width").split(" "),
);

// Elements that end with their own end tag alone, so what is hidden with one of them is known.
const HOLDERS = new Set(
  "article aside details dialog div fieldset footer form header label main menu nav ol search section span ul".split(" "),
);

// Bounds. An address of more letters leads nowhere a file is, and is most often the whole
// picture written into the page.
const ADDRESS_MOST = 4096;
const SET_MOST = 65536;
const WORDS_MOST = 300; // of a link
const LINKS_MOST = 20_000;
// Of the style sheets a page names, and the most letters together of those that stand in it.
const SHEETS_MOST = 8;
const STYLES_MOST = 1_000_000;
// The most letters of all addresses of a page together. A page may name a long address by which
// each of its links goes, and 40,000 of them made whole took 755 MB.
const ADDRESSES_MOST = 4_000_000;

// Stands between two boxes that have no space between them. What it becomes is told once
// the line is whole (joined).
const SEAM = "\u0000";

const isSpace = (code) => code === 32 || (code >= 9 && code <= 13);
const isAlpha = (code) => (code | 32) >= 97 && (code | 32) <= 122;

// ─── one tag ──────────────────────────────────────────────────────────────

// The tag whose name begins at `from`: { name, attributes, closed, end }, `closed` where it
// ends itself by "/>". One without its ">" goes on to the end of the page, as in a
// browser, which is what "<a <a <a ..." is: one tag.
function tagAt(html, from) {
  const most = html.length;
  let at = from;
  while (at < most && !isSpace(html.charCodeAt(at)) && html[at] !== "/" && html[at] !== ">") at++;
  const name = at - from <= 32 ? html.slice(from, at).toLowerCase() : "";
  const attributes = new Map();
  let closed = false;
  while (at < most) {
    const code = html.charCodeAt(at);
    if (code === 62) return { name, attributes, closed, end: at + 1 };
    if (isSpace(code) || code === 47) {
      closed = code === 47 || (closed && isSpace(code));
      at++;
      continue;
    }
    closed = false;
    at = attributeAt(html, at, attributes);
  }
  return { name, attributes, closed, end: most };
}

// Reads one attribute into `attributes`, the first of a name alone, and gives where it ends.
function attributeAt(html, from, attributes) {
  const most = html.length;
  let at = from + 1; // a "=" in front is part of the name
  const inName = (code) => !isSpace(code) && code !== 47 && code !== 62 && code !== 61;
  while (at < most && inName(html.charCodeAt(at))) at++;
  const name = at - from <= 16 ? html.slice(from, at).toLowerCase() : "";
  const nameEnd = at;
  while (at < most && isSpace(html.charCodeAt(at))) at++;
  let value = "";
  if (html[at] !== "=") at = nameEnd;
  else {
    at++;
    while (at < most && isSpace(html.charCodeAt(at))) at++;
    const quote = html[at] === '"' || html[at] === "'" ? html[at] : "";
    const start = quote ? at + 1 : at;
    if (quote) {
      const end = html.indexOf(quote, start);
      at = end < 0 ? most : end;
    } else while (at < most && !isSpace(html.charCodeAt(at)) && html[at] !== ">") at++;
    if (KEPT.has(name) && !attributes.has(name)) value = html.slice(start, Math.min(at, start + SET_MOST + 1));
    if (quote) at = Math.min(at + 1, most);
  }
  if (KEPT.has(name) && !attributes.has(name)) attributes.set(name, textOf(value, { inside: true }));
  return at;
}

// Where a remark that begins with "<!--" ends. "<!-->" and "<!--->" are whole ones.
function remarkEnd(html, from) {
  if (html.startsWith("<!-->", from)) return from + 5;
  if (html.startsWith("<!--->", from)) return from + 6;
  const ends = /--!?>/g;
  ends.lastIndex = from + 4;
  return ends.exec(html) ? ends.lastIndex : html.length;
}

// Where the end tag of a raw element begins, or -1. In a script that opened a remark a
// second "<script" has an end of its own, as pages write one script by another.
function rawEnd(html, name, from) {
  if (name !== "script") {
    const end = new RegExp(`</${name}(?=[\\s/>])`, "gi");
    end.lastIndex = from;
    const found = end.exec(html);
    return found ? found.index : -1;
  }
  const signs = /<!--|-->|<\/?script(?=[\s/>])/gi;
  signs.lastIndex = from;
  let remark = false;
  let second = false;
  for (let sign = signs.exec(html); sign; sign = signs.exec(html)) {
    const what = sign[0].toLowerCase();
    if (what === "<!--") remark = true;
    else if (what === "-->") remark = second = false;
    else if (what === "<script") second = remark;
    else if (second) second = false;
    else return sign.index;
  }
  return -1;
}

// ─── the words ────────────────────────────────────────────────────────────

// A line with its seams told: a space, or nothing within a word whose letters each stand
// in a box of their own, as pages that let a headline fly in have them.
const ONE_LETTER = /^[\p{L}\p{N}]\p{M}*$/u;
function joined(text) {
  if (!text.includes(SEAM)) return oneLine(text);
  const parts = text.split(SEAM);
  const single = parts.map((part) => part.length <= 4 && ONE_LETTER.test(part));
  let out = parts[0];
  for (let at = 1; at < parts.length; at++) {
    const within = single[at] && single[at - 1] && (single[at - 2] || single[at + 1]);
    out += (within ? "" : " ") + parts[at];
  }
  return oneLine(out);
}

// Gathers the words as they come: lines without empty ones, each with the mark of its
// heading or its list in front.
function writer() {
  const lines = [];
  let line = "";
  let mark = "";
  let letters = 0;
  return {
    lines,
    letters: () => letters,
    add: (text) => (line += text),
    // A mark waits for the first words behind it.
    mark: (sign) => (mark = sign),
    hasWords: () => line.trim() !== "" && line !== SEAM,
    end() {
      const text = line && joined(line).replace(/^(?:\| ?)+|(?: ?\|)+$/g, "").trim();
      line = "";
      if (!text) return;
      lines.push(mark + text);
      // Letters as somebody counts them, near enough: an emoji is two halves here.
      letters += text.length + (lines.length > 1 ? 1 : 0);
      mark = "";
    },
  };
}

// ─── addresses ────────────────────────────────────────────────────────────

// Gives an address made whole by `base`, or "" where it is none.
const resolver = (base) => (raw) => {
  const address = raw.trim();
  if (!address || address.length > ADDRESS_MOST || !URL.canParse(address, base || undefined)) return "";
  return new URL(address, base || undefined).href;
};

// The address of the largest picture a srcset names, or "": each address up to a space, as
// it may hold a comma, and behind it its size up to a comma, "a.jpg 412w,b.jpg 824w".
function largestOf(set) {
  let best = { address: "", size: -1 };
  const most = set.length > SET_MOST ? 0 : set.length;
  for (let at = 0; at < most; ) {
    while (at < most && (set[at] === "," || isSpace(set.charCodeAt(at)))) at++;
    const from = at;
    while (at < most && !isSpace(set.charCodeAt(at))) at++;
    let end = at;
    while (end > from && set[end - 1] === ",") end--;
    let size = 1;
    if (end === at && at < most) {
      const comma = set.indexOf(",", at);
      const next = comma < 0 ? most : comma;
      size = parseFloat(set.slice(at, Math.min(next, at + 20))) || 1;
      at = next;
    }
    if (end > from && size > best.size) best = { address: set.slice(from, end), size };
  }
  return best.address;
}

// ─── the page ─────────────────────────────────────────────────────────────

// What stands on a page:
//
//   title, lang   of the page, "" where it says none
//   lines         its words, ["# Lanternfish One", "- Price: 89 euros", "Weight | 220 g"]
//   letters       how many letters they have
//   links         [{ href, raw, download, text, alt, after }]: the whole address, "" where it
//                 is none; as written; whether it is marked as a file to save; its words;
//                 those of a picture or a sign in it; how many lines stood before its end
//   pictures      [{ src, alt, w, h, set, inLink }]: `set` the largest of its other sizes,
//                 `inLink` the address of the link around it, both whole
//   media         [{ tag, src, set }], `set` as with a picture
//   cf            whether Cloudflare hides a mail address on it
//   password      whether it has a field for a password that is not hidden
//   forms         the lines of the forms with such a field, [[from, to]], `to` the first behind it
//   scripts       how many scripts it has
//   inlineSvg     how many drawings stand in the page itself
//   paths         how many paths of a computer its code holds
//   over          whether it has more links than are kept, or longer ones together
//   sheets        its style sheets but for those of paper, [{ href, text, media }] in their order:
//                 the whole address of one it names, or the text of one that stands in it
//
// `sheets` holds the style sheets it is read by, [{ text, media }]. Without them only what an
// element says of itself hides a field, so a page with one is read once more with them (rules.js).
function readPage(html, base = "", { sheets = [] } = {}) {
  // Elements without an end, by name: from the second look on they are no such element.
  const endless = new Set();
  const isHiddenBySheet = hiderOf(sheets);
  for (;;) {
    const page = walk(html, base, endless, isHiddenBySheet);
    if (!page.unended || endless.has(page.unended)) return finished(page, html, base);
    // An element whose inside is passed over and that has no end would swallow the rest
    // of the page. It is read once more with that element's words, once for each name.
    endless.add(page.unended);
  }
}

function walk(html, base, endless, isHiddenBySheet) {
  const words = writer();
  const page = {
    title: "", lang: "", links: [], pictures: [], media: [], cf: false, password: false, forms: [], scripts: 0, inlineSvg: 0, base: "",
    over: false, sheets: [],
  };
  const state = { page, words, html, endless, link: null, passing: null, depth: 0, holds: 0, pre: 0, afterBox: false, at: 0,
    hidden: null, form: null, isHiddenBySheet, room: { sheets: SHEETS_MOST, styles: STYLES_MOST } };
  while (state.at < html.length) {
    const next = html.indexOf("<", state.at);
    const stop = next < 0 ? html.length : next;
    if (stop > state.at) text(state, html.slice(state.at, stop));
    if (next < 0) break;
    state.at = next;
    step(state);
  }
  closeLink(state);
  words.end();
  closeForm(state);
  return { ...page, lines: words.lines, letters: words.letters(), unended: state.passing || "" };
}

// What the "<" at state.at begins: a remark, a tag, or a sign for "less".
function step(state) {
  const { html, at } = state;
  const code = html.charCodeAt(at + 1);
  if (html.startsWith("<!--", at)) state.at = remarkEnd(html, at);
  else if (code === 33 || code === 63) state.at = html.indexOf(">", at) + 1 || html.length;
  else if (isAlpha(code)) opens(state, tagAt(html, at + 1));
  else if (code === 47 && isAlpha(html.charCodeAt(at + 2))) closes(state, tagAt(html, at + 2));
  else {
    text(state, "<");
    state.at = at + 1;
  }
}

function text(state, raw) {
  if (state.passing) return;
  const said = textOf(raw).replaceAll("\u0000", "");
  if (state.pre && /[\r\n]/.test(said)) {
    for (const [at, line] of said.split(/\r\n|\r|\n/).entries()) {
      if (at) state.words.end();
      say(state, line);
    }
  } else say(state, said);
}
function say(state, said) {
  if (!said) return;
  state.words.add(said);
  if (state.link && state.link.text.length < WORDS_MOST) state.link.text += said.slice(0, WORDS_MOST);
  state.afterBox = false;
}

function opens(state, tag) {
  const { page, words, endless } = state;
  const { name, attributes } = tag;
  state.at = tag.end;
  if (state.passing && !passes(state, tag)) return;
  if (name === "script") page.scripts++;
  if (name === "svg") page.inlineSvg++;
  if (RAW.has(name)) {
    if (name === "iframe") media(page, name, attributes);
    const end = rawEnd(state.html, name, tag.end);
    state.at = end < 0 ? state.html.length : end;
    if (name === "style") style(state, attributes, tag.end);
    return;
  }
  if (PASSED.has(name) && !endless.has(name) && !(tag.closed && name === "svg")) {
    seam(state, name);
    if (name === "video" || name === "audio") media(page, name, attributes);
    Object.assign(state, { passing: name, depth: 1, holds: 0 });
    return;
  }
  if (name === "title") return title(state);
  if (name === "html") page.lang ||= (/^[\w-]{1,35}$/.exec((attributes.get("lang") || "").trim()) || [""])[0];
  if (name === "link") sheet(state, attributes);
  if (name === "base") page.base ||= attributes.get("href") || "";
  if (attributes.has("data-cfemail") || /__cf_email__/.test(attributes.get("class") || "")) page.cf = true;
  hides(state, tag);
  seam(state, name);
  if (name === "form") state.form ||= { from: words.lines.length, asks: false };
  if (name === "input") asksForPassword(state, attributes);
  if (name === "pre") state.pre++;
  if (HEADINGS.has(name)) words.mark(HEADINGS.get(name));
  else if (name === "li") words.mark("- ");
  else if ((name === "td" || name === "th") && words.hasWords()) words.add(" | ");
  if (name === "a") openLink(state, attributes);
  else if (name === "img") picture(state, attributes);
  else if (name === "source" || name === "embed") media(page, name, attributes);
}

function closes(state, tag) {
  const { name } = tag;
  state.at = tag.end;
  if (state.passing) {
    if (HOLDS_HTML.has(name) && state.holds) state.holds--;
    if (name === state.passing && !--state.depth) state.passing = null;
    state.afterBox = true;
    return;
  }
  if (name === "a") closeLink(state);
  if (name === "pre" && state.pre) state.pre--;
  if (BLOCKS.has(name)) state.words.end();
  if (name === "form") closeForm(state);
  if (state.hidden && state.hidden.name === name && !--state.hidden.depth) state.hidden = null;
  if (HEADINGS.has(name) || name === "li") state.words.mark("");
  state.afterBox = true;
}

// ─── a field for a password ───────────────────────────────────────────────

// Hidden by what the element itself says or by a style sheet of the page (hides.js): many a shop
// has its login on every page and shows it once it is asked for.
const HIDES = /(?:^|;)\s{0,9}(?:display\s{0,9}:\s{0,9}none|visibility\s{0,9}:\s{0,9}hidden)/i;
const isHidden = ({ name, attributes }) =>
  attributes.has("hidden") || HIDES.test((attributes.get("style") || "").slice(0, 2000)) || (name === "dialog" && !attributes.has("open"));

// Keeps in mind which element hides what comes, up to its own end.
function hides(state, tag) {
  const { hidden } = state;
  if (hidden) hidden.depth += Number(hidden.name === tag.name);
  else if (HOLDERS.has(tag.name) && (isHidden(tag) || state.isHiddenBySheet(tag))) state.hidden = { name: tag.name, depth: 1 };
}

function asksForPassword(state, attributes) {
  if (!/^\s{0,9}password\s{0,9}$/i.test(attributes.get("type") || "")) return;
  const field = { name: "input", attributes };
  if (state.hidden || isHidden(field) || state.isHiddenBySheet(field)) return;
  state.page.password = true;
  if (state.form) state.form.asks = true;
}

// A style sheet that stands in the page, up to state.at, and one the page names. Those of paper
// say nothing of a screen.
function style({ page, room, html, at }, attributes, from) {
  const media = attributes.get("media") || "";
  const text = html.slice(from, Math.min(at, from + room.styles));
  if (!text.trim() || screensOf(media) === "none") return;
  room.styles -= text.length;
  page.sheets.push({ href: "", text, media });
}
function sheet({ page, room }, attributes) {
  const kinds = (attributes.get("rel") || "").toLowerCase().split(/\s+/);
  const [href, media] = ["href", "media"].map((name) => attributes.get(name) || "");
  if (!href || !kinds.includes("stylesheet") || kinds.includes("alternate") || screensOf(media) === "none") return;
  if (room.sheets-- > 0) page.sheets.push({ href, text: "", media });
}

function closeForm(state) {
  const { form, page, words } = state;
  if (form && form.asks) page.forms.push([form.from, words.lines.length]);
  state.form = null;
}

// ─── what is passed over, and what stands in the words ────────────────────

// Whether a tag inside an element that is passed over begins something of the page again.
function passes(state, tag) {
  const { name, attributes, closed } = tag;
  const { page, passing } = state;
  if (passing === "svg" && !state.holds && ENDS_SVG.has(name)) {
    state.passing = null;
    return true;
  }
  if (passing === "svg" && name === "title" && state.link && !state.link.alt) {
    const end = state.html.indexOf("<", tag.end);
    state.link.alt = joined(textOf(state.html.slice(tag.end, Math.min(end < 0 ? tag.end : end, tag.end + WORDS_MOST))));
  }
  if (passing === "svg" && HOLDS_HTML.has(name) && !closed) state.holds++;
  if ((passing === "video" || passing === "audio") && name === "source") media(page, name, attributes);
  if (name === "script") page.scripts++;
  if (RAW.has(name) && !closed) {
    // One without an end here has none further on either, and is not looked for again.
    const end = state.endless.has(`${name} within`) ? -1 : rawEnd(state.html, name, tag.end);
    if (end >= 0) state.at = end;
    else state.endless.add(`${name} within`);
  } else if (name === passing && !(closed && passing === "svg")) state.depth++;
  return false;
}

// A box that begins: a new line for one that stands on a line of its own, else a seam where
// the box before it ended just here.
function seam(state, name) {
  if (BLOCKS.has(name)) state.words.end();
  else if (state.afterBox) {
    state.words.add(SEAM);
    if (state.link) state.link.text += SEAM;
  }
  state.afterBox = false;
}

// The page's title. A browser takes the rest of the page for a title that has no end; here
// it ends at the next "<", as words that were read say more than none.
function title(state) {
  const { html, page, endless } = state;
  const from = state.at;
  const end = endless.has("title") ? -1 : rawEnd(html, "title", from);
  if (end < 0) endless.add("title");
  const next = end < 0 ? html.indexOf("<", from) : end;
  state.at = next < 0 ? html.length : next;
  page.title ||= joined(textOf(html.slice(from, Math.min(state.at, from + 2000))));
}

function openLink(state, attributes) {
  closeLink(state);
  const raw = attributes.get("href") || "";
  if (raw.includes("/cdn-cgi/l/email-protection")) state.page.cf = true;
  const alt = oneLine((attributes.get("aria-label") || "").slice(0, WORDS_MOST));
  state.link = { href: "", raw: raw.slice(0, ADDRESS_MOST), download: attributes.has("download"), text: "", alt, after: 0 };
}
function closeLink(state) {
  const { link, page, words } = state;
  if (!link) return;
  state.link = null;
  link.text = joined(link.text).slice(0, WORDS_MOST);
  link.after = words.lines.length;
  if (page.links.length < LINKS_MOST) page.links.push(link);
  else page.over = true;
}

function picture(state, attributes) {
  const { page, link } = state;
  const alt = oneLine((attributes.get("alt") || "").slice(0, 2000));
  if (link && !link.alt) link.alt = alt.slice(0, WORDS_MOST);
  const first = (...names) => names.map((name) => attributes.get(name)).find((value) => value && !/^\s*data:/i.test(value)) || "";
  if (page.pictures.length >= LINKS_MOST) return void (page.over = true);
  page.pictures.push({
    src: first("src", "data-src", "data-lazy-src", "data-original"),
    alt,
    w: parseInt(attributes.get("width"), 10) || 0,
    h: parseInt(attributes.get("height"), 10) || 0,
    set: largestOf(first("srcset", "data-srcset")),
    inLink: link ? link.raw : "",
  });
}

function media(page, tag, attributes) {
  const src = attributes.get("src") || "";
  const set = largestOf(attributes.get("srcset") || "");
  if ((src || set) && page.media.length < LINKS_MOST) page.media.push({ tag, src, set });
}

// The page as readPage() gives it, its addresses made whole: only now, as the address they
// go by can stand behind them. Once they hold ADDRESSES_MOST letters together the rest is left
// out, as links past LINKS_MOST are: first pictures' and films', which come behind the links.
function finished({ unended, base: named, ...page }, html, base) {
  const whole = resolver((named && resolver(base)(named)) || base);
  let left = ADDRESSES_MOST;
  // Those of `all` there is still room for, each with its addresses made whole by `made`.
  const kept = (all, made) => {
    const some = [];
    for (const one of all) {
      Object.assign(one, made(one));
      left -= [one.href, one.raw, one.src, one.set, one.inLink].reduce((sum, address) => sum + (address || "").length, 0);
      if (left < 0) {
        page.over = true;
        break;
      }
      some.push(one);
    }
    return some;
  };
  page.links = kept(page.links, ({ raw }) => ({ href: whole(raw) }));
  page.pictures = kept(page.pictures, ({ src, set, inLink }) => ({ src: whole(src), set: whole(set), inLink: whole(inLink) }));
  page.media = kept(page.media, ({ src, set }) => ({ src: whole(src), set: whole(set) }));
  page.sheets = page.sheets.map((one) => ({ ...one, href: whole(one.href) })).filter(({ href, text }) => href || text);
  return { ...page, paths: pathsIn(html) };
}

// The paths of a computer in the page's code, each once: an address that begins with
// file:///, and the folders a user's files lie in. "/home/" alone begins many an address.
const PATHS = new RegExp(
  "file:///[^\\s\"'<>]{1,300}" +
    "|(?<![\\w.:/-])/(?:Users|home)/[^/\\s\"'<>]{1,60}/(?:Desktop|Documents|Downloads|Library|Pictures|Projects)/" +
    "|[A-Z]:[\\\\/]Users[\\\\/][^\\\\/\\s\"'<>]{1,60}[\\\\/]",
  "g",
);
function pathsIn(html) {
  const found = new Set();
  for (const [path] of html.matchAll(PATHS)) if (found.size < 1000) found.add(path);
  return found.size;
}

module.exports = { readPage };
