import {
  discardWebOsAudioConversionSource,
  prepareWebOsAudioConversion
} from "../../../platform/webos/webosDtsAudioTranscoder.js";
import * as internals from "./playerScreenContext.js";

const TRACK_LIST_MAX_WAIT_MS = 2500;
const EARLY_CONVERSION_MAX_WAIT_MS = 500;

// A file whose preferred audio needs converting was opened twice: as it is, only to
// find that out and stop, and then converted. Read its track list first and, when
// the choice is already certain, open the converted file at the resume position.
export function createPlayerScreenDirectConversionMethods() {
  const {
    PlayerController,
    Environment,
    PlayerSettingsStore,
    getAuthoritativeAudioCodecValue,
    localMediaTracksRepository
  } = internals;

  return {
    // Resolves the function that starts the conversion in place of the original
    // source, or null when playback has to start the usual way.
    async prepareDirectAudioConversion() {
      const early = this.earlyDirectConversion;
      this.earlyDirectConversion = null;
      const start = await (early || this.resolveDirectAudioConversion());
      if (!start) discardWebOsAudioConversionSource();
      return start;
    },
    // Drawing the whole player keeps the page busy for about half a second. Show its
    // loading screen, and leave the converted file opening before drawing the rest.
    async startDirectConversionEarly() {
      this.earlyDirectConversion = null;
      if (!PlayerController.mayNeedWebOsAudioConversion(this.getCurrentStreamFilenameHint()))
        return;
      PlayerController.playbackEngine = "native-file";
      this.renderPlayerLoadingShell();
      this.earlyDirectConversion = this.resolveDirectAudioConversion().catch(() => null);
      await Promise.race([
        this.earlyDirectConversion.then(() => this.preparedDirectConversion),
        new Promise((resolve) => setTimeout(resolve, EARLY_CONVERSION_MAX_WAIT_MS))
      ]);
    },
    async resolveDirectAudioConversion() {
      this.directConversionStartSeconds = null;
      this.preparedDirectConversion = null;
      const restore = this.pendingPlaybackRestore;
      const startSeconds = Number(restore?.timeSeconds || 0);
      const positionUnknown = Boolean(
        restore && !(startSeconds > 0) && Number(restore.progressPercent || 0) > 0
      );
      const filename = this.getCurrentStreamFilenameHint();
      const probeUrl = this.getTrackProbeUrl();
      const mountToken = this.playerMountToken;
      if (
        !Environment.isWebOS() ||
        // Most names end here, without waiting for the TV's answer below.
        !/dts|true-?hd/i.test(filename) ||
        positionUnknown ||
        !this.canDiscoverEmbeddedAudioTracks() ||
        this.isLivePlayback?.() ||
        this.isPartySynced?.()
      ) {
        return null;
      }
      // Which codecs this TV lacks is known only after asking it.
      await PlayerController.refreshWebOsDeviceInfo();
      if (!PlayerController.mayNeedWebOsAudioConversion(filename)) {
        return null;
      }
      const tracks = await this.readTracksBeforePlayback(probeUrl, filename);
      // The viewer may have left meanwhile.
      if (
        !tracks?.length ||
        this.getTrackProbeUrl() !== probeUrl ||
        !this.isActiveMountToken(mountToken)
      ) {
        return null;
      }
      // webOS 6 refuses an MKV that declares these (#2085): the original has to fail
      // first for the conversion to hide them.
      if (
        tracks.some((track) =>
          /flac|opus/i.test(String(getAuthoritativeAudioCodecValue(track) || ""))
        )
      ) {
        return null;
      }
      this.embeddedAudioTracks = this.normalizeEmbeddedAudioTracks(tracks);
      this.embeddedSubtitleTracks = this.canDiscoverEmbeddedSubtitleTracks()
        ? this.normalizeEmbeddedSubtitleTracks(tracks)
        : [];
      this.lastEmbeddedTrackProbeUrl = probeUrl;
      this.invalidateTrackDialogCaches();
      const remembered = this.findRememberedAudioOption();
      if (!remembered && this.isOriginalAudioLanguageUnknown()) {
        return null;
      }
      const option = remembered || this.findStartupPreferredAudioOption();
      if (
        !option?.requiresAudioConversion ||
        !Number.isFinite(option.entry?.embeddedAudioTrackIndex)
      ) {
        return null;
      }
      const trackIndex = option.entry.embeddedAudioTrackIndex;
      const track = this.getEmbeddedAudioTrackByEmbeddedIndex(trackIndex) || option.entry.track;
      this.preparedDirectConversion = prepareWebOsAudioConversion(PlayerController, {
        url: probeUrl,
        trackNumber: Number(track?.sourceTrackId) || 0,
        trackIndex,
        hideIncompatible: false,
        startSeconds: Math.max(0, startSeconds || 0)
      });
      return () => {
        this.directConversionStartSeconds = Number.isFinite(startSeconds)
          ? Math.max(0, startSeconds)
          : 0;
        this.startupAudioPreferenceApplying = true;
        try {
          this.applyAudioTrack(option.entryIndex);
        } finally {
          this.startupAudioPreferenceApplying = false;
          this.directConversionStartSeconds = null;
        }
        return Boolean(PlayerController.webOsDtsAudioState);
      };
    },
    // "Original language" is chosen again once the metadata names it.
    isOriginalAudioLanguageUnknown() {
      const { preferredAudioLanguage, secondaryPreferredAudioLanguage } = PlayerSettingsStore.get();
      return (
        !this.contentLanguage &&
        [preferredAudioLanguage, secondaryPreferredAudioLanguage].some(
          (language) => String(language || "").toLowerCase() === "original"
        )
      );
    },
    // These files are read before the player opens them, unlike the usual start. If
    // it takes too long the player opens too, and the answer still fills the menus.
    async readTracksBeforePlayback(probeUrl, filename) {
      let timer = null;
      const timeout = new Promise((resolve) => {
        timer = setTimeout(resolve, TRACK_LIST_MAX_WAIT_MS, null);
      });
      try {
        const tracks = await Promise.race([
          localMediaTracksRepository.getTracks(probeUrl, { filename }),
          timeout
        ]);
        return tracks || null;
      } catch (_) {
        return null;
      } finally {
        clearTimeout(timer);
      }
    },
    // The converted file opens at the resume position by itself: another seek to it
    // meanwhile would start over.
    isDirectConversionPositioning() {
      const state = PlayerController.webOsDtsAudioState;
      return Boolean(
        state?.startsAtPosition &&
        !state.fallingBack &&
        (state.preparing ||
          state.restoring ||
          state.cancelReload ||
          PlayerController.isWebOsExactSeekInFlight?.())
      );
    }
  };
}
