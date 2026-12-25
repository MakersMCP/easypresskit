"use strict";

// Every word the kit knows a thing by, in the ten languages its own words are written
// in: the parts of press.md, the page's words, the lines that fill a gap, cities, and
// the words by which a credit, an embargo, a release or a value without words is told.
// What reads them stands at the end. Nothing here asks the machine for anything, as
// build() reads a text with it (kit lessons 7.66).

const LANGUAGES = ["en", "de", "tr", "fr", "es", "pt", "it", "nl", "ja", "ar"];

// The names of the parts by which a hint calls them, in the order it lists them.
const NAMES = {
  contact: "Press contact", facts: "Facts", pictures: "Pictures", logos: "Logos", texts: "Texts", people: "People",
  quotes: "Quotes", film: "Film", coverage: "Coverage", terms: "Terms", languages: "Other languages",
};
const KEYS = Object.keys(NAMES);

// The words a part's heading is known by. The first of each is the one the kit uses in
// its hints. Any language's word is taken in any kit, and no word stands in two parts.
const PARTS = {
  en: {
    contact:
      "Press contact, Contact, Contacts, Media contact, Contact us, Get in touch, Press enquiries, Media enquiries, " +
      "Press inquiries, Media inquiries",
    facts:
      "Facts, The facts, Key facts, Quick facts, Product facts, Facts and figures, Fact sheet, Figures, Numbers, " +
      "At a glance, Details, Specs, Specifications, Product information, Product info, Product details, Company facts",
    pictures: "Pictures, Images, Photos, Gallery, Photography, Press photos, Press pictures, Product photos, Screenshots, Screens",
    logos: "Logos, Logo, Logotypes, Brand assets",
    texts:
      "Texts, Text, Press texts, Copy, About, About us, Who we are, Description, Descriptions, Boilerplate, Story, The story, " +
      "Our story, Words, Summary",
    people: "People, The people, Team, The team, Our team, Founders, Founder",
    quotes: "Quotes, Quote",
    film: "Film, Films, Video, Videos, Trailer",
    coverage: "Coverage, Press coverage, In the press, Press so far, In the news",
    terms:
      "Terms, Terms of use, Licence, License, Copyright, Rights, Usage, Use, Use of the pictures, Using the pictures, " +
      "How to use the pictures, Usage rights, Image rights, Picture rights",
    languages: "Other languages, Languages",
  },
  de: {
    contact:
      "Pressekontakt, Kontakt, Presse-Kontakt, Ansprechpartner, Ansprechpartnerin, Medienkontakt, Kontakt für die Presse, " +
      "Presseanfragen, Medienanfragen, Pressestelle",
    facts:
      "Fakten, Zahlen und Fakten, Daten und Fakten, Kennzahlen, Zahlen, Daten, Steckbrief, Eckdaten, Auf einen Blick, " +
      "Datenblatt, Technische Daten, Produktinformationen, Produktinformation, Produktdaten, Produktfakten, Factsheet",
    pictures: "Bilder, Fotos, Pressebilder, Pressefotos, Bildmaterial, Bildschirmfotos, Galerie, Bildergalerie, Produktbilder",
    logos: "Logos, Logo",
    texts:
      "Texte, Text, Pressetexte, Beschreibung, Kurzbeschreibung, Über uns, Unternehmen, Texte zum Übernehmen, Geschichte, " +
      "Wer wir sind",
    people: "Menschen, Personen, Team, Das Team, Köpfe, Gründer, Gründerin, Gründerinnen, Gründerteam",
    quotes: "Zitate, Zitat",
    film: "Film, Filme, Video, Videos",
    coverage: "Berichte, Presse bisher, Pressestimmen, In der Presse, Presseberichte, Medienberichte, In den Medien, Pressespiegel",
    terms:
      "Bedingungen, Nutzung, Nutzungsbedingungen, Nutzungsrechte, Bildrechte, Bildnutzung, Verwendung, " +
      "Verwendung der Bilder, Lizenz, Rechte, Nutzungshinweise",
    languages: "Andere Sprachen, Weitere Sprachen, Sprachen",
  },
  tr: {
    contact:
      "Basın iletişimi, Basın iletişim, İletişim, Basın için iletişim, Basın ile iletişim, Medya iletişimi, Basın irtibat, " +
      "Bize ulaşın",
    facts:
      "Bilgiler, Künye, Künye bilgileri, Bilgi sayfası, Temel bilgiler, Temel bilgi, Gerçekler, Rakamlar, Rakamlarla, " +
      "Özellikler, Teknik bilgiler, Ürün bilgileri, Ürün bilgisi, Ürün özellikleri, Şirket bilgileri",
    pictures:
      "Görseller, Fotoğraflar, Fotoğraf, Resimler, Galeri, Ekran görüntüleri, Ürün fotoğrafları, Basın görselleri, " +
      "Basın fotoğrafları, Ürün görselleri",
    logos: "Logolar, Logo",
    texts:
      "Metinler, Metin, Yazılar, Basın metinleri, Hazır metinler, Tanıtım metinleri, Tanıtım, Hakkında, Hakkımızda, Hikâye, " +
      "Hikâyemiz, Biz kimiz",
    people: "Kişiler, İnsanlar, Ekip, Takım, Kurucular, Kurucu, Ekibimiz",
    quotes: "Alıntılar, Alıntı, Sözler",
    film: "Film, Filmler, Video, Videolar",
    coverage: "Basında, Basında biz, Haberler, Çıkan haberler, Medyada",
    terms:
      "Koşullar, Şartlar, Kullanım, Kullanım koşulları, Kullanım şartları, Kullanım izni, Kullanım hakkı, " +
      "Görsellerin kullanımı, Kullanım hakları, Telif, Telif hakları, Lisans",
    languages: "Diğer diller, Diller",
  },
  fr: {
    contact:
      "Contact presse, Contacts presse, Contact de presse, Contact, Contacts, Contact médias, Contacts médias, " +
      "Demandes presse, Service de presse, Relations presse",
    facts:
      "Faits, En bref, Chiffres clés, Faits et chiffres, Fiche d’information, Fiche technique, Données, Caractéristiques, " +
      "Informations produit, Informations sur le produit, Infos produit, Fiche produit, En chiffres, Repères",
    pictures: "Images, Photos, Photographies, Visuels, Captures, Captures d’écran, Galerie",
    logos: "Logos, Logo",
    texts:
      "Textes, Texte, Textes de presse, Textes prêts à l’emploi, À propos, Présentation, Description, Histoire, " +
      "Qui sommes-nous",
    people: "Personnes, Équipe, L’équipe, Fondateurs, Fondatrices, Fondateur, Fondatrice",
    quotes: "Citations, Citation",
    film: "Film, Films, Vidéo, Vidéos",
    coverage: "Revue de presse, Dans la presse, On parle de nous, Ils parlent de nous, Dans les médias, Ils en parlent",
    terms:
      "Conditions, Conditions d’utilisation, Utilisation, Utilisation des images, Droits, Droits d’utilisation, Droits d’usage, " +
      "Droits d’image, Licence",
    languages: "Autres langues, Langues",
  },
  es: {
    contact: "Contacto de prensa, Contacto, Contactos, Prensa, Contacto para prensa, Contacto para medios, Consultas de prensa",
    facts:
      "Datos, Datos clave, Datos y cifras, Cifras, Ficha, Ficha de datos, Ficha técnica, De un vistazo, " +
      "Información del producto, Datos del producto, Ficha del producto, Características, Especificaciones, " +
      "Información básica",
    pictures: "Imágenes, Fotos, Fotografías, Capturas, Capturas de pantalla, Galería",
    logos: "Logotipos, Logotipo, Logos, Logotipos y marca",
    texts: "Textos, Texto, Textos de prensa, Textos listos, Descripción, Sobre nosotros, Quiénes somos, Acerca de, Presentación, Historia",
    people: "Personas, Equipo, El equipo, Fundadores, Fundadoras",
    quotes: "Citas, Cita, Declaraciones",
    film: "Vídeo, Vídeos, Película",
    coverage: "En la prensa, En los medios, Cobertura, Apariciones en prensa, Apariciones en medios, En prensa, Hablan de nosotros",
    terms:
      "Condiciones, Condiciones de uso, Uso, Uso de las imágenes, Licencia, Derechos, Derechos de uso, Derechos de imagen, " +
      "Términos, Uso de imágenes, Uso de imágenes en prensa",
    languages: "Otros idiomas, Idiomas",
  },
  pt: {
    contact:
      "Contacto de imprensa, Contato de imprensa, Contacto, Contato, Contactos, Contatos, Imprensa, Contacto para a imprensa, " +
      "Contato para a imprensa",
    facts:
      "Dados, Factos, Fatos, Factos e números, Fatos e números, Números, Ficha informativa, Ficha técnica, Em resumo, " +
      "Informações do produto, Informação do produto, Dados do produto, Informações, Características, Especificações",
    pictures: "Imagens, Fotos, Fotografias, Capturas de ecrã, Capturas de tela, Galeria",
    logos: "Logos, Logótipos, Logotipos, Logótipo, Marca",
    texts: "Textos, Texto, Textos de imprensa, Textos prontos, Descrição, Sobre nós, Quem somos, Apresentação, História",
    people: "Pessoas, Equipa, Equipe, Fundadores, Fundadoras, Time",
    quotes: "Citações, Citação, Declarações, Depoimentos",
    film: "Filme, Vídeo, Vídeos",
    coverage: "Na imprensa, Nos media, Na mídia, Cobertura, Saiu na mídia",
    terms:
      "Condições, Condições de uso, Condições de utilização, Utilização das imagens, Uso das imagens, Licença, Direitos, " +
      "Direitos de uso, Direitos de utilização, Direitos de imagem, Termos",
    languages: "Outras línguas, Outros idiomas, Línguas, Idiomas",
  },
  it: {
    contact:
      "Contatto stampa, Contatti stampa, Contatto, Contatti, Ufficio stampa, Contatti per la stampa, Contatto per la stampa, " +
      "Per la stampa",
    facts:
      "Dati, Fatti, Numeri, Scheda, Scheda informativa, Scheda tecnica, In breve, Informazioni sul prodotto, " +
      "Informazioni prodotto, Dati del prodotto, Scheda prodotto, Caratteristiche, Specifiche, Dati tecnici, In sintesi",
    pictures: "Immagini, Foto, Fotografie, Schermate, Galleria, Foto stampa",
    logos: "Loghi, Logo",
    texts: "Testi, Testo, Testi per la stampa, Testi pronti, Descrizione, Chi siamo, Presentazione, Storia",
    people: "Persone, Squadra, Il team, Fondatori, Fondatrici",
    quotes: "Citazioni, Citazione, Dichiarazioni",
    film: "Film, Filmato, Filmati, Video",
    coverage: "Rassegna stampa, Dicono di noi, Sulla stampa, Parlano di noi",
    terms:
      "Condizioni, Condizioni d’uso, Uso delle immagini, Utilizzo, Licenza, Diritti, Diritti d’uso, Diritti di utilizzo, " +
      "Diritti d’immagine, Termini",
    languages: "Altre lingue, Lingue",
  },
  nl: {
    contact: "Perscontact, Contact, Contactpersoon, Contact voor de pers, Persvragen, Mediacontact, Pers en media",
    facts:
      "Feiten, Feiten en cijfers, Cijfers, Gegevens, Kerngegevens, In het kort, Factsheet, Specificaties, Productinformatie, " +
      "Productgegevens, Kerncijfers",
    pictures: "Beelden, Foto’s, Persfoto’s, Afbeeldingen, Beeldmateriaal, Schermafbeeldingen, Galerij, Persbeelden",
    logos: "Logo’s, Logo",
    texts: "Teksten, Tekst, Persteksten, Over ons, Wie zijn wij, Beschrijving, Omschrijving, Verhaal, Wie we zijn",
    people: "Mensen, Team, Het team, Oprichters, Oprichter, Ons team",
    quotes: "Citaten, Citaat",
    film: "Film, Films, Video, Video’s",
    coverage: "In de pers, In de media, Persaandacht, In het nieuws, Media-aandacht",
    terms:
      "Voorwaarden, Gebruik, Gebruiksvoorwaarden, Gebruik van de beelden, Gebruiksrechten, Beeldrechten, Licentie, Rechten, " +
      "Auteursrecht",
    languages: "Andere talen, Talen",
  },
  ja: {
    contact: "報道関係のお問い合わせ, 報道関係者お問い合わせ, 取材のお問い合わせ, お問い合わせ, プレスお問い合わせ, 広報窓口, 連絡先, お問い合わせ先, 問い合わせ先",
    facts: "基本情報, ファクトシート, 概要, 製品情報, 商品情報, 製品概要, 会社概要, 仕様, データ, 会社情報, 企業概要, 製品仕様, スペック, 特長",
    pictures: "写真, 画像, 製品写真, スクリーンショット, ギャラリー, 製品画像, 商品画像",
    logos: "ロゴ, ロゴデータ, ロゴマーク",
    texts: "紹介文, 文章, テキスト, 説明文, 説明, 私たちについて, 会社紹介, 製品紹介",
    people: "人物, メンバー, チーム, 創業者, 代表者",
    quotes: "コメント, 引用, 発言",
    film: "映像, 動画, ビデオ",
    coverage: "掲載実績, メディア掲載, 掲載記事",
    terms: "利用条件, ご利用条件, 使用条件, 画像の使用について, 使用権, 利用規約, 著作権, ライセンス",
    languages: "他の言語, 言語",
  },
  ar: {
    contact:
      "للتواصل الصحفي, التواصل الصحفي, جهة الاتصال, جهة الاتصال الصحفية, للتواصل, اتصل بنا, للاستفسارات الصحفية, " +
      "استفسارات صحفية, للتواصل الإعلامي, معلومات الاتصال, تواصل معنا",
    facts: "حقائق وأرقام, حقائق, أرقام, معلومات, معلومات أساسية, بطاقة معلومات, المواصفات, معلومات المنتج, معلومات عن المنتج",
    pictures: "الصور, صور, لقطات الشاشة, معرض الصور, صور صحفية",
    logos: "الشعارات, الشعار, شعار",
    texts: "نصوص, النصوص, نصوص جاهزة, من نحن, نبذة, الوصف, قصتنا, عن الشركة",
    people: "الأشخاص, الفريق, فريق العمل, المؤسسون, فريقنا",
    quotes: "اقتباسات, اقتباس, تصريحات",
    film: "الفيلم, فيلم, الفيديو, فيديو",
    coverage: "في الصحافة, تغطية صحفية, التغطية الصحفية, في الإعلام, التغطية الإعلامية, في وسائل الإعلام",
    terms: "شروط الاستخدام, الشروط, استخدام الصور, حقوق الاستخدام, حقوق النشر, الترخيص",
    languages: "لغات أخرى, اللغات",
  },
};

