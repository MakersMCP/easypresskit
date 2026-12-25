"use strict";

// A whole kit out of material with twenty strings in the places where files say more than
// they show: none of them is in any file of the kit, not in its bytes as they lie there, not
// unpacked, not in UTF-16 of either order, not in base64 and not in a name.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");
const { WITHOUT_CHROME } = require("./helpers");
const { material, make, everyFile, unzipped, PHOTO, TALL } = require("./whole");
const made = require("./made-pictures");
const { bought, NAMES, BUYER, woff2 } = require("./made-fonts");
const { box, changed, part, tracks } = require("./made-films");
const { profile, P3, words: profileWords } = require("./made-profiles");
const { app1, exif, jpeg, jpegPart, latin, png, pngPart, somewhere, webp, riffPart, xmp, xmpPart } = made;

// Each has a word of its own, so that a finding says which it was.
const PLANTED = {
  thumb: "THUMB-harrowgate-2286",
  place: "Kerzenhof-Duhn-4471",
  serial: "SN-7740318852-QX",
  maker: "MKN-quillfeather-0932",
  owner: "Ottoline Brackwater",
  computer: "tern-workshop-pc-3",
  history: "HIST-sunken-lane-7715",
  tail: "TAIL-moonstairs-5519",
  pngText: "PNGT-ravenquay-3108",
  pngPacked: "PNGZ-tollgate-6120",
  webpWords: "WXMP-saltmarsh-8443",
  profile: "ICCD-larkspur-1975",
  hidden: "HIDL-price-not-yet-4490",
  id: "IDNM-ottoline-draft-7",
  comment: "CMNT-ask-legal-first-3387",
  inside: "INNR-cellar-door-9072",
  folder: "/home/brackwater/tern/files",
  fileName: "Halvorsen-geheim-2209",
  font: "FNTN-licensed-to-brackwater-6604",
  film: "FILM-quarry-lamp-5023",
};
const SMALL_WEBP = fs.readFileSync(path.join(__dirname, "fixtures", "photo-small.webp"));
const CREDIT = "Ada Lind";
const P = PLANTED;

// Parts put behind the first two bytes of a photo that is one already.
const into = (photo, parts, behind = "") => Buffer.concat([photo.subarray(0, 2), ...parts, photo.subarray(2), latin(behind)]);
const profilePart = (words) => {
  const inside = profile({ ...P3, desc: profileWords(words) }, { behind: words });
  return jpegPart(0xe2, Buffer.concat([latin("ICC_PROFILE\0"), Buffer.from([1, 1]), inside]));
};

function photos() {
  const small = jpeg({ before: [jpegPart(0xfe, latin(P.thumb))] });
  const camera = exif({
    first: [[0x010f, "text", "Acme\0"], [0x013b, "text", `${CREDIT}\0`], [0x013c, "text", `${P.computer}\0`]],
    more: [[0x927c, "bytes", [...latin(P.maker)]], [0xa430, "text", `${P.owner}\0`], [0xa431, "text", `${P.serial}\0`]],
    place: [...somewhere(), [28, "bytes", [...latin(`ASCII\0\0\0${P.place}`)]]],
    copy: [[0x0201, "long", 8], [0x0202, "long", small.length]],
  });
  const adobe = jpegPart(0xee, Buffer.concat([latin("Adobe"), Buffer.from([0, 100, 0, 0, 0, 0, 1]), latin(P.tail)]));
  return {
    "harbour.jpg": into(PHOTO, [
      app1(Buffer.concat([camera, small])),
      xmpPart(xmp(`x:h="${P.history}" x:t="${P.computer}"`)),
      profilePart(P.profile),
    ]),
    [`Kunde-${P.fileName}.jpg`]: into(TALL, [adobe, jpegPart(0xfe, latin(P.comment))], P.tail),
    "screen.png": png({
      w: 900, h: 600, of: (x, y) => [x & 255, y & 255, (x ^ y) & 255],
      before: [
        pngPart("tEXt", latin(`Comment\0${P.pngText}`)),
        pngPart("zTXt", Buffer.concat([latin("Comment\0\0"), zlib.deflateSync(P.pngPacked)])),
        pngPart("eXIf", exif({ first: [[0x0131, "text", `${P.computer}\0`]] })),
      ],
      after: [pngPart("IDAT", latin(P.pngPacked)), pngPart("quAr", latin(P.pngText))],
      behind: P.tail,
    }),
    "meadow.webp": webp({
      body: SMALL_WEBP.subarray(12), w: 820, h: 490, flags: 4,
      more: [riffPart("XMP ", latin(xmp(`x:l="${P.webpWords}"`))), riffPart("ODD ", latin(P.webpWords))],
      behind: P.tail,
    }),
  };
}

