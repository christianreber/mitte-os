import { Platform } from 'react-native'

import { serverOrigin } from './config'

const requestTimeout = 30_000

export type RequestOptions = {
  method?: 'GET' | 'PUT' | 'POST'
  account?: number
  json?: unknown
  multipart?: FormData
  form?: Record<string, string>
  signal?: AbortSignal
  timeout?: number
}

export async function request(path: string, options: RequestOptions = {}): Promise<Response> {
  const { method = 'GET', account, json, form, multipart, signal, timeout = requestTimeout } = options
  const headers: Record<string, string> = {}
  if (account) headers['X-Mitte-Profil'] = String(account)
  if (json !== undefined) headers['Content-Type'] = 'application/json'
  if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded'
  // Browsers add this themselves. The server refuses every write without it.
  if (Platform.OS !== 'web' && method !== 'GET') headers.Origin = serverOrigin

  return fetch(serverOrigin + path, {
    method,
    headers,
    credentials: 'include',
    signal: requestSignal(timeout, signal),
    body: multipart ? multipart : form ? new URLSearchParams(form).toString() : json === undefined ? undefined : JSON.stringify(json)
  })
}

// fetch resolves at the headers. The signal must still cover the caller's body read.
function requestSignal(timeout: number, caller?: AbortSignal): AbortSignal {
  if (caller?.aborted) return caller
  if (typeof AbortSignal.timeout === 'function' && (!caller || typeof AbortSignal.any === 'function')) {
    const deadline = AbortSignal.timeout(timeout)
    return caller ? AbortSignal.any([caller, deadline]) : deadline
  }

  // Older web views lack AbortSignal.any. Release the listener at the deadline.
  const controller = new AbortController()
  const abort = () => {
    clearTimeout(timer)
    caller?.removeEventListener('abort', abort)
    controller.abort()
  }
  const timer = setTimeout(abort, timeout)
  caller?.addEventListener('abort', abort)
  return controller.signal
}

export function writeError(response: Response): string {
  switch (response.headers.get('X-Mitte-Dateipruefung')) {
    case 'fund': return 'Eine Datei wurde als möglicherweise schädlich erkannt. Entferne sie.'
    case 'format': return 'Eine Datei ließ sich nicht vollständig prüfen. Entferne oder ersetze sie.'
    case 'fehlt': return 'Die Virenprüfung ist noch nicht eingerichtet. Du kannst vorerst nur Bilder hochladen.'
    case 'unterbrochen': return 'Die Virenprüfung konnte nicht abgeschlossen werden. Bitte versuche es erneut.'
  }
  switch (response.status) {
    case 401: return 'Deine Sitzung ist abgelaufen. Sichere deinen Entwurf vor der erneuten Anmeldung.'
    case 403: return 'Dazu fehlt dir die Berechtigung.'
    case 409: return 'Der Stand hat sich geändert. Prüfe den aktuellen Eintrag vor einem weiteren Versuch.'
    case 412: return 'Nicht gesendet. Bitte prüfe deine Einstellungen unter „Sicherheit“.'
    case 413: return 'Die Anhänge sind zu groß. Entferne oder verkleinere ein Bild.'
    case 429: return 'Zu viele Versuche. Bitte warte zehn Minuten und versuche es erneut.'
    case 400: case 415: case 422: return 'Bitte prüfe deine Eingaben und die Dateien.'
  }
  return 'Keine Bestätigung erhalten. Prüfe deine Verbindung und versuche es erneut.'
}
export const connectionError = 'Keine Bestätigung erhalten. Prüfe deine Verbindung und versuche es erneut.'
