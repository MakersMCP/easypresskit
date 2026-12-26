"use strict";

// The brand's colors, the names of its fonts and its logos, from the folder easybrandkit
// makes: brand.json, and _brand.yml, which alone knows the ground and the ink of the page.
// After easycarouselkit's lib/brand.js. The folder can be somebody else's work: no value is
// taken in another form than the kits write, a logo is taken only by a plain name beside
// brand.json, and nothing is opened because a text in it names it.

const fs = require("node:fs");
const path = require("node:path");
const { parse, rgb, contrast, luminance, mix, ratio, READS } = require("./color");
const { named, readHead, readJson, readText } = require("./files");
const { fault, note } = require("./faults");
const { familyOf, factOf, object, own, listOf } = require("./fontscss");
const { withoutKeys } = require("./keys");
const { UNSHOWN } = require("./unseen");

const JSON_MOST = 4 * 1024 * 1024;
const NAMES = ["brand.json", "_brand.yml"];
const LOGOS_MOST = 4;
const COLORS_MOST = 64;

const WHITE = "#ffffff";
const BLACK = "#111111";

// ─── the colors of the page and of paper ──────────────────────────────────

// The least contrast at which the brand's foreground is the color of the words: for a gray the
// one on which whole pages are read, for a color more. Under it a color is one for headings, as
// some brands name it: a green of 7.3 to 1 set a whole page in green, and a dark navy has 15.
const GRAY_MOST = 40;
const isGray = (color) => Math.max(...rgb(color)) - Math.min(...rgb(color)) <= GRAY_MOST;
const forWords = (ink) => (isGray(ink) ? 7 : 10);

// The kit's own ink: the one of these two that reads on the ground. On a gray in the middle
// that is a full black.
const readable = (ground) => [BLACK, WHITE, "#000000"].find((color) => contrast(color, ground) >= READS);

// The ink laid thinner and thinner over the ground, as long as small words still read well:
// from 68 % of it on, in steps of 4.
function softened(ink, ground) {
  for (let share = 0.32; share > 0; share -= 0.04) {
    const soft = mix(ink, ground, share);
    if (contrast(soft, ground) >= 4.6) return soft;
  }
  return ink;
}

const isForWords = (ink, ground) => Boolean(ink) && contrast(ink, ground) >= forWords(ink);

// All colors of a kit from the brand's three, any of them "":
//
//   ground, ink, soft, line, mark   the page: `soft` for small words, `line` for thin lines,
//                                   `mark` for the thick one, in which no word is set
//   dark          whether the ground is a dark one
//   light, deep   the grounds of the plates the logos stand on
//   paper         { ink, soft, line, mark } on white
function themeOf({ ground = "", ink = "", mark = "" } = {}) {
  const under = ground || WHITE;
  const words = isForWords(ink, under) ? ink : readable(under);
  const drawn = mark && contrast(mark, under) >= 1.5 ? mark : words;
  const dark = luminance(under) < 0.18;
  const print = [words, under].find((color) => contrast(color, WHITE) >= 7) || "#1a1a1a";
  const plain = luminance(under) > 0.93 ? under : WHITE;
  return {
    ground: under, ink: words, soft: softened(words, under), line: mix(words, under, 0.76), mark: drawn, dark,
    light: dark ? (luminance(words) > 0.6 ? words : WHITE) : plain,
    deep: dark ? under : contrast(words, WHITE) >= 9 ? words : "#16191c",
    paper: {
      ink: print, soft: mix(print, WHITE, 0.28), line: mix(print, WHITE, 0.76), mark: contrast(drawn, WHITE) >= 1.5 ? drawn : print,
    },
  };
}

// ─── the two files ────────────────────────────────────────────────────────

const isThere = (file) => Boolean(fs.lstatSync(file, { throwIfNoEntry: false }));

// The folder of a brand and which of its two files are there, or { fault }. Either file
// stands for its folder. A run of easybrandkit with a list of steps leaves the kit in brand/.
function filesOf(given) {
  const stat = fs.statSync(given, { throwIfNoEntry: false });
  if (!stat) return { fault: `There is no brand folder ${named(withoutKeys(given))}; give the folder easybrandkit made` };
  if (!stat.isDirectory() && !NAMES.includes(path.basename(given)))
    return { fault: `${named(given)} is neither a brand folder nor its brand.json; give the folder easybrandkit made` };
  const folders = stat.isDirectory() ? [given, path.join(given, "brand")] : [path.dirname(given)];
  for (const dir of folders) {
    const names = NAMES.filter((name) => isThere(path.join(dir, name)));
    if (names.length) return { dir, names };
  }
  return { fault: `${named(given)} holds no brand.json and no _brand.yml; give the folder easybrandkit made, or leave brand out` };
}

