import { Link } from 'expo-router'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button, IconButton } from '@/components/button'
import { ComposerDock } from '@/components/composer-dock'
import { Field } from '@/components/form'
import { Row } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { Page } from '@/components/page'
import { PollCard } from '@/components/poll'
import { ProposalPreview } from '@/components/proposal-preview'
import { TaskComposer } from '@/components/task-composer'
import type { Assignment, CommentActions } from '@/components/task-composer'
import { T } from '@/components/text'
import { Participation, ProjectChoice } from '@/components/workshop-entry'
import { useInput, useWorkshopAction } from '@/data/workshop'
import { useWorkspace } from '@/data/workspace'
import { isDone, statusNames, taskLabel } from '@/domain/tasks'
import type { Task } from '@/domain/types'
import { canPush, canSelect, isCurrent, reviewState, testLabel } from '@/domain/workshop'
import type { Proposal, TestCase, Work } from '@/domain/workshop'
import { colors, spacing } from '@/theme/tokens'

const labels = { pass: 'Bestanden', revise: 'Änderung nötig', untested: 'Zum Testen' }

function Review({ task, work, item, edit, select }: {
  task: Task; work: Work; item: Proposal; edit: (draft: Assignment) => void; select: (id: string) => void
}) {
  const { profile, data } = useWorkspace()
  const { submit, busy, error } = useWorkshopAction()
  const [tested, setTested] = useState<TestCase>()
  const [panel, setPanel] = useState<'history' | 'feedback' | 'push' | 'more' | 'share'>()
  const title = useInput('share/' + item.id)
  const feedback = useInput('feedback/' + item.id)
  const reason = useInput('approval/' + item.id)
  const active = !work.push && !isDone(task)
  const current = isCurrent(work, item)
  const parent = work.proposals.find(p => p.id === item.parent)
  const name = (id: number) => data.konten.find(k => k.konto === id)?.name ?? 'Mitglied'
  const state = reviewState(item)
  const target = { task: task.id, proposal: item.id }
  const accepted = work.push?.proposal === item.id ? work.push : undefined
  const canApprove = active && canPush(work, item) && canSelect(task, profile)
  const testing = active && current && item.shared && state === 'untested'

  async function review(verdict?: 'pass' | 'revise') {
    const text = feedback.value.trim() || (tested ? testLabel(item.output.example, tested) : '')
    if (await submit({ ...target, kind: 'review', text, verdict, testCase: verdict ? tested : undefined })) {
      feedback.onChangeText('')
      setPanel(undefined)
      if (verdict) setTested(undefined)
    }
  }

  return <View style={styles.section}>
    <View style={styles.line}>
      <Button label={item.title + ' · V' + item.version} variant="plain" icon="down"
        onPress={() => setPanel(panel === 'history' ? undefined : 'history')} />
      <T variant="small" muted>{!current ? 'Überholt' : !item.shared ? 'Privat' : accepted ? 'Push simuliert' : labels[state]}</T>
      <View style={styles.grow} />
      <IconButton label="Weitere Aktionen" icon="more" onPress={() => setPanel(panel === 'more' ? undefined : 'more')} />
    </View>
    {panel === 'history' && <View style={styles.group}>
      {[...work.proposals].reverse().map(p => <Row key={p.id} title={p.title + ' · V' + p.version}
        subtitle={[name(p.author), p.agent, !p.shared ? 'Privat' : work.push?.proposal === p.id ? 'Ausgewählt'
          : !isCurrent(work, p) ? 'Überholt' : labels[reviewState(p)]].join(' · ')}
        selected={item.id === p.id} onPress={() => { select(p.id); setPanel(undefined) }} />)}
    </View>}
    {panel === 'more' && <View style={styles.group}>
      <T muted variant="small">{name(item.author)} · {item.agent} · Basis {profile.projektprobe?.workshop?.base}
        {parent ? ' · aus ' + parent.title + ' V' + parent.version : ''}</T>
      <T>{item.output.summary}</T>
      {active && <View style={styles.line}>
        {item.shared && <Button variant="secondary" label="Eigene Variante" onPress={() => edit({ parent: item, variant: true })} />}
        <Button variant="plain" label="Neuer Vorschlag" onPress={() => edit({ variant: true })} />
      </View>}
    </View>}
    <ProposalPreview item={item} parent={parent} task={task} onTest={setTested} />
    {active && current && !item.shared && (panel === 'share' ? <>
      {item.version === 1 && <Field label="Name des Vorschlags" {...title} placeholder={item.title} maxLength={60} />}
      <T variant="small" muted>Für {profile.projektprobe?.workshop?.members[task.projekt]?.map(name).join(', ')} und künftige Projektmitglieder. Auftrag und Zugangsart bleiben privat.</T>
      <View style={styles.line}>
        <Button label="Fassung teilen" busy={busy} onPress={async () => {
          if (await submit({ ...target, kind: 'share', title: title.value.trim() || undefined })) {
            title.onChangeText('')
            setPanel(undefined)
          }
        }} />
        <Button label="Abbrechen" variant="plain" onPress={() => setPanel(undefined)} />
      </View>
    </> : <View style={styles.line}>
      <T style={styles.grow} muted variant="small">{item.agent} · Simulation</T>
      <Button label="Zum Testen teilen" onPress={() => setPanel('share')} />
    </View>)}
    {item.shared && <View style={styles.group}>
      {item.notes.map((note, i) => <View style={styles.note} key={i}>
        <T variant="label">{name(note.author)}{note.verdict && ' · ' + labels[note.verdict]}</T>
        <T>{note.text}</T>
      </View>)}
      {active && current && state === 'revise' && <T variant="small" muted>Bitte eine neue Fassung testen.</T>}
      {panel === 'feedback' && <Field label="Rückmeldung" autoFocus {...feedback} maxLength={1000} />}
      {!isDone(task) && panel !== 'push' && <View style={styles.line}>
        {panel === 'feedback' ? <>
          <Button variant="secondary" disabled={busy || !feedback.value.trim()} label="Kommentieren" onPress={() => review()} />
          {active && current && tested && state !== 'revise' && <Button variant="secondary" disabled={busy || !feedback.value.trim()}
            label="Änderung nötig" onPress={() => review('revise')} />}
          <IconButton label="Schließen" icon="close" onPress={() => setPanel(undefined)} />
        </> : <>
          <Button variant="plain" icon="discussions" label="Rückmeldung" onPress={() => setPanel('feedback')} />
          <View style={styles.grow} />
          {active && current && item.author === profile.id && !canApprove && <Button variant="secondary" label="Weiterbearbeiten" onPress={() => edit({ parent: item, variant: false })} />}
          {testing && (tested ? <Button icon="check" disabled={busy} label="Test bestanden" onPress={() => review('pass')} />
            : <T variant="small" muted>Zum Prüfen einen Testfall wählen</T>)}
          {canApprove && <Button label="Für Push auswählen" onPress={() => setPanel('push')} />}
        </>}
      </View>}
    </View>}
    {canApprove && panel === 'push' && <>
      <Field label="Grund für die Auswahl" autoFocus {...reason} maxLength={1000} />
      <T variant="small" muted>{item.title} · V{item.version} für das Projekt auswählen. Kein echter Push, kein Statuswechsel.</T>
      <View style={styles.line}>
        <Button label="Push simulieren" busy={busy} disabled={!reason.value.trim()} onPress={() => submit({ ...target, kind: 'push', reason: reason.value })} />
        <Button label="Abbrechen" variant="plain" disabled={busy} onPress={() => setPanel(undefined)} />
      </View>
    </>}
    {accepted && <View style={styles.note}>
      <T variant="heading" color={colors.accent}>Push simuliert · {accepted.target}</T>
      <T>{name(accepted.author)}: {accepted.reason}</T>
    </View>}
    {!!error && <T role="alert" color={colors.warning}>{error}</T>}
  </View>
}

