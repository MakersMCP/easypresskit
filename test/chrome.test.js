"use strict";

// How Chrome is started: with which switches and environment, in which folders,
// and what a start that fails says. A stand-in, a shell script, writes down what it
// is given; what the real one does with it is in chrome-page.test.js. The tests of
// the folders are easycaptionkit's, taken over with lib/chrome.js.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawn, spawnSync } = require("node:child_process");
const { dir, LIB, WITHOUT_CHROME } = require("./helpers");
const { CHROME_JS, skip, sq, standIn, within, started, holds } = require("./chrome-helpers");
const linux = { skip: process.platform !== "linux" && "Linux alone finds these by PATH and by its variables" };

test(
  "Chrome is started offline in three ways, with no page let read files, with the colors and the letters of every computer, and with no port",
  { skip },
  async () => {
    const { args } = await started("switches");
    const values = (name) => args.filter((a) => a === name || a.startsWith(`${name}=`));
    // Chrome reads one value of a switch, the last: a second one would leave the first out.
    assert.deepEqual(values("--disable-features"), [
      "--disable-features=Translate,MediaRouter,OptimizationHints,AutofillServerCommunication,DnsOverHttpsUpgrade",
    ]);
    assert.deepEqual(values("--host-resolver-rules"), ["--host-resolver-rules=MAP * ^NOTFOUND"]);
    assert.deepEqual(
      [...values("--proxy-server"), ...values("--proxy-bypass-list")],
      ["--proxy-server=http://127.0.0.1:9", "--proxy-bypass-list=<-loopback>"],
    );
    assert.deepEqual(values("--webrtc-ip-handling-policy"), ["--webrtc-ip-handling-policy=disable_non_proxied_udp"]);
    for (const one of [
      "--headless=new",
      "--remote-debugging-pipe",
      "--disable-lcd-text",
      "--font-render-hinting=none",
      "--force-color-profile=srgb",
    ])
      assert.ok(args.includes(one), one);
    assert.deepEqual(
      args.filter(
        (a) =>
          a.startsWith("--allow") || a.includes("file-access") || a === "--disable-web-security" || a.startsWith("--remote-debugging-port"),
      ),
      [],
    );
    assert.equal(args.includes("--no-sandbox"), Boolean(process.getuid && process.getuid() === 0));
  },
);

test("the profile Chrome finds turns its DNS over HTTPS off and names a folder in itself for downloads", { skip }, async () => {
  const { args, profile } = await started("profile");
  const given = args.find((a) => a.startsWith("--user-data-dir=")).slice("--user-data-dir=".length);
  assert.equal(fs.readFileSync(path.join(profile, "Local State"), "utf8"), '{"dns_over_https":{"mode":"off"}}');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(profile, "Default", "Preferences"), "utf8")), {
    download: { default_directory: path.join(given, "Downloads"), prompt_for_download: false },
  });
});

