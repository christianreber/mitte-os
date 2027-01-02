import {examples,exampleEvents} from './preview-data.mjs'
// Local preview with made-up data. On exit, the entire state disappears.
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { once } from 'node:events'
import { localService } from '../apps/api/service.mjs'
import { workspace } from './workspace.mjs'
import { registration } from './profile.mjs'

const port=Number(process.argv[2]||4314)
const service=localService(':memory:',process.env.MITTE_WEBSITE)
service.listen(port,'127.0.0.1')
await once(service,'listening')
const place='http://127.0.0.1:'+service.address().port
const {daten: data}=workspace()
const name='Kim Beispiel'
async function testAccount(name,mail,color='#16734a') {
  // Different test images without using photos of real members.
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="'+color+'"/><text x="50" y="69" text-anchor="middle" fill="white" font-size="54" font-family="sans-serif">'+name[0]+'</text></svg>'
  const photo=new Blob([await sharp(Buffer.from(svg)).png().toBuffer()],{type:'image/png'})
  const reply=await fetch(place+'/registrieren',{method:'POST',headers:{origin:place},redirect:'manual',
    body:registration({name,mail,foto: photo,passwort:'Mitte-Roadmap-2026!'})})
  if (reply.status!==303) throw new Error('Das Testkonto konnte nicht angelegt werden.')
  return reply
}
const reply=await testAccount(name,'kim@example.org')
const cookie=reply.headers.get('set-cookie').split(';')[0]
const {mitglieder: members}=await (await fetch(place+'/api/stand',{headers:{cookie}})).json()
Object.assign(data.konten.find(k=>k.konto===1),members[0])
const events=process.argv.includes('--termine')
const poll=events || process.argv.includes('--umfragen')
const questionId='04abcde0-1234-41bc-beef-001122334456'
examples(data,questionId,poll,events)
const r=await fetch(place+'/api/stand',{method:'PUT',headers:{origin:place,cookie,'X-Mitte-Profil':'1','Content-Type':'application/json'},
  body:JSON.stringify({daten: data,version:0,bilder:[]})})
if (!r.ok) throw new Error('Beispieldaten konnten nicht gespeichert werden ('+r.status+').')
const max=await testAccount('Max Beispiel','max@example.org','#7552b7')
if (poll) {
  const lea=await testAccount('Lea Beispiel','lea@example.org','#b84c29')
  const jonas=await testAccount('Jonas Beispiel','jonas@example.org','#2d658d')
  for (const [account,person,selection] of [[2,max,[0,1]],[3,lea,[0,2]],[4,jonas,[0]]]) {
    const vote=await fetch(place+'/api/umfragen/'+questionId,{method:'PUT',
      headers:{origin:place,cookie:person.headers.get('set-cookie').split(';')[0],'X-Mitte-Profil':String(account),'Content-Type':'application/json'},
      body:JSON.stringify({vorher:[],auswahl: selection})})
    if (!vote.ok) throw new Error('Die Beispielstimme konnte nicht gespeichert werden ('+vote.status+').')
  }
}
if (events) {
  const create=async(path,account,command)=>{
    const profile=account===1?reply:max
    const r=await fetch(place+'/api/termine'+path,{method:path?'PUT':'POST',
      headers:{origin:place,cookie:profile.headers.get('set-cookie').split(';')[0],'X-Mitte-Profil':String(account),'Content-Type':'application/json'},
      body:JSON.stringify(command)})
    if (!r.ok) throw new Error('Testtermin nicht angelegt ('+r.status+').')
    return r.json()
  }
  for (const id of await exampleEvents(create,questionId,{art:'livekit'})) console.log(place+'/os/termine/'+id)
}
console.log(place+'/os/'+(poll?'frage/'+questionId:'aufgaben/roadmap'))
