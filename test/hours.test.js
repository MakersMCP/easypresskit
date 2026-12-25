"use strict";

// lib/embargo.js, the words against the hour: a release's own line, an earlier kit's
// embargo that a call forgets, days still to come and days of the week that are wrong.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB } = require("./helpers");
const { judgeEmbargo, placeEmbargo, hoursOf, daysIn } = require(path.join(LIB, "embargo"));
const { readPress } = require(path.join(LIB, "pressmd"));
const { readRelease } = require(path.join(LIB, "releasemd"));
const { pageWords } = require(path.join(LIB, "words"));

const NOW = Date.UTC(2026, 11, 24, 12, 10);
const PRESS = "# Lanternfish One\nA light.\n\n## Facts\n- Price: 89 euros\n";
const kitUnder = (given) => ({ given: "kit", record: { settings: { embargo: { given } } } });
const HOUR = "2027-03-03 08:00 Europe/Istanbul";

// What a call says of its hours: { faults, notes } as words, a note with what it is about.
function hours({ press = PRESS, release = null, embargo = null, now = NOW, earlier = [], file = "release.md" }) {
  const job = {
    call: { embargo: embargo && judgeEmbargo(embargo) },
    language: { tag: "en" },
    words: pageWords("en").words,
    names: { press: "press.md", release: release && file },
    press: readPress(press, { file: "press.md" }).press,
    release: release && readRelease(release, { file }).release,
    now,
    earlier,
    zones: "2026b",
  };
  const placed = embargo ? placeEmbargo(job.call.embargo, job) : { embargo: null, faults: [], notes: [] };
  const found = hoursOf({ ...job, embargo: placed.embargo });
  return {
    faults: found.faults,
    notes: found.notes,
    told: [...found.faults.map(({ words }) => `! ${words}`), ...found.notes.map((one) => `${one.about}: ${one.words}`)],
  };
}
const released = (line, body = "Utrecht. It opens with one screw.") => `${line}\n\n# Lanternfish One goes on sale\n\n${body}\n`;

// ─── the release's own line ───────────────────────────────────────────────

const LINES = [
  "EMBARGOED UNTIL TUESDAY, 9:00 AM ET",
  "EMBARGOED UNTIL 9:00 A.M. ET, MARCH 3",
  "UNDER EMBARGO UNTIL MARCH 3 AT 08:00 CET",
  "STRICTLY UNDER EMBARGO",
  "EMBARGO: 3/3/2027 8am",
  "SPERRFRIST: Mittwoch, 3. März, 8 Uhr",
  "SPERRFRIST: 3.3.2027, 8 Uhr",
  "AMBARGO: 3 Mart, 08.00",
  "EMBARGO UNTIL 3 MARCH 2027, 08:00",
  "Embargo: 03.03.27",
  "EMBARGO JUSQU'AU 3 MARS 2027 À 8 H",
  "解禁日時：3月3日 8:00",
  "Hold for release until Wednesday",
  "Not for release before 3 March 2027",
  "For release on 3 March 2027, 08:00 CET",
  "3 MARCH 2027, 08:00: DO NOT PUBLISH BEFORE",
  "Release after 3 March 2027, 8 AM",
];

test("a release that speaks of an embargo is refused in a call without one, in each of seventeen ways to write the line", () => {
  for (const line of LINES) {
    const { faults } = hours({ release: released(line), file: "news.md" });
    assert.equal(faults.length, 1, line);
    assert.equal(
      faults[0].words,
      `The release says "${line}" and the call has no embargo: give "embargo" with day, hour and place, or take that line out`,
    );
    assert.deepEqual([faults[0].file, faults[0].line], ["news.md", 1]);
  }
});