test(
  "Chrome has no program to hand an address to, no session bus and no display: each name it looks for first is a link to itself, and the sockets are never made",
  linux,
  async () => {
    const { env, args, profile } = await within(
      { DISPLAY: ":7", WAYLAND_SOCKET: "9", WAYLAND_DISPLAY: "wayland-0", DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1/bus" },
      () => started("cut off, = and é"),
    );
    const given = args.find((a) => a.startsWith("--user-data-dir=")).slice("--user-data-dir=".length);
    assert.equal(env.get("PATH").split(":")[0], path.join(given, "openers"));
    const names = fs.readdirSync(path.join(profile, "openers"));
    assert.deepEqual(names.sort(), [...require(CHROME_JS).OPENERS].sort());
    for (const name of names) assert.equal(fs.readlinkSync(path.join(profile, "openers", name)), path.join(given, "openers", name));
    assert.deepEqual(
      [env.has("DISPLAY"), env.has("WAYLAND_SOCKET"), env.get("WAYLAND_DISPLAY")],
      [false, false, path.join(given, "no-display")],
    );
    // Written as a bus address has it, so that no comma in the path begins another part of it.
    const escaped = [...Buffer.from(given)]
      .map((byte) =>
        /[-0-9A-Za-z_/.*]/.test(String.fromCharCode(byte)) ? String.fromCharCode(byte) : `%${byte.toString(16).padStart(2, "0")}`,
      )
      .join("");
    assert.equal(env.get("DBUS_SESSION_BUS_ADDRESS"), `unix:path=${escaped}/no-bus`);
    for (const name of ["no-bus", "no-display"]) assert.equal(fs.existsSync(path.join(profile, name)), false);
    assert.ok(env.get("CHROME_CONFIG_HOME").startsWith(`${given}/`));
  },
);

test("a link to itself ends the search of PATH for its name, and the program behind it is not started", linux, () => {
  const at = path.join(dir, "search");
  const [first, second] = ["first", "second"].map((name) => path.join(at, name));
  for (const folder of [first, second]) fs.mkdirSync(folder, { recursive: true });
  fs.symlinkSync(path.join(first, "xdg-open"), path.join(first, "xdg-open"));
  fs.writeFileSync(path.join(second, "xdg-open"), "#!/bin/sh\necho started\n", { mode: 0o755 });
  const r = spawnSync("xdg-open", [], { encoding: "utf8", env: { PATH: `${first}:${second}` } });
  assert.deepEqual([r.error && r.error.code, r.stdout || ""], ["ELOOP", ""]);
});

test("a temporary folder with a colon in its path is refused before any work, as PATH ends a folder there", linux, async () => {
  const { chromeReady } = require(CHROME_JS);
  const { folder, chrome } = standIn("colon");
  const tmp = path.join(folder, "a:b");
  fs.mkdirSync(tmp);
  await within({ TMPDIR: tmp, CHROME_PATH: chrome }, () =>
    assert.rejects(chromeReady(), {
      message: `easypresskit cannot start Chrome from the temporary folder ${tmp}, as PATH reads the ":" in it as the end of a folder: set TMPDIR to a folder whose path has no ":"`,
    }),
  );
});

test("a profile that cannot be written, as on a full disk, starts no Chrome and goes, and the start fails with why", { skip }, () => {
  const { folder, chrome, tmp } = standIn("unwritten");
  // With no file allowed past 0 bytes (ulimit -f 0), which Node meets as EFBIG, the profile, a folder, is made, and its
  // Local State cannot be written.
  const script = `require(${JSON.stringify(CHROME_JS)}).launch().then(() => console.log(JSON.stringify({ started: true })), (err) => console.log(JSON.stringify({ message: err.message, chrome: err.chrome, start: err.start })));`;
  const r = spawnSync("/bin/sh", ["-c", 'ulimit -f 0 && exec "$@"', "sh", process.execPath, "-e", script], {
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, TMPDIR: tmp, CHROME_PATH: chrome },
  });
  assert.equal(r.status, 0, r.stderr);
  const said = JSON.parse(r.stdout);
  assert.ok(
    said.message.startsWith(`Chrome's profile could not be made in ${tmp}: EFBIG: `) &&
      said.message.endsWith("; set TMPDIR to a folder on another disk"),
    said.message,
  );
  assert.deepEqual({ chrome: said.chrome, start: said.start }, { chrome: true, start: true });
  assert.equal(fs.existsSync(path.join(folder, "args")), false, "the stand-in was started to draw");
  assert.deepEqual(fs.readdirSync(tmp), [], "the profile stayed");
});

test("the Chrome that answered is asked once, and what it calls itself goes before the browser's own number", { skip }, async () => {
  const { chromeReady } = require(CHROME_JS);
  const { folder, chrome, tmp } = standIn("asked-once");
  const asked = path.join(folder, "asked");
  fs.writeFileSync(chrome, `#!/bin/sh\necho x >> ${sq(asked)}\necho 'Brave Browser 143.1.85.99 unknown'\n`, { mode: 0o755 });
  await within({ TMPDIR: tmp, CHROME_PATH: chrome }, async () => {
    for (let n = 0; n < 2; n++) assert.deepEqual([(await chromeReady()).name, (await chromeReady()).file], ["Brave Browser", chrome]);
  });
  assert.equal(fs.readFileSync(asked, "utf8"), "x\n");
  assert.deepEqual(fs.readdirSync(tmp), []);
});

