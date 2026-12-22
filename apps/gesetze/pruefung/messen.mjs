// Vergleicht die Erkennung mit von Hand erstellten Lösungen. Aufruf: node apps/gesetze/pruefung/messen.mjs [a b c]
import { readFileSync } from 'node:fs'
import { BESTAND, alleKuerzel, gesetzLesen, listeLesen } from '../bestand.mjs'
import { namensverzeichnis } from '../namen.mjs'
import { erkennen, schluessel, umgebung } from '../verweise.mjs'

const ordner = process.env.GESETZE_ORDNER || BESTAND
// Bei Rechtsakten ohne Kennung, etwa Tarifverträgen, zählt nur, dass der richtige Name erkannt ist.
const vergleichbar = (s) => (s[0] === '?' && s[1] !== ' ' ? s.split(' ')[0] : s)
const prozent = (teil, rest) => (100 * teil / (teil + rest)).toFixed(1) + ' %'

const namen = namensverzeichnis({ namen: listeLesen(ordner, 'namen'), kurztitel: listeLesen(ordner, 'kurztitel'), gesetze: alleKuerzel(ordner).map((k) => gesetzLesen(ordner, k)) })
for (const n of process.argv.length > 2 ? process.argv.slice(2) : ['a', 'b', 'c']) {
  const { faelle } = JSON.parse(readFileSync(new URL(`./stichprobe-${n}.json`, import.meta.url), 'utf8'))
  const umgebungen = new Map(), fehler = []
  let richtig = 0, falsch = 0, uebersehen = 0
  faelle.forEach((f, i) => {
    if (!umgebungen.has(f.gesetz)) umgebungen.set(f.gesetz, umgebung(gesetzLesen(ordner, f.gesetz), namen))
    const soll = new Set(f.soll.map(vergleichbar)), ist = new Set(erkennen(f.text, namen, umgebungen.get(f.gesetz)(f.vorschrift, f.absatz)).map(schluessel).map(vergleichbar))
    for (const s of soll) if (ist.has(s)) richtig++; else { uebersehen++; fehler.push(`#${i} ${f.gesetz} ${f.vorschrift} übersehen: ${s}`) }
    for (const s of ist) if (!soll.has(s)) { falsch++; fehler.push(`#${i} ${f.gesetz} ${f.vorschrift} falsch: ${s}`) }
  })
  console.log([`Stichprobe ${n}: ${richtig} richtig, ${falsch} falsch, ${uebersehen} übersehen. Gefunden ${prozent(richtig, uebersehen)}, davon korrekt ${prozent(richtig, falsch)}`, ...fehler].join('\n'))
}