test("the same lines are at peace with an embargo of that day and hour, and one that differs is told first", () => {
  const said = (line, embargo) => hours({ release: released(line), embargo }).told.filter((one) => /^(?:!|first)/.test(one));
  for (const line of LINES.slice(2)) assert.deepEqual(said(line, "2027-03-03 08:00 Europe/Berlin"), [], line);
  for (const line of LINES.slice(0, 2))
    assert.deepEqual(said(line, "2027-03-03 08:00 Europe/Berlin"), [
      `first: The release says "${line}", and this call says 3 March 2027, 08:00 in Berlin (07:00 UTC). Which is right?`,
    ]);
  // The hour in UTC is no other one, nor is noon.
  assert.deepEqual(said("EMBARGOED UNTIL 3 MARCH 2027, 07:00 UTC", "2027-03-03 08:00 Europe/Berlin"), []);
  assert.deepEqual(said("EMBARGOED UNTIL 3 MARCH 2027, NOON", "2027-03-03 12:00 Europe/Berlin"), []);
  assert.deepEqual(said("EMBARGOED UNTIL 3 MARCH 2027, 12 A.M.", "2027-03-03 00:00 Europe/Berlin"), []);
  assert.deepEqual(said("EMBARGOED UNTIL 3 MARCH 2027, 8 PM", "2027-03-03 20:00 Europe/Berlin"), []);
  for (const line of ["EMBARGO UNTIL 2 MARCH 2027, 08:00", "EMBARGO UNTIL 3 MARCH 2027, 8 PM", "EMBARGO UNTIL 3 MARCH 2026, 08:00"])
    assert.match(said(line, "2027-03-03 08:00 Europe/Berlin").join(), /Which is right\?$/, line);
});

test("the line is found under the headline too, and a line for release at once is none", () => {
  const under = "# Lanternfish One goes on sale\n\n**Embargoed until 3 March 2027, 8:00 in Amsterdam**\n\nUtrecht. It opens.";
  const [fault] = hours({ release: under }).faults;
  assert.match(fault.words, /^The release says "Embargoed until 3 March 2027, 8:00 in Amsterdam" and/);
  assert.equal(fault.line, 3);
  for (const line of ["FOR IMMEDIATE RELEASE", "PRESS RELEASE", "Utrecht, 3 March 2025"])
    assert.deepEqual(hours({ release: released(line) }).faults, [], line);
});

const HEAD = "Lanternfish One goes on sale";
const BODY = "Utrecht. The light goes on sale in the shop and costs 89 euros.";
const LINE = "EMBARGOED UNTIL TUESDAY 8AM";
// Where else a release can say it, with the line the answer names.
const ELSEWHERE = {
  "as the second paragraph": [`# ${HEAD}\n\n${BODY}\n\n**${LINE}**\n`, 5],
  "at the end": [`# ${HEAD}\n\n${BODY}\n\n${BODY}\n\nUnder embargo until 3 March 2027, 08:00 CET\n`, 7],
  "as a heading under the headline": [`# ${HEAD}\n\n## ${LINE}\n\n${BODY}\n`, 3],
  "in a list": [`# ${HEAD}\n\n- One\n- Embargoed until Tuesday, 8am\n\n${BODY}\n`, 4],
  "as a quote": [`# ${HEAD}\n\n> ${LINE}\n\n${BODY}\n`, 3],
  "in the headline": [`# EMBARGOED until Tuesday: ${HEAD}\n\n${BODY}\n`, 1],
  "behind the headline": [`# ${HEAD} (embargoed until Tuesday)\n\n${BODY}\n`, 1],
  "at the start of a long paragraph": [`# ${HEAD}\n\n${LINE}. ${BODY} ${BODY} ${BODY} ${BODY}\n`, 3],
  "behind the bold sentence": [`# ${HEAD}\n\n**It opens with one screw.**\n\n${LINE}\n\n${BODY}\n`, 5],
  "behind the place and day": [`# ${HEAD}\n\nUtrecht, today\n\n${LINE}\n\n${BODY}\n`, 5],
};

test("a release that holds itself back is refused without an embargo wherever it says so", () => {
  for (const [where, [release, line]] of Object.entries(ELSEWHERE)) {
    const { faults } = hours({ release });
    assert.deepEqual(faults.map((one) => one.line), [line], where);
    assert.match(faults[0].words, /^The release says ".*embargo.*" and the call has no embargo: give "embargo"/i, where);
    // Of a long paragraph only the sentence is told.
    assert.ok(faults[0].words.length < 260, faults[0].words);
    assert.deepEqual(hours({ release, embargo: "2027-03-02 08:00 Europe/Berlin" }).faults, [], where);
  }
});

