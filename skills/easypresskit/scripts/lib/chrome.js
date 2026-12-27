"use strict";

// The user's Chrome, headless, over the DevTools protocol on a pipe (file
// descriptors 3 and 4), so no port is opened. Each run gets a throwaway profile,
// and the browser stays offline: a page and the files it names come from the run
// over that pipe (openPage()), and nothing else is there to load. Pages are printed and
// looked at the same way. Taken from
// easycaptionkit's lib/chrome.js, with what launch-film's has beside it: no program
// of the machine's to hand an address to, no session bus and no display, no
// downloads, a bound on what is read of an answer, and a page's crash that ends the
// wait for it.
//
// On a Mac, Chrome asks for the login keychain under a fresh profile
// unless it gets a mock keychain and a basic password store.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const programs = require("./programs");
const { othersRename, makeTemp, isOurs, forgetTemp } = require("./temp");
const { findProgram, wholePath } = require("./program");
const { track, trackFolder, untrackFolder, removeFolder, kill, sleep } = require("./running");

// Chrome as a run looks for it and asks it its version (see
// programs.find()): the whole path CHROME_PATH gives, or a name on PATH;
// else where macOS and Windows install it, and in PATH's absolute folders by
// each of its names. It answers with a version number, as "Google Chrome
// 155.0.8059.84". On Windows, where Chrome prints no version, it is not
// asked, and taken once nothing keeps it from running.
const CHROME = {
  name: "Chrome",
  variable: "CHROME_PATH",
  args: ["--version"],
  answers: (stdout) => /\d+\.\d+/.test(stdout),
  names: ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome", "microsoft-edge", "brave-browser"],
  first: () => {
    const mac = [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      path.join(os.homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    ];
    const win = [
      path.join(process.env.PROGRAMFILES || "C:\\Program Files", "Google\\Chrome\\Application\\chrome.exe"),
      path.join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "Google\\Chrome\\Application\\chrome.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Google\\Chrome\\Application\\chrome.exe"),
      path.join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "Microsoft\\Edge\\Application\\msedge.exe"),
    ];
    const listed = process.platform === "darwin" ? mac : process.platform === "win32" ? win : [];
    return listed.map((file) => ({ file, name: "Chrome", where: "installed on this machine" }));
  },
  ask: process.platform !== "win32",
  // A script CHROME_PATH names can leave a program running beside Chrome.
  leaves: true,
  // Asked its version as it is started to draw (see browserEnv()).
  startIn: () => {
    let made;
    try {
      made = makeTemp(tempFolder(), "easypresskit-ask-");
    } catch (err) {
      throw Object.assign(
        new Error(
          tempProblem() || `Chrome could not be asked its version: no folder could be made for it in ${tempFolder()} (${notMade(err)})`,
        ),
        { unusable: true },
      );
    }
    // A run stopped as Chrome is asked takes the folder away too, and one
    // killed outright leaves it to a later run (see clearOldProfiles()). A
    // folder that stays, as one a wrapper still writes in, is left to that
    // run too, and stops none that Chrome answered.
    const remove = (dir) => {
      try {
        removeFolder(dir, undefined, () => isOurs(dir));
      } catch {
        // Left to a later run.
      }
      forgetTemp(dir);
    };
    const dir = trackFolder(made, remove);
    return {
      env: browserEnv(),
      cwd: dir,
      done: () => {
        untrackFolder(dir);
        remove(dir);
      },
    };
  },
  none:
    "easypresskit needs Chrome to clean the pictures and to print, and none was found. " +
    "Install Google Chrome or Chromium, or set CHROME_PATH to one.",
  advice: {
    variable: "Set CHROME_PATH to a Chrome that runs, or unset it and install Google Chrome or Chromium.",
    found: "Install Google Chrome or Chromium, or set CHROME_PATH to a Chrome that runs.",
    late: "Run easypresskit again.",
  },
};

// The oldest Chrome a kit is made with: the page numbers of a printed release stand in
// boxes of the margin, which came with 131, and the siblings are tried from 133 on.
const OLDEST = 133;
// The browsers whose own version begins with that of the Chrome in them. Another one,
// as Vivaldi 7.1, tells it once it is started.
const CHROMES_NUMBER = /^\s*(?:Google Chrome|Chromium|Microsoft Edge|Brave Browser)\b[A-Za-z ]* (\d[\d.]*)/;

// Why the Chrome in `file` is too old, by a version such as "132.0.6834.110", or "" for
// one that is not and for one that gave no version.
function tooOld(file, version = "") {
  if (!(parseInt(version, 10) < OLDEST)) return "";
  return (
    `easypresskit needs Chrome ${OLDEST} or later, the oldest it is made for, and the one at ${file} is ${version}. ` +
    "Update it, or set CHROME_PATH to a newer one."
  );
}

// ─── what Chrome starts with ──────────────────────────────────────────────

// The environment Chrome starts with: the run's own and `more`, with PATH's
// absolute folders alone on PATH, as every program a run starts is handed
// (program.js wholePath), after `first`. Chrome, or a wrapper in its place, as
// Ubuntu's google-chrome is a script that starts readlink, dirname, mkdir and
// cat by their names, looks a program up on the PATH it is given, and an empty
// entry, "." or another relative one stands for the folder it starts in. It
// starts in a folder of the run's own too, never the folder the user runs the kit
// from, which can hold files downloaded from anywhere. So a variable that names a
// temporary folder from there is handed as a whole path.
const browserEnv = (more = {}, first = []) => wholePath({ ...process.env, ...tempsWhole(), ...more }, { first });

// The variables a temporary folder is named by, as Node's os.tmpdir() reads
// them, in its order.
const TEMP_NAMES = process.platform === "win32" ? ["TEMP", "TMP"] : ["TMPDIR", "TMP", "TEMP"];

