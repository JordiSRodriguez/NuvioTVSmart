// Opens the last profile while the profile-lock answer is still on its way.
// The startup splash covers the screen and the remote stays blocked until the
// answer arrives or the wait ends, so nothing of the profile is shown earlier
// than before; only the time spent waiting is used to build Home.
export async function enterBehindSplash({
  enter,
  lockStatePull,
  timeoutMs,
  isLocked,
  openPicker,
  holdSplash,
  releaseSplash
}) {
  holdSplash();
  let entry;
  try {
    entry = Promise.resolve(enter());
  } catch (error) {
    entry = Promise.reject(error);
  }
  const settledEntry = entry.catch(() => {});

  const requirePin = async (pinStates) => {
    if (!isLocked(pinStates)) return false;
    // The entry still has a navigation to finish; opening the picker first
    // would let that navigation replace it.
    await settledEntry;
    await openPicker(pinStates);
    return true;
  };

  let timer = null;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(undefined), timeoutMs);
  });
  const answer = Promise.resolve(lockStatePull).catch(() => ({}));
  try {
    const pinStates = await Promise.race([answer, timeout]);
    if (pinStates === undefined) {
      void answer.then(requirePin).catch(() => {});
    } else {
      await requirePin(pinStates);
    }
  } finally {
    clearTimeout(timer);
    releaseSplash();
  }
  await entry;
}
