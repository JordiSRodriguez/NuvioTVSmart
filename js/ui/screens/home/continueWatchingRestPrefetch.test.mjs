import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const storage = new Map();
globalThis.localStorage ??= {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key)
};

const { Router } = await import("../../navigation/routerState.js");
const {
  CONTINUE_WATCHING_REST_MS,
  cancelContinueWatchingRestPrefetch,
  scheduleContinueWatchingRestPrefetch
} = await import("./continueWatchingRestPrefetch.js");

const movie = {
  contentId: "tt1",
  contentType: "movie",
  videoId: "tt1",
  title: "One",
  positionMs: 5,
  durationMs: 10
};
const episode = {
  contentId: "tt2",
  contentType: "series",
  videoId: "tt2:1:3",
  season: 1,
  episode: 3,
  title: "Two"
};

function createScreen(item) {
  const screen = {
    layoutPrefs: {},
    node: { isConnected: true, item },
    getCurrentFocusedNode: () => screen.node,
    isContinueWatchingHoldTarget: (node) => Boolean(node.item),
    getContinueWatchingItemFromNode: (node) => node.item
  };
  Router.getCurrentScreen = () => screen;
  return screen;
}

let searched;
const load = async () => ({ prefetchContinueWatchingPlayback: (params) => searched.push(params) });
const rest = async (t, ms = CONTINUE_WATCHING_REST_MS) => {
  t.mock.timers.tick(ms);
  await new Promise((resolve) => setImmediate(resolve));
};

beforeEach(() => {
  searched = [];
});

test("resting on a card searches its sources once, however often Home renders", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const screen = createScreen(episode);
  assert.equal(scheduleContinueWatchingRestPrefetch(screen, { load }), true);
  await rest(t, CONTINUE_WATCHING_REST_MS - 1);
  assert.equal(scheduleContinueWatchingRestPrefetch(screen, { load }), false);
  assert.equal(searched.length, 0);
  await rest(t, 1);
  scheduleContinueWatchingRestPrefetch(screen, { load });
  await rest(t);
  assert.equal(searched.length, 1);
  assert.equal(searched[0].resumeVideoId, "tt2:1:3");
  assert.equal(searched[0].resumeSeason, 1);
  assert.equal(searched[0].resumeEpisode, 3);
});

test("browsing past cards searches nothing", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const screen = createScreen(movie);
  scheduleContinueWatchingRestPrefetch(screen, { load });
  await rest(t, 500);
  screen.node = { isConnected: true, item: episode };
  scheduleContinueWatchingRestPrefetch(screen, { load });
  await rest(t, 500);
  screen.node = { isConnected: true, item: null };
  scheduleContinueWatchingRestPrefetch(screen, { load });
  await rest(t);
  assert.deepEqual(searched, []);
});

test("an episode that is not out and an id still to translate search nothing", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const upcoming = { ...episode, isNextUp: true, hasAired: false };
  for (const item of [upcoming, { ...movie, contentId: "tmdb:1", videoId: "tmdb:1" }]) {
    assert.equal(scheduleContinueWatchingRestPrefetch(createScreen(item), { load }), false);
    await rest(t);
  }
  assert.deepEqual(searched, []);
});

test("leaving Home, or a card that opens its details, searches nothing", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const screen = createScreen(movie);
  scheduleContinueWatchingRestPrefetch(screen, { load });
  cancelContinueWatchingRestPrefetch(screen);
  await rest(t);
  scheduleContinueWatchingRestPrefetch(screen, { load });
  Router.getCurrentScreen = () => null;
  await rest(t);
  assert.deepEqual(searched, []);
});
