import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'

const password=randomUUID(),code='123456',proof={passwort: password,code}
const path='/api/sicherheit'
async function start(t) {
  const u=await testEnvironment(t)
  async function person(name,administration) {
    const uid=randomUUID(),mail=name+'@example.org'
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,verwaltung,teilnahme) VALUES($1,$2,$3,$4,$5) RETURNING id',[uid,mail,name,administration,onSignIn({meinungen:revision})])
    u.konten.set(uid,password)
    u.faktoren.add(uid)
    async function login() {
      const b=u.browser()
      assert.equal((await b('/anmelden',{mail,passwort: password})).status,303)
      return b
    }
    const b=await login()
    assert.equal((await b('/zweiter-faktor',{code})).status,303)
    return {b,login,id,mail,act:(action,fields={})=>b(path,{aktion: action,...proof,...fields},id)}
  }
  return {...u,person}
}

test('Backup codes are single-use. An aborted replacement setup does not grant access',async t=>{
  const u=await start(t),a=await u.person('lea',false)
  assert.equal((await a.act('codes',{code:'765432'})).status,403)
  const old=await (await a.act('codes')).json()
  const {codes}=await (await a.act('codes')).json()
  assert.equal(new Set(codes).size,8)
  const login=await a.login()
  assert.equal((await login('/zweiter-faktor',{ersatz:old.codes[1]})).status,401)
  const guest=await a.login()
  const r=await Promise.all([login,guest].map(b=>b('/zweiter-faktor',{ersatz:codes[0]})))
  assert.equal(r.filter(v=>v.status===303).length,1)
  assert.equal((await a.b(path)).status,401)
  const fresh=await a.login()
  assert.equal((await fresh('/zweiter-faktor',{code})).status,401)
  assert.equal((await fresh('/zweiter-faktor',{ersatz:codes[0]})).status,401)
  assert.equal((await fresh('/zweiter-faktor',{ersatz:codes[1]})).status,303)
  assert.match(await (await fresh('/zweiter-faktor')).text(),/Neue App bestätigen/)
  assert.equal((await fresh('/zweiter-faktor',{code:'000000'})).status,401)
  assert.match(await (await fresh('/zweiter-faktor',{code})).text(),/Neue App aktiviert/)
  assert.equal((await fresh(path)).status,401)
  assert.equal((await (await a.login())('/zweiter-faktor',{ersatz:codes[2]})).status,401)
  assert.equal((await (await a.login())('/zweiter-faktor',{code})).status,303)
})

test('A device switch needs the old and the new code. Access stays in place until the end',async t=>{
  const u=await start(t),a=await u.person('jan',false)
  assert.equal((await a.act('wechsel',{code:'000000'})).status,403)
  assert.equal((await a.act('wechsel')).status,200)
  assert.equal((await a.b('/zweiter-faktor',{code:'111111'})).status,401)
  assert.equal((await a.b(path)).status,200)
  assert.equal((await a.b('/zweiter-faktor',{code})).status,200)
  assert.equal((await a.b(path)).status,401)
})

test('Only another admin may approve the checked request. The code goes to the mailbox on file',async t=>{
  const u=await start(t),a=await u.person('jonas',false),b=await u.person('lea',true)
  const v=await a.login()
  await v('/zweiter-faktor',{hilfe:'ja'})
  const [question]=(await (await b.b(path)).json()).anfragen
  assert.equal(question.mail,a.mail)
  const f={antrag:question.antrag,geprueft:true}
  assert.equal((await a.act('freigeben',f)).status,403)
  assert.equal((await b.act('freigeben',{...f,geprueft:false})).status,403)
  assert.equal((await b.act('freigeben',f)).status,200)
  assert.equal((await b.act('freigeben',f)).status,409)
  const letter=u.post.at(-1)
  assert.equal(letter.mail,a.mail)
  const replacement=letter.text.match(/(?:[A-F0-9]{8}-){3}[A-F0-9]{8}/)[0]
  assert.equal((await v('/zweiter-faktor',{ersatz: replacement})).status,303)
  assert.equal((await v('/zweiter-faktor',{code})).status,200)
})

test('Admin accounts need approval from two other people. Expired codes remain invalid',async t=>{
  const u=await start(t),a=await u.person('adam',true),b=await u.person('lea',true),c=await u.person('kim',true)
  const v=await a.login()
  await v('/zweiter-faktor',{hilfe:'ja'})
  const {anfragen:[{antrag: application}]}=await (await b.b(path)).json()
  const f={antrag: application,geprueft:true}
  assert.equal((await a.act('freigeben',f)).status,403)
  assert.equal((await b.act('freigeben',f)).status,200)
  assert.equal((await b.act('freigeben',f)).status,403)
  assert.equal((await c.act('freigeben',f)).status,200)
  const replacement=u.post.at(-1).text.match(/(?:[A-F0-9]{8}-){3}[A-F0-9]{8}/)[0]
  await u.pool.query("UPDATE mitte.rueckweg SET bis=now()-interval '1 minute'")
  assert.equal((await v('/zweiter-faktor',{ersatz: replacement})).status,401)
})

test('Without sufficient independent review there is no approval and no misleading send notice',async t=>{
  const u=await start(t),a=await u.person('alex',true)
  await u.person('kim',true)
  const v=await a.login()
  assert.match(await (await v('/zweiter-faktor',{hilfe:'ja'})).text(),/zu wenige unabhängige/)
  assert.equal(u.post.length,0)
  assert.equal((await a.b(path)).status,200)
})

test('Rejection only ends the request and leaves the member\'s sign-in unchanged',async t=>{
  const u=await start(t),a=await u.person('lena',false),b=await u.person('jana',true)
  await (await a.login())('/zweiter-faktor',{hilfe:'ja'})
  const {anfragen:[{antrag: application}]}=await (await b.b(path)).json()
  assert.equal((await b.act('ablehnen',{antrag: application})).status,200)
  assert.equal((await b.act('freigeben',{antrag: application,geprueft:true})).status,409)
  assert.equal(u.post.at(-1).mail,a.mail)
  assert.equal((await a.b(path)).status,200)
})
