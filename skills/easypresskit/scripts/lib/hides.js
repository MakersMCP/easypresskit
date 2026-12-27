"use strict";

// What a page's style sheets hide, for the check of a page: many a shop has its login on every
// page and shows it once it is asked for, and its style sheet is what hides it until then. Read
// are the rules for a tag, a class and an id, or some of them on one element. One that hangs on
// what stands around the element, or on what somebody does, is passed over, as nothing here lays
// the page out.
//
// Which rule counts is told as a browser does: the one that is important, then the one of more
// ids, classes and tags, then the last. One for some screens alone, by its own "@media" or by the
// media of its sheet, is taken where it shows an element and not where it hides one, so what is
// to be seen on some screens is seen.

const NAME = "(?:[\\w-]|[^\\x00-\\x7f]|\\\\[^\\n])+";
const SELECTOR = new RegExp(`^(${NAME})?((?:[.#]${NAME})*)$`);
const NAMES = new RegExp(`[.#]${NAME}`, "g");
const HIDING = { display: "none", visibility: "hidden" };
const SAYS = /(?:^|;)\s*(display|visibility)\s*:\s*([a-z-]{1,40})([^;]{0,40})/gi;

// The text without its remarks. One without its end goes on to the end of the sheet.
function withoutRemarks(css) {
  const parts = [];
  for (let at = 0; at < css.length; ) {
    const begins = css.indexOf("/*", at);
    parts.push(css.slice(at, begins < 0 ? css.length : begins));
    const ends = begins < 0 ? -1 : css.indexOf("*/", begins + 2);
    at = ends < 0 ? css.length : ends + 2;
  }
  return parts.join(" ");
}

// Every { heads, body, around } of a sheet: its selectors, its declarations, and the "@..." it
// stands in.
function* blocksOf(css) {
  const text = withoutRemarks(css);
  const open = [];
  let from = 0;
  for (const { 0: sign, index } of text.matchAll(/"(?:[^"\\\n]|\\[^])*"|'(?:[^'\\\n]|\\[^])*'|[{};]/g)) {
    const isGroup = !open.length || open.at(-1).startsWith("@");
    if (sign === "{") open.push(text.slice(from, index).trim());
    else if (sign === "}") {
      const heads = open.pop();
      if (!isGroup) yield { heads, body: text.slice(from, index), around: open };
    } else if (sign !== ";" || !isGroup) continue;
    from = index + 1;
  }
}

// On which screens the words behind "@media", or the media of a sheet, let something count: "all",
// "some", or "none" where it is for paper alone.
const EVERY = /^(?:only\s+)?(?:all|screen)$/i;
const PAPER = /^(?:only\s+)?print\b/i;
function screensOf(media) {
  const each = media.split(",").map((one) => one.trim());
  if (!media.trim() || each.some((one) => EVERY.test(one))) return "all";
  return each.every((one) => PAPER.test(one)) ? "none" : "some";
}
// The same of a rule by the "@..." it stands in, `media` being its sheet's.
function screensAround(media, around) {
  const asked = [media, ...around.filter((one) => /^@media/i.test(one)).map((one) => one.slice(6))].map(screensOf);
  if (asked.includes("none")) return "none";
  return asked.includes("some") || around.some((one) => /^@container/i.test(one)) ? "some" : "all";
}

// What a body says of its display and its visibility: [{ property, hides, important }].
const saidIn = (body) =>
  [...body.matchAll(SAYS)].map(([, property, value, rest]) => ({
    property: property.toLowerCase(), hides: value.toLowerCase() === HIDING[property.toLowerCase()], important: /!\s*important/i.test(rest),
  }));

// Each block of the sheets with its sheet's media. Every sheet is parted for itself, as a bracket
// that one leaves open ends with it.
function* blocksIn(sheets) {
  for (const { text, media } of sheets) for (const block of blocksOf(text)) yield { ...block, media };
}

// The rules of the sheets that show or hide, in lists by the last name of their selector.
function rulesOf(sheets) {
  const rules = new Map();
  let order = 0;
  for (const { heads, body, around, media } of blocksIn(sheets)) {
    const said = saidIn(body);
    // A rule within another one's is for what stands inside that element.
    if (!said.length || around.some((one) => !one.startsWith("@"))) continue;
    const screens = screensAround(media, around);
    if (screens === "none") continue;
    for (const selector of heads.split(",")) {
      const found = SELECTOR.exec(selector.trim());
      if (!found || !found[0]) continue;
      const names = (found[2].match(NAMES) || []).map((one) => one.replace(/\\(.)/g, "$1"));
      const tag = (found[1] || "").toLowerCase();
      const ids = names.filter((one) => one[0] === "#").length;
      const key = names.at(-1) || tag;
      if (!rules.has(key)) rules.set(key, []);
      for (const { property, hides, important } of said) {
        if (hides && screens === "some") continue;
        const weight = [important ? 1 : 0, ids, names.length - ids, tag ? 1 : 0, order++];
        rules.get(key).push({ tag, names, property, hides, weight });
      }
    }
  }
  return rules;
}

const isStronger = (one, other) => {
  const at = one.findIndex((value, n) => value !== other[n]);
  return at >= 0 && one[at] > other[at];
};

// Gives a function that says whether an element, { name, attributes }, is hidden by the sheets,
// [{ text, media }] in the order they stand in the page.
function hiderOf(sheets) {
  const rules = rulesOf(sheets);
  if (!rules.size) return () => false;
  return ({ name, attributes }) => {
    const classes = (attributes.get("class") || "").split(/\s+/).filter(Boolean).map((one) => `.${one}`);
    const own = new Set([name, ...classes, ...(attributes.get("id") ? [`#${attributes.get("id")}`] : [])]);
    const matching = [...own].flatMap((key) => rules.get(key) || [])
      .filter(({ tag, names }) => (!tag || tag === name) && names.every((one) => own.has(one)));
    // What the element says itself counts before any rule but an important one.
    const inline = saidIn((attributes.get("style") || "").slice(0, 2000));
    return Object.keys(HIDING).some((property) => {
      const of = matching.filter((one) => one.property === property);
      const strongest = of.reduce((best, one) => (!best || isStronger(one.weight, best.weight) ? one : best), null);
      const isSaid = inline.some((one) => one.property === property);
      return Boolean(strongest) && strongest.hides && (!isSaid || strongest.weight[0] > 0);
    });
  };
}

module.exports = { hiderOf, screensOf };
