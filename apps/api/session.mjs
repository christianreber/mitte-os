// Browser and server use the same deadline in seconds.
export const sessionDuration = 31 * 24 * 60 * 60
// Without a number, the request ends every session except the current one.
export const signOutPath=/^\/api\/sitzungen\/(?:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/)?beenden$/
export const passkeyPath=/^\/api\/passkeys\/(?:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/(benennen|entfernen)|(pruefung|bestaetigen|vorbereiten|einrichten))$/

// Only store rough categories. The information is for orientation, never for
// authentication.
export function device(detail='') {
  const system=/iPhone|iPod/.test(detail)?'iPhone':/iPad/.test(detail)?'iPad':
    /Android/.test(detail)?'Android':/Windows/.test(detail)?'Windows':
    /Macintosh/.test(detail)?'macOS':/CrOS/.test(detail)?'ChromeOS':/Linux/.test(detail)?'Linux':''
  const browser=/Edg(e|A|iOS)?\//.test(detail)?'Edge':/Firefox|FxiOS/.test(detail)?'Firefox':
    /Chrome|CriOS/.test(detail)?'Chrome':/Safari/.test(detail)?'Safari':''
  return [browser,system].filter(Boolean).join(' auf ') || 'Unbekanntes Gerät'
}
