"use strict";

// Words longer than any line, wherever a person writes one: they are broken where their place
// ends, on the page, the fact sheet and the release, and nothing beside them moves.

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { LIB, WITHOUT_CHROME } = require("./helpers");
const { material, make, well, everyFile, smallKit, SMALL, PHOTO, TALL, LOGO } = require("./whole");
const { checkPdf } = require(path.join(LIB, "verify"));

const chrome = { skip: WITHOUT_CHROME, timeout: 240_000, concurrency: 2 };
const LETTERS = {
  de: "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft",
  ar: "مستشفياتناوالمدارسوالبيوتالكبيرة",
  ja: "自転車のライトは夕暮れになると自動的に点灯し車輪で充電されます",
};
// No two of them alike, as none of the user's are: `at` letters are left out in front.
const wordOf = (lang, long, at = 0) => [...LETTERS[lang].repeat(Math.ceil((long + at) / 20) + 1)].slice(at, at + long).join("");

// A press.md and a release with one such word in every place that takes one, as long as it may
// be there and at most `most` letters.
function words(lang, most, only = "") {
  let count = 0;
  const long = (place, bound, other) => (!only || only === place ? `${wordOf(lang, Math.min(bound, most) - 2, ++count)}${count + 10}` : other);
  const press = `# ${long("name", 60, "Lanternfish One")}

${long("line", 240, "A bicycle light that switches itself on at dusk.")}

## Press contact

${long("contact", 60, "Marit de Wolde")}, press@lanternfish.example, +31 30 123 45 67

## Facts

- ${long("label", 60, "Price")}: 89 euros
- Weight: ${long("value", 240, "92 grams")}

## Pictures

![${long("caption", 300, "On a handlebar at dusk")}](a.jpg "Photo: ${long("credit", 100, "Joost Hak")}")
![By a canal](b.jpg)

## Logos

![Logo](logo.svg)

## Texts

${long("text", 2900, "It lights up at dusk.")}

- ${long("item", 2900, "One")}

## People

### Ada Lind, ${long("role", 60, "engineer")}

${long("person", 3000, "She made it.")}

## Quotes

> ${long("quote", 3000, "Nobody thinks about their light.")}
> - Ada Lind
`;
  const release = `# ${long("headline", 200, "The light that needs no hand")}

${long("sentence", 240, "It is charged by the wheel.")}

UTRECHT, 1 February 2027. ${long("paragraph", 1400, "The light is here.")}

- ${long("point", 600, "One")}
`;
  return { "press.md": press, "release.md": release, "a.jpg": PHOTO, "b.jpg": TALL, "logo.svg": LOGO };
}

// Whether this computer has a font for `lang`, by its own list of them. macOS and Windows have no
// fc-list, and a font for each language here.
function hasFont(lang) {
  const { status, stdout } = spawnSync("fc-list", [`:lang=${lang}`, "file"], { encoding: "utf8" });
  return status !== 0 || stdout.trim() !== "";
}

test("a word of 60, 300 or 3,000 letters in any place is broken there, and every line of the kit is whole", chrome, async (t) => {
  const cases = [["de", 60], ["de", 3000], ["ar", 300], ["ar", 3000], ["ja", 3000]];
  await Promise.all(cases.map(([lang, most]) => t.test(`${lang} ${most}`, () => {
    const at = material(`long-${lang}-${most}`, words(lang, most));
    const run = make(at, { release: "release.md", lang });
    // GitHub's machines have no Japanese letters: such a run says so and makes nothing.
    if (!hasFont(lang)) {
      assert.deepEqual([run.code, fs.existsSync(run.kit)], [2, false], run.err);
      assert.match(run.err, /no font of this computer has "\u8ee2", "\u8eca", .* and \d+ more letters, which would stand there as a box/);
      return;
    }
    // Each page and each PDF is looked at by the run itself: one that is cut anywhere ends it.
    const { kit } = well(run);
    assert.ok(fs.existsSync(path.join(kit, "presskit.json")));
  })));
});