const drawing = () => {
  const inside = into(TALL, [app1(exif({ first: [[0x0131, "text", `${P.inside}\0`]] }))]);
  return `<?xml version="1.0"?><!-- ${P.comment} -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
  xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
  viewBox="0 0 120 40" inkscape:export-filename="${P.folder}/logo.png" class="${P.id}">
<title>${P.comment}</title><metadata>${P.owner}</metadata>
<g id="${P.id}" data-name="${P.owner}"><path d="M4 4h32v32h-32z" fill="#1c4e70"/></g>
<g style="display:none;--note:'${P.hidden}'"><text>${P.hidden}</text></g>
<image x="50" y="4" width="24" height="32" xlink:href="data:image/jpeg;base64,${inside.toString("base64")}"/>
</svg>`;
};
const film = () =>
  changed((boxes) => {
    part(boxes, "moov").inside.push({ type: "udta", body: box("\u00a9nam", P.film) }, { type: "GPSm", body: latin(P.place) });
    part([tracks(boxes)[0]], "trak", "mdia", "hdlr").body.write("FILM-quarry", 24, "latin1");
    boxes.push({ type: "free", body: latin(P.film) });
  });

const PRESS = `# Tern One

A lamp for boats that floats when it falls overboard.

## Press contact

Marit de Wolde, founder, press@tern.example

## Facts

- Price: 74 euros

## Pictures

![Boats in the harbor at noon](harbour.jpg)
![The lamp on a jetty](Kunde-${P.fileName}.jpg "Photo: Joost Hak")
![The lamp's app](screen.png)
![A meadow by the water](meadow.webp)

## Logos

![Logo](logo.svg)

## Film

![The lamp in the water](clip.mp4)
`;

function fontFolder() {
  const list = NAMES.map(([id, words]) => [id, words === BUYER ? P.font : words]);
  return {
    "fonts/marlin.woff2": woff2(bought({ list })),
    "fonts/fonts.css": '@font-face{font-family:"Marlin";font-weight:400;src:url("marlin.woff2")}',
    "fonts/fonts.json": JSON.stringify({
      families: [{ name: "Marlin", cssNames: ["Marlin"], roles: ["heading", "body"], license: { status: "commercial", name: "" } }],
    }),
  };
}

// ─── the search ───────────────────────────────────────────────────────────