// The page's own words, eighteen a language. `opens` stands behind the address of the page while
// an embargo runs, as nothing is there before the hour. Never set in capitals. The lines for Japanese
// and Arabic were read by nobody who speaks them.
const WORDS = {
  en: {
    kit: "Press kit", asOf: "As of {date}", pics: "Pictures ({n})", upTo: "up to {n} px", onLight: "for light backgrounds",
    onDark: "for dark backgrounds", words: "{n} words", letters: "{n} letters", credit: "Picture", sheet: "Fact sheet",
    release: "Press release", logos: "Logos", contact: "Press contact", about: "About {name}",
    allOne: "{n} pictures, all {kind}", whole: "The whole release",
    embargo: "Embargo until {date}, {time} in {place} ({utc} UTC)",
    opens: "from {date}, {time} in {place}",
  },
  de: {
    kit: "Pressemappe", asOf: "Stand: {date}", pics: "Bilder ({n})", upTo: "bis {n} px", onLight: "für hellen Hintergrund",
    onDark: "für dunklen Hintergrund", words: "{n} Wörter", letters: "{n} Zeichen", credit: "Bild", sheet: "Factsheet",
    release: "Pressemitteilung", logos: "Logos", contact: "Pressekontakt", about: "Über {name}",
    allOne: "{n} Bilder, alle {kind}", whole: "Die ganze Pressemitteilung",
    embargo: "Sperrfrist: {date}, {time} Uhr in {place} ({utc} UTC)",
    opens: "ab {date}, {time} Uhr in {place}",
  },
  tr: {
    kit: "Basın kiti", asOf: "{date} itibarıyla", pics: "Görseller ({n})", upTo: "en fazla {n} px",
    onLight: "açık zeminler için", onDark: "koyu zeminler için", words: "{n} kelime", letters: "{n} karakter",
    credit: "Fotoğraf", sheet: "Bilgi sayfası", release: "Basın bülteni", logos: "Logolar", contact: "Basın iletişimi",
    about: "{name} hakkında", allOne: "{n} görsel, hepsi {kind}", whole: "Bültenin tamamı",
    embargo: "Ambargo bitişi: {date}, {place} saatiyle {time} ({utc} UTC)",
    opens: "{date}, {place} saatiyle {time} itibarıyla yayında",
  },
  fr: {
    kit: "Dossier de presse", asOf: "Données au {date}", pics: "Images ({n})", upTo: "jusqu’à {n} px",
    onLight: "pour fonds clairs", onDark: "pour fonds sombres", words: "{n} mots", letters: "{n} signes", credit: "Photo",
    sheet: "Fiche d’information", release: "Communiqué de presse", logos: "Logos", contact: "Contact presse",
    about: "À propos de {name}", allOne: "{n} images, toutes en {kind}", whole: "Le communiqué entier",
    embargo: "Sous embargo jusqu’au {date}, {time}, heure de {place} ({utc} UTC)",
    opens: "à partir du {date}, {time}, heure de {place}",
  },
  es: {
    kit: "Dossier de prensa", asOf: "Datos a {date}", pics: "Imágenes ({n})", upTo: "hasta {n} px",
    onLight: "para fondos claros", onDark: "para fondos oscuros", words: "{n} palabras", letters: "{n} caracteres",
    credit: "Foto", sheet: "Ficha de datos", release: "Nota de prensa", logos: "Logotipos", contact: "Contacto de prensa",
    about: "Sobre {name}", allOne: "{n} imágenes, todas en {kind}", whole: "La nota completa",
    embargo: "Embargo hasta el {date} a las {time}, hora de {place} ({utc} UTC)",
    opens: "a partir del {date} a las {time}, hora de {place}",
  },
  pt: {
    kit: "Kit de imprensa", asOf: "Dados de {date}", pics: "Imagens ({n})", upTo: "até {n} px", onLight: "para fundos claros",
    onDark: "para fundos escuros", words: "{n} palavras", letters: "{n} caracteres", credit: "Foto",
    sheet: "Ficha informativa", release: "Comunicado de imprensa", logos: "Logos", contact: "Contacto de imprensa",
    about: "Sobre {name}", allOne: "{n} imagens, todas em {kind}", whole: "O comunicado completo",
    embargo: "Embargo até {date}, às {time}, hora de {place} ({utc} UTC)",
    opens: "a partir de {date}, às {time}, hora de {place}",
  },
  it: {
    kit: "Cartella stampa", asOf: "Dati al {date}", pics: "Immagini ({n})", upTo: "fino a {n} px", onLight: "per fondi chiari",
    onDark: "per fondi scuri", words: "{n} parole", letters: "{n} caratteri", credit: "Foto", sheet: "Scheda informativa",
    release: "Comunicato stampa", logos: "Loghi", contact: "Contatto stampa", about: "Informazioni su {name}",
    allOne: "{n} immagini, tutte in {kind}", whole: "Il comunicato completo",
    embargo: "Embargo fino a {date}, ore {time} a {place} ({utc} UTC)",
    opens: "dal {date}, ore {time} a {place}",
  },
  nl: {
    kit: "Persmap", asOf: "Stand op {date}", pics: "Beelden ({n})", upTo: "tot {n} px",
    onLight: "voor lichte achtergronden", onDark: "voor donkere achtergronden", words: "{n} woorden",
    letters: "{n} tekens", credit: "Foto", sheet: "Factsheet", release: "Persbericht", logos: "Logo’s",
    contact: "Perscontact", about: "Over {name}", allOne: "{n} beelden, allemaal {kind}", whole: "Het hele persbericht",
    embargo: "Embargo tot {date}, {time} uur in {place} ({utc} UTC)",
    opens: "vanaf {date}, {time} uur in {place}",
  },
  ja: {
    kit: "プレスキット", asOf: "{date}現在", pics: "画像（{n}点）", upTo: "最大{n} px", onLight: "明るい背景用", onDark: "暗い背景用", words: "{n}語",
    letters: "{n}文字", credit: "写真", sheet: "ファクトシート", release: "プレスリリース", logos: "ロゴ", contact: "報道関係のお問い合わせ",
    about: "{name}について", allOne: "全{n}点、すべて{kind}", whole: "リリース全文", embargo: "解禁日時：{date} {time}（{place}時間、{utc} UTC）",
    opens: "{date} {time}（{place}時間）から",
  },
  ar: {
    kit: "ملف صحفي", asOf: "بتاريخ {date}", pics: "الصور ({n})", upTo: "حتى {n} بكسل", onLight: "للخلفيات الفاتحة",
    onDark: "للخلفيات الداكنة", words: "عدد الكلمات: {n}", letters: "عدد الأحرف: {n}", credit: "تصوير", sheet: "بطاقة معلومات",
    release: "بيان صحفي", logos: "الشعارات", contact: "للتواصل الصحفي", about: "عن {name}", allOne: "عدد الصور: {n}، كلها {kind}",
    whole: "البيان كاملا", embargo: "محظور النشر حتى {date}، الساعة {time} بتوقيت {place} ({utc} UTC)",
    opens: "ابتداء من {date}، الساعة {time} بتوقيت {place}",
  },
};

