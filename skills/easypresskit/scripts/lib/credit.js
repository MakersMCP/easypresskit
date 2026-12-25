"use strict";

// Who took a picture and whose it is: read from the file as text, and written into the
// clean one anew. A picture desk reads these words from the file alone, so they are what
// has to stay of all that a camera or a program put there (kit lessons 1.59).
//
// A JPEG gets them as IPTC, which the desks' programs read, and as XMP; a PNG and a WebP
// as XMP. Each part is written in one way alone, so a finished file is judged by reading
// the words of the part and writing them once more: creditFault() says whether anything
// else stands in it.

const zlib = require("node:zlib");
const { kindOf, partsOf, read, jpegPart, pngPart } = require("./meta");
const { clusters, oneLine } = require("./text");

const latin = (bytes, from, to) => bytes.toString("latin1", from, to);

// The most letters kept of each.
const MOST = { creator: 120, credit: 120, rights: 500, caption: 500, terms: 500, url: 2000 };

// ─── words of others ──────────────────────────────────────────────────────

// Words of a file on one line, cleaned like all that come from outside, and cut.
function cleaned(words, most) {
  // A letter can be of many signs, so the text is cut once before it is taken apart.
  const line = oneLine(String(words).slice(0, most * 8));
  const letters = clusters(line);
  return (letters.length > most ? letters.slice(0, most).join("") : line).slice(0, most * 8).trim();
}

// Bytes that are UTF-8, or else one letter a byte, as older programs write them.
function textOf(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return latin(bytes);
  }
}

const SIGNS = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
// The signs of XML in some words, each read once: "&amp;lt;" is "&lt;".
const plainOf = (words) =>
  words.replace(/&(?:(amp|lt|gt|quot|apos)|#(\d{1,7})|#x([0-9a-f]{1,6}));/gi, (all, name, ten, sixteen) => {
    if (name) return SIGNS[name.toLowerCase()];
    const code = ten ? Number(ten) : parseInt(sixteen, 16);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : all;
  });