test(
  "a Chrome older than the kit is made for is refused by its version before any work, where it tells it as Chrome's own, and one that is new enough is taken",
  { skip },
  async () => {
    const { chromeReady, OLDEST } = require(CHROME_JS);
    assert.equal(OLDEST, 133);
    const { chrome, tmp } = standIn("versions");
    const says = (line) => {
      fs.writeFileSync(chrome, `#!/bin/sh\necho ${sq(line)}\n`, { mode: 0o755 });
      return within({ TMPDIR: tmp, CHROME_PATH: chrome }, () => chromeReady());
    };
    const message = (number) =>
      `easypresskit needs Chrome 133 or later, the oldest it is made for, and the one at ${chrome} is ${number}. Update it, or set CHROME_PATH to a newer one.`;
    for (const line of [
      "Google Chrome 132.0.6834.110 ",
      "Chromium 99.0.4844.51 snap",
      "Brave Browser 132.1.74.48",
      "Microsoft Edge 121.0.2277.83",
      "Google Chrome for Testing 131.0.1.2",
    ]) {
      await assert.rejects(says(line), { message: message(/[\d.]+/.exec(line)[0]), unusable: true }, line);
    }
    // One that was refused is asked again, as it can have been updated meanwhile.
    assert.equal((await says("Google Chrome 133.0.6943.53")).name, "Google Chrome");
    await within({ PATH: `${process.env.PATH}:/nowhere` }, async () => assert.equal((await says("Chromium 1330.0.1.2")).name, "Chromium"));
    // A browser with numbers of its own, whose Chrome is not told here, is asked once it is started.
    await within({ PATH: `${process.env.PATH}:/nowhere-either` }, async () =>
      assert.equal((await says("Vivaldi 7.1.3570.39 stable")).name, "Vivaldi"),
    );
  },
);

test(
  "a browser that does not tell the version of its Chrome before it starts is refused once it has, and ends with its profile",
  { skip },
  async () => {
    const { launch } = require(CHROME_JS);
    const { folder, chrome, tmp } = standIn("own-numbers");
    // Answers the pipe as Chrome does, with the product its file names.
    fs.writeFileSync(
      path.join(folder, "answers.js"),
      `
const fs = require("node:fs");
const product = fs.readFileSync(${JSON.stringify(path.join(folder, "product"))}, "utf8");
const out = fs.createWriteStream(null, { fd: 4 });
let text = "";
fs.createReadStream(null, { fd: 3 }).on("data", (piece) => {
  const messages = (text += piece).split("\0");
  text = messages.pop();
  for (const { id, method } of messages.map((each) => JSON.parse(each))) {
    out.write(JSON.stringify({ id, result: method === "Browser.getVersion" ? { product } : {} }) + "\0");
    if (method === "Browser.close") process.exit(0);
  }
});
`,
    );
    fs.writeFileSync(
      chrome,
      `#!/bin/sh\n[ "$1" = --version ] && { echo 'Vivaldi 7.1.3570.39 stable'; exit 0; }\nexec ${sq(process.execPath)} ${sq(path.join(folder, "answers.js"))}\n`,
      { mode: 0o755 },
    );
    const start = (product) => {
      fs.writeFileSync(path.join(folder, "product"), product);
      return within({ TMPDIR: tmp, CHROME_PATH: chrome }, () => launch());
    };
    // One that is taken all the same ends here, so that the test does.
    await assert.rejects(
      start("Chrome/132.0.6834.110").then((browser) => browser.close()),
      {
        chrome: true,
        start: true,
        message: `easypresskit needs Chrome 133 or later, the oldest it is made for, and the one at ${chrome} is 132.0.6834.110. Update it, or set CHROME_PATH to a newer one.`,
      },
    );
    assert.deepEqual(fs.readdirSync(tmp), []);
    const browser = await start("Chrome/133.0.6943.53");
    assert.equal(browser.version, "Vivaldi 133.0.6943.53");
    await browser.close();
    assert.deepEqual(fs.readdirSync(tmp), []);
  },
);

test("what is said of a Chrome that stopped is its FATAL line or its last one, past the noise about the bus it is kept from, and a sandbox that cannot start comes with what to do", () => {
  const { whyStopped } = require(CHROME_JS);
  const noise = "[1:2:0101/1.1:ERROR:dbus/bus.cc:405] Failed to connect to the bus: No such file\n[1:1:x:ERROR:crashpad/x.cc(1)] y\n";
  assert.equal(whyStopped(`[9:9:0101/1.1:ERROR:base/x.cc:1] The reason\n${noise}`, "/t"), "The reason");
  assert.equal(whyStopped(noise, "/t"), "");
  assert.equal(
    whyStopped("[1:1:0101/1.1:FATAL:content/z.cc:126] No usable sandbox! If you are running on Ubuntu 23.10+, see https://x\nmore", "/t"),
    "Chrome could not start its sandbox here (No usable sandbox!). Google Chrome's own package sets the sandbox up, and a container has to let it start, as Docker does with --security-opt seccomp=unconfined",
  );
  assert.match(
    whyStopped("[1:1:FATAL:x.cc] Socket path too long: /a", "/t"),
    /^the temporary folder's path is too long for Chrome's socket \(\/t\)/,
  );
});

