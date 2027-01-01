import { Link } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { setDraft, useDraft } from '@/data/drafts'
import { useProject } from '@/data/projects'
import { useWorkspace } from '@/data/workspace'
import { isClosed } from '@/domain/discussions'
import { mayOrganize, position } from '@/domain/projects'
import { taskLabel } from '@/domain/tasks'
import type { Discussion } from '@/domain/types'
import { colors, spacing } from '@/theme/tokens'

import { Button, IconButton } from './button'
import { Row } from './list'
import { ProjectDialog } from './project-dialog'
import type { Edit } from './project-dialog'
import { T } from './text'

export function ProjectContext({ question }: { question: Discussion }) {
  const { data, profile, plan, project } = useProject(question.projekt)
  const [edit, setEdit] = useState<Edit>()
  const id = question.id
  const place = position(plan, id)
  const source = plan.origins[id]
  const parent = place?.child ? place.thread.id : undefined
  const linked = data.projekte.filter(p => p.frage === id)
  const tasks = data.aufgaben.filter(t => t.frage === id)
  const members = plan.participants[id] ?? []
  const active = !isClosed(question)
  if (question.vorstellung) return null
  return (
    <View>
      {project && place && <>
        <View style={styles.line}>
          <Link href={`/project/${project.id}`}><T variant="small" muted>{project.titel}  /  {place.group.name}</T></Link>
          {parent && <Link href={`/question/${parent}`}><T variant="small" muted> /  {data.fragen.find(q => q.id === parent)?.titel ?? 'Thread'}</T></Link>}
          <View style={styles.grow} />
          {active && <Button variant="plain" icon="members" label={`Mitglieder (${1 + members.filter(n => !data.konten.some(k => k.konto === n && k.name === question.person)).length})`}
            onPress={() => setEdit({ kind: 'invite', id })} />}
          {active && question.person === profile.name && !question.umfrage && !question.beitraege.some(r => r.umfrage) &&
            <IconButton label="Umbenennen" icon="settings" onPress={() => setEdit({ kind: 'rename', id, title: question.titel })} />}
          {mayOrganize(project, data, profile) && <IconButton label="Verschieben" icon="more"
            onPress={() => setEdit({ kind: 'move', id, child: place.child })} />}
        </View>
        {!place.child && place.thread.children.map(key => <Row key={key} compact
          title={data.fragen.find(q => q.id === key)?.titel ?? 'Unterchat'} href={`/question/${key}`} />)}
        <View style={styles.line}>
          {!place.child && active && <Button variant="secondary" icon="add" label="Unterchat" onPress={() => setEdit({ kind: 'chat', parent: id })} />}
          <Link href={{ pathname: '/task/new', params: { question: id, project: project.id } }}><T variant="label" color={colors.accent}>+ Aufgabe</T></Link>
          {source && source !== parent && <Link href={`/question/${source}`}><T variant="label" color={colors.accent}>Zum Ursprung</T></Link>}
          <View style={styles.grow} />
          <T variant="small" muted>Für alle Mitglieder sichtbar</T>
        </View>
      </>}
      {!profile.projektprobe?.workshop && !question.projekt && !linked.length && <Button label="Projekt daraus erstellen" variant="secondary" icon="projects"
        onPress={() => setEdit({ kind: 'project', source: id, title: question.titel })} />}
      {linked.map(p => <Row key={p.id} title={p.titel} subtitle="Projekt" href={`/project/${p.id}`} />)}
      {tasks.map(task => <Row key={task.id} title={taskLabel(task) + ' · ' + task.titel} href={`/task/${task.id}`} />)}
      {edit && <ProjectDialog project={question.projekt} edit={edit} close={() => setEdit(undefined)} />}
    </View>
  )
}

export function Mentions({ draftKey }: { draftKey: string }) {
  const { data } = useWorkspace()
  const draft = useDraft(draftKey)
  const match = /(?:^|\s)@([^@\n]{0,40})$/.exec(draft.text)
  const query = match?.[1]?.toLowerCase() ?? ''
  const members = data.konten.filter(k => k.status === 'aktiv' && k.name.toLowerCase().includes(query)).slice(0, 4)
  const agents = ['EVE','Codex','Gemini'].filter(name => name.toLowerCase().includes(query))
  const insert = (label: string) => setDraft(draftKey, { text: draft.text.slice(0, draft.text.lastIndexOf('@')) + label + ' ' })
  if (!match) return <View style={styles.line}><Button variant="plain" label="@ Erwähnen"
    onPress={() => setDraft(draftKey, { text: draft.text + (/\S$/.test(draft.text) ? ' @' : '@') })} /></View>
  return (
    <View style={styles.menu}>
      <View style={styles.line}>
        <T variant="small" muted>Mitglieder</T>
        {members.map(k => <Button variant="plain" key={k.konto} label={k.name}
          onPress={() => insert('[@' + k.name.replace(/[\[\]\\]/g, '\\$&') + '](/os/mitglieder/' + k.konto + ')')} />)}
      </View>
      <View style={styles.line}>
        <T variant="small" muted>KI · nicht verbunden</T>
        {agents.map(name => <Button variant="plain" key={name} label={'@' + name} onPress={() => insert('`@' + name + '`')} />)}
        <IconButton label="Auswahl schließen" icon="close" onPress={() => setDraft(draftKey, { text: draft.text.slice(0, draft.text.lastIndexOf('@')) + match[1] })} />
      </View>
    </View>
  )
}
const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  grow: { flex: 1 },
  menu: { backgroundColor: colors.card, padding: spacing.sm, gap: spacing.sm }
})
