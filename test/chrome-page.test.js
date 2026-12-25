"use strict";

// Pages in the real Chrome: they get the files the run gives them and nothing else,
// each wait on them ends, a long answer comes in pieces, and nothing stays behind.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { dir, WITHOUT_CHROME } = require("./helpers");
const { png } = require("./made-pictures");
const { CHROME_JS, within, holds } = require("./chrome-helpers");
const { launch, pipeReader, HANDED_MOST } = require(CHROME_JS);

const chrome = { skip: WITHOUT_CHROME };
// Whether this user may mount a disk in a namespace of their own, as Linux lets most.
const NO_DISK =
  (process.platform !== "linux" || spawnSync("unshare", ["-Urm", "mount", "-t", "tmpfs", "tmpfs", "/mnt"]).status !== 0) &&
  "needs a disk of its own, by unshare";
const SIZE = { width: 400, height: 300 };
const red = (more = "") =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 20" ${more}><rect width="60" height="20" fill="#c00"/></svg>`);
let browser;
test.before(async () => {
  if (!WITHOUT_CHROME) browser = await launch();
});
test.after(() => browser && browser.close());

test("a page has the files beside it by their names, each with the type it is given as, and Chrome tells its version", chrome, async () => {
  assert.match(browser.version, /^[A-Z][A-Za-z ]* \d+\.\d+\.\d+\.\d+$/);
  const files = {
    "a b%.svg": { bytes: red(), mime: "image/svg+xml" },
    "plain.svg": { bytes: red(), mime: "application/octet-stream" },
    constructor: { bytes: Buffer.from("own"), mime: "text/plain" },
  };
  const page = await browser.openPage('<!doctype html><title>x</title><img src="a%20b%25.svg"><img src="plain.svg"><img src="toString">', {
    ...SIZE,
    files,
  });
  // Drawn as a picture only where its type says so; a name no file was given under is no file.
  assert.deepEqual(await page.evaluate("[...document.images].map((i) => [i.complete, i.naturalWidth > 0])"), [
    [true, true],
    [true, false],
    [true, false],
  ]);
  assert.equal(await page.evaluate("fetch('constructor').then((r) => r.text())"), "own");
  assert.equal(await page.evaluate("fetch('later.txt').then((r) => r.text(), () => 'none')"), "none");
  page.give("later.txt", { bytes: Buffer.from("é"), mime: "text/plain; charset=utf-8" });
  assert.equal(await page.evaluate("fetch('later.txt').then((r) => r.text())"), "é");
  assert.equal(await page.evaluate("innerWidth + ' x ' + innerHeight"), "400 x 300");
  await page.close();
});

