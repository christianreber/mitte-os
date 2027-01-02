import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import { getDraft, setDraft } from '@/data/drafts'
import { noteActivity } from '@/data/polling'
import { useMembers } from '@/data/workspace'
import { format, insert, linkText, movePosition, type Edit, type Format, type Selection } from '@/domain/writing'
import { geist, georgia, morning, useMorning } from '@/theme/morning'
import { isWeb, radius, spacing } from '@/theme/tokens'

import { Button, IconButton } from './button'
import { EditorImages } from './editor-images'
import { Icon } from './icon'
import { Markdown } from './markdown'
import { MorningIcon } from './morning-icon'
import { showError } from './notice'
import { T } from './text'
import { WritingInput, type InputHandle } from './writing-input'

export type WritingProps = {
  draftKey?: string
  label: string
  value: string
  change: (value: string) => void
  disabled: boolean
  onPicking?: (busy: boolean) => void
  composer?: {
    placeholder?: string
    prefix: ReactNode
    suffix: ReactNode
    send: () => void
    attach: (position: number) => void
    picking: boolean
    chat: boolean
  }
}

const actions = { bold: 'Fett', italic: 'Kursiv', link: 'Link', list: 'Liste' } as const
const formats = Object.keys(actions) as (keyof typeof actions)[]