// Portuguese as Brazil writes it, where that is another word than in Portugal: over the words
// of the page and of the hints, and over the cities below.
const BRAZIL = {
  words: {
    logos: "Logotipos", contact: "Contato de imprensa", release: "Comunicado à imprensa",
    embargo: "Embargo até {date}, às {time}, horário de {place} ({utc} UTC)",
    opens: "a partir de {date}, às {time}, horário de {place}",
  },
  parts: { contact: "Contato de imprensa", facts: "Dados", logos: "Logotipos", people: "Pessoas" },
  places: {
    "Europe/Amsterdam": "Amsterdã", "Europe/Copenhagen": "Copenhague", "Europe/Helsinki": "Helsinque", "Europe/Monaco": "Mônaco",
    "Europe/Moscow": "Moscou", "America/New_York": "Nova York", "America/Montevideo": "Montevidéu", "America/Sao_Paulo": "Brasília",
    "Africa/Tunis": "Túnis", "Asia/Baghdad": "Bagdá", "Asia/Riyadh": "Riad", "Asia/Bangkok": "Bangcoc", "Asia/Taipei": "Taipei",
    "Australia/Sydney": "Sydney",
  },
};
const isBrazil = (tag) => /^pt-br(?:-|$)/i.test(String(tag || ""));

// The start of the line that would fill a gap, for press.md, in the kit's language.
const GAP_LINES = {
  en: { price: "Price:", sale: "On sale from:", founded: "Founded:", seat: "Seat:" },
  de: { price: "Preis:", sale: "Verkaufsstart:", founded: "Gegründet:", seat: "Sitz:" },
  tr: { price: "Fiyat:", sale: "Satışa çıkış:", founded: "Kuruluş:", seat: "Merkez:" },
  fr: { price: "Prix :", sale: "Date de sortie :", founded: "Fondée en :", seat: "Siège :" },
  es: { price: "Precio:", sale: "A la venta desde:", founded: "Fundada en:", seat: "Sede:" },
  pt: { price: "Preço:", sale: "À venda a partir de:", founded: "Fundada em:", seat: "Sede:" },
  it: { price: "Prezzo:", sale: "In vendita dal:", founded: "Fondata nel:", seat: "Sede:" },
  nl: { price: "Prijs:", sale: "Te koop vanaf:", founded: "Opgericht:", seat: "Gevestigd in:" },
  ja: { price: "価格:", sale: "発売日:", founded: "創業:", seat: "所在地:" },
  ar: { price: "السعر:", sale: "بدء البيع:", founded: "التأسيس:", seat: "المقر:" },
};

