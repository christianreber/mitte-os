import { createHash } from 'node:crypto'
import { beteiligt } from '../api/nachrichten.mjs'
import loeschungen from '../web/geloescht.js'
import { Hinweis } from './sitzung.mjs'

export const phasen=['In Arbeit','Als Nächstes','Später','Abgeschlossen','Geplant']
export const bereiche={aufgaben:'aufgaben',projekte:'projekte',diskussionen:'fragen',artikel:'dokumente',teams:'teams',mitglieder:'konten',feedback:'feedback'}
const pfade={aufgaben:'aufgabe',projekte:'projekt',artikel:'wissen',teams:'teams',feedback:'feedback'}
// Mehr Text überfordert manche Clients in einer einzelnen Antwort.
const grenze=40000

export const zeitpunkt=zeit=>zeit?new Date(zeit).toISOString():undefined
export const beschluss=f=>f.verlauf.at(-1)?.ergebnis?f.verlauf.at(-1):null
export const abgeschlossen=f=>!!(beschluss(f) || f.verlauf.at(-1)?.abgeschlossen)
export const zustand=f=>beschluss(f)?'entschieden':abgeschlossen(f)?'abgeschlossen':'offen'
export const code=a=>'MIT-'+String(a.nummer).padStart(2,'0')
export const titel=e=>e.titel??e.name??e.fassungen?.at(-1).titel
// Der Stand zeigt, ob jemand Titel oder Text seit dem Lesen geändert hat.
export const stand=e=>createHash('sha256').update(JSON.stringify([titel(e),e.inhalt??e.ziel??e.fassungen?.at(-1).inhalt])).digest('hex').slice(0,12)
export const schlicht=text=>String(text??'').normalize('NFC').trim().toLocaleLowerCase('de')

export function link(ursprung,bereich,e) {
  if (bereich==='mitglieder') return ursprung+'/os/mitglieder'+(e.konto?'/'+encodeURIComponent(e.konto):'')
  const pfad=bereich==='diskussionen'?(beschluss(e)?'entscheidung':'frage'):pfade[bereich]
  return ursprung+'/os/'+pfad+'/'+encodeURIComponent(e.id)
}

export function finden(daten,bereich,gesucht) {
  const liste=daten[bereiche[bereich]], wert=schlicht(gesucht)
  const nummer=bereich==='aufgaben'?/^(?:mit-)?0*(\d+)$/.exec(wert)?.[1]:null
  const treffer=liste.filter(e=>e.id===String(gesucht).trim() || (nummer && String(e.nummer)===nummer))
  if (treffer.length===1) return treffer[0]
  const gleich=liste.filter(e=>schlicht(titel(e))===wert)
  if (gleich.length===1) return gleich[0]
  const aehnlich=(gleich.length?gleich:liste.filter(e=>wert && schlicht(titel(e)).includes(wert))).slice(0,5)
  throw new Hinweis(`${gleich.length?'Mehrere Einträge heißen':'Nichts gefunden für'} „${gesucht}“ (${bereich}).`+
    (aehnlich.length?' Meinst du: '+aehnlich.map(e=>`${titel(e)} (${e.nummer?code(e):e.id??e.name})`).join('; ')+'?':' Nutze suchen oder auflisten.'))
}
export function person(alles,name) {
  if (schlicht(name)==='ich') return alles.ich
  return finden(alles.daten,'mitglieder',name).name
}
// Mehrere Namen, getrennt durch Kommas, meinen ein Gruppengespräch. Die eigene Person zählt nie mit.
// Gesperrte Mitglieder fehlen in der Mitgliederliste. Ihre Gespräche bleiben über den genauen Namen erreichbar.
export function gegenueber(alles,wert) {
  const mitglied=name=>alles.daten.konten.some(k=>schlicht(titel(k))===schlicht(name))
  const frueher=eigeneNachrichten(alles).flatMap(n=>[n.von,n.an].flat())
  const ehemalig=name=>mitglied(name)?undefined:frueher.find(n=>schlicht(n)===schlicht(name))
  const einzeln=mitglied(wert) || ehemalig(wert)
  const namen=[...new Set((einzeln?[wert]:wert.split(',')).map(name=>ehemalig(name)??person(alles,name.trim())))].filter(name=>name!==alles.ich).sort()
  return namen.length>1?namen:namen[0]??alles.ich
}
// Wie im Browser gilt auch die eigene Beteiligung als Abonnement, bis die Person es beendet.
export const gemerkt=({profil},f)=>!!profil.persoenlich?.gemerkt?.includes(f.id)
export const abonniert=({profil,ich},f)=>!profil.persoenlich?.stumm?.includes(f.id) &&
  !!(profil.persoenlich?.abos?.includes(f.id) || f.person===ich || f.beitraege.some(b=>b.person===ich))