test("an embargo of another kind is no line of the release's own, and is told", () => {
  const release = `# The trade embargo ends\n\n${BODY} The oil embargo lasted until 1974.\n`;
  const { faults, notes } = hours({ release });
  assert.deepEqual(faults, []);
  assert.deepEqual(notes.map(({ words }) => words), [
    'The release speaks of an embargo: "The trade embargo ends". If this release is meant, give "embargo".',
    'The release speaks of an embargo: "The oil embargo lasted until 1974.". If this release is meant, give "embargo".',
  ]);
  assert.deepEqual(hours({ release: `# ${HEAD}\n\nSin embargo, la lámpara sale el martes a las 8.\n` }).told, []);
});

const NO_EMBARGO = 'give "embargo" with day, hour and place, or take that line out';

test("above the headline any name of an embargo is refused, of whatever kind it seems to be", () => {
  for (const line of [
    "Embargo on reviews until 3 March 2027, 08:00", "Trade embargo until 3 March 2027, 08:00",
    "Embargo sur toute publication jusqu'au 3 mars 2027", "Embargo on all coverage until Tuesday, 8 AM",
    "Embargoed on all channels until 3 March 2027", "Trade embargo", "Do not share before 3 March 2027", "NOT FOR IMMEDIATE RELEASE",
  ]) {
    const { faults } = hours({ release: released(line) });
    assert.deepEqual(faults.map(({ words, line: at }) => [words, at]),
      [[`The release says "${line}" and the call has no embargo: ${NO_EMBARGO}`, 1]], line);
    // In the words of the release a day or an hour beside the name makes it as sure.
    if (/\d|Tuesday/.test(line)) assert.equal(hours({ release: `# ${HEAD}\n\n${BODY}\n\n${line}\n` }).faults.length, 1, line);
  }
  assert.deepEqual(hours({ release: released("NOT FOR IMMEDIATE RELEASE"), embargo: HOUR }).faults, []);
});

// Sentences of a text that was approved: what the answer tells of each, or nothing.
const TOLD = {
  "No publisher took the story until Tidewell found one in 2024.": "",
  "The letters were confidential until 1990.": "",
  "There was no publication on paper before 2019.": "",
  "Tidewell will das Spiel nicht vor 2028 veröffentlichen.": "says of something that it has to wait",
  "We do not publish the names of riders until they agree.": "says of something that it has to wait",
  "Sie wollte vor ihrem Tod nicht veröffentlichen.": "says of something that it has to wait",
  "After the embargo was lifted in 1995, the island sold cane again.": "speaks of an embargo",
  "Interdit de publication jusqu'en 1960, le roman sort enfin.": "",
  "The 1962 embargo lasted until 2016.": "speaks of an embargo",
  "The embargo ended on 3 March 1995.": "speaks of an embargo",
};

test("an ordinary sentence about waiting is no embargo, and one that could be meant is told first", () => {
  for (const [sentence, says] of Object.entries(TOLD)) {
    const { faults, told } = hours({ release: `# ${HEAD}\n\n${BODY}\n\n${sentence}\n` });
    assert.deepEqual(faults, [], sentence);
    const wanted = says ? [`first: The release ${says}: "${sentence}". If this release is meant, give "embargo".`] : [];
    assert.deepEqual(told.filter((one) => one.startsWith("first")), wanted, sentence);
    // As a headline it is one, and no line that stands before it, but for one with a whole day in it.
    if (!sentence.includes("3 March"))
      assert.deepEqual(readRelease(`# ${sentence}\n\n${BODY}\n`, { file: "release.md" }).faults, [], sentence);
  }
  // Of two such sentences the one with a day still to come counts.
  const both = "The embargo ended on 3 March 1995. The embargo on what we show here ends on 3 March 2027.";
  assert.equal(hours({ release: `# ${HEAD}\n\n${BODY}\n\n${both}\n` }).faults.length, 1);
});

