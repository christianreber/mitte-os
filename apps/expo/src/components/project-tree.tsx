import { usePathname } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { isClosed } from '@/domain/discussions'
import { changeProject, useProject } from '@/data/projects'
import { useWorkspace } from '@/data/workspace'
import { mayOrganize, position, unfiled } from '@/domain/projects'
import { taskLabel } from '@/domain/tasks'
import { colors, isWeb, spacing } from '@/theme/tokens'

import { IconButton } from './button'
import { Icon } from './icon'
import { Row } from './list'
import { showError } from './notice'
import { ProjectDialog } from './project-dialog'
import type { Edit } from './project-dialog'
import { ProjectDrag } from './project-drag'
import { T } from './text'

function Fold({ title, open, toggle }: { title: string; open: boolean; toggle: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={'Aufklappen: ' + title}
      accessibilityState={{ expanded: open }} onPress={toggle} style={styles.fold}>
      <Icon name={open ? 'down' : 'next'} size={14} color={colors.textMuted} />
    </Pressable>
  )
}

export function ProjectTree({ id, sidebar = false }: { id: string; sidebar?: boolean }) {
  const { project, data, profile, plan } = useProject(id)
  const [edit, setEdit] = useState<Edit>()
  const [adding, setAdding] = useState(false)
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  const path = usePathname()
  if (!project || !profile.projektprobe) return null
  const canEdit = mayOrganize(project, data, profile)
  const questions = new Map(data.fragen.filter(q => q.projekt === id).map(q => [q.id, q]))
  const active = path.split('/').at(-1) ?? ''
  const selected = path.startsWith('/task/') ? data.aufgaben.find(t => t.id === active)?.frage ?? '' : active
  const current = position(plan, selected)
  const direct = sidebar && profile.projektprobe.workshop
    ? data.aufgaben.filter(t => t.projekt === id && (!t.frage || !questions.has(t.frage))) : []
  const lean = sidebar && !!profile.projektprobe.workshop
  const expanded = !sidebar || (folds[id] ?? (!!current || direct.some(t => t.id === active) || path === '/project/' + id))
  function fold(key: string, open: boolean, title: string) {
    return <Fold title={title} open={open} toggle={() => setFolds({ ...folds, [key]: !open })} />
  }
  async function move(kind: 'thread' | 'chat', entry: string, target: string, before?: string) {
    if (!canEdit) return
    const result = await changeProject({ project: id, kind, id: entry, target, before })
    if (!result.ok) return showError(result.message)
    setFolds(previous => ({ ...previous, [target]: true }))
  }
  function discussion(key: string, parent: string, child: boolean) {
    const q = questions.get(key)
    if (!q) return null
    const branch = child ? undefined : plan.groups.flatMap(g => g.threads).find(t => t.id === key)
    const open = !branch || !branch.children.length || (folds[key] ?? true)
    const tasks = data.aufgaben.filter(t => t.frage === key && t.projekt === id)
    return (
      <View key={key}>
        <ProjectDrag project={id} kind={child ? 'chat' : 'thread'} id={key} parent={parent} onMove={move}>
          <View style={styles.line}>
            {branch?.children.length ? fold(key, open, q.titel) : <Icon name={child ? 'messages' : 'discussions'} size={15} color={colors.textMuted} />}
            <View style={styles.grow}>
              <Row title={q.titel} compact href={`/question/${key}`} selected={active === key} />
            </View>
            {!child && !isClosed(q) && <IconButton icon="add" label={'Unterchat anlegen: ' + q.titel} onPress={() => setEdit({ kind: 'chat', parent: key })} />}
            {canEdit && !sidebar && <IconButton icon="more" label={'Verschieben: ' + q.titel} onPress={() => setEdit({ kind: 'move', id: key, child })} />}
          </View>
        </ProjectDrag>
        {open && (!!tasks.length || !!branch?.children.length) && <View style={styles.indent}>
          {tasks.map(task => <Row key={task.id} compact title={taskLabel(task) + ' · ' + task.titel} selected={active === task.id}
            leading={<Icon name="tasks" size={14} />} href={`/task/${task.id}`} />)}
          {branch?.children.map(entry => discussion(entry, key, true))}
        </View>}
      </View>
    )
  }
  return (
    <View>
      {sidebar && <View style={styles.line}>
        {fold(id, expanded, project.titel)}
        <View style={styles.grow}>
          <Row compact title={project.titel} leading={<Icon name="projects" size={16} />} href={`/project/${id}`} selected={active === id} />
        </View>
        {lean && expanded && <IconButton label={'Hinzufügen: ' + project.titel} icon="add" onPress={() => setAdding(!adding)} />}
      </View>}
      {expanded && <View style={sidebar ? styles.indent : undefined}>
        {lean && adding && <>
          <Row compact title="Thread anlegen" onPress={() => { setAdding(false); setEdit({ kind: 'thread', section: unfiled }) }} />
          {canEdit && <Row compact title="Abschnitt anlegen" onPress={() => { setAdding(false); setEdit({ kind: 'section' }) }} />}
        </>}
        {direct.map(task => <Row key={task.id} compact title={taskLabel(task) + ' · ' + task.titel} selected={active === task.id}
          leading={<Icon name="tasks" size={14} />} href={`/task/${task.id}`} />)}
        {plan.groups.map(group => {
          if (group.id === unfiled && !group.threads.length && (lean || plan.groups.length > 1)) return null
          const open = folds[group.id] ?? true
          return (
            <View key={group.id} style={styles.group}>
              <ProjectDrag project={id} kind="section" id={group.id} onMove={move}>
                <View style={styles.line}>
                  {fold(group.id, open, group.name)}
                  <T variant="small" muted style={styles.grow} numberOfLines={2}>{group.name}</T>
                  {canEdit && group.id !== unfiled && <IconButton icon="more" label={'Umbenennen: ' + group.name}
                    onPress={() => setEdit({ kind: 'section', id: group.id, title: group.name })} />}
                  <IconButton icon="add" label={'Thread anlegen: ' + group.name} onPress={() => setEdit({ kind: 'thread', section: group.id })} />
                </View>
              </ProjectDrag>
              {open && group.threads.map(t => discussion(t.id, group.id, false))}
            </View>
          )
        })}
        {canEdit && !lean && <Row compact title="Abschnitt anlegen" leading={<Icon name="add" size={15} />} onPress={() => setEdit({ kind: 'section' })} />}
      </View>}
      {edit && <ProjectDialog project={id} edit={edit} close={() => setEdit(undefined)} />}
    </View>
  )
}

export function ProjectNavigation({ sidebar = false }: { sidebar?: boolean }) {
  const { data } = useWorkspace()
  const [create, setCreate] = useState(false)
  return <>
    <View style={styles.line}>
      <View style={styles.grow}>{sidebar ? <Row compact title="Projekte" href="/projects" strong /> : <T muted>Alle Projekte</T>}</View>
      <IconButton label="Neues Projekt" icon="add" onPress={() => setCreate(true)} />
    </View>
    {data.projekte.map(p => <ProjectTree key={p.id} id={p.id} sidebar />)}
    {sidebar && <Row compact title="Teams" leading={<Icon name="teams" />} href="/team-rooms" />}
    {create && <ProjectDialog project="" edit={{ kind: 'project' }} close={() => setCreate(false)} />}
  </>
}
const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  fold: { width: isWeb ? 21 : 32, minHeight: isWeb ? 32 : 44, alignItems: 'center', justifyContent: 'center' },
  indent: { marginLeft: spacing.sm, paddingLeft: spacing.sm, borderLeftWidth: 1, borderLeftColor: colors.line },
  group: { marginBottom: spacing.sm },
  grow: { flex: 1, minWidth: 0 }
})
