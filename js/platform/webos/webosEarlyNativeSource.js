import { Platform } from "../index.js";
import { findExpiringLink } from "../../core/streams/expiringLinks.js";
import { WebOsPlaybackBuffer } from "./webosPlaybackBuffer.js";
import { WebOsPlaybackProxy } from "./webosPlaybackProxy.js";

const DIRECT_FILE = /\.(mkv|mp4|m4v)$/i;
const LOAD_START_MAX_WAIT_MS = 200;
// Media events the player screen would have received had it been listening.
const REPLAYED_EVENTS = [
  [1, "loadedmetadata"],
  [2, "loadeddata"],
  [3, "canplay"]
];

// The element only starts loading once the page lets go: work done right after
// setting a source would hold it back.
function waitForLoadStart(video) {
  return new Promise((resolve) => {
    const timer = setTimeout(started, LOAD_START_MAX_WAIT_MS);
    function started() {
      clearTimeout(timer);
      video.removeEventListener("loadstart", started);
      setTimeout(resolve, 0);
    }
    video.addEventListener("loadstart", started);
  });
}

// LG's player works in its own process, so the file can open while the page is
// still busy drawing the player screen. play() then keeps the source instead of
// loading it again.
export function createWebOsEarlyNativeSourceMethods() {
  return {
    async openNativeSourceEarly(
      url,
      { startSeconds = 0, filename = "", requestHeaders = {} } = {}
    ) {
      const source = String(url || "").trim();
      if (
        !Platform.isWebOS() ||
        !this.video ||
        this.playbackSessionActive ||
        !DIRECT_FILE.test(String(filename || "").trim()) ||
        !this.isRemoteDirectHttpSource(source) ||
        this.isEngineFsPlaybackUrl(source) ||
        findExpiringLink(source) ||
        WebOsPlaybackProxy.requiresProxy(source, requestHeaders) ||
        WebOsPlaybackBuffer.getRequestedMb() > 0
      ) {
        return false;
      }
      this.video.pause();
      this.applyWebOsStagedNativeSource(source, "native-file", startSeconds);
      this.earlyNativeSource = { url: source, startSeconds: Number(startSeconds) || 0 };
      await waitForLoadStart(this.video);
      return true;
    },
    // The converted version of a file, before play() is asked for that file.
    async openConvertedSourceEarly(originalUrl, convertedUrl, startSeconds) {
      const video = this.video;
      if (!video || this.playbackSessionActive) return;
      this.video.pause();
      this.applyWebOsStagedNativeSource(convertedUrl, "native-file", startSeconds);
      this.earlyNativeSource = { url: originalUrl, convertedUrl, startSeconds };
      await waitForLoadStart(video);
    },
    // What the video element already holds of this file, opened at this position:
    // "original", "converted" or nothing.
    takeEarlyNativeSource(url, engine) {
      const early = this.earlyNativeSource;
      this.earlyNativeSource = null;
      this.earlyConvertedUrl = "";
      if (
        !early ||
        engine !== "native-file" ||
        early.url !== url ||
        early.startSeconds !== (Number(this.nativeStartSeconds) || 0) ||
        this.currentClearKeys ||
        this.video.error
      ) {
        return "";
      }
      this.earlyConvertedUrl = early.convertedUrl || "";
      return early.convertedUrl ? "converted" : "original";
    },
    takeEarlyConvertedSource(url) {
      const held = Boolean(url) && this.earlyConvertedUrl === url && !this.video.error;
      this.earlyConvertedUrl = "";
      return held;
    },
    releaseEarlyNativeSource(early = this.earlyNativeSource) {
      if (!early || early !== this.earlyNativeSource) return;
      this.earlyNativeSource = null;
      this.nativeStartSeconds = 0;
      Array.from(this.video?.querySelectorAll("source") || []).forEach((node) => node.remove());
      this.video?.removeAttribute("src");
      this.video?.load();
    },
    replayEarlyMediaEvents() {
      const readyState = Number(this.video?.readyState || 0);
      REPLAYED_EVENTS.forEach(([minimum, type]) => {
        if (readyState >= minimum) this.video.dispatchEvent(new Event(type));
      });
    }
  };
}
