"use strict";

// lib/stand.js: the computer's own fonts on paper and in the pictures to look at. A word comes
// in one font and each accent over its letter, also where the computer's first font is one made
// for Japanese, and the page on the web asks for the families it always asked for.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { dir, LIB, WITHOUT_CHROME } = require("./helpers");
const { within } = require("./chrome-helpers");
const { TTF, blank, fontOf, names, tables } = require("./made-fonts");
const { PHOTO, material, make, well, lineWith, everyFile } = require("./whole");
const { studio } = require(path.join(LIB, "chrome"));
const { stackOf, withSigns, withoutLetters } = require(path.join(LIB, "fonts"));
const { fontsDrawn } = require(path.join(LIB, "stand"));

// A computer that has only the fonts of these families, the first one before all others: the
// path of its fontconfig file, or null where a family is not here.
function computerWith(name, ...families) {
  const at = path.join(dir, name);
  fs.mkdirSync(path.join(at, "fonts"), { recursive: true });
  for (const family of families) {
    for (const weight of ["regular", "bold"]) {
      const { stdout } = spawnSync("fc-list", [`${family}:${weight}:slant=0:width=100`, "file", "family"], { encoding: "utf8" });
      // Of a family with one name alone, and of one in a collection whichever name it has there.
      const found = String(stdout || "").split("\n").map((line) => line.split(": "));
      const file = found.find(([, names]) => names && names.split(",").includes(family));
      if (!file) return null;
      const link = path.join(at, "fonts", path.basename(file[0]));
      if (!fs.existsSync(link)) fs.symlinkSync(file[0], link);
    }
  }
  return confOf(at, families[0]);
}
// The fontconfig file of the fonts in `at`, the family `first` before all others.
function confOf(at, first) {
  const conf = path.join(at, "fonts.conf");
  fs.writeFileSync(conf, `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig><dir>${at}/fonts</dir><cachedir>${at}/cache</cachedir>
<match target="pattern"><edit name="family" mode="append_last" binding="strong"><string>${first}</string></edit></match>
</fontconfig>
`);
  return conf;
}
const JAPANESE = "Noto Sans CJK JP";
const WITH_ALL = ["Noto Sans", "DejaVu Sans", "Liberation Sans"].find((family) => computerWith(`only ${family}`, family));
const chrome = {
  skip: WITHOUT_CHROME || (!(WITH_ALL && computerWith("japanese", JAPANESE)) && "the two fonts are not here"),
  timeout: 240_000,
};
const only = path.join(dir, `only ${WITH_ALL}`, "fonts.conf");
const japanese = path.join(dir, "japanese", "fonts.conf");

// Turkish, of which the Japanese font has some letters, and Polish, whose accents it sets
// beside them.
const TURKISH = {
  "press.md": `# İğde Şerbeti

Şişede on iki ay dayanan, şekeri azaltılmış iğde şerbeti.

## Basın iletişim

Şule Işıkgün, kurucu, basin@igdeserbeti.example

## Bilgiler

- Satış yeri: İzmir, Eskişehir ve Muğla
- Üretim yeri: Ödemiş, İzmir

## Görseller

![Şişe, İzmir'de bir çarşının önünde](a.jpg)
`,
  "release.md": "İzmir, 1 Şubat 2027\n\n# İğde Şerbeti satışa çıkıyor\n\nŞişe İzmir'de, Ödemiş'te dolduruluyor.\n",
  "a.jpg": PHOTO,
};
const POLISH = {
  "press.md": `# Źródło Ćmy

Lampka nocna, która świeci ciepłym światłem i gaśnie sama o świcie.

## Press contact

Łucja Żółć, założycielka, prasa@zrodlocmy.example

## Facts

- Miejsce sprzedaży: Kraków, Łódź i Gdańsk
- Rok założenia: 2023

## Pictures

![Lampka na półce późnym wieczorem](a.jpg)
`,
  "release.md": "Kraków, 1 lutego 2027\n\n# Źródło Ćmy trafia do sprzedaży\n\nPowstaje w Oświęcimiu, każdą część można wymienić.\n",
  "a.jpg": PHOTO,
};

