import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { newId } from '@/data/projects'
import { useDecision, useInput, useWorkshopAction } from '@/data/workshop'
import { useWorkspace } from '@/data/workspace'
import { decisionOf, isClosed } from '@/domain/discussions'
import { mayOrganize } from '@/domain/projects'
import type { Discussion, Project, Task } from '@/domain/types'
import { canSelect } from '@/domain/workshop'
import { colors, radius, spacing } from '@/theme/tokens'

import { Button } from './button'
import { Field } from './form'
import { Row } from './list'
import { T } from './text'

function DecisionForm({ question }: { question: Discussion }) {
  const [open, setOpen] = useState(false)
  const { result, reason, record, busy, error } = useDecision(question.id)
  if (!open) return <View style={styles.row}>
    <Button label="Entscheidung festhalten" icon="decision" onPress={() => setOpen(true)} />
  </View>
  return (
    <View style={styles.panel}>
      <Field label="Was wurde entschieden?" {...result} autoFocus maxLength={500} placeholder="Konkretes Ergebnis" />
      <Field label="Begründung" {...reason} maxLength={1000} placeholder="Warum diese Lösung?" />
      <T variant="small" muted>Die Diskussion wird abgeschlossen. Das Ergebnis ist für alle Mitglieder sichtbar.</T>
      {!!error && <T role="alert" color={colors.warning}>{error}</T>}
      <View style={styles.row}>
        <Button label="Entscheidung speichern" busy={busy} disabled={!result.value.trim() || !reason.value.trim()} onPress={record} />
        <Button label="Abbrechen" variant="plain" disabled={busy} onPress={() => setOpen(false)} />
      </View>
    </View>
  )
}

export function DecisionAction({ question, hasTask }: { question: Discussion; hasTask: boolean }) {
  const { profile } = useWorkspace()
  const [open, setOpen] = useState(false)
  const [id] = useState(newId)
  const title = useInput('derive/' + question.id)
  const { busy, error, submit } = useWorkshopAction()
  const decision = decisionOf(question)
  if (!profile.verwaltung) return null
  if (!isClosed(question)) return <DecisionForm question={question} />
  if (!decision?.ergebnis || hasTask) return null
  const description = decision.ergebnis
  const timestamp = decision.zeit
  async function create() {
    if (await submit({ kind: 'derive', question: question.id, decision: timestamp, id, title: title.value })) {
      title.onChangeText('')
      router.push(`/task/${id}`)
    }
  }
  if (!open) return <View style={styles.row}>
    <Button label="Aufgabe aus Entscheidung" icon="tasks" onPress={() => {
      if (!title.value) title.onChangeText(description.slice(0, 160))
      setOpen(true)
    }} />
  </View>
  return <View style={styles.panel}>
    <Field label="Aufgabentitel" {...title} autoFocus maxLength={160} />
    {!!error && <T role="alert" color={colors.warning}>{error}</T>}
    <View style={styles.row}>
      <Button label="Aufgabe anlegen" busy={busy} disabled={!title.value.trim()} onPress={create} />
      <Button label="Abbrechen" variant="plain" disabled={busy} onPress={() => setOpen(false)} />
    </View>
  </View>
}

export function ProjectChoice({ task }: { task: Task }) {
  const { data, profile } = useWorkspace()
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [id] = useState(newId)
  const title = useInput('attach/' + task.id)
  const { submit, busy, error } = useWorkshopAction()
  const projects = data.projekte.filter(p => mayOrganize(p, data, profile))
  async function attach(project: string, name?: string) {
    if (await submit({ kind: 'attach', task: task.id, project, title: name })) {
      title.onChangeText('')
      setOpen(false)
    }
  }
  if (!canSelect(task, profile)) return null
  if (!creating && !open) return <View style={styles.row}>
    <Button label="Projekt erstellen" icon="projects" onPress={() => setCreating(true)} />
    {!!projects.length && <Button label="Bestehendes wählen" variant="plain" onPress={() => setOpen(true)} />}
  </View>
  return <View style={styles.group}>
    {open ? projects.map(p => <Row key={p.id} title={p.titel} onPress={() => attach(p.id)} />) :
      <View style={[styles.row, styles.baseline]}>
        <View style={styles.grow}>
          <Field label="Projektname" autoFocus maxLength={60} {...title}
            onSubmitEditing={() => { if (title.value.trim()) void attach(id, title.value) }} />
        </View>
        <Button label="Erstellen" disabled={!title.value.trim()} busy={busy} onPress={() => attach(id, title.value)} />
      </View>}
    <View style={styles.row}><Button label="Abbrechen" variant="plain" onPress={() => { setCreating(false); setOpen(false) }} /></View>
    {!!error && <T role="alert" color={colors.warning}>{error}</T>}
  </View>
}

export function Participation({ project }: { project: Project }) {
  const { data, profile } = useWorkspace()
  const { busy, error, submit } = useWorkshopAction()
  const ids = profile.projektprobe?.workshop?.members[project.id] ?? []
  const joined = ids.includes(profile.id)
  const names = data.konten.filter(k => ids.includes(k.konto)).map(k => k.name)
  return <View style={styles.row}>
    <T muted style={styles.grow}>{names.join(', ') || 'Noch keine Mitwirkenden'}</T>
    <Button label={joined ? 'Projekt verlassen' : 'Projekt beitreten'} variant={joined ? 'plain' : 'primary'}
      busy={busy} onPress={() => submit({ kind: 'participate', project: project.id, join: !joined })} />
    {!!error && <T role="alert" color={colors.warning}>{error}</T>}
  </View>
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  baseline: { alignItems: 'flex-end' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  grow: { flex: 1, minWidth: 150 },
  panel: { padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, gap: spacing.md }
})