// A path as a whole one, or as it is where the folder it is read from was
// removed since the run was started, so that nothing is there.
function whole(folder) {
  try {
    return path.resolve(folder);
  } catch {
    return folder;
  }
}

// The run's temporary folder, and each of the variables that names one from
// the folder the run was started in, all as whole paths.
const tempFolder = () => whole(os.tmpdir());
const tempsWhole = () =>
  Object.fromEntries(
    TEMP_NAMES.filter((name) => process.env[name] && !path.isAbsolute(process.env[name])).map((name) => [name, whole(process.env[name])]),
  );

// The programs Chrome, or xdg-open for it, hands an address to that no page shows, a
// mailto: or a news: one, and those they ask first: on Linux by their names on PATH.
// No page of the kit's goes to an address, but what a drawing of the user's could ask
// for is not known, so there is nothing for Chrome to start: each is a link to itself in a
// folder first on Chrome's PATH. The system cannot follow such a link (ELOOP), and
// a search of PATH ends there and starts nothing.
const OPENERS = ["xdg-open", "xdg-email", "x-www-browser", "www-browser", "sensible-browser", "xdg-settings", "xdg-mime"];
function makeOpeners(folder) {
  fs.mkdirSync(folder, { mode: 0o700 });
  for (const name of OPENERS) {
    const file = path.join(folder, name);
    fs.symlinkSync(file, file);
    try {
      fs.accessSync(file, fs.constants.X_OK);
    } catch (err) {
      if (err.code === "ELOOP") continue;
      throw err;
    }
    throw new Error(`${name} there could be started`);
  }
  return folder;
}

// Chrome cut off from the desktop, on Linux: a session bus by a socket that is never
// made, over which it would hand such an address to the desktop's portal, and no
// display, as it draws offscreen. Left unset, both are looked for in XDG_RUNTIME_DIR,
// where the desktop's are.
function offTheDesktop(profile) {
  return {
    DISPLAY: undefined,
    WAYLAND_SOCKET: undefined,
    WAYLAND_DISPLAY: path.join(profile, "no-display"),
    DBUS_SESSION_BUS_ADDRESS: `unix:path=${busPath(path.join(profile, "no-bus"))}`,
  };
}

// A path as a bus address holds it: every byte but a letter, a digit and
// -_/.\* as %xx, so that no comma or equals sign in it is the address's own.
const busPath = (file) =>
  [...Buffer.from(file)]
    .map((b) => (/[-0-9A-Za-z_/.\\*]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : `%${b.toString(16).padStart(2, "0")}`))
    .join("");

// ─── which Chrome ─────────────────────────────────────────────────────────

// The Chrome a run would take, by what is at its place alone, not run, or
// "" where there is none.
const findChrome = () => programs.locate(CHROME);

// The Chrome that answered, for the CHROME_PATH and the PATH the run works
// with now: a run asks it once, and every Chrome it starts to draw is that
// one. A failure is not kept, so a later call asks again.
let checked = null;

// The Chrome a run draws with, { file, name }, found and asked its version before
// any work, so one that cannot be started, does not answer as Chrome or tells that it is
// too old stops the run with why, not once it begins to draw.
async function chromeReady(limit = programs.LIMIT) {
  const key = JSON.stringify([process.env.CHROME_PATH, process.env.PATH]);
  if (checked && checked.key === key) return checked;
  const cut = cutOnPath();
  if (cut) throw new Error(cut);
  const { file, stdout } = await programs.find(CHROME, limit);
  // "Google Chrome" of "Google Chrome 155.0.8059.84". The number is the browser's
  // own (launch()), as a script in its place can print another.
  const [, name = "Chrome"] = /^\s*([A-Z][A-Za-z ]{0,30}?) +\d/.exec(stdout) || [];
  const old = tooOld(file, (CHROMES_NUMBER.exec(stdout) || [])[1]);
  if (old) throw Object.assign(new Error(old), { unusable: true });
  checked = { key, file, name };
  return checked;
}

// An error of Chrome's own: `start` when Chrome stopped before it answered at all,
// as one without a usable sandbox does, and `signal` when a signal ended it.
const failed = (message, { start = false, signal = null } = {}) => Object.assign(new Error(message), { chrome: true, start, signal });

// Why Chrome cannot be started from this temporary folder at all, or "": the folder
// of stand-ins goes into it, and PATH reads a ":" as the end of a folder's name.
const cutOnPath = (tmp = tempFolder()) =>
  process.platform === "linux" && tmp.includes(":")
    ? `easypresskit cannot start Chrome from the temporary folder ${tmp}, ` +
      `as PATH reads the ":" in it as the end of a folder: set ${TEMP_NAMES[0]} to a folder whose path has no ":"`
    : "";

// What is wrong with the temporary folder Chrome's profile goes in, as a
// sentence without its end, or "" when it is a folder this run can write:
// TMPDIR names a folder that is not there, a file, or one that cannot be
// written.
function tempProblem(tmp = tempFolder()) {
  const variable = TEMP_NAMES[0];
  let stat;
  try {
    stat = fs.statSync(tmp);
  } catch {
    return `${variable} is ${tmp}, and there is no folder there`;
  }
  if (!stat.isDirectory()) return `${variable} is ${tmp}, which is a file, not a folder`;
  try {
    fs.accessSync(tmp, fs.constants.W_OK);
  } catch {
    return `${variable} is ${tmp}, a folder this run cannot write to`;
  }
  return "";
}

// Why no folder could be made in the temporary folder, with what helps where
// another came in its place, which can be so only where others may give the
// folders there other names (temp.js makeTemp()).
const notMade = (err) => (err.code ? err.message : `${err.message}; set ${TEMP_NAMES[0]} to a folder only you may write in`);