test("a run stopped as Chrome is asked its version leaves no folder of the asking in the temporary folder", { skip }, async () => {
  await Promise.all(
    ["SIGINT", "SIGTERM", "SIGHUP"].map(async (signal) => {
      const { folder, chrome, tmp } = standIn(`stopped-asking-${signal}`);
      const asked = path.join(folder, "asked");
      fs.writeFileSync(chrome, `#!/bin/sh\necho asked > ${sq(asked)}\nexec sleep 60\n`, { mode: 0o755 });
      const script = `require(${JSON.stringify(path.join(LIB, "folder"))}).stopOnSignals(); require(${JSON.stringify(CHROME_JS)}).chromeReady();`;
      const child = spawn(process.execPath, ["-e", script], { env: { ...process.env, TMPDIR: tmp, CHROME_PATH: chrome }, stdio: "ignore" });
      const ended = new Promise((resolve) => child.once("exit", (code, by) => resolve(by)));
      for (let waited = 0; waited < 30_000 && !fs.existsSync(asked); waited += 50) await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(fs.readdirSync(tmp).length, 1, "Chrome is asked in a folder of its own");
      child.kill(signal);
      assert.equal(await ended, signal);
      assert.deepEqual(fs.readdirSync(tmp), [], signal);
    }),
  );
});

test("where no job says that it has no browser, a test that starts one is not counted as skipped", () => {
  const said = (env) =>
    JSON.parse(
      spawnSync(process.execPath, ["-p", `JSON.stringify(require(${JSON.stringify(path.join(__dirname, "helpers.js"))}).WITHOUT_CHROME)`], {
        encoding: "utf8",
        env: { ...process.env, EASYPRESSKIT_TESTS_WITHOUT_CHROME: env },
      }).stdout,
    );
  assert.deepEqual([said(""), said(" "), said("no Chrome on this job")], [false, false, "no Chrome on this job"]);
});

// In CI a browser has to be there, or every test that starts one would be skipped and
// the job pass.
test("a Chrome is found, but where the job says that it has none", { skip: !process.env.CI && "asked in CI alone" }, () => {
  assert.equal(Boolean(require(CHROME_JS).findChrome()), !WITHOUT_CHROME);
});

