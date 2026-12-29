import { Router } from "../../navigation/routerState.js";
import { streamRepository } from "../../../data/repository/streamRepository.js";
import { PlayerSettingsStore } from "../../../data/local/playerSettingsStore.js";
import { resolvePlayableDetailType } from "./metaDetailsScreenHelpers-02-has-in-progress-simkl-movie-progress.js";

// A Continue Watching card goes on to its sources and the player by itself. Its
// sources waited for the title's metadata, although the card already names what it
// plays: Android opens them without loading the details. Start the same search now;
// the sources screen joins it (StreamSearchSessionCache), and searches as usual when
// the metadata turns out to name another video.
export function prefetchContinueWatchingPlayback(params = {}) {
  if (!params?.autoOpenContinueWatching) return false;
  void Router.resolveRouteScreen?.("stream");
  void Router.resolveRouteScreen?.("player");
  // The remembered link plays without searching.
  if (PlayerSettingsStore.get().streamReuseLastLinkEnabled) return false;
  const itemId = String(params.itemId || "").trim();
  const videoId = String(params.resumeVideoId || itemId).trim();
  if (!videoId) return false;
  const type = resolvePlayableDetailType(params.itemType);
  const episodic = params.resumeSeason != null && params.resumeEpisode != null;
  // An episode is only known by its own id.
  if (type !== "movie" && (!episodic || videoId === itemId)) return false;
  streamRepository
    .getStreamsFromAllAddons(type, videoId, {
      itemId,
      season: type === "movie" ? null : params.resumeSeason,
      episode: type === "movie" ? null : params.resumeEpisode
    })
    .catch((error) => console.warn("Continue Watching source prefetch failed", error));
  return true;
}
