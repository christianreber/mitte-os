import { randomUUID } from 'expo-crypto'
import { Link, router } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Choice } from '@/components/choice'
import { DateField } from '@/components/date-field'
import { Field } from '@/components/form'
import { Icon } from '@/components/icon'
import { showError, showNotice } from '@/components/notice'
import { Page } from '@/components/page'
import { ReportButton } from '@/components/report-button'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { useFormDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { applyRelease, canPlan, moveTask, orderedReleases, prepareRelease, releaseProblem, releaseStatuses, roadmap } from '@/domain/roadmap'
import { taskLabel } from '@/domain/tasks'
import type { Project, Release, Task } from '@/domain/types'
import { colors, radius, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'
import { TaskTabs } from './tasks'

const statuses = Object.entries(releaseStatuses).map(([value, label]) => ({ value, label }))
type EditorProps = { project: Project; release?: Release; close: (release?: Release) => void }

function ReleaseEditor({ project, release, close }: EditorProps) {
  const { profile, pending } = useWorkspace()
  const [id] = useState(() => release?.id ?? randomUUID())
  const [busy, setBusy] = useState(false)
  const [draft, setDraft, clear] = useFormDraft<{ base?: Release; value: Release }>(
    `release/${profile.id}/${project.id}/${release?.id ?? 'new'}`,
    { base: release, value: release ?? { id, version: '', titel: '', ziel: '', datum: '', status: 'geplant' } }
  )
  const { base, value } = draft
  const next = prepareRelease(value)
  const issue = releaseProblem(next, project)
  const conflict = !issue && !applyRelease(project, base, next)
  const saving = busy || pending.has('projekte/' + project.id)
  function change(patch: Partial<Release>) {
    if (!saving) setDraft({ base, value: { ...value, ...patch } })
  }
  async function submit() {
    if (issue || conflict || saving) return
    setBusy(true)
    const result = await save('projekte', project.id, latest =>
      latest && canPlan(latest, profile) ? applyRelease(latest, base, next) : null)
    setBusy(false)
    if (!result.ok) return showError(result.message)
    clear()
    close(next)
    showNotice(next.version + ' gespeichert.')
  }
  return (
    <View style={styles.editor}>
      <T variant="heading" role="heading" aria-level={2}>{release ? 'Release bearbeiten' : 'Neues Release'}</T>
      <Field label="Version" value={value.version} placeholder="v0.4" autoCapitalize="none" maxLength={20} autoCorrect={false}
        editable={!saving} onChangeText={version => change({ version })} />
      <Field label="Name" value={value.titel} maxLength={80} editable={!saving} onChangeText={titel => change({ titel })} />
      <Choice label="Status" options={statuses} value={value.status} onChange={status => change({ status })} />
      <Field label="Ziel (optional)" multiline maxLength={500} value={value.ziel} editable={!saving} onChangeText={ziel => change({ ziel })} />
      <DateField label="Zieltermin (optional)" maximum="9999-12-31" disabled={saving} value={value.datum} onChange={datum => change({ datum })} />
      {!!issue && !!value.version.trim() && <T color={colors.warning} role="alert">{issue}</T>}
      {conflict && (
        <>
          <T role="alert">Das Release wurde inzwischen geändert. Vergleiche deinen Entwurf mit dem aktuellen Stand.</T>
          {release && <T selectable>{release.version} · {release.titel} · {releaseStatuses[release.status]} · {release.datum} {release.ziel}</T>}
          <Button variant="secondary" label="Aktuellen Stand übernehmen" onPress={clear} />
        </>
      )}
      <View style={styles.actions}>
        <Button label="Abbrechen" variant="plain" disabled={saving} onPress={() => { clear(); close() }} />
        <Button label={release ? 'Speichern' : 'Release erstellen'} disabled={!!issue || conflict} busy={saving} onPress={() => { void submit() }} />
      </View>
    </View>
  )
}

function Assignment({ project, task }: { project: Project; task: Task }) {
  const { pending } = useWorkspace()
  const options = orderedReleases(project).map(release => ({ value: release.id, label: release.version }))
  async function assign(release: string) {
    if (pending.has('aufgaben/' + task.id)) return
    const result = await save('aufgaben', task.id, latest => latest ? moveTask(latest, project, task.release ?? '', release) : null)
    if (!result.ok) showError(result.message)
    else showNotice(taskLabel(task) + (release ? ' eingeplant.' : ' aus dem Release genommen.'))
  }
  return (
    <View style={styles.assignment}>
      <View style={styles.task}><TaskRow task={task} /></View>
      {!!options.length && (
        <View style={styles.move}>
          <Choice label={'Release für ' + taskLabel(task)} options={[{ value: '', label: 'Ohne Release' }, ...options]}
            value={task.release ?? ''} onChange={value => { void assign(value) }} />
        </View>
      )}
    </View>
  )
}

export function RoadmapScreen({ id }: { id?: string }) {
  const { data, profile } = useWorkspace()
  const [opened, setOpened] = useState<string[]>([])
  const [editing, setEditing] = useState<string>()
  const project = id ? data.projekte.find(entry => entry.id === id)
    : data.projekte.find(entry => entry.titel.toUpperCase() === 'MITTE OS') ?? data.projekte.find(entry => entry.releases?.length) ?? data.projekte[0]
  if (id && !project) return <MissingScreen text="Dieses Projekt ist nicht verfügbar." />
  if (!project) {
    return (
      <Page title="Roadmap">
        <TaskTabs active="roadmap" />
        <T>Lege zuerst ein Projekt für deine Roadmap an.</T>
        <Button label="Neues Projekt" icon="add" onPress={() => router.push('/project/new')} />
      </Page>
    )
  }
  const planning = canPlan(project, profile)
  const groups = roadmap(project, data.aufgaben)
  function close(release?: Release) {
    if (release) setOpened(keys => [...new Set([...keys, release.id])])
    setEditing(undefined)
  }
  return (
    <Page title="Roadmap">
      <TaskTabs active="roadmap" />
      <Choice label="Projekt für die Roadmap" options={data.projekte.map(entry => ({ label: entry.titel, value: entry.id }))}
        value={project.id} onChange={value => router.replace(`/tasks/roadmap/${value}`)} />
      <View style={styles.actions}>
        <Link href={`/project/${project.id}`}><T color={colors.accent}>Zum Projekt</T></Link>
        {planning && !editing && <Button label="Neues Release" icon="add" onPress={() => setEditing('new')} />}
      </View>
      {planning && editing === 'new' && <ReleaseEditor project={project} close={close} />}
      {!project.releases?.length && <T muted>Die Projektleitung und die Verwaltung können Releases anlegen.</T>}
      {groups.map(({ release, tasks, done }) => {
        const key = release?.id ?? 'backlog'
        const expanded = opened.includes(key)
        const index = release ? -(project.releases!.indexOf(release) + 1) : 0
        const title = release ? release.version + ' · ' + release.titel : 'Ohne Release'
        return (
          <View key={key} style={styles.group}>
            <Pressable accessibilityRole="button" aria-expanded={expanded} accessibilityLabel={title} style={styles.header}
              onPress={() => setOpened(previous => expanded ? previous.filter(entry => entry !== key) : [...previous, key])}>
              <Icon name={expanded ? 'down' : 'next'} />
              <View style={styles.description}>
                <T variant="heading">{title}</T>
                {release && <T variant="small" muted>{releaseStatuses[release.status]}
                  {release.datum && ' · Zieltermin ' + new Date(release.datum + 'T12:00:00').toLocaleDateString('de-DE')}</T>}
                {release?.ziel && !profile.sperren?.includes(`projekte/${project.id}/${index}`) ? <T>{release.ziel}</T> : null}
                <T variant="small" muted>{release ? `${done} von ${tasks.length} erledigt` : `${tasks.length} offen`}</T>
              </View>
            </Pressable>
            {release && (
              <View style={styles.actions}>
                {planning && !editing && <Button variant="plain" label={release.version + ' bearbeiten'} onPress={() => setEditing(key)} />}
                <ReportButton section="projekte" id={project.id} index={index} author={project.person} />
              </View>
            )}
            {release && planning && editing === release.id && <ReleaseEditor project={project} release={release} close={close} />}
            {expanded && (
              <>
                {tasks.map(task => <Assignment key={task.id} task={task} project={project} />)}
                <Button label={release ? 'Aufgabe für ' + release.version + ' erstellen' : 'Aufgabe erstellen'} variant="plain" icon="add"
                  onPress={() => router.push({ pathname: '/task/new', params: { project: project.id, ...(release && { release: release.id }) } })} />
              </>
            )}
          </View>
        )
      })}
    </Page>
  )
}
const styles = StyleSheet.create({
  group: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, borderRadius: radius.md, padding: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  description: { flex: 1, gap: spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
  editor: { gap: spacing.md, padding: spacing.md, backgroundColor: colors.muted, borderRadius: radius.md },
  assignment: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingVertical: spacing.sm },
  task: { flex: 1, minWidth: 200 },
  move: { width: 168, maxWidth: '100%' }
})