// The temporary folder Chrome is told, by TMPDIR: it makes a folder of its
// own there for the socket of its lock, whose path can be 107 bytes long on
// Linux and 103 on macOS, and does not start where the socket's is longer.
// On Linux it is the profile where the socket has room there, so that all
// Chrome leaves there goes with the profile, else the run's temporary
// folder where it has room there, and else ".", the folder Chrome starts
// in, which is its profile again and leaves room however long the path is.
// The room is that of a folder's name of up to 36 letters, where Chromium's
// own, org.chromium.Chromium.XXXXXX, has 28. Elsewhere it is the run's
// temporary folder, and a short one where that is long. It is never one where
// others may give the folder Chrome makes there another name, as the run
// removes that folder by its name (temp.js othersRename()).
//
// Chrome ends as it starts where the folder it makes there is open to
// others, as on a disk that gives every folder the same mode, whatever it
// was made with: an NTFS disk on Linux, a network share. The profile was
// made with mode 700, so where it has another its disk is such a one, and
// so is that of the run's temporary folder: Chrome is told a short one then
// too, on another disk where one is there.
const fits = (folder) => Buffer.byteLength(folder) + 1 + 36 + "/SingletonSocket".length <= 107;
const SHORT = ["/tmp", "/var/tmp"];
function chromeTemp(profile, { platform = process.platform } = {}) {
  const tmp = tempFolder();
  if (platform === "win32") return tmp;
  const made = fs.statSync(profile, { throwIfNoEntry: false });
  const open = Boolean(made) && (made.mode & 0o777) !== 0o700;
  const shared = othersRename(tmp);
  if (!open && platform === "linux") return fits(profile) ? profile : fits(tmp) && !shared ? tmp : ".";
  if (!open && tmp.length <= 60 && !shared) return tmp;
  for (const dir of SHORT) {
    try {
      fs.accessSync(dir, fs.constants.W_OK);
      if (!open || fs.statSync(dir).dev !== made.dev) return dir;
    } catch {
      // Not this one.
    }
  }
  return tmp;
}

// ─── ending it and cleaning up ────────────────────────────────────────────

// The folder of the socket Chrome links from a profile, SingletonSocket to
// /tmp/com.google.Chrome.XXXXXX/SingletonSocket, or "": a Chrome that was
// killed, or that is killed as it closes, leaves it behind. It is taken for
// one only where it is as Chrome makes it for this profile: by such a name,
// right in the folder the profile is in or in one of SHORT, where Chrome is
// told to make it (chromeTemp()), a folder and no link, this user's own,
// with the cookie the profile has. So a folder by a profile's name with
// links of its own, as one put in the temporary folder, leads to no other
// folder.
const SOCKET_FOLDER = /^(?:com\.google\.Chrome|org\.chromium\.Chromium|com\.microsoft\.Edge|com\.brave\.Browser)\.\w+$/;
function socketFolder(profile) {
  const cookie = (dir) => fs.readlinkSync(path.join(dir, "SingletonCookie"));
  const real = (dir) => {
    try {
      return fs.realpathSync.native(dir);
    } catch {
      return "";
    }
  };
  try {
    const socket = path.resolve(profile, fs.readlinkSync(path.join(profile, "SingletonSocket")));
    const folder = path.dirname(socket);
    if (path.basename(socket) !== "SingletonSocket" || !SOCKET_FOLDER.test(path.basename(folder))) return "";
    if (![path.dirname(profile), ...SHORT].some((dir) => real(dir) && real(dir) === real(path.dirname(folder)))) return "";
    const stat = fs.lstatSync(folder);
    return stat.isDirectory() && mine(stat) && cookie(folder) === cookie(profile) ? folder : "";
  } catch {
    // No link: Chrome cleaned up after itself, or never got that far.
    return "";
  }
}

// Whether what a stat tells of is this user's own.
const mine = (stat) => !process.getuid || stat.uid === process.getuid();

// A profile, and the folder of its socket, `socket`, as it was read while
// Chrome was up, else as the profile's link names it: of that folder only
// the two names Chrome makes in it, and the folder once it is empty. It is
// looked at once more, as Chrome removes it as it closes, and another user
// can put a link by its name in a shared temporary folder then.
// The Local State goes last, with the profile itself, once nothing else is
// in it: the sweep knows a profile by it (clearOldProfiles()), and a run that
// is killed as its profile goes, or that cannot remove a name in it, leaves
// one the sweep takes. `still` says before each step whether what has the
// profile's name is the run's to remove: its profile, or a folder that a helper
// of Chrome's made there again as it ended (temp.js isOurs()).
function removeProfile(profile, socket = "", still = () => true) {
  if (!still()) return;
  const folder = socket || socketFolder(profile);
  try {
    const stat = folder && fs.lstatSync(folder);
    if (stat && stat.isDirectory() && mine(stat)) {
      for (const name of ["SingletonSocket", "SingletonCookie"]) fs.rmSync(path.join(folder, name), { force: true });
      fs.rmdirSync(folder);
    }
  } catch {
    // Gone, as Chrome removed it.
  }
  let names = [];
  try {
    names = fs.readdirSync(profile);
  } catch {
    // Not there, or told by its own removal below.
  }
  let failure = null;
  for (const name of names) {
    if (name === STATE) continue;
    try {
      removeFolder(path.join(profile, name), failure ? 1 : undefined, still);
    } catch (err) {
      failure = failure || err;
    }
  }
  if (failure) throw failure;
  removeFolder(profile, undefined, still);
}

