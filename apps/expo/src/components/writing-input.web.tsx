import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'

import { useWorkspace } from '@/data/workspace'
import { referenceTitle } from '@/domain/reference-title'
import { insert, newLine, type Edit, type Selection } from '@/domain/writing'
import { writingView } from '@/domain/writing-view'

import type { InputProps } from './writing-input'
import { WritingMedia } from './writing-media.web'

type Model = ReturnType<typeof writingView>

// Keep text nodes stable across edits and the media players mounted while typing.
function renderRuns(field: HTMLDivElement, model: Model, previous: HTMLElement[]) {
  const available = previous.slice()
  const hosts: HTMLElement[] = []
  let current = field.firstChild
  for (const part of model.parts) {
    if (part.media) {
      const id = part.media.id
      const index = available.findIndex(node => node.dataset.media === id)
      const host = index < 0 ? document.createElement('span') : available.splice(index, 1)[0]!
      host.contentEditable = 'false'
      host.className = 'inline-media'
      host.dataset.media = id
      if (host !== current) field.insertBefore(host, current)
      current = host.nextSibling
      hosts.push(host)
      continue
    }
    let node: HTMLElement
    if (current instanceof HTMLElement && current.localName === part.tag && !current.dataset.media) node = current
    else {
      node = document.createElement(part.tag)
      field.insertBefore(node, current)
    }
    if (node.className !== (part.style ?? '')) node.className = part.style ?? ''
    if (node.title !== (part.href ?? '')) node.title = part.href ?? ''
    if (node.childNodes.length !== 1 || node.firstChild?.nodeValue !== part.content) node.textContent = part.content
    current = node.nextSibling
  }
  while (current) {
    const next = current.nextSibling
    current.remove()
    current = next
  }
  if (model.text.endsWith('\n') || model.parts.at(-1)?.media) field.append(document.createElement('br'))
  return hosts
}

// Count each player as one object. Cloning the DOM would reload videos on every keystroke.
function visibleText(range: Range, hosts: HTMLElement[]) {
  if (!hosts.length || range.collapsed) return range.toString()
  const text = range.cloneRange()
  let result = ''
  for (const host of hosts) {
    if (!host.isConnected || !range.intersectsNode(host)) continue
    text.setEndBefore(host)
    result += text.toString() + '\uFFFC'
    text.setStartAfter(host)
    text.setEnd(range.endContainer, range.endOffset)
  }
  return result + text.toString()
}

