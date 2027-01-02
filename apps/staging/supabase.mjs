import { knownPassword } from './password-protection.mjs'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { assertThat } from './rules.mjs'
import { mediaFormats } from '../api/media.mjs'

const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}
function payload(reply) {
  if (reply.error) throw reply.error
  return reply.data
}

export function provider(url,isPublic,secret) {
  // The privileged client never receives a member's session.
  const service=createClient(url,secret,options)
  const admin=service.auth.admin
  return {
    bekanntesPasswort: knownPassword,
    async registrieren(email,password) {
      return payload(await admin.createUser({email,password,email_confirm:true})).user.id
    },
    async passwort(uid,password) {
      payload(await admin.updateUserById(uid,{password}))
    },
    async entfernen(uid) {
      const {error}=await admin.deleteUser(uid)
      // On a retry, the login may already be removed.
      if (error && error.status!==404) throw error
    },
    async anmelden(account,password) {
      const {auth}=createClient(url,isPublic,options)
      const {data,error}=await auth.signInWithPassword({email:account.mail,password})
      assertThat(!error && data.user.id===account.uid && data.user.email_confirmed_at,401)
      const factors=payload(await auth.mfa.listFactors())
      const old=factors.totp.filter(f=>f.status==='verified')
      async function check(id,code) {
        const {error}=await auth.mfa.challengeAndVerify({factorId:id,code})
        if (error) return false
        return payload(await auth.mfa.getAuthenticatorAssuranceLevel()).currentLevel==='aal2'
      }
      async function setUp(replace=[]) {
        const fresh=payload(await auth.mfa.enroll({factorType:'totp',issuer:'MITTE OS',friendlyName:'MITTE '+randomUUID()}))
        return {uri:fresh.totp.uri,async bestaetigen(code) {
          if (!await check(fresh.id,code)) return false
          for (const f of replace) payload(await auth.mfa.unenroll({factorId:f.id}))
          await auth.signOut({scope:'local'})
          return true
        }}
      }
      // On a loss, the database first blocks every normal sign-in with a password. Only
      // the specifically confirmed operation may then register a new factor.
      async function change(code) {
        if (code) {
          assertThat(old.length && await check(old[0].id,code),403)
          for (const f of factors.all.filter(f=>f.factor_type==='totp' && f.status==='unverified')) {
            payload(await auth.mfa.unenroll({factorId:f.id}))
          }
          return setUp(old)
        }
        for (const f of factors.all.filter(f=>f.factor_type==='totp')) {
          payload(await admin.mfa.deleteFactor({userId:account.uid,id:f.id}))
        }
        return setUp()
      }
      if (account.wechsel) return {wechsel: change,bestaetigen:async()=>false}
      if (!old.length) {
        for (const f of factors.all.filter(f=>f.status==='unverified')) payload(await auth.mfa.unenroll({factorId:f.id}))
        return setUp()
      }
      return {wechsel: change,async bestaetigen(code) {
        if (!await check(old[0].id,code)) return false
        await auth.signOut({scope:'local'})
        return true
      }}
    },
    async speicher({einrichten: setUp=true,speicherStand: storageState}={}) {
      const name='mitte-staging'
      const existing=payload(await service.storage.listBuckets()).find(b=>b.id===name)
      const formats=mediaFormats, fresh='text/markdown'
      if (!existing) {
        assertThat(setUp,503)
        payload(await service.storage.createBucket(name,{public:false,fileSizeLimit:10485760,
          allowedMimeTypes:formats}))
      }
      const bucket=payload(await service.storage.getBucket(name))
      assertThat(bucket.public===false,503)
      if (!formats.every(type=>bucket.allowed_mime_types?.includes(type))) {
        // Staging may only add Markdown to the explicitly checked state. Any
        // later change to the storage makes this approval invalid.
        if (!setUp) {
          const before=formats.filter(type=>type!==fresh)
          assertThat(storageState && Date.parse(storageState)===Date.parse(bucket.updated_at) &&
            bucket.id===name && Number(bucket.file_size_limit)===10485760 &&
            before.length===bucket.allowed_mime_types?.length &&
            before.every(type=>bucket.allowed_mime_types.includes(type)),503)
        }
        payload(await service.storage.updateBucket(name,{public:false,fileSizeLimit:bucket.file_size_limit??10485760,
          allowedMimeTypes:[...new Set([...(bucket.allowed_mime_types||[]),...formats])]}))
        const after=payload(await service.storage.getBucket(name))
        assertThat(after.public===false && Number(after.file_size_limit)===Number(bucket.file_size_limit??10485760) &&
          formats.every(type=>after.allowed_mime_types?.includes(type)),503)
      }
      const files=service.storage.from(name)
      return {
        async schreiben(b) { payload(await files.upload(b.pfad,b.puffer,{contentType:b.format,upsert:false})) },
        async groesse(path) {
          const {size}=payload(await files.info(path))
          assertThat(Number.isSafeInteger(size) && size>=0,503)
          return size
        },
        async lesen(path) { return Buffer.from(await payload(await files.download(path)).arrayBuffer()) },
        async entfernen(path) { payload(await files.remove([path])) }
      }
    }
  }
}