function bewertung(e,ich) {
  const {zustimmung=[],ablehnung=[],anzahl=0}=e
  return {punkte:anzahl+zustimmung.length-ablehnung.length,
    eigene_stimme:zustimmung.includes(ich)?'dafuer':ablehnung.includes(ich)?'dagegen':'keine'}
}

// Pro gelesener Fassung nur einmal summieren, auch wenn alle Profile angefragt werden.
const karte=new WeakMap()
function karma(fragen,name) {
  if (!karte.has(fragen)) {
    const werte=new Map()
    for (const f of fragen) for (const e of [f,...f.beitraege]) {
      const fremde=liste=>liste?.filter(person=>person!==e.person).length||0
      werte.set(e.person,(werte.get(e.person)||0)+(e.anzahl||0)+fremde(e.zustimmung)-fremde(e.ablehnung))
    }
    karte.set(fragen,werte)
  }
  return karte.get(fragen).get(name)||0
}

function releaseVon(daten,a) {
  return a.release?daten.projekte.find(p=>p.id===a.projekt)?.releases?.find(r=>r.id===a.release)?.version:undefined
}

export function zeile(alles,ursprung,bereich,e) {
  const {daten,ich}=alles
  const projekt=daten.projekte.find(p=>p.id===e.projekt)?.titel
  const kopf={id:e.id,titel:titel(e)}
  if (bereich==='aufgaben') return {code:code(e),...kopf,status:e.status,release:releaseVon(daten,e),prioritaet:e.prioritaet,person:e.person||undefined,projekt,kommentare:loeschungen.vorhandene(e.kommentare).length||undefined}
  if (bereich==='projekte') return {...kopf,phase:phasen[e.phase],person:e.person||undefined,team:daten.teams.find(t=>t.id===e.team)?.name,
    offene_aufgaben:daten.aufgaben.filter(a=>a.projekt===e.id && !a.fertig && a.status!=='abgelehnt').length}
  if (bereich==='diskussionen') return {...kopf,...bewertung(e,ich),...e.bearbeitet && {bearbeitet:true},zustand:zustand(e),ergebnis:beschluss(e)?.ergebnis,person:e.person,projekt,beitraege:loeschungen.vorhandene(e.beitraege).length,zeit:zeitpunkt(e.zeit),gemerkt:gemerkt(alles,e)||undefined}
  if (bereich==='artikel') return {...kopf,person:e.fassungen.at(-1).person,zeit:zeitpunkt(e.fassungen.at(-1).zeit),fassungen:e.fassungen.length}
  if (bereich==='teams') return {id:e.id,name:e.name,mitglieder:e.mitglieder,meins:e.mitglieder.includes(ich)}
  if (bereich==='mitglieder') return {name:e.name,karma:karma(daten.fragen,e.name),ort:e.ort||undefined,beitrag:e.beitrag||undefined,verwaltung:e.verwaltung||undefined,bot:!!e.bot||undefined,
    status:e.status==='aktiv'?undefined:e.status,teams:daten.teams.filter(t=>t.mitglieder.includes(e.name)).map(t=>t.name)}
  return {...kopf,art:e.art,erledigt:e.erledigt,person:e.person,zeit:zeitpunkt(e.zeit),kommentare:loeschungen.vorhandene(e.kommentare).length||undefined}
}

export function umfrageVerweis(art,id,e,nr=0) {
  if (!art || !e.umfrage) return {}
  const pfad=art==='gespraeche'?'nachrichten/':art==='diskussionen'?(nr?'fragen/':''):'aufgaben/'
  return {umfrage:{id:pfad+id+(nr?'/'+nr:''),titel:e.umfrage.titel??e.titel,...e.umfrage.zentral && {zentral:true},frist:zeitpunkt(e.umfrage.frist)??null}}
}

