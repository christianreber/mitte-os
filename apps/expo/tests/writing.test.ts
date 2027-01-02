import assert from 'node:assert/strict'
import { test } from 'node:test'

import { format, linkText, movePosition, newLine } from '../src/domain/writing.ts'
import { writingView } from '../src/domain/writing-view.ts'

const all = (text: string) => ({ start: 0, end: text.length })
const at = (start: number) => ({ start, end: start })

test('Formatting keeps structural marks, whitespace and selected text', () => {
  const text = '# Hallo \n- Welt\n\n> Ein Beispiel'
  const bold = format(text, all(text), 'bold')
  assert.equal(bold.text, '# **Hallo** \n- **Welt**\n\n> **Ein Beispiel**')
  assert.equal(format(bold.text, bold.selection, 'bold').text, text)
  assert.equal(format('**Text**', { start: 2, end: 6 }, 'bold').text, 'Text')
  const list = format('A\nB', all('A\nB'), 'list')
  assert.equal(list.text, '- A\n- B')
  assert.equal(format(list.text, list.selection, 'list').text, 'A\nB')
  assert.equal(newLine('9. A', at(4)).text, '9. A\n10. ')
  assert.equal(newLine('- A\n- ', at(6)).text, '- A\n')
})

test('Link insertion restricts schemes and escapes Markdown syntax', () => {
  for (const address of ['javascript:1', 'data:text/html,test', '//evil.test', 'https://?', '/os/\\evil', 'https://a.org/\nx']) {
    assert.equal(linkText('Link', address), undefined)
  }
  assert.equal(linkText('A [B]', 'https://mitte.de/(test)'), '[A \\[B\\]](https://mitte.de/%28test%29)')
  assert.equal(linkText('@Kim', '/os/mitglieder/1'), '[@Kim](/os/mitglieder/1)')
})

test('Editing preserves unrelated Markdown, code, member IDs and file references', () => {
  const suffix = '\n~~~\n**literal**\n~~~\n![](bild:0123456789abcdef)'
  const view = writingView('**Hallo** [@Kim](/os/mitglieder/1)' + suffix)
  const visible = '\n~~~\n**literal**\n~~~\n\uFFFC'
  assert.equal(view.text, 'Hallo @Kim' + visible)
  assert.equal(view.edit('Halo @Kim' + visible, 2).text, '**Halo** [@Kim](/os/mitglieder/1)' + suffix)
  // A partial deletion must never leave the tail of a name pointing at a member ID.
  assert.equal(view.edit('Him' + visible, 1).text, '**H**' + suffix)
  assert.equal(view.original(view.display(4)), 4)
  assert.equal(writingView('[A](javascript:1)').styled, false)
  assert.equal(writingView('<em>html</em>').styled, false)
})

test('Replacing visible text preserves partially selected links and emphasis, including across newlines', () => {
  const view = writingView('[Ein Bild](https://beispiel.de) und **Hallo**')
  const result = view.replace({ start: 1, end: view.text.length - 1 }, 'Test')
  assert.equal(result.text, '[E](https://beispiel.de)Test**o**')
  assert.equal(writingView(result.text).display(result.selection.start), 5)
  assert.equal(writingView('**Hallo**').replace(at(2), '\n').text, '**Ha**\n**llo**')
  assert.equal(writingView('**Hallo**').replace({ start: 1, end: 4 }, 'i').text, '**Hio**')
})

test('Typing replaces the selected placeholder and retains its style until a space', () => {
  const start = format('', at(0), 'bold')
  assert.equal(start.text.slice(start.selection.start, start.selection.end), 'Text')
  const first = writingView(start.text).edit('A', 1)
  const second = writingView(first.text).edit('Ab', 2, first.selection.end)
  assert.equal(second.text, '**Ab**')
  assert.equal(writingView(second.text).edit('Ab ', 3, second.selection.end).text, '**Ab** ')
})

test('Typing with a style switched on joins words and leaves no marks behind', () => {
  let source = 'Ein ', caret = 4, mark: string | undefined = '**'
  const type = (text: string) => {
    for (const letter of text) {
      const view = writingView(source), at = view.display(caret)
      const edit = view.edit(view.text.slice(0, at) + letter + view.text.slice(at), at + 1, caret, mark)
      source = edit.text
      caret = edit.selection.end
    }
  }
  type('sehr wichtiger')
  assert.equal(source, 'Ein **sehr wichtiger**')
  // Switching off moves the cursor behind the closing mark.
  mark = undefined
  caret = source.length
  type(' Punkt')
  assert.equal(source, 'Ein **sehr wichtiger** Punkt')
  mark = '*'
  type(' hier')
  assert.equal(source, 'Ein **sehr wichtiger** Punkt *hier*')
})

test('File positions move when preceding text changes', () => {
  assert.equal(movePosition('A B', 'Hallo A B', 2), 8)
  assert.equal(movePosition('Hallo A B', 'A B', 8), 2)
  assert.equal(movePosition('A B', 'A BC', 2), 2)
  assert.equal(movePosition('A B', '', 2), 0)
})