export function WritingInput({ ref, label, placeholder, value, disabled, composer, onEdit, onSelect, onKey, onUndo,
  images, onFiles, list, onDismiss }: InputProps) {
  const view = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const pending = useRef<Selection | null>(null)
  // Where typing continues, and the style switched on for it. Moving the cursor ends both.
  const typing = useRef<{ at: number; mark?: string } | undefined>(undefined)
  const [hosts, setHosts] = useState<HTMLElement[]>([])
  const { data, profile } = useWorkspace()
  const model = useMemo(() => writingView(value, href => referenceTitle(href, data, profile)), [value, data, profile])
  const media = model.parts.filter(p => p.media)
  const hasMedia = media.length > 0

  function visibleSelection() {
    const field = view.current, selection = window.getSelection()
    if (!field || !selection?.rangeCount || !field.contains(selection.anchorNode) || !field.contains(selection.focusNode)) return
    const range = selection.getRangeAt(0)
    const pre = range.cloneRange()
    pre.selectNodeContents(field)
    pre.setEnd(range.startContainer, range.startOffset)
    const start = visibleText(pre, hosts).length
    return { start, end: start + visibleText(range, hosts).length }
  }

  function selection() {
    const selected = visibleSelection()
    return selected && { start: model.original(selected.start, selected.start !== selected.end), end: model.original(selected.end) }
  }
  function remember() {
    const current = selection()
    if (current) onSelect(current)
  }

  function select({ start, end }: Selection) {
    const field = view.current
    if (!field) return
    const point = (index: number): [Node, number] => {
      const pos = model.display(index)
      const i = model.parts.findIndex(p => pos <= p.end)
      if (i < 0) return [field, 0]
      const part = model.parts[i]
      if (part.media) return [field, i + Number(pos === part.end)]
      return [field.childNodes[i].firstChild!, pos - part.start]
    }
    field.focus({ preventScroll: true })
    const s = window.getSelection()
    s?.setBaseAndExtent(...point(start), ...point(end))
    if (s?.isCollapsed && s.rangeCount) {
      const caret = s.getRangeAt(0).getBoundingClientRect(), box = field.getBoundingClientRect()
      if (end === value.length && (value.endsWith('\n') || hasMedia)) field.scrollTop = field.scrollHeight
      else if (caret.height && caret.bottom > box.bottom) field.scrollTop += caret.bottom - box.bottom + 5
      else if (caret.height && caret.top < box.top) field.scrollTop -= box.top - caret.top + 5
    }
  }
  useImperativeHandle(ref, () => ({ select }))

  // Use one editing surface even for an empty draft. Switching to a textarea here
  // used to lose keyboard focus after sending formatted messages.
  useLayoutEffect(() => {
    const field = view.current
    if (!field || composing.current) return
    const next = renderRuns(field, model, hosts)
    if (hosts.length !== next.length || next.some((node, i) => hosts[i] !== node)) setHosts(next)
    if (pending.current) {
      select(pending.current)
      pending.current = null
    } else if (!value) typing.current = undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model])

  function update(edit: Edit) {
    if (disabled) return
    typing.current = { at: edit.selection.end, mark: typing.current?.mark }
    if (edit.text !== value && edit.text.length <= 100000) pending.current = edit.selection
    else if (view.current) {
      renderRuns(view.current, model, hosts)
      select(edit.selection)
    }
    onEdit(edit)
  }
  function modified() {
    const field = view.current
    if (!field || composing.current) return
    const range = document.createRange()
    range.selectNodeContents(field)
    const next = visibleText(range, hosts)
    if (next !== model.text) update(model.edit(next, visibleSelection()?.end ?? next.length, typing.current?.at, typing.current?.mark))
  }

  function keyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || composing.current || disabled || event.target !== view.current) return
    const key = event.key, modifier = event.ctrlKey || event.metaKey
    const range = selection()
    if (!range) return
    onSelect(range)
    const style = modifier && !event.shiftKey && { b: '**', i: '*' }[key.toLowerCase()]
    const { mark } = typing.current ?? {}
    if (/^(?:Arrow|Home|End|Page)/.test(key) || (modifier && key.length === 1)) typing.current = undefined
    if (style && range.start === range.end && !model.parts.some(p => p.edge && p.from < range.start && range.start < p.to)) {
      event.preventDefault()
      event.stopPropagation()
      typing.current = { at: range.start, mark: mark === style ? undefined : style }
    } else if (!event.shiftKey && onKey(key, modifier)) {
      event.preventDefault()
      event.stopPropagation()
    } else if (key === 'Enter') {
      event.preventDefault()
      const selected = visibleSelection()
      if (selected) {
        const line = event.shiftKey ? undefined : newLine(value, range)
        if (line && line.selection.start <= range.start) update(line)
        else update(model.replace(selected, line ? line.text.slice(range.start, line.selection.start) : '\n'))
      }
    } else if (key.toLowerCase() === 'z' && modifier) {
      event.preventDefault()
      onUndo(event.shiftKey)
    } else if ((key === 'Backspace' || key === 'Delete') && range.start === range.end) {
      const part = model.parts.find(p => p.atomic && (key === 'Backspace' ? p.to : p.from) === range.start)
      if (part) {
        event.preventDefault()
        update(insert(value, { start: part.from, end: part.to }, ''))
      }
    }
  }

  return <>
    <div ref={view} className="writing-input" data-testid={composer ? 'composer' : label} data-placeholder={placeholder}
      role="textbox" aria-label={label} aria-placeholder={placeholder} aria-multiline="true" aria-disabled={disabled}
      aria-autocomplete={list && 'list'} aria-controls={list?.id} aria-activedescendant={list && list.id + '-' + list.active}
      onKeyDown={keyDown} onSelect={remember} onBlur={() => { remember(); onDismiss() }}
      onPointerDown={() => { typing.current = undefined }}
      contentEditable={disabled ? false : 'plaintext-only'} onInput={modified}
      onCompositionStart={() => { composing.current = true }}
      onCompositionEnd={() => { composing.current = false; modified() }}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }}
      onDrop={event => {
        event.preventDefault()
        if (!event.dataTransfer.files.length || !onFiles) return
        const range = document.caretRangeFromPoint?.(event.clientX, event.clientY)
        if (range && view.current?.contains(range.startContainer)) {
          window.getSelection()?.removeAllRanges()
          window.getSelection()?.addRange(range)
        }
        onFiles(Array.from(event.dataTransfer.files), selection()?.start)
      }}
      onPaste={event => {
        event.preventDefault()
        if (event.clipboardData.files.length) return onFiles?.(Array.from(event.clipboardData.files), selection()?.start)
        const range = visibleSelection()
        const text = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
        if (range && text) update(model.replace(range, text))
      }} />
    {media.map((part, index) => {
      const host = hosts[index], item = part.media!
      if (!host || host.dataset.media !== item.id) return null
      return createPortal(<WritingMedia media={item} file={images.find(f => f.id === item.id)} disabled={disabled}
        remove={() => update(insert(value, { start: part.from, end: part.to }, ''))} />, host, item.id + '-' + index)
    })}
  </>
}