// Beiträge erscheinen immer ganz. Die Fortsetzung beginnt beim nächsten Beitrag.
// Eigene Beiträge tragen ihren Stand, damit die Person sie korrigieren kann.
export function abschnitt(liste,ab=1,ich,art,id,bots=[]) {
  const teile=[]
  let i=ab-1, platz=grenze
  for (;i<liste.length;i++) {
    platz-=liste[i].inhalt.length+120
    if (platz<0 && teile.length) break
    // Die Nummer bleibt vergeben, damit Verweise auf spätere Beiträge stimmen.
    if (liste[i].geloescht) {
      teile.push({nummer:i+1,geloescht:true})
      continue
    }
    teile.push({nummer:i+1,...umfrageVerweis(art,id??liste[i].id,liste[i],id?i+1:0),person:liste[i].person,...(liste[i].bot || bots.includes(liste[i].person)) && {bot:true},zeit:zeitpunkt(liste[i].zeit),inhalt:liste[i].inhalt,
      ...liste[i].antwortAuf && {antwort_auf:liste[i].antwortAuf},...liste[i].bearbeitet && {bearbeitet:true},
      ...liste[i].zustimmung && bewertung(liste[i],ich),...liste[i].zustimmung?.length && {zustimmung:liste[i].zustimmung},...ich && liste[i].person===ich && {stand:stand(liste[i])}})
  }
  return {gesamt:liste.length,eintraege:teile,...i<liste.length && {weiter_ab:i+1}}
}
export function textteil(text='',ab=0) {
  const teil=text.slice(ab,ab+grenze)
  return {inhalt:teil,...(ab || ab+grenze<text.length) && {zeichen_gesamt:text.length},...ab+grenze<text.length && {weiter_ab_zeichen:ab+grenze}}
}

export function ausfuehrlich(alles,ursprung,bereich,e,{beitraege_ab,zeichen_ab=0,fassung,umfragen}={}) {
  const {daten,ich}=alles
  const basis={...zeile(alles,ursprung,bereich,e),link:link(ursprung,bereich,e)}
  const art=umfragen && ['aufgaben','diskussionen'].includes(bereich)?bereich:undefined
  if (art) Object.assign(basis,umfrageVerweis(art,e.id,e))
  const ursprungsfrage=e.frage && daten.fragen.find(f=>f.id===e.frage)
  if (ursprungsfrage) basis.aus_entscheidung={id:ursprungsfrage.id,titel:ursprungsfrage.titel}
  if (bereich==='aufgaben') return {...basis,erstellt_von:e.erstelltVon,stand:stand(e),...textteil(e.inhalt,zeichen_ab),kommentare:abschnitt(e.kommentare,beitraege_ab,ich,art,e.id)}
  if (bereich==='projekte') return {...basis,symbol:e.symbol,stand:stand(e),...textteil(e.ziel,zeichen_ab),
    releases:e.releases?.map(r=>{
      const liste=daten.aufgaben.filter(a=>a.projekt===e.id && a.release===r.id && a.status!=='abgelehnt')
      return {...r,gesamt:liste.length,erledigt:liste.filter(a=>a.fertig).length}
    }),
    aufgaben:daten.aufgaben.filter(a=>a.projekt===e.id).map(a=>({code:code(a),titel:a.titel,status:a.status,release:releaseVon(daten,a),person:a.person||undefined})),
    diskussionen:daten.fragen.filter(f=>f.projekt===e.id).map(f=>({id:f.id,titel:f.titel,zustand:zustand(f)}))}
  if (bereich==='diskussionen') return {...basis,gemerkt:gemerkt(alles,e),abonniert:abonniert(alles,e),grund:textteil(e.grund,zeichen_ab),zustimmung:e.zustimmung?.length?e.zustimmung:undefined,beitraege:abschnitt(e.beitraege,beitraege_ab,ich,art,e.id,alles.profil?.botnamen),
    verlauf:e.verlauf.map(s=>({person:s.person,zeit:zeitpunkt(s.zeit),schritt:s.ergebnis?'entschieden':s.abgeschlossen?'abgeschlossen':'wieder geöffnet',ergebnis:s.ergebnis,begruendung:s.grund})),
    folgen:{projekte:daten.projekte.filter(p=>p.frage===e.id).map(p=>p.titel),aufgaben:daten.aufgaben.filter(a=>a.frage===e.id).map(code)}}
  if (bereich==='artikel') {
    const nummer=fassung??e.fassungen.length, f=e.fassungen[nummer-1]
    if (!f) throw new Hinweis(`Fassung ${nummer} gibt es nicht. Anzahl der Fassungen: ${e.fassungen.length}.`)
    return {...basis,titel:f.titel,fassung:nummer,person:f.person,zeit:zeitpunkt(f.zeit),stand:nummer===e.fassungen.length?stand(e):undefined,...textteil(f.inhalt,zeichen_ab),
      verlauf:e.fassungen.map((v,i)=>({fassung:i+1,person:v.person,zeit:zeitpunkt(v.zeit)})).slice(-20),kommentare:abschnitt(e.kommentare||[],beitraege_ab,ich)}
  }
  if (bereich==='feedback') return {...basis,...textteil(e.inhalt,zeichen_ab),kommentare:abschnitt(e.kommentare,beitraege_ab,ich)}
  if (bereich==='teams') return {...basis,projekte:daten.projekte.filter(p=>p.team===e.id).map(p=>p.titel)}
  return {...basis,kontakt:e.kontakt,projekte:daten.projekte.filter(p=>p.person===e.name).map(p=>p.titel),
    offene_aufgaben:daten.aufgaben.filter(a=>a.person===e.name && !a.fertig && a.status!=='abgelehnt').map(a=>({code:code(a),titel:a.titel}))}
}

