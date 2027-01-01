// Only made-up data in a dedicated local check database. All mails stay in memory.
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {previewStorage} from '../preview/storage.mjs'
import {localCheck} from './scan-copies.mjs'
import assert from 'node:assert/strict'

import {examples,exampleEvents} from './preview-data.mjs'
import {videoPreview} from './video-preview.mjs'

const {video,aufnahme: recording}=videoPreview(process.env,process.argv.includes('--aufnahme'))
if (recording) console.log('LiveKit Cloud aktiv. Bild und Ton verlassen den Rechner. Aufnahmen bleiben im privaten Testspeicher bis zur Löschung.')
const persistence=process.env.PREVIEW_DATA_DIR
  ? previewStorage(process.env.PREVIEW_DATA_DIR,process.env.PREVIEW_DB_MODE)
  : undefined
const end=[]
const u=await testEnvironment({after:fn=>end.push(fn)},Number(process.argv[2]||4328),false,false,'127.0.0.1',undefined,video,true,true,false,recording,undefined,undefined,persistence)
u.speicher.pruefen=localCheck()
const password='Mitte-Roadmap-2026!'
const id='04abcde0-1234-41bc-beef-001122334456'
async function finish() {
  for (const fn of end.reverse()) await fn()
}
process.once('SIGINT',finish)
process.once('SIGTERM',finish)

const samples=['Kim','Max','Lea','Jonas']
if (persistence?.existing) {
  // Restore authentication only for the original fixture IDs and addresses.
  const {rows}=await u.pool.query(`SELECT uid FROM mitte.konto WHERE uid IS NOT NULL AND aktiv
    AND mail=($1::text[])[id]`,[samples.map(name=>name.toLowerCase()+'@example.org')])
  for (const {uid} of rows) {
    u.konten.set(uid,password)
    u.faktoren.add(uid)
  }
} else {
  await seed()
  await persistence?.markSeeded()
}
export {u as preview}

async function seed() {
  for (const name of samples) {
    const uid=randomUUID()
    u.konten.set(uid,password)
    u.faktoren.add(uid)
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,verwaltung,ort,teilnahme) VALUES($1,$2,$3,$4,$5,$6)',
      [name.toLowerCase()+'@example.org',name+' Beispiel',uid,name==='Kim',{Kim:'Berlin',Max:'Bremen',Lea:'Hamburg',Jonas:'Köln'}[name],name==='Jonas'?null:onSignIn({meinungen:revision})])
  }

  const now=Date.now()-60000
  const question={id,titel:'Was brauchen wir für unser nächstes Treffen?',person:'Max Beispiel',zeit:now,projekt:'',
    grund:'Wie können wir neue Mitglieder besser einbeziehen?',verlauf:[],entwurf:'',beitraege:[
      {person:'Lea Beispiel',zeit:now+1000,anzahl:0,zustimmung:[],inhalt:'Ich übernehme die Begrüßung und zeige den Arbeitsbereich.'},
      {person:'Kim Beispiel',zeit:now+2000,anzahl:0,zustimmung:[],inhalt:'**Unser Vorschlag** für das Treffen mit [@Lea Beispiel](/os/mitglieder/3)\n\n- Kurze Vorstellungsrunde\n- [Fragen sammeln](https://example.org)'}]}
  await u.pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES ('fragen',$1,1,2,$2)",[id,question])
  await u.pool.query('UPDATE mitte.stand SET version=version+1')

  const people=[null]
  for (const mail of ['kim','max','lea','jonas']) {
    const person=u.browser()
    await person('/anmelden',{mail:mail+'@example.org',passwort: password})
    assert.equal((await person('/zweiter-faktor',{code:'123456'})).status,303)
    people.push(person)
  }
  const b=people[1]
  const questionId=randomUUID()
  const data={teams:[{id:'technik',name:'Technik',mitglieder:['Kim Beispiel']}],projekte:[],fragen:[]}
  examples(data,questionId,true,true)
  for (const team of data.teams) {
    team.id=randomUUID()
    if (team.name==='Technik') data.projekte[0].team=team.id
  }
  for (const area of ['teams','projekte','aufgaben','fragen']) {
    const changes=data[area].map(value=>({bereich: area,wert: value,fassung:0}))
    const r=await b('/api/stand',{bilder:[],aenderungen: changes},1)
    assert.equal(r.status,200,area+' '+r.status+' '+await r.text())
  }
  for (const [account,selection] of [[2,[0,1]],[3,[0,2]]]) {
    assert.equal((await people[account]('/api/umfragen/'+questionId,{vorher:[],auswahl: selection},account)).status,200)
  }
  const create=async(path,account,command)=>{
    const r=await people[account]('/api/termine'+path,{...command,...(command.fest || command.aktion==='festlegen') && {perMail:true}},account)
    assert.ok(r.ok,'Termin '+r.status)
    return r.json()
  }
  if (!video) console.log('Kein Videodienst eingerichtet. Die Beispiele sind Treffen vor Ort. Für Cloud-Aufnahmen mit --aufnahme und Testzugängen starten.')
  const place=video?{art:'livekit'}:{art:'adresse',wert:'Bürgerhaus · Raum 1'}
  for (const event of await exampleEvents(create,questionId,place,{art:'frage',id})) console.log(u.ort+'/os/termine/'+event)
  for (const [name,kind,message] of [
    ['Nora','frage','Bei welchem Thema möchtest du als Erstes mitarbeiten?'],
    ['Luca','zusage','Wir freuen uns, dass du unser Team verstärkst. Die Einladung zur Registrierung folgt separat.'],
    ['Alex','absage','Vielen Dank für deine Bewerbung. Leider können wir dir dieses Mal keinen Platz anbieten.']
  ]) {
    const {id}=await (await b('/api/bewerbungen',{aktion:'eingang',name:name+' Muster',mail:name.toLowerCase()+'@example.org',
      inhalt:'Ich möchte den nächsten Bürgerdialog mitorganisieren.',eingang:'2026-01-15'},1)).json()
    assert.equal((await b('/api/bewerbungen',{aktion:'pruefung',id},1)).status,200)
    const r=await b('/api/bewerbungen/mcp?app=Beispielassistent',{id,stand:2,art: kind,nachricht: message},1)
    assert.equal(r.status,200)
  }
  console.log(u.ort+'/os/frage/'+id)
  console.log(u.ort+'/os/mitglieder/bewerbungen/1')
}
