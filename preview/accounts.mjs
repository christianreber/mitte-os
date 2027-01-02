import {randomBytes,randomUUID} from 'node:crypto'
import {transaction} from '../apps/staging/data.mjs'
import {workspaceSamples} from './workspace-samples.mjs'

// The subject is a pseudonym produced by the production worker. It never appears in
// the shared member directory. The private mapping is outside the product schema.
export async function testAccounts({pool,konten:accounts,faktoren:factors}) {
  await pool.query(`CREATE TABLE IF NOT EXISTS public.preview_identity (
    subject text PRIMARY KEY, account integer UNIQUE NOT NULL REFERENCES mitte.konto(id) ON DELETE CASCADE
  )`)
  await pool.query('REVOKE ALL ON public.preview_identity FROM PUBLIC')
  const assignSamples=await workspaceSamples(pool)
  return async subject=>{
    if (typeof subject!=='string' || !/^[\w-]{43}$/.test(subject)) throw new Error('Invalid dev subject')
    const user=await transaction(pool,async db=>{
      // Serialize first access on two devices. Never attach an existing account by name or email.
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[subject])
      const {rows:[current]}=await db.query(`SELECT k.id,k.name,k.uid,k.mail,k.aktiv FROM public.preview_identity p
        JOIN mitte.konto k ON k.id=p.account WHERE p.subject=$1`,[subject])
      if (current) {
        if (!current.aktiv || !current.uid) throw new Error('Inactive development account')
        await assignSamples(db,current)
        return current
      }
      const uid=randomUUID(),mail='dev-'+uid+'@example.org'
      const name='Testmitglied '+randomBytes(5).toString('hex')
      const {rows:[{id}]}=await db.query(`INSERT INTO mitte.konto(mail,name,uid,verwaltung)
        VALUES($1,$2,$3,false) RETURNING id`,[mail,name,uid])
      await db.query('INSERT INTO public.preview_identity(subject,account) VALUES($1,$2)',[subject,id])
      await assignSamples(db,{id,name})
      return {mail,uid}
    })
    // Use the ordinary local-only session + consent flow. No MITTE password or
    // underlying session ever enters the preview. Synthetic secrets stay in memory.
    if (!accounts.has(user.uid)) accounts.set(user.uid,randomBytes(32).toString('hex'))
    factors.add(user.uid)
    return {mail:user.mail,password:accounts.get(user.uid)}
  }
}
