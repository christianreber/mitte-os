import { randomUUID } from 'expo-crypto'
import { useEffect, useRef, useState } from 'react'

import { currentConnection, isActive, operation, type Command, type Detail, type Development } from '@/domain/development'

import { useFormDraft } from './drafts'
import { connectionError, request, writeError } from './http'
import { refreshNow } from './polling'

const endpoint = '/api/entwicklung'
class Rejected extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function read<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Rejected(response.status, body?.error || writeError(response))
  }
  return response.json()
}

function currentProject(project: Development): Development {
  const connection = currentConnection(project.connection, Date.now())
  return connection === project.connection ? project : { ...project, connection }
}

/** One mounted viewer per MITTE account and route. Aborting a read never stops a worker. */
export function useDevelopment(account: number, id?: string) {
  const path = id ? endpoint + '/' + id : endpoint
  const [project, setProject] = useState<Development>()
  const [session, setSession] = useState<Detail>()
  const [denied, setDenied] = useState(false)
  const [offline, setOffline] = useState(false)
  const [failure, setFailure] = useState('')
  const [revision, refresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const mutation = useRef<AbortController | null>(null)
  const reading = useRef<AbortController | null>(null)
  const [last, remember, clear] = useFormDraft<ReturnType<typeof operation> | null>(['development', account, id ?? 'new', 'operation'].join('/'), null)

  function reject(error: unknown) {
    if (!(error instanceof Rejected) || ![401, 403, 404, 412].includes(error.status)) return false
    setProject(undefined)
    setSession(undefined)
    setDenied(true)
    if (error.status === 401 || error.status === 412) refreshNow()
    return true
  }

  useEffect(() => () => mutation.current?.abort(), [])
  const expiresAt = project?.connection?.status === 'connected' ? project.connection.expiresAt : undefined
  useEffect(() => {
    if (!expiresAt) return
    const timer = setTimeout(() => setProject(value => value && currentProject(value)), Math.max(0, Date.parse(expiresAt) - Date.now()))
    return () => clearTimeout(timer)
  }, [expiresAt])

  useEffect(() => {
    if (busy || denied) return
    let timer: ReturnType<typeof setTimeout>
    let nextProjectRead = 0

    async function poll() {
      clearTimeout(timer)
      reading.current?.abort()
      if (document.hidden || mutation.current) return
      reading.current = new AbortController()
      const { signal } = reading.current
      const options = { account, signal, timeout: 10_000 }
      let delay = 5000
      try {
        const [workspace, detail] = await Promise.all([
          Date.now() >= nextProjectRead ? request(endpoint, options).then(read<Development>) : undefined,
          id ? request(path, options).then(read<Detail>) : undefined
        ])
        if (signal.aborted || mutation.current) return
        if (workspace) {
          setProject(currentProject(workspace))
          if (detail) nextProjectRead = Date.now() + (detail.status === 'planned' || isActive(detail) ? 5000 : 30_000)
        }
        if (detail) setSession(detail)
        if (detail ? isActive(detail) : workspace?.sessions.some(isActive)) delay = 1000
        setOffline(false)
      } catch (error) {
        if (signal.aborted || mutation.current || reject(error)) return
        setOffline(true)
      }
      timer = setTimeout(poll, delay)
    }

    void poll()
    document.addEventListener('visibilitychange', poll)
    window.addEventListener('online', poll)
    return () => {
      reading.current?.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', poll)
      window.removeEventListener('online', poll)
    }
  }, [account, busy, denied, id, path, revision])

  async function submit(command: Command) {
    if (mutation.current || denied) return
    const controller = new AbortController()
    mutation.current = controller
    // Cancel older reads synchronously, including a poll in another render.
    reading.current?.abort()
    setBusy(true)
    setFailure('')
    try {
      const attempt = operation(command, last, randomUUID)
      remember(attempt)
      const json = { ...command, operationId: attempt.id }
      const options = { method: 'POST' as const, json, account, signal: controller.signal }
      if ('action' in command && (command.action === 'connect' || command.action === 'disconnect')) {
        const workspace = await read<Development>(await request(endpoint, options))
        if (controller.signal.aborted) return
        clear()
        setProject(currentProject(workspace))
        setOffline(false)
        return
      }
      const result = await read<Detail>(await request(path, options))
      if (controller.signal.aborted) return
      clear()
      if (id) setSession(result)
      setOffline(false)
      return result
    } catch (error) {
      if (!controller.signal.aborted && !reject(error)) setFailure(error instanceof Rejected ? error.message : connectionError)
    } finally {
      mutation.current = null
      setBusy(false)
      refresh(n => n + 1)
    }
  }

  return { project, session, submit, busy, failure, denied, offline, retry: () => refresh(n => n + 1) }
}
