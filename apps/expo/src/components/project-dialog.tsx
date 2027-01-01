import { router } from 'expo-router'
import { useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { changeProject, createProject, newId, renameChat, useProject } from '@/data/projects'
import { unfiled } from '@/domain/projects'
import { colors, radius, spacing } from '@/theme/tokens'

import { Button, IconButton } from './button'
import { Field } from './form'
import { Row } from './list'
import { T } from './text'

export type Edit =
  | { kind: 'project'; source?: string; title?: string }
  | { kind: 'section'; id?: string; title?: string }
  | { kind: 'thread'; section: string }
  | { kind: 'chat'; parent: string }
  | { kind: 'rename'; id: string; title: string }
  | { kind: 'invite'; id: string }
  | { kind: 'move'; id: string; child: boolean }

const labels = {
  project: 'Projekt erstellen', section: 'Abschnitt anlegen', thread: 'Thread anlegen', chat: 'Unterchat anlegen',
  rename: 'Gespräch umbenennen', move: 'Verschieben', invite: 'Mitglieder hinzufügen'
}

export function ProjectDialog({ project, edit, close }: { project: string; edit: Edit; close: () => void }) {
  const { plan, data } = useProject(project)
  const [id] = useState(newId)
  const [value, setValue] = useState('title' in edit ? edit.title?.slice(0, 60) ?? '' : '')
  const [people, setPeople] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const title = edit.kind === 'section' && edit.id ? 'Abschnitt umbenennen' : labels[edit.kind]
  const targets = edit.kind === 'move' && edit.child
    ? plan.groups.flatMap(g => g.threads.map(t => ({ id: t.id, name: data.fragen.find(q => q.id === t.id)?.titel ?? '' })))
    : plan.groups
  const name = value.trim()
  const invited = edit.kind === 'invite' ? plan.participants[edit.id] ?? [] : []
  const author = edit.kind === 'invite' ? data.fragen.find(q => q.id === edit.id)?.person : undefined
  async function submit(target = '') {
    if (busy) return
    if (edit.kind === 'section' && plan.groups.some(g => g.id !== edit.id && g.name.toLowerCase() === name.toLowerCase())) {
      return setError('Diesen Abschnitt gibt es bereits.')
    }
    setBusy(true)
    const result = await (async () => {
      switch (edit.kind) {
        case 'project': return createProject(id, name, edit.source)
        case 'section': return changeProject({ project, kind: 'section', id: edit.id ?? id, name })
        case 'thread': return changeProject({ project, kind: 'create', id, section: edit.section, name })
        case 'chat': return changeProject({ project, kind: 'create', id, parent: edit.parent, name })
        case 'rename': return renameChat(edit.id, name, edit.title)
        case 'invite': return changeProject({ project, kind: 'invite', id: edit.id, accounts: people })
        case 'move': return changeProject({ project, kind: edit.child ? 'chat' : 'thread', id: edit.id, target })
      }
    })()
    setBusy(false)
    if (!result.ok) return setError(result.message)
    close()
    if (edit.kind === 'project') router.push(`/project/${id}`)
    if (edit.kind === 'thread' || edit.kind === 'chat') router.push(`/question/${id}`)
  }
  const invite = edit.kind === 'invite'
  return (
    <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) close() }}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => !busy && close()} />
        <View style={styles.sheet}>
          <View style={styles.row}><T variant="heading">{title}</T><IconButton icon="close" label="Schließen" onPress={close} disabled={busy} /></View>
          {edit.kind === 'move' ? (
            <ScrollView>{targets.map(t => <Row key={t.id} title={t.id === unfiled ? 'Ohne Abschnitt' : t.name} onPress={() => { void submit(t.id) }} />)}</ScrollView>
          ) : <>
            <Field label={invite ? 'Mitglieder suchen' : 'Name'} value={value} autoFocus maxLength={60}
              onChangeText={text => { setValue(text); setError('') }} onSubmitEditing={() => { if (!invite && name) void submit() }} />
            {invite && <>
              <ScrollView keyboardShouldPersistTaps="handled">
                {data.konten.filter(k => k.status === 'aktiv' && k.name.toLowerCase().includes(name.toLowerCase())).map(k => {
                  const existing = k.name === author || invited.includes(k.konto)
                  const selected = people.includes(k.konto)
                  return <Row key={k.konto} title={k.name} selected={selected}
                    trailing={<T muted>{existing ? 'Dabei' : selected ? '✓' : '+'}</T>}
                    onPress={() => !existing && setPeople(selected ? people.filter(n => n !== k.konto) : [...people,k.konto])} />
                })}
              </ScrollView>
              <T variant="small" muted>Keine Einladung. Die Leserechte bleiben unverändert.</T>
            </>}
            <Button label={invite ? 'Hinzufügen' : 'Speichern'} busy={busy} disabled={invite ? !people.length : !name} onPress={() => { void submit() }} />
          </>}
          {!!error && <T color={colors.warning} role="alert">{error}</T>}
        </View>
      </View>
    </Modal>
  )
}
const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  sheet: { width: '100%', maxWidth: 400, maxHeight: '80%', backgroundColor: colors.background, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }
})