// _brand.yml as far as its keys and texts go: each text by the path of its keys, as
// "color.palette.logo". Its lists are passed over, as nothing here needs one.
const YAML_LINE = /^( *)(?:"([^"\\]{1,100})"|([\w-]{1,100})) *:(?: +(.*))?$/;
function yamlTexts(text) {
  const found = new Map();
  let open = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = YAML_LINE.exec(raw.slice(0, 2000).trimEnd());
    if (!line) continue;
    const [, space, quoted, plain, rest] = line;
    open = open.filter(({ indent }) => indent < space.length);
    const key = quoted ?? plain;
    const at = [...open.map((one) => one.key), key].join(".");
    if (!rest || rest.startsWith("# ")) {
      if (open.length < 8) open.push({ indent: space.length, key });
    } else if (!found.has(at)) found.set(at, scalarOf(rest));
  }
  return found;
}

// The text of a value on one line: in double quotes with JSON's escapes, as easybrandkit
// writes one, in single quotes, or plain up to a remark. A color without quotes is taken for
// one, though YAML has it for a remark: whoever wrote it by hand meant the color.
function scalarOf(value) {
  const double = /^"(?:[^"\\]|\\.)*"/.exec(value);
  if (double) {
    try {
      return JSON.parse(double[0]);
    } catch {
      return "";
    }
  }
  const single = /^'((?:[^']|'')*)'/.exec(value);
  if (single) return single[1].replace(/''/g, "'");
  return value.replace(/\s#.*$/, "").trim();
}

// ─── what they say ────────────────────────────────────────────────────────

// A color of _brand.yml: its own, or that of the palette it names. "" for none.
function ymlColor(yml, name) {
  const value = yml.get(`color.${name}`) || "";
  return parse(value) || parse(yml.get(`color.palette.${value}`) || "") || "";
}

// The brand's colors by where its page has them, [{ hex, role }]: what _brand.yml calls
// primary first, then those of brand.json, or of the palette where there is no brand.json.
function colorsOf(json, yml) {
  const palette = [...yml].filter(([key]) => /^color\.palette\.[^.]+$/.test(key));
  const listed = listOf(own(json, "colors")).slice(0, COLORS_MOST);
  const named = listed.map((one) => ({ value: own(one, "hex"), role: factOf(own(one, "role"), 40) }));
  const all = named.length ? named : palette.map(([key, value]) => ({ value, role: key.split(".")[2] }));
  const primary = ymlColor(yml, "primary");
  const colors = all.map(({ value, role }) => ({ hex: parse(typeof value === "string" ? value : ""), role })).filter(({ hex }) => hex);
  return [...(primary ? [{ hex: primary, role: "button" }] : []), ...colors];
}

// The one color of the kit: the first, in the order of what a page shows it on, that is a
// color at all and no gray. The page's own ground and ink are none, whatever their hue.
const ROLES = ["button", "link", "logo", "header", "heading", "footer", "surface"];
const rank = ({ role }) => (ROLES.includes(role) ? ROLES.indexOf(role) : ROLES.length);
function markOf(colors, ground, ink) {
  const strong = colors.filter(({ hex }) => hex !== ground && hex !== ink && Math.max(...rgb(hex)) - Math.min(...rgb(hex)) >= 24);
  return strong.length ? strong.reduce((best, one) => (rank(one) < rank(best) ? one : best)).hex : "";
}

