import {randomUUID} from 'node:crypto'
import {conferenceAccess} from '../apps/api/conference.mjs'
import {recordingAccess,recordingService} from '../apps/staging/recording-storage.mjs'

export function videoPreview(env,withRecording) {
  if (!withRecording) {
    const video=conferenceAccess(env)
    if (video && !video.lokal) throw new Error('Die normale Vorschau erlaubt nur lokales LiveKit.')
    return {video}
  }
  // Do not use credentials from staging or live production as a substitute.
  const test={}
  for (const [name,value] of Object.entries(env)) {
    if (name.startsWith('MITTE_TEST_LIVEKIT_')) test[name.slice('MITTE_TEST_'.length)]=value
    if (name.startsWith('MITTE_TEST_AUFNAHME_')) test[name.replace('MITTE_TEST_','MITTE_')]=value
  }
  const access=conferenceAccess(test)
  if (!access || access.lokal) throw new Error('Für Aufnahmen ist ein eigenes Testprojekt in LiveKit Cloud erforderlich.')
  const storage=recordingAccess(test)
  if (!storage) throw new Error('Für Aufnahmen ist ein eigener privater Testspeicher erforderlich.')
  const video={...access,testprojekt:true,raumPraefix:'vorschau-'+randomUUID()+'-'}
  return {video,aufnahme:{speicher:storage.speicher,dienst:recordingService(video,storage.ziel)}}
}
