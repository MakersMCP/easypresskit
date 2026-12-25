"use strict";

// The press contact as people write it, read into persons (design 3.2): on one line, on
// lines or as a list, with commas, dashes, slashes, brackets or nothing between the
// parts. Mail addresses and telephones are found first, wherever they stand, as nothing
// else looks like one; what is left over around them is the name, the role, and what
// stands behind (hours, languages). Nothing is dropped: a word that is neither goes with
// `when`, and a paragraph with no address at all stands under the persons as it is.
//
// A person is { name, role, mail, phone, tel, when, at }: `phone` as it is shown, with
// the words around it ("Telefon 0461 555 01 72"), `tel` its digits for the link.

const { inline, mailAround } = require("./inline");
const { letters, wordsIn } = require("./text");
const { fold, MAIL_WORDS, OR_WORDS } = require("./words");
const { bare } = require("./markdown");

const MOST_PERSONS = 3;
// More than the name, role, addresses and hours of one person take.
const MOST_LETTERS = 300;
// Past this many signs a paragraph with an "@" is no contact, whatever its letters are, and is not read as one.
const MOST_SIGNS = 2000;

const words = (line) => new Set(line.split("|").map(fold));
// Words around a number that belong to it and are no name.
const PHONE_WORDS = words(
  "tel|telefon|telephone|phone|mobile|mobil|handy|cell|call|gsm|cep|whatsapp|signal|sms|fax|office|direct|desk|t|m|p|buro|ofis|" +
    "telefonnummer|telephone|portable|mobile|bureau|movil|telefono|oficina|telefone|telemovel|celular|cellulare|ufficio|mobiel|" +
    "telefoon|kantoor|電話|携帯|携帯電話|هاتف|الهاتف|جوال|موبايل|واتساب",
);
const NAME_LABELS = words("name|contact|ad|isim|ad soyad|ansprechpartner|ansprechpartnerin|nom|nombre|nome|naam|氏名|名前|担当|الاسم");
const ROLE_LABELS = words(
  "function|role|position|title|job title|funktion|rolle|titel|gorev|gorevi|unvan|fonction|poste|cargo|puesto|funcao|funzione|ruolo|" +
    "functie|rol|役職|肩書|肩書き|المنصب|الوظيفة",
);
const MAIL = new Set(MAIL_WORDS.map(fold));
const BETWEEN = new Set([...OR_WORDS, "and", "und", "ve", "et", "y", "e", "en", "&", "+", "و"].map(fold));
// "Write to Marit de Wolde at": the words of a sentence around the name.
const LEAD =
  /^(?:please )?(?:write to|contact|ask|ask for|talk to|call|mail|e-mail|schreiben sie an|fragen sie|écrivez à|escriba a|scrivi a) (?=\S)/i;
const TRAIL = / (?:at|on|under|via|unter|à|en|a|su)$/i;

// ─── the addresses of a line ──────────────────────────────────────────────

const DIGIT = /\p{Nd}/u;
// The zero of Arabic, Persian and full width digits, for the link of a number.
const ZEROS = [0x660, 0x6f0, 0xff10];
function plainDigit(sign) {
  const code = sign.codePointAt(0);
  const zero = ZEROS.find((from) => code >= from && code < from + 10);
  return zero ? String(code - zero) : sign;
}

// What looks like a number and is a day, two years or the hours of an office.
const NO_PHONE =
  /^(?:\d{4}(?:-\d\d){2}|(?:\d{1,2}[./]){2}\d{2,4}|(?:19|20)\d\d ?[-\u2013] ?(?:19|20)\d\d|\d{1,2}[.:]\d{2} ?[-\u2013] ?\d{1,2}[.:]\d{2})$/;

// The telephone that begins at `at`, as { to, tel }, or null: digits with spaces,
// points, dashes and brackets between them.
function phoneAt(text, at) {
  let to = at;
  let digits = 0;
  let gap = "";
  for (let i = at; i < text.length && i - at < 60; i++) {
    const sign = text[i];
    if (DIGIT.test(sign)) {
      // A spaced dash or slash is between two parts, but behind a short code of a town.
      if (/ [-/\u2013] /.test(gap) && digits > 5) break;
      digits++;
      gap = "";
      to = i + 1;
    } else if (sign === "+" ? i > at && digits > 0 : !/[\s().\-/\u2013+]/.test(sign) || gap.length > 2) break;
    else gap += sign;
  }
  const found = text.slice(at, to);
  if (digits < 6 || digits > 16 || NO_PHONE.test(found)) return null;
  const tel = Array.from(found.replace(/\(0\)/, ""), plainDigit)
    .join("")
    .replace(/[^\d+]/g, "");
  return { to, tel };
}

