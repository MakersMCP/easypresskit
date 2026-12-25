"use strict";

// lib/words.js: the kit's own tables. A word that means two things, or one a table lacks
// in one language, is found here and by nobody else.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { LIB, inTime } = require("./helpers");
const w = require(path.join(LIB, "words"));
const { readPress } = require(path.join(LIB, "pressmd"));

const inTable = (language, part) => w.PARTS[language][part].split(",").map((word) => word.trim());

test("every language has every part and every word of the page, with its placeholders", () => {
  assert.deepEqual(w.LANGUAGES, ["en", "de", "tr", "fr", "es", "pt", "it", "nl", "ja", "ar"]);
  for (const language of w.LANGUAGES) {
    assert.deepEqual(Object.keys(w.PARTS[language]).sort(), [...w.KEYS].sort(), language);
    assert.deepEqual(Object.keys(w.WORDS[language]).sort(), Object.keys(w.WORDS.en).sort(), language);
    for (const [key, words] of Object.entries(w.WORDS[language])) {
      assert.ok(words.trim(), `${language} ${key}`);
      const held = (words.match(/\{[a-zA-Z]+\}/g) || []).sort();
      assert.deepEqual(held, (w.WORDS.en[key].match(/\{[a-zA-Z]+\}/g) || []).sort(), `${language} ${key}`);
    }
  }
});

test("each word of the tables is read as its own part, and no word belongs to two", () => {
  const owner = new Map();
  for (const language of w.LANGUAGES) {
    for (const part of w.KEYS) {
      for (const word of inTable(language, part)) {
        const folded = w.asHeading(word);
        const known = owner.get(folded);
        assert.ok(!known || known.part === part, `"${word}" is ${part} in ${language} and ${known?.part} in ${known?.language}`);
        owner.set(folded, { language, part });
        for (const written of [word, word.toUpperCase(), `${word}:`, `  ${word} `]) assert.equal(w.partOf(written).part, part, written);
      }
    }
  }
  assert.ok(owner.size > 150, String(owner.size));
});

test("the words people write beside the kit's own are read, and a part the kit does not have stays unknown", () => {
  const words = {
    contact: ["Media enquiries", "Press enquiries", "Prensa", "Presse-Kontakt", "Persvragen", "Medya iletişimi"],
    facts: ["Product information", "Ürün bilgileri", "Produktinformationen", "Informations produit", "Productinformatie", "معلومات المنتج"],
    terms: ["Usage rights", "Kullanım hakları", "Droits d’usage", "Derechos de uso", "Diritti d’uso", "Gebruiksrechten", "使用権"],
    texts: ["テキスト", "النصوص", "Pressetexte", "Yazılar", "Texto", "Testo", "Tekst", "Copy"],
  };
  for (const [part, all] of Object.entries(words)) for (const word of all) assert.deepEqual(w.partOf(word), { part }, word);
  for (const word of ["Awards", "Books", "Biography", "Features", "Hosts", "Agent"]) {
    assert.deepEqual([word, w.partOf(word), w.nearest(word)], [word, {}, null]);
    const { faults } = readPress(`# Lanternfish\nA light.\n\n## ${word}\nWords.\n`, { file: "press.md" });
    assert.match(faults[0].words, new RegExp(`a text goes under "## Texts" as "### ${word}"$`));
  }
});

test(
  "a heading that names two kinds is told as both, a part put before a colon gives the page its own words, " +
    "and a release is told as one",
  () => {
    assert.deepEqual(
      w.partOf("Facts and press contact").parts.map(({ part }) => part),
      ["facts", "contact"],
    );
    assert.deepEqual(w.partOf("facts: Tények"), { part: "facts", heading: "Tények" });
    assert.deepEqual(w.partOf("Fakten： 数字"), { part: "facts", heading: "数字" });
    assert.deepEqual(w.partOf("Our weather: today"), {});
    for (const word of ["Press release", "Pressemitteilung", "Basın bülteni"]) assert.deepEqual(w.partOf(word), { release: true });
    for (const title of ["Short", "Kısa", "50 words", "About Lanternfish"])
      assert.deepEqual(w.partOf(title), { part: "texts", title: true });
    assert.deepEqual(w.partOf("Weather"), {});
  },
);