// The processes of a Chrome that are still going: each one whose command
// line names its profile, as Chrome gives it to every helper it starts,
// and its crash handlers, whose database is in the profile, so they are
// found once the browser that started them is gone too. Chrome writes its
// command line over as one line, so it is searched as text: in /proc on
// Linux, from ps elsewhere. The brokers of helpers that have ended are among
// them.
function profileProcesses(profile) {
  const base = path.basename(profile);
  const holds = (command) => (command.includes("--user-data-dir=") || command.includes("--database=")) && command.includes(base);
  const all = commandLines();
  return [...all.filter(([, command]) => holds(command)).map(([pid]) => pid), ...leftBrokers(all)];
}

// The process Chrome has open files for a helper in its sandbox, on Linux, by
// its command line, which names its type alone and no profile. One whose
// helper has ended serves nobody. It ends by itself then, but not after
// Ctrl-\, which reaches it too: it waits 5 s for the answer of the crash
// handler, which has been killed. So those in this process's own group, which
// a Chrome of the run joins, go with it, and one whose helper runs, as another
// Chrome's, is left alone. After easybrandkit's lib/chrome.js.
const BROKER = /[\0 ]--type=broker[\0 ]*$/;
function leftBrokers(all) {
  const brokers = process.platform === "linux" ? all.filter(([, command]) => BROKER.test(command)) : [];
  if (!brokers.length) return [];
  const helpers = new Set(all.filter(([, command]) => command.includes("--type=")).map(([pid]) => pid));
  const { group: own } = kinOf(process.pid);
  const isLeft = ({ parent, group }) => group === own && !helpers.has(parent);
  return brokers.map(([pid]) => pid).filter((pid) => isLeft(kinOf(pid)));
}

// The parent and the process group of a process, from /proc, and neither where
// it has ended.
function kinOf(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, "latin1");
    const [, parent, group] = stat.slice(stat.lastIndexOf(")") + 2).split(" ").map(Number);
    return { parent, group };
  } catch {
    return {};
  }
}

// Every process's command line but this one's, [pid, command], as text.
function commandLines() {
  const found = [];
  if (process.platform === "win32") return found;
  if (process.platform === "linux") {
    let names = [];
    try {
      names = fs.readdirSync("/proc");
    } catch {
      return found;
    }
    for (const name of names) {
      if (!/^\d+$/.test(name) || Number(name) === process.pid) continue;
      try {
        found.push([Number(name), fs.readFileSync(`/proc/${name}/cmdline`, "latin1")]);
      } catch {
        // Gone while it was read.
      }
    }
    return found;
  }
  // ps by the whole path found in PATH's absolute folders, handed those
  // alone (programs.js).
  const ps = findProgram("ps");
  if (!ps) return found;
  const r = spawnSync(ps, ["-A", "-ww", "-o", "pid=,command="], { encoding: "utf8", timeout: 5000, env: wholePath(process.env) });
  for (const line of String(r.stdout || "").split("\n")) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line);
    if (m && Number(m[1]) !== process.pid) found.push([Number(m[1]), m[2]]);
  }
  return found;
}

// The profiles that runs killed outright (kill -9, or the system as
// memory ran out) left in the temporary folder, where they stay, since
// such a run cannot tidy up: each of this user's that no process names
// and that has not changed for a day goes as the next Chrome starts. A
// profile is known by the Local State each one has, which launch() writes
// first, or holds nothing yet; the folder Chrome was asked its version in,
// easypresskit-ask-, goes where it is empty. A folder by such a name with
// anything else in it is no run's, and stays, as another user's does, as
// the system would not let it go. On Windows, where no command lines are
// read, they stay, and so they do in a temporary folder where others may give
// what is there another name, as something else of the user's can have a
// profile's name by the step that removes it.
const DAY = 24 * 3600 * 1000;
const STATE = "Local State";
function clearOldProfiles(tmp = tempFolder(), now = Date.now()) {
  if (process.platform === "win32" || othersRename(tmp)) return;
  let names = [];
  try {
    names = fs.readdirSync(tmp);
  } catch {
    return;
  }
  const old = names
    .filter((name) => /^easypresskit-(?:chrome|ask)-\w{6}$/.test(name))
    .map((name) => path.join(tmp, name))
    .filter((dir) => {
      const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
      return stat && stat.isDirectory() && now - stat.mtimeMs > DAY && mine(stat);
    });
  if (!old.length) return;
  const commands = commandLines().map(([, command]) => command);
  for (const dir of old) {
    if (commands.some((command) => command.includes(path.basename(dir)))) continue;
    try {
      const state = path.basename(dir).startsWith("easypresskit-chrome-") && fs.lstatSync(path.join(dir, STATE), { throwIfNoEntry: false });
      if (state && state.isFile()) removeProfile(dir);
      else fs.rmdirSync(dir);
    } catch {
      // Not empty, another user's, or gone already.
    }
  }
}

// Ends a Chrome and every helper it started. Chrome and the helpers it
// draws with run in the process group of the run, as the programs a run
// starts do, so that whatever keeps the run's group (makersmcp's
// supervisor does) keeps its Chrome too. Its crash handlers start a
// session of their own, and end once Chrome is gone. They are all found
// by its profile, but for a broker (profileProcesses()). A helper can start
// another as the first ones go, so they are looked for again.
function stopChrome(child, profile) {
  kill(child);
  for (let round = 0; round < 3; round++) {
    const left = profileProcesses(profile);
    if (!left.length) return;
    for (const pid of left) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Gone already.
      }
    }
    sleep(50);
  }
}

// Why Chrome stopped, from what it printed: its last FATAL line, else its last line
// that is noise about neither the machine nor the bus it was kept from.
function whyStopped(stderr, temp) {
  const lines = String(stderr)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const line = lines.filter((l) => /:FATAL:/.test(l)).pop() || lines.filter((l) => !/crashpad|:ERROR:dbus\//i.test(l)).pop() || "";
  const text = line.replace(/^\[[^\]]*\]\s*/, "");
  if (/Socket path too long/i.test(text))
    return `the temporary folder's path is too long for Chrome's socket (${temp}); set TMPDIR to a shorter folder`;
  if (/No usable sandbox/i.test(text))
    return (
      `Chrome could not start its sandbox here (${text.split(/(?<=!)\s|\.\s/)[0].slice(0, 160)}). ` +
      "Google Chrome's own package sets the sandbox up, and a container has to let it start, " +
      "as Docker does with --security-opt seccomp=unconfined"
    );
  return text;
}

