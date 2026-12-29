import assert from "node:assert/strict";
import { test } from "node:test";

import { StreamSearchSessionCache } from "./streamSearchSessionCache.js";

const key = { type: "movie", videoId: "tt1" };
const settle = () => new Promise((resolve) => setImmediate(resolve));

function createCache() {
  const clock = { now: 0 };
  const signals = [];
  const cache = new StreamSearchSessionCache({ now: () => clock.now, completedTtlMs: 1000 });
  const observe = (options = {}) =>
    cache.observe(key, {
      ...options,
      producer: ({ signal }) => {
        signals.push(signal);
        return new Promise(() => {});
      }
    });
  return { cache, clock, observe, signals };
}

test("a search that never finishes is not reused after its time", async () => {
  const { clock, observe, signals } = createCache();
  void observe();
  await settle();
  clock.now = 999;
  void observe();
  await settle();
  assert.equal(signals.length, 1);
  clock.now = 1000;
  void observe();
  await settle();
  assert.equal(signals.length, 2);
  assert.equal(signals[0].aborted, true);
});

test("a speculative search nobody joined stops when its caller gives up", async () => {
  const { cache, observe, signals } = createCache();
  const controller = new AbortController();
  const search = observe({ speculative: true, signal: controller.signal });
  await settle();
  controller.abort();
  assert.deepEqual(await search, { status: "success", data: [] });
  assert.equal(signals[0].aborted, true);
  assert.equal(cache.size, 0);
});

test("a search that a screen joined outlives both", async () => {
  const { cache, observe, signals } = createCache();
  const [ahead, screen] = [new AbortController(), new AbortController()];
  void observe({ speculative: true, signal: ahead.signal });
  void observe({ signal: screen.signal });
  await settle();
  screen.abort();
  ahead.abort();
  assert.equal(signals.length, 1);
  assert.equal(signals[0].aborted, false);
  assert.equal(cache.size, 1);
});
