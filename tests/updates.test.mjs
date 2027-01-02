import test from 'node:test'
import assert from 'node:assert/strict'
import { workspace } from './workspace.mjs'
import { publicUpdates } from '../apps/web/release-notes.js'

test('Website and changelog have the same order and the same public contributions',()=>{
  const {run}=workspace()
  const sections=run('news()').split('<section').slice(1)
  const {versionen: versions,namen: names}=publicUpdates()
  assert.deepEqual(versions.map(v=>v.nummer),['0.4','0.3','0.2','0.1'])
  assert.deepEqual(versions.filter(v=>v.aktuell).map(v=>v.nummer),[run('currentVersion')])
  for (const [i,v] of versions.entries()) {
    assert.ok(sections[i].includes('<h2>v'+v.nummer))
    assert.equal(sections[i].split('<li>').length-1,v.eintraege.length)
    for (const e of v.eintraege) {
      assert.ok(names[e.konto])
      assert.ok(sections[i].replace(/<[^>]*>/g,'').includes(e.text))
      for (const target of e.quellen) assert.ok(sections[i].includes('mitte-os/'+target))
    }
    for (const icon of v.auswahl) assert.ok(v.eintraege.some(e=>e.symbol===icon))
  }
})

test('PR #62 is linked with the original contribution and without private profile assignment',()=>{
  const {run}=workspace()
  const {versionen: versions,namen: names}=publicUpdates()
  const post=versions.find(v=>v.nummer==='0.4').eintraege.find(e=>e.quellen.includes('pull/62'))
  assert.equal(names[post.konto],'Arthur Liebhardt')
  assert.ok(post.quellen.some(z=>z.startsWith('commit/e3eb7b9')))
  const html=run(`data.konten.push({status:'aktiv',name:'Arthur Liebhardt',foto:'aaaaaaaaaaaaaaaa'})
    postImage('arthurliebhardt')`)
  assert.match(html,/>A<\/span>/)
  assert.doesNotMatch(html,/<img/)
})

test('Approval is explicitly required and transfers no profile data',()=>{
  const {run}=workspace()
  const output=run(`
    delete versionSequence[0].oeffentlich
    versionSequence[1].oeffentlich=false
    versionSequence[3].oeffentlich=false
    contributors.christianreber.profilname="Nur intern"
    JSON.stringify(publicUpdates())
  `)
  assert.deepEqual(JSON.parse(output).versionen.map(v=>v.nummer),['0.2'])
  assert.doesNotMatch(output,/Nur intern|profilname|peerrich|shayansal|\/os\//)
})

test('The web additions keep the v0.4 release date',()=>{
  const [version]=publicUpdates().versionen
  assert.equal(version.tag,'2026-12-27')
  for (const pr of [83,94,96]) assert.ok(version.eintraege.some(e=>e.quellen.includes('pull/'+pr)))
  assert.ok(!version.eintraege.some(e=>e.quellen.includes('pull/89')))
})