test("the nearest known word is told for one written wrong, in its own language, and none where nothing is near", () => {
  for (const [given, word, part] of [
    ["Bildmateriel", "Bildmaterial", "pictures"],
    ["Fcts", "Facts", "facts"],
    ["Kontak", "Kontakt", "contact"],
  ]) {
    assert.deepEqual(w.partOf(given), {}, given);
    assert.deepEqual(w.nearest(given), { word, part });
  }
  for (const given of ["Weather", "xyz", "", "a".repeat(8000), "Tények"]) assert.equal(w.nearest(given), null, given.slice(0, 9));
});

test("a heading of 8,000 signs is looked at in no time", () => {
  for (const sign of [" ", "a ", ",", "-", ":", "&", "と"]) {
    const heading = sign.repeat(Math.floor(8000 / sign.length));
    assert.ok(inTime(200, () => [w.partOf(heading), w.nearest(heading)]), JSON.stringify(sign));
  }
});

test("the caller's words take the place of the table's, and a language without a table says which stand in English", () => {
  assert.deepEqual(w.pageWords("pt-BR").english, []);
  assert.equal(w.pageWords("tr", { kit: "Basın" }).words.kit, "Basın");
  const { words, english } = w.pageWords("fi", { kit: "Lehdistölle", asOf: "Päivitetty {date}" });
  assert.equal(words.kit, "Lehdistölle");
  assert.deepEqual(
    english,
    Object.keys(w.WORDS.en).filter((key) => key !== "kit" && key !== "asOf"),
  );
  assert.equal(w.say(words, "asOf", { date: "3.3.2027" }), "Päivitetty 3.3.2027");
  assert.deepEqual(
    [w.placeholders("asOf"), w.placeholders("kit"), w.placeholders("embargo")],
    [["{date}"], [], ["{date}", "{time}", "{utc}"]],
  );
  assert.equal(w.say({ x: "{constructor} {n}" }, "x", { n: 2 }), "{constructor} 2");
});

test(
  "the city of a zone is said in the ten languages, one the table lacks by its own name, and every zone of " + "the table is one Node has",
  () => {
    assert.deepEqual(w.placeOf("Europe/Istanbul", "tr"), { place: "İstanbul", known: true });
    assert.deepEqual(w.placeOf("Asia/Calcutta", "en"), w.placeOf("Asia/Kolkata", "en"));
    assert.deepEqual(w.placeOf("Antarctica/Dumont_Durville", "de"), { place: "Dumont Durville", known: false });
    assert.equal(w.placeOf("Europe/Istanbul", "fi").known, false);
    assert.deepEqual(w.placeOf("UTC", "ja"), { place: "UTC", known: true });
    for (const [zone, names] of Object.entries(w.PLACES)) {
      assert.ok(names.en, zone);
      new Intl.DateTimeFormat("en", { timeZone: zone });
      for (const language of Object.keys(names)) assert.ok(w.LANGUAGES.includes(language), `${zone} ${language}`);
    }
  },
);

test("the embargo's line says the hour of its place and the one in UTC, once where these are the same", () => {
  const line = (language, place) =>
    w.embargoWords(w.pageWords(language).words, language, { date: "3 March 2027", time: "08:00", place, utc: "05:00" });
  assert.equal(line("en", "Istanbul"), "Embargo until 3 March 2027, 08:00 in Istanbul (05:00 UTC)");
  assert.equal(line("fr", "Le Caire"), "Sous embargo jusqu’au 3 March 2027, 08:00, heure du Caire (05:00 UTC)");
  for (const language of w.LANGUAGES) {
    assert.ok(line(language, "Istanbul").includes("05:00 UTC"), language);
    assert.ok(!line(language, "UTC").includes("05:00") && line(language, "UTC").includes("08:00"), language);
  }
});

