import { createHash } from 'node:crypto'
import { dateiLesen } from '../api/website.mjs'

// Nur feste Verweise aus der Oberfläche. Private Uploads laufen über /api/bilder.
const dateien=new Map()
const medien=['/os/medien/geist.woff2','/os/medien/zeichen.webp','/os/bildzeichen/hugeicons.svg']
const beispiel='/os/beispiele.js'
const vorlage=(await dateiLesen('/os/index.html')).inhalt.toString()

async function aufnehmen(pfad) {
  const datei=pfad===beispiel
    ? {inhalt:Buffer.from('const personen = [], beispiele = []'),format:'text/javascript; charset=utf-8'}
    : await dateiLesen(pfad)
  let inhalt=datei.inhalt
  if (['/os/gestaltung.css','/os/navigation.js','/os/agenten.js','/os/verweise.js','/os/bildzeichen.js'].includes(pfad)) {
    let quelle=inhalt.toString().replace('url("medien/geist.woff2")','url("/os/medien/geist.woff2")')
    for (const medium of medien) quelle=quelle.replaceAll(medium,medium+dateien.get(medium).version)
    inhalt=Buffer.from(quelle)
  }
  const version='?v='+createHash('sha256').update(inhalt).digest('hex').slice(0,20)
  dateien.set(pfad,{...datei,inhalt,version})
}
await Promise.all(medien.map(aufnehmen))
const verweise=/(?:src|href)="(\/os\/[\w./-]+\.(?:css|js|png))"/g
await Promise.all([...vorlage.matchAll(verweise)].map(([,pfad])=>aufnehmen(pfad)))
// Der Changelog verlinkt nur den tatsächlich bereitgestellten Stand.
const stand=process.env.RENDER_GIT_COMMIT
const standAttribut=/^[0-9a-f]{40}$/.test(stand)?` data-stand="${stand}"`:''
// Nur Änderungen am ausgelieferten Webinhalt sollen die Desktop-App neu laden.
const seite=vorlage.replace(verweise,(verweis,pfad)=>verweis.slice(0,-1)+dateien.get(pfad).version+'"')
export const oberflaechenVersion=createHash('sha256').update(seite).digest('hex').slice(0,20)
export const oberflaeche=seite.replace('<html lang="de">',`<html lang="de"${standAttribut} data-oberflaeche="${oberflaechenVersion}">`)

export async function statischeDatei(url,res) {
  const datei=dateien.get(url.pathname)
  if (datei && url.search===datei.version) {
    res.setHeader('Cache-Control','private, max-age=31536000, immutable')
    return datei
  }
  // Alte Adressen nach einer Veröffentlichung nie dauerhaft mit neuem Inhalt belegen.
  return url.pathname===beispiel?datei:dateiLesen(url.pathname)
}
