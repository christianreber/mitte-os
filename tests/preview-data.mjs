import {randomUUID} from 'node:crypto'

export function examples(data,questionId,poll,events) {
  const name='Kim Beispiel'
  const project={id:randomUUID(),titel:'MITTE OS',ziel:'Die Zusammenarbeit in MITTE OS verbessern.',team:'technik',person:name,phase:0,symbol:'code',releases:[]}
  data.projekte.unshift(project)
  data.aufgaben=[]
  function task(title,status='offen',release='') {
    const active=status==='arbeit' || status==='fertig'
    data.aufgaben.push({id:randomUUID(),projekt:project.id,release,nummer:data.aufgaben.length+1,
      titel: title,inhalt:'',erstelltVon:name,person:active?name:'',prioritaet:'normal',status,fertig:status==='fertig',kommentare:[]})
  }
  function plan(version,title,target,status,list) {
    const id=randomUUID()
    project.releases.push({id,version,titel: title,ziel: target,status,datum:''})
    for (const [title,state] of list) task(title,state,id)
  }
  plan('v0.3','MITTE auf dem Desktop','Wir warten auf das Windows-Zertifikat.','pausiert',[
    ['Mac-App bereitstellen','fertig'],['Passkeys einrichten','fertig'],['KI-Apps über MCP verbinden','fertig'],
    ['Desktop-App einmalig im Browser vorstellen','arbeit'],['Windows-App signieren und veröffentlichen']])
  plan('v0.4','Besser zusammenarbeiten','Gemeinsam planen, diskutieren und Aufgaben verteilen.','entwicklung',[
    ['Aufgaben Releases zuordnen und Roadmap anzeigen','arbeit'],['Aufgaben ablehnen und wieder öffnen','arbeit'],
    ['Einfache Umfragen in Diskussionen starten'],['Textpassagen zitieren'],['Gemeinsame Termine finden'],
    ['Texte direkt beim Schreiben formatieren'],['Profile in der Vorschau ansehen'],['Eigene Beiträge und Aufgaben wiederfinden'],
    ['Beiträge im Profil anzeigen'],['Nutzung von MITTE OS und Desktop-Apps auswerten'],['Beiträge von KI-Agenten kennzeichnen'],
    ['Anzeigen, wer gerade online ist'],['Bewerbungen mit entsprechender Berechtigung über MCP annehmen']])
  plan('v0.5','Künstliche Intelligenz','Lange Diskussionen mit Quellen und Gegenargumenten erschließen.','geplant',[
    ['Finanzierung und Kostenlimits für KI klären'],['Diskussionen mit Quellen zusammenfassen'],['Vorschläge und Einwände aus Beiträgen ableiten'],
    ['Verwandte Diskussionen verknüpfen'],['KI-Suche ausprobieren'],['Gemeinsam mit KI-Agenten entwickeln'],['Post-Quanten-Sicherheit bewerten']])
  plan('v0.6','Digitale Demokratie','Von der Diskussion zur nachvollziehbaren Entscheidung.','geplant',[
    ['Vorschläge und Einwände gemeinsam ausarbeiten'],['Über Vorschläge abstimmen'],['Entscheidungen zur Wiedervorlage einplanen'],['Ausgewählte Diskussionen öffentlich teilen']])
  plan('v0.7','Mobile Apps','MITTE unterwegs auf iOS und Android nutzen.','geplant',[
    ['iOS-App entwickeln'],['Android-App entwickeln'],['Push-Mitteilungen einrichten'],['Biometrische Anmeldung ermöglichen'],['Beiträge teilen und direkt in der App öffnen']])
  task('Lizenz mit dem Kernteam festlegen')
  task('Anmeldung mit X prüfen')
  task('Beispiel einer verworfenen Idee','abgelehnt')
  if (poll) data.fragen.unshift({
    id:questionId,titel:'Was wollen wir beim nächsten Treffen vertiefen?',projekt:project.id,
    grund:'Wählt alle Themen, die euch interessieren. Wir nehmen die beiden beliebtesten auf die Tagesordnung.',
    person:name,zeit:Date.now(),entwurf:'',beitraege:[],verlauf:[],
    umfrage:{optionen:['Weniger Bürokratie im Alltag','KI für eine verständliche Verwaltung','Neue Formen der Bürgerbeteiligung'],
      mehrfach:true,ohneNamen:false,frist:events?Date.now()+3*86400000:null,...events && {zentral:true}}
  })
  if (events) {
    data.teams.push({id:'design',name:'Design & Engineering',mitglieder:[name]})
    data.teams.push({id:'runde',name:'Offene Runde',mitglieder:[name,'Max Beispiel','Lea Beispiel']})
    data.fragen.push({id:randomUUID(),titel:'In welchem Format wollt ihr den Wochenrückblick lesen?',projekt:project.id,
      grund:'Eine kurze Umfrage für alle, die hier mitlesen.',person:name,zeit:Date.now()-86400000,
      entwurf:'',beitraege:[],verlauf:[],umfrage:{optionen:['Kurz und knapp','Mit mehr Hintergrund'],mehrfach:false,ohneNamen:true,frist:null}})
  }
}

export async function exampleEvents(create,questionId,place,discussion) {
  const base=Math.ceil(Date.now()/60000)*60000
  const plan={titel:'Offene Runde zur Bürgerbeteiligung',zeiten:[base+86400000,base+172800000],
    dauer:45,gaeste:[2,3],ort: place,quelle:{art:'frage',id:questionId}}
  const t=await create('',1,plan)
  await create('/'+t.id,2,{aktion:'antwort',version:0,werte:['ja','vielleicht']})
  const video=place.art==='livekit'
  const immediately=await create('',1,{titel:video?'Videoraum ausprobieren':'Treffen vor Ort',quelle:discussion,dauer:240,zeiten:[base+300000],gaeste:[2],ort:plan.ort})
  await create('/'+immediately.id,1,{aktion:'festlegen',version:0,zeit:immediately.zeiten[0],ort:plan.ort})
  const later=await create('',1,{...plan,quelle:undefined,titel:video?'Videoanruf heute Abend':'Projektrunde',
    fest:true,zeiten:[base+60*60000],gaeste:[2]})
  return [immediately.id,later.id]
}