test("from when the page's address holds is said in the ten languages, with the city as each writes it", () => {
  const { dayWords } = require(path.join(LIB, "days"));
  const opens = (language, iso, zone) =>
    w.opensWords(w.pageWords(language).words, language,
      { date: dayWords(iso, language), time: "07:00", place: w.placeOf(zone, language).place });
  const said = {
    en: "from 16 February 2027, 07:00 in London", de: "ab 16. Februar 2027, 07:00 Uhr in London",
    tr: "16 Şubat 2027, Londra saatiyle 07:00 itibarıyla yayında", fr: "à partir du 16 février 2027, 07:00, heure de Londres",
    es: "a partir del 16 de febrero de 2027 a las 07:00, hora de Londres",
    pt: "a partir de 16 de fevereiro de 2027, às 07:00, hora de Londres",
    it: "dal 16 febbraio 2027, ore 07:00 a Londra", nl: "vanaf 16 februari 2027, 07:00 uur in Londen",
    ja: "2027年2月16日 07:00（ロンドン時間）から", ar: "ابتداء من 16 فبراير 2027، الساعة 07:00 بتوقيت لندن",
  };
  assert.deepEqual(Object.keys(said).sort(), [...w.LANGUAGES].sort());
  for (const [language, words] of Object.entries(said))
    assert.equal(opens(language, "2027-02-16", "Europe/London").replace(/[\u200e\u200f]/g, ""), words);
  assert.equal(opens("it", "2027-02-08", "Africa/Cairo"), "dall’8 febbraio 2027, ore 07:00 al Cairo");
  assert.equal(opens("fr", "2027-02-08", "Africa/Cairo"), "à partir du 8 février 2027, 07:00, heure du Caire");
  assert.deepEqual(w.placeholders("opens"), ["{date}", "{time}"]);
});

test("a value that says nothing is told, a word like open only where a price or a day is asked for", () => {
  for (const value of ["tbd", "TBA.", "?", "-", "...", "n/a", "xx"]) assert.equal(w.saysNothing(value, "Weight"), true, value);
  for (const [value, label, is] of [
    ["offen", "Preis", true],
    ["offen", "Quelle", false],
    ["89 euros", "Price", false],
    ["€", "Price", false],
    ["0", "x", false],
  ])
    assert.equal(w.saysNothing(value, label), is, value);
});

test("a line that says a release may go out is known, and one that says it may go out now", () => {
  assert.equal(w.isImmediate("FOR IMMEDIATE RELEASE"), true);
  assert.equal(w.isImmediate("For immediate release of the brake"), false);
  assert.equal(w.isReleaseWord("Pressemitteilung:"), true);
  for (const text of ["For immediate release: Utrecht, 3 March", "Zur sofortigen Veröffentlichung", "Pour diffusion immédiate", "即時公開"])
    assert.equal(w.atOnceIn(text), true, text);
  for (const text of ["FOR RELEASE", "報道関係各位", "Yayına hazır", "The release of the brake is immediate"])
    assert.equal(w.atOnceIn(text), false, text);
});

test("a credit is cut into its word and its name", () => {
  for (const [text, word, name] of [
    ["Photo: Ada Lind", "Photo:", "Ada Lind"],
    ["Foto: Ada", "Foto:", "Ada"],
    ["Photo by Ada Lind", "Photo by", "Ada Lind"],
    ["写真：阿部", "写真：", "阿部"],
    ["© Ada Lind", "©", "Ada Lind"],
    ["Ada Lind", "", "Ada Lind"],
    ["Photo", "Photo", ""],
  ])
    assert.deepEqual(w.creditOf(text), { word, name });
});

test("the usual words for a credit are known in each of the ten languages", () => {
  for (const word of [
    "Photo credit", "Image credits", "Fotocredit", "Fotocredits", "Bildcredit", "Bildcredits", "Fotonachweis", "Fotoğraf kaynağı",
    "Görsel kaynağı", "Crédits photos", "Crédit photographique", "Créditos fotográficos", "Créditos de las fotos", "Créditos das fotos",
    "Crédito de imagem", "Crediti fotografici", "Crediti immagini", "Fotoverantwoording", "画像提供", "写真クレジット", "مصدر الصورة",
  ])
    assert.deepEqual(w.creditOf(`${word}: Ada Lind`), { word: `${word}:`, name: "Ada Lind" }, word);
});

// ─── what each language writes of its own ─────────────────────────────────

const { dayWords } = require(path.join(LIB, "days"));
const wordsOf = (tag) => w.pageWords(tag).words;
const until = (tag, day, zone, time = "09:00") =>
  w.embargoWords(wordsOf(tag), tag, { date: dayWords(day, tag, { weekday: true }), time, place: w.placeOf(zone, tag).place, utc: "05:00" })
    .replace(/[\u200e\u200f]/g, "");
const since = (tag, day) => w.asOfWords(wordsOf(tag), tag, dayWords(day, tag)).replace(/[\u200e\u200f]/g, "");

