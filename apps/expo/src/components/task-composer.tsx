import { useState } from 'react'

import { getDraft, setDraft, useDraft } from '@/data/drafts'
import { newId } from '@/data/projects'
import { useWorkshopAction } from '@/data/workshop'
import { useWorkspace } from '@/data/workspace'
import { isDone } from '@/domain/tasks'
import type { Task } from '@/domain/types'
import { parseAssignment } from '@/domain/workshop'
import type { Agent, Connection, Proposal, Work } from '@/domain/workshop'

import { AgentPicker } from './agent-picker'
import { IconButton } from './button'
import { Composer } from './composer'
import { showError } from './notice'
import { T } from './text'

export type Assignment = { parent?: Proposal; variant: boolean }
export type CommentActions = { busy: boolean; send: () => void }

export function TaskComposer({ task, work, edit, open, close, send, busy }: CommentActions & {
  task: Task; work?: Work; edit?: Assignment; open: (draft: Assignment) => void; close: (id?: string) => void
}) {
  const { profile } = useWorkspace()
  const preference = profile.projektprobe?.workshop?.preference
  const action = useWorkshopAction()
  const [id, setId] = useState(newId)
  const [agent, setAgent] = useState<Agent>(preference?.agent ?? 'Codex')
  const [connection, setConnection] = useState<Connection>(preference?.connection ?? 'subscription')
  const parent = edit?.parent
  const variant = edit?.variant ?? true
  const commentKey = 'task/' + task.id
  const newKey = 'job/' + task.id + '/new/true'
  const key = edit ? 'job/' + task.id + '/' + (parent?.id ?? 'new') + '/' + variant : commentKey
  const draft = useDraft(key)
  const enabled = !!work && !work.push && !isDone(task)
  const disabled = action.busy || busy

  // Keep the public comment and private assignment in separate drafts, even on cancel.
  function choose(value: Agent) {
    setAgent(value)
    if (!edit) open({ variant: true })
  }
  function detect(text: string, submitted = false) {
    if (edit || !enabled || draft.images.length) return
    const assignment = parseAssignment(text)
    if (!assignment) return
    // Wait for a complete word: the first token may still be the name of the agent.
    const body = text.replace(/^\s*@\s*mitte\s*/i, '')
    if (!submitted && (!/\S\s/.test(body) || /^claude\s+(c|co|cod)?$/i.test(body))) return
    if (getDraft(newKey).text) return
    setDraft(newKey, { text: assignment.prompt + (assignment.prompt && /\s$/.test(text) ? ' ' : '') })
    setDraft(commentKey, { text: '' })
    choose(assignment.agent)
  }
  async function submit() {
    const assignment = parseAssignment(draft.text)
    if (!edit && !assignment) return send()
    if (!enabled) return showError('Der Auftrag braucht eine offene Aufgabe und deinen Projektbeitritt.')
    if (draft.images.length) return showError('Bitte entferne die Anhänge. Die Probe verarbeitet nur Text.')
    if (!edit) {
      if (getDraft(newKey).text) return showError('Öffne zuerst deinen privaten Entwurf über „Agent“.')
      detect(draft.text, true)
      return
    }
    const prompt = assignment?.prompt ?? draft.text.trim()
    if (prompt.length > 1000) return showError('Bitte kürze den Auftrag auf 1.000 Zeichen.')
    const layout = /kompakt|einzeilig/i.test(prompt) ? 'compact'
      : /detail|trennlinie|mehrzeilig|umbruch/i.test(prompt) || parent?.output.layout === 'compact' ? 'detail' : 'compact'
    const title = parent && !variant ? parent.title : layout === 'compact' ? 'Kompakt' : 'Mit Details'
    if (await action.submit({ kind: 'run', id, task: task.id, source: work.source, agent: assignment?.agent ?? agent,
      connection, layout, title, prompt: prompt || task.titel, variant, parent: parent?.id })) {
      setDraft(key, { text: '' })
      setId(newId())
      close(id)
    }
  }

  const picker = enabled && <AgentPicker current={agent} connection={connection} active={!!edit}
    disabled={disabled} onAgent={choose} onConnection={setConnection} />
  return <>
    {action.error && edit && <T role="alert">{action.error}</T>}
    <Composer key={key} draftKey={key} autoFocus={!!edit} placeholder={edit ? 'Was soll sich ändern?' : 'Kommentar schreiben'}
      busy={disabled} disabled={action.busy} sendLabel={edit ? 'Entwurf simulieren' : 'Kommentar senden'}
      tools={!edit && picker} onTyped={detect} onSend={submit}
      toolbar={edit && <>
        {picker}
        <T style={{ flex: 1 }} muted variant="small" numberOfLines={1}>
          {parent ? parent.title + ' V' + parent.version : 'Privat'} · Simulation
        </T>
        <IconButton label="Auftrag schließen" icon="close" disabled={disabled} onPress={() => close()} />
      </>} />
  </>
}
