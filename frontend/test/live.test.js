import { afterEach, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

// A page that can be hidden, a network that answers what the test wants, and a clock it controls.
const pageEvents = {}
globalThis.document = {
  hidden: false,
  addEventListener: (type, fn) => {
    pageEvents[type] = fn
  },
}
globalThis.window = {
  addEventListener: (type, fn) => {
    pageEvents[type] = fn
  },
}

class FakeStream {
  static all = []
  constructor(url) {
    this.url = url
    this.on = {}
    FakeStream.all.push(this)
  }
  addEventListener(type, fn) {
    this.on[type] = fn
  }
  close() {
    this.closed = true
  }
  say(type, data) {
    this.on[type]({ type, data: JSON.stringify(data) })
  }
}
globalThis.EventSource = FakeStream

let requests = []
let answer // (request) -> Response | Error | null (null: no answer yet; use request.reply later)
globalThis.fetch = (url, { signal }) =>
  new Promise((resolve, reject) => {
    const request = { url, at: Date.now(), signal, reply: resolve, fail: reject }
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    requests.push(request)
    const result = answer(request)
    if (result instanceof Error) reject(result)
    else if (result) resolve(result)
  })
const json = (body, init) => new Response(JSON.stringify(body), init)

const { Resource, retryDelay } = await import('../src/lib/live.js')
const { connection, createConnection, phaseOf } = await import('../src/lib/connection.js')

/** Let promises settle, then move the clock, in steps small enough for timers that set timers. */
async function pass(ms) {
  for (let left = ms; left > 0; left -= 250) {
    mock.timers.tick(Math.min(250, left))
    for (let i = 0; i < 12; i += 1) await null
  }
}
const settle = async () => {
  for (let i = 0; i < 12; i += 1) await null
}

let stops = []
let clock = 1_800_000_000_000
/** Subscribe like a component does; remembers what it was shown. */
function watch(resource) {
  const shown = []
  stops.push(resource.subscribe(() => shown.push(resource.getState())))
  return shown
}

beforeEach(() => {
  clock += 3_600_000 // every test starts an hour after the one before
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: clock })
  requests = []
  FakeStream.all = []
  document.hidden = false
  answer = () => json({ n: 1 })
})
afterEach(() => {
  stops.forEach((stop) => stop())
  stops = []
  mock.timers.reset()
})

test('phase: one failed request is not "reconnecting"; a long gap is', () => {
  const at = (facts, now) => phaseOf({ offlineSince: null, okAt: null, waitingSince: null, ...facts }, now)
  const min = 60_000
  assert.equal(at({}, 0), 'connecting')
  assert.equal(at({ waitingSince: 0 }, 1_000), 'connecting')
  assert.equal(at({ waitingSince: 0 }, 6_000), 'waking', 'the first answer takes long: the server is starting')
  assert.equal(at({ waitingSince: 0 }, 3 * min), 'reconnecting', 'nothing takes that long to start')
  assert.equal(at({ okAt: 0 }, min), 'live')
  assert.equal(at({ okAt: 0, waitingSince: 1_000 }, 10_000), 'live', 'a gap of a few seconds')
  assert.equal(at({ okAt: 0, waitingSince: 1_000 }, 25_000), 'reconnecting')
  assert.equal(at({ okAt: 0, waitingSince: 30 * min }, 30 * min + 1_000), 'live', 'back after half an hour')
  assert.equal(at({ okAt: 0, waitingSince: 30 * min }, 30 * min + 6_000), 'waking', 'it had time to fall asleep')
  assert.equal(at({ okAt: 0, offlineSince: min }, min + 3_000), 'live', 'changing from Wi-Fi to mobile data')
  assert.equal(at({ okAt: 0, offlineSince: min }, min + 6_000), 'offline')
})

test('connection: an answer to anyone clears the alarm, and a dropped question raises none', async () => {
  const c = createConnection()
  let changes = 0
  c.subscribe(() => {
    changes += 1
  })
  c.asked('a')
  c.answered()
  assert.equal(c.getPhase(), 'live')
  c.asked('a')
  c.dropped('a') // the view that asked was closed
  await pass(60_000)
  assert.equal(c.getPhase(), 'live')
  c.asked('b')
  await pass(19_000)
  assert.equal(c.getPhase(), 'live')
  await pass(2_000)
  assert.equal(c.getPhase(), 'reconnecting')
  c.answered()
  assert.equal(c.getPhase(), 'live')
  assert.equal(changes, 3, 'connecting -> live -> reconnecting -> live, and nothing in between')
  c.network(false)
  await pass(3_000)
  assert.equal(c.getPhase(), 'live')
  await pass(3_000)
  assert.equal(c.getPhase(), 'offline')
  c.answered()
  assert.equal(c.getPhase(), 'live', 'an answer beats what the browser believes')
})

