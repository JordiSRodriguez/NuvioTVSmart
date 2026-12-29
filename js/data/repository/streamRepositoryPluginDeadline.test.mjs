import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { streamRepository } = await import("./streamRepository.js");
const { addonRepository } = await import("./addonRepository.js");

test("a search started while plugins are paused still gives them their whole time", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(addonRepository, "getInstalledAddons", async () => []);
  const plugins = t.mock.method(streamRepository, "getPluginStreams", async () => [
    { addonName: "Plugin", streams: [{ url: "https://example.test/film.mkv" }] }
  ]);
  const settle = async () => {
    for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  streamRepository.setLocalPluginSearchPaused(true);
  try {
    let result = null;
    const search = streamRepository
      .getStreamsFromAllAddons("movie", "tt1", { itemId: "tt1" })
      .then((value) => (result = value));
    await settle();
    t.mock.timers.tick(30 * 60 * 1000);
    await settle();
    assert.equal(result, null);
    assert.equal(plugins.mock.callCount(), 0);
    streamRepository.setLocalPluginSearchPaused(false);
    await search;
    assert.equal(plugins.mock.callCount(), 1);
    assert.equal(result.data[0].addonName, "Plugin");
  } finally {
    streamRepository.setLocalPluginSearchPaused(false);
  }
});