const STARVED = "most often because the system ran out of memory: run again once more of it is free";
const BUSY = "most often because the machine is too busy: run again once it is less busy";

// ─── speaking to it ───────────────────────────────────────────────────────

// The largest message taken from Chrome's pipe. A picture of 60 million points is
// handed over in strips far below it, and a PDF comes in pieces (stream()).
const MESSAGE_MOST = 128 * 1024 * 1024;

// What reads Chrome's pipe: its messages each end with a zero byte, which is
// looked for in each piece as it comes, and each whole message is handed to
// `take`. The pieces are joined once, as a message is whole: joined to all that
// came before one by one, 48 MB took most of a minute. One of more than `most`
// bytes is not kept: once it has gone by, its first 64 bytes are handed to
// `tooLarge`, as an answer names the call it answers there ({"id":<n>,).
function pipeReader(take, tooLarge, most = MESSAGE_MOST) {
  let parts = [];
  let size = 0;
  // The start of a message too large to keep, while the rest of it goes by.
  let dropping = null;
  return (chunk) => {
    for (let at = 0; at < chunk.length; ) {
      const zero = chunk.indexOf(0, at);
      const piece = chunk.subarray(at, zero === -1 ? chunk.length : zero);
      at = zero === -1 ? chunk.length : zero + 1;
      if (dropping === null) {
        parts.push(piece);
        size += piece.length;
        if (size > most) {
          dropping = Buffer.concat(parts, Math.min(size, 64)).toString("latin1");
          parts = [];
          size = 0;
        }
      }
      if (zero === -1) continue;
      if (dropping !== null) tooLarge(dropping);
      else if (size) take(parts.length === 1 ? parts[0] : Buffer.concat(parts, size));
      dropping = null;
      parts = [];
      size = 0;
    }
  };
}

const switches = ({ profile, width, height }) => [
  "--headless=new",
  "--hide-scrollbars",
  "--mute-audio",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-extensions",
  "--disable-sync",
  "--disable-default-apps",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-domain-reliability",
  "--disable-breakpad",
  "--metrics-recording-only",
  // Chrome reads one value of this switch, the last, so every name the kit turns off
  // is in this one. DnsOverHttpsUpgrade keeps Chrome from turning to a DNS over HTTPS
  // server of the machine's resolver by itself, which it did past any proxy some 5 s
  // after its start. The Local State launch() writes turns it off too, and the rule
  // below holds where a Chrome policy outranks both.
  "--disable-features=Translate,MediaRouter,OptimizationHints,AutofillServerCommunication,DnsOverHttpsUpgrade",
  "--use-mock-keychain",
  "--password-store=basic",
  // The same colors and the same letters on every computer: sRGB, no hinting, and
  // none of the red and blue edges a desktop's own setting can give to letters.
  "--force-color-profile=srgb",
  "--font-render-hinting=none",
  "--disable-lcd-text",
  // Chrome's sandbox does not start as root; anyone else keeps it.
  ...(process.getuid && process.getuid() === 0 ? ["--no-sandbox"] : []),
  ...(process.platform === "linux" ? ["--disable-dev-shm-usage"] : []),
  // The rule fails every name and address the browser would reach, 127.0.0.1 too,
  // where a proxy that a Chrome policy names may listen. The proxy, a port that
  // refuses, is there for a Chrome that loses the rule to a later one, as Chrome reads
  // the last.
  "--host-resolver-rules=MAP * ^NOTFOUND",
  "--proxy-server=http://127.0.0.1:9",
  "--proxy-bypass-list=<-loopback>",
  // WebRTC sends UDP past a proxy unless it is held to one that carries UDP.
  "--webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--remote-debugging-pipe",
  `--user-data-dir=${profile}`,
  `--window-size=${width},${height}`,
  "about:blank",
];

// Writes into a new profile what Chrome reads as it starts, and returns the
// environment it starts with. The Local State comes first, as the sweep knows a
// profile by it. Downloads are refused once Chrome is up; should one be saved all
// the same, it goes into the profile, and so do crash reports, which on Linux are
// kept where Chrome's own config would be, and all goes with the profile.
function lay(profile, temp) {
  fs.writeFileSync(path.join(profile, STATE), JSON.stringify({ dns_over_https: { mode: "off" } }));
  fs.mkdirSync(path.join(profile, "Default"), { mode: 0o700 });
  fs.writeFileSync(
    path.join(profile, "Default", "Preferences"),
    JSON.stringify({ download: { default_directory: path.join(profile, "Downloads"), prompt_for_download: false } }),
  );
  const linux = process.platform === "linux";
  return browserEnv(
    { TMPDIR: temp, CHROME_CONFIG_HOME: path.join(profile, "config"), ...(linux ? offTheDesktop(profile) : {}) },
    linux ? [makeOpeners(path.join(profile, "openers"))] : [],
  );
}