// Cities by the name of their zone, as each language writes them: the zones of the
// countries where the ten languages are spoken and the largest cities beside them.
// English first, then only where another language has a name of its own. A zone that is
// not here keeps the city its name has.
const PLACES = {
  // Europe
  "Europe/Istanbul": { en: "Istanbul", tr: "İstanbul", es: "Estambul", pt: "Istambul", nl: "Istanboel", ja: "イスタンブール", ar: "إسطنبول" },
  "Europe/London": {
    en: "London", tr: "Londra", fr: "Londres", es: "Londres", pt: "Londres", it: "Londra", nl: "Londen", ja: "ロンドン", ar: "لندن",
  },
  "Europe/Dublin": { en: "Dublin", es: "Dublín", it: "Dublino", ja: "ダブリン", ar: "دبلن" },
  "Europe/Berlin": { en: "Berlin", es: "Berlín", pt: "Berlim", it: "Berlino", nl: "Berlijn", ja: "ベルリン", ar: "برلين" },
  "Europe/Vienna": {
    en: "Vienna", de: "Wien", tr: "Viyana", fr: "Vienne", es: "Viena", pt: "Viena", nl: "Wenen", ja: "ウィーン", ar: "فيينا",
  },
  "Europe/Zurich": {
    en: "Zurich", de: "Zürich", tr: "Zürih", es: "Zúrich", pt: "Zurique", it: "Zurigo", nl: "Zürich", ja: "チューリッヒ", ar: "زيورخ",
  },
  "Europe/Luxembourg": {
    en: "Luxembourg", de: "Luxemburg", tr: "Lüksemburg", es: "Luxemburgo", pt: "Luxemburgo", it: "Lussemburgo", nl: "Luxemburg",
    ja: "ルクセンブルク", ar: "لوكسمبورغ",
  },
  "Europe/Paris": { en: "Paris", es: "París", it: "Parigi", nl: "Parijs", ja: "パリ", ar: "باريس" },
  "Europe/Brussels": {
    en: "Brussels", de: "Brüssel", tr: "Brüksel", fr: "Bruxelles", es: "Bruselas", pt: "Bruxelas", it: "Bruxelles", nl: "Brussel",
    ja: "ブリュッセル", ar: "بروكسل",
  },
  "Europe/Monaco": { en: "Monaco", tr: "Monako", es: "Mónaco", pt: "Mónaco", ja: "モナコ", ar: "موناكو" },
  "Europe/Madrid": { en: "Madrid", pt: "Madrid", ja: "マドリード", ar: "مدريد" },
  "Europe/Lisbon": {
    en: "Lisbon", de: "Lissabon", tr: "Lizbon", fr: "Lisbonne", es: "Lisboa", pt: "Lisboa", it: "Lisbona", nl: "Lissabon",
    ja: "リスボン", ar: "لشبونة",
  },
  "Europe/Rome": { en: "Rome", de: "Rom", tr: "Roma", es: "Roma", pt: "Roma", it: "Roma", ja: "ローマ", ar: "روما" },
  "Europe/Amsterdam": { en: "Amsterdam", es: "Ámsterdam", pt: "Amesterdão", ja: "アムステルダム", ar: "أمستردام" },
  "Europe/Stockholm": { en: "Stockholm", es: "Estocolmo", pt: "Estocolmo", it: "Stoccolma", ja: "ストックホルム", ar: "ستوكهولم" },
  "Europe/Copenhagen": {
    en: "Copenhagen", de: "Kopenhagen", tr: "Kopenhag", fr: "Copenhague", es: "Copenhague", pt: "Copenhaga", it: "Copenaghen",
    nl: "Kopenhagen",
    ja: "コペンハーゲン", ar: "كوبنهاغن",
  },
  "Europe/Oslo": { en: "Oslo", ja: "オスロ", ar: "أوسلو" },
  "Europe/Helsinki": { en: "Helsinki", pt: "Helsínquia", ja: "ヘルシンキ", ar: "هلسنكي" },
  "Europe/Warsaw": {
    en: "Warsaw", de: "Warschau", tr: "Varşova", fr: "Varsovie", es: "Varsovia", pt: "Varsóvia", it: "Varsavia", nl: "Warschau",
    ja: "ワルシャワ", ar: "وارسو",
  },
  "Europe/Prague": { en: "Prague", de: "Prag", tr: "Prag", es: "Praga", pt: "Praga", it: "Praga", nl: "Praag", ja: "プラハ", ar: "براغ" },
  "Europe/Budapest": { en: "Budapest", tr: "Budapeşte", pt: "Budapeste", nl: "Boedapest", ja: "ブダペスト", ar: "بودابست" },
  "Europe/Athens": {
    en: "Athens", de: "Athen", tr: "Atina", fr: "Athènes", es: "Atenas", pt: "Atenas", it: "Atene", nl: "Athene", ja: "アテネ",
    ar: "أثينا",
  },
  "Europe/Bucharest": {
    en: "Bucharest", de: "Bukarest", tr: "Bükreş", fr: "Bucarest", es: "Bucarest", pt: "Bucareste", it: "Bucarest", nl: "Boekarest",
    ja: "ブカレスト", ar: "بوخارست",
  },
  "Europe/Kyiv": { en: "Kyiv", de: "Kyjiw", tr: "Kiev", es: "Kiev", pt: "Kiev", it: "Kiev", nl: "Kiev", ja: "キーウ", ar: "كييف" },
  "Europe/Moscow": {
    en: "Moscow", de: "Moskau", tr: "Moskova", fr: "Moscou", es: "Moscú", pt: "Moscovo", it: "Mosca", nl: "Moskou", ja: "モスクワ",
    ar: "موسكو",
  },
  // The Americas
  "America/New_York": { en: "New York", es: "Nueva York", pt: "Nova Iorque", ja: "ニューヨーク", ar: "نيويورك" },
  "America/Chicago": { en: "Chicago", tr: "Şikago", ja: "シカゴ", ar: "شيكاغو" },
  "America/Denver": { en: "Denver", ja: "デンバー", ar: "دنفر" },
  "America/Phoenix": { en: "Phoenix", ja: "フェニックス", ar: "فينيكس" },
  "America/Los_Angeles": { en: "Los Angeles", es: "Los Ángeles", ja: "ロサンゼルス", ar: "لوس أنجلوس" },
  "America/Toronto": { en: "Toronto", ja: "トロント", ar: "تورونتو" },
  "America/Montreal": { en: "Montreal", fr: "Montréal", ja: "モントリオール", ar: "مونتريال" },
  "America/Vancouver": { en: "Vancouver", ja: "バンクーバー", ar: "فانكوفر" },
  "America/Mexico_City": {
    en: "Mexico City", de: "Mexiko-Stadt", tr: "Meksiko", fr: "Mexico", es: "Ciudad de México", pt: "Cidade do México",
    it: "Città del Messico",
    nl: "Mexico-Stad", ja: "メキシコシティ", ar: "مكسيكو",
  },
  "America/Bogota": {
    en: "Bogota", de: "Bogotá", fr: "Bogota", es: "Bogotá", pt: "Bogotá", it: "Bogotà", nl: "Bogota", ja: "ボゴタ", ar: "بوغوتا",
  },
  "America/Lima": { en: "Lima", ja: "リマ", ar: "ليما" },
  "America/Santiago": { en: "Santiago", ja: "サンティアゴ", ar: "سانتياغو" },
  "America/Caracas": { en: "Caracas", ja: "カラカス", ar: "كاراكاس" },
  "America/Argentina/Buenos_Aires": { en: "Buenos Aires", ja: "ブエノスアイレス", ar: "بوينس آيرس" },
  "America/Montevideo": { en: "Montevideo", pt: "Montevideu", ja: "モンテビデオ", ar: "مونتيفيديو" },
  "America/Asuncion": { en: "Asuncion", de: "Asunción", es: "Asunción", pt: "Assunção", ja: "アスンシオン", ar: "أسونسيون" },
  "America/La_Paz": { en: "La Paz", ja: "ラパス", ar: "لاباز" },
  "America/Guayaquil": { en: "Guayaquil", ja: "グアヤキル", ar: "غواياكيل" },
  "America/Panama": { en: "Panama", de: "Panama-Stadt", es: "Panamá", pt: "Cidade do Panamá", nl: "Panama-Stad", ja: "パナマ", ar: "بنما" },
  "America/Costa_Rica": { en: "San José", ja: "サンホセ", ar: "سان خوسيه" },
  "America/Guatemala": {
    en: "Guatemala City", de: "Guatemala-Stadt", fr: "Guatemala", es: "Ciudad de Guatemala", ja: "グアテマラシティ", ar: "غواتيمالا",
  },
  "America/El_Salvador": { en: "San Salvador", ja: "サンサルバドル", ar: "سان سلفادور" },
  "America/Tegucigalpa": { en: "Tegucigalpa", ja: "テグシガルパ", ar: "تيغوسيغالبا" },
  "America/Managua": { en: "Managua", ja: "マナグア", ar: "ماناغوا" },
  "America/Santo_Domingo": { en: "Santo Domingo", fr: "Saint-Domingue", ja: "サントドミンゴ", ar: "سانتو دومينغو" },
  "America/Puerto_Rico": { en: "San Juan", ja: "サンフアン", ar: "سان خوان" },
  "America/Havana": {
    en: "Havana", de: "Havanna", fr: "La Havane", es: "La Habana", pt: "Havana", it: "L’Avana", ja: "ハバナ", ar: "هافانا",
  },
  "America/Sao_Paulo": {
    en: "Sao Paulo", de: "São Paulo", fr: "São Paulo", pt: "São Paulo", it: "San Paolo", ja: "サンパウロ", ar: "ساو باولو",
  },
  "America/Paramaribo": { en: "Paramaribo", ja: "パラマリボ", ar: "باراماريبو" },
  // Africa
  "Africa/Cairo": {
    en: "Cairo", de: "Kairo", tr: "Kahire", fr: "Le Caire", es: "El Cairo", it: "Il Cairo", nl: "Caïro", ja: "カイロ", ar: "القاهرة",
  },
  "Africa/Khartoum": {
    en: "Khartoum", de: "Khartum", tr: "Hartum", es: "Jartum", pt: "Cartum", nl: "Khartoem", ja: "ハルツーム", ar: "الخرطوم",
  },
  "Africa/Tripoli": { en: "Tripoli", de: "Tripolis", tr: "Trablus", es: "Trípoli", pt: "Trípoli", ja: "トリポリ", ar: "طرابلس" },
  "Africa/Tunis": { en: "Tunis", tr: "Tunus", es: "Túnez", pt: "Tunes", it: "Tunisi", ja: "チュニス", ar: "تونس" },
  "Africa/Algiers": {
    en: "Algiers", de: "Algier", tr: "Cezayir", fr: "Alger", es: "Argel", pt: "Argel", it: "Algeri", nl: "Algiers", ja: "アルジェ",
    ar: "الجزائر",
  },
  "Africa/Casablanca": { en: "Casablanca", tr: "Kazablanka", ja: "カサブランカ", ar: "الدار البيضاء" },
  "Africa/Dakar": { en: "Dakar", pt: "Dacar", ja: "ダカール", ar: "داكار" },
  "Africa/Abidjan": { en: "Abidjan", es: "Abiyán", ja: "アビジャン", ar: "أبيدجان" },
  "Africa/Kinshasa": { en: "Kinshasa", ja: "キンシャサ", ar: "كينشاسا" },
  "Africa/Luanda": { en: "Luanda", ja: "ルアンダ", ar: "لواندا" },
  "Africa/Maputo": { en: "Maputo", ja: "マプト", ar: "مابوتو" },
  "Africa/Lagos": { en: "Lagos", ja: "ラゴス", ar: "لاغوس" },
  "Africa/Nairobi": { en: "Nairobi", ja: "ナイロビ", ar: "نيروبي" },
  "Africa/Johannesburg": { en: "Johannesburg", es: "Johannesburgo", pt: "Joanesburgo", ja: "ヨハネスブルグ", ar: "جوهانسبرغ" },
  // Asia
  "Asia/Nicosia": { en: "Nicosia", de: "Nikosia", tr: "Lefkoşa", fr: "Nicosie", pt: "Nicósia", ja: "ニコシア", ar: "نيقوسيا" },
  "Asia/Beirut": { en: "Beirut", tr: "Beyrut", fr: "Beyrouth", pt: "Beirute", nl: "Beiroet", ja: "ベイルート", ar: "بيروت" },
  "Asia/Damascus": {
    en: "Damascus", de: "Damaskus", tr: "Şam", fr: "Damas", es: "Damasco", pt: "Damasco", it: "Damasco", ja: "ダマスカス", ar: "دمشق",
  },
  "Asia/Amman": { en: "Amman", es: "Amán", pt: "Amã", ja: "アンマン", ar: "عمّان" },
  "Asia/Baghdad": {
    en: "Baghdad", de: "Bagdad", tr: "Bağdat", fr: "Bagdad", es: "Bagdad", pt: "Bagdade", nl: "Bagdad", ja: "バグダッド", ar: "بغداد",
  },
  "Asia/Riyadh": {
    en: "Riyadh", de: "Riad", tr: "Riyad", fr: "Riyad", es: "Riad", pt: "Riade", it: "Riad", nl: "Riyad", ja: "リヤド", ar: "الرياض",
  },
  "Asia/Kuwait": {
    en: "Kuwait City", de: "Kuwait-Stadt", tr: "Kuveyt", fr: "Koweït", es: "Kuwait", pt: "Kuwait", it: "Kuwait", ja: "クウェート",
    ar: "الكويت",
  },
  "Asia/Qatar": { en: "Doha", ja: "ドーハ", ar: "الدوحة" },
  "Asia/Bahrain": { en: "Manama", tr: "Manama", fr: "Manama", ja: "マナーマ", ar: "المنامة" },
  "Asia/Dubai": { en: "Dubai", fr: "Dubaï", es: "Dubái", ja: "ドバイ", ar: "دبي" },
  "Asia/Muscat": {
    en: "Muscat", de: "Maskat", tr: "Maskat", fr: "Mascate", es: "Mascate", pt: "Mascate", it: "Mascate", ja: "マスカット", ar: "مسقط",
  },
  "Asia/Aden": { en: "Aden", es: "Adén", pt: "Áden", ja: "アデン", ar: "عدن" },
  "Asia/Kolkata": {
    en: "Kolkata", de: "Kolkata", tr: "Kalküta", fr: "Calcutta", es: "Calcuta", pt: "Calcutá", it: "Calcutta", ja: "コルカタ",
    ar: "كولكاتا",
  },
  "Asia/Bangkok": { en: "Bangkok", pt: "Banguecoque", ja: "バンコク", ar: "بانكوك" },
  "Asia/Jakarta": { en: "Jakarta", tr: "Cakarta", es: "Yakarta", pt: "Jacarta", it: "Giacarta", ja: "ジャカルタ", ar: "جاكرتا" },
  "Asia/Singapore": {
    en: "Singapore", de: "Singapur", tr: "Singapur", fr: "Singapour", es: "Singapur", pt: "Singapura", ja: "シンガポール",
    ar: "سنغافورة",
  },
  "Asia/Hong_Kong": { en: "Hong Kong", de: "Hongkong", nl: "Hongkong", ja: "香港", ar: "هونغ كونغ" },
  "Asia/Manila": { en: "Manila", de: "Manila", fr: "Manille", ja: "マニラ", ar: "مانيلا" },
  "Asia/Shanghai": { en: "Shanghai", tr: "Şanghay", es: "Shanghái", pt: "Xangai", ja: "上海", ar: "شنغهاي" },
  "Asia/Taipei": { en: "Taipei", tr: "Taipei", es: "Taipéi", pt: "Taipé", ja: "台北", ar: "تايبيه" },
  "Asia/Seoul": { en: "Seoul", tr: "Seul", fr: "Séoul", es: "Seúl", pt: "Seul", it: "Seul", nl: "Seoel", ja: "ソウル", ar: "سيول" },
  "Asia/Tokyo": { en: "Tokyo", de: "Tokio", es: "Tokio", pt: "Tóquio", nl: "Tokio", ja: "日本", ar: "طوكيو" },
  // Australia and the Pacific
  "Australia/Sydney": { en: "Sydney", tr: "Sidney", es: "Sídney", pt: "Sidney", ja: "シドニー", ar: "سيدني" },
  "Australia/Melbourne": { en: "Melbourne", ja: "メルボルン", ar: "ملبورن" },
  "Australia/Brisbane": { en: "Brisbane", ja: "ブリスベン", ar: "بريزبن" },
  "Australia/Perth": { en: "Perth", ja: "パース", ar: "بيرث" },
  "Pacific/Auckland": { en: "Auckland", ja: "オークランド", ar: "أوكلاند" },
};