test('retry delay doubles, stops growing, and is never the same for everybody', () => {
  for (let i = 0; i < 50; i += 1) {
    const [first, fourth, late] = [
      retryDelay(1, 1000, 30_000),
      retryDelay(4, 1000, 30_000),
      retryDelay(20, 1000, 30_000),
    ]
    assert.ok(first >= 750 && first <= 1250, `${first}`)
    assert.ok(fourth >= 6000 && fourth <= 10_000, `${fourth}`)
    assert.ok(late >= 22_500 && late <= 37_500, `${late}`)
  }
})

test('a blip is repaired within seconds and never shown', async () => {
  const resource = new Resource('/blip', { pollMs: 30_000 })
  const shown = watch(resource)
  await settle()
  assert.deepEqual(resource.getState().data, { n: 1 })

  let failures = 2
  answer = () => (failures-- > 0 ? new TypeError('Failed to fetch') : json({ n: 2 }))
  await pass(30_000 + 5_000)
  assert.deepEqual(resource.getState().data, { n: 2 })
  assert.ok(
    shown.every((s) => s.error === null),
    'no error was ever shown',
  )
  assert.equal(connection.getPhase(), 'live')
  assert.equal(requests.length, 4, 'first load, then one check with two quick repeats')
})

test('a real outage is shown after a while, keeps the last data, and clears by itself', async () => {
  const resource = new Resource('/outage', { pollMs: 30_000 })
  watch(resource)
  await settle()
  answer = () => json({ error: 'bad gateway' }, { status: 502 })
  await pass(30_000 + 10_000)
  assert.equal(resource.getState().error, null, 'ten seconds in: still quiet')
  assert.equal(connection.getPhase(), 'live')
  await pass(35_000)
  assert.equal(resource.getState().error, 'HTTP 502')
  assert.equal(connection.getPhase(), 'reconnecting')
  assert.deepEqual(resource.getState().data, { n: 1 }, 'the last good data stays')
  answer = () => json({ n: 3 })
  await pass(38_000)
  assert.equal(resource.getState().error, null)
  assert.equal(connection.getPhase(), 'live')
})

test('a wrong question is reported at once; "too many requests" waits as long as it is told', async () => {
  answer = () => json({ error: 'bad lat' }, { status: 400 })
  const wrong = new Resource('/wrong', { pollMs: 30_000 })
  watch(wrong)
  await settle()
  assert.equal(wrong.getState().error, 'HTTP 400')
  assert.equal(connection.getPhase(), 'live', 'the server is there')
  stops.pop()()

  requests = []
  answer = () => json({ error: 'slow down' }, { status: 429, headers: { 'Retry-After': '12' } })
  watch(new Resource('/busy', { pollMs: 30_000 }))
  await pass(11_000)
  assert.equal(requests.length, 1)
  await pass(2_000)
  assert.equal(requests.length, 2)
})

test('news during a slow request does not cut it off; it asks once more afterwards', async () => {
  answer = () => null
  const resource = new Resource('/slow', { pollMs: 60_000, push: true })
  watch(resource)
  const [stream] = FakeStream.all
  stream.say('hello', { boot: 'a', version: 1, heartbeatMs: 20_000 })
  for (let version = 2; version < 8; version += 1) {
    stream.say('update', { boot: 'a', version })
    await pass(2_000)
  }
  assert.equal(requests.length, 1)
  assert.equal(requests[0].signal.aborted, false)
  answer = () => json({ n: 9 })
  requests[0].reply(json({ n: 8 }))
  await settle()
  assert.deepEqual(resource.getState().data, { n: 8 })
  await pass(1_000)
  assert.equal(requests.length, 2)
  assert.deepEqual(resource.getState().data, { n: 9 })
})