// Starts the Chrome a run checked before any work (see chromeReady()),
// asking it first where it was not. A start the system refuses says what
// the system said, never its code alone.
//
//   version                      "Google Chrome 155.0.8059.84", the one that draws
//   openPage(html, options)      a page and the files beside it (see openPage())
//   close()                      ends it and removes its profile, and never throws
async function launch({ width = 1440, height = 900 } = {}) {
  let chrome;
  try {
    chrome = await chromeReady();
  } catch (err) {
    throw failed(err.message, { start: true });
  }
  const refused = (err) => failed(programs.startFailure(chrome.file, err, "Chrome").message, { start: true });
  clearOldProfiles();
  // A profile Chrome cannot have is a Chrome that cannot start. Its path is
  // whole, as Chrome starts in it.
  let made;
  try {
    made = makeTemp(tempFolder(), "easypresskit-chrome-");
  } catch (err) {
    throw failed(tempProblem() || `Chrome's profile could not be made in ${tempFolder()}: ${notMade(err)}`, { start: true });
  }
  // The folder of Chrome's socket, once Chrome is up: as it closes it removes
  // the profile's link to it first, so one killed right then leaves a folder
  // that nothing leads to.
  let socket = "";
  const remove = (dir) => {
    removeProfile(dir, socket, () => isOurs(dir));
    forgetTemp(dir);
  };
  const profile = trackFolder(made, remove);
  const drop = () => {
    untrackFolder(profile);
    try {
      remove(profile);
    } catch {
      // Left for the system's temp cleanup.
    }
  };
  const temp = chromeTemp(profile);
  let env;
  try {
    env = lay(profile, temp);
  } catch (err) {
    drop();
    throw failed(
      `Chrome's profile could not be made in ${tempFolder()}: ${err.message}; set ${TEMP_NAMES[0]} to a folder on another disk`,
      { start: true },
    );
  }
  // A helper process left running writes into the profile after it is
  // removed: each stop ends them all.
  let child;
  const stop = () => stopChrome(child, profile);
  try {
    child = track(
      spawn(chrome.file, switches({ profile, width, height }), { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"], cwd: profile, env }),
      stop,
    );
  } catch (err) {
    drop();
    throw refused(err);
  }
  // Settles when Chrome is gone, whether it exited or never started.
  const gone = new Promise((resolve) => {
    child.once("exit", resolve);
    child.once("error", resolve);
  });
  // With no file descriptor left for them Node makes no pipes, and says
  // why a moment later.
  if (!child.stdio || !child.stderr || !child.stdio[3] || !child.stdio[4]) {
    const err = await new Promise((resolve) => child.once("error", resolve));
    drop();
    throw refused(err);
  }
  let stderr = "";
  child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-8000)));
  const told = new Promise((resolve) => child.stderr.once("close", resolve));
  const pending = new Map();
  const listeners = new Set();
  let id = 0;
  let dead = null;
  // Fails with Chrome's own error once Chrome is gone, so that a wait for
  // something Chrome would have sent, as a page's load, ends with it: once
  // Chrome is gone nothing else is left to keep the process going, and it
  // would end in the middle of the run, its code 0, with nothing said.
  let fall = () => {};
  const lost = new Promise((resolve, reject) => (fall = reject));
  lost.catch(() => {});
  const end = (err) => {
    dead = err;
    for (const waiting of pending.values()) waiting.reject(dead);
    pending.clear();
    fall(dead);
  };
  // Whether Chrome has answered once: what stops it before that stops it
  // at the start.
  let answered = false;
  child.on("exit", async (code, signal) => {
    // What Chrome printed last can come in after it exits. The wait keeps
    // the process going, so the error is there for what waits on Chrome.
    let wait = null;
    await Promise.race([told, new Promise((resolve) => (wait = setTimeout(resolve, 500)))]);
    clearTimeout(wait);
    // Where this process was busy as the time ran out, what came in
    // meanwhile is read before an immediate, but not before a timer.
    await new Promise((resolve) => setImmediate(resolve));
    const why = whyStopped(stderr, temp);
    // SIGKILL is how the system stops a program when memory runs out, as
    // on a machine running many jobs, and such a program says nothing.
    end(
      failed(
        signal === "SIGKILL"
          ? `Chrome was stopped by SIGKILL, ${STARVED}`
          : `Chrome stopped (${signal ? `killed by ${signal}` : `exit ${code}`})${why ? `: ${why}` : ""}`,
        { start: !answered, signal },
      ),
    );
    // A program that a wrapper script left running beside Chrome holds the
    // other ends of its pipes, and the run's process waited for that program
    // to end before it did, the run over.
    for (const pipe of [child.stderr, child.stdio[3], child.stdio[4]]) pipe.destroy();
  });
  child.on("error", (err) => end(refused(err)));
  child.stdio[4].on(
    "data",
    pipeReader(
      (bytes) => {
        const message = JSON.parse(bytes.toString("utf8"));
        if (!message.id || !pending.has(message.id)) {
          for (const listener of [...listeners]) listener(message);
          return;
        }
        const waiting = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) waiting.reject(failed(`Chrome refused ${waiting.method}: ${message.error.message}`));
        else waiting.resolve(message.result || {});
      },
      (head) => {
        // An answer too large to take fails its call alone; anything else
        // that large is passed over.
        const answer = /^\{"id":(\d+)[,}]/.exec(head);
        const waiting = answer && pending.get(Number(answer[1]));
        if (!waiting) return;
        pending.delete(Number(answer[1]));
        waiting.reject(failed(`Chrome's answer to ${waiting.method} was larger than the ${MESSAGE_MOST / 1048576} MB easypresskit takes`));
      },
    ),
  );
  child.stdio[3].on("error", () => {});
  // A call with no answer in `wait` ms, 60 s unless the call says, is an
  // error, not a hang.
  const send = (method, params = {}, sessionId, wait = 60_000) =>
    new Promise((resolve, reject) => {
      if (dead) return reject(dead);
      const n = ++id;
      const timer = setTimeout(() => {
        if (pending.delete(n)) reject(failed(`Chrome did not answer ${method} within ${wait / 1000} s, ${BUSY}`, { start: !answered }));
      }, wait);
      timer.unref();
      pending.set(n, { method, resolve: (v) => (clearTimeout(timer), resolve(v)), reject: (e) => (clearTimeout(timer), reject(e)) });
      child.stdio[3].write(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
    });
  let version;
  try {
    const { product } = await send("Browser.getVersion");
    answered = true;
    const [, number] = /\/([\d.]+)/.exec(product || "") || [];
    const old = tooOld(chrome.file, number);
    if (old) throw failed(old, { start: true });
    version = `${chrome.name} ${number || "of no version it gave"}`;
    // For the whole browser and before any page is there: Chrome would save what a page
    // makes it download into the user's own folder. One that does not take this is not
    // used.
    await send("Browser.setDownloadBehavior", { behavior: "deny" });
    socket = socketFolder(profile);
  } catch (err) {
    stop();
    await gone;
    drop();
    throw err;
  }
  const browser = { send, lost, listen: (fn) => (listeners.add(fn), () => listeners.delete(fn)) };
  return {
    version,
    openPage: (html, options) => openPage(browser, html, options),
    // Asks Chrome to quit, so it clears its own temp files, and kills it
    // when it does not within two seconds. The profile goes after.
    async close() {
      if (!dead) send("Browser.close").catch(() => {});
      const timer = setTimeout(stop, 2000);
      await gone;
      clearTimeout(timer);
      // A helper process still going would write into the profile.
      stop();
      drop();
    },
  };
}

