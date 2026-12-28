// Is the server there? One answer for the whole page, worked out from every request it makes, so
// that a single request that fails does not make the page cry "Reconnecting…".
//
//   connecting     asked for the first time a moment ago
//   waking         the server may have been asleep (free hosting stops it when nobody visits)
//   live           it answers; a short gap is ridden out in silence
//   reconnecting   no answer for a while; still trying
//   offline        this device has no network

import { useSyncExternalStore } from 'react'

const SLOW_MS = 5_000 // a server that is awake has answered, and a phone has changed networks, long before this
export const PATIENCE_MS = 20_000 // no alarm before this: most gaps are over in a few seconds
const CAN_SLEEP_AFTER_MS = 10 * 60_000 // it only goes to sleep when it has not been used for a while
const WAKING_TAKES_MS = 120_000 // usually about a minute

/**
 * @param facts { offlineSince, okAt, waitingSince }  epoch ms or null. waitingSince: when the oldest
 *              question that is still without an answer was asked
 */
export function phaseOf({ offlineSince, okAt, waitingSince }, now) {
  if (offlineSince !== null && now - offlineSince >= SLOW_MS) return 'offline'
  if (waitingSince === null) return okAt === null ? 'connecting' : 'live'
  const waited = now - waitingSince
  const mayBeAsleep = okAt === null || waitingSince - okAt > CAN_SLEEP_AFTER_MS
  if (mayBeAsleep && waited >= SLOW_MS && waited < WAKING_TAKES_MS) return 'waking'
  if (okAt === null && waited < SLOW_MS) return 'connecting'
  return waited < PATIENCE_MS ? 'live' : 'reconnecting'
}

export function createConnection() {
  const waiting = new Map() // who asked -> since when
  const listeners = new Set()
  let offlineSince = globalThis.navigator?.onLine === false ? 0 : null
  let okAt = null
  let timer = null
  let phase = offlineSince === null ? 'connecting' : 'offline'

  function update() {
    clearTimeout(timer)
    timer = waiting.size || offlineSince !== null ? setTimeout(update, 1000) : null // the phase also changes just by waiting
    const next = phaseOf(
      { offlineSince, okAt, waitingSince: waiting.size ? Math.min(...waiting.values()) : null },
      Date.now(),
    )
    if (next === phase) return
    phase = next
    listeners.forEach((fn) => fn())
  }

  return {
    getPhase: () => phase,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    /** `who` sent a request. Asking again after a failure keeps the first time. */
    asked(who) {
      if (!waiting.has(who)) waiting.set(who, Date.now())
      update()
    },
    /** The server answered somebody, so it is there: that goes for everyone who is waiting. */
    answered() {
      okAt = Date.now()
      offlineSince = null // whatever the browser thinks
      waiting.clear()
      update()
    },
    /** `who` no longer wants to know. */
    dropped(who) {
      waiting.delete(who)
      update()
    },
    /** The page comes back from the background: earlier failures say nothing about now. */
    resumed() {
      waiting.clear()
      update()
    },
    network(isUp) {
      offlineSince = isUp ? null : Date.now()
      waiting.clear()
      update()
    },
  }
}

export const connection = createConnection()

export const useConnection = () => useSyncExternalStore(connection.subscribe, connection.getPhase)