test("an hour is the hour of a city, joined to its name as each language does", () => {
  for (const [tag, zone, words] of [
    ["es", "Europe/Madrid", "Embargo hasta el martes, 2 de marzo de 2027 a las 09:00, hora de Madrid (05:00 UTC)"],
    ["pt", "Africa/Cairo", "Embargo até terça-feira, 2 de março de 2027, às 09:00, hora do Cairo (05:00 UTC)"],
    ["fr", "Europe/Amsterdam", "Sous embargo jusqu’au mardi 2 mars 2027, 09:00, heure d’Amsterdam (05:00 UTC)"],
    ["fr", "America/Havana", "Sous embargo jusqu’au mardi 2 mars 2027, 09:00, heure de La Havane (05:00 UTC)"],
    ["tr", "Europe/Istanbul", "Ambargo bitişi: 2 Mart 2027 Salı, İstanbul saatiyle 09:00 (05:00 UTC)"],
    ["it", "America/Havana", "Embargo fino a martedì 2 marzo 2027, ore 09:00 all’Avana (05:00 UTC)"],
  ])
    assert.equal(until(tag, "2027-03-02", zone), words);
  assert.ok(until("es", "2027-03-02", "Europe/Madrid", "01:30").includes(" a la 01:30, hora de Madrid"));
  assert.ok(until("pt", "2027-03-02", "Europe/Lisbon", "01:30").includes(", à 01:30, hora de Lisboa"));
});

test("the day of the kit is said as a day of its facts, and no language says until, or the 8th and the 1st wrong", () => {
  assert.deepEqual(
    ["fr", "es", "pt", "it", "ar"].map((tag) => since(tag, "2027-03-02")),
    ["Données au 2 mars 2027", "Datos a 2 de marzo de 2027", "Dados de 2 de março de 2027", "Dati al 2 marzo 2027", "بتاريخ 2 مارس 2027"],
  );
  assert.deepEqual([since("it", "2027-03-08"), since("it", "2027-03-11")], ["Dati all’8 marzo 2027", "Dati all’11 marzo 2027"]);
  assert.deepEqual([since("fr", "2027-03-01"), since("it", "2027-03-01")], ["Données au 1er mars 2027", "Dati al 1º marzo 2027"]);
  assert.deepEqual([since("pt-BR", "2027-03-01"), since("pt", "2027-03-01")], ["Dados de 1º de março de 2027",
    "Dados de 1 de março de 2027"]);
  assert.equal(since("fr", "2027-03-11"), "Données au 11 mars 2027");
});

test("Arabic counts by a label and its number, as its noun changes with each", () => {
  const { words } = w.pageWords("ar");
  assert.deepEqual(
    [w.say(words, "words", { n: 3 }), w.say(words, "letters", { n: 11 }), w.say(words, "allOne", { n: 2, kind: "JPG" })],
    ["عدد الكلمات: 3", "عدد الأحرف: 11", "عدد الصور: 2، كلها JPG"],
  );
});

test("Brazil has its own words, hints and cities, and Portugal keeps its own", () => {
  assert.deepEqual([wordsOf("pt-BR").logos, wordsOf("pt-BR").contact, wordsOf("pt-BR").release], ["Logotipos", "Contato de imprensa",
    "Comunicado à imprensa"]);
  assert.deepEqual([wordsOf("pt").logos, wordsOf("pt").contact], ["Logos", "Contacto de imprensa"]);
  assert.deepEqual([w.partWord("contact", "pt-BR"), w.partWord("contact", "pt-PT"), w.partWord("logos", "pt-br")],
    ["Contato de imprensa", w.partWord("contact", "pt"), "Logotipos"]);
  const cities = (tag) => ["America/New_York", "Europe/Moscow", "Europe/Amsterdam", "Africa/Johannesburg"].map((zone) => w.placeOf(zone,
    tag).place);
  assert.deepEqual(cities("pt-BR"), ["Nova York", "Moscou", "Amsterdã", "Joanesburgo"]);
  assert.notEqual(cities("pt")[2], "Amsterdã");
  assert.ok(until("pt-BR", "2027-03-02", "America/Sao_Paulo").endsWith("às 09:00, horário de Brasília (05:00 UTC)"));
  assert.equal(w.pageWords("pt-BR", { logos: "Marca" }).words.logos, "Marca");
});