test("a page reaches no address and no file of this computer: a server that listens beside it hears nothing", chrome, async () => {
  let heard = 0;
  const server = http.createServer((request, response) => response.end("x")).on("connection", () => heard++);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const secret = path.join(dir, "secret.txt");
  fs.writeFileSync(secret, "secret");
  try {
    const page = await browser.openPage(
      `<!doctype html><title>x</title><link rel="stylesheet" href="http://127.0.0.1:${port}/a.css"><img ` +
        `src="http://localhost:${port}/a.png"><img src="file://${secret}">`,
      SIZE,
    );
    const ask = (work) => page.evaluate(`Promise.race([${work}, new Promise((r) => setTimeout(() => r("nothing"), 3000))])`);
    for (const address of [`http://127.0.0.1:${port}/x`, "https://example.com/", `file://${secret}`])
      assert.equal(
        await ask(`fetch(${JSON.stringify(address)}, { mode: "no-cors" }).then(() => "reached", () => "refused")`),
        "refused",
        address,
      );
    assert.equal(
      await ask(
        `new Promise((r) => { const s = new WebSocket("ws://127.0.0.1:${port}/"); s.onopen = () => r("reached"); ` +
          `s.onerror = () => r("refused"); })`,
      ),
      "refused",
    );
    await page.close();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  assert.equal(heard, 0);
});

test("two pages open at once are both drawn, though one alone can be in front", chrome, async () => {
  const pages = [
    await browser.openPage("<!doctype html><title>1</title>", SIZE),
    await browser.openPage("<!doctype html><title>2</title>", SIZE),
  ];
  for (const page of pages)
    assert.equal(
      await page.evaluate("new Promise((r) => requestAnimationFrame(() => r(document.title)))", 10_000),
      page === pages[0] ? "1" : "2",
    );
  for (const page of pages) await page.close();
});

test(
  "a script that throws, one that does not end and a call Chrome refuses are errors at once, and the page goes on",
  chrome,
  async () => {
    const page = await browser.openPage("<!doctype html><title>x</title>", SIZE);
    await assert.rejects(page.evaluate("(() => { throw new Error('first line\\nsecond'); })()"), {
      message: "the page failed: Error: first line",
    });
    await assert.rejects(page.evaluate("Promise.reject(new Error('later'))"), { message: "the page failed: Error: later" });
    await assert.rejects(page.evaluate("(() => { for (;;); })()", 500), {
      message: "the page's script did not finish within 0.5 s, most often because the machine is too busy: run again once it is less busy",
    });
    await assert.rejects(page.call("Page.captureScreenshot", { format: "tiff" }), /^Error: Chrome refused Page\.captureScreenshot: /);
    assert.equal(await page.evaluate("1 + 1"), 2);
    await page.close();
  },
);

// The processes whose command lines name a folder, as each of a Chrome's own names its
// profile, and hold `kind` too.
const running = (folder, kind = "") =>
  fs.readdirSync("/proc").filter((pid) => {
    try {
      if (!/^\d+$/.test(pid)) return false;
      const line = fs.readFileSync(`/proc/${pid}/cmdline`, "latin1");
      return line.includes(folder) && line.includes(kind);
    } catch {
      return false;
    }
  });
const PROC = { skip: WITHOUT_CHROME || (process.platform !== "linux" && "reads /proc") };

// Ended as the system ends one when memory runs out. A page that is made to crash
// (Page.crash) is told of in the same words, but only once the system has kept what its
// process held: on GitHub's Ubuntu 24.04 and 26.04 that took more than 60 s.
test("a page whose process is ended fails what waits on it at once, and the browser goes on", PROC, async () => {
  const tmp = path.join(dir, "page-ended");
  fs.mkdirSync(tmp, { mode: 0o700 });
  await within({ TMPDIR: tmp }, async () => {
    const other = await launch();
    try {
      const page = await other.openPage("<!doctype html><title>x</title>", SIZE);
      const began = Date.now();
      const waiting = page.evaluate("new Promise(() => {})", 50_000);
      const pages = running(tmp, "--type=renderer");
      assert.ok(pages.length);
      for (const pid of pages) process.kill(Number(pid), "SIGKILL");
      await assert.rejects(waiting, {
        message: "Chrome's page crashed, most often because the system ran out of memory: run again once more of it is free",
      });
      assert.ok(Date.now() - began < 40_000);
      await assert.rejects(page.evaluate("1"), /crashed/);
      await page.close();
      // The process Chrome keeps ready for the next page was ended too, and until Chrome
      // has seen that it can open the next page in it.
      for (let tries = 0; tries < 1500 && pages.some((pid) => fs.existsSync(`/proc/${pid}`)); tries++) await new Promise((resolve) => setTimeout(resolve, 20));
      const next = await other.openPage("<!doctype html><title>x</title>", SIZE);
      assert.equal(await next.evaluate("1 + 1"), 2);
      await next.close();
    } finally {
      await other.close();
    }
  });
});

test("a file past what Chrome takes in one message fails its page at once, by its name", chrome, async () => {
  const files = { "big.jpg": { bytes: Buffer.alloc(HANDED_MOST + 1), mime: "image/jpeg" } };
  await assert.rejects(browser.openPage('<!doctype html><title>x</title><img src="big.jpg">', { ...SIZE, files }), {
    message: "big.jpg could not be handed to Chrome: it holds 65 MB, more than the 64 MB one message takes",
  });
});

test("a PDF comes as a stream, in pieces of a megabyte at most, each taken before the next is asked for", chrome, async () => {
  const noise = await browser.openPage("<!doctype html><title>x</title>", SIZE);
  const picture = Buffer.from(
    await noise.evaluate(
      "(async () => { const c = new OffscreenCanvas(1200, 900), x = c.getContext('2d'), d = " +
        "x.createImageData(1200, 900); let v = 1; for (let i = 0; i < d.data.length; i++) { v = (v * 48271) % " +
        "2147483647; d.data[i] = i % 4 === 3 ? 255 : v & 255; } x.putImageData(d, 0, 0); const b = new " +
        "Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let s = ''; for (let i " +
        "= 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); })()",
    ),
    "base64",
  );
  await noise.close();
  assert.ok(picture.length > 3e6);
  const page = await browser.openPage('<!doctype html><title>x</title><img src="n.png">', {
    ...SIZE,
    files: { "n.png": { bytes: picture, mime: "image/png" } },
  });
  const { stream } = await page.call("Page.printToPDF", { transferMode: "ReturnAsStream" });
  const pieces = [];
  let open = 0;
  await page.stream(stream, async (piece) => {
    assert.equal(++open, 1);
    await new Promise((resolve) => setTimeout(resolve, 60));
    pieces.push(piece);
    open--;
  });
  const pdf = Buffer.concat(pieces);
  assert.ok(pieces.length > 2 && pieces.every((piece) => piece.length <= 1 << 20), pieces.map((piece) => piece.length).join(" "));
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.match(pdf.subarray(-10).toString("latin1"), /%%EOF\s*$/);
  // It is closed: Chrome has nothing to read there any more.
  await assert.rejects(page.call("IO.read", { handle: stream }), /Chrome refused IO\.read/);
  await page.close();
});

test("a stream that is none is told in Chrome's words", chrome, async () => {
  const page = await browser.openPage("<!doctype html><title>x</title>", SIZE);
  await assert.rejects(
    page.stream("no-such-stream", () => {}),
    /^Error: Chrome refused IO\.read: /,
  );
  await page.close();
});

test(
  "a PDF Chrome found no room for is told by the temporary folder and what helps, and nothing stays",
  { skip: WITHOUT_CHROME || NO_DISK },
  () => {
    const at = path.join(dir, "small");
    fs.mkdirSync(at);
    // The temporary folder alone is on a disk of 1 MB, where a start of Chrome has room and a PDF
    // with a picture of noise, which nothing makes smaller, has none.
    let seed = 7;
    const grain = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >> 16) & 255;
    fs.writeFileSync(path.join(dir, "noise.png"), png({ w: 1080, h: 1080, of: () => [grain(), grain(), grain()] }));
    fs.writeFileSync(
      path.join(dir, "print.js"),
      [
        `const { launch } = require(${JSON.stringify(CHROME_JS)});`,
        'const files = { "n.png": { bytes: require("node:fs").readFileSync("noise.png"), mime: "image/png" } };',
        "launch().then(async (browser) => (await browser.openPage('<!doctype html><title>x</title><img " +
          `src="n.png">', { width: 400, height: 300, files })).print())`,
        ".catch((err) => (console.log(err.message), process.exit(1)));",
      ].join("\n"),
    );
    const run = 'mount -t tmpfs -o size=1m tmpfs "$1" && cd "$2" && TMPDIR="$1" exec "$3" print.js';
    const r = spawnSync("unshare", ["-Urm", "/bin/sh", "-c", run, "sh", at, dir, process.execPath], { encoding: "utf8", timeout: 60_000 });
    assert.equal(r.status, 1, r.stderr);
    assert.equal(
      r.stdout,
      `Chrome could not keep the PDF it made in ${at}, most often because no space is left on that disk: make ` +
        "room there, or set TMPDIR to a folder on another disk\n",
    );
  },
);

