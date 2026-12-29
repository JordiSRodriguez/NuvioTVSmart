import { Router } from "../../navigation/routerState.js";
import { continueWatchingClickOpensDetails } from "./continueWatchingClickAction.js";
import { isCloudContinueWatchingItem, normalizeContinueWatchingItem } from "./homeScreenContext.js";

// Browsing past the cards must not search anything: only a card that keeps the
// focus this long is a likely choice.
export const CONTINUE_WATCHING_REST_MS = 900;

const loadPrefetch = () => import("../detail/continueWatchingPrefetch.js");

function focusedItem(screen) {
  const node = screen.getCurrentFocusedNode?.();
  if (!node?.isConnected || !screen.isContinueWatchingHoldTarget?.(node)) return null;
  const item = normalizeContinueWatchingItem(screen.getContinueWatchingItemFromNode?.(node));
  return item?.contentId ? item : null;
}

const itemKey = (item) => JSON.stringify([item.contentId, item.videoId, item.season, item.episode]);

export function cancelContinueWatchingRestPrefetch(screen) {
  clearTimeout(screen.continueWatchingRestTimer);
  screen.continueWatchingRestTimer = null;
  screen.continueWatchingRestKey = "";
}

// Looks for the sources of the card the user rests on, so playing it does not have
// to wait for them. The search is the one the sources screen would make, shared
// through StreamSearchSessionCache.
export function scheduleContinueWatchingRestPrefetch(screen, { load = loadPrefetch } = {}) {
  const item = focusedItem(screen);
  if (
    !item ||
    // Not out yet, or an id that the details page may still translate.
    (item.isNextUp && item.hasAired === false) ||
    /^tmdb:/i.test(item.contentId) ||
    isCloudContinueWatchingItem(item) ||
    continueWatchingClickOpensDetails(screen.layoutPrefs?.continueWatchingClickAction, item)
  ) {
    cancelContinueWatchingRestPrefetch(screen);
    return false;
  }
  const key = itemKey(item);
  // Home renders several times while it loads; the same card keeps its count.
  if (screen.continueWatchingRestKey === key) return false;
  cancelContinueWatchingRestPrefetch(screen);
  screen.continueWatchingRestKey = key;
  screen.continueWatchingRestTimer = setTimeout(() => {
    screen.continueWatchingRestTimer = null;
    const current = focusedItem(screen);
    if (
      !current ||
      itemKey(current) !== key ||
      Router.getCurrentScreen?.() !== screen ||
      globalThis.document?.hidden
    ) {
      screen.continueWatchingRestKey = "";
      return;
    }
    load()
      .then(({ prefetchContinueWatchingPlayback }) =>
        prefetchContinueWatchingPlayback({
          autoOpenContinueWatching: true,
          itemId: current.contentId,
          itemType: current.type,
          resumeVideoId: current.videoId || null,
          resumeSeason: current.season ?? null,
          resumeEpisode: current.episode ?? null
        })
      )
      .catch((error) => console.warn("Continue Watching prefetch failed", error));
  }, CONTINUE_WATCHING_REST_MS);
  return true;
}
