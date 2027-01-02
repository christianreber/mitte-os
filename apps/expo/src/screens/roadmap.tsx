import { randomUUID } from 'expo-crypto'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Actions, Button, IconButton } from '@/components/button'
import { Choice, type ChoiceProps } from '@/components/choice'
import { DateField } from '@/components/date-field'
import { Field } from '@/components/form'
import { changeFilter } from '@/components/list'
import { MorningIcon } from '@/components/morning-icon'
import { PhaseBadge, PlanningActions, PlanningToolbar } from '@/components/planning'
import { FilterChoice } from '@/components/filter-choice'
import { TaskStatusFilter } from '@/components/task-filters'
import { showError, showNotice } from '@/components/notice'
import { Page } from '@/components/page'
import { ReportableHeader } from '@/components/report-button'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { useFormDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { applyRelease, canPlan, moveTask, prepareRelease, releaseProblem, releaseStatuses, roadmap } from '@/domain/roadmap'
import { taskLabel } from '@/domain/tasks'
import type { Project, Release, Task } from '@/domain/types'
import { morning, useMorning } from '@/theme/morning'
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
      <Field label="Name" value={value.titel} maxLength={80} editable={!saving} onChangeText={title => change({ titel: title })} />
      <Choice label="Status" options={statuses} value={value.status} onChange={status => change({ status })} />
      <Field label="Ziel (optional)" multiline maxLength={500} value={value.ziel} editable={!saving} onChangeText={goal => change({ ziel: goal })} />
      <DateField label="Zieltermin (optional)" maximum="9999-12-31" disabled={saving} value={value.datum} onChange={date => change({ datum: date })} />
      {!!issue && !!value.version.trim() && <T color={colors.warning} role="alert">{issue}</T>}
      {conflict && (
        <>
          <T role="alert">Das Release wurde inzwischen geändert. Vergleiche deinen Entwurf mit dem aktuellen Stand.</T>
          {release && <T selectable>{release.version} · {release.titel} · {releaseStatuses[release.status]} · {release.datum} {release.ziel}</T>}
          <Button variant="secondary" label="Aktuellen Stand übernehmen" onPress={clear} />
        </>
      )}
      <PlanningActions>
        <Button label="Abbrechen" variant="plain" disabled={saving} onPress={() => { clear(); close() }} />
        <Button label={release ? 'Speichern' : 'Release erstellen'} disabled={!!issue || conflict} busy={saving} onPress={() => { void submit() }} />
      </PlanningActions>
    </View>
  )
}

function Assignment({ project, task, options }: { project: Project; task: Task; options: ChoiceProps['options'] }) {
  const { pending } = useWorkspace()
  const { phone, compact } = useMorning()
  async function assign(release: string) {
    if (pending.has('aufgaben/' + task.id)) return
    const result = await save('aufgaben', task.id, latest => latest ? moveTask(latest, project, task.release ?? '', release) : null)
    if (!result.ok) showError(result.message)
    else showNotice(taskLabel(task) + (release ? ' eingeplant.' : ' aus dem Release genommen.'))
  }
  return (
    <View style={styles.assignment}>
      <View style={[styles.task, compact && styles.compactTask]}><TaskRow task={task} inProject inRelease /></View>
      {!!options.length && (
        <View style={[styles.move, phone && !compact && styles.phoneMove]}>
          <FilterChoice label={'Release für ' + taskLabel(task)} options={options}
            value={task.release ?? ''} onChange={value => { void assign(value) }} />
        </View>
      )}
    </View>
  )
}

