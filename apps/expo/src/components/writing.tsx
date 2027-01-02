import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import type { PickedImage } from '@/data/attachments'
import { setDraft } from '@/data/drafts'
import { noteActivity } from '@/data/polling'
import { useWorkspace } from '@/data/workspace'
import { attachmentText } from '@/domain/attachments'
import { referenceQuery, references, referenceText } from '@/domain/references'
import { format, insert, movePosition, type Edit, type Selection } from '@/domain/writing'
import { editingText, splitFiles } from '@/domain/writing-files'
import { writingView } from '@/domain/writing-view'
import { morning } from '@/theme/morning'
import { isWeb, radius, spacing } from '@/theme/tokens'

import { ComposerMenu, type ComposerActions } from './composer-menu'
import { EditorImages, useEditorFiles } from './editor-images'
import { showError } from './notice'
import { ReferenceList } from './reference-list'
import { WritingInput, type InputHandle } from './writing-input'

export type WritingProps = {
  draftKey?: string
  label: string
  value: string
  change: (value: string) => void
  disabled: boolean
  onPicking?: (busy: boolean) => void
  actions?: ComposerActions
  composer?: {
    placeholder?: string
    suffix: ReactNode
    send: () => void
    picking: boolean
    chat: boolean
  }
}

export default function Writing({ label, value: text, disabled, change, draftKey, onPicking, actions, composer }: WritingProps) {
  const { data, profile } = useWorkspace()
  const { picking, attach, images } = useEditorFiles(draftKey ?? '', onPicking)
  const value = isWeb ? editingText(text, images) : text
  const input = useRef<InputHandle>(null)
  const selection = useRef<Selection>({ start: value.length, end: value.length })
  const history = useRef<{ current: string; files: PickedImage[]; undo: Edit[]; redo: Edit[]; typed?: number; time?: number }>(
    { current: value, files: images, undo: [], redo: [] })
  const [mention, setMention] = useState<{ start: number; end: number; query: string; index: number }>()
  const dismissed = useRef<number | undefined>(undefined)
  const listId = useId()
  const query = mention?.query
  const matches = useMemo(() => query === undefined ? [] : references(query, data, profile), [query, data, profile])
  const active = Math.min(mention?.index ?? 0, matches.length - 1)
  const pending = useRef<Selection | null>(null)
  // The field is keyed by conversation. Focus once, leaving touch keyboards closed.
  useLayoutEffect(() => {
    if (!isWeb || !composer?.chat || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    if (document.activeElement?.matches('input, textarea, [contenteditable=true]')) return
    input.current?.select(selection.current)
  }, [composer?.chat])
  useLayoutEffect(() => {
    // External changes include send, restore and changing the current document.
    if (history.current.current !== value) {
      // Only retain the current batch of files in memory for undo, never in persisted history.
      history.current = { current: value, files: images, undo: [], redo: [] }
      selection.current = { start: value.length, end: value.length }
    }
    if (!pending.current) return
    const range = pending.current
    pending.current = null
    selection.current = range
    input.current?.select(range)
  })

  function apply(edit: Edit, typing = false, save = true, added?: PickedImage[]) {
    if (disabled) return
    if (edit.text.length > 100000) {
      showError('Der Text darf höchstens 100.000 Zeichen lang sein.')
      return
    }
    noteActivity()
    const stack = history.current
    const { start, end } = edit.selection
    let next = edit.text
    if (edit.text !== value) {
      if (added) {
        stack.files = [...images, ...added]
        stack.undo.length = 0
      }
      const files = save && !added ? images : stack.files
      if (draftKey && files.length) {
        const updated = isWeb ? splitFiles(next, files) : {
          text: next, images: images.map(file => file.position === undefined
            ? file : { ...file, position: movePosition(value, next, file.position) })
        }
        next = updated.text
        if (updated.images.length !== images.length || updated.images.some((file, i) => file !== images[i])) {
          setDraft(draftKey, { images: updated.images })
        }
      }
      if (isWeb && save) {
        const now = Date.now()
        const letter = typing && start === end && edit.text.length === value.length + 1 && !/\s/.test(edit.text[start - 1] ?? '')
        if (!letter || stack.typed !== start - 1 || now - (stack.time ?? 0) > 750) {
          stack.undo.push({ text: value, selection: selection.current })
          if (stack.undo.length > 50) stack.undo.shift()
        }
        stack.time = now
        stack.typed = letter ? end : undefined
        stack.redo.length = 0
      }
      stack.current = edit.text
    }
    const match = typing ? referenceQuery(edit.text, edit.selection) : undefined
    if (dismissed.current !== match?.start) dismissed.current = undefined
    setMention(match && dismissed.current === undefined ? { ...match, index: 0 } : undefined)
    selection.current = edit.selection
    if (!typing) pending.current = edit.selection
    change(next)
  }

  function choose(index: number) {
    const entry = matches[index]
    if (entry && mention) apply(insert(value, mention, referenceText(entry, value.slice(mention.end))))
  }
  function mark(index: number) {
    setMention(current => current && { ...current, index })
  }
  function undo(redo: boolean) {
    const stack = history.current
    const edit = (redo ? stack.redo : stack.undo).pop()
    if (!edit) return
    stack.typed = undefined
    const other = redo ? stack.undo : stack.redo
    other.push({ text: value, selection: selection.current })
    apply(edit, false, false)
  }
  function shortcut(key: string, modifier: boolean) {
    if (modifier && ['b', 'i'].includes(key.toLowerCase())) {
      const { start, end } = selection.current
      if (/!\[.*?\]\((?:bild|pdf|video|md):/.test(value.slice(start, end))) return true
      apply(format(value, selection.current, key.toLowerCase() === 'b' ? 'bold' : 'italic'))
    } else if (!modifier && mention && matches.length && ['Enter', 'Tab', 'ArrowDown', 'ArrowUp', 'Escape'].includes(key)) {
      if (key === 'Escape') { dismissed.current = mention.start; setMention(undefined) }
      else if (key === 'Enter' || key === 'Tab') choose(active)
      else mark((active + (key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
    } else if (composer && key === 'Enter' && (modifier || composer.chat)) {
      setMention(undefined)
      composer.send()
    } else return false
    return true
  }
  const locked = disabled || picking || composer?.picking
  async function addFiles(files?: File[], at = selection.current.start) {
    if (!draftKey || locked) return
    const added = await attach(files)
    if (!added?.length) return
    if (isWeb) apply(writingView(value).insertMedia(at, added.map(attachmentText).join('')), false, true, added)
    else {
      setDraft(draftKey, { images: [...images, ...added.map(file => ({ ...file, position: at }))] })
      requestAnimationFrame(() => input.current?.select({ start: at, end: at }))
    }
  }

  const menu = draftKey && <ComposerMenu {...actions} disabled={locked} attach={() => { void addFiles() }} />
  const list = active >= 0 && <ReferenceList id={listId} matches={matches} active={active} choose={choose} mark={mark} />
  return (
    <View style={!composer && styles.editor}>
      {composer && list}
      {!isWeb && draftKey && !!images.length && <EditorImages draftKey={draftKey} disabled={locked} />}
      <View style={composer && styles.row}>
        {composer && menu}
        <WritingInput ref={input} label={label} placeholder={composer?.placeholder ?? label} value={value}
          images={images} onFiles={draftKey && !locked ? addFiles : undefined}
          disabled={disabled || picking} composer={!!composer} onKey={shortcut} onUndo={undo}
          list={active < 0 ? undefined : { id: listId, active }} onDismiss={() => setMention(undefined)}
          onSelect={range => { selection.current = range; if (mention && range.start !== mention.end) setMention(undefined) }}
          onEdit={edit => apply(edit, true)} />
        {composer?.suffix}
      </View>
      {!composer && list}
      {!composer && menu}
    </View>
  )
}

const styles = StyleSheet.create({
  editor: { borderWidth: 1, borderColor: morning.line, borderRadius: radius.lg, padding: spacing.md, backgroundColor: morning.card, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs }
})
