import type { Message } from '../domain/types.ts'

import type { Draft } from './drafts.ts'

const key = 'mitte.expo.drafts.v1'
const logout = 'mitte.expo.signedOut'
const lifetime = 30 * 60 * 1000

type Recovery = {
  account: number
  until: number
  marker: string | null
  entries: [string, Draft][]
  forms: [string, unknown][]
  outgoing: { name: string; id: string; text: string }[]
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
  if (poll !== undefined && (!poll || !Array.isArray(poll.options) || !poll.options.every(v => typeof v === 'string') ||
    typeof poll.title !== 'string' || typeof poll.deadline !== 'string' || typeof poll.hideNames !== 'boolean' ||
    typeof poll.multiple !== 'boolean')) return []
  return text || poll ? [[name, { text, poll, offset, replyTo, images: [] }]] : []
}

/** Hand off drafts once, only during reauthentication in this tab or native process. */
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
        text: message.inhalt.replace(/!\[[^\]\n]*\]\((?:bild|pdf|video|md):[a-z0-9]+\)/gi, '').trim()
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
      } catch { /* Ignore incomplete handoffs. */ }
      finally { discard() }
    }
  }
}
