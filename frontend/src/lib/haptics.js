// Small vibrations on phones that support them (Android). iOS Safari has no vibration API, and a
// blocked call must never break the tap that asked for it.
const vibrate = (pattern) => {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* not allowed here */
  }
}

export const tick = () => vibrate(6)
export const thump = () => vibrate(14)
/** Two heartbeats: lub-dub, lub-dub. */
export const heartbeat = () => vibrate([22, 90, 36, 420, 22, 90, 36])
