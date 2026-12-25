// Bewusst außerhalb der regulären Tests. Ausschließlich lokale Beispieldaten.
import test from 'node:test'
import assert from 'node:assert/strict'
import {pruefumgebung} from './pruefumgebung.mjs'
import {laden} from '../apps/staging/daten.mjs'

test('Arbeitsbereich mit 500 Konten und 1.000 Diskussionen', {timeout:60000}, async t=>{
  const {pool,versand}=await pruefumgebung(t)
  await pool.query(`INSERT INTO mitte.konto(mail,name,uid)
    SELECT 'probe'||n||'@example.org','Beispiel '||n,gen_random_uuid() FROM generate_series(1,500) n`)
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung)
    SELECT 'fragen',id,k,jsonb_build_object('id',id,'titel','Frage '||n,'person','Beispiel '||k,
      'grund',repeat('Ein Vorschlag. ',25),'zeit',n,'projekt','','entwurf','','verlauf','[]'::jsonb,
      'beitraege',jsonb_build_array(jsonb_build_object('person','Beispiel 1','inhalt','Ein Einwand',
        'zeit',n+1,'anzahl',0,'zustimmung','[]'::jsonb))),1
    FROM (SELECT gen_random_uuid() id,n,1+n%500 k FROM generate_series(1,1000) n) f`)
  const messungen=[]
  async function abruf(id) {
    const start=performance.now()
    const {daten}=await laden(pool,{id,name:'Beispiel '+id,mail:'probe'+id+'@example.org'},null,versand)
    assert.equal(daten.konten.length,500)
    assert.equal(daten.fragen.length,1000)
    assert.equal(daten.nachrichten.length,0)
    const groesse=Buffer.byteLength(JSON.stringify(daten))
    messungen.push(performance.now()-start)
    return groesse
  }
  const bytes=await abruf(1)
  messungen.length=0
  for (let n=0;n<10;n++) await Promise.all([1,2,3,4,5].map(i=>abruf(n*5+i)))
  messungen.sort((a,b)=>a-b)
  const p95=messungen[47]
  t.diagnostic('50 vollständige Abrufe, jeweils fünf parallel. Median '+Math.round(messungen[24])+
    ' ms, 95. Perzentil '+Math.round(p95)+' ms, '+bytes+' Byte je Abruf.')
  assert.ok(p95<1000,'Mehr als fünf Prozent der lokalen Abrufe dauern mindestens eine Sekunde.')
})