test("settings that say there is none, a line somebody forgot to take out and a rule for looks are no embargo", () => {
  const top = (...lines) => `---\n${lines.join("\n")}\n---\n`;
  const said = (before) => hours({ press: before + PRESS });
  for (const lines of [
    ["embargo: false"], ["embargo: none", "title: One"], ["embargo:"], ["embargoed: no"], ['"embargo": ""'], ["embargo: # the hour"],
    ["embargo:", "title: One"], ["embargo: ~"],
  ])
    assert.deepEqual(said(top(...lines)).told, [], lines.join());
  assert.deepEqual(said("<style>.embargo{color:red}</style>\n<script>const embargo = 1;</script>\n").told, []);
  assert.deepEqual(said("<!-- Embargo: remove this line if there is no embargo -->\n").told,
    ['first: In press.md an embargo stands in a remark, which is left out. If this kit is meant, give "embargo".']);
  for (const lines of [["embargo: true"], ["embargo: soon"], ["embargo: 3 March 2027"], ["embargo:", "  from: 3 March 2027"],
    ["draft: false # embargo until Tuesday"]])
    assert.equal(said(top(...lines)).faults.length, 1, lines.join());
  assert.equal(said("<!-- The embargo ended on 3 March 1995. It is under embargo until 3 March 2027. -->\n").faults.length, 1);
});

test("an embargo in what is left out unseen is refused by its place, and its words are not quoted", () => {
  const refused = (words) => `${words}, and the call has none: give "embargo" with day, hour and place, or take that line out`;
  const release = `# ${HEAD}\n\n${BODY}\n`;
  const top = "---\nembargo: 2027-03-03 08:00\n---\n";
  const remark = "<!-- under embargo until 3 March 2027 -->\n";
  const settings = "an embargo stands in the settings at the top, which are left out";
  for (const [call, file, words, line] of [
    [{ press: top + PRESS }, "press.md", settings, 2],
    [{ release: top + release }, "release.md", settings, 2],
    [{ press: remark + PRESS }, "press.md", "an embargo stands in a remark, which is left out", 1],
    [{ release: remark + release }, "release.md", "an embargo stands in a remark, which is left out", 1],
  ]) {
    assert.deepEqual(hours(call).faults, [{ words: refused(words), file, line }]);
    assert.deepEqual(hours({ ...call, embargo: HOUR }).faults, []);
    assert.ok(!hours({ ...call, embargo: HOUR }).told.some((one) => /which (?:is|are) left out/.test(one)));
    const moved = hours({ ...call, embargo: "2027-03-05 08:00 Europe/Istanbul" }).told;
    assert.ok(moved.includes(`first: In ${file} ${words}, and it names another day or hour than this call. Which is right?`),
      moved.join("\n"));
    // A day that is over says nothing any more.
    assert.deepEqual(hours({ ...call, now: Date.UTC(2027, 2, 10) }).faults, []);
  }
});

test("a release that may go out at once and an embargo in the call are refused until the hour", () => {
  const call = { release: `FOR IMMEDIATE RELEASE\n\n# ${HEAD}\n\n${BODY}\n`, embargo: HOUR };
  assert.deepEqual(hours(call).faults, [{
    words: 'The release says "FOR IMMEDIATE RELEASE" and this call has an embargo until 3 March 2027, 08:00 in Istanbul: ' +
      'take that line out, or leave "embargo" out if it may go out now',
    file: "release.md", line: 1,
  }]);
  assert.equal(hours({ ...call, release: `# ${HEAD}\n\nFor immediate release: ${BODY}\n` }).faults.length, 1);
  assert.deepEqual(hours({ ...call, now: Date.UTC(2027, 2, 4) }).faults, []);
  assert.deepEqual(hours({ ...call, embargo: null }).faults, []);
});

