import {randomUUID} from 'node:crypto'

export function beispiele(daten,frageId,umfrage,termine) {
  const name='Kim Beispiel'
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
}

export async function beispieltermine(anlegen,frageId,ort,diskussion) {
  const basis=Math.ceil(Date.now()/60000)*60000
  const plan={titel:'Offene Runde zur Bürgerbeteiligung',zeiten:[basis+86400000,basis+172800000],
    dauer:45,gaeste:[2,3],ort,quelle:{art:'frage',id:frageId}}
  const t=await anlegen('',1,plan)
  await anlegen('/'+t.id,2,{aktion:'antwort',version:0,werte:['ja','vielleicht']})
  const video=ort.art==='livekit'
  const sofort=await anlegen('',1,{titel:video?'Videoraum ausprobieren':'Treffen vor Ort',quelle:diskussion,dauer:240,zeiten:[basis+300000],gaeste:[2],ort:plan.ort})
  await anlegen('/'+sofort.id,1,{aktion:'festlegen',version:0,zeit:sofort.zeiten[0],ort:plan.ort})
  const spaeter=await anlegen('',1,{...plan,quelle:undefined,titel:video?'Videoanruf heute Abend':'Projektrunde',
    fest:true,zeiten:[basis+60*60000],gaeste:[2]})
  return [sofort.id,spaeter.id]
}
