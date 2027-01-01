import { useRef, useState } from 'react'

import { isClosed } from '@/domain/discussions'
import type { WorkshopCommand } from '@/domain/workshop'

import { setDraft, useDraft } from './drafts'
import { changeProject, newId } from './projects'
import { save, useWorkspace } from './workspace'

export function useInput(key: string) {
  const { text } = useDraft(key)
  return { value: text, onChangeText: (value: string) => setDraft(key, { text: value }) }
}

export function useWorkshopAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const previous = useRef<{ payload: string; request: string } | null>(null)
  async function submit(command: WorkshopCommand) {
    if (pending.current) return false
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const payload = JSON.stringify(command)
      if (previous.current?.payload !== payload) previous.current = { payload, request: newId() }
      const result = await changeProject({ kind: 'workshop', request: previous.current.request, command })
      if (!result.ok) setError(result.message)
      else previous.current = null
      return result.ok
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  return { busy, error, submit }
}

export function useDecision(id: string) {
  const { profile } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const result = useInput('decision/' + id)
  const reason = useInput('reason/' + id)
  async function record() {
    if (busy) return
    setBusy(true)
    const saved = await save('fragen', id, question => {
      if (!question || isClosed(question)) return null
      const step = { person: profile.name, zeit: Date.now(), ergebnis: result.value.trim(), grund: reason.value.trim() }
      return { ...question, verlauf: [...question.verlauf, step] }
    })
    setBusy(false)
    if (!saved.ok) return setError(saved.message)
    result.onChangeText('')
    reason.onChangeText('')
  }
  return { busy, error, result, reason, record }
}