test("after its hour the line stands on a public page, which is said with what to do, in a call without the embargo too", () => {
  const old = (line) =>
    `first: Your release still begins "${line}", which now stands on a public page. ` +
    `Take that line out of release.md and make the call again.`;
  const now = Date.UTC(2027, 2, 3, 5, 2);
  const line = "EMBARGOED UNTIL 3 MARCH 2027, 08:00";
  assert.ok(hours({ release: released(line), embargo: HOUR, now }).told.includes(old(line)));
  assert.deepEqual(hours({ release: released(line), now: Date.UTC(2027, 2, 10) }).told, [old(line)]);
  // The day has to be over everywhere on earth: at noon of the next one in UTC.
  assert.equal(hours({ release: released(line), now: Date.UTC(2027, 2, 4, 11) }).faults.length, 1);
  assert.equal(hours({ release: released(line), now: Date.UTC(2027, 2, 4, 12) }).faults.length, 0);
  // A day by its name beside a whole one that is over is still to come, and that of the whole one is not.
  const later = Date.UTC(2027, 2, 10);
  for (const [mixed, faults] of [
    ["UTRECHT, 3 MARCH 2027: EMBARGOED UNTIL TUESDAY 8AM", 1], ["EMBARGO UNTIL WEDNESDAY, 3 MARCH 2027, NOON", 0],
    ["SPERRFRIST: MITTWOCH, DEN 3. M\u00c4RZ 2027, 8 UHR", 0], ["EMBARGOED UNTIL 3 MARCH 2027 (WEDNESDAY)", 0],
  ])
    assert.equal(hours({ release: released(mixed), now: later }).faults.length, faults, mixed);
  // A day without its year can be next year's.
  assert.equal(hours({ release: released("EMBARGOED UNTIL 3 MARCH, 08:00"), now: Date.UTC(2027, 2, 10) }).faults.length, 1);
});

test("an hour behind a day is no year: 3 March, 08:00 is not a day of 2008", () => {
  for (const line of [
    "EMBARGOED UNTIL 3 MARCH, 08:00",
    "SPERRFRIST: 3. März, 10 Uhr",
    "UNDER EMBARGO UNTIL 3 MARCH 11 AM",
    "EMBARGO JUSQU'AU 3 MARS, 10 H",
  ]) {
    const { faults, notes } = hours({ release: released(line) });
    assert.match(faults[0].words, /and the call has no embargo/, line);
    assert.match(notes[0].words, /^3 March \(no year\) stands in the release/, line);
  }
  assert.match(hours({ press: facts("Out: 3 March 27") }).told[0], /^days: 3 March 2027 stands/);
});

test("an embargo that is over beside a release that names a later one is refused", () => {
  const { faults } = hours({ release: released("EMBARGOED UNTIL 9 MARCH 2027, 08:00"), embargo: HOUR, now: Date.UTC(2027, 2, 4) });
  assert.match(faults[0].words, /^The release says .* which is over\. Give the hour that is right as "embargo", or take that line out$/);
});

test("a text, the terms or a heading of press.md that holds itself back is refused without an embargo, as in a release", () => {
  const under = (part) => `# Lanternfish One\nA light.\n\n${part}\n`;
  const refused = (what, line) =>
    `${what} ${what === "The terms" ? "say" : "says"} "${line}" and the call has no embargo: give "embargo" with day, hour and place, or take that line out`;
  for (const [press, what, line, at] of [
    ["# Lanternfish One\nEmbargoed until 3 March 2027, 08:00.\n", "The sentence", "Embargoed until 3 March 2027, 08:00.", 2],
    [under("## People\n### Ada Lind, under embargo\nShe builds it."), "The words on Ada Lind", "Ada Lind, under embargo", 5],
    [under("## Texts\n### Short\nThis is under embargo."), 'The text "Short"', "This is under embargo.", 6],
    [under("## Texts\n### Short\n- One\n- Do not publish before 3 March 2027"), 'The text "Short"', "Do not publish before 3 March 2027", 7],
    [under("## Texts\n### Embargoed until Tuesday, 8 AM\nIt opens."), 'The text "Embargoed until Tuesday, 8 AM"',
      "Embargoed until Tuesday, 8 AM", 5],
    [under("## Texts\n### Short\nIt opens.\n\n#### Under embargo until 3 March 2027\nMore."), 'The text "Short"',
      "Under embargo until 3 March 2027", 8],
    [under("## Terms\nEmbargo until 3 March 2027, 08:00."), "The terms", "Embargo until 3 March 2027, 08:00.", 5],
    [under("## Terms\nThe trade embargo ends on 3 March 2027."), "The terms", "The trade embargo ends on 3 March 2027.", 5],
    ["# Lanternfish One (embargoed until Tuesday)\nA light.\n", "The name", "Lanternfish One (embargoed until Tuesday)", 1],
  ]) {
    const { faults, notes } = hours({ press });
    assert.deepEqual(faults, [{ words: refused(what, line), file: "press.md", line: at }], line);
    assert.ok(!notes.some(({ words }) => /embargo is spoken of/.test(words)), line);
    assert.deepEqual(hours({ press, embargo: HOUR }).faults, [], line);
    if (/2027/.test(line)) assert.deepEqual(hours({ press, now: Date.UTC(2027, 2, 10) }).faults, [], line);
  }
  // A story that names one, and one that is over, are told as before.
  for (const line of ["The oil embargo lasted until 1974.", "We do not publish the names of riders until they agree."])
    assert.deepEqual(hours({ press: under(`## Texts\n### Short\n${line}`) }).faults, [], line);
  const told = hours({ press: under("## Terms\nEmbargo until 3 March 2025, 08:00.") }).told;
  assert.deepEqual(told, ['first: An embargo is spoken of in the terms, and this call has none: if it still runs, give "embargo" and upload nothing.']);
});

