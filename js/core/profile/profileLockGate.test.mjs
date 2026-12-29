import assert from "node:assert/strict";
import test from "node:test";

import { enterBehindSplash } from "./profileLockGate.js";

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function start({ timeoutMs = 1000 } = {}) {
  const events = [];
  const entry = deferred();
  const lock = deferred();
  const done = enterBehindSplash({
    enter() {
      events.push("enter");
      return entry.promise.then(() => events.push("home"));
    },
    lockStatePull: lock.promise,
    timeoutMs,
    isLocked: (states) => Boolean(states["1"]),
    openPicker: async () => events.push("picker"),
    holdSplash: () => events.push("hold"),
    releaseSplash: () => events.push("release")
  });
  return { events, entry, lock, done };
}

test("Home is prepared at once and stays covered until the lock answer", async () => {
  const { events, entry, lock, done } = start();
  entry.resolve();
  await tick();
  assert.deepEqual(events, ["hold", "enter", "home"]);
  lock.resolve({ 1: false });
  await done;
  assert.deepEqual(events, ["hold", "enter", "home", "release"]);
});

test("a PIN answer opens the picker after the entry and before uncovering", async () => {
  const { events, entry, lock, done } = start();
  lock.resolve({ 1: true });
  await tick();
  assert.deepEqual(events, ["hold", "enter"]);
  entry.resolve();
  await done;
  assert.deepEqual(events, ["hold", "enter", "home", "picker", "release"]);
});

test("a slow answer uncovers Home at the limit and still asks for a late PIN", async () => {
  const { events, entry, lock, done } = start({ timeoutMs: 5 });
  entry.resolve();
  await done;
  assert.deepEqual(events, ["hold", "enter", "home", "release"]);
  lock.resolve({ 1: true });
  await tick();
  assert.deepEqual(events, ["hold", "enter", "home", "release", "picker"]);
});

test("a failed entry releases the splash and reports the error", async () => {
  const { events, entry, lock, done } = start();
  entry.reject(new Error("no home"));
  lock.resolve({});
  await assert.rejects(done, /no home/);
  assert.deepEqual(events, ["hold", "enter", "release"]);
});
