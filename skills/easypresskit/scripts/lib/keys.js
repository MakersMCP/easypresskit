"use strict";

// What can be somebody's key in an address: a user name, a password, and what stands behind a
// "?" or a "#". It is left out of all that a run says and writes, of an address that was typed
// and of one that stands in the words of a page.
//
//   withoutKeys(value)            what somebody typed for an address, for the refusal that quotes it
//   loginsOut(text, logins)       the words of a page without the logins of the addresses in them
//   keysOut(text, href)           the same without what stands behind "?" and "#" either
//   pathOf(address), nameIn(name) the path of an address and the name of a file, for a line

// A "?" that a link writes as %3F, or as %253F, is one of its name; pages that a program saved
// have many of those, with what stood behind it.
const ASKED = /%(?:25){0,9}3f/i;

// ─── an address somebody typed ────────────────────────────────────────────

// How an address begins, also one with a slash too few, quotes or an unseen character in front.
// A scheme has two letters at least, as "C:/" is a disk.
const OPENING = /^[^\p{L}\p{N}/]{0,20}(?:[a-z][a-z0-9+.-]{1,30}:\/{1,9}|\/\/)/iu;
// The disk a path begins with, "C:\", in Windows' long form with "\\?\" before it.
const diskOf = (text) => /^(?:(?:[\\/]{2})?[?.][\\/])?[a-z]:[\\/]/i.exec(text.slice(0, 7))?.[0] ?? "";
const LOGIN_MOST = 4_096;

// How long the login is that `rest` begins with, its "@" too. One that is only a little wrong
// is still one, so whatever has a ":" and stands before the last "@" counts, behind a "//" alone
// one in its first name; behind an opening a user name alone does.
function loginIn(rest, opening) {
  const head = rest.slice(0, LOGIN_MOST);
  const last = head.lastIndexOf("@");
  const before = head.slice(0, Math.max(0, last));
  const meant = opening === "//" ? /^[^\\/]*:/.test(before) : opening || !/\s/.test(before);
  if (before.includes(":") && !diskOf(rest) && meant) return last + 1;
  const end = head.search(/[/?#]/);
  return opening ? (end < 0 ? head : head.slice(0, end)).lastIndexOf("@") + 1 : 0;
}

// An address somebody typed as a refusal quotes it, whether it can be read as one or not. A value
// without a scheme may be a folder, whose name may hold a "#": `isAddress` says that it is meant
// as an address all the same, `isFile` as a file, whose name may hold a "?" too. It is asked of
// any value, also one of 60 MB, over which no pattern goes.
function withoutKeys(value, { isAddress = false, isFile = false } = {}) {
  const text = String(value).trim();
  const [opening = ""] = OPENING.exec(text.slice(0, 1000)) || [];
  let rest = text.slice(opening.length);
  const login = loginIn(rest, opening);
  if (login) rest = `...@${rest.slice(login)}`;
  const named = diskOf(rest).length;
  const marks = (opening || isAddress ? ["?", "#"] : isFile ? [] : ["?"])
    .map((mark) => rest.indexOf(mark, named))
    .filter((at) => at >= 0 && at < rest.length - 1);
  return opening + (marks.length ? `${rest.slice(0, Math.min(...marks) + 1)}...` : rest);
}

// ─── the addresses in words ───────────────────────────────────────────────

// Each address of a text, what stands behind its "//" up to a space, as `change` gives it.
function eachAddress(text, change) {
  let out = "";
  let done = 0;
  for (let at = text.indexOf("//"); at >= 0; at = text.indexOf("//", done)) {
    let end = at + 2;
    while (end < text.length && !/[\s<>"]/.test(text[end])) end++;
    out += text.slice(done, at + 2) + change(text.slice(at + 2, end));
    done = end;
  }
  return out + text.slice(done);
}

function withoutLogin(address) {
  const end = address.search(/[/?#]/);
  const login = (end < 0 ? address : address.slice(0, end)).lastIndexOf("@") + 1;
  return login ? `...@${address.slice(login)}` : address;
}
function withoutRest(address) {
  const at = address.search(/[?#]|%(?:25){0,9}3f/i);
  return at < 0 || at === address.length - 1 ? address : `${address.slice(0, at)}${address[at] === "#" ? "#" : "?"}...`;
}

const decoded = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};
const both = (text) => [...new Set([text, decoded(text)])];
const swapped = (text, all, by) => all.filter((one) => one.length > 1).reduce((said, one) => said.split(one).join(by), text);

// The logins with a password of these addresses, "ada:word@", as written and as read, and no
// more than LOGINS_MOST: words can name one without the "//" it is told by.
const LOGINS_MOST = 100;
function loginsOf(addresses) {
  const found = new Set();
  for (const address of addresses) {
    if (found.size >= LOGINS_MOST) break;
    if (!address.includes("@") || !URL.canParse(address)) continue;
    const { username, password } = new URL(address);
    if (password) for (const login of [`${username}:${password}@`, `${decoded(username)}:${decoded(password)}@`]) found.add(login);
  }
  return [...found];
}

const loginsOut = (text, logins = []) => (text.includes("@") ? eachAddress(swapped(text, logins, "...@"), withoutLogin) : text);

// The words of a link are its own address on many a page, also without its scheme.
function keysOut(text, href = "") {
  let said = text;
  if (URL.canParse(href)) {
    const { username, search, hash } = new URL(href);
    said = swapped(said, [...loginsOf([href]), ...(username ? both(`${username}@`) : [])], "...@");
    said = swapped(swapped(said, both(search), "?..."), both(hash), "#...");
  }
  return eachAddress(said, (address) => withoutRest(withoutLogin(address)));
}

// ─── the path and the name in one ─────────────────────────────────────────

// Where the name of a file that ends at a "#" does: "Take #1.jpg" has one in its name.
const ENDED = /^[^#]*\.[a-z0-9]{1,5}(?=#)/i;

// { path, isCut } of an address: its path up to a "?" or a "#" that it has in other letters.
function pathOf(address) {
  const { pathname } = new URL(address);
  const last = pathname.lastIndexOf("/");
  const hash = pathname.slice(last).search(/(?<=\.[a-z0-9]{1,5})%23/i);
  const at = [pathname.search(ASKED), hash < 0 ? -1 : last + hash].filter((one) => one >= 0);
  return at.length ? { path: pathname.slice(0, Math.min(...at)), isCut: true } : { path: pathname, isCut: false };
}

// The name of a file as a line has it, up to a "?" that was written as a part of it.
function nameIn(name) {
  const at = name.search(/\?|%(?:25){0,9}3f/i);
  const said = at < 0 ? name : name.slice(0, at);
  return ENDED.exec(said)?.[0] ?? said;
}

module.exports = { withoutKeys, loginsOf, loginsOut, keysOut, pathOf, nameIn };