test("a line of press.md beside an embargo in the call: refused where that is over, asked about where it is another", () => {
  const terms = (line) => `# Lanternfish One\nA light.\n\n## Terms\n${line}\n`;
  const line = "Embargo until 3 March 2027, 08:00.";
  const spoken = "days: An embargo is spoken of in the terms, and those words go out as they are.";
  const over = hours({ press: terms(line), embargo: "2026-12-20 08:00 Europe/Paris" });
  assert.deepEqual(over.faults, [{
    words: `The terms say "${line}", and this call says 20 December 2026, 08:00 in Paris (07:00 UTC), which is over. ` +
      'Give the hour that is right as "embargo", or take that line out', file: "press.md", line: 5,
  }]);
  const another = hours({ press: terms(line), embargo: "2027-03-05 08:00 Europe/Istanbul" });
  assert.deepEqual(another.faults, []);
  const question = `first: The terms say "${line}", and this call says 5 March 2027, 08:00 in Istanbul (05:00 UTC). Which is right?`;
  assert.deepEqual(another.told.filter((one) => /embargo is spoken of|Which is right/.test(one)), [question]);
  // The same hour, and a line that is over with the call's: told as words that go out.
  assert.deepEqual(hours({ press: terms(line), embargo: HOUR }).told.filter((one) => !/^days: 3 March/.test(one)), [spoken]);
  const past = hours({ press: terms("Embargo until 19 December 2026, 08:00."), embargo: "2026-12-20 08:00 Europe/Paris" });
  assert.deepEqual([past.faults, past.told.filter((one) => /spoken/.test(one))], [[], [spoken]]);
  // An hour alone names no later day, and a release's line whose own day is over too is an old one.
  const later = "2026-12-20 08:00 Europe/Paris";
  assert.deepEqual(hours({ press: terms("Embargo until 9:00 AM."), embargo: later }).faults, []);
  const old = hours({ release: released("EMBARGOED UNTIL 19 DECEMBER 2026, 08:00"), embargo: later });
  assert.deepEqual([old.faults, old.told.filter((one) => /Take that line out/.test(one)).length], [[], 1]);
  // Of a long line the sentence that says it.
  const long = `${"Free to print with the credit. ".repeat(8)}${line}`;
  assert.match(hours({ press: terms(long) }).faults[0].words, /^The terms say "Embargo until 3 March 2027, 08:00\."/);
});

test("a product that is called Embargo is no line to take out, and one with a day or an until behind it is", () => {
  const named = (name) => hours({ press: `# ${name}\nA light.\n` });
  for (const name of ["Embargo", "Embargo One", "Sperrfrist"]) {
    const { faults, told } = named(name);
    assert.deepEqual([faults, told],
      [[], ['first: An embargo is spoken of in the name, and this call has none: if it still runs, give "embargo" and upload nothing.']], name);
  }
  for (const name of ["Lanternfish One (embargoed)", "Lanternfish One, under embargo", "Embargo until Tuesday", "Embargo 3 March 2027",
    "Sperrfrist bis Dienstag"])
    assert.equal(named(name).faults.length, 1, name);
});

