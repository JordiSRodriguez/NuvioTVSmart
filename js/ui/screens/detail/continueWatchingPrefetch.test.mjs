import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

const storage = new Map();
globalThis.localStorage ??= {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key)
};

const { streamRepository } = await import("../../../data/repository/streamRepository.js");
const { PlayerSettingsStore } = await import("../../../data/local/playerSettingsStore.js");
const { Router } = await import("../../navigation/routerState.js");
const { prefetchContinueWatchingPlayback } = await import("./continueWatchingPrefetch.js");

const search = streamRepository.getStreamsFromAllAddons;
const settings = PlayerSettingsStore.get;
let searches;

beforeEach(() => {
  searches = [];
  Router.resolveRouteScreen = () => null;
  streamRepository.getStreamsFromAllAddons = async (...args) => {
    searches.push(args);
    return { status: "success", data: [] };
  };
});

afterEach(() => {
  streamRepository.getStreamsFromAllAddons = search;
  PlayerSettingsStore.get = settings;
});

const open = (params) =>
  prefetchContinueWatchingPlayback({ autoOpenContinueWatching: true, ...params });

test("a movie and an episode search what the sources screen will ask for", () => {
  assert.equal(open({ itemId: "tt1", itemType: "movie" }), true);
  assert.equal(
    open({
      itemId: "tt2",
      itemType: "series",
      resumeVideoId: "tt2:1:3",
      resumeSeason: 1,
      resumeEpisode: 3
    }),
    true
  );
  assert.deepEqual(searches, [
    ["movie", "tt1", { itemId: "tt1", season: null, episode: null }],
    ["series", "tt2:1:3", { itemId: "tt2", season: 1, episode: 3 }]
  ]);
});

test("a series without a known episode waits for its details", () => {
  assert.equal(open({ itemId: "tt2", itemType: "series" }), false);
  assert.equal(
    open({
      itemId: "tt2",
      itemType: "series",
      resumeVideoId: "tt2",
      resumeSeason: 1,
      resumeEpisode: 3
    }),
    false
  );
  assert.deepEqual(searches, []);
});

test("an ordinary details page and a remembered link search nothing", () => {
  assert.equal(prefetchContinueWatchingPlayback({ itemId: "tt1", itemType: "movie" }), false);
  PlayerSettingsStore.get = () => ({
    ...settings.call(PlayerSettingsStore),
    streamReuseLastLinkEnabled: true
  });
  assert.equal(open({ itemId: "tt1", itemType: "movie" }), false);
  assert.deepEqual(searches, []);
});