// ─── a page ───────────────────────────────────────────────────────────────

// The address a page has: its own, and one that leads nowhere.
const PAGE = "https://easypresskit.invalid/";
// Chrome takes a DevTools message of up to 100 MB and answers nothing more
// past that, so a file for a page is held to what base64 leaves room for.
const HANDED_MOST = 64 * 1024 * 1024;
// A film of more comes in parts of this many bytes, as its player asks for them.
const PART = 32 * 1024 * 1024;

// The name a page has for the file at an address, or null for an address that is
// none of its own.
function nameOf(url) {
  if (!url.startsWith(PAGE)) return null;
  try {
    return decodeURIComponent(new URL(url).pathname.slice(1));
  } catch {
    return null;
  }
}

// What is handed over of a file: all of it, or the part a player asked for, `range` being
// the header it asked with, ["Range", "bytes=0-"]. A part is never longer than PART, and
// the player asks again from where it ended.
function partOf(file, range) {
  const size = file.read ? file.size : file.bytes.length;
  const asked = range && /^bytes=(\d+)-(\d*)$/.exec(range[1]);
  if (!asked && size > HANDED_MOST) {
    throw new Error(`it holds ${Math.ceil(size / 1048576)} MB, more than the ${HANDED_MOST / 1048576} MB one message takes`);
  }
  const given = (from, to) => (file.read ? file.read(from, to) : file.bytes.subarray(from, to));
  if (!asked) return { code: 200, headers: file.read ? { "Accept-Ranges": "bytes" } : {}, bytes: given(0, size) };
  const from = Number(asked[1]);
  if (from >= size) return { code: 416, headers: { "Content-Range": `bytes */${size}` }, bytes: Buffer.alloc(0) };
  const to = Math.min(size, from + PART, asked[2] ? Number(asked[2]) + 1 : size);
  const headers = { "Accept-Ranges": "bytes", "Content-Range": `bytes ${from}-${to - 1}/${size}` };
  return { code: 206, headers, bytes: given(from, to) };
}

// How long a page's own loading may take, and a script in it unless the call says.
const LOAD = 60_000;
const SCRIPT = 60_000;
const PRINT = 120_000;

