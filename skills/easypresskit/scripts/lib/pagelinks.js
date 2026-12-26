"use strict";

// What the address of a page's link tells by itself, for a check of an address and of a folder:
// whether it is one of a file, what that file is called, and whether it is at fault: a file at
// an address nobody outside can open, a link that holds a user name or a password. Nothing is
// asked for. What only a look at the host's name tells, that it leads into a network from here,
// is no fault told here, as it may lead somewhere else for others.

const { isPublicAddress } = require("./address");
const { hostKind } = require("./inline");
const { FILE_END } = require("./rules");
const { pathOf, nameIn } = require("./keys");

// The host a page out of a folder is read under, which is none (checkfolder.js).
const NO_HOST = "folder.invalid";

const isWeb = (address) => /^https?:/.test(address);
const withoutHash = (address) => address.split("#")[0];

// The last part of an address, as the name a person would know the file by.
function nameOf(address) {
  const last = pathOf(address).path.split("/").filter(Boolean).pop() || new URL(address).host;
  try {
    return nameIn(decodeURIComponent(last));
  } catch {
    return last;
  }
}
// "File:Lanternfish.jpg" is a page about a picture, on a wiki.
const isFileLink = ({ href, download }) => {
  const { pathname } = new URL(href);
  return download || (FILE_END.test(pathname) && !/\/[^/]*(?::|%3A)[^/]*$/i.test(pathname));
};

// ─── what is at fault ─────────────────────────────────────────────────────

// "a user name and a password", or the one of them that an address holds, or "".
const loginIn = ({ username, password }) =>
  [username && "a user name", password && "a password"].filter(Boolean).join(" and ");
const isInside = (url) => hostKind(url) === "inside" && url.hostname !== NO_HOST && !isPublicAddress(url.hostname);

// Why a file is not asked for by what its address says, or "".
function addressFault(address) {
  const url = new URL(address);
  const login = loginIn(url);
  if (login) return `it holds ${login}`;
  return isInside(url) ? "it is at an address nobody outside can open" : "";
}

// Where a login can stand that a page gives away: a server for files as well.
const HOLDS_LOGIN = /^(?:https?|ftps?|sftp):/;

// The links, pictures and films of a page at fault, each address once: { inside: [{ name }],
// logins: [{ name, what }] }. A login is told of any link. An address inside only of a file, as a
// page may well tell its readers to open 192.168.1.1, their own router.
function badLinksOf({ links, pictures, media }) {
  const shown = [...pictures, ...media].flatMap(({ tag, src, set }) => [set, src].map((href) => ({ href, download: tag !== "iframe" })));
  const inside = new Map();
  const logins = new Map();
  for (const link of [...links, ...shown]) {
    if (!HOLDS_LOGIN.test(link.href)) continue;
    const url = new URL(link.href);
    const at = withoutHash(link.href);
    const what = loginIn(url);
    if (what) logins.set(at, { name: nameOf(at), what });
    if (isWeb(link.href) && isInside(url) && isFileLink(link)) inside.set(at, { name: nameOf(at) });
  }
  return { inside: [...inside.values()], logins: [...logins.values()] };
}

module.exports = { NO_HOST, isWeb, withoutHash, nameOf, isFileLink, isInside, addressFault, badLinksOf };