// Chrome makes a socket in its temporary folder, whose path takes 107 bytes
// on Linux, and starts in its profile, not in the folder the run was started
// in, from which a relative TMPDIR, TMP or TEMP names one.
test(
  "Chrome on Linux is told its profile as its temporary folder where its socket has room there, else the run's temporary folder, else the folder it starts in, and elsewhere the run's, or a short one",
  { skip },
  () => {
    const { chromeTemp } = require(CHROME_JS);
    const { statSync } = fs;
    const saved = process.env.TMPDIR;
    const told = (tmp, profile, platform = "linux") => {
      process.env.TMPDIR = tmp;
      return chromeTemp(profile, { platform });
    };
    const of = (bytes) => `/${"é".repeat(Math.floor((bytes - 1) / 2))}${(bytes - 1) % 2 ? "x" : ""}`;
    try {
      for (const bytes of [54, 55]) assert.equal(Buffer.byteLength(of(bytes)), bytes);
      assert.equal(told("/t", of(54)), of(54));
      assert.equal(told("/t", of(55)), "/t");
      assert.equal(told(of(54), of(83)), of(54));
      assert.equal(told(of(55), of(84)), ".");
      assert.equal(told(`/${"x".repeat(59)}`, "/unread", "darwin"), `/${"x".repeat(59)}`);
      assert.equal(told(`/${"x".repeat(60)}`, "/unread", "darwin"), "/tmp");
      // Never one where others may give the folder it makes there another name: "/t", as one others may write in.
      fs.statSync = (at, ...rest) => (at === "/t" ? { uid: process.getuid(), mode: 0o40777 } : statSync(at, ...rest));
      assert.equal(told("/t", of(54)), of(54));
      assert.equal(told("/t", of(55)), ".");
      assert.equal(told("/t", "/unread", "darwin"), "/tmp");
    } finally {
      fs.statSync = statSync;
      if (saved === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = saved;
    }
  },
);

test(
  "a relative TMPDIR, TMP or TEMP reaches Chrome as a whole path, as it is asked its version and as it starts, and its profile is one folder, by its whole path, in which it starts",
  { skip },
  () => {
    const { folder, chrome } = standIn("relative-temp");
    // The stand-in writes down what it is told, in the folder of its files.
    fs.writeFileSync(
      chrome,
      `#!/bin/sh\nname=drew\n[ "$1" = --version ] && name=asked\nprintf '%s\\n' "$TMPDIR" "$TMP" "$TEMP" "$(pwd -P)" "$@" > ${sq(folder)}/$name\n[ "$1" = --version ] && echo 'Chromium 140.0.0.0'\nexit 1\n`.replace(
        "exit 1",
        '[ "$1" = --version ]',
      ),
      { mode: 0o755 },
    );
    const start = path.join(folder, "start", "in");
    fs.mkdirSync(start, { recursive: true });
    fs.mkdirSync(path.join(folder, "start", "tmp"), { mode: 0o755 });
    const script = `require(${JSON.stringify(CHROME_JS)}).launch({ width: 320, height: 240 }).then(() => console.log("started"), (err) => console.log(err.message));`;
    const r = spawnSync(process.execPath, ["-e", script], {
      cwd: start,
      encoding: "utf8",
      timeout: 60_000,
      env: { ...process.env, TMPDIR: "../tmp", TMP: "./of its own", TEMP: folder, CHROME_PATH: chrome },
    });
    assert.equal(r.stdout, "Chrome stopped (exit 1)\n", r.stderr);
    const real = fs.realpathSync(folder);
    const tmp = path.join(folder, "start", "tmp");
    const told = (name) => fs.readFileSync(path.join(folder, name), "utf8").split("\n");
    const [askedTemp, ...asked] = told("asked");
    assert.equal(askedTemp, tmp);
    assert.deepEqual(asked.slice(0, 2), [path.join(start, "of its own"), folder]);
    assert.ok(path.basename(asked[2]).startsWith("easypresskit-ask-"), asked[2]);
    const drew = told("drew");
    const profile = drew.find((line) => line.startsWith("--user-data-dir=")).slice("--user-data-dir=".length);
    assert.equal(path.dirname(profile), tmp);
    assert.equal(drew[3], path.join(real, path.relative(folder, profile)));
    assert.deepEqual(drew.slice(1, 3), [path.join(start, "of its own"), folder]);
    // Its temporary folder, by the rule above, is a whole path or the one it starts in.
    assert.ok([profile, tmp, "."].includes(drew[0]), drew[0]);
    assert.deepEqual(fs.readdirSync(tmp), []);
    assert.deepEqual(fs.readdirSync(start), []);
  },
);

test(
  "in a temporary folder where others may give what is there another name, Chrome is asked its version and starts in a folder inside the one made there, and what has that one's name by its end stays",
  { skip },
  async () => {
    const { chrome, folder, tmp } = standIn("shared-temp");
    // As it is asked and as it is started to draw, it notes the folder it is in, and with "away" there gives the one in the
    // temporary folder on the way to it another name, and puts a folder with a letter at its own.
    const script = (name) => [
      `at=$(pwd -P); echo "$at" >> ${sq(path.join(folder, "in"))}`,
      `if [ -e ${sq(path.join(folder, "away"))} ]; then rest=\${at#"$(cd ${sq(tmp)} && pwd -P)"/}; mv ${sq(tmp)}/"\${rest%%/*}" ${sq(path.join(folder, "aside"))}.${name}; mkdir -p "$at"; echo mine > "$at/letter.txt"; fi`,
    ];
    fs.writeFileSync(
      chrome,
      [
        "#!/bin/sh",
        '[ "$1" = --version ] && {',
        ...script("asked"),
        "echo 'Chromium 140.0.0.0, a stand-in'; exit 0; }",
        ...script("drew"),
        "exit 1",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    const start = () => {
      fs.rmSync(path.join(folder, "in"), { force: true });
      const r = spawnSync(
        process.execPath,
        [
          "-e",
          `require(${JSON.stringify(CHROME_JS)}).launch({ width: 320, height: 240 }).then(() => console.log("started"), (err) => console.log(err.message));`,
        ],
        { encoding: "utf8", timeout: 60_000, env: { ...process.env, TMPDIR: tmp, CHROME_PATH: chrome } },
      );
      assert.equal(r.stdout, "Chrome stopped (exit 1)\n", r.stderr);
      return fs
        .readFileSync(path.join(folder, "in"), "utf8")
        .trim()
        .split("\n")
        .map((at) =>
          path
            .relative(fs.realpathSync(tmp), at)
            .replace(/-\w{6}(?=\/|$)/, "")
            .replace(/\/[0-9a-f]{16}$/, "/<16 digits>"),
        );
    };
    for (const [mode, inner] of [
      [0o1777, ""],
      [0o755, ""],
      [0o777, "/<16 digits>"],
      [0o775, "/<16 digits>"],
    ]) {
      fs.chmodSync(tmp, mode);
      assert.deepEqual(start(), [`easypresskit-ask${inner}`, `easypresskit-chrome${inner}`], mode.toString(8));
      assert.deepEqual(fs.readdirSync(tmp), [], mode.toString(8));
    }
    fs.writeFileSync(path.join(folder, "away"), "");
    start();
    assert.equal(holds(tmp).filter((name) => name.endsWith("letter.txt")).length, 2, holds(tmp).join("\n"));
    fs.rmSync(tmp, { recursive: true });
    // Nor does a run go into a folder that came to the name before it had one of its own there.
    fs.mkdirSync(tmp);
    fs.chmodSync(tmp, 0o777);
    const { mkdirSync } = fs;
    const { TMPDIR, CHROME_PATH } = process.env;
    Object.assign(process.env, { TMPDIR: tmp, CHROME_PATH: chrome });
    fs.unlinkSync(path.join(folder, "away"));
    try {
      const { chromeReady, launch } = require(CHROME_JS);
      await chromeReady();
      let outer = "";
      fs.mkdirSync = (at, ...rest) => {
        const made = mkdirSync(at, ...rest);
        if (path.dirname(path.dirname(at)) === tmp) {
          outer = path.dirname(at);
          fs.renameSync(outer, path.join(folder, "aside.made"));
          mkdirSync(outer);
        }
        return made;
      };
      await assert.rejects(
        launch(),
        (err) =>
          err.message ===
          `Chrome's profile could not be made in ${tmp}: another folder came in the place of ${outer} as it was made, in a temp folder where others may do that; set TMPDIR to a folder only you may write in`,
      );
    } finally {
      fs.mkdirSync = mkdirSync;
      for (const [key, value] of Object.entries({ TMPDIR, CHROME_PATH })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  },
);

// A disk that gives every folder the same mode, as an NTFS one on Linux, gives
// the profile it too, though mkdtemp asks for 700. Chrome ends as it starts
// where the folder it makes for its socket has another.
test(
  "Chrome is told a short temporary folder on another disk where its profile's has given it a mode of its own, and the profile where it has the one asked for",
  { skip },
  () => {
    const { chromeTemp } = require(CHROME_JS);
    const profile = fs.mkdtempSync(path.join(dir, "mode-"));
    const saved = process.env.TMPDIR;
    const disk = fs.statSync(profile).dev;
    const other = ["/tmp", "/var/tmp"].find((dir) => {
      try {
        fs.accessSync(dir, fs.constants.W_OK);
        return fs.statSync(dir).dev !== disk;
      } catch {
        return false;
      }
    });
    process.env.TMPDIR = dir;
    try {
      const fits = Buffer.byteLength(profile) <= 54;
      if (fits) assert.equal(chromeTemp(profile, { platform: "linux" }), profile);
      for (const mode of [0o777, 0o755, 0o770]) {
        fs.chmodSync(profile, mode);
        for (const platform of ["linux", "darwin"])
          assert.equal(chromeTemp(profile, { platform }), other || dir, `${mode.toString(8)} ${platform}`);
      }
      fs.chmodSync(profile, 0o700);
      assert.notEqual(chromeTemp(profile, { platform: "linux" }), other || "/tmp");
    } finally {
      if (saved === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = saved;
    }
  },
);
