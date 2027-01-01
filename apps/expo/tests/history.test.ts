import assert from 'node:assert/strict'
import { test } from 'node:test'

import { historySize, historyStart, historyStep } from '../src/domain/history.ts'

test('History starts at the end, but a linked or unread message can be anywhere', () => {
  for (const length of [0, 1, historySize, historySize + 1, 2000]) {
    assert.equal(historyStart(length), Math.max(0, length - historySize))
    assert.equal(historyStart(length, -1), historyStart(length))
    for (let target = 0; target < length; target++) {
      const first = historyStart(length, target)
      assert.ok(first >= 0 && first <= target && target < first + historySize)
      if (first > 0) assert.ok(first + historySize <= length)
    }
  }
  assert.equal(historyStart(1000, 200), 200 - historyStep)
})
