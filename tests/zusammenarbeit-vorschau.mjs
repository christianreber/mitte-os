// Ausschließlich erfundene Daten in einer eigenen lokalen Prüfdatenbank. Alle Mails bleiben im Speicher.
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {lokalePruefung} from './pruefkopien.mjs'
import assert from 'node:assert/strict'

import {beispiele,beispieltermine} from './vorschaudaten.mjs'
import {konferenzZugang} from '../apps/api/konferenz.mjs'

const video=konferenzZugang()
if (video && !video.lokal) throw new Error('Die gemeinsame Vorschau erlaubt nur lokales LiveKit.')
const ende=[]
let aufnahme
if (process.argv.includes('--aufnahme')) {
  const {lokaleAufnahme}=await import('./lokale-aufnahme.mjs')
  aufnahme=await lokaleAufnahme(video)
  ende.push(aufnahme.schliessen)
  console.log('Lokale Aufnahme aktiv. Mitschnitte bleiben bis zum Löschen oder zum Ende der Vorschau im Arbeitsspeicher.')
}
const u=await pruefumgebung({after:fn=>ende.push(fn)},Number(process.argv[2]||4328),false,false,'127.0.0.1',undefined,video,true,true,false,aufnahme)
u.speicher.pruefen=lokalePruefung()
const passwort='Mitte-Roadmap-2026!'
const id='04abcde0-1234-41bc-beef-001122334456'
async function beenden() {
  for (const fn of ende.reverse()) await fn()
}
process.once('SIGINT',beenden)
process.once('SIGTERM',beenden)

for (const name of ['Kim','Max','Lea','Jonas']) {
  const uid=randomUUID()
  u.konten.set(uid,passwort)
  u.faktoren.add(uid)
  await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,verwaltung,ort) VALUES($1,$2,$3,$4,$5)',
    [name.toLowerCase()+'@example.org',name+' Beispiel',uid,name==='Kim',{Kim:'Berlin',Max:'Bremen',Lea:'Hamburg',Jonas:'Köln'}[name]])
}

const jetzt=Date.now()-60000
const frage={id,titel:'Was brauchen wir für unser nächstes Treffen?',person:'Max Beispiel',zeit:jetzt,projekt:'',
  grund:'Wie können wir neue Mitglieder besser einbeziehen?',verlauf:[],entwurf:'',beitraege:[
    {person:'Lea Beispiel',zeit:jetzt+1000,anzahl:0,zustimmung:[],inhalt:'Ich übernehme die Begrüßung und zeige den Arbeitsbereich.'},
    {person:'Kim Beispiel',zeit:jetzt+2000,anzahl:0,zustimmung:[],inhalt:'**Unser Vorschlag** für das Treffen mit [@Lea Beispiel](/os/mitglieder/3)\n\n- Kurze Vorstellungsrunde\n- [Fragen sammeln](https://example.org)'}]}
await u.pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES ('fragen',$1,1,2,$2)",[id,frage])
await u.pool.query('UPDATE mitte.stand SET version=version+1')

const personen=[null]
for (const mail of ['kim','max','lea','jonas']) {
  const person=u.browser()
  await person('/anmelden',{mail:mail+'@example.org',passwort})
  assert.equal((await person('/zweiter-faktor',{code:'123456'})).status,303)
  personen.push(person)
}
const b=personen[1]
const frageId=randomUUID()
const daten={teams:[{id:'technik',name:'Technik',mitglieder:['Kim Beispiel']}],projekte:[],fragen:[]}
beispiele(daten,frageId,true,true)
for (const team of daten.teams) {
  team.id=randomUUID()
  if (team.name==='Technik') daten.projekte[0].team=team.id
}
for (const bereich of ['teams','projekte','aufgaben','fragen']) {
  const aenderungen=daten[bereich].map(wert=>({bereich,wert,fassung:0}))
  const r=await b('/api/stand',{bilder:[],aenderungen},1)
  assert.equal(r.status,200,bereich+' '+r.status+' '+await r.text())
}
for (const [konto,auswahl] of [[2,[0,1]],[3,[0,2]],[4,[0]]]) {
  assert.equal((await personen[konto]('/api/umfragen/'+frageId,{vorher:[],auswahl},konto)).status,200)
}
const anlegen=async(pfad,konto,befehl)=>{
  const r=await personen[konto]('/api/termine'+pfad,{...befehl,...(befehl.fest || befehl.aktion==='festlegen') && {perMail:true}},konto)
  assert.ok(r.ok,'Termin '+r.status)
  return r.json()
}
const ort=video?{art:'livekit'}:{art:'link',wert:'https://example.org/treffen'}
for (const termin of await beispieltermine(anlegen,frageId,ort,{art:'frage',id})) console.log(u.ort+'/os/termine/'+termin)
for (const [name,art,nachricht] of [
  ['Nora','frage','Bei welchem Thema möchtest du als Erstes mitarbeiten?'],
  ['Luca','zusage','Wir freuen uns, dass du unser Team verstärkst. Die Einladung zur Registrierung folgt separat.'],
  ['Alex','absage','Vielen Dank für deine Bewerbung. Leider können wir dir dieses Mal keinen Platz anbieten.']
]) {
  const {id}=await (await b('/api/bewerbungen',{aktion:'eingang',name:name+' Muster',mail:name.toLowerCase()+'@example.org',
    inhalt:'Ich möchte den nächsten Bürgerdialog mitorganisieren.',eingang:'2026-01-15'},1)).json()
  assert.equal((await b('/api/bewerbungen',{aktion:'pruefung',id},1)).status,200)
  const r=await b('/api/bewerbungen/mcp?app=Beispielassistent',{id,stand:2,art,nachricht},1)
  assert.equal(r.status,200)
}
console.log(u.ort+'/os/frage/'+id)
console.log(u.ort+'/os/mitglieder/bewerbungen/1')
