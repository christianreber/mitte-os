import { request } from './http'

// Only the web client shares an authenticated session with the existing conference room.
export async function startCall(account: number, recipient: number) {
  const unavailable = 'Der Anruf ist gerade nicht möglich. Bitte prüfe die Verbindung.'
  const tab = window.open('about:blank')
  if (!tab) return 'Bitte erlaube MITTE im Browser, neue Tabs zu öffnen.'
  let launched = false
  try {
    tab.opener = null
    const reply = await request('/api/anrufe', { method: 'POST', account, json: { an: recipient } })
    if (reply.status === 429) return 'Zu viele Anrufe in kurzer Zeit. Bitte warte einen Moment.'
    if (!reply.ok) return unavailable
    const { id, status } = await reply.json()
    if (status === 'besetzt') return 'Dieses Mitglied ist gerade in einem anderen Anruf.'
    if (status === 'belegt') return 'Du bist schon in einem Anruf.'
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return unavailable
    if (tab.closed) {
      void request('/api/anrufe/' + id + '/beenden', { method: 'POST', account }).catch(() => {})
      return
    }
    tab.location.replace('/os/konferenz/' + id + '#direkt')
    launched = true
  } catch {
    return unavailable
  } finally {
    if (!launched) tab.close()
  }
}
