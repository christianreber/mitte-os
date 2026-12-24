// Bringt quellen/gesetze auf den Stand von gesetze-im-internet.de. Aufruf: node apps/gesetze/aktualisieren.mjs
// Fragt jedes Gesetz an und lädt nur geänderte. Mit dem Zusatz „alles“ lädt es alle neu, nötig nach einer Änderung an einlesen.mjs. Danach die Änderungen mit git prüfen und committen.
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as warten } from 'node:timers/promises'
import { BESTAND, alleKuerzel, gesetzAlsText, gesetzDatei, listeSchreiben, pruefsumme, schreiben, standLesen } from './bestand.mjs'
import { gesetzAusXml } from './einlesen.mjs'
import * as netz from './quelle.mjs'

const GLEICHZEITIG = 3, PAUSE = 700

export async function aktualisieren({ ordner = BESTAND, quelle = netz, pause = PAUSE, alles = false, melden = console.log } = {}) {
  const beginn = new Date().toISOString(), bisher = existsSync(join(ordner, 'stand.json')) ? standLesen(ordner) : null
  const kuerzel = await quelle.verzeichnis(), vorhanden = existsSync(join(ordner, 'texte')) ? alleKuerzel(ordner) : []
  // Eine unvollständige Antwort soll nicht den Bestand löschen.
  if (!kuerzel.length || kuerzel.length < vorhanden.length * 0.9) throw new Error(`Das Verzeichnis nennt nur ${kuerzel.length} Gesetze, vorhanden sind ${vorhanden.length}. Nichts geändert.`)
  const [namen, kurztitel] = await Promise.all([quelle.namenLaden(), quelle.kurztitelLaden()])
  if (!namen.length || !kurztitel.length) throw new Error('Die Listen der Gesetzesnamen sind leer. Nichts geändert.')

  const offen = [...kuerzel], fehler = []
  let geladen = 0, fertig = 0
  await Promise.all(Array.from({ length: GLEICHZEITIG }, async () => {
    for (let k; (k = offen.shift());) {
      const datei = gesetzDatei(ordner, k)
      try {
        const xml = await quelle.gesetzXml(k, !alles && existsSync(datei) ? bisher?.abgerufen : undefined)
        if (xml) { schreiben(datei, gesetzAlsText(gesetzAusXml(xml, k))); geladen++ }
      } catch (f) { fehler.push(k); melden(`${k}: ${f.message}`) }
      if (++fertig % 500 === 0) melden(`${fertig} von ${kuerzel.length}`)
      await warten(pause)
    }
  }))
  const entfallen = vorhanden.filter((k) => !kuerzel.includes(k))
  for (const k of entfallen) rmSync(gesetzDatei(ordner, k))
  listeSchreiben(ordner, 'namen', namen)
  listeSchreiben(ordner, 'kurztitel', kurztitel)
  // Nach einem Fehler gilt weiter der alte Zeitpunkt, damit der nächste Lauf nichts übersieht.
  const abgerufen = fehler.length ? bisher?.abgerufen ?? null : beginn
  schreiben(join(ordner, 'stand.json'), JSON.stringify({ abgerufen, gesetze: alleKuerzel(ordner).length, pruefsumme: pruefsumme(ordner) }, null, 2) + '\n')
  return { geladen, entfallen, fehler }
}

if (import.meta.main) {
  const { geladen, entfallen, fehler } = await aktualisieren({ alles: process.argv[2] === 'alles' })
  console.log(`${geladen} geladen, ${entfallen.length} entfallen${entfallen.length ? ` (${entfallen.join(', ')})` : ''}, ${fehler.length} Fehler`)
  if (fehler.length) { console.log('Bitte noch einmal starten: ' + fehler.join(', ')); process.exitCode = 1 }
}
