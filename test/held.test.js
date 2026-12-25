"use strict";

// lib/held.js: what says that a text may not go out yet, in the ten languages, and what only
// sounds like it. A release is refused by these words, so both sides count.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, inTime } = require("./helpers");
const { SURE, DATED, PAST, OWN, MAYBE, heldIn, namesEmbargo, speaksOfEmbargo } = require(path.join(LIB, "held"));

const levelOf = (text) => heldIn(text)?.level ?? 0;
// Whether a text is held back while no day in it is over.
const isHeld = (text) => levelOf(text) >= DATED;

test("a text that is held back says so in many ways and in ten languages", () => {
  for (const text of [
    "EMBARGOED UNTIL TUESDAY 8AM", "Under embargo until 3 March 2027, 08:00 CET", "EMBARGOED until Tuesday: Lanternfish One goes on sale",
    "Lanternfish One goes on sale (embargoed until Tuesday)", "STRICTLY CONFIDENTIAL UNTIL TUESDAY, 8 AM",
    "Hold for release until Wednesday",
    "NOT FOR RELEASE UNTIL TUESDAY 8AM", "DO NOT PUBLISH BEFORE TUESDAY, 8 AM", "Not to be published before Tuesday, 8 AM",
    "Please do not publish or broadcast this release before Tuesday", "Under NDA until Tuesday 8 AM", "This is under embargo.",
    "Everything in here is strictly under embargo and is to be passed on to nobody at all", "Embargo: Tuesday",
    "Sperrfrist: 4. März", "Sperrvermerk: Dienstag 8 Uhr", "Nicht veröffentlichen vor Dienstag, 8 Uhr",
    "Nicht vor Dienstag veröffentlichen",
    "Vor Dienstag nicht veröffentlichen", "Vertraulich bis Dienstag", "SALI 08:00'DEN ÖNCE YAYINLANMAZ", "Salı 8'e kadar yayınlamayınız",
    "Bu metin salıya kadar ambargoludur", "NE PAS DIFFUSER AVANT MARDI 8H", "Confidentiel jusqu’à mardi", "Embargo jusqu'au 3 mars",
    "NO PUBLICAR ANTES DEL MARTES A LAS 8", "No publicar hasta el martes", "Não publicar antes de terça", "Non pubblicare prima di martedì",
    "Niet publiceren voor dinsdag", "Vertrouwelijk tot dinsdag", "解禁日時：3月3日 8:00", "3月3日8時まで公開禁止", "エンバーゴ", "محظور النشر حتى 3 مارس",
    "لا ينشر قبل الثلاثاء", "ЭМБАРГО до вторника 8:00", "Не публиковать до вторника",
    "Please respect the embargo.", "The embargo lifts when the fair opens its doors.",
    "The release that you have here is under embargo and has to stay with you",
    "You get this a week ahead of the fair and under embargo.",
    "Under embargo until the fair opens its doors, then everybody may write",
  ])
    assert.ok(isHeld(text), text);
});

test("letters set apart are read as the word they are", () => {
  for (const text of ["E M B A R G O E D until Tuesday 8 AM", "S T R I C T L Y E M B A R G O E D", "S P E R R F R I S T bis Dienstag"])
    assert.equal(levelOf(text), SURE, text);
  assert.equal(levelOf("A B C D E F G"), 0);
});

test("the weaker words count on a line of a release's own alone", () => {
  for (const text of ["Release after Tuesday 8 AM", "Hold until Tuesday", "nicht vor Montag", "PAS AVANT LE 3 MARS"])
    assert.deepEqual([levelOf(text), speaksOfEmbargo(text), speaksOfEmbargo(text, { own: true })], [OWN, false, true], text);
});

test("an embargo on a kind of news is no other embargo, and a day or an hour makes one of any kind sure", () => {
  for (const text of [
    "Embargo on reviews until 3 March 2027, 08:00", "Embargo on all coverage until Tuesday, 8 AM",
    "Embargoed on all channels until 3 March 2027", "Embargo on previews: 3 March 2027, 08:00", "Trade embargo until 3 March 2027",
    "Embargo sur toute publication jusqu'au 3 mars 2027", "Embargo commercial jusqu'au 3 mars 2027",
    "Embargo sobre reseñas hasta el 3 de marzo de 2027", "Embargo gegen Veröffentlichung bis 3. März 2027", "Embargo on reviews",
    "The embargo on what we show you here ends for all of you on 3 March 2027",
  ])
    assert.ok(isHeld(text), text);
});

