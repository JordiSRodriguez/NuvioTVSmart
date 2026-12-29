import assert from "node:assert/strict";
import test from "node:test";

globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window ||= globalThis;
const { Environment } = await import("../../../platform/environment.js");
const { PlayerController } = await import("../../../core/player/playerController.js");
const { localMediaTracksRepository } =
  await import("../../../data/repository/localMediaTracksRepository.js");
const { createPlayerScreenDirectConversionMethods } =
  await import("./playerScreenDirectConversion.js");
Environment.isWebOS = () => true;

let probes = 0;
let probedTracks = [{ id: 1, type: "audio", codec: "A_DTS" }];
localMediaTracksRepository.getTracks = async () => {
  probes++;
  return probedTracks;
};
PlayerController.refreshWebOsDeviceInfo = async () => ({});

function createScreen({ filename = "Film.DTS-HD.MA.mkv", restore = null, option } = {}) {
  probes = 0;
  return {
    ...createPlayerScreenDirectConversionMethods(),
    pendingPlaybackRestore: restore,
    applied: null,
    getCurrentStreamFilenameHint: () => filename,
    getTrackProbeUrl: () => "http://example.test/film.mkv",
    canDiscoverEmbeddedAudioTracks: () => true,
    canDiscoverEmbeddedSubtitleTracks: () => true,
    normalizeEmbeddedAudioTracks: (tracks) => tracks,
    normalizeEmbeddedSubtitleTracks: () => [],
    invalidateTrackDialogCaches() {},
    findRememberedAudioOption: () => null,
    findStartupPreferredAudioOption: () => option,
    applyAudioTrack(index) {
      this.applied = { index, start: this.directConversionStartSeconds };
      PlayerController.webOsDtsAudioState = {};
    }
  };
}
const convertible = {
  requiresAudioConversion: true,
  entryIndex: 1,
  entry: { embeddedAudioTrackIndex: 1 }
};

test("a preferred track that needs converting starts converted at the resume position", async () => {
  const screen = createScreen({ restore: { timeSeconds: 885 }, option: convertible });
  const start = await screen.prepareDirectAudioConversion();
  assert.equal(start(), true);
  assert.deepEqual(screen.applied, { index: 1, start: 885 });
  assert.equal(screen.directConversionStartSeconds, null);
  PlayerController.webOsDtsAudioState = null;
});

test("a playable preferred track starts the original file", async () => {
  const screen = createScreen({ option: { requiresAudioConversion: false, entry: {} } });
  assert.equal(await screen.prepareDirectAudioConversion(), null);
});

test("other releases start without waiting for their track list", async () => {
  const screen = createScreen({ filename: "Film.DDP5.1.mkv", option: convertible });
  assert.equal(await screen.prepareDirectAudioConversion(), null);
  assert.equal(probes, 0);
});

test("a position known only as a percentage starts the original file", async () => {
  const screen = createScreen({ restore: { progressPercent: 40 }, option: convertible });
  assert.equal(await screen.prepareDirectAudioConversion(), null);
});

test("a file that also has FLAC keeps the usual start", async () => {
  const dtsOnly = probedTracks;
  probedTracks = [...dtsOnly, { id: 2, type: "audio", codec: "A_FLAC" }];
  const screen = createScreen({ option: convertible });
  assert.equal(await screen.prepareDirectAudioConversion(), null);
  probedTracks = dtsOnly;
});