test("en is an and only between two parts, or behind a Dutch one, and prensa alone is the contact", () => {
  for (const [heading, part] of [
    ["Apariciones en prensa", "coverage"], ["En prensa", "coverage"], ["Hablan de nosotros", "coverage"], ["Uso de imágenes en prensa",
      "terms"],
    ["Prensa", "contact"], ["Imprensa", "contact"], ["Prensa y contacto", "contact"], ["Feiten en cijfers", "facts"],
  ])
    assert.equal(w.partOf(heading).part, part, heading);
  for (const heading of ["Lanternfish en prensa", "Nosotros en prensa", "Uso en prensa"]) {
    assert.deepEqual(w.partOf(heading), {}, heading);
    assert.equal(w.nearest(heading), null, heading);
  }
  assert.deepEqual(w.partOf("Foto’s en logo’s").parts.map(({ part }) => part), ["pictures", "logos"]);
  assert.deepEqual(w.partOf("写真・動画").parts.map(({ part }) => part), ["pictures", "film"]);
});

test("the usual headings of the ten languages are known, and an alef counts with its signs or without", () => {
  const known = {
    contact: "Pressestelle, Bize ulaşın, Service de presse, Relations presse, Per la stampa, お問い合わせ先, 問い合わせ先, معلومات الاتصال, تواصل معنا",
    facts: "Factsheet, En chiffres, Repères, Características, Especificaciones, Informações, Especificações, Caratteristiche, " +
      "Dati tecnici, In sintesi, Kerncijfers, 会社情報, 企業概要, 製品仕様, スペック, 特長",
    pictures: "Bildergalerie, Produktbilder, Basın fotoğrafları, Ürün görselleri, Foto stampa, Persbeelden, 製品画像, 商品画像, صور صحفية",
    texts: "Wer wir sind, Biz kimiz, Qui sommes-nous, Wie we zijn, 会社紹介, 製品紹介, قصتنا, عن الشركة",
    people: "Ekibimiz, Time, Ons team, فريقنا",
    coverage: "In den Medien, Pressespiegel, Medyada, Dans les médias, Ils en parlent, Saiu na mídia, Parlano di noi, In het nieuws, " +
      "Media-aandacht, التغطية الإعلامية, في وسائل الاعلام",
    terms: "Nutzungshinweise, Auteursrecht", quotes: "Depoimentos", logos: "ロゴマーク",
  };
  for (const [part, headings] of Object.entries(known))
    for (const heading of headings.split(", ")) assert.equal(w.partOf(heading).part, part, heading);
  assert.equal(w.fold("أهم إعلان آخر"), w.fold("اهم اعلان اخر"));
});

test("the page's own heading of a text is read back as a text in each language", () => {
  for (const tag of [...w.LANGUAGES, "pt-BR"]) {
    const heading = w.say(wordsOf(tag), "about", { name: "Lanternfish" });
    assert.deepEqual(w.partOf(heading), { part: "texts", title: true }, heading);
  }
  for (const heading of ["Acerca de Lanternfish", "حول Lanternfish"]) assert.equal(w.partOf(heading).part, "texts", heading);
});

test("a release is known by each of its usual names, one or many", () => {
  for (const words of [
    "Notas de prensa", "Comunicados de imprensa", "Communiqués de presse", "Comunicati stampa", "Persberichten", "Basın bültenleri",
    "Basın duyurusu", "Medieninformation", "Pressemeldung", "بيانات صحفية", "Comunicado à imprensa",
  ])
    assert.equal(w.isReleaseWord(words), true, words);
  for (const tag of [...w.LANGUAGES, "pt-BR"]) assert.equal(w.isReleaseWord(wordsOf(tag).release), true, tag);
});

test("a word that puts a value off says nothing in each of the ten languages, one that says to ask only for a price or a day", () => {
  for (const value of ["coming soon", "To follow.", "not yet known", "noch nicht bekannt", "Yakında", "Bientôt", "Próximamente", "Em breve",
    "In arrivo", "Volgt", "後日発表", "قريبا"])
    assert.equal(w.saysNothing(value, "Weight"), true, value);
  for (const value of ["on request", "auf Anfrage", "Talep üzerine", "Sur demande", "A consultar", "Sob consulta", "Su richiesta",
    "Op aanvraag",
    "お問い合わせください", "عند الطلب"]) {
    assert.equal(w.saysNothing(value, "Price"), true, value);
    assert.equal(w.saysNothing(value, "Interviews"), false, value);
  }
});
