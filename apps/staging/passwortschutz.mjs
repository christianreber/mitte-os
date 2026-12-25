import {createHash} from 'node:crypto'

// Nur nach bestätigter Adresse und vollständiger Eingabe. Der externe Dienst
// erhält fünf Zeichen des Prüfwerts. Der Vergleich findet hier statt.
export async function bekanntesPasswort(passwort,abrufen=fetch) {
  const wert=createHash('sha1').update(passwort,'utf8').digest('hex').toUpperCase()
  const r=await abrufen('https://api.pwnedpasswords.com/range/'+wert.slice(0,5),{
    headers:{'Add-Padding':'true'},redirect:'error',signal:AbortSignal.timeout(3500)
  })
  if (!r.ok) throw new Error('Passwortprüfung nicht verfügbar')
  const zeilen=(await r.text()).trim().split(/\r?\n/)
  if (!zeilen.every(z=>/^[A-F0-9]{35}:\d+$/.test(z))) throw new Error('Ungültige Antwort der Passwortprüfung')
  return zeilen.some(z=>z.slice(0,35)===wert.slice(5) && Number(z.slice(36))>0)
}
