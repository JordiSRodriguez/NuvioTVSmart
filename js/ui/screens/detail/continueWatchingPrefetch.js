import { Router } from "../../navigation/routerState.js";
import { streamRepository } from "../../../data/repository/streamRepository.js";
import { PlayerSettingsStore } from "../../../data/local/playerSettingsStore.js";
import { resolvePlayableDetailType } from "./metaDetailsScreenHelpers-02-has-in-progress-simkl-movie-progress.js";

let current = { key: "", controller: null };

// A Continue Watching card goes on to its sources and the player by itself. Its
// sources waited for the title's metadata, although the card already names what it
// plays: Android opens them without loading the details. Start the same search now;
// the sources screen joins it (StreamSearchSessionCache), and searches as usual when
// the metadata turns out to name another video.
export function prefetchContinueWatchingPlayback(params = {}) {
  if (params?.autoOpenContinueWatching) {
    void Router.resolveRouteScreen?.("stream");
    void Router.resolveRouteScreen?.("player");
  }
  const target = resolveSearchTarget(params);
  const key = target ? JSON.stringify(target) : "";
  // One search ahead at a time: another title makes the previous one useless.
  if (key !== current.key) {
    current.controller?.abort();
    const canAbort = target && typeof AbortController === "function";
    current = { key, controller: canAbort ? new AbortController() : null };
  }
  if (!target) return false;
  const [type, videoId, options] = target;
  streamRepository
    .getStreamsFromAllAddons(type, videoId, {
      ...options,
      speculative: true,
      signal: current.controller?.signal || null
    })
    .catch((error) => console.warn("Continue Watching source prefetch failed", error));
  return true;
}

function resolveSearchTarget(params) {
  if (!params?.autoOpenContinueWatching) return null;
  // The remembered link plays without searching.
  if (PlayerSettingsStore.get().streamReuseLastLinkEnabled) return null;
  const itemId = String(params.itemId || "").trim();
  if (!itemId) return null;
  const type = resolvePlayableDetailType(params.itemType);
  // Like resolveMovieStreamIdentity(): a movie is searched by its title's id.
  if (type === "movie") return [type, itemId, { itemId, season: null, episode: null }];
  const videoId = String(params.resumeVideoId || "").trim();
  const episodic = params.resumeSeason != null && params.resumeEpisode != null;
  // An episode is only known by its own id, and the metadata renames it when the
  // title itself was renamed (tmdb: to tt).
  const renamed = params.originalItemId && params.originalItemId !== itemId;
  if (!episodic || !videoId || videoId === itemId || renamed) return null;
  return [type, videoId, { itemId, season: params.resumeSeason, episode: params.resumeEpisode }];
}

export async function canOpenStreamScreen() {
  return Boolean(await Router.resolveRouteScreen?.("stream"));
}