// A line with each address as one sign of its own (from U+E000 on), so that what parts a
// line never parts an address.
const FIRST = 0xe000;
const PLACE = /[\ue000-\uf8ff]/;
function withPlaces(text, found) {
  const place = (one) => String.fromCharCode(FIRST + found.push(one) - 1);
  const out = [];
  let done = 0;
  const put = (from, to, one) => {
    out.push(text.slice(done, from), place(one));
    done = to;
  };
  for (let i = 0; i < text.length; i++) {
    if (i < done) continue;
    const sign = text[i];
    if (sign === "@") {
      const mail = mailAround(text, i);
      if (mail && mail.from >= done) put(mail.from, mail.to, { mail: text.slice(mail.from, mail.to) });
    } else if (/[+(]/.test(sign) ? DIGIT.test(text[i + 1] || " ") || text[i + 1] === "+" : DIGIT.test(sign)) {
      // Digits inside a word or behind the name of a mail address are none.
      if (i > 0 && /[\p{L}\p{N}_.@-]/u.test(text[i - 1])) continue;
      const phone = /@/.test(text.slice(i, i + 40).split(/\s/)[0]) ? null : phoneAt(text, i);
      if (phone) put(i, phone.to, { phone: text.slice(i, phone.to), tel: phone.tel });
    }
  }
  return out.concat(text.slice(done)).join("");
}

// A line's words with the addresses of its links beside them, "Marit <a@b.example>".
function spelled(pieces) {
  return pieces
    .map((piece) => {
      if (piece.in) return spelled(piece.in);
      if (piece.k === "t") return piece.t;
      const to = piece.to.replace(/^mailto:/i, "").split("?")[0];
      return to === piece.t || piece.t.includes(to) ? piece.t : `${piece.t} <${to}>`;
    })
    .join("");
}

// ─── a line into its parts ────────────────────────────────────────────────

// The signs that stand before a line and say nothing a reader needs, as a small telephone.
const SIGNS = /(?![\u00a9\u00ae\u2122])\p{Extended_Pictographic}[\ufe0e\ufe0f]?/gu;

// Cut at commas, semicolons and lines, at a slash, a dash or a point with a space beside
// it; nothing is cut inside brackets.
function cut(text) {
  const parts = [""];
  let open = 0;
  for (let i = 0; i < text.length; i++) {
    const sign = text[i];
    if (sign === "(") open++;
    if (sign === ")" && open) open--;
    const isSpaced = /\s/.test(text[i - 1] || " ") && /\s/.test(text[i + 1] || " ");
    const nextToPlace = PLACE.test(text[i - 1] || "") || PLACE.test(text[i + 1] || "");
    const ends =
      /[,;、，；،؛|]/.test(sign) ||
      (/[/\u00b7\u2022]/.test(sign) && (isSpaced || nextToPlace)) ||
      (/[-\u2013\u2014]/.test(sign) && isSpaced);
    if (ends && !open) parts.push("");
    else parts[parts.length - 1] += sign;
  }
  return parts;
}

// Words without the signs left at their ends once an address was taken out, and without
// an "or" beside it.
function trimmed(text, { ends = false } = {}) {
  let out = text
    .replace(/<\s*>|\(\s*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (let before = ""; before !== out; ) {
    before = out;
    out = out.replace(/^[)>\].:：\s]+|[(<[:：\s]+$/g, "");
    if (!ends) continue;
    const all = out.split(" ");
    if (BETWEEN.has(fold(all[0]))) all.shift();
    if (all.length && BETWEEN.has(fold(all[all.length - 1]))) all.pop();
    out = all.join(" ");
  }
  return out;
}

// Whether words around a number are its own, "Telefon", "mobile".
const isOfPhone = (text) => text.split(/[\s.:：]+/).some((word) => PHONE_WORDS.has(fold(word)));

// The words before a mail address, without those that only say that one follows.
function beforeMail(text) {
  const all = trimmed(text, { ends: true }).split(" ").filter(Boolean);
  while (all.length && MAIL.has(fold(all[all.length - 1]).replace(/(?<![:.])[:.]+$/, ""))) all.pop();
  return trimmed(all.join(" "), { ends: true });
}

// One part as a list of { k: "words" | "mail" | "phone" }, in the order of the line.
function pieceOf(part, found) {
  if (!PLACE.test(part)) return groupsOf(part);
  const out = [];
  const places = [...part].map((sign, i) => (PLACE.test(sign) ? i : -1)).filter((i) => i >= 0);
  const signs = [...part];
  places.forEach((at, n) => {
    const before = signs.slice(n ? places[n - 1] + 1 : 0, at).join("");
    const one = found[signs[at].charCodeAt(0) - FIRST];
    const last = out[out.length - 1];
    const words = one.mail ? beforeMail(before) : trimmed(before, { ends: true });
    if (one.mail) {
      if (words && last?.k === "phone") last.shown += ` ${words}`;
      else if (words) out.push({ k: "words", text: words });
      out.push({ k: "mail", mail: one.mail });
      return;
    }
    // "Telefon 0461", "Marit de Wolde +31 30".
    const own = !words || n > 0 || isOfPhone(words);
    if (!own) out.push({ k: "words", text: words });
    const lead =
      own && words
        ? `${before
            .replace(/\s+/g, " ")
            .trim()
            .replace(/^[)>\]]\s*/, "")} `
        : "";
    out.push({ k: "phone", shown: `${lead}${one.phone}`, tel: one.tel });
  });
  const behind = trimmed(
    signs
      .slice(places[places.length - 1] + 1)
      .join("")
      .replace(/^\s*[)>\]]/, ""),
  );
  const last = out[out.length - 1];
  if (behind && last.k === "phone") last.shown += ` ${behind}`;
  else if (behind) out.push({ k: "words", text: trimmed(behind, { ends: true }) });
  return out;
}

// "Marit de Wolde (founder)" as two parts.
function groupsOf(part) {
  const at = part.indexOf("(");
  const end = part.lastIndexOf(")");
  const texts = at > 0 && end > at ? [part.slice(0, at), part.slice(at + 1, end), part.slice(end + 1)] : [part];
  return texts
    .map((text) => trimmed(text))
    .filter(Boolean)
    .map((text) => ({ k: "words", text }));
}

// A line of the contact as { pieces, broken }: `broken` where an "@" stands in a word
// that is no whole address.
function lineOf({ text, at }) {
  const found = [];
  const plain = spelled(inline(text))
    .replace(/[\ue000-\uf8ff]/g, "")
    .replace(SIGNS, " ");
  const placed = withPlaces(plain, found);
  const pieces = cut(placed).flatMap((part) => pieceOf(part, found));
  return { pieces, at, broken: /[\p{L}\p{N}]@[\p{L}\p{N}]/u.test(placed) };
}

// ─── the parts into a person ──────────────────────────────────────────────

const isAddress = (piece) => piece.k !== "words";

// Whether words that stand behind the addresses are a name: two to four, each with a
// capital but for "de", "van", "von". "English and Dutch" is none.
const PARTICLES = /^(?:de|van|von|der|den|di|da|del|la|le|el|al|bin|ten|ter|zu|dos|das)$/;
function isName(text) {
  const all = text.split(" ");
  const capitals = all.filter((word) => /^\p{Lu}/u.test(word)).length;
  return all.length > 1 && all.length < 5 && capitals > 1 && all.every((word) => /^\p{Lu}/u.test(word) || PARTICLES.test(word));
}

function personOf(pieces, at) {
  const person = { name: "", role: "", mail: "", phone: "", tel: "", when: "", at };
  const role = [];
  const when = [];
  let after = false;
  for (const piece of pieces) {
    if (piece.k === "mail") person.mail ||= piece.mail;
    else if (piece.k === "phone" && !person.tel) Object.assign(person, { phone: piece.shown, tel: piece.tel });
    else if (piece.k === "phone") when.push(piece.shown);
    else place(piece.text);
    after ||= isAddress(piece);
  }
  function place(text) {
    const colon = text.search(/[:：]/);
    const label = colon > 0 ? fold(text.slice(0, colon)) : "";
    const rest = colon > 0 ? text.slice(colon + 1).trim() : text;
    if (rest && NAME_LABELS.has(label)) person.name ||= rest;
    else if (rest && ROLE_LABELS.has(label)) role.push(rest);
    else if (person.name || (after && !isName(text))) (after ? when : role).push(text);
    else {
      // "For the press in Dutch: Marit de Wolde"
      person.name = rest || text;
      if (rest && label) when.push(text.slice(0, colon).trim());
    }
  }
  const alone = person.name.replace(LEAD, "");
  if (alone !== person.name) person.name = alone.replace(TRAIL, "");
  return { ...person, role: role.join(", "), when: when.join(", ") };
}

// ─── the part ─────────────────────────────────────────────────────────────

// What a paragraph or a list holds, by its lines: { lines, at, block }.
function unitsOf(block) {
  if (block.k === "p") return [{ lines: block.lines.map((text, i) => ({ text, at: block.ats[i] })), at: block.at, block }];
  const items = block.rows.map((row) => ({ lines: row.lines, at: row.at, block: { k: "p", text: row.text, at: row.at } }));
  const read = items.map(({ lines }) => lines.flatMap((line) => lineOf(line).pieces));
  const mails = read.flat().filter((piece) => piece.k === "mail").length;
  const named = read.filter(
    (pieces) => pieces.some(isAddress) && pieces.some((piece, i) => piece.k === "words" && i < pieces.findIndex(isAddress)),
  );
  // A list of a name, a mail address and a telephone is one person: an item that is an
  // address and nothing more has its name in another item.
  const isOne = read.some((pieces) => pieces.some(isAddress)) && !named.length && (mails < 2 || !read[0].some(isAddress));
  return isOne ? [{ lines: items.flatMap(({ lines }) => lines), at: block.at, block }] : items;
}

const PARTED = "give each person a paragraph or a list item of its own, with an empty line between them";

// The persons and the words of the part "contact". `tell(words, line)` gets its faults.
function readContacts(blocks, tell) {
  const contacts = [];
  const contactWords = [];
  // The last short words with no address, which are the name of an address alone below them.
  let waiting = null;
  for (const unit of blocks.flatMap(unitsOf)) {
    if (isTooLong(unit)) {
      tell(`one contact has more than ${MOST_LETTERS} letters; keep to name, role, mail, telephone and languages`, unit.at);
      continue;
    }
    const whole = unit.lines.map(({ text }) => text).join("\n");
    if (whole.length > MOST_SIGNS) {
      contactWords.push(bare(unit.block));
      continue;
    }
    const lines = unit.lines.map(lineOf);
    const broken = lines.find((line) => line.broken);
    if (broken) tell("an @ stands here in no whole mail address; write it as name@place.example", broken.at);
    const pieces = lines.flatMap((line) => line.pieces);
    if (!pieces.some(isAddress)) {
      contactWords.push(bare(unit.block));
      const short = wordsIn(unit.block.k === "p" ? unit.block.text : "").length;
      waiting = short > 0 && short < 9 && !/[.!?:。]$/.test(unit.block.text) ? { pieces, at: unit.at } : null;
      continue;
    }
    const isBare = pieces.every(isAddress);
    if (isBare && waiting) {
      contactWords.pop();
      contacts.push(personOf([...waiting.pieces, ...pieces], waiting.at));
      waiting = null;
      continue;
    }
    waiting = null;
    const last = contacts[contacts.length - 1];
    if (isBare && last && pieces.length === 1 && !(pieces[0].k === "mail" ? last.mail : last.tel) && blocks.length > 1 && last.name) {
      const { mail, shown, tel } = pieces[0];
      Object.assign(last, mail ? { mail } : { phone: shown, tel });
      continue;
    }
    if (new Set(pieces.filter((piece) => piece.k === "mail").map((piece) => piece.mail.toLowerCase())).size > 1)
      tell(`two mail addresses stand in one contact; ${PARTED}`, unit.at);
    else if (lines.filter(hasOwnName).length > 1) tell(`two people stand in one contact; ${PARTED}`, unit.at);
    else contacts.push(personOf(pieces, unit.at));
  }
  if (contacts.length > MOST_PERSONS)
    tell(`${contacts.length} people stand under the press contact, ${MOST_PERSONS} at most`, contacts[MOST_PERSONS].at);
  return { contacts, contactWords };
}

// Words with no address may be as long as they are; a person may not.
function isTooLong({ lines }) {
  const whole = lines.map(({ text }) => text).join("\n");
  if (whole.length > MOST_SIGNS) return whole.includes("@");
  return letters(whole) > MOST_LETTERS && lines.some((line) => lineOf(line).pieces.some(isAddress));
}

// A line with an address and a name before it.
function hasOwnName({ pieces }) {
  const first = pieces.findIndex(isAddress);
  return first > 0 && pieces.slice(0, first).some((piece) => piece.k === "words" && !/[:：]/.test(piece.text));
}

module.exports = { readContacts };