// Other names of the same zones, as Node takes them too.
const SAME_ZONE = {
  "Asia/Istanbul": "Europe/Istanbul", Turkey: "Europe/Istanbul", "Europe/Kiev": "Europe/Kyiv", "Asia/Calcutta": "Asia/Kolkata",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires", "Europe/Nicosia": "Asia/Nicosia",
};

// A value that says nothing, whole. The words in OPEN say nothing under the label of a
// price or a day alone, as the source of a program can well be open.
const NOTHING = [
  "tbd", "tba", "tbc", "todo", "to be announced", "to be confirmed", "n/a", "na", "none yet", "unknown", "unbekannt", "noch offen",
  "steht noch nicht fest", "folgt", "bilinmiyor", "belli degil", "henuz belli degil", "inconnu", "a confirmer", "a definir",
  "desconocido", "por confirmar", "por definir", "desconhecido", "a confirmar", "sconosciuto", "da definire", "da confermare",
  "onbekend", "nog onbekend",
  "coming soon", "to follow", "not yet known", "not known yet", "not yet decided", "in kurze", "demnachst", "noch nicht bekannt",
  "wird nachgereicht", "yakinda", "daha sonra", "henuz bilinmiyor", "bientot", "a venir", "pas encore connu", "proximamente",
  "aun no se sabe", "todavia no se sabe", "em breve", "ainda nao se sabe", "prossimamente", "in arrivo", "non ancora noto",
  "binnenkort", "volgt", "nog niet bekend", "近日公開", "後日発表", "未発表", "قريبا", "لم يعرف بعد", "يعلن لاحقا", "未定", "不明", "調整中",
  "غير معروف", "غير محدد", "لم يحدد بعد",
];
const OPEN = [
  "offen", "open", "on request", "upon request", "available on request", "price on request", "on demand", "auf anfrage",
  "preis auf anfrage",
  "talep uzerine", "istek uzerine", "sur demande", "prix sur demande", "bajo peticion", "a consultar", "a pedido", "sob consulta",
  "su richiesta", "prezzo su richiesta", "op aanvraag", "prijs op aanvraag",
  "要問い合わせ", "お問い合わせください", "応相談", "عند الطلب", "حسب الطلب",
].map(fold);

// The word a credit begins with: "Photo: name", "Photo by name". A walk from the first
// letter, with nothing in it that goes back over a line.
const CREDIT_WORDS = [
  "photo", "photos", "photograph", "photographs", "picture", "pictures", "image", "images", "credit", "credits", "courtesy",
  "courtesy of", "foto", "fotos", "fotograf", "fotografin", "fotografie", "fotograflar", "fotografia", "fotografias", "bild",
  "bilder", "bildnachweis", "bildrechte", "gorsel", "gorseller", "credit photo", "credits photo", "photographie", "photographe",
  "imagen", "credito", "creditos", "imagem", "immagine", "beeld", "copyright", "©", "(c)", "写真", "撮影", "提供", "写真提供", "クレジット", "الصورة",
  "تصوير", "صورة", "عدسة", "حقوق الصورة",
  "photo credit", "photo credits", "picture credit", "picture credits", "image credit", "image credits", "fotocredit", "fotocredits",
  "bildcredit", "bildcredits", "fotonachweis", "bildquelle", "fotorechte", "fotograf kaynagi", "gorsel kaynagi", "credit photographique",
  "credits photographiques", "credits photos", "credit image", "credits images", "credito fotografico", "creditos fotograficos",
  "credito de la foto", "creditos de las fotos", "creditos de fotos", "credito da foto", "creditos das fotos", "credito de imagem",
  "crediti", "crediti foto", "crediti fotografici", "crediti immagini", "beeldcredit", "beeldcredits", "fotoverantwoording",
  "beeldverantwoording", "画像提供", "写真クレジット", "フォトクレジット", "画像クレジット", "مصدر الصورة", "حقوق الصور", "مصدر الصور",
];
const CREDIT_BY = ["credit", "by", "von", "de", "di", "par", "por", "door"];

// A line that says a release may go out at once.
const IMMEDIATE_WORDS = [
  "for immediate release", "for immediate publication", "for release", "zur sofortigen veroffentlichung",
  "zur veroffentlichung frei", "frei zur veroffentlichung",
  "hemen yayinlanabilir", "yayina hazir", "pour diffusion immediate", "pour publication immediate", "para publicacion inmediata",
  "para difusion inmediata", "para publicacao imediata", "para divulgacao imediata", "per la pubblicazione immediata",
  "per pubblicazione immediata", "per diffusione immediata", "voor onmiddellijke publicatie", "voor directe publicatie",
  "即時公開", "即時発表", "報道関係各位", "للنشر الفوري",
];

// Those of them that say so of no hour, but only "to the press" or that it can be printed.
const NOT_AT_ONCE = ["for release", "yayina hazir", "報道関係各位"];

// What a release is called, as a heading of press.md or as its own first line.
const RELEASE_WORDS = [
  "press release", "press releases", "release", "news release", "media release", "pressemitteilung", "pressemitteilungen",
  "presseinformation", "medienmitteilung", "medienmitteilungen", "medieninformation", "medieninformationen", "presseinformationen",
  "pressemeldung", "pressemeldungen", "news releases", "media releases", "basin bulteni", "basin bultenleri", "basin aciklamasi",
  "basin aciklamalari", "basin duyurusu", "basin duyurulari", "communiques", "communiques de presse", "notas de prensa", "comunicados",
  "comunicados de prensa",
  "comunicado a imprensa", "comunicados de imprensa", "comunicados a imprensa", "notas de imprensa", "notas a imprensa", "comunicati",
  "comunicati stampa", "persberichten", "بيانات صحفية", "بيانات صحافية", "البيانات الصحفية", "communique", "communique de presse",
  "nota de prensa", "comunicado",
  "comunicado de prensa", "comunicado de imprensa", "nota de imprensa", "nota a imprensa", "comunicato", "comunicato stampa",
  "persbericht", "プレスリリース", "ニュースリリース", "報道資料", "بيان صحفي", "بيان صحافي", "البيان الصحفي",
];