export function RoadmapScreen({ id }: { id?: string }) {
  const { data, profile } = useWorkspace()
  const [opened, setOpened] = useState<string[]>()
  const [status, setStatus] = useState('')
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
  const { groups, options } = roadmap(project, data.aufgaben)
  // Do not mount an entire large backlog on first paint.
  const first = groups[0]
  const visible = opened ?? (first?.release && first.tasks.length <= 25 ? [first.release.id] : [])
  function close(release?: Release) {
    if (release) setOpened([...new Set([...visible, release.id])])
    setEditing(undefined)
  }
  return (
    <Page title="Roadmap" actions={[{ label: 'Neue Aufgabe', icon: 'add', onPress: () => router.push({ pathname: '/task/new', params: { project: project.id } }) }]}>
      <TaskTabs active="roadmap" />
      <PlanningToolbar>
        <FilterChoice label="Projekt für die Roadmap" options={data.projekte.map(entry => ({ label: entry.titel, value: entry.id }))}
          value={project.id} onChange={value => changeFilter(`/tasks/roadmap/${value}`)} />
        <TaskStatusFilter value={status} onChange={setStatus} />
        <Button variant="plain" label="Zum Projekt" onPress={() => router.push(`/project/${project.id}`)} />
        {planning && !editing && <Button variant="secondary" label="Neues Release" icon="add" onPress={() => setEditing('new')} />}
      </PlanningToolbar>
      {planning && editing === 'new' && <ReleaseEditor project={project} close={close} />}
      {!project.releases?.length && <T muted>Die Projektleitung und die Verwaltung können Releases anlegen.</T>}
      {groups.map(({ release, tasks, done }) => {
        const key = release?.id ?? 'backlog'
        const expanded = visible.includes(key)
        const index = release ? -(project.releases!.indexOf(release) + 1) : 0
        const title = release ? release.version + ' · ' + release.titel : 'Ohne Release'
        return (
          <View key={key} style={styles.group}>
            <ReportableHeader label={`Optionen für ${title}`} report={release && { section: 'projekte', id: project.id, index, author: project.person }}>
              <View style={styles.release}>
                <Pressable accessibilityRole="button" aria-expanded={expanded} accessibilityLabel={title} style={styles.header}
                  onPress={() => setOpened(expanded ? visible.filter(entry => entry !== key) : [...visible, key])}>
                  <MorningIcon name={expanded ? 'down' : 'next'} size={15} color={morning.muted} />
                  <View style={styles.description}>
                    <View style={styles.actions}>
                      <T variant="heading" style={styles.title}>{title}</T>
                      {release && <PhaseBadge label={releaseStatuses[release.status]} active={release.status === 'entwicklung'} />}
                      {release && tasks.length > 0 && (
                        <View style={styles.track}>
                          <View style={[styles.progress, { width: `${100 * done / tasks.length}%` }]} />
                        </View>
                      )}
                      <T variant="small" muted>{release ? `${done} von ${tasks.length} erledigt` : `${tasks.length} offen`}</T>
                    </View>
                    {!!release?.datum && <T variant="small" muted>Zieltermin {new Date(release.datum + 'T12:00:00').toLocaleDateString('de-DE')}</T>}
                    {release?.ziel && !profile.sperren?.includes(`projekte/${project.id}/${index}`) ? <T>{release.ziel}</T> : null}
                  </View>
                </Pressable>
                {release && planning && !editing && <IconButton label={release.version + ' bearbeiten'} icon="edit" color={colors.text} onPress={() => setEditing(key)} />}
              </View>
            </ReportableHeader>
            {release && planning && editing === release.id && <ReleaseEditor project={project} release={release} close={close} />}
            {expanded && (
              <>
                {tasks.filter(task => !status || task.status === status).map(task => <Assignment key={task.id} task={task} project={project} options={options} />)}
                <Actions>
                  <Button label={release ? 'Aufgabe für ' + release.version + ' erstellen' : 'Aufgabe erstellen'} variant="plain" icon="add"
                    onPress={() => router.push({ pathname: '/task/new', params: { project: project.id, ...(release && { release: release.id }) } })} />
                </Actions>
              </>
            )}
          </View>
        )
      })}
    </Page>
  )
}
const styles = StyleSheet.create({
  group: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, paddingBottom: spacing.sm },
  title: { flexShrink: 1 },
  track: { height: 5, width: 90, marginLeft: 'auto', borderRadius: radius.full, backgroundColor: morning.line },
  progress: { height: 5, borderRadius: radius.full, backgroundColor: morning.green },
  release: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  header: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  description: { flex: 1, gap: spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
  editor: { gap: spacing.md, padding: spacing.md, backgroundColor: colors.muted, borderRadius: radius.md },
  assignment: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: spacing.sm },
  task: { flex: 1, minWidth: 220 },
  compactTask: { minWidth: 0, flexBasis: 300, maxWidth: '100%' },
  move: { marginLeft: 'auto', width: 115, maxWidth: '100%' },
  phoneMove: { width: 106, marginLeft: 'auto' }
})
