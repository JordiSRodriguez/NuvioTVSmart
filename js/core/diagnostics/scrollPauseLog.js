// Test build for #2633 and #2526: one line per Home move with what ran during the slide.
// Lines go to Settings > About > Console debug through console.warn.
const RECORD_MS = 500;
const SLOW_CALLBACK_MS = 12;
const nativeTimeout = globalThis.setTimeout.bind(globalThis);
const nativeFrame = globalThis.requestAnimationFrame?.bind(globalThis);
let record = null;
let moveCount = 0;

function describe(callback) {
  return callback.name || String(callback).replace(/\s+/g, " ").slice(0, 50);
}

function timed(kind, callback) {
  if (typeof callback !== "function") return callback;
  return function timedCallback(...args) {
    if (!record) return callback.apply(this, args);
    const startedAt = performance.now();
    try {
      return callback.apply(this, args);
    } finally {
      const elapsed = performance.now() - startedAt;
      if (record && elapsed >= SLOW_CALLBACK_MS) {
        record.slow.push(
          `${kind} ${Math.round(elapsed)}@${Math.round(startedAt - record.at)} ${describe(callback)}`
        );
      }
    }
  };
}

if (nativeFrame) {
  globalThis.setTimeout = (callback, ...rest) => nativeTimeout(timed("timer", callback), ...rest);
  globalThis.requestAnimationFrame = (callback) => nativeFrame(timed("frame", callback));
}

function widestGap(times) {
  let gap = 0;
  let from = 0;
  for (let index = 1; index < times.length; index += 1) {
    if (times[index] - times[index - 1] > gap) {
      gap = times[index] - times[index - 1];
      from = times[index - 1];
    }
  }
  return `${Math.round(gap)}@${Math.round(from)}`;
}

function describeImages(row) {
  const images = Array.from(row?.querySelectorAll?.("img.content-poster") || []);
  const loaded = images.filter((image) => image.complete && image.naturalWidth > 0);
  const largest = loaded.reduce(
    (best, image) => (image.naturalWidth > (best?.naturalWidth || 0) ? image : best),
    null
  );
  return `${loaded.length}/${images.length}${largest ? ` ${largest.naturalWidth}x${largest.naturalHeight}` : ""}`;
}

export function recordHomeMove(target, direction, wasExpanded) {
  if (!nativeFrame || !direction) return;
  const row = target?.closest?.(".home-row");
  const vertical = direction === "up" || direction === "down";
  const scroller = vertical
    ? target?.closest?.(".home-modern-rows-viewport")
    : target?.closest?.(".home-track");
  if (!row || !scroller) return;
  moveCount += 1;
  const own = {
    at: performance.now(),
    slow: [],
    frames: [0],
    beats: [0],
    steps: [],
    worst: { total: 0, layout: 0, at: 0 }
  };
  record = own;
  const label = `#${moveCount} ${direction} expanded=${wasExpanded ? 1 : 0} iframes=${document.querySelectorAll("iframe").length}`;
  const images = `row ${describeImages(row)}, next ${describeImages(row.nextElementSibling)}`;
  let lastPosition = null;
  const elapsed = () => performance.now() - own.at;
  const onFrame = () => {
    if (record !== own) return;
    const now = elapsed();
    own.frames.push(now);
    const position = Math.round(vertical ? scroller.scrollTop : scroller.scrollLeft);
    if (position !== lastPosition) own.steps.push(`${Math.round(now)}:${position}`);
    lastPosition = position;
    // The message arrives once the browser has finished this frame, so the time
    // left after the layout is spent painting and building layers.
    const layoutMs = performance.now() - own.at - now;
    const painted = new MessageChannel();
    painted.port1.onmessage = () => {
      const total = elapsed() - now;
      if (total > own.worst.total) own.worst = { total, layout: layoutMs, at: now };
      painted.port1.close();
    };
    painted.port2.postMessage(0);
    if (now < RECORD_MS) nativeFrame(onFrame);
  };
  const onBeat = () => {
    if (record !== own) return;
    const now = elapsed();
    own.beats.push(now);
    if (now < RECORD_MS) {
      nativeTimeout(onBeat, 8);
      return;
    }
    record = null;
    console.warn(
      `[2633] ${label} | frame gap ${widestGap(own.frames)} | page gap ${widestGap(own.beats)} | worst render ${Math.round(own.worst.total)}@${Math.round(own.worst.at)} layout ${Math.round(own.worst.layout)} | steps ${own.steps.join(" ")} | slow ${own.slow.join("; ") || "none"} | images ${images}`
    );
  };
  nativeFrame(onFrame);
  nativeTimeout(onBeat, 8);
}
