import assert from 'node:assert/strict'
import { test } from 'node:test'

import { isPlaybackPath } from '../src/domain/playback.ts'
import { nativeLayoutStep, paneLayout } from '../src/theme/layout.ts'

test('Touch layouts split only when both columns fit in the safe area at the current font size', () => {
  const insets = { left: 18, right: 12 }
  const layout = (width: number, scale = 1) => paneLayout(nativeLayoutStep(width, insets, scale), false)
  assert.equal(layout(662).split, false)
  assert.equal(layout(662, 0.8).split, false)
  assert.deepEqual(layout(663), { size: 'phone', split: true, wideRows: false })
  assert.equal(layout(789, 1.2).split, false)
  assert.equal(layout(790, 1.2).split, true)
  assert.equal(layout(849).wideRows, false)
  assert.deepEqual(layout(850), { size: 'duo', split: true, wideRows: true })
  assert.equal(layout(1130).size, 'desktop')
  assert.equal(layout(420).split, false)
  assert.equal(paneLayout(819, true).split, false)
  assert.equal(paneLayout(820, true).split, true)
})

test('Native playback accepts only exact recording and attachment paths without credentials', () => {
  const id = '1c38f64d-6cf4-4a80-82aa-58b2ef7d9603'
  const recording = `/api/termine/${id}/aufnahme/${id}.mp4`
  const attachment = '/api/bilder/aabbccdd00112233'
  for (const path of [recording, attachment]) {
    assert.equal(isPlaybackPath(path), true)
    for (const invalid of ['https://example.test' + path, '//' + path, path + '?token=x', path + '#x',
      path + '/../../profile', path.slice(0, -1), path.replace('/api/', '/api/%2e%2e/')]) {
      assert.equal(isPlaybackPath(invalid), false)
    }
  }
  assert.equal(isPlaybackPath(recording.replace(id, 'room')), false)
  assert.equal(isPlaybackPath(recording.replace('.mp4', '/mp4')), false)
})
