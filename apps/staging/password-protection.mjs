import {createHash} from 'node:crypto'

// Only after a confirmed address and complete input. The external service
// receives five characters of the hash. The comparison happens here.
export async function knownPassword(password,retrieve=fetch) {
  const value=createHash('sha1').update(password,'utf8').digest('hex').toUpperCase()
  const r=await retrieve('https://api.pwnedpasswords.com/range/'+value.slice(0,5),{
    headers:{'Add-Padding':'true'},redirect:'error',signal:AbortSignal.timeout(3500)
  })
  if (!r.ok) throw new Error('Passwortprüfung nicht verfügbar')
  const lines=(await r.text()).trim().split(/\r?\n/)
  if (!lines.every(z=>/^[A-F0-9]{35}:\d+$/.test(z))) throw new Error('Ungültige Antwort der Passwortprüfung')
  return lines.some(z=>z.slice(0,35)===value.slice(5) && Number(z.slice(36))>0)
}
