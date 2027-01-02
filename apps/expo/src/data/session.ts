import { forgetDrafts } from './drafts'
import { request } from './http'
import { signedOut, synchronize, workspaceSession } from './workspace'

export type SignInResult = { step: 'code' } | { step: 'done' } | { step: 'error'; message: string }

const unreachable = 'Der Dienst ist nicht erreichbar. Bitte prüfe deine Verbindung.'

async function submit(path: string, form: Record<string, string>, invalid: string): Promise<SignInResult> {
  try {
    const response = await request(path, { method: 'POST', form })
    if (response.status === 429) {
      return { step: 'error', message: 'Zu viele Versuche. Bitte warte zehn Minuten und versuche es erneut.' }
    }
    if (response.status === 400 || response.status === 401) return { step: 'error', message: invalid }
    if (!response.ok) return { step: 'error', message: unreachable }
    // The service answers with a redirect: first to the second factor, then to the workspace.
    if (new URL(response.url).pathname === '/zweiter-faktor') return { step: 'code' }
    await synchronize(true)
    return { step: 'done' }
  } catch {
    return { step: 'error', message: unreachable }
  }
}

export const signIn = (mail: string, password: string) =>
  submit('/anmelden', { mail: mail.trim(), passwort: password, weiter: '/os/' },
    'Die E-Mail-Adresse oder das Passwort ist nicht richtig.')

export const confirmCode = (code: string) =>
  submit('/zweiter-faktor', { code: code.replace(/\s/g, '') }, 'Der Code ist ungültig oder abgelaufen.')

export async function signOut(): Promise<boolean> {
  try {
    const response = await request('/abmelden', { method: 'POST' })
    if (!response.ok) return false
    // The browser leaves the app. Showing the sign-in page as well would race with that.
    if (process.env.EXPO_OS === 'web') {
      forgetDrafts()
      window.location.assign('/')
    } else signedOut(true)
    return true
  } catch {
    return false
  }
}

const renewInterval = 30 * 60 * 1000
let renewalSession: number | undefined
let nextRenewal = 0
/** Only real use extends a session. Polling must not keep an abandoned one alive. */
export async function renewSession(account: number): Promise<void> {
  const session = workspaceSession()
  if (session === renewalSession && Date.now() < nextRenewal) return
  renewalSession = session
  nextRenewal = Date.now() + 60_000
  try {
    const response = await request('/api/sitzung', { method: 'PUT', account })
    if (session !== workspaceSession()) return
    if (response.status === 401) signedOut()
    else if (response.ok) nextRenewal = Date.now() + renewInterval
  } catch {
    // The next interaction tries again.
  }
}

export type Consent = { fassung: string; wortlaut: string; stand: { zeit: string; aktiv: boolean } | null }
export async function loadConsent(account: number): Promise<Consent | null> {
  try {
    const response = await request('/api/teilnahme', { account })
    return response.ok ? await response.json() as Consent : null
  } catch {
    return null
  }
}
export async function giveConsent(account: number, consent: Consent): Promise<boolean> {
  try {
    const response = await request('/api/teilnahme', {
      method: 'PUT', account, json: { fassung: consent.fassung, aktiv: true, bisher: consent.stand?.zeit ?? null }
    })
    if (response.ok) await synchronize(true)
    return response.ok
  } catch {
    return false
  }
}
