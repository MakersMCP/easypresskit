"use strict";

// The words held.js reads by, in the ten languages of the kit's tables and in Russian: what an
// embargo is called, what forbids to publish before an hour, and what names a day or an hour.
// All are written as fold() of words.js leaves a text: small, without accents.

const { fold } = require("./words");

const START = "(?<!\\p{L})";
const END = "(?!\\p{L})";
const anyOf = (words) => `(?:${words})`;
const wholeWord = (words) => new RegExp(START + anyOf(words) + END, "u");
// The signs of Japanese and Arabic fall apart when a text is folded, so these are folded too.
const folded = (words) => words.map(fold).join("|");

// ─── the name of an embargo ───────────────────────────────────────────────

// Told at the beginning of a word, so "Handelsembargo" is none.
const NAMES = `(?:embargo|ambargo|embargad[oa]|sperrfrist|sperrvermerk|эмбарго)`;
const NAME = new RegExp(`${START}${NAMES}|${folded(["エンバーゴ", "解禁"])}`, "gu");
// These are said of news alone.
const ONLY_NEWS = new RegExp(`^(?:sperr|${fold("エンバーゴ")})`, "u");

// What stands behind "Embargo:" where there is none, in a line and in the settings of a file.
const NOTHING =
  "(?:none|no|false|off|null|nil|n/a|nein|keine?s?|hayir|yok|non|aucun|ninguno|ninguna|nao|nenhum|nessuno|geen|nee|нет|" +
  `${folded(["なし", "無し", "لا يوجد", "لا"])})`;
// "sin embargo" is Spanish for "however", and the others say that there is none.
const NONE = new RegExp(
  `${START}(?:(?:sin|sem|no|without|kein\\p{L}{0,2}|ohne|sans|pas d'|senza|nessun|geen|zonder|без|нет) ?` +
    "(?:embargo|sperrfrist|эмбарго)\\p{L}*" +
    "|(?:not|no longer|nicht|pas|plus|no esta|nao esta|non|niet) (?:under|subject to|unter|sous|bajo|sob|sotto|onder)(?: an?| einem)? " +
    "embargo\\p{L}*|(?:not|no longer) embargoed|ambargo(?:suz\\p{L}*| yok\\p{L}*)|anti-?embargo\\p{L}*|embargo[- ]?fr(?:ee|ei)" +
    `|(?:embargo|ambargo|sperrfrist|эмбарго)\\p{L}* ?[:：] ?${NOTHING}(?=[ .!。]*$))`,
  "gu",
);

// The word before the name of an embargo between countries, or behind it.
const KIND_BEFORE = new RegExp(
  `${START}(?:trade|arms|weapons?|oil|gas|economic|export|import|food|grain|tech|chip|silah|petrol|ticaret|ekonomik|ihracat|ithalat)$`,
  "u",
);
// "An embargo on grain" is one of those, "Embargo on reviews" is not: what is written is meant.
const DETERMINER = "(?:the|this|all|any|every|toute?s?|tous|cette|la|les|le|el|los|las|esta|este|toda?s?|jede|alle|l') ?";
const OF_WORDS =
  "(?:this|these|diese|cette|ce|esta|este|questo|questa|deze|dit|reviews?|previews?|coverage|channels?|platforms?|release|news|press|" +
  "media|social|articles?|posts?|reports?|reporting|stor(?:y|ies)|hands|tests?|unboxing|first|impressions|announcement|publi|presse|" +
  "critique|diffusion|annonce|information|resena|prensa|difusion|divulga|analis|critica|notic|veroffentlich|bericht|ankundigung|" +
  "recens|stampa|diffusione|pubbli|recenties|publicatie|berichtgeving)";
const KIND_BEHIND = new RegExp(
  `^\\p{L}{0,8} (?:(?:on|against|sur|sobre|contra|contro|su|tegen|op|gegen|auf) (?!(?:${DETERMINER}){0,2}${OF_WORDS})` +
    "|(?:commercial|comercial|commerciale|econom|petrol|militar))",
  "u",
);

