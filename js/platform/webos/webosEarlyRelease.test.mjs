import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { PlayerController } = await import("../../core/player/playerController.js");

function openedVideo() {
  return Object.assign(new EventTarget(), {
    loads: 0,
    paused: true,
    pause() {},
    querySelectorAll: () => [],
    removeAttribute() {},
    load() {
      this.loads += 1;
    }
  });
}

test("stopping before the player took an early source releases it", async () => {
  const video = openedVideo();
  PlayerController.video = video;
  PlayerController.playbackSessionActive = false;
  PlayerController.earlyNativeSource = { url: "https://cdn.example/a.mkv", startSeconds: 60 };
  await PlayerController.stop({ flushProgress: false });
  assert.equal(PlayerController.earlyNativeSource, null);
  assert.equal(video.loads, 1);
});

test("an abandoned opening does not release the source of the next one", () => {
  const video = openedVideo();
  PlayerController.video = video;
  const abandoned = { url: "https://cdn.example/a.mkv" };
  const next = { url: "https://cdn.example/b.mkv" };
  PlayerController.earlyNativeSource = next;
  PlayerController.releaseEarlyNativeSource(abandoned);
  assert.equal(PlayerController.earlyNativeSource, next);
  assert.equal(video.loads, 0);
  PlayerController.releaseEarlyNativeSource(next);
  assert.equal(PlayerController.earlyNativeSource, null);
  assert.equal(video.loads, 1);
});
