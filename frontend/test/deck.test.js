import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deckEmptyMessage } from '../src/lib/deck.js'

test('empty demo deck explains that simulated signals are on the globe', () => {
  assert.equal(deckEmptyMessage('mock'), 'No live signals in this demo. Explore simulated signals on the globe.')
})

test('empty live or not-yet-known deck retains the filter wording', () => {
  assert.equal(deckEmptyMessage('live'), 'Nothing matches these filters right now.')
  assert.equal(deckEmptyMessage(undefined), 'Nothing matches these filters right now.')
})
