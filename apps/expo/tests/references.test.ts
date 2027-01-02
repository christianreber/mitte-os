import assert from 'node:assert/strict'
import { test } from 'node:test'

import { attachmentText } from '../src/domain/attachments.ts'
import { referenceTitle } from '../src/domain/reference-title.ts'
import { referenceQuery, references, referenceText } from '../src/domain/references.ts'
import type { Profile, WorkspaceData } from '../src/domain/types.ts'
import { editingText, splitFiles } from '../src/domain/writing-files.ts'
import { writingView } from '../src/domain/writing-view.ts'

const profile = { sperren: ['aufgaben/hidden/0', 'dokumente/restricted/-1'] } as Profile
const data = {
  konten: ['Anne Müller', 'Müller Kai', 'Müller', 'Müller Zwei'].map((name, i) =>
    ({ name, konto: i + 1, status: i < 3 ? 'aktiv' : 'inaktiv' })),
  aufgaben: [{ id: 'hidden', nummer: 11, titel: 'Müller' }, { id: 'work', nummer: 109, titel: 'Prototyp' }],
  dokumente: [{ id: 'restricted', fassungen: [{ titel: 'Müller' }] }],
  fragen: [{ id: 'q', titel: 'Plan', verlauf: [{ ergebnis: 'Beschlossen' }] }],
  projekte: [], feedback: [], teams: []
} as unknown as WorkspaceData

test('The mention menu accepts multi-word queries at the caret and ignores emails, selections and links', () => {
  const match = (text: string) => referenceQuery(text, { start: text.length, end: text.length })
  assert.deepEqual(match('Hallo @Anne Mü'), { start: 6, end: 14, query: 'Anne Mü' })
  for (const text of ['alpha@example', '[@Kim', 'https://example.org/@name', '@Test\nx', '@ x']) {
    assert.equal(match(text), undefined)
  }
  assert.equal(referenceQuery('@Kim', { start: 0, end: 4 }), undefined)
})

test('Mention results rank active members, filter moderated titles and resolve current titles by ID', () => {
  const entries = references('müller', data, profile)
  assert.deepEqual(entries.map(entry => entry.title), ['Müller', 'Müller Kai', 'Anne Müller'])
  assert.equal(referenceText(entries[0], '.'), '[@Müller](/os/mitglieder/3)')
  assert.deepEqual(references('MIT-10', data, profile).map(entry => entry.title), ['Prototyp'])
  assert.deepEqual(references('Plan', data, profile).map(entry => entry.href), ['/os/entscheidung/q'])
  assert.equal(referenceTitle('/os/wissen/restricted', data, profile), undefined)
  const edit = writingView('[@Früher](/os/mitglieder/3) [@Alt](/os/aufgabe/work)', href => referenceTitle(href, data, profile))
  assert.equal(edit.text, '@Müller Prototyp')
  assert.equal(edit.edit('@Müller ', 8).text, '[@Früher](/os/mitglieder/3) ')
})

test('File tokens follow visible order, move with edits and never enter a text-only checkpoint', () => {
  const a = { name: 'Plan.pdf', id: '0123456789abcdef', format: 'application/pdf', position: 1 }
  const b = { name: 'Bild.png', id: '0123456789abcde0', format: 'image/png', position: 1 }
  const source = editingText('AB', [b, a])
  const result = splitFiles('Text ' + source, [a, b])
  assert.equal(result.text, 'Text AB')
  assert.deepEqual(result.images, [{ ...b, position: 6 }, { ...a, position: 6 }])
  assert.deepEqual(splitFiles(source.replace(attachmentText(b), ''), [b, a]), { text: 'AB', images: [a] })
  for (const text of ['**AB**', '*AB*', '[AB](https://mitte.de)']) {
    const model = writingView(text)
    const inserted = model.insertMedia(model.original(1), attachmentText(a))
    const preview = writingView(inserted.text)
    assert.equal(preview.parts.find(part => part.media)?.media?.id, a.id)
    assert.equal(preview.text.replace('\n', ''), 'A\uFFFCB')
    assert.equal(editingText(splitFiles(inserted.text, [a]).text, splitFiles(inserted.text, [a]).images), inserted.text)
  }
})