test("an embargo between countries, or one a story tells of, holds nothing back and can be told", () => {
  for (const text of [
    "The trade embargo ends, Lanternfish sells again.", "The oil embargo lasted until 1974.", "L'embargo commercial jusqu'en 1974",
    "The 1962 embargo lasted until 2016.", "After the embargo was lifted in 1995, the island sold cane again.",
    "The exhibition shows life under the embargo.", "The text tells of life under embargo.",
    "Under embargo, the island built its own cars.",
    "El embargo de su casa duró hasta 2019.",
    "Embargo: remove this line if there is no embargo",
  ])
    assert.deepEqual([levelOf(text), speaksOfEmbargo(text, { own: true }), namesEmbargo(text)], [MAYBE, false, true], text);
});

test("words that hold back something else than this text are doubtful, and with a day to come they are sure", () => {
  for (const text of [
    "We do not publish the names of riders until they agree.", "Sie wollte vor ihrem Tod nicht veröffentlichen.",
    "Tidewell will das Spiel nicht vor 2028 veröffentlichen.", "The letters were confidential until 1990.",
    "There was no publication on paper before 2019.",
    "Interdit de publication jusqu'en 1960, le roman sort enfin.", "The diaries cannot be published until the court agrees.",
  ])
    assert.equal(levelOf(text), MAYBE, text);
  assert.equal(levelOf("We do not publish the names of riders until Tuesday."), DATED);
  assert.equal(levelOf("Tidewell will das Spiel nicht vor dem 3. März 2028 veröffentlichen."), DATED);
});

// What is said of sharing as well as of publishing, each in a line of its own.
const HELD_BY_SHARING = [
  "Do not share before 3 March 2027", "Not to be shared before 8 AM on Tuesday", "Not for distribution before 3 March 2027",
  "Do not distribute until Tuesday", "Please do not post until Tuesday", "Publication not permitted before 3 March 2027",
  "Must not go live before 3 March", "Please keep this to yourself until 3 March", "NOT FOR IMMEDIATE RELEASE",
  "Bitte erst ab Dienstag veröffentlichen", "Nicht teilen vor Dienstag, 8 Uhr", "Veröffentlichung nicht gestattet vor dem 3. März 2027",
  "Nicht zur sofortigen Veröffentlichung", "Lütfen 3 Mart 2027 tarihine kadar dağıtmayınız", "Salıdan önce paylaşılması yasaktır",
  "Merci de ne pas partager avant mardi", "Publication non autorisée avant le 3 mars", "No compartir antes del martes",
  "Publicación no autorizada hasta el 3 de marzo", "Não compartilhar antes de 3 de março", "Divulgação não autorizada até 3 de março",
  "Non condividere prima di martedì", "Pubblicazione non consentita prima del 3 marzo", "Niet delen voor dinsdag",
  "Publicatie niet toegestaan voor 3 maart", "公開は3月3日8時まで控えてください", "لا يسمح بالنشر قبل 3 مارس", "غير مخصص للنشر الفوري",
  "Не распространять до 3 марта", "Публикация запрещена до 3 марта",
];

test("do not share, not permitted, not for immediate release and their like hold a text back in ten languages", () => {
  for (const text of HELD_BY_SHARING) assert.ok(isHeld(text), text);
});

test("the same words about something else say nothing", () => {
  for (const text of [
    "Do not share your charger before the light is full.", "Do not post the lamp until you took the battery out.",
    "Not for distribution in the United States.", "The film did not go live until the rain ended.", "Hold for release and pull the lever.",
    "Nicht teilen, bis das Licht blinkt.", "No publisher took the story until Tidewell found one in 2024.",
  ])
    assert.equal(levelOf(text), 0, text);
});