// "..." says Joost Hak. The word before a speaker's name, or behind it.
const SAYS_WORDS = [
  "says", "said", "sagt", "sagte", "erklart", "diyor", "dedi", "soyluyor", "soyledi", "dit", "a dit", "declare", "explique", "dice", "dijo",
  "afirma", "diz", "disse", "ha detto", "afferma", "zegt", "zei", "と語る", "と話す", "يقول", "تقول", "قال", "قالت",
];

// The words of a contact line that name a kind of address and no person, and the word
// "or" between two parts of it.
const MAIL_WORDS = [
  "mail", "email", "e-mail", "eposta", "e-posta", "posta", "courriel", "mel", "correo", "correo electronico", "correio", "mailto",
  "メール", "البريد", "البريد الإلكتروني", "بريد إلكتروني",
];
const OR_WORDS = ["or", "oder", "veya", "ya da", "ou", "o", "oppure", "of", "または", "أو"];

// The articles left out of a heading before the nearest word is looked for, and the
// words that part one.
const ARTICLES = [
  "the", "our", "der", "die", "das", "unser", "unsere", "les", "le", "la", "el", "los", "las", "il", "i", "gli", "de", "het", "o",
  "os", "as",
];
const AND = ["and", "und", "ve", "et", "y", "e", "en", "و"];

// The titles of a text that say only how long it is: a heading "## Short" is a text of
// that title, and the page writes "About <name>" over it.
const GENERIC = [
  "short", "long", "medium", "one line", "one sentence", "in one line", "in one sentence", "in two sentences", "kurz", "lang",
  "mittel", "kurztext",
  "langtext", "ein satz", "in einem satz", "kisa", "uzun", "orta", "tek cumle", "court", "moyen", "en une phrase", "corto",
  "largo", "medio",
  "en una frase", "curto", "longo", "numa frase", "breve", "lungo", "in una frase", "kort", "middel", "in een zin", "短い", "短文", "長い", "長文",
  "قصير", "طويل", "متوسط", "مختصر", "مطول", "نص قصير", "نص طويل",
];
const TEXT_OF = [
  "text", "texts", "version", "description", "metin", "fassung", "beschreibung", "tanitim", "texte", "texto", "testo", "tekst",
];

// What a writer looks for, and the words that show it is given, in a label or a value
// already folded. gaps.js holds them against the facts.
const GAPS = [
  {
    key: "price",
    known: new RegExp(
      "price|cost|preis|kostet|fiyat|ucret|prix|tarif|precio|preco|prezzo|prijs|価格|料金|" +
        `${fold("السعر")}|${fold("سعر")}|free of charge|gratis|kostenlos|ucretsiz|gratuit|無料`,
      "u",
    ),
  },
  {
    key: "sale",
    known: new RegExp(
      "on sale|release|launch|available|\\bout\\b|start|verkauf|erschein|veroffentlich|markt|satis|cikis|yayin|lansman|sortie|" +
        "en vente|lancement|venta|lanzamiento|venda|lancamento|vendita|uscita|lancio|te koop|verkoop|verschijn|発売|公開|" +
        `${fold("بدء البيع")}|${fold("الإطلاق")}|${fold("الصدور")}`,
      "u",
    ),
  },
  {
    key: "founded",
    known: new RegExp(
      "found|establish|since|gegrund|grundung|\\bseit\\b|kurul|fonde|creation|fundad|fundacion|fundacao|fondat|opgericht|創業|設立|" +
        `${fold("التأسيس")}|${fold("تأسس")}`,
      "u",
    ),
  },
  {
    key: "seat",
    known: new RegExp(
      "seat|based|headquarter|location|\\bplace\\b|\\bsitz|standort|\\bort\\b|merkez|\\byer\\b|\\bsehir|siege|lieu|sede|ubicacion|" +
        `localizacao|gevestig|vestiging|所在地|本社|${fold("المقر")}|${fold("المكان")}`,
      "u",
    ),
  },
];

// The label of a fact that is a price or a day, for the values of OPEN.
const PRICE_OR_DAY = new RegExp(`${GAPS[0].known.source}|${GAPS[1].known.source}|\\bdate\\b|datum|tarih|fecha|\\bdata\\b|日`, "u");

// Labels that mean the same thing, for the look at the site's words (facts.js). A word may
// stand in two rows, but none of the founding in that of a sale, nor by its stem: a firm
// that "started in 2024" says nothing of the day its light is out.
const SAME = [
  "price|priced|pricing|cost|costs|plan|preis|preise|kostet|kosten|fiyat|fiyati|ucret|ucreti|prix|tarif|coute|coutent|precio|precios|" +
    "cuesta|cuestan|preco|custa|custam|prezzo|costa|costano|prijs|kost|" +
    "السعر|سعر|価格|料金",
  "founded|established|since|founding|started|began|begun|gegrundet|grundung|seit|kurulus|kuruldu|kurulan|beri|fondee|fonde|depuis|" +
    "fundada|fundado|desde|fondata|dal|opgericht|sinds|creation|creee|creacion|criacao|creazione|nascita|oprichting|" +
    "fondation|fundacion|fundacao|fondazione|創業|設立|التأسيس|تأسست|منذ",
  "seat|based|headquarters|headquartered|office|sitz|standort|merkez|merkezi|siege|base|sede|gevestigd|所在地|本社|المقر|مقرها",
  "people|team|employees|staff|members|mitarbeitende|mitarbeiter|menschen|leute|personen|calisan|calisanlar|kisi|kisilik|ekip|" +
    "salaries|personnes|empleados|personas|pessoas|dipendenti|persone|medewerkers|mensen|人数|従業員|العاملون|أشخاص",
  "founder|founders|grunder|grunderin|grunderinnen|kurucu|kuruculari|kurucular|fondateur|fondateurs|fondatrice|fundador|" +
    "fundadora|fundadores|fondatore|fondatori|oprichter|oprichters|創業者|المؤسسون|مؤسسي",
  "released|release|launch|launched|launches|out|sale|available|verkaufsstart|verkauf|erschienen|erscheint|erhaltlich|" +
    "satisa|satis|cikis|cikti|sortie|vente|disponible|lanzamiento|venta|lancamento|venda|uscita|vendita|verkoop|koop|発売日|発売|" +
    "البيع|الإطلاق",
  "battery|runtime|runs|charge|akku|akkulaufzeit|laufzeit|pil|batterie|autonomie|bateria|batteria|autonomia|batterij|電池|" +
    "البطارية|يضيء",
  "weight|weighs|gewicht|wiegt|agirlik|agirligi|poids|pese|peso|pesa|weegt|重さ|重量|الوزن|يزن",
  "customers|users|kunden|nutzer|musteri|musteriler|kullanici|clients|utilisateurs|clientes|usuarios|utilizadores|clienti|" +
    "utenti|klanten|gebruikers|顧客|العملاء|المستخدمون",
  "guarantee|warranty|garantie|garanti|garantia|garanzia|保証|الضمان",
  "size|dimensions|measures|abmessungen|grosse|olculer|boyut|taille|tamano|medidas|dimensioni|afmetingen|大きさ|المقاس",
  "colours|colors|colour|color|farben|farbe|renkler|renk|couleurs|colores|cores|colori|kleuren|色|الألوان",
  "range|reichweite|menzil|autonomie|alcance|actieradius|航続距離|المدى",
  "sold|shops|stores|haendler|geschafte|laden|magaza|dukkan|boutiques|tiendas|lojas|negozi|winkels|販売店|البيع|متجرا",
  "platforms|runs|plattformen|platformlar|plateformes|plataformas|piattaforme|対応機種|المنصات",
].map((line) => line.split("|").map(fold));

// What a price says of its tax, and no name of anything. In Japanese the words stand inside others.
const TAX = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:vat|gst|tax(?:es)?|incl(?:uding|uded|\\.)?|excl(?:uding|uded|\\.)?|mwst|mehrwertsteuer|ust|umsatzsteuer|" +
    "inkl(?:usive|\\.)?|zzgl|brutto|netto|kdv|dahil|hariç|tva|ttc|ht|taxes comprises|hors taxes|iva|impuestos?|impostos?|" +
    "inclu[ií]d[ao]s?|inclus[ao]|compres[ao]|esclus[ao]|btw|inclusief|exclusief)(?![\\p{L}\\p{N}])|消費税|税込み?|税別|税抜き?|" +
    "(?<!\\p{L})(?:ال)?(?:ضريبة|قيمة|مضافة)(?!\\p{L})|" +
    "(?<!\\p{L})(?:شامل|شاملا|شاملة|يشمل)(?!\\p{L})",
  "giu",
);
const withoutTax = (text) => String(text).replace(TAX, " ");

