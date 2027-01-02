import { useImperativeHandle, useLayoutEffect, useMemo, useRef, type KeyboardEvent } from 'react'

import { insert, newLine, type Edit, type Selection } from '@/domain/writing'
import { writingView } from '@/domain/writing-view'

import type { InputProps } from './writing-input'

export function WritingInput({ ref, label, placeholder, value, disabled, composer, source, onEdit, onSelect, onKey, onUndo }: InputProps) {
  const plain = useRef<HTMLTextAreaElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const pending = useRef<Selection | null>(null)
  const lastTyped = useRef<number | undefined>(undefined)
  const model = useMemo(() => writingView(source ? '' : value), [source, value])
  const rich = model.styled

  function visibleSelection() {
    const field = view.current, selection = window.getSelection()
    if (!field || !selection?.rangeCount || !field.contains(selection.anchorNode) || !field.contains(selection.focusNode)) return
    const range = selection.getRangeAt(0)
    const pre = range.cloneRange()
    pre.selectNodeContents(field)
    pre.setEnd(range.startContainer, range.startOffset)
    const start = pre.toString().length
    return { start, end: start + range.toString().length }
  }

  function selection() {
    const field = plain.current
    if (!rich && field) return { start: field.selectionStart, end: field.selectionEnd }
    const selected = visibleSelection()
    return selected && { start: model.original(selected.start), end: model.original(selected.end) }
  }
  function remember() {
    const current = selection()
    if (current) onSelect(current)
  }

  function select({ start, end }: Selection) {
    const field = view.current
    if (!rich || !field) {
      plain.current?.focus({ preventScroll: true })
      plain.current?.setSelectionRange(start, end)
      return
    }
    const point = (index: number): [Node, number] => {
      const pos = model.display(index)
      const i = model.parts.findIndex(p => pos <= p.end)
      return i < 0 ? [field, 0] : [field.childNodes[i].firstChild!, pos - model.parts[i].start]
    }
    field.focus({ preventScroll: true })
    const s = window.getSelection()
    s?.setBaseAndExtent(...point(start), ...point(end))
    if (s?.isCollapsed && s.rangeCount) {
      const caret = s.getRangeAt(0).getBoundingClientRect(), box = field.getBoundingClientRect()
      if (end === value.length && value.endsWith('\n')) field.scrollTop = field.scrollHeight
      else if (caret.height && caret.bottom > box.bottom) field.scrollTop += caret.bottom - box.bottom + 5
      else if (caret.height && caret.top < box.top) field.scrollTop -= box.top - caret.top + 5
    }
  }
  useImperativeHandle(ref, () => ({ select }))

  // The DOM is only a projection. Never parse markup from pasted or stored content.
  useLayoutEffect(() => {
    const field = view.current
    if (field && rich) {
      const nodes = model.parts.map(part => {
        const node = document.createElement(part.tag)
        if (part.style) node.className = part.style
        if (part.href) node.title = part.href
        node.textContent = part.content
        return node
      })
      if (value.endsWith('\n')) nodes.push(document.createElement('br'))
      field.replaceChildren(...nodes)
    }
    if (pending.current) {
      select(pending.current)
      pending.current = null
    }
    // Redraw only on a source edit, never on a background workspace sync.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model])

  function update(edit: Edit) {
    if (disabled) return
    lastTyped.current = edit.selection.end
    if (edit.text !== value) pending.current = edit.selection
    onEdit(edit)
  }
  function modified() {
    const field = view.current
    if (!field || composing.current) return
    const next = field.textContent ?? ''
    if (next !== model.text) update(model.edit(next, visibleSelection()?.end ?? next.length, lastTyped.current))
  }

  function keyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || composing.current || disabled) return
    const key = event.key, modifier = event.ctrlKey || event.metaKey
    const range = selection()
    if (!range) return
    remember()
    if (key.startsWith('Arrow') || modifier) lastTyped.current = undefined
    if (!event.shiftKey && onKey(key, modifier)) {
      event.preventDefault()
    } else if (key === 'Enter' && rich) {
      event.preventDefault()
      update(event.shiftKey ? insert(value, range, '\n') : newLine(value, range))
    } else if (key.toLowerCase() === 'z' && modifier) {
      event.preventDefault()
      onUndo(event.shiftKey)
    }
  }

  const common = {
    'aria-label': label, 'data-testid': composer ? 'composer' : label, className: 'writing-input',
    onKeyDown: keyDown, onSelect: remember, onBlur: remember, onPointerDown: () => { lastTyped.current = undefined }
  }
  return rich ? (
    <div {...common} ref={view} role="textbox" aria-multiline="true" aria-disabled={disabled}
      contentEditable={disabled ? false : 'plaintext-only'} onInput={modified}
      onCompositionStart={() => { composing.current = true }}
      onCompositionEnd={() => { composing.current = false; modified() }}
      onPaste={event => {
        event.preventDefault()
        const range = selection()
        if (range) update(insert(value, range, event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')))
      }} />
  ) : (
    <textarea {...common} ref={plain} value={value} rows={composer ? Math.min(8, value.split('\n').length) : 7}
      placeholder={placeholder} disabled={disabled} maxLength={100000} onChange={event => {
        const field = event.currentTarget
        update({ text: field.value, selection: { start: field.selectionStart, end: field.selectionEnd } })
      }} />
  )
}
