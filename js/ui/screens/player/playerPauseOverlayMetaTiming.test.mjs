import assert from "node:assert/strict";
import test from "node:test";

const { PlayerSettingsStore } = await import("../../../data/local/playerSettingsStore.js");
const { createPlayerScreenMethods19 } =
  await import("./playerScreenMethods-19-refresh-loading-overlay-progress.js");

function createScreen(t, { language = "es", secondary = "none", contentLanguage = "" } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(PlayerSettingsStore, "get", () => ({
    preferredAudioLanguage: language,
    secondaryPreferredAudioLanguage: secondary
  }));
  return {
    ...createPlayerScreenMethods19(),
    requests: 0,
    contentLanguage,
    playerMountToken: 1,
    isActiveMountToken(token) {
      return token === this.playerMountToken;
    },
    hydratePauseOverlayMeta() {
      this.requests += 1;
    }
  };
}

test("the pause screen's data waits for the picture", (t) => {
  const screen = createScreen(t);
  screen.schedulePauseOverlayMeta();
  t.mock.timers.tick(5000);
  assert.equal(screen.requests, 0);
  screen.schedulePauseOverlayMeta({ delayMs: 1500 });
  t.mock.timers.tick(1500);
  assert.equal(screen.requests, 1);
  screen.schedulePauseOverlayMeta({ delayMs: 1500 });
  t.mock.timers.tick(60000);
  assert.equal(screen.requests, 1, "a later first frame does not ask again");
});

test("a title that never starts still gets its data", (t) => {
  const screen = createScreen(t);
  screen.schedulePauseOverlayMeta();
  t.mock.timers.tick(15000);
  assert.equal(screen.requests, 1);
});

test("leaving the player drops the request", (t) => {
  const screen = createScreen(t);
  screen.schedulePauseOverlayMeta();
  screen.playerMountToken = 2;
  t.mock.timers.tick(60000);
  assert.equal(screen.requests, 0);
});

test("the original audio language needs the answer before playback", (t) => {
  const unknown = createScreen(t, { language: "Original" });
  unknown.schedulePauseOverlayMeta();
  assert.equal(unknown.requests, 1);
});

test("the original language as second choice needs it too", (t) => {
  const unknown = createScreen(t, { secondary: "original" });
  unknown.schedulePauseOverlayMeta();
  assert.equal(unknown.requests, 1);
});

test("a known original language does not", (t) => {
  const known = createScreen(t, { language: "original", contentLanguage: "ja" });
  known.schedulePauseOverlayMeta();
  assert.equal(known.requests, 0);
});
