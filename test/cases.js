"use strict";

// The call's cases, as the parameters give them; each is run through both readers, the
// parameters and the flags (build.test.js), for the same words, and the purity test
// reads them too.

const NOTHING = /^Give press\.md, a file or the text itself, or "check" with the address of a page, for example: /;
const LOADS = "and making a kit loads nothing from an address";
const PAGE_WORDS =
  "kit, asOf, pics, upTo, onLight, onDark, words, letters, credit, sheet, release, logos, contact, about, allOne, whole, embargo, opens";

// Calls build() refuses, each with these words. A third member, "params", is one that
// only the parameters can give.
const REFUSALS = [
  [{}, NOTHING],
  [{ brand: "acme" }, NOTHING],
  [{ json: true }, NOTHING],
  // A check stands alone, whatever stands beside it.
  [{ press: "a.md", check: "https://tidewell.example" }, 'check stands alone; "press" belongs to making a kit. Make two calls.'],
  [{ check: "https://tidewell.example", brand: "b" }, 'check stands alone; "brand" belongs to making a kit. Make two calls.'],
  [
    { check: "https://tidewell.example", brand: "b", files: ["c"], lang: "wrong one", "page-zip": true },
    'check stands alone; "brand", "files", "lang" and "page-zip" belong to making a kit. Make two calls.',
  ],
  [{ check: "ftp://tidewell.example" }, 'check: "ftp://tidewell.example" is no web address; write https://...'],
  [{ check: "https://" }, 'check: "https://" is no web address; write https://...'],
  [{ check: "https://ada:secret@tidewell.example" }, "check: the address holds a user name or a password; write it without"],
  // An address inside, however it is written, and a public one that is no name.
  ...["127.0.0.1", "127.0.0.1..", "localhost..", "10.0.0.5..", "169.254.169.254.."].map((host) => [
    { check: `http://${host}/latest/` },
    "check: the address is one of a computer or a home network, which nobody outside can open; write the public one",
  ]),
  ...["8.8.8.8", "[2606:4700::1111]"].map((host) => [
    { check: `https://${host}/press` }, "check: the address is a number and no name; write the site's name",
  ]),
  // What a refusal quotes of an address holds no key.
  [{ check: "ftp://ada:secret@tidewell.example/a?key=secret" }, 'check: "ftp://...@tidewell.example/a?..." is no web address; write https://...'],
  [{ check: "https://ada:se#cret@tidewell.example" }, 'check: "https://...@tidewell.example" is no web address; write https://...'],
  [
    { check: `tidewell.example/press?key=${"secret".repeat(50)}` },
    "check holds a name of 310 characters, longer than the 255 a disk takes; give one with shorter names: press?...",
  ],
  [
    { press: "https://tidewell.example/press.md?key=secret" },
    `press takes a file of this computer, ${LOADS}: download it and give its path, not https://tidewell.example/press.md?...`,
  ],
  // Paths: too long, in an address's form, a name no disk takes.
  [
    { press: `${"a/".repeat(2100)}b.md` },
    /^press: a file may have a whole path of 4095 bytes at most.*; give one with a shorter path, as this one has 4204: /,
  ],
  [
    { press: `${"v".repeat(256)}.md` },
    /^press holds a name of 259 characters, longer than the 255 a disk takes; give one with shorter names: /,
  ],
  [
    { press: "https://tidewell.example/press.md" },
    `press takes a file of this computer, ${LOADS}: download it and give its path, not https://tidewell.example/press.md`,
  ],
  [{ press: "a.md", release: "https://tidewell.example/r.md" }, /^release takes a file of this computer, /],
  [
    { press: "a.md", brand: "https://tidewell.example" },
    /^brand takes a brand kit of this computer, .*: make a brand folder from that site with easybrandkit first, not /,
  ],
  [
    { press: "a.md", fonts: "http://tidewell.example/f" },
    /^fonts takes a font kit of this computer, .*: make a font folder from that site with easyfontkit first, not /,
  ],
  [
    { press: "a.md", before: "https://tidewell.example" },
    /^before takes an earlier press kit of this computer, .*: give the folder of the earlier kit, not /,
  ],
  [{ press: "a.md", files: ["shots", "https://tidewell.example/a.png"] }, /^files, item 2, takes a file or a folder of this computer, /],
  [
    { press: "a.md", out: "https://tidewell.example" },
    "out takes a folder of this computer, as nothing is put online here, not https://tidewell.example",
  ],
  [
    { press: "a.md", brand: "b/".repeat(2060) },
    /^brand: a brand kit may have a whole path of \d+ bytes at most, as a run reads _brand\.yml in it; /,
  ],
  [
    { press: "a.md", out: "o/".repeat(1980) },
    /^out: a folder may have a whole path of \d+ bytes at most, as a run makes files up to \d+ bytes deeper in it; /,
  ],
  [
    { press: "a.md", files: Array.from({ length: 61 }, (_, n) => `f${n}`) },
    "files takes at most 60 places, and was given 61; give the folder they are in",
  ],
  // Values.
  [{ press: "a.md", paper: "a5" }, 'paper: "a5" is none; there are a4 and letter'],
  [{ press: "a.md", "as-of": "1.2.27" }, 'as-of: "1.2.27" is no day; write it as 2027-02-01'],
  [{ press: "a.md", "as-of": "2027-02-30" }, 'as-of: "2027-02-30" is no day; write it as 2027-02-01'],
  [{ press: "a.md", page: "lanternfish.example" }, 'page: "lanternfish.example" is no web address; write https://...'],
  [
    { press: "a.md", page: "https://ada:secret@lanternfish.example/press" },
    "page: the address holds a user name or a password; write it without",
  ],
  [
    { press: "a.md", page: "http://localhost:3000/press" },
    "page: the address is one of a computer or a home network, which nobody outside can open; write the public one",
  ],
  [{ press: "a.md", page: `https://${"x".repeat(3000)}` }, "page: it has 3008 characters, and none that is right has more than 2048"],
  [{ press: "a.md", lang: "english" }, 'lang: "english" is no language; write a tag such as en, de or pt-BR'],
  [{ press: "a.md", labels: ["kitt: Press"] }, `labels: "kitt" is no word of the page; there are ${PAGE_WORDS}`],
  [{ press: "a.md", labels: ["asOf: Today"] }, 'labels: asOf must hold {date}, as in "As of {date}"'],
  [
    { press: "a.md", labels: ["pics", "credit: A", "credit: B", `kit: ${"k".repeat(201)}`] },
    'labels: pics has no words; write "pics: Pictures ({n})"; credit is given twice; kit has 201 letters, 200 are the most',
  ],
  [{ press: "a.md", labels: Array.from({ length: 19 }, () => "kit: K") }, "labels: there are 18 words of the page, and 19 were given"],
  // All of a call's faults come in one answer.
  [
    { press: "https://tidewell.example/a.md", paper: "a5", lang: "x", "as-of": "today" },
    'lang: "x" is no language; write a tag such as en, de or pt-BR; paper: "a5" is none; there are a4 and letter; ' +
      `as-of: "today" is no day; write it as 2027-02-01; press takes a file of this computer, ${LOADS}: ` +
      "download it and give its path, not https://tidewell.example/a.md",
  ],
  [{ press: "a.md", files: [] }, "files takes a text or a list of texts, not []", "params"],
  [{ press: "a.md", "page-zip": "yes" }, 'page-zip takes true or false, not "yes"', "params"],
];