// Numbers written as words, folded, for the look at the site's words.
const COUNTED = {
  en: "two three four five six seven eight nine ten eleven twelve",
  de: "zwei drei vier funf sechs sieben acht neun zehn elf zwolf",
  tr: "iki uc dort bes alti yedi sekiz dokuz on on_bir on_iki",
  fr: "deux trois quatre cinq six sept huit neuf dix onze douze",
  es: "dos tres cuatro cinco seis siete ocho nueve diez once doce",
  pt: "dois tres quatro cinco seis sete oito nove dez onze doze",
  it: "due tre quattro cinque sei sette otto nove dieci undici dodici",
  nl: "twee drie vier vijf zes zeven acht negen tien elf twaalf",
  ar: "اثنان ثلاثة أربعة خمسة ستة سبعة ثمانية تسعة عشرة أحد_عشر اثنا_عشر",
};
const LARGER = {
  en: { fifteen: 15, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100 },
  de: { zwanzig: 20, dreissig: 30, vierzig: 40, funfzig: 50, hundert: 100 },
  tr: { yirmi: 20, otuz: 30, kirk: 40, elli: 50, yuz: 100 },
  ar: { "إحدى عشرة": 11, عشرون: 20, ثلاثون: 30 },
};
// { language: Map(folded word -> number) }
const NUMBER = Object.fromEntries(
  Object.entries(COUNTED).map(([language, words]) => [
    language,
    new Map([
      ...words.split(" ").map((word, at) => [fold(word.replace("_", " ")), at + 2]),
      ...Object.entries(LARGER[language] || {}).map(([word, number]) => [fold(word), number]),
    ]),
  ]),
);

// ---- What reads them

// A word as every table here is asked for it: without accents and capitals, and in Arabic
// without the signs over and under an alef, in one form of quotes and spaces. A function and no constant, as the tables above use it.
function fold(text) {
  return String(text)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u064b-\u0655]/g, "")
    .toLowerCase()
    .replace(/\u0307/g, "")
    .replace(/ı/g, "i")
    .replace(/ß/g, "ss")
    .replace(/[’'`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// A heading or a title as the tables are asked for it: folded, no colon at its end,
// a dash as a space. Every step ends at the text's own end, as a heading can be a line
// of 8,000 spaces.
const asHeading = (text) => fold(String(text).replace(/[-\u2010-\u2015]/g, " ")).replace(/ ?:$/, "").trim();

const PART_OF = new Map();
const TABLE = [];
for (const language of LANGUAGES) {
  for (const part of KEYS) {
    for (const word of PARTS[language][part].split(",").map((one) => one.trim())) {
      const known = asHeading(word);
      TABLE.push({ language, part, word, known });
      if (!PART_OF.has(known)) PART_OF.set(known, part);
    }
  }
}
const GENERIC_SET = new Set(GENERIC.map(asHeading));
const TEXT_SET = new Set(TEXT_OF.map(fold));
const RELEASE_SET = new Set(RELEASE_WORDS.map(asHeading));
const ARTICLE_SET = new Set(ARTICLES);
const AND_SET = new Set(AND);
const NOTHING_SET = new Set(NOTHING.map(fold));

// The words that mean texts and nothing more; every other word of that part is the
// title of a text of its own, as "Our story".
const ONLY_TEXTS = new Set(
  [
    "texts", "text", "press texts", "copy", "texte", "pressetexte", "metinler", "metin", "yazılar", "basın metinleri", "textes",
    "textes de presse", "textos", "texto", "textos de prensa", "textos de imprensa", "testi", "testo", "testi per la stampa", "teksten",
    "tekst", "persteksten", "文章", "テキスト", "نصوص", "النصوص",
  ].map(fold),
);

// "About Lanternfish", "Lanternfish hakkında": a text, whatever the name is.
const ABOUT = new RegExp(
  "^(?:about|uber|a propos(?: de)?|sobre|acerca de|over|su|informazioni su|\u0639\u0646|\u062d\u0648\u0644) \\S|" +
    ` hakkinda$|\\S${fold("について")}$`,
  "u",
);

// The words a logo is called by that say nothing of what it shows: "Logo for light backgrounds".
const LOGO_WORDS = new Set(
  [
    ...LANGUAGES.flatMap((one) => [PARTS[one].logos, WORDS[one].onLight, WORDS[one].onDark]), "light dark white black ground grounds",
    "background version color colour the a on in our original wordmark",
  ].flatMap((words) => fold(words).split(/[\s,]+/)),
);
const saysOnlyLogo = (caption) => (fold(caption).match(/[\p{L}\p{M}]+/gu) || []).every((word) => LOGO_WORDS.has(word));

// What else stands beside a name in the caption of a logo that shows this name: how it is drawn,
// and the small words between.
const LOGO_WITH_NAME = new Set(
  (
    "of for s with de du des del della von der die das le la el van per para pour fur logosu logotype logomark brandmark lettering " +
    "schriftzug wortmarke bildmarke wortbildmarke signet horizontal vertical wide landscape stacked primary secondary main full " +
    "mono monochrome negative positive negativ positiv inverted reversed transparent single colours colors colored coloured ink inks " +
    "farbe farbig weiss schwarz hell dunkel blanc noir blanco negro branco preto bianco nero wit zwart beyaz siyah svg png vector"
  ).split(" "),
);
// "In two colours" is how it is drawn, whatever number the product is called after.
const IN_COLOURS = /(?<!\p{L})(?:in )?(?:one|two|three|four|full|all|\d) colou?rs?(?!\p{L})/gu;
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

// Whether the caption of a logo is a name and nothing but words for a logo and its ground:
// "Lanternfish One, logo for light grounds". A name inside another word, "Ada" in "Canada", is
// none, nor is one in a sentence on somebody else: "Logo of the firm behind Lanternfish One".
function isLogoOf(name, caption) {
  const [its, all] = [fold(name), fold(caption).replace(IN_COLOURS, " ")].map((text) => text.match(/[\p{L}\p{M}\p{N}]+/gu) || []);
  const joined = its.join("");
  if (!joined) return false;
  if (NO_SPACES.test(name)) {
    const [before, behind, ...more] = all.join("").split(joined);
    return behind !== undefined && !more.length && saysOnlyLogo(`${before} ${behind.replace(/^\u306e/, "")}`);
  }
  const isRest = (words) => words.every((word) => LOGO_WORDS.has(word) || LOGO_WITH_NAME.has(word));
  for (let from = 0; from < all.length; from++) {
    let to = from;
    for (let length = 0; to < all.length && length < joined.length; to++) length += all[to].length;
    if (all.slice(from, to).join("") === joined && isRest([...all.slice(0, from), ...all.slice(to)])) return true;
  }
  return false;
}

// Whether a heading is the title of a text that says only its length: "Short",
// "Kurzer Text", "50 words".
function isGeneric(title) {
  const words = asHeading(title);
  if (!words || GENERIC_SET.has(words)) return true;
  const [first, ...more] = words.split(" ");
  if (/^\d+$/.test(first) && more.length < 2) return true;
  return more.length === 1 && GENERIC_SET.has(first) && TEXT_SET.has(more[0]);
}

// "Press" alone is the contact in two languages. Inside a heading it is not: "Uso de imágenes
// en prensa" and "Lanternfish en prensa" speak of something else.
const ONLY_WHOLE = new Set(["prensa", "imprensa"]);
const isPart = (words) => PART_OF.has(words) && !ONLY_WHOLE.has(words);
const DUTCH = new Set(TABLE.filter(({ language }) => language === "nl").map(({ known }) => known));

// A folded heading in the parts that a comma, a slash, "&" or an "and" of ten
// languages puts beside each other. "en" is "and" in Dutch and "in" in Spanish and French:
// it parts a heading only between two known parts, or behind a Dutch one.
function parted(words) {
  const parts = [[]];
  for (const word of words.replace(/[,/&、،・]/g, " , ").replace(/と/g, " , ").split(" ").filter(Boolean)) {
    if (word === "," || (word !== "en" && AND_SET.has(word))) parts.push([]);
    else parts[parts.length - 1].push(word);
  }
  return parts.map((part) => part.join(" ")).filter(Boolean).flatMap((part) => {
    const [first, ...more] = part.split(" en ");
    return more.length && isPart(first) && (DUTCH.has(first) || more.every(isPart)) ? [first, ...more] : [part];
  });
}

// What a heading of press.md is (design 3.3):
//
//   { part }                 one of KEYS; `title: true` where it is the title of a
//                            text under Texts, as "Short" or "Our story"
//   { part, heading }        "facts: Tények", the part named before it; `heading` is
//                            what stands on the page
//   { parts: [{ part, words }, { part, words }] }   two kinds in one heading
//   { release: true }        "Press release", which is a file of its own
//   { }                      a word the tables do not know
function partOf(heading) {
  const colon = heading.search(/[:：]/);
  if (colon > 0 && heading.slice(colon + 1).trim()) {
    const before = asHeading(heading.slice(0, colon));
    const part = PART_OF.get(before) || (KEYS.includes(before) ? before : "");
    if (part) return { part, heading: heading.slice(colon + 1).trim() };
  }
  const words = asHeading(heading);
  if (PART_OF.has(words)) {
    const part = PART_OF.get(words);
    return part === "texts" && !ONLY_TEXTS.has(words) ? { part, title: true } : { part };
  }
  if (ABOUT.test(words) || (words && isGeneric(words))) return { part: "texts", title: true };
  if (RELEASE_SET.has(words)) return { release: true };
  const known = parted(words).filter(isPart).map((one) => ({ part: PART_OF.get(one), words: one }));
  const kinds = [...new Set(known.map((one) => one.part))];
  if (kinds.length > 1) return { parts: kinds.map((part) => known.find((one) => one.part === part)) };
  return kinds.length ? { part: kinds[0] } : {};
}

// The number of letters by which two words differ, or `most` + 1 once it is more.
function distance(one, other, most) {
  const a = [...one];
  const b = [...other];
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > most) return most + 1;
    row = next;
  }
  return row[b.length];
}

