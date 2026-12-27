import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {auswerten,faellig,vorschlagAendern,vorschlagAnsicht} from '../apps/api/beschlussvorlagen.mjs'

const lea={id:1,name:'Lea'},nora={id:2,name:'Nora'},jonas={id:3,name:'Jonas'},eva={id:4,name:'Eva',verwaltung:true}
const namen=new Map([lea,nora,jonas,eva].map(p=>[p.id,p.name]))
const text={ziel:'Wege verkürzen',aenderung:'Treffen montags',ergebnis:'Mehr Beteiligung',alternativen:'Dienstags',quellen:['https://example.org/umfrage']}

function start() {
  const f={id:randomUUID(),person:lea.name,verlauf:[]}
  let v,uhr=1000
  const tun=(profil,befehl)=>v=vorschlagAendern(v,befehl,profil,f,namen,uhr)
  return {f,tun,ansicht:profil=>vorschlagAnsicht(v,f,profil,namen,uhr),stand:()=>v,
    warten:bis=>{uhr=bis},
    nein:(profil,befehl,status)=>{
      const vorher=structuredClone(v)
      assert.throws(()=>tun(profil,befehl),{status})
      assert.deepEqual(v,vorher)
    }}
}
const fassung=(bisher,mehr={})=>({aktion:'fassung',...text,bisher,grund:bisher?'Einwand aufgenommen':'',eingearbeitet:[],...mehr})
const punkt=(fassung,art,inhalt)=>({aktion:'punkt',id:randomUUID(),fassung,art,inhalt})
const abstimmung=(mehr={})=>({aktion:'abstimmung',fassung:1,kreis:[1,2,3],frist:5000,mehrheit:'einfach',beteiligung:50,ohneNamen:false,...mehr})
const stimme=(wahl,vorher=null,nr=1)=>({aktion:'stimme',abstimmung:nr,wahl,vorher})

test('Fassungen, Argumente und nicht übernommene Einwände bleiben nachvollziehbar',()=>{
  const {tun,nein,ansicht}=start()
  nein(nora,punkt(1,'einwand','Zu früh'),404)
  nein(nora,{...fassung(0),ziel:' '},400)
  nein(nora,{...fassung(0),quellen:['javascript:alert(1)']},400)
  tun(nora,fassung(0))
  const einwand=punkt(1,'einwand','Montags können Schichtdienste nicht')
  tun(jonas,einwand)
  tun(jonas,einwand)
  assert.equal(ansicht(lea).punkte.length,1)
  nein(eva,einwand,409)
  tun(eva,punkt(1,'aenderung','Protokoll veröffentlichen'))
  nein(jonas,fassung(1),403)
  nein(lea,fassung(0,{grund:'x'}),409)
  nein(lea,fassung(1,{grund:''}),400)
  tun(lea,fassung(1,{aenderung:'Treffen im Wechsel',eingearbeitet:[1]}))
  nein(jonas,punkt(1,'argument','Bezieht sich auf die alte Fassung'),409)
  nein(lea,fassung(2,{eingearbeitet:[1]}),409)
  nein(jonas,{aktion:'antwort',punkt:2,grund:'Nein'},403)
  tun(nora,{aktion:'antwort',punkt:2,grund:'Das regeln wir gesondert.'})
  const {fassungen,punkte}=ansicht(jonas)
  assert.deepEqual(fassungen.map(f=>[f.person.name,f.aenderung,f.grund]),[['Nora','Treffen montags',undefined],['Lea','Treffen im Wechsel','Einwand aufgenommen']])
  assert.equal(punkte[0].antwort.fassung,2)
  assert.equal(punkte[1].inhalt,'Protokoll veröffentlichen')
  assert.equal(punkte[1].antwort.grund,'Das regeln wir gesondert.')
})