test("a day that is over makes a story of what is no order, and is no end of a sentence in the middle of one", () => {
  const isOver = (text) => /1995/.test(text);
  const of = (text) => heldIn(text, { isOver });
  assert.equal(of("The embargo ended on 3 March 1995.").level, MAYBE);
  assert.equal(of("Embargoed until 3 March 1995").level, PAST);
  assert.equal(of("Confidential until 1995").level, MAYBE);
  // Of two sentences the one whose day is still to come counts.
  assert.equal(of("The embargo ended on 3 March 1995. The embargo on what we show ends on 3 March 2027.").level, DATED);
  assert.equal(heldIn("Sperrfrist: 3. März 2027, 8 Uhr").text, "Sperrfrist: 3. März 2027, 8 Uhr");
});

test("ordinary sentences hold nothing back", () => {
  for (const text of [
    "", "Released today", "The reembargoer", "Sin embargo, la lámpara sale a la venta el martes a las 8.", "No embargo.",
    "The first model was not released until 2019.", "Do not release the lever until it clicks.", "We do not publish prices.",
    "The lamp was not on sale before March.", "Das Album wurde nicht veröffentlicht, bis der Winter kam.",
    "Yazılım salıdan önce yayınlandı.", "Handelsembargo endet", "Do not use the light before it is charged.",
    "Embargo: none", "Embargo: keins", "Kein Embargo", "Keine Sperrfrist", "Our lamp is embargo-free.",
    "This release is not under embargo.", "Ambargo yok",
  ])
    assert.equal(levelOf(text), 0, text);
});

test("of a long text only the sentence that says it is given", () => {
  const long = "Utrecht. The light goes on sale. ".repeat(20);
  assert.equal(heldIn(`${long}It is under embargo until Tuesday. ${long}`).text, "It is under embargo until Tuesday.");
});

test("a text of 100,000 letters is read in time with its length", () => {
  for (const words of ["embargo ", "nicht vor ", "no publish ", "a b c d e f ", "do not ", "まで", "ambargo\n", "kadar yayinla ",
    "\u3002", "%", "\nx", "embargo tuesday ", "3 march embargo ", "公開まで", "do not share until tuesday x "]) {
    const text = words.repeat(100_000 / words.length);
    assert.ok(inTime(400, () => heldIn(text)), words);
  }
});

test("embargo-free is no embargo, and free of one from a day on is", () => {
  const free = [
    "Our lamp is embargo-free.", "Embargo-free", "No embargo applies to this release of 3 March 2027.",
    "Sin embargo, a partir del 3 de marzo de 2027 la tienda abre los lunes.", "Sin embargo, desde 2019 la l\u00e1mpara se vende.",
  ];
  for (const text of free) assert.equal(heldIn(text), null, text);
  for (const text of [
    "Embargo free from 3 March 2027", "Embargo-free from Tuesday", "Embargo free: 3 March 2027", "Embargo free on 3 March 2027",
    "Embargofrei ab 3. M\u00e4rz 2027", "Embargo-free after 8 AM", "Embargo free 3 March 2027",
    "No embargo after 3 March 2027", "No longer under embargo from Tuesday", "Not embargoed after 8 AM",
    "Ohne Sperrfrist ab 3. M\u00e4rz 2027",
    "Kein Embargo mehr ab 3. M\u00e4rz 2027", "Sans embargo \u00e0 partir du 3 mars 2027", "Senza embargo dal 3 marzo 2027",
    "Geen embargo vanaf 3 maart 2027",
    "\u0411\u0435\u0437 \u044d\u043c\u0431\u0430\u0440\u0433\u043e \u0441 3 \u043c\u0430\u0440\u0442\u0430 2027",
  ])
    assert.ok(heldIn(text)?.level >= DATED, text);
});

test("thousands of remarks and of sentences that only tell of an embargo are read in a moment", () => {
  assert.ok(inTime(400, () => Array.from({ length: 25_000 }, () => heldIn("%%"))), "remarks");
  for (const sentence of ["the oil embargo. ", "the 1962 embargo lasted\n", "we do not publish names before may. "])
    assert.ok(inTime(800, () => heldIn(sentence.repeat(100_000 / sentence.length))), sentence);
});