// "The embargo" is one a story tells of, "Embargo until Tuesday" is a line that holds back.
const TOLD_OF = /(?:^|[ '(])(?:the|der|die|das|dem|den|des|einem|l'|le|un|el|al|del|o|do|um|lo|il|dell'|het|een|an?|its|their|\d{4})$/u;
// What a line says that is about the line itself, in a file somebody copied from another.
const ABOUT_THE_LINE = wholeWord(
  "remove|delete|insert|fill|replace|optional|if|here|date|entfernen|loschen|falls|hier|varsa|silin|supprimer|supprimez|ici|" +
    "borrar|quitar|aqui|remover|apagar|togliere|qui|verwijderen|indien",
);

// Before the name at the beginning of a line or behind a sign: "Strictly under embargo".
const LEAD =
  "(?:strictly|strict|please|kindly|note|reminder|important|under|nda|press|news|media|review|still|all|this|is|text|release|" +
  "streng|strengstens|bitte|achtung|unter|lutfen|dikkat|basin|merci|de|veuillez|sous|strictement|presse|por|favor|bajo|estrictamente|" +
  "sob|estritamente|si|prega|da|sotto|strettamente|gelieve|alstublieft|onder|strikt|pers|строго|пожалуйста|под)";
const LEADS = new RegExp(`(?:^|[(\\[:：;|*•/"“„«】] ?|[-\\u2013\\u2014] )(?:${LEAD}[ ,!:]{1,3}){0,4}$`, "u");
const UNDER = /(?<!\p{L})(?:under|unter|sous|bajo|sob|sotto|onder|под)(?: an?| einem| un)?$/u;
const STRICTLY = wholeWord("strictly|streng|strengstens|strictement|estrictamente|estritamente|strettamente|strikt|kesinlikle|строго");

// The text itself, named in it: "This release is under embargo".
const THIS_TEXT = wholeWord(
  "this (?:is|release|news|text|information|story|announcement|document|press|kit|material|content|embargoed)|everything(?: in)? here|" +
    "everything in this|you (?:get|receive|have) (?:this|it)|(?:send|sent|give|given)(?: it| this)?(?: to)? you|" +
    "dies ist|(?:diese[rs]?|dieses) (?:text|meldung|mitteilung|pressemitteilung|information\\p{L}*|nachricht)|" +
    "bu (?:metin|bulten|haber|bilgi\\p{L}*|duyuru)|ce (?:texte|communique|document)|cette (?:information|annonce|nouvelle)|" +
    "este (?:texto|comunicado|documento)|esta (?:nota|informacion|informacao|noticia)|questo (?:testo|comunicato|documento)|" +
    "questa (?:nota|notizia)|dit (?:bericht|persbericht|nieuws)|этот (?:текст|релиз|пресс-релиз)",
);
// "The release is under embargo", with the kind of text before the name.
const TEXT_IS_UNDER = new RegExp(
  `${START}(?:release|news|information|announcement|story|text|kit|material|meldung|mitteilung|communique|comunicado|` +
    "nota|notizia|comunicato|bericht)(?: [^ ]{1,12}){0,5} (?:is|are|steht|stehen|est|sont|esta|estan|estao|e|sono|staat|staan)" +
    "(?: [^ ]{1,12})? (?:under|unter|sous|bajo|sob|sotto|onder)(?: an?| einem| un)?$|релиз\\p{L}{0,2} под$",
  "u",
);
// "The embargo lifts when the fair opens", as nobody writes of one that is history.
const ITS_NAME_FIRST = /^(?:the|das|die|l'|el|o|lo|het) ?$/u;
const ENDS = new RegExp(
  `^\\p{L}{0,2} (?:lifts|expires|ends|(?:is|runs|holds|applies|stands) until|endet|(?:gilt|lauft) bis|kalkar|biter|se leve|expire|` +
    `termina|scade|eindigt|vervalt)${END}`,
  "u",
);
const POLITE = wholeWord(
  "please|kindly|bitte|lutfen|veuillez|merci de|s'il vous plait|por favor|si prega|per favore|gelieve|alstublieft|пожалуйста",
);

// "Please respect the embargo."
const HEED = new RegExp(
  `${START}(?:respect|observe|honou?r|mind|note|beachte\\p{L}*|respecte[rz]|respete[n]?|respetar|respeit\\p{L}*|rispett\\p{L}*|` +
    `respecteer|соблюда\\p{L}*)(?: [^ ]{1,20}){0,3} ?[' ]?${NAMES}|${NAMES}\\p{L}*(?: [^ ]{1,20}){0,2} (?:uyunuz|uyun)${END}`,
  "gu",
);

// Up to an hour, right behind the name: "Embargoed until the doors open".
const UNTIL = "(?:until|till?|bis|jusqu|hasta|ate|fino|tot|до)";
const THEN = new RegExp(`^\\p{L}{0,3} (?:for (?:release|publication) )?${UNTIL}${END}`, "u");
// Any word that goes with the end of an embargo, for a day of the week near its name.
const FROM_WHEN = new RegExp(
  `${START}(?:${UNTIL}|before|on|lifts?|lifted|ends?|expires|vor|endet|avant|antes|prima|voor|kadar|once|bitis|sona|до)${END}|[:：]|` +
    folded(["まで", "حتى", "قبل"]),
  "u",
);

// A product can be called Embargo. In its name these words, or a day or an hour, say that one is meant.
const MEANT_IN_NAME = new RegExp(
  `${START}(?:(?:${UNTIL}|before|kadar|altinda|under|unter|sous|bajo|sob|sotto|onder|под)${END}|embargoed|embargad[oa])|` +
    folded(["まで", "حتى"]),
  "u",
);

// Free of an embargo from a day on is held until that day: "Embargo-free from 3 March", "No
// longer under embargo after Tuesday". A comma behind it is that of the Spanish "however".
const FREE_FROM = new RegExp(
  `${NONE.source}(?: mehr| more| any ?more| any longer| plus| piu| mas| meer)?(?: ?[:：])? ?(?:\\d|(?:from|as of|after|on|${UNTIL}|` +
    `ab|nach|am|a partir|a compter|apres|des|desde|despues|depois|apos|dal|dopo|vanaf|na|op|с|после)${END})`,
  "gu",
);

// ─── a sentence that forbids to publish before an hour ────────────────────

// A row with its Russian words folded, and the pattern's own signs as they are.
const russianFolded = (row) => row.replace(/[а-яё]+/g, fold);

// `~3` stands for three words at most between two others. Ordinary sentences are left alone:
// "it was not released until 2019", and "publisher" is no word for publishing.
//   strong   the words are about publishing: an order without an hour counts too
//   weak     they can be about a lamp as well, "do not share", and need a day or an hour
const DO_NOT = "(?:do not|don't|not to be|not for|must not(?: be)?|may not(?: be)?|cannot be|no)";
const BEFORE = "(?:before|until|till|prior to|ahead of)";
const PUBLISHING = "(?:publish(?:ed|ing)?|publication|broadcast(?:ed|ing)?)";
const MODAL = "(?!durft|wollt|konnt|sollt|will|darf|kann|hat)[^ ]{1,30}";
const STRONG = [
  // English
  `${DO_NOT}~3 ${PUBLISHING}${END}~5 ${BEFORE}`,
  `(?:do not|don't|not to be|not for|must not be|may not be)~1 releas(?:e|ed)${END}~1 ${BEFORE}`,
  `(?:release|publication) not before`,
  `hold(?: it| this)? for (?:release|publication)(?: (?:until|till|on|at)${END}|(?=[ .!:;,]*$))`,
  `(?:confidential|nda|non[- ]disclosure agreement)~2 ${BEFORE}`,
  // German
  "nicht~2 (?:zur veroffentlichung|veroffentlichen|verbreiten|publizieren)~4 (?:vor|bis)",
  "nicht vor~6 (?:zu )?(?:veroffentlichen|verbreiten|publizieren)",
  `vor(?: ${MODAL}){1,6} nicht (?:zu )?(?:veroffentlichen|verbreiten|publizieren)`,
  "(?:gesperrt|vertraulich)~2 bis",
  // Turkish: "Salı 08:00'den önce yayınlanmaz"
  "(?:once|evvel|kadar)~4 (?:yayinla|yayimla|paylas)(?:n|il)?a?m(?:az|ayin|amali|asin)\\p{L}*",
  "(?:kadar gizli|yayin yasagi)\\p{L}*",
  // French
  "(?:ne pas|non|interdit\\p{L}*)~2 (?:publier|publiable|publication|diffuser|diffusable|diffusion|divulguer)~4 (?:avant|jusqu)",
  "(?:diffusion|publication) interdite~3 (?:avant|jusqu)",
  "confidentiel\\p{L}*~2 jusqu",
  // Spanish and Portuguese
  "(?:no|prohibid[oa]|nao|proibid[oa])~3 (?:publicar|publiquen?|publicacion|publicacao|difundir|difundan?|difusion|divulgar|" +
    "divulgacao)~5 (?:antes|hasta|ate)",
  "confidencial~2 (?:hasta|ate)",
  // Italian
  "(?:non|vietat[oa])~2 (?:pubblicare|pubblicazione|diffondere|diffusione|divulgare)~5 (?:prima|fino)",
  "(?:riservat[oa]|confidenziale)~2 fino",
  // Dutch
  "niet~3 (?:publiceren|publicatie|verspreiden)~5 (?:voor|tot)",
  "niet voor~6 (?:publiceren|verspreiden)",
  "vertrouwelijk~2 tot",
  // Russian
  "не (?:публиковать|для публикации)~4 до",
];
const SHARE =
  "(?:shar(?:e|ed|ing)|distribut(?:e|ed|ion)|(?:re)?post(?:ed|ing)?|circulat(?:e|ed|ion)|forward(?:ed)?|disclos(?:e|ed|ure)|" +
  "go(?:es)? (?:live|public|online|out)|pass(?:ed)? (?:it |this )?on)";
const WEAK = [
  `(?:${DO_NOT}|never)~2 ${SHARE}${END}~5 ${BEFORE}`,
  `(?:publication|publishing|distribution|sharing|posting|release|broadcast(?:ing)?)~1 ` +
    `(?:not(?: yet)? (?:permitted|allowed)|prohibited|forbidden)~3 ${BEFORE}`,
  `keep (?:this|it)~2 (?:to yourself|to yourselves|private|confidential|secret)~2 ${BEFORE}`,
  "nicht~2 (?:teilen|weitergeben|weiterleiten|posten|zu teilen|weiterzugeben)~4 (?:vor|bis)",
  "nicht (?:vor|bis)~6 (?:teilen|weitergeben|weiterleiten|posten)",
  "(?:veroffentlichung|verbreitung|weitergabe)~1 (?:nicht (?:gestattet|erlaubt|zulassig)|untersagt|verboten)~3 (?:vor|bis)",
  "(?:erst|fruhestens)~1 (?:ab|am|nach)~6 (?:zu )?(?:veroffentlichen|publizieren|verbreiten|teilen|posten)",
  "(?:once|evvel|kadar)~4 (?:dagit|yay|ilet|yayina al)(?:il|in)?(?:ma|me)(?:z|yin|mali|sin)\\p{L}*",
  "(?:once|evvel|kadar)~4 (?:yayin\\p{L}*|yayim\\p{L}*|paylas\\p{L}*)~1 (?:yasak|izin verilmez)\\p{L}*",
  "(?:ne pas|merci de ne pas)~1 (?:partager|poster|relayer|distribuer|transmettre|mettre en ligne)~4 (?:avant|jusqu)",
  "(?:publication|diffusion|distribution) non (?:autorisee|permise)~3 (?:avant|jusqu)",
  "no~2 (?:compartir|compartan|comparta|distribuir|distribuyan?|reenviar)~5 (?:antes|hasta)",
  "(?:publicacion|difusion|distribucion) no (?:permitida|autorizada)~3 (?:antes|hasta)",
  "nao~2 (?:compartilhar|compartilhem?|partilhar|partilhem?|distribuir|postar|postem?)~5 (?:antes|ate)",
  "(?:publicacao|divulgacao|distribuicao) nao (?:permitida|autorizada)~3 (?:antes|ate)",
  "non~2 (?:condividere|distribuire|inoltrare|postare)~5 (?:prima|fino)",
  "(?:pubblicazione|diffusione|distribuzione) non (?:consentita|autorizzata|permessa)~3 (?:prima|fino)",
  "niet~2 (?:delen|doorsturen|posten|plaatsen)~5 (?:voor|tot)",
  "(?:publicatie|verspreiding) niet (?:toegestaan|geoorloofd)~3 (?:voor|tot)",
  "не~1 (?:распространять|делиться|размещать|пересылать)~5 (?:до|ранее)",
  "(?:публикация|распространение) (?:не разрешен[ао]|запрещен[ао])~3 (?:до|ранее)",
].map(russianFolded);
// Not for release at once, which says that another hour is meant.
const NOT_NOW = [
  "not(?: yet)? for immediate (?:release|publication|distribution|broadcast)",
  "nicht zur sofortigen veroffentlichung", "nicht sofort~1 (?:veroffentlichen|zur veroffentlichung)",
  "hemen yayinlan(?:maz|amaz|masin)", "(?:pas|non)(?: pour| destine a la)? (?:diffusion|publication) immediate",
  "no~2 para (?:publicacion|difusion) inmediata", "nao~2 para (?:publicacao|divulgacao) imediata",
  "non~2 per(?: la)? (?:pubblicazione|diffusione) immediata", "niet voor (?:onmiddellijke|directe) (?:publicatie|verspreiding)",
  "не для немедленн\\p{L}+ (?:публикации|распространения)",
].map(russianFolded);

const PUBLIC = "(?:公開|掲載|報道|発表|配信)";
// Japanese, which puts words together in other ways, with its order at the end of a sentence.
const APART = [
  `${PUBLIC}(?:禁止|不可)`,
  `(?:まで|以前|前)[^。]{0,12}${PUBLIC}[^。]{0,6}(?:控え|禁止|不可|しないで)`,
  `${PUBLIC}[^。]{0,24}(?:まで|以前|前)[^。]{0,8}(?:控え|禁止|不可|しないで|お待ち)`,
].map(fold);
const ARABIC = [
  "محظور النشر", "حظر النشر", "حظر نشر", "يحظر النشر", "ممنوع النشر قبل", "يمنع النشر قبل", "لا ينشر قبل", "لا تنشر قبل",
  "غير قابل للنشر قبل", "غير مخصص للنشر قبل", "لا يسمح بالنشر قبل", "غير مسموح بالنشر قبل", "ليس للنشر الفوري", "غير مخصص للنشر الفوري",
  "سري حتى",
].map(fold);

const written = (rows) => rows.map((row) => START + row.replace(/~(\d)/g, "(?: [^ ]{1,30}){0,$1}"));
const FORBIDS = new RegExp([...written([...STRONG, ...NOT_NOW]), ...APART, ...ARABIC].join("|"), "gu");
const FORBIDS_WEAKLY = new RegExp(written(WEAK).join("|"), "gu");
// Where the order stands at the end, and the day before it: "yayınlamayınız", "控えてください".
const LAST_IS_ORDER = new RegExp(`m[ae]yin\\p{L}*$|${APART.join("|")}`, "u");
const DAY_BEFORE = new RegExp(`^(?:once|evvel|kadar|yayin|hemen)|${APART.join("|")}`, "u");

// Words that hold a release back on a line of its own alone, as they say little elsewhere.
const ON_ITS_OWN = new RegExp(
  `${START}(?:hold until|(?:release|publish|publication)(?: only| on or)? after|nicht vor|frei(?:gegeben)? ab` +
    `|veroffentlichung(?: erst)? ab|pas avant le|niet voor|non prima|no antes|nao antes)${END}`,
  "gu",
);

// Any of the words above. Most sentences hold none, and are not looked at further.
const ANY = new RegExp([NAME, FORBIDS, FORBIDS_WEAKLY, ON_ITS_OWN].map(({ source }) => source).join("|"), "u");

// ─── a day or an hour ─────────────────────────────────────────────────────

const MONTHS =
  "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|" +
  "januar|janner|februar|marz|mai|juni|juli|oktober|dezember|" +
  "ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik|" +
  "janvier|fevrier|mars|avril|juin|juillet|aout|septembre|octobre|novembre|decembre|" +
  "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|" +
  "janeiro|fevereiro|marco|maio|junho|julho|setembro|outubro|novembro|dezembro|" +
  "gennaio|febbraio|aprile|maggio|giugno|luglio|settembre|ottobre|novembre|dicembre|januari|februari|maart|mei|augustus|" +
  "января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря|" +
  folded(["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]);
const DIGIT = "[\\d\\u0660-\\u0669]";
// "3 Mart'a", "3 mayıstan": to a day, and from one.
const TURKISH_END = "(?:'?(?:y?[aeiu]|[dt][ae]n?))?";
const MONEY_OR_SIZE = "(?:euros?|eur|€|\\$|£|dollars?|pounds?|tl|lira|usd|gbp|percent|%|kg|g|cm|mm|m|km)";
// A day with its month, and an hour. A year or a month alone is neither.
const DAY = [
  `(?<!${DIGIT})${DIGIT}{1,2}(?:st|nd|rd|th|er|o|\\.)? ?(?:de |of |d')?(?:${MONTHS})${TURKISH_END}${END}`,
  `${START}(?:${MONTHS})\\.? ${DIGIT}{1,2}(?!${DIGIT})`,
  `(?<![\\d.])${DIGIT}{4}(?<sign>[-/.])${DIGIT}{1,2}\\k<sign>${DIGIT}{1,2}(?!\\d)`,
  `(?<![\\d.])${DIGIT}{1,2}(?<between>[./-])${DIGIT}{1,2}\\k<between>${DIGIT}{2,4}(?![\\d.]*\\d)`,
  `${DIGIT}{1,2} ?月 ?${DIGIT}{1,2} ?日`,
];
const HOUR = [
  `(?<![\\d.,:])${DIGIT}{1,2}:${DIGIT}{2}(?!\\d)`,
  `(?<![\\d.,:])${DIGIT}{1,2}(?:[.:]${DIGIT}{2})? ?(?:[ap]\\.? ?m|uhr|h|heures?|o'clock|時)${END}`,
  `(?<![\\d.,:])(?:0\\d|1\\d|2[0-4])\\.(?:00|15|30|45)(?![\\d.,]*\\d)(?! ?${MONEY_OR_SIZE}${END})`,
];
const CLEAR = new RegExp([...DAY, ...HOUR].join("|"), "gu");
// A day by its name, as "until Tuesday": it says when only beside a word that asks for one.
const BY_NAME = new RegExp(
  `${START}(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|noon|midnight|next (?:week|month)|` +
    "montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag|morgen|heute (?:abend|nacht)|mittag|" +
    "mitternacht|nachste[nr]? (?:woche|monat)|" +
    "pazartesi\\p{L}*|sali\\p{L}{0,3}|carsamba\\p{L}*|persembe\\p{L}*|cuma\\p{L}{0,7}|pazar\\p{L}{0,3}|yarin\\p{L}*|gece yarisi\\p{L}*|" +
    "lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|midi|minuit|" +
    "lunes|martes|miercoles|jueves|viernes|sabado|domingo|manana|mediodia|medianoche|" +
    "(?:segunda|terca|quarta|quinta|sexta)-feira|amanha|meio-dia|meia-noite|" +
    "lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica|domani|mezzogiorno|mezzanotte|" +
    "maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag|vanavond|middernacht|" +
    "понедельник\\p{L}*|вторник\\p{L}*|сред[ауы]|четверг\\p{L}*|пятниц\\p{L}*|суббот\\p{L}*|воскресен\\p{L}*|завтра|" +
    `полуноч\\p{L}*)${END}` +
    `|[月火水木金土日]曜|明日|今夜|来週|` +
    folded(["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد", "غدا"]),
  "gu",
);

// "解禁" is said of fishing too: beside these it is the hour of news.
const OF_NEWS_BEFORE = /(?:情報|掲載|公開|報道)$/;
const OF_NEWS_BEHIND = /^(?:日時|時刻|日)/;

module.exports = {
  NAME, ONLY_NEWS, NOTHING, NONE, KIND_BEFORE, KIND_BEHIND, TOLD_OF, ABOUT_THE_LINE, LEADS, UNDER, STRICTLY, THIS_TEXT, TEXT_IS_UNDER,
  ITS_NAME_FIRST, ENDS, POLITE, HEED, THEN, FROM_WHEN, MEANT_IN_NAME, FORBIDS, FORBIDS_WEAKLY, LAST_IS_ORDER, DAY_BEFORE,
  ON_ITS_OWN, ANY, CLEAR, BY_NAME, FREE_FROM, OF_NEWS_BEFORE, OF_NEWS_BEHIND,
};