export const eigeneNachrichten=({daten,ich})=>daten.nachrichten.filter(n=>beteiligt(n,ich))
// Ein Gespräch gehört genau diesem Personenkreis, unabhängig von Absender und Reihenfolge.
// Ein Bot kann als Gast antworten. Dann zählen nur die genannten Beteiligten.
export function runde(n,ich) {
  if (!Array.isArray(n.an)) return n.von===ich?n.an:n.von
  const andere=(n.bot==='gast'?n.an:[n.von,...n.an]).filter(name=>name!==ich).sort()
  return andere.length>1?andere:andere[0]
}
export const dieselbe=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
export const ungelesen=({daten,ich})=>daten.nachrichten.filter(n=>n.an===ich && n.von!==ich && !n.gelesen.includes(ich))
export function gespraeche(alles,ursprung) {
  const {ich}=alles, partner=new Map()
  for (const n of eigeneNachrichten(alles)) {
    const mit=runde(n,ich), key=JSON.stringify(mit), gruppe=Array.isArray(mit), gast=!gruppe && n.bot==='gast'
    const g=partner.get(key)||{mit,link:ursprung+'/os/nachrichten/'+(gruppe?'gruppe-'+n.id:'mitglied-'+encodeURIComponent(mit)),
      // Bei Gruppen merkt sich MITTE OS nur, wie viele Nachrichten jemand schon gesehen hat.
      nachrichten:0,ungelesen:gruppe?-(alles.profil.persoenlich?.gruppen?.[n.id]||0):0,zuletzt:0}
    g.nachrichten++
    // In direkten Gesprächen zählt der Lesestand der Gastantworten ab der ersten eigenen Kennung.
    if (gast) {
      g.gast??={start:n.id,anzahl:0}
      g.gast.anzahl++
      if (g.gast.anzahl>(alles.profil.persoenlich?.gruppen?.[g.gast.start]||0)) g.ungelesen++
    } else if (gruppe?n.von!==ich:n.an===ich && !n.gelesen.includes(ich)) g.ungelesen++
    g.zuletzt=Math.max(g.zuletzt,n.zeit)
    partner.set(key,g)
  }
  return [...partner.values()].sort((a,b)=>b.zuletzt-a.zuletzt).map(({gast,...g})=>({...g,ungelesen:Math.max(0,g.ungelesen),zuletzt:zeitpunkt(g.zuletzt)}))
}

export function durchsuchen(alles,ursprung,suche,auswahl) {
  const worte=schlicht(suche).split(/\s+/).filter(Boolean), treffer=[]
  const pruefen=(bereich,e,texte,zusatz)=>{
    const inhalt=texte.filter(Boolean), alle=schlicht(inhalt.join('\n'))
    if (!worte.every(w=>alle.includes(w))) return
    const quelle=inhalt.find(t=>schlicht(t).includes(worte[0])), stelle=schlicht(quelle).indexOf(worte[0])
    const auszug=quelle.slice(Math.max(0,stelle-60),stelle+140).replace(/\s+/g,' ').trim()
    treffer.push({bereich,...zusatz,auszug,imTitel:worte.every(w=>schlicht(titel(e)??'').includes(w))})
  }
  for (const [bereich,sammlung] of Object.entries(bereiche)) {
    if (auswahl && !auswahl.includes(bereich)) continue
    for (const e of alles.daten[sammlung]) {
      const f=e.fassungen?.at(-1)
      pruefen(bereich,e,[titel(e),e.nummer && code(e),e.inhalt,e.ziel,e.grund,f?.inhalt,e.ort,e.beitrag,...(e.verlauf||[]).flatMap(s=>[s.ergebnis,s.grund]),
        ...loeschungen.vorhandene([...e.kommentare||[],...e.beitraege||[]]).map(b=>b.inhalt)],
        {id:e.nummer?code(e):e.id??e.name,titel:titel(e),link:link(ursprung,bereich,e)})
    }
  }
  if (!auswahl || auswahl.includes('gespraeche')) for (const n of eigeneNachrichten(alles)) {
    pruefen('gespraeche',{},[n.inhalt],{mit:runde(n,alles.ich),von:n.von,zeit:zeitpunkt(n.zeit)})
  }
  return treffer.sort((a,b)=>b.imTitel-a.imTitel).map(({imTitel,...t})=>t)
}
