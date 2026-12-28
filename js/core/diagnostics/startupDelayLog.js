// Test build for #472: records what happens between AVPlay starting (audible) and
// the loading screen leaving. Lines go to Settings > Console debug through console.warn.
const SLOW_MS = 100;
const PAGE_CHECK_MS = 100;
const PAGE_BLOCK_MS = 300;
const TAIL_MS = 8000;
const KEY_CALLS = ["open", "prepareAsync", "play", "pause", "seekTo", "stop"];
const LISTENER_EVENTS = ["onbufferingstart", "onbufferingcomplete", "onerror"];
const wrapped = new WeakMap();
let native = null;
let startedAt = 0;
let endsAt = 0;
let clockSeen = false;
let watching = false;

const active = () => startedAt > 0 && Date.now() < endsAt;

function log(text) {
  console.warn(`[472] +${Date.now() - startedAt} ms ${text}`);
}

function clock() {
  try {
    return `clock ${Number(native.getCurrentTime())} ms, state ${native.getState()}`;
  } catch (_) {
    return "clock unavailable";
  }
}

function timeCallback(name, callback) {
  return function timed(...args) {
    if (!active()) return callback.apply(this, args);
    const from = Date.now();
    try {
      return callback.apply(this, args);
    } finally {
      const elapsed = Date.now() - from;
      if (elapsed >= SLOW_MS) log(`${name} ran ${elapsed} ms`);
    }
  };
}

function watchPage() {
  if (watching) return;
  watching = true;
  ["setTimeout", "requestAnimationFrame"].forEach((name) => {
    const original = globalThis[name];
    if (typeof original !== "function") return;
    globalThis[name] = function schedule(callback, ...rest) {
      if (typeof callback !== "function" || !active()) return original.call(globalThis, callback, ...rest);
      const source = callback.name || String(callback).replace(/\s+/g, " ").slice(0, 90);
      return original.call(globalThis, timeCallback(`${name} {${source}}`, callback), ...rest);
    };
  });
  let last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    const blocked = now - last - PAGE_CHECK_MS;
    last = now;
    if (active() && blocked >= PAGE_BLOCK_MS) log(`page blocked ${blocked} ms, ${clock()}`);
  }, PAGE_CHECK_MS);
  timer?.unref?.();
}

function wrapListener(listener) {
  const copy = { ...listener };
  LISTENER_EVENTS.forEach((name) => {
    const handler = listener[name];
    if (typeof handler !== "function") return;
    copy[name] = (...args) => {
      if (active()) log(`event ${name}`);
      return timeCallback(`handler ${name}`, handler)(...args);
    };
  });
  const onClock = listener.oncurrentplaytime;
  if (typeof onClock === "function") {
    copy.oncurrentplaytime = (ms) => {
      if (active() && !clockSeen && Number(ms) > 0) {
        clockSeen = true;
        log(`first clock event ${ms} ms`);
      }
      return timeCallback("handler oncurrentplaytime", onClock)(ms);
    };
  }
  return copy;
}

export function timeAvPlayCalls(target) {
  native = target;
  const known = wrapped.get(target);
  if (known) return known;
  watchPage();
  const methods = new Map();
  // An empty target: read-only native methods cannot be replaced through a proxy of the real object.
  const proxy = new Proxy(
    {},
    {
      has: (_, name) => name in target,
      get(_, name) {
        const value = target[name];
        if (typeof value !== "function" || typeof name !== "string") return value;
        if (methods.has(name)) return methods.get(name);
        const timed = (...args) => {
          if (name === "open") {
            startedAt = Date.now();
            endsAt = startedAt + 120000;
            clockSeen = false;
          }
          if (!active()) return value.apply(target, args);
          let callArgs = args;
          if (name === "setListener" && args[0]) callArgs = [wrapListener(args[0])];
          if (name === "prepareAsync") {
            callArgs = args.map((callback, index) =>
              typeof callback === "function"
                ? (...results) => {
                    log(index === 0 ? "prepared" : "prepare failed");
                    return timeCallback("handler prepared", callback)(...results);
                  }
                : callback
            );
          }
          const from = Date.now();
          const key = KEY_CALLS.includes(name);
          // The address is left out on purpose: it can hold account tokens.
          if (key) log(`${name} start`);
          try {
            return value.apply(target, callArgs);
          } finally {
            const elapsed = Date.now() - from;
            if (key || elapsed >= SLOW_MS) log(`${name} took ${elapsed} ms`);
          }
        };
        methods.set(name, timed);
        return timed;
      }
    }
  );
  wrapped.set(target, proxy);
  return proxy;
}

export function timePlayerEvent(name, dispatch) {
  return timeCallback(`player event ${name}`, dispatch)();
}

export function logLoadingScreen(visible) {
  if (!active()) return;
  log(`loading screen ${visible ? "shown" : "hidden"}, ${clock()}`);
  if (visible) return;
  endsAt = Math.min(endsAt, Date.now() + TAIL_MS);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (active()) log(`loading screen removal drawn, ${clock()}`);
    })
  );
}
