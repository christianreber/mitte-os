// Deliberately outside the regular tests. Local sample data only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {load} from '../apps/staging/data.mjs'

test('Workspace with 500 accounts and 1,000 discussions', {timeout:60000}, async t=>{
  const {pool,versand: delivery}=await testEnvironment(t)
  await pool.query(`INSERT INTO mitte.konto(mail,name,uid,teilnahme)
    SELECT 'probe'||n||'@example.org','Beispiel '||n,gen_random_uuid(),$1 FROM generate_series(1,500) n`,[onSignIn({meinungen:revision})])
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung)
    SELECT 'fragen',id,k,jsonb_build_object('id',id,'titel','Frage '||n,'person','Beispiel '||k,
      'grund',repeat('Ein Vorschlag. ',25),'zeit',n,'projekt','','entwurf','','verlauf','[]'::jsonb,
      'beitraege',jsonb_build_array(jsonb_build_object('person','Beispiel 1','inhalt','Ein Einwand',
        'zeit',n+1,'anzahl',0,'zustimmung','[]'::jsonb))),1
    FROM (SELECT gen_random_uuid() id,n,1+n%500 k FROM generate_series(1,1000) n) f`)
  const measurements=[]
  async function retrieval(id) {
    const start=performance.now()
    const {daten: data}=await load(pool,{id,name:'Beispiel '+id,mail:'probe'+id+'@example.org'},null,delivery)
    assert.equal(data.konten.length,500)
    assert.equal(data.fragen.length,1000)
    assert.equal(data.nachrichten.length,0)
    const size=Buffer.byteLength(JSON.stringify(data))
    measurements.push(performance.now()-start)
    return size
  }
  const bytes=await retrieval(1)
  measurements.length=0
  for (let n=0;n<10;n++) await Promise.all([1,2,3,4,5].map(i=>retrieval(n*5+i)))
  measurements.sort((a,b)=>a-b)
  const p95=measurements[47]
  t.diagnostic('50 vollständige Abrufe, jeweils fünf parallel. Median '+Math.round(measurements[24])+
    ' ms, 95. Perzentil '+Math.round(p95)+' ms, '+bytes+' Byte je Abruf.')
  assert.ok(p95<1000,'Mehr als fünf Prozent der lokalen Abrufe dauern mindestens eine Sekunde.')
})