test(
  "a page can make Chrome save nothing into the user's folder",
  { skip: WITHOUT_CHROME || (process.platform !== "linux" && "Linux's folders by HOME") },
  async () => {
    const home = path.join(dir, "home");
    fs.mkdirSync(path.join(home, "Downloads"), { recursive: true });
    const other = await within({ HOME: home }, () => launch());
    try {
      const page = await other.openPage('<!doctype html><title>x</title><a download="got.txt" href="data:text/plain,got">x</a>', SIZE);
      await page.evaluate("document.querySelector('a').click(); new Promise((r) => setTimeout(r, 1500))");
      assert.deepEqual(
        holds(home).filter((name) => name.includes("got")),
        [],
      );
      assert.deepEqual(fs.readdirSync(path.join(home, "Downloads")), []);
    } finally {
      await other.close();
    }
  },
);

test(
  "a browser that ends in the middle of the work fails what waits on it, and closing it, twice too, throws nothing and leaves nothing",
  { skip: WITHOUT_CHROME || (process.platform !== "linux" && "reads /proc") },
  async () => {
    const tmp = path.join(dir, "ended");
    fs.mkdirSync(tmp, { mode: 0o700 });
    const named = () =>
      fs.readdirSync("/proc").filter((pid) => {
        try {
          return /^\d+$/.test(pid) && fs.readFileSync(`/proc/${pid}/cmdline`, "latin1").includes(tmp);
        } catch {
          return false;
        }
      });
    await within({ TMPDIR: tmp }, async () => {
      const other = await launch();
      const page = await other.openPage("<!doctype html><title>x</title>", SIZE);
      assert.ok(named().length > 1);
      const waiting = page.evaluate("new Promise(() => {})");
      const main = named().find((pid) => !fs.readFileSync(`/proc/${pid}/cmdline`, "latin1").includes("--type="));
      process.kill(Number(main), "SIGKILL");
      await assert.rejects(waiting, {
        message: "Chrome was stopped by SIGKILL, most often because the system ran out of memory: run again once more of it is free",
        signal: "SIGKILL",
      });
      await page.close();
      await other.close();
      await other.close();
      await assert.rejects(other.openPage("x", SIZE), /SIGKILL/);
    });
    assert.deepEqual([named(), fs.readdirSync(tmp)], [[], []]);
  },
);

