// Lokale Vorschau mit erfundenen Daten. Beim Beenden verschwindet der gesamte Stand.
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { once } from 'node:events'
import { lokalerDienst } from '../apps/api/dienst.mjs'
import { arbeitsbereich } from './arbeitsbereich.mjs'
import { registrierung } from './profil.mjs'

const port=Number(process.argv[2]||4314)
const dienst=lokalerDienst(':memory:',process.env.MITTE_WEBSITE)
dienst.listen(port,'127.0.0.1')
await once(dienst,'listening')
const ort='http://127.0.0.1:'+dienst.address().port
const {daten}=arbeitsbereich()
const name='Kim Beispiel'
async function testkonto(name,mail,farbe='#16734a') {
  // Unterschiedliche Testbilder, ohne Fotos echter Mitglieder zu verwenden.
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="'+farbe+'"/><text x="50" y="69" text-anchor="middle" fill="white" font-size="54" font-family="sans-serif">'+name[0]+'</text></svg>'
  const foto=new Blob([await sharp(Buffer.from(svg)).png().toBuffer()],{type:'image/png'})
  const antwort=await fetch(ort+'/registrieren',{method:'POST',headers:{origin:ort},redirect:'manual',
    body:registrierung({name,mail,foto,passwort:'Mitte-Roadmap-2026!'})})
  if (antwort.status!==303) throw new Error('Das Testkonto konnte nicht angelegt werden.')
  return antwort
}
const antwort=await testkonto(name,'kim@example.org')
const cookie=antwort.headers.get('set-cookie').split(';')[0]
const {mitglieder}=await (await fetch(ort+'/api/stand',{headers:{cookie}})).json()
Object.assign(daten.konten.find(k=>k.konto===1),mitglieder[0])
const projekt={id:randomUUID(),titel:'MITTE OS',ziel:'Die Zusammenarbeit in MITTE OS verbessern.',team:'technik',person:name,phase:0,symbol:'code',releases:[]}
daten.projekte.unshift(projekt)
daten.aufgaben=[]
function aufgabe(titel,status='offen',release='') {
  const aktiv=status==='arbeit' || status==='fertig'
  daten.aufgaben.push({id:randomUUID(),projekt:projekt.id,release,nummer:daten.aufgaben.length+1,
    titel,inhalt:'',erstelltVon:name,person:aktiv?name:'',prioritaet:'normal',status,fertig:status==='fertig',kommentare:[]})
}
function planen(version,titel,ziel,status,liste) {
  const id=randomUUID()
  projekt.releases.push({id,version,titel,ziel,status,datum:''})
  for (const [titel,stand] of liste) aufgabe(titel,stand,id)
}
planen('v0.3','MITTE auf dem Desktop','Wir warten auf das Windows-Zertifikat.','pausiert',[
  ['Mac-App bereitstellen','fertig'],['Passkeys einrichten','fertig'],['KI-Apps über MCP verbinden','fertig'],
  ['Desktop-App einmalig im Browser vorstellen','arbeit'],['Windows-App signieren und veröffentlichen']])
planen('v0.4','Besser zusammenarbeiten','Gemeinsam planen, diskutieren und Aufgaben verteilen.','entwicklung',[
  ['Aufgaben Releases zuordnen und Roadmap anzeigen','arbeit'],['Aufgaben ablehnen und wieder öffnen','arbeit'],
  ['Einfache Umfragen in Diskussionen starten'],['Textpassagen zitieren'],['Gemeinsame Termine finden'],
  ['Texte direkt beim Schreiben formatieren'],['Profile in der Vorschau ansehen'],['Eigene Beiträge und Aufgaben wiederfinden'],
  ['Beiträge im Profil anzeigen'],['Nutzung von MITTE OS und Desktop-Apps auswerten'],['Beiträge von KI-Agenten kennzeichnen'],
  ['Anzeigen, wer gerade online ist'],['Bewerbungen mit entsprechender Berechtigung über MCP annehmen']])
planen('v0.5','Künstliche Intelligenz','Lange Diskussionen mit Quellen und Gegenargumenten erschließen.','geplant',[
  ['Finanzierung und Kostenlimits für KI klären'],['Diskussionen mit Quellen zusammenfassen'],['Vorschläge und Einwände aus Beiträgen ableiten'],
  ['Verwandte Diskussionen verknüpfen'],['KI-Suche ausprobieren'],['Gemeinsam mit KI-Agenten entwickeln'],['Post-Quanten-Sicherheit bewerten']])
planen('v0.6','Digitale Demokratie','Von der Diskussion zur nachvollziehbaren Entscheidung.','geplant',[
  ['Vorschläge und Einwände gemeinsam ausarbeiten'],['Über Vorschläge abstimmen'],['Entscheidungen zur Wiedervorlage einplanen'],['Ausgewählte Diskussionen öffentlich teilen']])