const withoutArticle = (words) => {
  const [first, ...more] = words.split(" ");
  return more.length && ARTICLE_SET.has(first) ? more.join(" ") : words;
};

// The known word nearest to a heading the tables lack, as { word, part }, or null: one
// letter away, or two from eight letters on, or a word of five letters or more in the
// heading that is itself a known one. A heading longer than any of them is not looked at.
function nearest(heading) {
  const words = withoutArticle(asHeading(heading));
  const letters = [...words].length;
  const given = ({ word, part }) => ({ word, part });
  if (letters <= 40) {
    const most = letters >= 8 ? 2 : 1;
    let best = null;
    for (const row of TABLE) {
      const off = distance(words, withoutArticle(row.known), most);
      if (off <= most && (!best || off < best.off)) best = { off, row };
    }
    if (best) return given(best.row);
  }
  for (const word of words.split(" ").slice(0, 40)) {
    const row = [...word].length >= 5 && !ONLY_WHOLE.has(word) && TABLE.find((one) => withoutArticle(one.known) === word);
    if (row) return given(row);
  }
  return null;
}

// The word the hints call a part by in the language of a tag, "Fakten", or the English one.
const partWord = (part, tag = "en") =>
  (isBrazil(tag) && BRAZIL.parts[part]) || (PARTS[tableLanguage(tag)] || PARTS.en)[part].split(",")[0].trim();

// The language of a tag that the tables have, "pt" of "pt-BR", or "".
const tableLanguage = (tag) => {
  const language = String(tag || "").toLowerCase().split("-")[0];
  return Object.hasOwn(WORDS, language) ? language : "";
};

// The placeholders a word of the page has to hold, as ["{date}"]. The two lines of an
// embargo may name the city itself in place of {place}.
const OF_EMBARGO = ["embargo", "opens"];
const placeholders = (key) =>
  (WORDS.en[key].match(/\{[a-zA-Z]+\}/g) || []).filter((one) => !(OF_EMBARGO.includes(key) && one === "{place}"));

// The page's own words in a language, with the caller's `labels` ({ key: words }) in
// their place, and the keys that stand in English as the table lacks the language.
function pageWords(tag, labels = {}) {
  const language = tableLanguage(tag);
  const words = { ...WORDS[language || "en"], ...(isBrazil(tag) ? BRAZIL.words : {}), ...labels };
  return { words, english: language ? [] : Object.keys(WORDS.en).filter((key) => !Object.hasOwn(labels, key)) };
}

// A word of the page with its placeholders filled. One that is not given stays.
const say = (words, key, values = {}) =>
  String(words[key]).replace(/\{([a-zA-Z]+)\}/g, (whole, name) => (Object.hasOwn(values, name) ? String(values[name]) : whole));

// The city of a zone in a language, as { place, known }. `known` is false where the
// table lacks the zone, or the language lacks a table: then the zone's own English
// name stands there, which the answer says.
function placeOf(zone, tag) {
  if (/^(?:etc\/)?(?:utc|gmt)$/i.test(zone)) return { place: "UTC", known: true };
  const row = PLACES[SAME_ZONE[zone] || zone];
  const language = tableLanguage(tag);
  const ofBrazil = isBrazil(tag) && BRAZIL.places[SAME_ZONE[zone] || zone];
  if (row) return { place: ofBrazil || row[language] || row.en, known: Boolean(language) };
  return { place: zone.slice(zone.lastIndexOf("/") + 1).replace(/_/g, " "), known: false };
}

// What a word becomes beside the next one: "à Le Caire" is said by nobody, in Italian the 8th
// and the 11th begin with a vowel, and in Spanish and Portuguese one o'clock is one hour.
const JOINED = {
  fr: [[/ à Le /g, " au "], [/ de Le /g, " du "], [/ de UTC/g, " UTC"], [/ heure de (?=[AEIOUÀÂÉÈÊÎÔ]|Helsinki)/g, " heure d’"]],
  es: [[/ a las (?=0?1:)/g, " a la "], [/ hora de UTC/g, " hora UTC"]],
  pt: [[/ às (?=0?1:)/g, " à "], [/ (hora|horário) de UTC/g, " $1 UTC"], [/ de (?=Cairo|Rio )/g, " do "]],
  it: [[/ a Il /g, " al "], [/ a L’/g, " all’"], [/ a UTC/g, " UTC"], [/ a (?=A)/g, " ad "], [/(^|\s)(d?al) (?=(?:8|11) )/gi, "$1$2l’"]],
};
const joinedIn = (tag, line) => (JOINED[tableLanguage(tag)] || []).reduce((words, [from, to]) => words.replace(from, to), line);

// The day of the kit in the page's words, "Dati all’8 marzo 2027".
const asOfWords = (words, tag, date) => joinedIn(tag, say(words, "asOf", { date }));

// The embargo's line in the page's words: { date, time, place, utc }, all as they are
// to be read. In UTC the hour in brackets would say it twice, and is left out.
function embargoWords(words, tag, { date, time, place, utc }) {
  const whole = say(words, "embargo", { date, time, place, utc });
  const line = place === "UTC" ? whole.replace(/ ?\([^()]* UTC\)|、[\d:]+ UTC/, "") : whole;
  return joinedIn(tag, line);
}

// From when the address of the page leads somewhere: { date, time, place }.
const opensWords = (words, tag, moment) => joinedIn(tag, say(words, "opens", moment));

// Whether a value says nothing, "tbd", "?", "-". `label` is the fact's own.
function saysNothing(value, label = "") {
  const words = fold(value).replace(/(?<![.!])[.!]+$/, "").trim();
  if (!/[\p{L}\p{N}]/u.test(words) && !/[\p{S}]/u.test(words)) return true;
  if (/^x{2,}$/.test(words) || NOTHING_SET.has(words)) return true;
  return OPEN.includes(words) && PRICE_OR_DAY.test(fold(label));
}

const IMMEDIATE = IMMEDIATE_WORDS.map(fold);

// Whether a line says only that a release may go out, "FOR IMMEDIATE RELEASE".
const isImmediate = (line) => IMMEDIATE.includes(fold(line).replace(/[^\p{L}\p{N}]+$/u, "").replace(/^[^\p{L}\p{N}]+/u, ""));

// Whether some words say that they may go out now, "For immediate release: Utrecht, 3 March",
// and not the contrary, "Not for immediate release".
const AT_ONCE = IMMEDIATE.filter((words) => !NOT_AT_ONCE.map(fold).includes(words));
const NOT_BEFORE = /(?<!\p{L})(?:not|nicht|pas|non|no|nao|niet|ليس|غير)(?: \p{L}{1,12}){0,2}[ :"']*$/u;
const NOT_BEHIND = /^[ :"']*(?:degil|不可|禁止)/u;
const atOnceIn = (text) => {
  const words = fold(text);
  return AT_ONCE.some((one) => {
    for (let at = words.indexOf(one); at >= 0; at = words.indexOf(one, at + one.length))
      if (!NOT_BEFORE.test(words.slice(Math.max(0, at - 40), at)) && !NOT_BEHIND.test(words.slice(at + one.length, at + one.length + 12)))
        return true;
    return false;
  });
};

// Whether a line is only the word for a release: "Press release", "Pressemitteilung:".
const isReleaseWord = (line) => RELEASE_SET.has(asHeading(line));

// A credit cut into the word it begins with and who it names: "Photo: Ada Lind" is
// { word: "Photo:", name: "Ada Lind" }, "Ada Lind" is { word: "", name: "Ada Lind" }.
// A word is one with a colon behind it, "©", or with "by" in its language.
const CREDITS = [...CREDIT_WORDS].sort((a, b) => b.length - a.length).map(fold);
function creditOf(text) {
  const whole = String(text).trim();
  const colon = whole.slice(0, 60).search(/[:：]/);
  if (colon > 0) {
    const words = fold(whole.slice(0, colon)).split(" ");
    if (words.length > 1 && CREDIT_BY.includes(words[words.length - 1])) words.pop();
    if (CREDITS.includes(words.join(" "))) return { word: whole.slice(0, colon + 1), name: whole.slice(colon + 1).trim() };
  }
  const sign = /^(?:©|\(c\)) ?/i.exec(whole);
  if (sign) return { word: sign[0].trim(), name: whole.slice(sign[0].length).trim() };
  const [first, second, ...more] = whole.split(" ");
  if (second && CREDITS.includes(fold(first)) && CREDIT_BY.includes(fold(second)))
    return { word: `${first} ${second}`, name: more.join(" ").trim() };
  return CREDITS.includes(fold(whole)) ? { word: whole, name: "" } : { word: "", name: whole };
}

module.exports = {
  LANGUAGES, KEYS, NAMES, PARTS, WORDS, GAP_LINES, PLACES, GAPS, SAME, NUMBER, SAYS_WORDS, MAIL_WORDS, OR_WORDS,
  fold, asHeading, partOf, nearest, partWord, isGeneric, saysOnlyLogo, isLogoOf, isReleaseWord, isImmediate, tableLanguage, placeholders,
  pageWords, say, placeOf, embargoWords, opensWords, asOfWords, withoutTax, saysNothing, creditOf, atOnceIn,
};