test("a number before a dash is no day of an embargo, and of a stretch its last day counts", () => {
  const release = (line) => released(line);
  const asked = (line, embargo) => hours({ release: release(line), embargo }).told.some((one) => /Which is right/.test(one));
  assert.equal(asked("EMBARGO: Heronbox 2 \u2013 3/12/2027, 8:00", "2027-03-12 08:00 America/New_York"), false);
  assert.equal(asked("EMBARGO: Heronbox 2 \u2013 12 March 2027, 08:00", "2027-03-02 08:00 Europe/Paris"), true);
  assert.equal(asked("EMBARGO: 2 to 12 March 2027, 08:00", "2027-03-02 08:00 Europe/Paris"), true);
  assert.equal(asked("EMBARGO: 2 to 12 March 2027, 08:00", "2027-03-12 08:00 Europe/Paris"), false);
});

// ─── the earlier kit ──────────────────────────────────────────────────────

test("a call that forgets the embargo of an earlier kit is refused with the words to add", () => {
  const { faults } = hours({ earlier: [kitUnder(HOUR)] });
  assert.deepEqual(
    faults.map(({ words }) => words),
    [
      `The earlier kit is under embargo until 3 March 2027, 08:00 in Istanbul (05:00 UTC), and this call has no embargo. ` +
        `Add "embargo": "${HOUR}". If it was lifted, leave "before" out and give a folder of its own`,
    ],
  );
  assert.match(
    hours({ embargo: "2026-12-20 08:00 Europe/Istanbul", earlier: [kitUnder(HOUR)] }).faults[0].words,
    /and the one in this call is over\. Add "embargo"/,
  );
  // Of two kits the one that waits longer.
  assert.match(
    hours({ earlier: [kitUnder(HOUR), kitUnder("2027-04-01 08:00 Europe/Berlin")] }).faults[0].words,
    /Add "embargo": "2027-04-01 08:00 Europe\/Berlin"/,
  );
});

test("an earlier kit stops nothing once its hour is past, where the call has its own, and where it had none", () => {
  assert.deepEqual(hours({ earlier: [kitUnder(HOUR)], now: Date.UTC(2027, 2, 3, 5) }).faults, []);
  assert.deepEqual(hours({ earlier: [kitUnder(HOUR)], embargo: "2027-03-05 08:00 Europe/Istanbul" }).faults, []);
  assert.deepEqual(hours({ earlier: [{ given: "kit", record: { settings: { embargo: null } } }] }).faults, []);
});

// ─── days still to come ───────────────────────────────────────────────────

const WHOLE_DAYS = 'days: Only whole days are looked for: words like "in March" or "next week" are not found.';
const facts = (...lines) => `# Lanternfish One\nA light.\n\n## Facts\n${lines.map((line) => `- ${line}`).join("\n")}\n`;

test("a day to come is told once with every place it stands in, the first with what to ask", () => {
  const press = facts("On sale from: 3 March 2027", "Fair: 5 April 2027");
  const release = "# Lanternfish One goes on sale\n\nUtrecht, 3 March 2027. It opens with one screw.\n";
  const { notes, told } = hours({ press, release });
  assert.deepEqual(told, [
    'days: 3 March 2027 stands in the fact "On sale from" and the release. ' +
      'If it is not public yet, ask for the hour and for the place whose clock counts, then give "embargo": "2027-03-03 HH:MM Area/City".',
    'days: 5 April 2027 stands in the fact "Fair". The same goes for it.',
    WHOLE_DAYS,
  ]);
  assert.deepEqual([notes[0].file, notes[0].line], ["press.md", 5]);
});

