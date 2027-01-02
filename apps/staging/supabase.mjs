import { bekanntesPasswort } from './passwortschutz.mjs'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { pruefe } from './regeln.mjs'
import { medienformate } from '../api/medien.mjs'

const optionen={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}
function daten(antwort) {
  if (antwort.error) throw antwort.error
  return antwort.data
}

export function anbieter(url,oeffentlich,geheim) {
  // Der privilegierte Client erhält nie die Sitzung eines Mitglieds.
  const dienst=createClient(url,geheim,optionen)
  const admin=dienst.auth.admin
  return {
    bekanntesPasswort,
    async registrieren(email,password) {
      return daten(await admin.createUser({email,password,email_confirm:true})).user.id
    },
    async passwort(uid,password) {
      daten(await admin.updateUserById(uid,{password}))
    },
    async entfernen(uid) {
      const {error}=await admin.deleteUser(uid)
      // Bei einer Wiederholung kann die Anmeldung schon entfernt sein.
      if (error && error.status!==404) throw error
    },
    async anmelden(konto,password) {
      const {auth}=createClient(url,oeffentlich,optionen)
      const {data,error}=await auth.signInWithPassword({email:konto.mail,password})
      pruefe(!error && data.user.id===konto.uid && data.user.email_confirmed_at,401)
      const faktoren=daten(await auth.mfa.listFactors())
      const alt=faktoren.totp.filter(f=>f.status==='verified')
      async function pruefen(id,code) {
        const {error}=await auth.mfa.challengeAndVerify({factorId:id,code})
        if (error) return false
        return daten(await auth.mfa.getAuthenticatorAssuranceLevel()).currentLevel==='aal2'
      }
      async function einrichten(ersetzen=[]) {
        const neu=daten(await auth.mfa.enroll({factorType:'totp',issuer:'MITTE OS',friendlyName:'MITTE '+randomUUID()}))
        return {uri:neu.totp.uri,async bestaetigen(code) {
          if (!await pruefen(neu.id,code)) return false
          for (const f of ersetzen) daten(await auth.mfa.unenroll({factorId:f.id}))
          await auth.signOut({scope:'local'})
          return true
        }}
      }
      // Bei einem Verlust sperrt die Datenbank zuerst jede normale Anmeldung mit Passwort.
      // Nur der eigens bestätigte Vorgang darf dann einen neuen Faktor registrieren.
      async function wechsel(code) {
        if (code) {
          pruefe(alt.length && await pruefen(alt[0].id,code),403)
          for (const f of faktoren.all.filter(f=>f.factor_type==='totp' && f.status==='unverified')) {
            daten(await auth.mfa.unenroll({factorId:f.id}))
          }
          return einrichten(alt)
        }
        for (const f of faktoren.all.filter(f=>f.factor_type==='totp')) {
          daten(await admin.mfa.deleteFactor({userId:konto.uid,id:f.id}))
        }
        return einrichten()
      }
      if (konto.wechsel) return {wechsel,bestaetigen:async()=>false}
      if (!alt.length) {
        for (const f of faktoren.all.filter(f=>f.status==='unverified')) daten(await auth.mfa.unenroll({factorId:f.id}))
        return einrichten()
      }
      return {wechsel,async bestaetigen(code) {
        if (!await pruefen(alt[0].id,code)) return false
        await auth.signOut({scope:'local'})
        return true
      }}
    },
    async speicher({einrichten=true,speicherStand}={}) {
      const name='mitte-staging'
      const vorhanden=daten(await dienst.storage.listBuckets()).find(b=>b.id===name)
      const formate=medienformate, neu='text/markdown'
      if (!vorhanden) {
        pruefe(einrichten,503)
        daten(await dienst.storage.createBucket(name,{public:false,fileSizeLimit:10485760,
          allowedMimeTypes:formate}))
      }
      const eimer=daten(await dienst.storage.getBucket(name))
      pruefe(eimer.public===false,503)
      if (!formate.every(typ=>eimer.allowed_mime_types?.includes(typ))) {
        // Staging darf nur Markdown zum ausdrücklich geprüften Stand hinzufügen.
        // Jede spätere Änderung des Speichers macht diese Freigabe ungültig.
        if (!einrichten) {
          const vorher=formate.filter(typ=>typ!==neu)
          pruefe(speicherStand && Date.parse(speicherStand)===Date.parse(eimer.updated_at) &&
            eimer.id===name && Number(eimer.file_size_limit)===10485760 &&
            vorher.length===eimer.allowed_mime_types?.length &&
            vorher.every(typ=>eimer.allowed_mime_types.includes(typ)),503)
        }
        daten(await dienst.storage.updateBucket(name,{public:false,fileSizeLimit:eimer.file_size_limit??10485760,
          allowedMimeTypes:[...new Set([...(eimer.allowed_mime_types||[]),...formate])]}))
        const danach=daten(await dienst.storage.getBucket(name))
        pruefe(danach.public===false && Number(danach.file_size_limit)===Number(eimer.file_size_limit??10485760) &&
          formate.every(typ=>danach.allowed_mime_types?.includes(typ)),503)
      }
      const dateien=dienst.storage.from(name)
      return {
        async schreiben(b) { daten(await dateien.upload(b.pfad,b.puffer,{contentType:b.format,upsert:false})) },
        async groesse(pfad) {
          const {size}=daten(await dateien.info(pfad))
          pruefe(Number.isSafeInteger(size) && size>=0,503)
          return size
        },
        async lesen(pfad) { return Buffer.from(await daten(await dateien.download(pfad)).arrayBuffer()) },
        async entfernen(pfad) { daten(await dateien.remove([pfad])) }
      }
    }
  }
}