// Opens a page of the given size from its HTML, and gives it once it, the fonts its
// words use and its pictures are there. `files` are those beside it, by the names the
// page has for them, each { bytes, mime }, or { size, read, mime } for one that is read
// a part at a time, as a film is: read(from, to) gives its bytes, `to` not among them.
// The type is as the caller says, as Chrome draws no .svg that comes as anything else. The page and its files go to Chrome over
// the pipe and none is opened from the disk, so a page is always the one the run
// made. Chrome lets a page at such an address open no file of the machine's, and any
// other address the page asks for fails here.
//
//   evaluate(expression, timeout)   its value as JSON, a promise awaited
//   call(method, params, timeout)   one message of the DevTools protocol to this page
//   stream(handle, each)            what printToPDF gives as a stream, in pieces
//   give(name, file)                another file beside it, for what loads it after
//   resize({ width, height, scale, mobile })   another window, `scale` pixels to a point
//   media({ media, dark })          "print" or "screen", and whether the reader's
//                                   computer is set to dark
//   shot({ x, y, width, height, scale, format, quality })   that part of the page, also
//                                   below the window, as the bytes of a picture
//   print()                         the page as a PDF, its sides as its own CSS says
//   close()                         the page goes, and never throws
//
// Each fails at once where the page's process ends, as the system ends one when
// memory runs out: such a page answers no call again.
async function openPage(browser, html, { width, height, files = {} }) {
  const beside = new Map(Object.entries(files));
  // A window of its own: in a tab that is not in front a page gets no frame to draw,
  // and waits for one without end.
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", newWindow: true });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  let fail = () => {};
  const broken = new Promise((resolve, reject) => (fail = reject));
  broken.catch(() => {});
  const call = (method, params, timeout) => Promise.race([browser.send(method, params, sessionId, timeout), broken]);
  let loaded = () => {};
  const loading = new Promise((resolve) => (loaded = resolve));

  function hand({ requestId, request }) {
    const name = nameOf(request.url);
    const file =
      name === "" ? { bytes: Buffer.from(html), mime: "text/html; charset=utf-8" } : name === null ? null : beside.get(name) || null;
    const refuse = () => call("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }).catch(() => {});
    if (!file) return refuse();
    let part;
    try {
      part = partOf(
        file,
        Object.entries(request.headers).find(([header]) => /^range$/i.test(header)),
      );
    } catch (err) {
      refuse();
      return fail(failed(`${name || "a page"} could not be handed to Chrome: ${err.message}`));
    }
    const headers = { "Content-Type": file.mime, "Cache-Control": "no-store", ...part.headers };
    const responseHeaders = Object.entries(headers).map(([header, value]) => ({ name: header, value }));
    const answer = { requestId, responseCode: part.code, responseHeaders, body: part.bytes.toString("base64") };
    return call("Fetch.fulfillRequest", answer).catch(refuse);
  }

  const leave = browser.listen((message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === "Fetch.requestPaused") hand(message.params);
    else if (message.method === "Page.loadEventFired") loaded(true);
    else if (message.method === "Inspector.targetCrashed") fail(failed(`Chrome's page crashed, ${STARVED}`));
  });

  // Runs an expression in the page: for `timeout` ms, which Chrome holds a script to
  // that does not end, saying no more than "Internal error" then, and a moment more
  // for Chrome's answer.
  async function evaluate(expression, timeout = SCRIPT) {
    const began = Date.now();
    let r;
    try {
      r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, timeout }, timeout + 10_000);
    } catch (err) {
      throw /Internal error/.test(err.message) && Date.now() - began >= timeout
        ? failed(`the page's script did not finish within ${timeout / 1000} s, ${BUSY}`)
        : err;
    }
    if (r.exceptionDetails) {
      const { exception, text } = r.exceptionDetails;
      throw failed(
        `the page failed: ${String((exception && exception.description) || text || "error")
          .split("\n")[0]
          .slice(0, 300)}`,
      );
    }
    return r.result ? r.result.value : undefined;
  }

  // Chrome keeps a PDF in its temporary folder until it is read, and says no more than
  // "Read failed" of one the disk had no room for.
  const unread = (err) => {
    throw /Read failed/.test(err.message)
      ? failed(
          `Chrome could not keep the PDF it made in ${tempFolder()}, most often because no space is left on that disk: ` +
            `make room there, or set ${TEMP_NAMES[0]} to a folder on another disk`,
        )
      : err;
  };

  // Pieces of 1 MB, each handed on before the next is asked for, so that neither an
  // answer nor what is held grows with the file.
  async function stream(handle, each) {
    for (;;) {
      const { data, base64Encoded, eof } = await call("IO.read", { handle, size: 1 << 20 }).catch(unread);
      if (data) await each(Buffer.from(data, base64Encoded ? "base64" : "utf8"));
      if (eof) break;
    }
    await call("IO.close", { handle });
  }

  const resize = ({ width: wide, height: high, scale = 1, mobile = false }) =>
    call("Emulation.setDeviceMetricsOverride", { width: wide, height: high, deviceScaleFactor: scale, mobile });

  const media = ({ media: kind = "screen", dark = false } = {}) =>
    call("Emulation.setEmulatedMedia", { media: kind, features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });

  async function shot({ x = 0, y = 0, width: wide, height: high, scale = 1, format = "png", quality }) {
    const clip = { x, y, width: wide, height: high, scale };
    const asked = { format, clip, captureBeyondViewport: true, optimizeForSpeed: format === "png", ...(quality ? { quality } : {}) };
    return Buffer.from((await call("Page.captureScreenshot", asked)).data, "base64");
  }

  async function print() {
    const asked = { printBackground: true, preferCSSPageSize: true, generateTaggedPDF: true, transferMode: "ReturnAsStream" };
    const { stream: handle } = await call("Page.printToPDF", asked, PRINT);
    const pieces = [];
    await stream(handle, (piece) => void pieces.push(piece));
    return Buffer.concat(pieces);
  }

  async function close() {
    leave();
    beside.clear();
    await browser.send("Target.closeTarget", { targetId }).catch(() => {});
  }

  let timer = null;
  try {
    await call("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await call("Page.enable");
    await call("Runtime.enable");
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    // The timer keeps the process going while it waits.
    timer = setTimeout(() => loaded(false), LOAD);
    const { errorText } = await call("Page.navigate", { url: PAGE });
    if (errorText) throw failed(`a page did not load (${errorText})`);
    if (!(await Promise.race([loading, browser.lost, broken]))) throw failed(`a page did not load within ${LOAD / 1000} s, ${BUSY}`);
    // A picture that does not come is found by the look at the page, which asks each. One that
    // waits for a reader to come near it is fetched now, as decode() would wait for it without end.
    await evaluate(
      "for (const image of document.images) image.loading = 'eager';" +
        "Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))])" +
        ".then(() => document.fonts.ready).then(() => true)",
    );
  } catch (err) {
    await close();
    throw err;
  } finally {
    clearTimeout(timer);
  }
  return { evaluate, call, stream, give: (name, file) => void beside.set(name, file), resize, media, shot, print, close };
}

// ─── one Chrome for a whole run ───────────────────────────────────────────

// The Chrome of a run, which can be ended and started anew under what holds it: a
// drawing that does not end within its time holds the process it is drawn in, and only
// the end of that Chrome frees it.
//
//   openPage(html, options)   as launch()'s
//   again()                   ends it, with every page in it, and starts another
//   close()                   ends it, and never throws
//   version                   as launch()'s
async function studio(options) {
  let browser = await launch(options);
  return {
    get version() {
      return browser.version;
    },
    openPage: (html, given) => browser.openPage(html, given),
    async again() {
      await browser.close();
      browser = await launch(options);
    },
    close: () => browser.close(),
  };
}

module.exports = {
  OLDEST, OPENERS, HANDED_MOST, PART, PAGE, partOf, findChrome, chromeReady, launch, studio, pipeReader, whyStopped, chromeTemp,
  socketFolder, removeProfile, clearOldProfiles,
};