// The address of the brand's site for a call to easyfontkit, "https://lanternfish.example",
// or "" for one of no form a site has, as it is shown to a person to be used.
const HOST = /^(?=.{4,253}$)(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/;
function siteOf(json, yml) {
  try {
    const { protocol, hostname, port } = new URL(own(json, "url") || yml.get("meta.link") || "");
    return /^https?:$/.test(protocol) && !port && HOST.test(hostname) ? `https://${hostname}` : "";
  } catch {
    return "";
  }
}

// ─── the logos ────────────────────────────────────────────────────────────

// A name brand.json may give for a file beside it: of the folder itself and not hidden.
const HIDES = new RegExp(`[\\u0000-\\u001f\\u007f-\\u009f\\\\/:${UNSHOWN}]`, "u");
const isPlain = (name) => typeof name === "string" && /^[^.].{0,199}$/.test(name) && !HIDES.test(name);

// Whether a file beside brand.json begins as a drawing does. A picture by that name, a link
// and a file that is not there are no drawing.
function isDrawing(file) {
  try {
    return /^(?:\ufeff)?\s*<(?:\?xml|!--|!doctype\s+svg|svg)[\s>]?/i.test(readHead(file, 512).head.toString("utf8"));
  } catch (err) {
    if (err.faults) return false;
    throw err;
  }
}

// The brand's logos that are drawings, and how many it has as a picture alone: easybrandkit
// cuts such a PNG out of the page, too small for paper and with the page behind it. Those of
// the header and the footer are the brand's own; one in the middle of a page can be a
// customer's, and one seen over a photo was drawn for that photo.
function logosOf(dir, json) {
  const all = listOf(own(json, "logos")).filter((one) => object(one) && own(one, "onPicture") !== true);
  const marks = all.filter((one) => ["header", "footer", undefined].includes(own(one, "where"))).slice(0, 2 * LOGOS_MOST);
  const drawing = (one) => [own(one, "svg"), own(one, "file")].find((name) => isPlain(name) && isDrawing(path.join(dir, name)));
  const files = [...new Set(marks.map(drawing).filter(Boolean))].slice(0, LOGOS_MOST);
  const logos = files.map((name) => ({ path: path.join(dir, name), svg: true }));
  return { logos, onlyPictures: marks.filter((one) => !drawing(one)).length };
}

// ─── all of it ────────────────────────────────────────────────────────────

// A foreground that is not the color of the words, and why.
const notWords = (ink, ground, theme) =>
  note("first", `The brand's foreground, ${ink}, has a contrast of ${ratio(contrast(ink, ground))} with the page's ground, under ` +
    `${forWords(ink)}:1${isGray(ink) ? "" : " for a color"}, so the words stand in ${theme.ink}; the brand's color keeps its other places.`, { once: true });

const NO_GROUND =
  "The brand folder does not tell the color of the site's ground, so the page is white. Where the site has another color, " +
  'write it under "color:" in _brand.yml, such as background: "#101418".';

const readKit = (dir, name) => readJson(path.join(dir, name), JSON_MOST, `a ${name}`, { again: true });
const readYml = (dir, name) => yamlTexts(readText(path.join(dir, name), JSON_MOST, `a ${name}`, { again: true }));

// { given, name, site, heading, body, theme, logos, onlyPictures, faults, notes }: `heading`
// and `body` are the names of the brand's fonts, `site` its address for easyfontkit. Without
// a brand folder all is empty and the page is black on white.
function readBrand(given) {
  const none = { given, name: "", site: "", heading: "", body: "", theme: themeOf(), logos: [], onlyPictures: 0, faults: [], notes: [] };
  if (given === null) return none;
  const { fault: missing, dir, names } = filesOf(given);
  if (missing) return { ...none, faults: [fault(missing)] };
  const json = names.includes("brand.json") ? readKit(dir, "brand.json") : {};
  const wrong = `${named(path.join(dir, "brand.json"))} holds no brand; give the folder easybrandkit made`;
  if (!object(json)) return { ...none, faults: [fault(wrong)] };
  const yml = names.includes("_brand.yml") ? readYml(dir, "_brand.yml") : new Map();
  const background = own(json, "background");
  const ground = (typeof background === "string" && parse(background)) || ymlColor(yml, "background");
  const ink = ymlColor(yml, "foreground");
  const typed = (key) => yml.get(`typography.${key}`) || yml.get(`typography.${key}.family`);
  const font = (role, key) => familyOf(own(own(json, "fonts"), role)) || familyOf(typed(key));
  const under = ground || WHITE;
  const isInk = isForWords(ink, under);
  // A foreground that no word has can be the one color of the kit.
  const colors = [...colorsOf(json, yml), ...(ink && !isInk ? [{ hex: ink, role: "" }] : [])];
  const theme = themeOf({ ground, ink, mark: markOf(colors, ground, isInk ? ink : "") });
  return {
    ...none, name: factOf(own(json, "name")) || factOf(yml.get("meta.name")), site: siteOf(json, yml),
    heading: font("heading", "headings"), body: font("body", "base"),
    theme, ...logosOf(dir, json),
    notes: [...(ground ? [] : [note("first", NO_GROUND)]), ...(ink && !isInk ? [notWords(ink, under, theme)] : [])],
  };
}

module.exports = { readBrand, themeOf };