// How many pixels of two pictures are clearly of another color, but for the words that page.jpg
// has of its own above the two columns.
async function differing(one, other) {
  const browser = await studio();
  const files = { "0.jpg": { bytes: one, mime: "image/jpeg" }, "1.jpg": { bytes: other, mime: "image/jpeg" } };
  const page = await browser.openPage('<!doctype html><img src="0.jpg"><img src="1.jpg">', { width: 800, height: 600, files });
  try {
    return await page.evaluate(`(async () => {
      const [one, other] = await Promise.all([...document.images].map(async (image) => {
        await image.decode();
        const pen = new OffscreenCanvas(image.naturalWidth, image.naturalHeight).getContext("2d");
        pen.drawImage(image, 0, 0);
        return pen.getImageData(0, 60, image.naturalWidth, image.naturalHeight - 60).data;
      }));
      if (one.length !== other.length) return -1;
      return one.filter((value, at) => Math.abs(value - other[at]) > 90).length;
    })()`);
  } finally {
    await page.close();
    await browser.close();
  }
}

for (const [name, files, lang] of [["a Turkish", TURKISH, "tr"], ["a Polish", POLISH, "pl"]]) {
  test(`${name} kit is printed and shown as on a computer with every accent where the first font is one made for Japanese`, chrome, async () => {
    const at = material(name, files);
    const both = computerWith("both", JAPANESE, WITH_ALL);
    const [mixed, whole] = [["mixed", both], ["whole", only]].map(([out, conf]) => {
      const run = well(make(at, { release: "release.md", lang, out }, { env: { FONTCONFIG_FILE: conf } }));
      assert.deepEqual(lineWith(run.out, "accent"), []);
      return everyFile(run.kit);
    });
    const papers = Object.keys(whole).filter((file) => file.endsWith(".pdf"));
    assert.equal(papers.length, 2);
    for (const file of papers) assert.ok(mixed[file].equals(whole[file]), file);
    assert.equal(await differing(mixed["page.jpg"], whole["page.jpg"]), 0);
    // The page itself is the same everywhere, and asks for the reader's own first font.
    assert.ok(mixed["press/press.css"].equals(whole["press/press.css"]));
    assert.match(mixed["press/press.css"].toString(), /\/1\.58 system-ui,/);
  });
}

const NO_FONTS = { faces: [], head: null, body: null };
async function askedOn(conf, words, { fonts = NO_FONTS, ...more } = {}) {
  return within({ FONTCONFIG_FILE: conf }, async () => {
    const browser = await studio();
    try {
      return await withoutLetters(browser, fonts, words, more);
    } finally {
      await browser.close();
    }
  });
}
const standOn = async (...given) => (await askedOn(...given)).stand;

test("the computer's first font stays where it has all letters, and a font of the kit is asked for those it lacks alone", chrome, async () => {
  const both = computerWith("both", JAPANESE, WITH_ALL);
  const first = { whole: false, beside: [] };
  assert.deepEqual(await standOn(both, "Made by hand, 89 euros"), first);
  assert.deepEqual(await standOn(only, "Źródło Ćmy, İğde Şerbeti"), first);
  assert.deepEqual(await standOn(both, "\u4e8c\u3064\u306e\u706f", { lang: "ja" }), first);
  assert.deepEqual(await standOn(both, "İğde Şerbeti"), { whole: true, beside: [] });
  // Signs no word is spelled with, which the first font leaves to another, set nothing in one more.
  assert.deepEqual(await standOn(computerWith("latin first", WITH_ALL, JAPANESE), "Tidewell Ⅳ, Ａ, 5 ㎏"), first);
  const marlin = { family: "Marlin", weight: 700 };
  const face = { family: "Marlin", bytes: TTF, format: "truetype", ext: "ttf", mime: "font/ttf", file: "a.ttf", weight: [400], range: [], css: "" };
  const fonts = { faces: [face], head: marlin, body: marlin };
  assert.deepEqual(await standOn(both, "Water", { fonts }), first);
  // Where the font cannot go into a PDF, the computer's own draws all of it there.
  assert.deepEqual(await standOn(both, "Water, İğde", { fonts, paper: NO_FONTS }), { whole: true, beside: [] });
});

test("where no font of the computer sets the accents over their letters, that is told with what to give", chrome, async () => {
  assert.deepEqual(await standOn(japanese, "Nic świeżo"), { whole: true, beside: ["ś", "ż"] });
  const kit = material("beside", {
    "press.md": "# Nic\n\nNic tu nie jest świeże.\n\n## Press contact\n\nJan Nowak, prasa@nic.example\n\n## Facts\n\n- Rok: 2023\n",
  });
  const run = well(make(kit, { lang: "pl" }, { env: { FONTCONFIG_FILE: japanese } }));
  assert.deepEqual(lineWith(run.out, "accent"), [
    'In the PDFs and in page.jpg the font of this computer sets the accent of "ś" and "ż" beside the letter. ' +
      'Give "fonts", a folder easyfontkit made of a family with these letters.',
  ]);
  assert.ok(run.out.indexOf("Read these first") < run.out.indexOf("the accent of"));
});