// The bytes of a file and all that is packed in it, each with where it was.
function* layers(name, bytes, depth = 0) {
  yield [name, bytes];
  if (depth > 3) return;
  const start = bytes.toString("latin1", 0, 4);
  const text = bytes.toString("latin1");
  if (start === "PK\x03\x04")
    for (const [entry, inside] of Object.entries(unzipped(bytes))) yield* layers(`${name}!${entry}`, inside, depth + 1);
  if (start === "%PDF")
    for (const { index, 0: mark } of text.matchAll(/stream\r?\n/g)) yield* unpacked(`${name}#stream`, bytes.subarray(index + mark.length));
  if (start === "\x89PNG") yield* partsOfPng(name, bytes);
  if (start === "wOF2") yield [`${name}#tables`, unbrotli(bytes)];
  for (const [, data] of text.matchAll(/;base64,([A-Za-z0-9+/=]{40,})/g))
    yield* layers(`${name}#data`, Buffer.from(data, "base64"), depth + 1);
}
// What is packed in a part begins behind its name, so each place near its start is tried.
function* partsOfPng(name, bytes) {
  for (let at = 8; at + 12 <= bytes.length; at += 12 + bytes.readUInt32BE(at)) {
    const body = bytes.subarray(at + 8, at + 8 + bytes.readUInt32BE(at));
    for (let from = 0; from < Math.min(body.length, 90); from++)
      if (body[from] === 0x78) yield* unpacked(`${name}#part`, body.subarray(from));
  }
}
function* unpacked(name, bytes) {
  try {
    yield [name, zlib.inflateSync(bytes, { finishFlush: zlib.constants.Z_SYNC_FLUSH })];
  } catch {
    // Nothing is packed there.
  }
}
function unbrotli(font) {
  const size = font.readUInt32BE(20);
  for (let at = font.length - size - 3; at <= font.length - size; at++) {
    try {
      return zlib.brotliDecompressSync(font.subarray(at, at + size));
    } catch {
      // The tables begin a byte or two later.
    }
  }
  return Buffer.alloc(0);
}
const slug = (words) => words.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const ways = (words) => {
  const wide = Buffer.from(words, "utf16le");
  return [Buffer.from(words), wide, Buffer.from(wide).swap16(), Buffer.from(slug(words))];
};

// Every planted string that is in the files, as "string: where".
function findings(files) {
  const found = [];
  for (const [name, content] of Object.entries(files))
    for (const [where, bytes] of layers(name, content))
      for (const [what, words] of Object.entries(PLANTED))
        if (ways(words).some((way) => bytes.includes(way)) || slug(where).includes(slug(words))) found.push(`${what}: ${where}`);
  return [...new Set(found)];
}

test("the search finds each of the twenty in what was given", () => {
  const given = Object.entries({ ...photos(), "logo.svg": drawing(), "clip.mp4": film(), ...fontFolder() });
  const files = Object.fromEntries(given.map(([name, content]) => [name, Buffer.from(content)]));
  const found = new Set(findings(files).map((one) => one.split(":")[0]));
  assert.deepEqual([...found].sort(), Object.keys(PLANTED).sort());
});

test("none of the twenty is in any file of the kit, and the photographer's name stays", { skip: WITHOUT_CHROME, timeout: 120_000 }, () => {
  const files = { "press.md": PRESS, ...photos(), "logo.svg": drawing(), "clip.mp4": film(), ...fontFolder() };
  const at = material("leaks", files);
  const { code, out, err, kit } = make(at, { fonts: "fonts" });
  assert.equal(code, 0, err);
  const got = everyFile(kit);
  // A font goes onto the page as it was given, with the name of who bought it; it is said,
  // and the words themselves are in nothing else.
  const pageFont = Object.keys(got).filter((name) => name.startsWith("press/fonts/"));
  assert.deepEqual(findings(got).filter((one) => !pageFont.some((name) => one.startsWith(`font: ${name}`))), []);
  assert.match(out, /holds the name of who it is licensed to, which goes online with it/);
  assert.match(out, /^ {2}press\/film\/[^ ]+\.mp4: [^,]+, not in the ZIP$/m);
  const photo = got["press/pictures/tern-one-boats-in-the-harbor-at-noon.jpg"];
  assert.ok(photo && photo.includes(CREDIT), Object.keys(got).join(", "));
  // The answer calls a file as press.md does, for whoever wrote it. What lies in the folder
  // calls it as the kit does.
  const shown = `${out}${err}`;
  for (const [what, words] of Object.entries(PLANTED)) assert.equal(shown.includes(words), what === "fileName", what);
  assert.match(got["PRESSKIT.md"].toString(), /did they agree to be shown\? .*tern-one-the-lamp-on-a-jetty\.jpg/);
});