test(
  "Chrome's messages are read by their zero bytes however they are cut, and one past the bound is let go " + "by with its first bytes told",
  () => {
    const read = (pieces, most) => {
      const got = [];
      const take = pipeReader(
        (bytes) => got.push(bytes.toString()),
        (head) => got.push(`too large: ${head}`),
        most,
      );
      for (const piece of pieces) take(Buffer.from(piece));
      return got;
    };
    assert.deepEqual(read(["one\0two\0th", "r", "ee\0", "\0", "four"]), ["one", "two", "three"]);
    assert.deepEqual(read(["12345\0", "123456\0", "ok\0"], 5), ["12345", "too large: 123456", "ok"]);
    assert.deepEqual(read(["12", "345", "6789", "x\0ok\0", "ok\0"], 5), ["too large: 123456789", "ok", "ok"]);
    assert.deepEqual(read([`{"id":7,${"x".repeat(100)}`, "\0"], 50), [`too large: {"id":7,${"x".repeat(56)}`]);
    // Read once each, however many pieces a message comes in: 60 MB in pieces of 64 KB.
    const piece = Buffer.alloc(1 << 16, 97);
    let size = 0;
    const take = pipeReader(
      (bytes) => (size = bytes.length),
      () => {},
    );
    const began = process.cpuUsage().user;
    for (let n = 0; n < 960; n++) take(piece);
    take(Buffer.from([0]));
    assert.equal(size, 960 * piece.length);
    assert.ok(process.cpuUsage().user - began < 5e6);
  },
);