// ─── signs with a stroke ──────────────────────────────────────────────────

const NOTO = "Noto Sans";
const DEJAVU = "DejaVu Sans";
const signsHere = {
  skip: WITHOUT_CHROME || (!(computerWith("signs", NOTO, DEJAVU) && computerWith("no signs", NOTO)) && "the two fonts are not here"),
  timeout: 240_000,
};
const [withSignsHere, withoutSigns] = ["signs", "no signs"].map((name) => path.join(dir, name, "fonts.conf"));
const fontsIn = (css) => [...css.matchAll(/local\("([^"]+)"\);font-weight:(\d+);unicode-range:([^}]+)/g)].map(([, ...told]) => told.join(" "));

test("a sign with a stroke is drawn in one piece by a font that has it so, also between a kit's own letters, and the words keep their font",
  signsHere, async () => {
    const { signs } = await askedOn(withSignsHere, "Busy ≠ done, 3 ≯ 5, Ⅳ");
    assert.deepEqual(fontsIn(signs.css), [
      "DejaVuSans 400 U+2260", "DejaVuSans-Bold 700 U+2260", "DejaVuSans 400 U+226f,U+226e", "DejaVuSans-Bold 700 U+226f,U+226e",
    ]);
    assert.equal(withSigns(stackOf(null, "en"), signs), `"easypresskit sign 2260 1","easypresskit sign 226f 1",${stackOf(null, "en")}`);
    assert.deepEqual(signs.apart, []);
    // A font of the caller's that sets the stroke beside the sign, under another name.
    const files = path.join(dir, "no signs", "fonts");
    const bytes = fs.readFileSync(path.join(files, fs.readdirSync(files).find((name) => !/bold/i.test(name))));
    const marlin = { family: "Marlin", weight: 400 };
    const face = { family: "Marlin", bytes, format: "truetype", ext: "ttf", mime: "font/ttf", file: "a.ttf", weight: [400], range: [], css: "" };
    const own = (await askedOn(withSignsHere, "Busy ≠ done", { fonts: { faces: [face], head: marlin, body: marlin } })).signs;
    assert.deepEqual(Object.keys(own.names), [stackOf(marlin, "en")]);
    assert.ok(fontsIn(own.css).includes("DejaVuSans 400 U+2260"), own.css);
    // One that has it whole keeps it, and words with no such sign ask for nothing.
    assert.deepEqual((await askedOn(only, "Busy, done")).signs, { css: "", names: {}, apart: [] });
    assert.equal((await askedOn(computerWith("dejavu", DEJAVU), "Busy ≠ done")).signs.css, "");
  });

const LIBERATION = "Liberation Sans";
test("two signs in one line are both drawn whole where a font with a bold face has the one and a font without has the other",
  { ...signsHere, skip: signsHere.skip || (!computerWith("two", NOTO, LIBERATION) && "Liberation Sans is not here") }, async () => {
    // Liberation Sans has ≠ and no ≯. The regular DejaVu Sans, which has both, is there as the font Windows has for signs.
    const conf = computerWith("two", NOTO, LIBERATION);
    const files = path.join(dir, "signs", "fonts");
    const dejavu = fs.readFileSync(path.join(files, fs.readdirSync(files).find((name) => /dejavu/i.test(name) && !/bold/i.test(name))));
    const body = names([[1, "Segoe UI Symbol"], [2, "Regular"], [4, "Segoe UI Symbol"], [6, "SegoeUISymbol"]]);
    const symbol = fontOf(tables(dejavu).map((one) => (one.tag === "name" ? { ...one, body } : one)));
    fs.writeFileSync(path.join(path.dirname(conf), "fonts", "symbol.ttf"), symbol);
    const { signs } = await askedOn(conf, "Two ≠ one ≯ three");
    const lines = await within({ FONTCONFIG_FILE: conf }, async () => {
      const browser = await studio();
      try {
        const styles = `${signs.css} p{font-family:${withSigns(stackOf(null, "en"), signs)}}`;
        const page = await browser.openPage(
          `<!doctype html><meta charset="utf-8"><style>${styles}</style><p style="font-weight:400">≠≯</p><p style="font-weight:700">≠≯</p>`,
          { width: 800, height: 600, files: {} },
        );
        await page.evaluate("document.body.getBoundingClientRect().width");
        return await fontsDrawn(page, "p");
      } finally {
        await browser.close();
      }
    });
    const drawn = lines.map((fonts) => fonts.map(({ postScriptName, glyphCount }) => `${postScriptName} ${glyphCount}`).sort());
    assert.deepEqual(drawn, [["LiberationSans 1", "SegoeUISymbol 1"], ["LiberationSans-Bold 1", "SegoeUISymbol 1"]]);
  });

test("a ≠ is whole on paper and in page.jpg, the page asks for no other font, and where no font has it that is told", signsHere, async () => {
  const words = {
    "press.md": "# Busy ≠ done\n\nA board for shifts, 3 ≯ 5.\n\n## Press contact\n\nAda Lind, ada@hopla.example\n\n## Facts\n\n- Rule: Busy ≠ done\n",
    "release.md": "Utrecht, 1 February 2027\n\n# Busy ≠ done\n\nA board for shifts, 3 ≯ 5.\n",
  };
  // As text copied out of a PDF can have it, "=" and the stroke by themselves, but in the title, which the PDF keeps as it was given.
  const inParts = (text) => text.replace(/^[^#\n].*/gm, (line) => line.replaceAll("≠", "=\u0338").replaceAll("≯", ">\u0338"));
  const parted = Object.fromEntries(Object.entries(words).map(([name, text]) => [name, inParts(text)]));
  const [mended, inTwo, beside] = [
    ["mended", withSignsHere, words], ["in-two", withSignsHere, parted], ["beside", withoutSigns, words],
  ].map(([out, conf, texts]) => {
    const at = material(`busy ${out}`, texts);
    const run = well(make(at, { release: "release.md", lang: "en", out }, { env: { FONTCONFIG_FILE: conf } }));
    return { files: everyFile(run.kit), told: lineWith(run.out, "the stroke of") };
  });
  const papers = Object.keys(mended.files).filter((file) => file.endsWith(".pdf"));
  assert.equal(papers.length, 2);
  for (const file of papers) {
    assert.match(mended.files[file].toString("latin1"), /DejaVuSans/, file);
    assert.doesNotMatch(beside.files[file].toString("latin1"), /DejaVuSans/, file);
  }
  assert.ok(await differing(mended.files["page.jpg"], beside.files["page.jpg"]) !== 0);
  assert.ok(mended.files["press/press.css"].equals(beside.files["press/press.css"]));
  assert.equal(await differing(inTwo.files["page.jpg"], mended.files["page.jpg"]), 0);
  for (const file of papers) assert.ok(inTwo.files[file].equals(mended.files[file]), file);
  assert.deepEqual([mended.told, inTwo.told, beside.told], [[], [], [
    'In the PDFs and in page.jpg the stroke of "≠" and "≯" stands beside the sign, as no font here has it in one piece. ' +
      'Give "fonts", a folder easyfontkit made of a family that has it so.',
  ]]);
});

test("a sign that looks like the box of the first font, and that another font has, is not refused", chrome, async () => {
  const at = path.join(dir, "blank");
  fs.mkdirSync(path.join(at, "fonts"), { recursive: true });
  fs.writeFileSync(path.join(at, "fonts", "one.ttf"), blank("Blank One"));
  fs.writeFileSync(path.join(at, "fonts", "two.ttf"), blank("Blank Two", "⌘"));
  assert.deepEqual((await askedOn(confOf(at, "Blank One"), "⌘")).none, []);
  assert.deepEqual((await askedOn(confOf(at, "Blank One"), "⌥")).none, ["⌥"]);
});

test("the families with every accent stand behind the kit's own font, before those of a language, and behind those for Arabic and Hebrew", () => {
  const whole = '"Noto Sans","DejaVu Sans","Liberation Sans",Arial,';
  assert.ok(stackOf({ family: "Marlin" }, "tr", { whole: true }).startsWith(`"Marlin",${whole}system-ui,`));
  assert.ok(stackOf(null, "ja", { whole: true }).startsWith(`${whole}"Hiragino Sans",`));
  assert.match(stackOf(null, "ar", { whole: true }), /^"Noto Sans Arabic",.*"Segoe UI","Noto Sans","DejaVu Sans",.*system-ui,/);
  assert.ok(stackOf(null, "he", { whole: true }).startsWith(`"Noto Sans Hebrew","Arial Hebrew",${whole}`));
  assert.ok(!stackOf(null, "tr").includes("Noto Sans"));
});