test("a day that can be two is told with both, one without its year too, and a past one is not told", () => {
  const first = (line) => hours({ press: facts(line) }).told[0];
  assert.match(
    first("Out: 3/4/2027"),
    /^days: 3\/4\/2027 \(3 April or 4 March\) is still to come and stands in the fact "Out"\. .*"YYYY-MM-DD HH:MM Area\/City"\.$/,
  );
  assert.match(first("Out: 15 April"), /^days: 15 April \(no year\) stands in the fact "Out"\./);
  assert.deepEqual(hours({ press: facts("Founded: 3 March 2023", "Seat: Utrecht") }).told, []);
  assert.deepEqual(hours({ press: facts("Out: March 2027") }).told, [WHOLE_DAYS]);
  assert.deepEqual(hours({ press: facts("Founded: March 2023") }).told, []);
});

test("a day is found wherever words go out: contact, caption, credit, text, person, quote, film, article, terms, language", () => {
  const press = [
    "# Lanternfish One",
    "A light for 1 March 2027.",
    "",
    "## Press contact",
    "press@lanternfish.example, from 2 March 2027 on",
    "",
    "## Pictures",
    '![Taken for 3 March 2027](a.jpg "Photo: Ada Lind, 4 March 2027")',
    "",
    "## Texts",
    "### Short",
    "Out on 5 March 2027.",
    "",
    "## People",
    "### Ada Lind, on leave from 6 March 2027",
    "She is back on 7 March 2027.",
    "",
    "## Quotes",
    "> See you on 8 March 2027.",
    "> Ada Lind",
    "",
  ].join("\n");
  const more = [
    "## Film",
    "![Shown on 9 March 2027](a.mp4)",
    "",
    "## Coverage",
    '- "A light", Wheel Post, 10 March 2027',
    "",
    "## Terms",
    "Free from 11 March 2027.",
    "",
    "## Other languages",
    "- [Dutch, from 12 March 2027](https://lanternfish.example/nl)",
  ].join("\n");
  const told = (text) =>
    hours({ press: text })
      .told.filter((one) => /2027 stands/.test(one))
      .map((one) => Number(/^days: (\d+)/.exec(one)[1]));
  assert.deepEqual(told(press), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(told(`# Lanternfish One\nA light.\n\n${more}`), [9, 10, 11, 12]);
  // Eight are told, the rest counted.
  assert.ok(hours({ press: `${press}\n${more}` }).told.includes("days: And 4 more days still to come."));
});

test("under an embargo its own day is expected, another one is asked about, and the day of a moved one is named", () => {
  const press = facts("On sale from: 5 March 2027", "Fair: 3 March 2027", "Tour: 5 April 2027");
  const { told } = hours({ press, embargo: "2027-03-05 08:00 Europe/Istanbul", earlier: [kitUnder(HOUR)] });
  assert.deepEqual(told, [
    'days: 3 March 2027 stands in the fact "Fair". It is the day of the earlier embargo. Is it still meant?',
    'days: 5 April 2027 stands in the fact "Tour". It is another day than the embargo\'s: look whether it may stand there.',
    WHOLE_DAYS,
  ]);
});

test("the day of a photo's own words is told in the same way", () => {
  const lines = [{ what: "what rain.jpg says of its rights", file: "press.md", at: 12, text: "Free from 3 March 2027" }];
  assert.match(
    daysIn(lines, { embargo: null, now: NOW })[0].words,
    /^3 March 2027 stands in what rain\.jpg says of its rights\. If it is not public yet/,
  );
});

test("a day of the week that is not that day's is asked about, and an embargo spoken of outside the release is told", () => {
  const { told } = hours({ press: facts("Fair: Tuesday, 5 April 2027") });
  assert.equal(told[0], 'ask: 5 April 2027 is a Monday, and the fact "Fair" says "Tuesday". Which is right?');
  const text = "# Lanternfish One\nA light.\n\n## Pictures\n![This is under embargo](a.jpg)\n";
  const spoken = "An embargo is spoken of in the caption of a.jpg, and";
  assert.deepEqual(hours({ press: text }).told,
    [`first: ${spoken} this call has none: if it still runs, give "embargo" and upload nothing.`]);
  assert.deepEqual(hours({ press: text, embargo: HOUR }).told, [`days: ${spoken} those words go out as they are.`]);
});
