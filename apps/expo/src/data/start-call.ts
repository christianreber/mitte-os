import { request } from './http'

let starting = false

export async function startCall(account: number, recipient: number) {
  if (starting) return
  const unavailable = 'Der Anruf ist gerade nicht möglich. Bitte prüfe die Verbindung.'
  // Browsers require a synchronous popup. Electron accepts only the final room URL.
  const desktop = navigator.userAgent.includes('Electron/')
  const tab = desktop ? null : window.open('about:blank')
  if (!desktop && !tab) return 'Bitte erlaube MITTE im Browser, neue Tabs zu öffnen.'
  starting = true
  let launched = false
  try {
    if (tab) tab.opener = null
    const reply = await request('/api/anrufe', { method: 'POST', account, json: { an: recipient } })
    if (reply.status === 429) return 'Zu viele Anrufe in kurzer Zeit. Bitte warte einen Moment.'
    if (!reply.ok) return unavailable
    const { id, status } = await reply.json()
    if (status === 'besetzt') return 'Dieses Mitglied ist gerade in einem anderen Anruf.'
    if (status === 'belegt') return 'Du bist schon in einem Anruf.'
    if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) return unavailable
    const room = '/os/konferenz/' + id + '#direkt'
    if (!tab) {
      window.open(room)
      return
    }
    if (tab.closed) {
      void request('/api/anrufe/' + id + '/beenden', { method: 'POST', account }).catch(() => {})
      return
    }
    tab.location.replace(room)
    launched = true
  } catch {
    return unavailable
  } finally {
    starting = false
    if (!launched) tab?.close()
  }
}