export default function Writing({ label, value, disabled, change, draftKey, onPicking, composer }: WritingProps) {
  const { target } = useMorning()
  const input = useRef<InputHandle>(null)
  const selection = useRef<Selection>({ start: value.length, end: value.length })
  const history = useRef<{ current: string; undo: Edit[]; redo: Edit[] }>({ current: value, undo: [], redo: [] })
  const members = useMembers()
  const [tools, setTools] = useState(!composer)
  const [source, setSource] = useState(false)
  const [mention, setMention] = useState<{ start: number; end: number; index: number }>()
  const [link, setLink] = useState<{ label: string; url: string; range: Selection }>()
  const query = mention && value.slice(mention.start + 1, mention.end).toLocaleLowerCase('de')
  const matches = query === undefined ? [] : members.filter(m => m.status === 'aktiv' && m.name.toLocaleLowerCase('de').includes(query)).slice(0, 4)

  // Restore focus after the new input and its text runs mount, before another key can arrive.
  const pendingFocus = useRef<Selection | null>(null)
  useLayoutEffect(() => {
    const range = pendingFocus.current
    if (!range) return
    pendingFocus.current = null
    input.current?.select(range)
  })

  function focus(range: Selection) {
    selection.current = range
    if (isWeb) pendingFocus.current = range
    else requestAnimationFrame(() => input.current?.select(range))
  }
  function apply(edit: Edit, typing = false, save = true) {
    if (disabled) return
    if (edit.text.length > 100000) {
      showError('Der Text darf höchstens 100.000 Zeichen lang sein.')
      return
    }
    noteActivity()
    if (edit.text !== value) {
      const stack = history.current
      if (stack.current !== value) stack.undo.length = stack.redo.length = 0
      if (isWeb && save) {
        stack.undo.push({ text: value, selection: selection.current })
        if (stack.undo.length > 50) stack.undo.shift()
        stack.redo.length = 0
      }
      stack.current = edit.text
      if (draftKey) {
        const { images } = getDraft(draftKey)
        if (images.length) setDraft(draftKey, { images: images.map(file => file.position === undefined
          ? file : { ...file, position: movePosition(value, edit.text, file.position) }) })
      }
    }
    const { start, end } = edit.selection
    const match = typing && start === end && /(?:^|\s)(@[\p{L}\d.'-]{0,40})$/u.exec(edit.text.slice(Math.max(start - 43, 0), start))
    setMention(match ? { start: start - match[1].length, end, index: 0 } : undefined)
    selection.current = edit.selection
    if (!typing) focus(edit.selection)
    change(edit.text)
  }
  function choose(index: number) {
    const member = matches[index]
    if (member && mention) {
      const tag = linkText('@' + member.name, '/os/mitglieder/' + member.konto)
      if (tag) apply(insert(value, mention, tag + ' '))
    }
  }
  function action(kind: Format | 'link') {
    const range = selection.current
    if (kind === 'link') {
      setMention(undefined)
      setLink({ label: value.slice(range.start, range.end), url: '', range })
    } else apply(format(value, range, kind))
  }
  function confirmLink() {
    if (!link) return
    const token = linkText(link.label, link.url)
    if (!token) return showError('Gib eine vollständige Webadresse, einen MITTE-Link oder einen E-Mail-Link ein.')
    setLink(undefined)
    apply(insert(value, link.range, token))
  }
  function undo(redo: boolean) {
    const stack = history.current
    if (stack.current !== value) return
    const edit = (redo ? stack.redo : stack.undo).pop()
    if (edit) {
      const other = redo ? stack.undo : stack.redo
      other.push({ text: value, selection: selection.current })
      apply(edit, false, false)
    }
  }
  function shortcut(key: string, modifier: boolean) {
    if (modifier && ['b', 'i'].includes(key.toLowerCase())) {
      action(key.toLowerCase() === 'b' ? 'bold' : 'italic')
    } else if (mention && matches.length && ['Enter', 'ArrowDown', 'ArrowUp', 'Escape'].includes(key)) {
      if (key === 'Escape') setMention(undefined)
      else if (key === 'Enter') choose(mention.index)
      else setMention({ ...mention, index: (mention.index + (key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length })
    } else if (composer && key === 'Enter' && (modifier || composer.chat)) composer.send()
    else return false
    return true
  }
  const toolbar = tools && <View style={[styles.tools, !composer && styles.divider]}>
    {!composer && draftKey && <EditorImages draftKey={draftKey} disabled={disabled} onPicking={onPicking} position={() => selection.current.start} />}
    {formats.map(kind => (
      <Pressable key={kind} accessibilityRole="button" accessibilityLabel={actions[kind]} disabled={disabled}
        onPress={() => action(kind)} style={({ pressed, hovered }) => [styles.tool, { width: target, height: target }, (pressed || hovered) && styles.hover]}>
        {kind === 'link' ? <Icon name="link" color={morning.muted} size={16} /> :
          kind === 'list' ? <MorningIcon name="list" color={morning.muted} size={16} /> :
            <T color={morning.muted} style={kind === 'bold' ? styles.bold : styles.italic}>{kind === 'bold' ? 'B' : 'I'}</T>}
      </Pressable>
    ))}
    <Button label={isWeb ? 'Markdown' : 'Vorschau'} variant="plain" aria-pressed={source} disabled={disabled}
      onPress={() => { focus(selection.current); setSource(!source) }} />
  </View>
  const suggestions = !!matches.length && <View style={styles.suggestions}>
    {matches.map((member, i) => <View key={member.konto} style={i === mention?.index && styles.hover}>
      <Button label={'@' + member.name} variant="plain" onPress={() => choose(i)} />
    </View>)}
  </View>
  return (
    <View style={!composer && styles.editor}>
      {composer && toolbar}
      {composer && suggestions}
      {link && <View style={styles.link}>
        <TextInput aria-label="Linktext" placeholder="Linktext" value={link.label} style={styles.address}
          onChangeText={label => setLink({ ...link, label })} />
        <TextInput aria-label="Adresse" placeholder="https://" autoFocus autoCapitalize="none" inputMode="url"
          value={link.url} onChangeText={url => setLink({ ...link, url })} style={styles.address} onSubmitEditing={confirmLink} />
        <View style={styles.tools}>
          <Button label="Abbrechen" variant="plain" onPress={() => { focus(link.range); setLink(undefined) }} />
          <Button label="Link einfügen" disabled={!link.url.trim()} onPress={confirmLink} />
        </View>
      </View>}
      <View style={composer && styles.row}>
        {composer && <>
          <IconButton label={isWeb ? 'Datei anhängen' : 'Bild anhängen'} icon="add" color={morning.text}
            disabled={composer.picking || disabled} onPress={() => composer.attach(selection.current.start)} />
          {composer.prefix}
        </>}
        {!isWeb && source ? <View style={composer && styles.preview}><Markdown content={value} /></View> :
          <WritingInput ref={input} label={label} placeholder={composer?.placeholder ?? label} value={value}
            disabled={disabled || !!link} composer={!!composer} source={source} onKey={shortcut} onUndo={undo}
            onSelect={range => { selection.current = range; if (mention && range.start !== mention.end) setMention(undefined) }}
            onEdit={edit => apply(edit, true)} />}
        {composer && <>
          <Button label="Aa" accessibilityLabel="Formatierung" variant="plain" aria-expanded={tools} onPress={() => setTools(!tools)} />
          {composer.suffix}
        </>}
      </View>
      {!composer && suggestions}
      {!composer && toolbar}
    </View>
  )
}

const styles = StyleSheet.create({
  editor: { borderWidth: 1, borderColor: morning.line, borderRadius: radius.lg, padding: spacing.md, backgroundColor: morning.card, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  divider: { borderTopColor: morning.line, borderTopWidth: 1, paddingTop: spacing.sm },
  suggestions: { alignItems: 'flex-start', paddingHorizontal: spacing.sm },
  preview: { flex: 1 },
  link: { gap: spacing.sm, padding: spacing.sm },
  address: { ...geist(), color: morning.text, backgroundColor: morning.sidebar, borderRadius: radius.sm, minHeight: 40, paddingHorizontal: spacing.sm, fontSize: 16 },
  tool: { justifyContent: 'center', alignItems: 'center', borderRadius: radius.sm },
  hover: { backgroundColor: morning.sidebar, borderRadius: radius.sm },
  bold: { ...geist(615), fontSize: 16 },
  italic: { ...georgia(true), fontSize: 18 }
})
