"use strict";

// Runs a reader of somebody else's words in a thread of its own and ends the thread at
// its time. A pattern that goes back over a line can hold a process for minutes on a
// file made for it, and nothing in the same thread can stop it: a timer comes only
// once it is over. The readers of this kit are walks, and this is the net below them.
//
// What it does not end at once is one built-in step over millions of things, as the
// sorting of a list as long as a page: such a step goes on to its end. So the caller
// is answered at its time whatever the thread does, and the readers sort nothing as
// long as what they read.
//
// A reader is named by its file in this folder and its own name there, and is given
// and gives plain data alone, as it goes from thread to thread as a copy.

const path = require("node:path");
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const { Faults } = require("./faults");

const TIME = 10_000;
// A computer with much else to do can let a thread wait for longer than that before its first
// step, and ten lines of Markdown took too long to read there. So a reader's time is what this
// process has worked since, which stands still while it waits, and by the clock so many times as much.
const PATIENCE = 10;
// The most memory a reader's own things take, in MB: a page of 5 MB is read in a tenth.
const MEMORY = 512;

// What `reader` of `file`, one in this folder or a whole path, gives for `given`, a list
// of its arguments. Its faults and its errors are thrown here as there. One that has not
// ended after `time` ms of work is ended and throws an error with `late: true`, and one that
// needed more memory `large: true`.
function readInThread(file, reader, given, { time = TIME } = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(__filename, {
      workerData: { file, reader, given },
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: MEMORY },
    });
    let over = false;
    let timer = null;
    const end = (settle, value) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      settle(value);
      worker.terminate().catch(() => {});
    };
    const late = () => Object.assign(new Error(`${reader} of ${path.basename(file)} did not end within ${time / 1000} s`), { late: true });
    const [began, worked] = [performance.now(), process.cpuUsage()];
    const look = () => {
      const { user, system } = process.cpuUsage(worked);
      const left = Math.min(time - (user + system) / 1000, time * PATIENCE - (performance.now() - began));
      if (left <= 0) end(reject, late());
      else timer = setTimeout(look, Math.max(left, 10));
    };
    timer = setTimeout(look, time);
    worker.once("message", (answer) => {
      if (answer.faults) end(reject, new Faults(answer.faults));
      else if (answer.error) end(reject, Object.assign(new Error(answer.error.message), { stack: answer.error.stack }));
      else end(resolve, answer.value);
    });
    worker.once("error", (err) => end(reject, err.code === "ERR_WORKER_OUT_OF_MEMORY" ? Object.assign(err, { large: true }) : err));
    worker.once("exit", () => end(reject, new Error(`${reader} of ${path.basename(file)} ended without an answer`)));
  });
}

async function answer({ file, reader, given }) {
  try {
    const value = await require(path.resolve(__dirname, file))[reader](...given);
    parentPort.postMessage({ value });
  } catch (err) {
    const error = { message: String(err && err.message), stack: err && err.stack };
    parentPort.postMessage(err && err.faults ? { faults: err.faults } : { error });
  }
}

module.exports = { readInThread, TIME };

// Behind the names above, as a reader that is itself run in a thread asks for them (film.js).
if (!isMainThread && workerData && workerData.reader) answer(workerData);