/** Keep the task, discussion and current version in one place. No extra navigation stack. */
export function WorkshopTask({ task, details, comments, ...actions }: CommentActions & {
  task: Task; details: ReactNode; comments: ReactNode
}) {
  const { profile, data } = useWorkspace()
  const work = profile.projektprobe?.workshop?.tasks[task.id]
  const [edit, setEdit] = useState<Assignment>()
  const [expanded, setExpanded] = useState(false)
  const [selected, setSelected] = useState<string>()
  const project = data.projekte.find(p => p.id === task.projekt)
  const current = selected ?? work?.push?.proposal
  const item = work?.proposals.find(p => p.id === current) ?? work?.proposals.at(-1)
  const active = !work?.push && !isDone(task)
  return (
    <Page title={task.titel} footer={<ComposerDock>
      <TaskComposer {...actions} work={work} task={task} edit={edit} open={setEdit} close={next => {
        if (next) setSelected(next)
        setEdit(undefined)
      }} />
    </ComposerDock>}>
      <View style={styles.line}>
        <T muted variant="small">{taskLabel(task)}</T>
        {project && <Link href={`/project/${project.id}`}><T variant="label" color={colors.accent}>{project.titel}</T></Link>}
        {task.frage && <Link href={`/question/${task.frage}`}><T variant="label" color={colors.accent}>Zum Gespräch</T></Link>}
        <View style={styles.grow} />
        <Button variant="plain" label={statusNames[task.status]} icon={expanded ? 'up' : 'down'} onPress={() => setExpanded(!expanded)} />
      </View>
      {expanded && details}
      {!!task.inhalt.trim() && task.inhalt.trim() !== task.titel && <Markdown content={task.inhalt} />}
      {task.umfrage && <PollCard poll={task.umfrage} path={`aufgaben/${task.id}`} closed={false} />}
      {active && !project && <ProjectChoice task={task} />}
      {active && project && !work && <Participation project={project} />}
      {work && item && <Review key={item.id} task={task} work={work} item={item} edit={setEdit} select={setSelected} />}
      {!!task.kommentare.length && comments}
    </Page>
  )
}

const styles = StyleSheet.create({
  section: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.sm, gap: spacing.sm },
  group: { gap: spacing.sm },
  grow: { flex: 1 },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, alignItems: 'center' },
  note: { paddingVertical: spacing.sm, borderTopColor: colors.line, borderTopWidth: 1, gap: spacing.xs }
})