planen('v0.7','Mobile Apps','MITTE unterwegs auf iOS und Android nutzen.','geplant',[
  ['iOS-App entwickeln'],['Android-App entwickeln'],['Push-Mitteilungen einrichten'],['Biometrische Anmeldung ermöglichen'],['Beiträge teilen und direkt in der App öffnen']])
aufgabe('Lizenz mit dem Kernteam festlegen')
aufgabe('Anmeldung mit X prüfen')
aufgabe('Beispiel einer verworfenen Idee','abgelehnt')
const termine=process.argv.includes('--termine')
const umfrage=termine || process.argv.includes('--umfragen')
const frageId='04abcde0-1234-41bc-beef-001122334456'
if (umfrage) daten.fragen.unshift({
  id:frageId,titel:'Was wollen wir beim nächsten Treffen vertiefen?',projekt:projekt.id,
  grund:'Wählt alle Themen, die euch interessieren. Wir nehmen die beiden beliebtesten auf die Tagesordnung.',
  person:name,zeit:Date.now(),entwurf:'',beitraege:[],verlauf:[],
  umfrage:{optionen:['Weniger Bürokratie im Alltag','KI für eine verständliche Verwaltung','Neue Formen der Bürgerbeteiligung'],
    mehrfach:true,ohneNamen:false,frist:termine?Date.now()+3*86400000:null,...termine && {zentral:true}}
})
if (termine) {
  daten.teams.push({id:'design',name:'Design & Engineering',mitglieder:[name]})
  daten.teams.push({id:'runde',name:'Offene Runde',mitglieder:[name,'Max Beispiel','Lea Beispiel']})
  daten.fragen.push({id:randomUUID(),titel:'In welchem Format wollt ihr den Wochenrückblick lesen?',projekt:projekt.id,
    grund:'Eine kurze Umfrage für alle, die hier mitlesen.',person:name,zeit:Date.now()-86400000,
    entwurf:'',beitraege:[],verlauf:[],umfrage:{optionen:['Kurz und knapp','Mit mehr Hintergrund'],mehrfach:false,ohneNamen:true,frist:null}})
}
const r=await fetch(ort+'/api/stand',{method:'PUT',headers:{origin:ort,cookie,'X-Mitte-Profil':'1','Content-Type':'application/json'},
  body:JSON.stringify({daten,version:0,bilder:[]})})
if (!r.ok) throw new Error('Beispieldaten konnten nicht gespeichert werden ('+r.status+').')
const max=await testkonto('Max Beispiel','max@example.org','#7552b7')
if (umfrage) {
  const lea=await testkonto('Lea Beispiel','lea@example.org','#b84c29')
  const jonas=await testkonto('Jonas Beispiel','jonas@example.org','#2d658d')
  for (const [konto,person,auswahl] of [[2,max,[0,1]],[3,lea,[0,2]],[4,jonas,[0]]]) {
    const stimme=await fetch(ort+'/api/umfragen/'+frageId,{method:'PUT',
      headers:{origin:ort,cookie:person.headers.get('set-cookie').split(';')[0],'X-Mitte-Profil':String(konto),'Content-Type':'application/json'},
      body:JSON.stringify({vorher:[],auswahl})})
    if (!stimme.ok) throw new Error('Die Beispielstimme konnte nicht gespeichert werden ('+stimme.status+').')
  }
}
if (termine) {
  const basis=Math.ceil(Date.now()/60000)*60000
  const anlegen=async(pfad,profil,konto,befehl)=>{
    const r=await fetch(ort+'/api/termine'+pfad,{method:pfad?'PUT':'POST',
      headers:{origin:ort,cookie:profil.headers.get('set-cookie').split(';')[0],'X-Mitte-Profil':String(konto),'Content-Type':'application/json'},
      body:JSON.stringify(befehl)})
    if (!r.ok) throw new Error('Testtermin nicht angelegt ('+r.status+').')
    return r.json()
  }
  const plan={titel:'Offene Runde zur Bürgerbeteiligung',zeiten:[basis+86400000,basis+172800000],
    dauer:45,gaeste:[2,3],ort:{art:'livekit'},quelle:{art:'frage',id:frageId}}
  const t=await anlegen('',antwort,1,plan)
  await anlegen('/'+t.id,max,2,{aktion:'antwort',version:0,werte:['ja','vielleicht']})
  const sofort=await anlegen('',antwort,1,{titel:'Videoraum ausprobieren',dauer:240,zeiten:[basis+300000],gaeste:[2],ort:plan.ort})
  await anlegen('/'+sofort.id,antwort,1,{aktion:'festlegen',version:0,zeit:sofort.zeiten[0],ort:plan.ort})
  console.log(ort+'/os/termine/'+sofort.id)
}
console.log(ort+'/os/'+(umfrage?'frage/'+frageId:'aufgaben/roadmap'))
