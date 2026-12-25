"use strict";

// lib/compare.js: what is new against an earlier kit. Eighteen second calls of one firm,
// each with one thing changed as a person would change it, and what is said of each.

const { createHash } = require("node:crypto");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dir, LIB } = require("./helpers");
const { NAMES, at, firm } = require("./firms");
const { readBefore, givenOf, compareKits, keepsName } = require(path.join(LIB, "compare"));
const { readPress } = require(path.join(LIB, "pressmd"));
const { readRelease } = require(path.join(LIB, "releasemd"));
const { slug } = require(path.join(LIB, "text"));

const PRESS = `# Lanternfish One
A bicycle light that opens with one screw, so that anybody can change its battery.

## Press contact
Marit de Wolde, founder, press@lanternfish.example, +31 30 123 45 67, English and Dutch

## Facts
- Price: 89 euros
- On sale from: 3 March 2027
- Weight: 92 g
- Battery: 18650 cell, 3,400 mAh, changed in two minutes
- Testers: 340 people, most of them around Utrecht
- Seat: Utrecht, Netherlands

## Pictures
![On a handlebar at dusk](IMG_2041.jpg "Photo: Can Yilmaz")
![Joost at the bench with the first body](IMG_2063.jpg "Photo: Marit de Wolde")
![Lens, body, battery and clip on a table](parts.jpg "Photo: Can Yilmaz")

## Texts
### Short
Lanternfish One is a bicycle light for €89 that opens with one screw. It weighs 92 grams.
### Long
Most bicycle lights are thrown away when the battery is tired. This one opens with one screw. Joost Hak drew the body,
Marit de Wolde wrote the software. The light costs €89 and is out on 3 March.

## People
### Marit de Wolde, founder
She repaired bicycles for eleven years.
### Joost Hak, designer
Joost drew the screw first.

## Quotes
> The first thing we drew was the screw.
> Joost Hak, designer

## Terms
Free to print with the photographer's name.
`;
const RELEASE = `EMBARGOED UNTIL 3 MARCH 2027, 08:00

# Lanternfish One goes on sale

Utrecht, 3 March 2027. Lanternfish today puts its first light on sale. It costs €89 and weighs 92 grams.

340 people have tested it, most of them around Utrecht.

> The first thing we drew was the screw.
> Joost Hak, designer

Press: Marit de Wolde, 030 123 45 67
`;
const HOUR = "2027-03-03 08:00 Europe/Istanbul";

// A presskit.json as a run would write it, with the names of an earlier one kept where they may be.
function kit(press, release, { embargo = HOUR, day = "2026-12-24", before = null, lang = "en" } = {}) {
  const read = readPress(press, { file: "press.md" });
  const text = release && readRelease(release, { file: "release.md" }).release;
  const wordsNow = `${press}\n${release}`;
  const known = new Map((before ? before.files : []).map((one) => [one.source, one]));
  const pictures = read.press.pictures.map(({ ref, caption, credit }) => {
    const source = createHash("sha256").update(ref).digest("hex");
    const old = known.get(source);
    const name = old && old.name.split("/").pop();
    const file = name && keepsName(name, old.alt, wordsNow) ? name : `lanternfish-one-${slug(caption, { most: 44, words: 6 })}.jpg`;
    return { file, caption, credit, source };
  });
  const files = pictures.flatMap(({ file, source, caption }) => [
    { name: `press/pictures/${file}`, source, sha256: source, alt: caption },
    { name: `press/pictures/web/${file.replace(".jpg", "-800.webp")}`, sha256: source, of: file },
  ]);
  const given = givenOf({ press: read.press, release: text, pictures, portraits: [], logos: [], film: null });
  return {
    kit: "easypresskit",
    format: 1,
    lang,
    as_of: day,
    settings: { page: null, embargo: embargo && { given: embargo } },
    given,
    files,
  };
}
const namesOf = ({ files }) =>
  files.filter(({ of }) => !of).map(({ name }) => ({ file: name, kind: "name", words: name.split("/").pop() }));
const told = (before, record, more = []) =>
  compareKits({ given: "kit", record: before }, record, [...namesOf(record), ...more]).notes.map(({ words }) => words);
const second = (change, { release = RELEASE, embargo = HOUR, day } = {}) => {
  const before = kit(PRESS, RELEASE);
  return told(before, kit(change(PRESS), release, { embargo, before, day }));
};
const same = (press) => press;
const NOWHERE = (what) => `${what} nowhere in press/.`;
const KEEPS = (file) => `${file} keeps words in its name that were taken out, as links to it live on.`;
const UNREAD = 'A number written out in words, or short as in "12k", is not looked for.';
const ASK = "Read whether it means the same.";
const JOOST = "lanternfish-one-joost-at-the-bench.jpg";