test("a firm with a long name that answers the press and took the pictures too is no fault of the page", chrome, () => {
  const firm = "Verkehrsgesellschaft Lindental";
  const press = SMALL.replace("Joost Hak", firm).replace("Marit de Wolde, founder", firm);
  well(make(smallKit("firm", press), { lang: "de" }));
});

test("a word of its own for the day, longer than the line beside the headings, is broken and takes no room", chrome, () => {
  const asOf = "Datenschutzgrundverordnungsstandtage {date}";
  const { kit } = well(make(smallKit("day", SMALL), { labels: [`asOf: ${asOf}`] }));
  assert.ok(everyFile(kit)["press/index.html"].includes("Datenschutzgrundverordnungsstandtage"));
});

test("one long word takes no room from the contact beside it on the fact sheet", chrome, () => {
  for (const place of ["text", "contact", "person"]) {
    const { kit } = well(make(material(`long-${place}`, words("de", 300, place)), { release: "release.md", lang: "de" }));
    const files = everyFile(kit);
    const [sheet] = Object.keys(files).filter((name) => /datenblatt|sheet/.test(name) && name.endsWith(".pdf"));
    const { faults } = checkPdf(files[sheet], { pages: 1, paper: "a4", words: ["press@lanternfish.example", "+31 30 123 45 67", "92 grams"] });
    assert.deepEqual(faults, []);
  }
});

// The pages of a PDF as checkPdf reads them: number and foot before the words or behind, or, as
// of a release from right to left, the foot first and the number the other way about.
const FOOT = "Pressemitteilung: Das Licht am Rad";
const WAYS = {
  before: (words, number, all) => `${number}\n/\n${all}\n${FOOT}\n${words}`,
  behind: (words, number, all) => `${words}\n${FOOT}\n${number} / ${all}`,
  turned: (words, number, all) => `${FOOT}\n${all}\n/\n${number}\n${words}`,
};
const paged = (parts, way = WAYS.before) => parts.map((words, at) => ({ words: way(words, at + 1, parts.length) }));

test("a line of a release that runs over two pages in one word is found on both, and one that lacks a piece is not", () => {
  const line = wordOf("de", 3000);
  const { notIn } = require(path.join(LIB, "verify"));
  for (const way of Object.values(WAYS)) {
    const missing = (parts) => notIn(paged(parts, way), [line], FOOT).length;
    assert.equal(missing([`Kopf\n${line.slice(0, 1700)}`, line.slice(1700, 2900), `${line.slice(2900)}\nEnde`]), 0);
    // A few letters at the foot of a page, as a line of Japanese has them where it began late.
    assert.equal(missing([`Kopf ${line.slice(0, 2)}`, line.slice(2)]), 0);
    assert.equal(missing([`Kopf ${line.slice(0, 1700)}`, `${line.slice(1730)} Ende`]), 1);
    assert.equal(missing([`Kopf ${line.slice(0, 1700)} Ende`, line.slice(1700)]), 1);
    assert.equal(missing([line.slice(0, 1700), "Ende"]), 1);
  }
});

test("a short line that stands nowhere is not put together from letters of several pages", () => {
  const { notIn } = require(path.join(LIB, "verify"));
  const example = path.join(__dirname, "..", "example");
  const words = fs.readdirSync(example).filter((name) => name.endsWith(".md")).map((name) => fs.readFileSync(path.join(example, name), "utf8")).join("\n");
  const lines = ["62 grams", "Oslo", "Berlin", "1 kg", "Kyoto", "Ada Lind", "Rotterdam", "Mara Lindt", "99 euros"];
  for (const many of [2, 3, 4]) {
    const size = Math.ceil(words.length / many);
    const parts = Array.from({ length: many }, (_, at) => words.slice(at * size, (at + 1) * size));
    assert.deepEqual(notIn(paged(parts), lines, FOOT), lines, String(many));
    // What does stand there is found over the end of a page too.
    assert.deepEqual(notIn(paged(parts), [words.slice(size - 40, size + 40)], FOOT), [], String(many));
  }
});
