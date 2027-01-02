import type { Message } from '../domain/types.ts'

import type { Draft } from './drafts.ts'
import { unsentMessage, validPoll, withoutAttachments, writingForm } from './writing-drafts.ts'

const key = 'mitte.expo.drafts.v1'
const logout = 'mitte.expo.signedOut'
const writingLifetime = 8 * 60 * 60 * 1000
const lifetime = 30 * 60 * 1000

type Recovery = {
  account: number
  until: number
  marker: string | null
  entries: [string, Draft][]
  forms: [string, unknown][]
  outgoing: { name: string; id: string; text: string }[]
  unsent?: Message[]
}

function logoutMarker() {
  try { return typeof window === 'undefined' ? null : window.localStorage.getItem(logout) }
  catch { return null }
}

// Never write profile, application, invitation or other forms to browser storage.
// Keep only composer text, reply links and polls, without uploads or previews.
function composer(account: number, entry: [string, Draft]): [string, Draft][] {
  const [name, draft] = entry
  if (typeof name !== 'string' || !draft || typeof draft.text !== 'string') return []
  const [area, member, , suffix] = name.split('/')
  if (!(member === String(account) && ['question', 'task', 'messages'].includes(area)) &&
      !(area === String(account) && ['dokumente', 'feedback'].includes(member) && suffix === 'comments')) return []
  const { text, replyTo, poll, offset } = draft
  if (replyTo !== undefined && typeof replyTo !== 'string') return []
  if (offset !== undefined && (!Number.isSafeInteger(offset) || offset < 0)) return []
  if (!validPoll(poll) || (poll && typeof poll.title !== 'string')) return []
  return text || poll ? [[name, { text, poll, offset, replyTo, images: [] }]] : []
}

/** Restore scoped writing checkpoints and reconcile one-off reauthentication handoffs. */
export function createDraftRecovery() {
  let suspended: Recovery | undefined
  let marker = logoutMarker()

  function discard(explicit = false) {
    suspended = undefined
    if (typeof window === 'undefined') return
    try { window.sessionStorage.removeItem(key) } catch { /* No tab storage on native. */ }
    if (explicit) {
      // Other tabs can detect a deliberate sign-out even if their 401 arrives much later.
      try { window.localStorage.setItem(logout, String(Date.now())) } catch { /* Storage disabled. */ }
    }
  }

  function read(account: number): Recovery | undefined {
    try {
      if (!suspended && typeof window === 'undefined') return
      const value: Recovery = suspended ?? JSON.parse(window.sessionStorage.getItem(key) ?? 'null')
      const now = Date.now()
      if (!value || value.account !== account || value.marker !== logoutMarker() || !Number.isSafeInteger(value.until) ||
        value.until <= now || value.until > now + lifetime || !Array.isArray(value.entries)) return
      return value
    } catch { return undefined }
  }

  return {
    discard,
    checkpoint(
      account: number, drafts: Map<string, Draft>, forms: Map<string, unknown>, expires = writingLifetime, messages: Message[] = []
    ) {
      if (marker !== logoutMarker()) return null
      const entries = [...drafts].flatMap(entry => composer(account, entry))
      const writing = [...forms].flatMap(entry => writingForm(account, entry))
      const unsent = messages.flatMap(unsentMessage)
      if (!entries.length && !writing.length && !unsent.length) return null
      const data = JSON.stringify({ account, marker, until: Date.now() + expires, entries, forms: writing, unsent })
      return data.length <= 1_000_000 ? data : null
    },
    resume(account: number, raw: string, drafts: Map<string, Draft>, forms: Map<string, unknown>, unsent: Message[] = []) {
      try {
        if (raw.length > 1_000_000) return false
        const value: Recovery = JSON.parse(raw)
        const now = Date.now()
        if (!value || value.account !== account || value.marker !== logoutMarker() || !Number.isSafeInteger(value.until) ||
          value.until <= now || value.until > now + writingLifetime || !Array.isArray(value.entries) || !Array.isArray(value.forms)) return false
        const entries = value.entries.flatMap(entry => composer(account, entry))
        const writing = value.forms.flatMap(entry => writingForm(account, entry))
        for (const [name, draft] of entries) drafts.set(name, draft)
        for (const [name, form] of writing) forms.set(name, form)
        if (Array.isArray(value.unsent)) unsent.push(...value.unsent.flatMap(unsentMessage))
        return true
      } catch { return false }
    },
    retainFor(account: number) {
      // Consent can interrupt reauthentication. Do not consume or extend the handoff yet.
      if (!read(account)) discard()
    },
    suspend(account: number, drafts: Map<string, Draft>, forms: Map<string, unknown>, unsent: Message[] = []) {
      discard()
      if (marker !== logoutMarker()) return
      // A sent chat leaves the composer before the service confirms receipt.
      // Keep plain text only. An upload cannot be retried from its Markdown URL alone.
      const outgoing = unsent.map(message => ({
        name: 'messages/' + account + '/' + (Array.isArray(message.an) ? message.an.join('\n') : message.an),
        id: message.id,
        text: withoutAttachments(message.inhalt)
      }))
      suspended = { account, until: Date.now() + lifetime, marker, entries: [...drafts], forms: [...forms], outgoing }
      if (typeof window === 'undefined') return
      try {
        const entries = suspended.entries.flatMap(entry => composer(account, entry))
        if (entries.length || outgoing.length) window.sessionStorage.setItem(key, JSON.stringify({ account, until: suspended.until, marker, entries, outgoing }))
      } catch { /* Disabled or full storage must not block sign-in. */ }
    },
    restore(account: number, drafts: Map<string, Draft>, forms: Map<string, unknown>, delivered: Message[] = []) {
      marker = logoutMarker()
      try {
        const value = read(account)
        if (!value) return
        const entries = suspended ? suspended.entries : value.entries.flatMap(entry => composer(account, entry))
        for (const [name, draft] of entries) drafts.set(name, { ...draft })
        if (suspended) for (const [name, form] of suspended.forms) forms.set(name, form)
        // Do not resend automatically or revive text already delivered during expiry.
        if (Array.isArray(value.outgoing)) for (const { name, id, text } of value.outgoing.reverse()) {
          if (typeof name !== 'string' || !name.startsWith('messages/' + account + '/') || typeof text !== 'string' || !text ||
            delivered.some(entry => entry.id === id)) continue
          const current = drafts.get(name)
          drafts.set(name, { images: [], ...current, text: current?.text ? text + '\n\n' + current.text : text })
        }
        return true
      } catch { /* Ignore incomplete handoffs. */ }
      finally { discard() }
    }
  }
}