test('a sleeping server: gives up on a silent request, asks again, and says it is waking', async () => {
  answer = () => null
  const resource = new Resource('/asleep', { pollMs: 30_000 })
  watch(resource)
  await pass(1_000)
  assert.notEqual(connection.getPhase(), 'waking', 'not after a second')
  await pass(26_000)
  assert.equal(connection.getPhase(), 'waking')
  assert.equal(requests.length, 2)
  assert.ok(requests[0].signal.aborted)
  requests[1].reply(json({ n: 1 }))
  await settle()
  assert.equal(connection.getPhase(), 'live')
  assert.deepEqual(resource.getState().data, { n: 1 })
})

test('stream: polls rarely while it works, refetches only for news, and replaces a dead one', async () => {
  const resource = new Resource('/pushed', { pollMs: 30_000, push: true })
  watch(resource)
  await settle()
  const first = FakeStream.all.at(-1)
  first.say('hello', { boot: 'b', version: 5, heartbeatMs: 20_000 })
  await pass(9_000)
  const start = requests.length // the first load, and one after the first hello
  const beat = async (stream, times) => {
    for (let i = 0; i < times; i += 1) {
      await pass(20_000)
      stream.say('ping', { boot: 'b', version: 5 })
    }
  }
  await beat(first, 4)
  assert.equal(requests.length, start, 'pings are not news')

  first.say('update', { boot: 'b', version: 6 })
  await pass(1_000)
  assert.equal(requests.length, start + 1)

  await pass(51_000) // two and a half beats of silence
  assert.ok(first.closed)
  await pass(4_000)
  const second = FakeStream.all.at(-1)
  assert.notEqual(second, first)
  const before = requests.length
  second.say('hello', { boot: 'b', version: 6, heartbeatMs: 20_000 })
  await pass(1_000)
  assert.equal(requests.length, before, 'nothing changed meanwhile')
  second.onerror() // the server restarted
  await pass(4_000)
  FakeStream.all.at(-1).say('hello', { boot: 'c', version: 1, heartbeatMs: 20_000 })
  await pass(9_000)
  assert.ok(requests.length > before, 'a new server run is news')
})

test('news is not lost when the stream breaks right after it', async () => {
  watch(new Resource('/news', { pollMs: 60_000, push: true }))
  await settle()
  const stream = FakeStream.all.at(-1)
  stream.say('hello', { boot: 'n', version: 1, heartbeatMs: 20_000 })
  await pass(12_000)
  const before = requests.length
  stream.say('update', { boot: 'n', version: 2 })
  stream.onerror()
  await pass(9_000) // the minimum gap between two refreshes is 8 s
  assert.equal(requests.length, before + 1)
})

test('news does not delay the quick repeat after a failure', async () => {
  watch(new Resource('/repeat', { pollMs: 60_000, push: true }))
  await settle()
  const stream = FakeStream.all.at(-1)
  stream.say('hello', { boot: 'r', version: 1, heartbeatMs: 20_000 })
  await pass(18_000)
  answer = () => new TypeError('Failed to fetch')
  const before = requests.length
  stream.say('update', { boot: 'r', version: 2 })
  await pass(250)
  assert.equal(requests.length, before + 1)
  stream.say('update', { boot: 'r', version: 3 })
  await pass(1_250)
  assert.equal(requests.length, before + 2)
})

test('when the server is back, everyone who failed asks again at once', async () => {
  answer = () => json({ error: 'starting' }, { status: 503 })
  const all = ['/a', '/b', '/c'].map((url) => new Resource(url, { pollMs: 60_000 }))
  all.forEach(watch)
  await pass(40_000)
  answer = () => json({ n: 5 })
  const back = Date.now()
  while (!all.some((r) => r.getState().data)) await pass(250)
  await pass(500)
  assert.ok(
    all.every((r) => r.getState().data),
    'one answer brings all of them back',
  )
  assert.ok(Date.now() - back < 20_000)
})

test('hidden: no requests and no stream; on return it asks at once, with fresh patience', async () => {
  const resource = new Resource('/hidden', { pollMs: 30_000, push: true })
  watch(resource)
  await settle()
  answer = () => new TypeError('Failed to fetch')
  await pass(31_000)
  document.hidden = true
  pageEvents.visibilitychange()
  assert.ok(FakeStream.all.at(-1).closed)
  const before = requests.length
  await pass(300_000)
  assert.equal(requests.length, before)
  assert.notEqual(connection.getPhase(), 'offline')

  document.hidden = false
  pageEvents.visibilitychange()
  assert.equal(connection.getPhase(), 'live')
  answer = () => json({ n: 7 })
  await pass(500)
  assert.deepEqual(resource.getState().data, { n: 7 })
})
