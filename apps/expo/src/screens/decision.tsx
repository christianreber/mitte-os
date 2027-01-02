import { Link, router, useLocalSearchParams, useNavigation } from 'expo-router'
import { useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Actions, Button } from '@/components/button'
import { Byline } from '@/components/byline'
import { WritingField } from '@/components/writing-field'
import { Field } from '@/components/form'
import { successFeedback } from '@/components/haptics'
import { Row, Section } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { MorningIcon } from '@/components/morning-icon'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PlanningActions } from '@/components/planning'
import { ReportableHeader } from '@/components/report-button'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { toUploads, withAttachments } from '@/data/attachments'
import { setDraft, useDraft, useFormDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { recordDecision, restricted } from '@/domain/discussion-workflow'
import { decisionOf } from '@/domain/discussions'
import { projectById } from '@/domain/project-index'
import { fullDate } from '@/domain/time'
import { morning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

export function Implementation({ id, create }: { id: string; create?: boolean }) {
  const { data } = useWorkspace()
  const tasks = data.aufgaben.filter(task => task.frage === id && task.status !== 'abgelehnt')
  const projects = data.projekte.filter(project => project.frage === id)
  if (!tasks.length && !projects.length && !create) return null
  return (
    <Section title="Umsetzung" action={create ? { label: 'Aufgabe', href: `/task/new/from-${id}` } : undefined}>
      {projects.map(project => <Row key={project.id} title={project.titel} leading={<MorningIcon name="project" />} href={`/project/${project.id}`} />)}
      {tasks.map(task => <TaskRow key={task.id} task={task} />)}
    </Section>
  )
}

export function DecisionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { data, profile } = useWorkspace()
  const question = data.fragen.find(item => item.id === id)
  const decision = question && decisionOf(question)
  if (!question || !decision) return <MissingScreen text="Zu dieser Frage gibt es keine aktuelle Entscheidung." />
  const project = projectById(data.projekte, question.projekt)
  const index = -question.verlauf.length
  const hidden = restricted(id, profile, index)
  return (
    <Page title="Entscheidung">
      {hidden ? <T muted>In Prüfung</T> : <>
        <View style={styles.line}>
          <View style={styles.check}><MorningIcon name="check" size={12} color={morning.green} /></View>
          <T variant="small" color={morning.green}>Entschieden am {fullDate(decision.zeit)}</T>
        </View>
        <T variant="title" role="heading" aria-level={2} selectable>{decision.ergebnis}</T>
        <ReportableHeader label="Entscheidungsoptionen" report={{ section: 'fragen', id, author: decision.person, index }}>
          <Byline person={decision.person}>{project && <Link href={`/project/${project.id}`}><T variant="small" muted>{project.titel}</T></Link>}</Byline>
        </ReportableHeader>
        <T variant="heading" role="heading" aria-level={2}>Begründung</T>
        <Markdown content={decision.grund ?? ''} />
      </>}
      <View style={styles.source}>
        <MorningIcon name="discussions" size={15} color={morning.accent} />
        <Link href={`/question/${id}`} accessibilityLabel={'Zur Diskussion · ' + question.titel}>
          <T variant="small" color={morning.accent}>Zur Diskussion</T>
        </Link>
      </View>
      <Implementation id={id} create={!hidden} />
      <Actions>
        {!hidden && <Button label="Projekt" variant="secondary" icon="add" onPress={() => router.push(`/project/new/${id}`)} />}
        {profile.verwaltung && <Button label="Wieder öffnen" variant="plain" onPress={() => router.push(`/resolution/${id}`)} />}
      </Actions>
    </Page>
  )
}

export function ResolutionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { data, profile } = useWorkspace()
  const current = data.fragen.find(item => item.id === id)
  if (!profile.verwaltung || !current || current.vorstellung) return <MissingScreen text="Du kannst hier keine Entscheidung festhalten." />
  return <ResolutionForm key={id} id={id} />
}

function ResolutionForm({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const current = data.fragen.find(item => item.id === id)!
  const navigation = useNavigation()
  const key = 'resolution/' + profile.id + '/' + id
  const [initial] = useState({ steps: current.verlauf.length, reopen: !!decisionOf(current) })
  const [draft, set, clear] = useFormDraft(key, { ...initial, result: '', reason: '', by: profile.name })
  const { images } = useDraft(key)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const sending = useRef(false)
  const { reopen, steps } = draft
  const changed = current.verlauf.length !== steps
  const reason = withAttachments(draft.reason, images)
  const incomplete = !reopen && (!draft.result.trim() || !reason.trim() || reason.length > 100000 || !draft.by.trim())
  function reset() {
    clear()
    setDraft(key, { images: [] })
  }
  async function submit() {
    if (sending.current || incomplete || changed || picking) return
    sending.current = true
    setBusy(true)
    const value = reopen ? null : { ...draft, reason }
    const now = Date.now()
    const result = await save('fragen', id, latest => recordDecision(latest, profile, steps, value, now), { images: toUploads(images) })
    sending.current = false
    setBusy(false)
    if (!result.ok) return showError(result.message)
    reset()
    if (!navigation.isFocused()) return
    successFeedback()
    router.replace(reopen ? `/question/${id}` : `/decision/${id}`)
  }
  return (
    <Page title={reopen ? 'Frage wieder öffnen' : 'Entscheidung festhalten'}>
      <T variant="heading">{current.titel}</T>
      {reopen ? <>
        <T>{decisionOf(current)?.ergebnis}</T>
        <T>Die bisherige Entscheidung bleibt im Verlauf sichtbar. Alle Mitglieder können wieder antworten.</T>
      </> : <>
        <Field label="Was wurde entschieden?" value={draft.result} editable={!busy} maxLength={500}
          onChangeText={result => set(previous => ({ ...previous, result }))} multiline />
        <T variant="label">Warum? Welche Einwände bleiben?</T>
        <WritingField label="Warum? Welche Einwände bleiben?" value={draft.reason} disabled={busy} draftKey={key}
          change={reason => set(previous => ({ ...previous, reason }))} onPicking={setPicking} />
        <Field label="Entschieden von" value={draft.by} editable={!busy} maxLength={100} onChangeText={by => set(previous => ({ ...previous, by }))} />
        <T muted>Alle Mitglieder sehen die Entscheidung und ihre Begründung. Die Diskussion wird abgeschlossen.</T>
      </>}
      {!busy && changed && <>
        <T role="alert" color={colors.warning}>Der Verlauf hat sich geändert. Prüfe die Diskussion vor einem neuen Versuch.</T>
        <Actions>
          <Button label="Entwurf verwerfen und Diskussion ansehen" variant="plain" onPress={() => { reset(); router.replace(`/question/${id}`) }} />
        </Actions>
      </>}
      <PlanningActions>
        <Button label="Abbrechen" variant="plain" disabled={busy || picking}
          onPress={() => router.canGoBack() ? router.back() : router.replace(`/question/${id}`)} />
        <Button label={reopen ? 'Wieder öffnen' : 'Festhalten'} disabled={incomplete || changed || picking} busy={busy} onPress={() => { void submit() }} />
      </PlanningActions>
    </Page>
  )
}
const styles = StyleSheet.create({
  line: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  check: { width: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: morning.green },
  source: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: morning.line }
})
