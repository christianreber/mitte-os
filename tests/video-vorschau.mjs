import {randomUUID} from 'node:crypto'
import {konferenzZugang} from '../apps/api/konferenz.mjs'
import {aufnahmeZugang,aufnahmedienst} from '../apps/staging/aufnahmespeicher.mjs'

export function videoVorschau(env,mitAufnahme) {
  if (!mitAufnahme) {
    const video=konferenzZugang(env)
    if (video && !video.lokal) throw new Error('Die normale Vorschau erlaubt nur lokales LiveKit.')
    return {video}
  }
  // Keine Zugangsdaten aus Staging oder dem Livebetrieb als Ersatz verwenden.
  const test={}
  for (const [name,wert] of Object.entries(env)) {
    if (name.startsWith('MITTE_TEST_LIVEKIT_')) test[name.slice('MITTE_TEST_'.length)]=wert
    if (name.startsWith('MITTE_TEST_AUFNAHME_')) test[name.replace('MITTE_TEST_','MITTE_')]=wert
  }
  const zugang=konferenzZugang(test)
  if (!zugang || zugang.lokal) throw new Error('Für Aufnahmen ist ein eigenes Testprojekt in LiveKit Cloud erforderlich.')
  const speicher=aufnahmeZugang(test)
  if (!speicher) throw new Error('Für Aufnahmen ist ein eigener privater Testspeicher erforderlich.')
  const video={...zugang,testprojekt:true,raumPraefix:'vorschau-'+randomUUID()+'-'}
  return {video,aufnahme:{speicher:speicher.speicher,dienst:aufnahmedienst(video,speicher.ziel)}}
}