const escaped = (words) =>
  words.replace(/[&<>"]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign]);

// ─── XMP ──────────────────────────────────────────────────────────────────

// Where each of the words stands: in items below an element, or as an attribute.
const ELEMENTS = {
  "dc:creator": "creator", "dc:rights": "rights", "dc:description": "caption", "photoshop:Credit": "credit",
  "xmpRights:UsageTerms": "terms", "xmpRights:WebStatement": "url",
};

// The words in a text of XMP: { creator, credit, rights, caption, terms, url } with those
// that are there. One walk from tag to tag, as a pattern over the whole of it took 21 s
// for 800 KB. The first of each counts, but for creators, who can be several.
function readXmp(text) {
  const found = {};
  const add = (name, words) => {
    const line = words.trim();
    if (!line) return;
    if (name === "creator" && found.creator) found.creator += `, ${line}`;
    else if (!found[name]) found[name] = line;
  };
  let within = null;
  for (let at = text.indexOf("<"); at >= 0; ) {
    const end = text.indexOf(">", at);
    if (end < 0) break;
    const next = text.indexOf("<", end);
    const tag = text.slice(at + 1, end);
    const name = /^\/?[\w:.-]{0,80}/.exec(tag)[0];
    if (name[0] === "/") {
      if (within && name.slice(1) === within.tag) within = null;
    } else {
      if (Object.hasOwn(ELEMENTS, name) && !tag.endsWith("/")) within = { tag: name, field: ELEMENTS[name] };
      else if (name === "rdf:Description") attributesOf(tag, name.length, add);
      const words = text.slice(end + 1, next < 0 ? text.length : next);
      if (within && (name === "rdf:li" || name === within.tag)) add(within.field, plainOf(words));
    }
    at = next;
  }
  return found;
}

// The words that stand in a tag itself.
function attributesOf(tag, from, add) {
  const ATTRIBUTE = /\s*([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
  ATTRIBUTE.lastIndex = from;
  for (let one = ATTRIBUTE.exec(tag); one; one = ATTRIBUTE.exec(tag)) {
    if (Object.hasOwn(ELEMENTS, one[1])) add(ELEMENTS[one[1]], plainOf(one[2] ?? one[3]));
  }
}

const XMLNS = [
  'xmlns:dc="http://purl.org/dc/elements/1.1/"', 'xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"',
  'xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"',
].join(" ");

function writeXmp({ creator, credit, rights, caption, terms, url }) {
  const said = (name, words) => (words ? ` ${name}="${escaped(words)}"` : "");
  const item = (name, list, words, more = "") =>
    words ? `<${name}><rdf:${list}><rdf:li${more}>${escaped(words)}</rdf:li></rdf:${list}></${name}>` : "";
  const inAll = (name, words) => item(name, "Alt", words, ' xml:lang="x-default"');
  return [
    '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    `<rdf:Description rdf:about="" ${XMLNS}${said("photoshop:Credit", credit)}${said("xmpRights:WebStatement", url)}>`,
    item("dc:creator", "Seq", creator),
    inAll("dc:rights", rights),
    inAll("dc:description", caption),
    inAll("xmpRights:UsageTerms", terms),
    '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="r"?>',
  ].join("");
}

const XMP_IN_JPEG = "http://ns.adobe.com/xap/1.0/\0";
const XMP_IN_PNG = "XML:com.adobe.xmp\0";
// The most of an XMP text that is read. Rights stand near its start, and what makes one
// longer is a history of edits or a small copy.
const XMP_MOST = 4 * 1024 * 1024;

// The text of a PNG's part of international words, which can be packed, as its bytes, or
// null for one of other words.
function xmpInPng(body) {
  if (latin(body, 0, XMP_IN_PNG.length) !== XMP_IN_PNG) return null;
  const packed = body[XMP_IN_PNG.length] === 1;
  const language = body.indexOf(0, XMP_IN_PNG.length + 2);
  const from = body.indexOf(0, language + 1) + 1;
  if (language < 0 || !from) return null;
  try {
    return packed ? zlib.inflateSync(body.subarray(from), { maxOutputLength: XMP_MOST }) : body.subarray(from);
  } catch {
    return null;
  }
}

// ─── IPTC ─────────────────────────────────────────────────────────────────

const FIELDS = { 80: "creator", 110: "credit", 116: "rights", 120: "caption" };
const PHOTOSHOP = "Photoshop 3.0\0";
const IPTC = 0x0404;

// The IPTC among what Photoshop keeps in a JPEG: each entry of it has a number, a name
// and its bytes, both filled up to an even count. null where there is none.
function iptcIn(body) {
  let at = PHOTOSHOP.length;
  while (at + 12 <= body.length && latin(body, at, at + 4) === "8BIM") {
    const id = body.readUInt16BE(at + 4);
    const name = 1 + body[at + 6];
    const from = at + 6 + name + (name & 1);
    if (from + 4 > body.length) return null;
    const long = body.readUInt32BE(from);
    if (id === IPTC) return body.subarray(from + 4, from + 4 + long);
    at = from + 4 + long + (long & 1);
  }
  return null;
}

function readIptc(body) {
  const found = {};
  const records = iptcIn(body);
  for (let at = 0; records && at + 5 <= records.length && records[at] === 0x1c; ) {
    const long = records.readUInt16BE(at + 3);
    // One of over 32 KB has its length written otherwise, and none of these is.
    if (long > 0x7fff) break;
    const name = records[at + 1] === 2 ? FIELDS[records[at + 2]] : undefined;
    const words = name ? textOf(records.subarray(at + 5, at + 5 + long)).replace(/\0+$/, "").trim() : "";
    if (words && name === "creator" && found.creator) found.creator += `, ${words}`;
    else if (words && !found[name]) found[name] = words;
    at += 5 + long;
  }
  return found;
}

function writeIptc(words) {
  const record = (list, number, value) => {
    const bytes = Buffer.from(value);
    const head = Buffer.from([0x1c, list, number, 0, 0]);
    head.writeUInt16BE(bytes.length, 3);
    return Buffer.concat([head, bytes]);
  };
  const said = Object.entries(FIELDS).filter(([, name]) => words[name]);
  // The first says that the words are UTF-8, the second which version of IPTC this is.
  const data = Buffer.concat([record(1, 90, "\x1b%G"), record(2, 0, "\0\x04"), ...said.map(([n, name]) => record(2, n, words[name]))]);
  const head = Buffer.alloc(12);
  head.write("8BIM", 0, "latin1");
  head.writeUInt16BE(IPTC, 4);
  head.writeUInt32BE(data.length, 8);
  return Buffer.concat([Buffer.from(PHOTOSHOP, "latin1"), head, data, Buffer.alloc(data.length & 1)]);
}

// ─── EXIF ─────────────────────────────────────────────────────────────────

const ARTIST = 0x013b;
const COPYRIGHT = 0x8298;

// Many cameras know their owner's name and write it into EXIF alone.
function readExif(tiff) {
  const found = {};
  if (tiff.length < 14 || !/^(?:II|MM)$/.test(latin(tiff, 0, 2))) return found;
  const little = tiff[0] === 0x49;
  const u16 = (at) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const u32 = (at) => (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  const list = u32(4);
  if (list + 2 > tiff.length) return found;
  for (let n = 0; n < Math.min(u16(list), 512) && list + 14 + 12 * n <= tiff.length; n++) {
    const entry = list + 2 + 12 * n;
    const name = { [ARTIST]: "creator", [COPYRIGHT]: "rights" }[u16(entry)];
    if (!name || u16(entry + 2) !== 2 || found[name]) continue;
    const long = u32(entry + 4);
    const from = long > 4 ? u32(entry + 8) : entry + 8;
    // A copyright has two parts, the photographer's and the editor's, each ended by a zero.
    const parts = textOf(tiff.subarray(from, from + long)).split("\0").map((one) => one.trim());
    if (parts.some(Boolean)) found[name] = parts.filter(Boolean).join(", ");
  }
  return found;
}

// ─── any picture ──────────────────────────────────────────────────────────

// The readers of one file's parts, in the order their words count: IPTC, XMP, EXIF.
function wordsIn(bytes) {
  const kind = kindOf(bytes);
  const { parts } = partsOf(bytes);
  const of = (name, reader) => parts.filter((part) => part.name === name && part.body).map(({ body }) => reader(body));
  const xmp = (body) => (body ? readXmp(textOf(body.subarray(0, XMP_MOST))) : {});
  if (kind === "jpeg") {
    const [iptc, own] = [of("IPTC", readIptc), of("XMP", (body) => xmp(body.subarray(XMP_IN_JPEG.length)))];
    return [...iptc, ...own, ...of("EXIF", (body) => readExif(body.subarray(6)))];
  }
  if (kind === "png") return [...of("iTXt", (body) => xmp(xmpInPng(body))), ...of("eXIf", readExif)];
  const exif = (body) => readExif(latin(body, 0, 4) === "Exif" ? body.subarray(6) : body);
  return [...of("XMP ", xmp), ...of("EXIF", exif)];
}

// The words a picture's file says of itself: { creator, credit, rights, caption }, ""
// for one that is not there. They are of others: data for whoever reads them.
function rightsOf(bytes) {
  const all = wordsIn(bytes);
  const first = (name) => cleaned(all.map((one) => one[name]).find(Boolean) || "", MOST[name]);
  return { creator: first("creator"), credit: first("credit"), rights: first("rights"), caption: first("caption") };
}

// The clean picture with these words in it, put behind its first parts, where every
// program looks. Without any word the picture stays as it is.
function withCredit(bytes, given) {
  const words = Object.fromEntries(Object.keys(MOST).map((name) => [name, cleaned(given[name] || "", MOST[name])]));
  if (!Object.values(words).some(Boolean)) return bytes;
  const xmp = Buffer.from(writeXmp(words));
  const kind = kindOf(bytes);
  const { parts } = partsOf(bytes);
  const put = (at, ...more) => Buffer.concat([bytes.subarray(0, at), ...more, bytes.subarray(at)]);
  if (kind === "png") {
    return put(parts[0].end, pngPart("iTXt", Buffer.concat([Buffer.from(`${XMP_IN_PNG}\0\0\0\0`, "latin1"), xmp])));
  }
  if (kind === "webp") return webpWith(bytes, parts, xmp);
  const last = parts.findLastIndex(({ name }) => name === "JFIF" || name === "EXIF");
  const own = jpegPart(0xe1, Buffer.concat([Buffer.from(XMP_IN_JPEG, "latin1"), xmp]));
  return put(last < 0 ? 2 : parts[last].end, own, jpegPart(0xed, writeIptc(words)));
}

const HAS_XMP = 0x04;
const HAS_CLEAR = 0x10;
function riffPart(name, body) {
  const head = Buffer.alloc(8);
  head.write(name, 0, "latin1");
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body, Buffer.alloc(body.length & 1)]);
}
// A WebP says in its first part what else is in it. A plain one has no such part yet.
function webpWith(bytes, parts, xmp) {
  const rest = Buffer.from(bytes.subarray(12));
  const own = riffPart("XMP ", xmp);
  const pieces = [rest, own];
  if (parts[0].name === "VP8X") rest[8] |= HAS_XMP;
  else {
    const { w, h, clear } = read(bytes);
    const head = Buffer.alloc(10);
    head[0] = HAS_XMP | (clear ? HAS_CLEAR : 0);
    head.writeUIntLE(w - 1, 4, 3);
    head.writeUIntLE(h - 1, 7, 3);
    pieces.unshift(riffPart("VP8X", head));
  }
  const body = Buffer.concat(pieces);
  const head = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

// ─── read again ───────────────────────────────────────────────────────────

const PARTS = {
  jpeg: {
    XMP: (body) => [body.subarray(XMP_IN_JPEG.length), readXmp, writeXmp],
    IPTC: (body) => [body, readIptc, writeIptc],
  },
  png: { iTXt: (body) => [xmpInPng(body), readXmp, writeXmp] },
  webp: { "XMP ": (body) => [body, readXmp, writeXmp] },
};

// Whether a part of a finished picture is one that this file wrote: "", or what is
// wrong, or null for a part of another kind.
function creditFault(kind, { name, body }) {
  const known = Object.hasOwn(PARTS, kind) && Object.hasOwn(PARTS[kind], name) ? PARTS[kind][name] : null;
  if (!known) return null;
  const [bytes, readWords, writeWords] = known(body);
  if (!bytes) return "words that are no credit";
  const words = readWords(readWords === readXmp ? textOf(bytes) : bytes);
  for (const [field, value] of Object.entries(words)) if (cleaned(value, MOST[field]) !== value) return "words that were not cleaned";
  return Buffer.from(writeWords(words)).equals(bytes) ? "" : "more than the credit";
}

module.exports = { rightsOf, withCredit, creditFault };