// Calls build() takes, and what each gives beside DEFAULTS.
const DEFAULTS = {
  use: "make",
  json: false,
  press: { file: "a.md" },
  release: null,
  embargo: null,
  brand: null,
  fonts: null,
  files: null,
  page: null,
  lang: null,
  labels: {},
  paper: "a4",
  asOf: null,
  before: null,
  out: null,
  pageZip: false,
  check: null,
};
const CHECK = { use: "check", press: null };
const TAKEN = [
  [{ press: "a.md" }, {}],
  [
    {
      press: "a.md",
      release: "r.md",
      brand: "b/brand.json",
      fonts: "f",
      files: ["shots", "logo.svg"],
      before: "old",
      out: "new",
      json: true,
      "page-zip": true,
    },
    {
      release: { file: "r.md" },
      brand: "b/brand.json",
      fonts: "f",
      files: ["shots", "logo.svg"],
      before: "old",
      out: "new",
      json: true,
      pageZip: true,
    },
  ],
  [{ press: "a.md", "page-zip": false, json: false }, {}, "params"],
  [{ press: "a.md", files: "shots" }, { files: ["shots"] }, "params"],
  [{ press: "a.md", page: " https://lanternfish.example/press " }, { page: "https://lanternfish.example/press" }],
  [{ press: "a.md", lang: "pt_br" }, { lang: "pt-BR" }],
  [{ press: "a.md", lang: "ZH-hant-tw" }, { lang: "zh-Hant-TW" }],
  [
    { press: "a.md", paper: "Letter", "as-of": "2027-02-01" },
    { paper: "letter", asOf: "2027-02-01" },
  ],
  [
    {
      press: "a.md",
      labels: ["kit: Lehdistölle", "asOf：Päivitetty {date}", "embargo: Julkaistavissa {date} {time} Helsinki ({utc} UTC)"],
    },
    { labels: { kit: "Lehdistölle", asOf: "Päivitetty {date}", embargo: "Julkaistavissa {date} {time} Helsinki ({utc} UTC)" } },
  ],
  [{ check: "https://tidewell.example/press#kit" }, { ...CHECK, check: { url: "https://tidewell.example/press#kit" } }],
  [
    { check: "tidewell.example", out: "o", json: true },
    { ...CHECK, check: { folder: "tidewell.example" }, out: "o", json: true },
  ],
];

// Calls whose words are given as texts, which build() reads with the readers of the words.
// They are apart as the one with an embargo reads the clock, which the purity test stops.
const TEXTS = [
  [{ press: "# Lanternfish One\n\nA lamp for bicycles.\n" }, { press: { text: "# Lanternfish One\n\nA lamp for bicycles.\n" } }],
  [{ press: "a.md", release: "# Out now\n\nIt is." }, { release: { text: "# Out now\n\nIt is." } }],
  [
    { press: "a.md", embargo: "2099-03-03 08:00 Europe/Istanbul" },
    { embargo: { day: "2099-03-03", time: "08:00", zone: "Europe/Istanbul" } },
  ],
  [{ press: "a.md", embargo: "lifted" }, { embargo: { isLifted: true } }],
];

// The words of a command line that give the same as an object of parameters.
const argvOf = ({ press, ...more }) => {
  const argv = press === undefined ? [] : [press];
  for (const [name, value] of Object.entries(more)) {
    if (value === true) argv.push(`--${name}`);
    else if (value !== false) for (const each of [value].flat()) argv.push(`--${name}`, each);
  }
  return argv;
};

module.exports = { REFUSALS, TAKEN, TEXTS, DEFAULTS, argvOf };