const CALLS = {
  "a price goes up in the facts alone": [
    (p) => p.replace("Price: 89 euros", "Price: 95 euros"),
    {},
    [
      'Price: "89 euros" is now "95 euros".',
      `"89 euros" is gone from the facts; "€89" still stands in the text "Short", the text "Long" and the release. ${ASK}`,
    ],
  ],
  "a telephone goes": [
    (p) => p.replace(", +31 30 123 45 67", ""),
    {},
    ["Gone: the telephone of Marit de Wolde.", `"+31 30 123 45 67" is gone from the press contact; it still stands in the release. ${ASK}`],
  ],
  "a person goes, with a quote and a name in a text": [
    (p) =>
      p
        .replace(/### Joost Hak, designer\n.*\n/, "")
        .replace(/> The first thing[^]*?designer\n/, "> It opens. That is all.\n> Can Yilmaz, courier\n")
        .replace("Joost Hak drew the body,\n", ""),
    { release: RELEASE.replace(/> The first thing[^]*?designer\n/, "") },
    [
      "Gone: a person, Joost Hak.",
      'Gone: a quote of Joost Hak, designer, "The first thing we drew was the screw."',
      'New: a quote of Can Yilmaz, courier, "It opens. That is all."',
      'The text "Long" has other words now.',
      "The release has other words now.",
      `"Joost Hak" is gone from the people; "Joost" still stands in the caption of ${JOOST}. ${ASK}`,
      NOWHERE('"Joost drew the screw first." and "The first thing we drew was the screw." stand'),
    ],
  ],
  "the day of sale moves": [
    (p) => p.replace("On sale from: 3 March 2027", "On sale from: 10 March 2027"),
    { release: RELEASE.replace("Utrecht, 3 March", "Utrecht, 10 March") },
    [
      'On sale from: "3 March 2027" is now "10 March 2027".',
      "The release has other words now.",
      `"3 March 2027" is gone from the facts; "3 March" and "3 MARCH 2027" still stand in the text "Long" and the release. ${ASK}`,
    ],
  ],
  "the embargo moves by two days": [
    same,
    { embargo: "2027-03-05 08:00 Europe/Istanbul" },
    [
      "The embargo: 3 March 2027, 08:00 in Istanbul is now 5 March 2027, 08:00 in Istanbul.",
      `"3 March 2027" is gone from the embargo; "3 March 2027", "3 March" and "3 MARCH 2027" still stand in ` +
        `the fact "On sale from", the text "Long" and the release. ${ASK}`,
    ],
  ],
  "a fact goes that nobody can prove": [
    (p) => p.replace(/- Testers.*\n/, ""),
    {},
    [
      'Gone: the fact "Testers".',
      `"340 people, most of them around Utrecht" is gone from the facts; "340 people" still stands in the release. ${ASK}`,
    ],
  ],
  "a weight was wrong": [
    (p) => p.replace("Weight: 92 g", "Weight: 98 g"),
    {},
    ['Weight: "92 g" is now "98 g".', `"92 g" is gone from the facts; "92 grams" still stands in the text "Short" and the release. ${ASK}`],
  ],
  "a photographer wants another name": [
    (p) => p.replaceAll("Can Yilmaz", "Can Y."),
    {},
    [
      'The credit of lanternfish-one-on-a-handlebar-at-dusk.jpg: "Photo: Can Yilmaz" is now "Photo: Can Y."',
      'The credit of lanternfish-one-lens-body-battery-and-clip.jpg: "Photo: Can Yilmaz" is now "Photo: Can Y."',
      NOWHERE('"Photo: Can Yilmaz" stands'),
      "The terms stand as they were: read whether they still fit the credits.",
    ],
  ],
  "another person answers the press": [
    (p) =>
      p.replace(
        "Marit de Wolde, founder, press@lanternfish.example, +31 30 123 45 67, English and Dutch",
        "Ada Lind, press office, ada@lanternfish.example",
      ),
    {},
    [
      "Gone: a press contact, Marit de Wolde.",
      "New: a press contact, Ada Lind.",
      `"Marit de Wolde" is gone from the press contact; it still stands in the credit of ${JOOST}, ` +
        `the people, the text "Long" and the release. ${ASK}`,
      `"+31 30 123 45 67" is gone from the press contact; it still stands in the release. ${ASK}`,
      NOWHERE('"press@lanternfish.example" stands'),
    ],
  ],
  "a fact gets another label": [
    (p) => p.replace("Price: 89 euros", "Retail price: 89 euros"),
    {},
    ['The fact "Price" is now called "Retail price".'],
  ],
  "the hour has passed, the same call": [same, { day: "2027-03-03" }, ["Nothing changed but the day."]],
  "the embargo is dropped": [
    same,
    { embargo: null },
    [
      "Gone: the embargo until 3 March 2027, 08:00 in Istanbul.",
      `"3 March 2027" is gone from the embargo; "3 March 2027", "3 March" and "3 MARCH 2027" still stand in ` +
        `the fact "On sale from", the text "Long" and the release. ${ASK}`,
    ],
  ],
  "the embargo is dropped with the release's line": [
    same,
    { embargo: null, release: RELEASE.replace(/^EMB.*\n\n/, "") },
    [
      "The release has other words now.",
      "Gone: the embargo until 3 March 2027, 08:00 in Istanbul.",
      `"3 March 2027" is gone from the embargo; "3 March 2027" and "3 March" still stand in ` +
        `the fact "On sale from", the text "Long" and the release. ${ASK}`,
    ],
  ],
  "one number of a longer value": [
    (p) => p.replace("3,400 mAh", "3,100 mAh"),
    {},
    [
      'Battery: "18650 cell, 3,400 mAh, changed in two minutes" is now "18650 cell, 3,100 mAh, changed in two minutes".',
      `${NOWHERE('"18650 cell, 3,400 mAh, changed in two minutes" stands')} ${UNREAD}`,
    ],
  ],
  "a caption is mended": [
    (p) => p.replace("Joost at the bench with the first body", "The workshop in Utrecht"),
    {},
    [
      `The caption of ${JOOST}: "Joost at the bench with the first body" is now "The workshop in Utrecht".`,
      KEEPS(JOOST),
    ],
  ],
  "the terms are made stricter": [
    (p) => p.replace("Free to print with", "Free for reports about Lanternfish One, with"),
    {},
    ["The terms have other words now."],
  ],
  "the seat moves": [
    (p) => p.replace("Seat: Utrecht, Netherlands", "Seat: Amersfoort, Netherlands"),
    {},
    [
      'Seat: "Utrecht, Netherlands" is now "Amersfoort, Netherlands".',
      `"Utrecht, Netherlands" is gone from the facts; "Utrecht" still stands in the fact "Testers" and the release. ${ASK}`,
    ],
  ],
  "nothing at all": [same, {}, ["Nothing changed."]],
};
for (const [what, [change, call, wanted]] of Object.entries(CALLS))
  test(`a second call: ${what}`, () => assert.deepEqual(second(change, call), wanted));

test("a second call: the film, a portrait, a new embargo, the address of the page and the language", () => {
  const press = (film, face) =>
    PRESS.replace("## Quotes", `## Film\n![${film}](light.mp4)\n\n## Quotes`).replace(
      "designer\nJoost",
      `designer\n![${face}](joost.jpg)\nJoost`,
    );
  const before = kit(press("The light opens", "Joost Hak at work"), null, { embargo: null });
  const now = kit(press("The light closes", "Joost Hak asleep"), null, { lang: "de", before });
  now.settings.page = "https://lanternfish.example/press/";
  assert.deepEqual(told(before, now), [
    'The caption of the film: "The light opens" is now "The light closes".',
    "New: an embargo, until 3 March 2027, 08:00 in Istanbul.",
    'The address of the page is now "https://lanternfish.example/press/".',
    'The language is now "de".',
    NOWHERE('"The light opens" stands'),
  ]);
  assert.ok(told(now, before).includes("Gone: the address of the page."));
  assert.equal(before.given.film.caption, "The light opens");
});

// ─── the search ───────────────────────────────────────────────────────────

// What is said of a person who is taken out of `people` while `text` stays.
function saidOf(person, text, lang = "en") {
  const words = (people) => `# Lanternfish One\nA light.\n\n## Facts\n- Weight: 92 g\n\n## Texts\n### Note\n${text}\n${people}`;
  const before = kit(words(`\n## People\n### ${person}, x\nSomebody of the firm.\n`), null, { lang, embargo: null });
  const lines = told(before, kit(words(""), null, { lang, before, embargo: null }));
  return lines.filter((line) => line.includes(`"${person}`));
}

test("a name is found whole in any script and of any length, and with what a language hangs on it", () => {
  const still = (person, found, it = `"${found}" still stands`) =>
    [`"${person}" is gone from the people; ${it} in the text "Note". ${ASK}`];
  for (const [person, text, lang, found] of [
    ["Li Bo", "The light was drawn by Li Bo in a shed.", "en"],
    ["\u5c71\u7530\u592a\u90ce", "\u8a2d\u8a08\u306f\u5c71\u7530\u592a\u90ce\u3067\u3059\u3002", "ja"],
    ["\u30a2\u30c0\u30fb\u30ea\u30f3\u30c9", "\u8a2d\u8a08\u306f\u30a2\u30c0\u30ea\u30f3\u30c9\u3067\u3059\u3002", "ja"],
    ["Jory Pascoe", "Pascoes Entwurf war der erste.", "de", "Pascoe"],
    ["Ay\u015fe Kaya", "I\u015f\u0131\u011f\u0131 Ay\u015fenin ekibi \u00e7izdi.", "tr", "Ay\u015fe"],
    ["\u0646\u0648\u0631\u0627 \u0633\u0627\u0644\u0645",
      "\u0635\u0645\u0645\u0647\u0627 \u0641\u0631\u064a\u0642 \u0644\u0646\u0648\u0631\u0627.", "ar", "\u0646\u0648\u0631\u0627"],
  ])
    assert.deepEqual(saidOf(person, text, lang), found ? still(person, found) : still(person, "", "it still stands"), person);
  // Another word that only begins like the name is none.
  assert.deepEqual(saidOf("Rosa Mark", "The Market opens."), ['"Rosa Mark" and "Somebody of the firm." stand nowhere in press/.']);
  assert.deepEqual(saidOf("Li Bo", "Li drew it."),
    ['"Li Bo" and "Somebody of the firm." stand nowhere in press/. ' +
      "A name of two letters is looked for only with the rest of the name."]);
  // A number too small to look for is not said to stand nowhere.
  const team = (n) => PRESS.replace("- Seat", `- Team: ${n}\n- Seat`).replace("It weighs", "A team of 7 made it. It weighs");
  const [before, now] = [7, 9].map((n) => kit(team(n), null));
  assert.deepEqual(told(before, now), ['Team: "7" is now "9".']);
});

test("a Korean name is found before its particle, a longer Turkish ending is known, and an Arabic name stands as one word too", () => {
  for (const [person, text, lang, found = person] of [
    ["\uae40\ubbfc\uc218", "\uae40\ubbfc\uc218\uac00 \ub9cc\ub4e4\uc5c8\ub2e4.", "en"],
    ["\uae40\ubbfc\uc218", "\ub514\uc790\uc778: \uae40 \ubbfc\uc218\ub294", "ko"],
    ["Ay\u015fe Kaya", "Ay\u015felerin \u0131\u015f\u0131\u011f\u0131.", "tr", "Ay\u015fe"],
    ["\u0639\u0628\u062f \u0627\u0644\u0644\u0647", "\u0639\u0628\u062f\u0627\u0644\u0644\u0647 \u0635\u0646\u0639\u0647\u0627", "ar"],
  ]) {
    const it = found === person ? "it still stands" : `"${found}" still stands`;
    assert.deepEqual(saidOf(person, text, lang), [`"${person}" is gone from the people; ${it} in the text "Note". ${ASK}`], person);
  }
  // A syllable that goes on with a letter more is another one.
  assert.match(saidOf("\uae40\ubbfc\uc218", "\uae40\ubbfc\uc219\uc774 \ub9cc\ub4e4\uc5c8\ub2e4.").join(), /stand nowhere/);
});

test("where a name can stand in a form that was not looked for, the line says so, and nowhere else", () => {
  const forms = " Forms of a name with an ending of its language were not looked for.";
  const whole = " A name written without a space is looked for only as a whole.";
  for (const [person, text, lang, more] of [
    ["\u0418\u0432\u0430\u043d \u041f\u0435\u0442\u0440\u043e\u0432",
      "\u0418\u0432\u0430\u043d\u0430 \u041f\u0435\u0442\u0440\u043e\u0432\u0430", "en", forms],
    ["Tom\u00e1\u0161 Nov\u00e1k", "Tom\u00e1\u0161ova lampa", "en", forms],
    ["Ay\u015fe Kaya", "Ay\u015fegillerin lamba", "en", forms],
    ["Marta Sala", "Martan lamppu", "fi", forms],
    ["\u7530\u4e2d\u592a\u90ce", "\u7530\u4e2d\u304c\u4f5c\u3063\u305f\u3002", "ja", whole],
    ["Tom Marlow", "Tommy drew it.", "en", ""],
    ["J\u00f6rg Kr\u00fcger", "Es ist leicht.", "de", ""], ["Ay\u015fe Kaya", "Kayak", "tr", ""],
    ["\u5c71\u7530 \u592a\u90ce", "\u8efd\u3044\u3002", "ja", ""],
  ])
    assert.deepEqual(saidOf(person, text, lang), [`"${person}" and "Somebody of the firm." stand nowhere in press/.${more}`], person);
});

test("of a person who left a family's firm the whole name is told first, once, and no name press.md still has", () => {
  const press = PRESS.replace("Marit de Wolde, founder, press@", "Isla Marlow, Marlow & Reed, press@")
    .replace("- Seat", "- Company: Marlow & Reed\n- Seat")
    .replace("Joost Hak drew the body,", "Isla Marlow drew it, Tom Marlow sewed it. Marlow & Reed sell it. Tom sews.")
    .replaceAll("Photo: Can Yilmaz", "Photo: Isla Marlow");
  const before = kit(press.replace("- Seat", "- Made by: Tom Marlow, by hand\n- Seat")
    .replace("## Quotes", "### Tom Marlow, sewer\nHe sews.\n\n## Quotes"), null);
  const lines = (change) => told(before, kit(change(press), null, { before })).filter((line) => line.startsWith('"Tom Marlow'));
  assert.deepEqual(lines(same), [
    `"Tom Marlow" is gone from the people; it still stands in the text "Long". ${ASK}`,
  ]);
  assert.deepEqual(lines((p) => p.replace("Tom Marlow sewed it. ", "")), [
    `"Tom Marlow" is gone from the people; "Tom" still stands in the text "Long". ${ASK}`,
  ]);
  // The family's name by itself is no other name's.
  const alone = lines((p) => p.replace("Tom Marlow sewed", "Old Marlow sewed").replace("Tom sews.", ""));
  assert.equal(alone[0], `"Tom Marlow" is gone from the people; "Marlow" still stands in the text "Long". ${ASK}`);
});

test("what was taken out is found in every file: a page's attributes, a PDF, the credit inside a picture, an entry of the ZIP", () => {
  const before = kit(PRESS, null);
  const record = kit(
    PRESS.replace("Price: 89 euros", "Price: 95 euros").replaceAll("€89 ", "").replaceAll("Can Yilmaz", "Ben Okoye"),
    null,
    { before },
  );
  const wordsOf = (file, kind, words) => [{ file, kind, words }];
  const line = (more, start) => told(before, record, more).find((one) => one.startsWith(start));
  const unread = 'nowhere in press/. A number written out in words, or short as in "12k", is not looked for.';
  assert.ok(line([], '"89 euros').endsWith(unread), line([], '"89 euros'));
  for (const [file, kind, words, where] of [
    ["press/index.html", "page", "The light, 89\u00a0€", "press/index.html"],
    ["press/lanternfish-one-fact-sheet.pdf", "pdf", "Price\nEUR 89", "press/lanternfish-one-fact-sheet.pdf"],
    ["press/lanternfish-one-press-kit.zip > facts.txt", "text", "89 euros", "press/lanternfish-one-press-kit.zip > facts.txt"],
  ])
    assert.match(
      line(wordsOf(file, kind, words), '"89 euros'),
      new RegExp(`still stands in ${where.replace(/[.>]/g, "\\$&")}\\. Read`),
      kind,
    );
  const credit = line(wordsOf("press/pictures/dusk.jpg", "credit", "Photo: Can YILMAZ, all rights"), '"Photo: Can Yilmaz');
  assert.match(credit, /still stands in the credit inside dusk\.jpg/);
});

test("a telephone is found by its last seven digits, a mail address whole, a name by each of its words", () => {
  const out = (from, to, text) => {
    const before = kit(PRESS.replace("## Texts", "## Texts\n### Note\nNothing."), null);
    return told(before, kit(PRESS.replace(from, to).replace("## Texts", `## Texts\n### Note\n${text}`), null, { before }))
      .filter((one) => /still stand|nowhere/.test(one))
      .join("\n");
  };
  const phone = [", +31 30 123 45 67", ""];
  for (const text of ["Call 030-1234567.", "Call (030) 123 45 67.", "Call 0031 30 1234567."])
    assert.match(out(...phone, text), /still stands in the text "Note"/, text);
  for (const text of ["Call 030 555 01 47.", "It has 5550 parts and 146 screws."])
    assert.match(out(...phone, text), /stands nowhere/, text);
  const mail = ["press@lanternfish.example", "ada@lanternfish.example"];
  assert.match(out(...mail, "Write to PRESS@Lanternfish.example."), /still stands in the text "Note"/);
  assert.match(out(...mail, "The press of lanternfish.example."), /"press@lanternfish.example" stands nowhere/);
  const credit = [/Can Yilmaz/g, "Ada Lind"];
  assert.match(out(...credit, "Mr YILMAZ took it."), /"Yilmaz" still stands in the text "Note"/);
  // Can is a name, and "it can" is none.
  assert.match(out(...credit, "You can do it."), /"Photo: Can Yilmaz" stands nowhere/);
  assert.match(out(...credit, "Write to yilmaz@lanternfish.example."), /"Yilmaz" still stands in the text "Note"/);
});

test("a number is found by its value and unit, a small one without a unit is not looked for", () => {
  const before = kit(PRESS.replace("- Seat", "- Ports: 4\n- Speed: 1.200 rpm\n- Seat"), null);
  const now = (text) =>
    told(
      before,
      kit(PRESS.replace("- Seat", "- Ports: 6\n- Speed: 900 rpm\n- Seat").replace("It weighs", `${text} It weighs`), null, { before }),
    ).join("\n");
  assert.match(now("It has 4 colors and reaches 1,200 rpm."), /"1\.200 rpm" is gone from the facts; "1,200(?: rpm)?" still stands/);
  assert.doesNotMatch(now("It has 4 colors."), /"4" .* still stands/);
});

test("a sentence taken out of a text that still stands elsewhere is told", () => {
  const before = kit(PRESS, RELEASE.replace("Press:", "This one opens with one screw.\n\nPress:"));
  const record = kit(
    PRESS.replace(" This one opens with one screw.", ""),
    RELEASE.replace("Press:", "This one opens with one screw.\n\nPress:"),
    { before },
  );
  assert.ok(
    told(before, record).includes(
      '"This one opens with one screw." is gone from the text "Long"; it still stands in the release. Read whether it is still right.',
    ),
  );
});

test("a number stands there as a word too, and of one no table has it is said that it was not looked for", () => {
  const change = (from, to, text, lang = "en") => {
    const words = PRESS.replace("- Seat", `- Shown: ${from}\n- Seat`);
    const before = kit(words, null, { lang });
    const next = words.replace(`Shown: ${from}`, `Shown: ${to}`).replace("It weighs", `${text} It weighs`);
    return told(before, kit(next, null, { before, lang }))
      .filter((one) => /still stands|nowhere/.test(one)).join("\n");
  };
  assert.match(change("12 people", "15 people", "Twelve people saw it."),
    /"12 people" is gone from the facts; "Twelve people" still stands/);
  assert.match(change("4 ports and a lamp", "6 ports and a lamp", "It has four ports and a lamp."), /it still stands in the text "Short"/);
  assert.match(change("112 Uhren", "115 Uhren", "Hundertzwölf Uhren.", "de"),
    new RegExp(`"112 Uhren" stands nowhere in press/\\. ${UNREAD}$`));
  // Numbers whose words are looked for, a day and a part of one need no such line.
  for (const [from, to] of [["12 people", "15 people"], ["3 May 2027", "4 May 2027"], ["2.5 kg", "3 kg"],
    ["a lamp of tin", "a lamp of steel"]])
    assert.match(change(from, to, ""), /stands nowhere in press\/\.$/, from);
});

test("the answer names ten places, the report all of them, and the names of files have a line of their own", () => {
  const facts = Array.from({ length: 13 }, (_, at) => `- Part ${at + 1}: made by Orla Quill\n`).join("");
  const words = PRESS.replace("- Seat", `${facts}- Maker: Orla Quill\n- Seat`)
    .replace("Lens, body, battery and clip", "Orla Quill with a lens");
  const before = kit(words, null);
  const record = kit(words.replace("Maker: Orla Quill", "Maker: Ada Lind"), null, { before });
  const { notes } = compareKits({ given: "kit", record: before }, record, namesOf(record), { where: "embargoed/" });
  const still = notes.find((one) => one.words.includes("still stands"));
  assert.match(still.words, /, the fact "Part 10" and 4 more places\. Read/);
  assert.doesNotMatch(still.words, /Part 11|\.jpg and/);
  assert.match(still.full, /"Part 12", the fact "Part 13" and the caption of lanternfish-one-orla-quill-with-a-lens\.jpg\. Read/);
  // She stands in press.md still, so her name in a file's name is no word that was taken out.
  assert.equal(notes.some(({ words: said }) => said.includes("keeps words in its name")), false);
  // Under an embargo the folder that goes out is another one, and it alone was searched.
  const gone = kit(words.replace("Weight: 92 g", "Weight: 98 g").replace("92 grams", "98 grams"), null, { before });
  const lines = compareKits({ given: "kit", record: before }, gone, namesOf(gone), { where: "embargoed/" }).notes.map((one) => one.words);
  assert.ok(lines.includes(`"92 g" stands nowhere in embargoed/. ${UNREAD}`), lines.join("\n"));
});

test("a name that is somebody else's too is no word taken out of a file's name, and nothing stands in part and nowhere at once", () => {
  const words = PRESS.replace("Joost at the bench", "Joost Hak at the bench").replace("Photo: Can Yilmaz", "Photo: Orla Hak");
  const before = kit(words, null);
  const lines = told(before, kit(words.replace("Photo: Orla Hak", "Photo: Ada Lind"), null, { before }));
  assert.ok(lines.includes('"Photo: Orla Hak" stands nowhere in press/. "Hak" stands there in other names of press.md.'), lines.join("\n"));
  assert.deepEqual(lines.filter((line) => line.includes("in its name") || line.includes("in their names")), []);

  // The caption is the person's name alone.
  const portrait = PRESS.replace("Joost at the bench with the first body", "Joost Hak");
  const old = kit(portrait, null);
  const now = told(old, kit(portrait.replaceAll("Joost Hak", "Joost Quill"), null, { before: old }));
  const part = '"Joost Hak" is gone from the people; "Joost" still stands in ';
  assert.equal(now.filter((line) => line.includes(part)).length, 1, now.join("\n"));
  assert.deepEqual(now.filter((line) => line.includes('"Joost Hak"') && line.includes(" nowhere ")), []);
});

test("terms are asked about where a credit went and they stayed, and not where they are new, gone or never were", () => {
  const TERMS = "The terms stand as they were: read whether they still fit the credits.";
  const before = kit(PRESS, null);
  const says = (change, from = before) => told(from, kit(change(PRESS), null, { before: from })).includes(TERMS);
  const swap = (p) => p.replaceAll("Can Yilmaz", "Ada Lind");
  assert.equal(says(swap), true);
  // One picture alone, and a picture that is taken out with the only credit of its kind.
  assert.equal(says((p) => p.replace("Photo: Can Yilmaz", "Photo: Ada Lind")), true);
  assert.equal(says((p) => p.replace(/!\[Joost at.*\n/, "")), true);
  assert.equal(says((p) => p.replace(/!\[Lens, body.*\n/, "")), false);
  assert.equal(says((p) => p), false);
  assert.equal(says((p) => swap(p).replace("Free to print", "Free to show")), false);
  assert.equal(says((p) => swap(p).replace(/## Terms\n.*\n/, "")), false);
});

// ─── files ────────────────────────────────────────────────────────────────

test("files that are new, changed or gone are told by their names, small copies and the embargo's day left out", () => {
  const before = kit(PRESS, null);
  const swapped = PRESS.replace(
    '![Lens, body, battery and clip on a table](parts.jpg "Photo: Can Yilmaz")',
    '![In the rain](rain.jpg "Photo: Can Yilmaz")',
  ).replace("IMG_2041.jpg", "IMG_9.jpg");
  const lines = told(before, kit(swapped, null, { before }));
  assert.ok(lines.includes("New file: lanternfish-one-in-the-rain.jpg."), lines.join("\n"));
  assert.ok(lines.includes("Another file under the same name: lanternfish-one-on-a-handlebar-at-dusk.jpg."));
  assert.ok(
    lines.includes(
      "lanternfish-one-lens-body-battery-and-clip.jpg is not in this kit. " +
        "A new folder uploaded over the old one leaves it online: delete it there if it had to go. " +
        "If it only made room for a better one, keep it there, as links to it would end.",
    ),
  );
  const under = structuredClone(before);
  for (const one of under.files) one.name = one.name.replace("press/pictures/", "embargoed/pictures/embargoed-until-2027-03-03-");
  under.given.pictures.forEach((one) => (one.name = `embargoed-until-2027-03-03-${one.name}`));
  assert.deepEqual(told(under, kit(PRESS, null)), ["Nothing changed but the end of the embargo."]);
  assert.deepEqual(told(under, structuredClone(under)), ["Nothing changed."]);
});

test("the look is compared too: colors, fonts and the logo of the page, and nothing of it where the earlier kit has none", () => {
  const look = (more = {}) => ({
    colors: { ground: "#ffffff", ink: "#111111", mark: "#0b5d4b" }, fonts: { heading: "Marlin Sans", body: "Inter" },
    logo: { name: "one-logo.svg", source: "ab12" }, ...more,
  });
  const [bare, before] = [kit(PRESS, null), { ...kit(PRESS, null), look: look() }];
  const now = (more) => ({ ...structuredClone(bare), look: look(more) });
  assert.deepEqual(told(before, now()), ["Nothing changed."]);
  const colors = { ground: "#ffffff", ink: "#111111", mark: "#c03a2b" };
  assert.deepEqual(told(before, now({ colors })), ["The colors changed."]);
  for (const one of [{ ground: "#f4f4f4" }, { ink: "#222222" }])
    assert.deepEqual(told(before, now({ colors: { ...look().colors, ...one } })), ["The colors changed."], JSON.stringify(one));
  for (const one of [{ body: "" }, { heading: "Inter" }])
    assert.deepEqual(told(before, now({ fonts: { ...look().fonts, ...one } })), ["The fonts changed."], JSON.stringify(one));
  assert.deepEqual(told(before, now({ logo: null })), ["The logo of the page changed."]);
  // The name of the logo's file can have the day of an embargo in it.
  assert.deepEqual(told(before, now({ logo: { name: "embargoed-until-2027-03-03-one-logo.svg", source: "ab12" } })), ["Nothing changed."]);
  assert.deepEqual(told(bare, now({ colors })), ["Nothing changed."]);
  for (const wrong of [7, "look", [], { colors: 7, fonts: [], logo: "x" }])
    assert.ok(told({ ...bare, look: wrong }, now()).every((words) => /^The (?:colors|fonts|logo of the page) changed\.$/.test(words)));
  assert.deepEqual(
    told({ ...before, as_of: "2026-12-01" }, { ...kit(PRESS.replace("89 euros", "95 euros"), null), look: look({ colors }) }).slice(0, 1),
    ['Price: "89 euros" is now "95 euros".'],
  );
});

test("a picture keeps its name whatever its caption is now, but for a name that was taken out of the kit", () => {
  const name = "tidewatch-jory-pascoe-at-the-mooring.jpg";
  assert.equal(keepsName(name, "Jory Pascoe at the mooring", "Jory Pascoe sails."), true);
  assert.equal(keepsName(name, "Jory Pascoe at the mooring", "A man sails."), false);
  assert.equal(keepsName(name, "Jory Pascoe at the mooring", "Jory sails."), false);
  // A mended word in small letters changes no name.
  assert.equal(keepsName("tidewatch-a-boat-at-the-morring.jpg", "a boat at the morring", "A boat at the mooring."), true);
  assert.equal(keepsName("tidewatch-picture.jpg", "", "Words."), true);

  const before = kit(PRESS, null);
  const record = kit(PRESS.replaceAll("Joost", "Ada").replaceAll("Hak", "Lind"), null, { before });
  const { notes, renamed } = compareKits({ given: "kit", record: before }, record, namesOf(record));
  assert.deepEqual(renamed, [{ from: JOOST, to: "lanternfish-one-ada-at-the-bench.jpg", words: ["Joost"] }]);
  assert.ok(
    notes.some(
      ({ words }) =>
        words ===
        `${JOOST} is now lanternfish-one-ada-at-the-bench.jpg, as "Joost" was taken out; ` +
          "links to the old name end, and the old file stays online until it is deleted there.",
    ),
  );
});

// ─── the earlier presskit.json ────────────────────────────────────────────

test("an earlier kit is given by its folder or its presskit.json", () => {
  const { given, record } = readBefore(at("lanternfish", "earlier"));
  assert.deepEqual([given, record.name], [at("lanternfish", "earlier"), "Lanternfish One"]);
  assert.equal(readBefore(at("tidewell", "earlier", "presskit.json")).record.format, 1);
});

test("a folder without a kit, another program's file, a newer kit and a broken one are refused in words", () => {
  const folder = (text) => {
    const root = fs.mkdtempSync(path.join(dir, "before-"));
    if (text !== null) fs.writeFileSync(path.join(root, "presskit.json"), text);
    return root;
  };
  const why = (text) => {
    try {
      readBefore(folder(text));
      return "";
    } catch (err) {
      return err.faults[0].words;
    }
  };
  assert.match(why(null), /^before: there is no presskit\.json in ".*"\. Give the folder of an earlier press kit, or leave "before" out$/);
  for (const text of ["{", "[]", '{"kit": "another"}', '"x"']) assert.match(why(text), /is none that easypresskit wrote\. Give/, text);
  assert.match(why('{"kit": "easypresskit", "format": 2, "given": {}}'), /made by a newer easypresskit than this one\. Use that one/);
  for (const text of [
    '{"kit": "easypresskit"}',
    '{"kit": "easypresskit", "format": 1, "given": 5}',
    '{"kit": "easypresskit", "format": 1, "given": null}',
  ])
    assert.match(why(text), /was changed by hand and cannot be read/, text);
});

test("a file of another form stops nothing: what is no text is left out", () => {
  const record = kit(PRESS, RELEASE);
  for (const given of [
    {},
    { facts: 5, people: [null, 3], contacts: [{ name: {} }], texts: [{ blocks: "x" }], quotes: [[]], release: 7, film: "x" },
    { facts: [{ label: ["a"], value: 5 }] },
  ])
    assert.ok(
      compareKits({ given: "kit", record: { kit: "easypresskit", format: 1, given, files: "x", settings: 5 } }, record, []).notes.length >
        5,
    );
});

test("what a kit keeps of its words is the same for the same words, wherever their lines stand", () => {
  for (const name of NAMES) {
    const one = firm(name);
    const given = givenOf(one);
    const moved = JSON.parse(JSON.stringify(one, (key, value) => (key === "at" && typeof value === "number" ? value + 7 : value)));
    assert.deepEqual(givenOf(moved), given);
    assert.doesNotMatch(JSON.stringify(given), /"(?:at|ats|tel|words|count|headAt|nameAt|lineAt)":/);
    const record = { lang: one.language.tag, as_of: "2027-01-10", settings: { page: null, embargo: null }, given, files: [] };
    assert.deepEqual(told(record, structuredClone(record)), ["Nothing changed."]);
  }
});

test("the earlier kit of a firm beside its kit of today: a price, a telephone, a caption and a picture with a person", () => {
  const one = firm("lanternfish");
  const now = { lang: "en", as_of: "2027-02-01", settings: { page: one.page, embargo: null }, given: givenOf(one), files: [] };
  const lines = told(readBefore(at("lanternfish", "earlier")).record, now);
  assert.ok(lines.includes('Price: "95 euros" is now "89 euros".'), lines.join("\n"));
  assert.ok(lines.includes('The telephone of Marit de Wolde: "+31 30 555 01 99" is now "+31 30 123 45 67".'));
  assert.ok(lines.includes("Gone: a person, Jory Pascoe."));
});