test('Abstimmungen gelten für eine feste Fassung und einen festen Kreis',()=>{
  const {tun,nein,ansicht,warten,f}=start()
  tun(nora,fassung(0))
  nein(jonas,abstimmung(),403)
  nein(nora,abstimmung({frist:1000}),400)
  nein(nora,abstimmung({kreis:[1,1]}),400)
  nein(nora,abstimmung({kreis:[1,99]}),400)
  nein(nora,abstimmung({fassung:2}),409)
  tun(nora,abstimmung())
  nein(nora,abstimmung(),409)
  nein(nora,fassung(1),409)
  nein(eva,stimme('ja'),403)
  nein({...lea,freigabe:'app'},stimme('ja'),403)
  tun(lea,stimme('nein'))
  tun(lea,stimme('nein'))
  nein(lea,stimme('ja'),409)
  tun(lea,stimme('ja','nein'))
  tun(jonas,stimme('nein'))
  const offen=ansicht(nora).abstimmungen[0]
  assert.deepEqual([offen.abgegeben,offen.eigene,offen.ergebnis,offen.stimmen],[2,null,undefined,undefined])
  assert.equal(ansicht(lea).abstimmungen[0].eigene,'ja')
  tun(nora,stimme('ja'))
  warten(5000)
  nein(nora,stimme('nein','ja'),409)
  const fertig=ansicht(eva).abstimmungen[0]
  assert.deepEqual(fertig.ergebnis,{ja:2,nein:1,enthaltung:0,ausgang:'angenommen'})
  assert.deepEqual(fertig.stimmen.map(s=>[s.name,s.wahl]),[['Lea','ja'],['Nora','ja'],['Jonas','nein']])
  tun(nora,fassung(1))
  tun(nora,abstimmung({fassung:2,frist:9000,ohneNamen:true}))
  tun(lea,stimme('enthaltung',null,2))
  nein(jonas,{aktion:'abbruch',abstimmung:2,grund:'x'},403)
  tun(lea,{aktion:'abbruch',abstimmung:2,grund:'Frist war zu kurz'})
  nein(jonas,stimme('ja',null,2),409)
  assert.equal(ansicht(eva).abstimmungen[1].ergebnis,undefined)
  tun(nora,abstimmung({fassung:2,frist:9000,ohneNamen:true}))
  tun(lea,stimme('ja',null,3))
  warten(9000)
  const verdeckt=ansicht(eva).abstimmungen[2]
  assert.equal(verdeckt.stimmen,undefined)
  assert.equal(verdeckt.ergebnis.ausgang,'beteiligung')
  f.verlauf.push({person:'Lea',zeit:9000,abgeschlossen:true})
  nein(nora,fassung(2),409)
})

test('Auswertung nennt Mehrheit und Beteiligung eindeutig',()=>{
  const zaehlen=(wahl,mehrheit='einfach',beteiligung=0)=>auswerten({kreis:[1,2,3,4,5,6],mehrheit,beteiligung,
    stimmen:Object.fromEntries(wahl.map((w,i)=>[i+1,w]))}).ausgang
  assert.equal(zaehlen([]),'beteiligung')
  assert.equal(zaehlen(['ja','nein']),'abgelehnt')
  assert.equal(zaehlen(['ja','enthaltung','enthaltung']),'angenommen')
  assert.equal(zaehlen(['ja','ja','nein'],'zweidrittel'),'angenommen')
  assert.equal(zaehlen(['ja','ja','ja','nein','nein'],'zweidrittel'),'abgelehnt')
  assert.equal(zaehlen(['enthaltung'],'zweidrittel'),'abgelehnt')
  assert.equal(zaehlen(['ja','ja'],'einfach',50),'beteiligung')
  assert.equal(zaehlen(['ja','ja','enthaltung'],'einfach',50),'angenommen')
})

test('Überprüfungen gehören zum Beschluss und dokumentieren die Wirkung',()=>{
  const {tun,nein,ansicht,warten,stand,f}=start()
  const plan=(mehr={})=>({aktion:'pruefung',bisher:0,verantwortlich:3,erwartet:'20 Teilnehmende',termin:3000,...mehr})
  nein(lea,plan(),409)
  f.verlauf.push({person:'Eva',zeit:1000,ergebnis:'Montags',grund:'Mehrheit'})
  nein(jonas,plan(),403)
  nein(lea,plan({verantwortlich:99}),400)
  nein(lea,plan({termin:1000}),400)
  tun(lea,plan())
  tun(eva,plan({bisher:1,termin:4000}))
  nein(eva,plan({bisher:1}),409)
  assert.deepEqual(ansicht(lea).pruefungen.map(p=>[p.offen,p.ersetzt]),[[false,true],[true,undefined]])
  assert.equal(faellig(stand(),f,3999),null)
  assert.equal(faellig(stand(),f,4000).verantwortlich,3)
  warten(4000)
  const bericht={aktion:'bericht',pruefung:2,wirkung:'Nur zehn kamen',bewertung:'verfehlt',neubewertung:true}
  nein(nora,bericht,403)
  tun(jonas,bericht)
  nein(jonas,bericht,409)
  assert.equal(faellig(stand(),f,4000),null)
  assert.equal(ansicht(nora).pruefungen[1].bericht.person.name,'Jonas')
  tun(lea,plan({bisher:2,termin:9000}))
  // Nach dem Wiederöffnen ist die alte Prüfung nicht mehr fällig.
  f.verlauf.push({person:'Eva',zeit:4000})
  assert.equal(faellig(stand(),f,9000),null)
  tun(nora,fassung(0))
  assert.equal(ansicht(nora).fassungen.length,1)
})
