import test from 'node:test'
import assert from 'node:assert/strict'
import { arbeitsbereich } from './arbeitsbereich.mjs'

test('Direktlinks bleiben unabhängig von der Projektzuordnung',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  assert.deepEqual(oeffnen('aufgabe/a1').map(t=>t[0]),['Aufgaben','MIT-01'])
  ausfuehren('aufgaben[0].projekt=""')
  assert.deepEqual(oeffnen('aufgabe/a1')[0],['Aufgaben','aufgaben'])
  assert.deepEqual(oeffnen('aufgabe/a1?aus=projekt/fremd/arbeit')[0],['Aufgaben','aufgaben'])
  assert.deepEqual(oeffnen('aufgabe/a1?aus=//fremd')[0],['Aufgaben','aufgaben'])
})

test('Von Start bleiben die Liste und der Eintrag im Seitenpfad erreichbar',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  const start=['Start','start'],aufgaben=['Aufgaben','aufgaben'],diskussionen=['Diskussionen','fragen']
  oeffnen('start')
  const link=ausfuehren("ausListe('aufgabe/a1')")
  assert.deepEqual(oeffnen(link),[start,aufgaben,['MIT-01',link]])
  assert.deepEqual(oeffnen('aufgabe/a1/bearbeiten?aus=start'),[start,aufgaben,['MIT-01',link],['Bearbeiten']])
  const titel=ausfuehren("findeFrage('modelle').titel")
  assert.deepEqual(oeffnen('frage/modelle?kommentar=2&aus=start'),[start,diskussionen,[titel]])
  assert.deepEqual(oeffnen('frage/neu?aus=start'),[start,diskussionen,['Neue Frage']])
  ausfuehren("findeFrage('modelle').umfrage={zentral:true}")
  assert.deepEqual(oeffnen('frage/modelle?aus=start'),[start,['Abstimmungen','abstimmungen'],[titel]])
})

test('Die Roadmap zählt keine abgelehnten Aufgaben und behält die gewählte Projektansicht',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  oeffnen('roadmap')
  assert.equal(ausfuehren('location.pathname'),'/os/aufgaben/roadmap')
  ausfuehren(`
    projekte[0].releases=[{id:'beispiel',titel:'Plan',version:'v0.4',status:'geplant',ziel:''}]
    aufgaben[0].release='beispiel'
    Object.assign(aufgaben[1],{release:'beispiel',projekt:projekte[0].id,status:'abgelehnt',person:profil().name,hilfe:{}})
  `)
  const liste='aufgaben/roadmap/agenten'
  oeffnen(liste)
  assert.match(ausfuehren('aufgabenSeite()'),/1 von 1 erledigt/)
  assert.deepEqual(oeffnen(ausfuehren("ausListe('aufgabe/a1')"))[0],['Roadmap',liste])
  for (const ziel of ['aufgaben','aufgaben/meine','aufgaben/mithelfen']) {
    oeffnen(ziel)
    assert.doesNotMatch(ausfuehren('aufgabenSeite()'),/MIT-02/)
  }
  oeffnen('aufgaben/abgelehnt')
  assert.match(ausfuehren('aufgabenSeite()'),/MIT-02/)
})

test('Filter bleiben beim Öffnen, Bearbeiten und Speichern erhalten',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  for (const [filter,name] of Object.entries({meine:'Meine Aufgaben',arbeit:'In Arbeit',fertig:'Erledigt',offen:'Offen',abgelehnt:'Abgelehnt',roadmap:'Roadmap',alle:'Aufgaben'})) {
    const liste='aufgaben/'+filter
    oeffnen(liste)
    const link=ausfuehren("ausListe('aufgabe/a2')")
    assert.deepEqual(oeffnen(link)[0],[name,liste])
    const bearbeiten=ausfuehren("mitEinstieg('aufgabe/a2/bearbeiten')")
    assert.deepEqual(oeffnen(bearbeiten),[[name,liste],['MIT-02',link],['Bearbeiten']])
    assert.equal(ausfuehren("speichereAufgabe(aufgaben[1])"),link)
  }
})

test('Die Projektübersicht erscheint nur nach dem Einstieg über die Liste',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  assert.deepEqual(oeffnen('projekt/agenten?aus=projekte')[0],['Projekte','projekte'])
  assert.deepEqual(oeffnen('projekt/agenten'),[])
  const link=ausfuehren("ausListe('aufgabe/a1')")
  assert.deepEqual(oeffnen(link)[0],['Modellvergleich','projekt/agenten/arbeit'])
  ausfuehren("aufgaben[0].projekt='finanzen'")
  assert.deepEqual(oeffnen(link)[0],['Modellvergleich','projekt/agenten/arbeit'])
  assert.equal(oeffnen('aufgabe/a1?aus=suche')[0][1],'aufgaben')
})

test('Eine Frage hat je nach Einstieg einen anderen Rückweg',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  assert.equal(oeffnen('frage/modelle').length,2)
  for (const liste of ['fragen/agenten','projekt/agenten/fragen','entwurf/0/2','abgeschlossen/agenten']) {
    oeffnen(liste)
    const link=ausfuehren("ausListe('frage/modelle')")
    assert.equal(oeffnen(link).at(-2)[1],liste)
  }
  assert.equal(oeffnen('aufgabe/a2?aus=entscheidung/freigabe').at(-2)[1],'entscheidung/freigabe')
})

test('Team und Dokumenthistorie haben erreichbare Zwischenziele',()=>{
  const {oeffnen}=arbeitsbereich()
  assert.deepEqual(oeffnen('teams/technik'),[])
  assert.equal(oeffnen('projekt/agenten?aus=teams/technik')[0][1],'teams/technik')
  assert.equal(oeffnen('wissen/aufgaben/v1?aus=suche').at(-2)[1],'wissen/aufgaben/historie')
})

test('Projekt bearbeiten führt zum bisherigen Reiter zurück',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  const quelle='projekt/agenten/fragen'
  oeffnen(quelle)
  const ziel=ausfuehren("ausListe('projekt/agenten/bearbeiten')")
  assert.deepEqual(oeffnen(ziel).map(t=>t[0]),['Modellvergleich','Fragen','Bearbeiten'])
  assert.equal(ausfuehren("projektRueckweg('agenten')"),quelle)
})

test('Unbekannte oder veraltete Links führen zu einer gültigen Ansicht',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  for (const [link,ansicht] of [
    ['aufgabe/fehlend','aufgaben'],['aufgaben/unbekannt','aufgaben'],['projekt/weg','projekte'],
    ['entscheidung/weg','fragen'],['entscheidung/modelle','frage'],['entwurf/7/8','projekte']
  ]) {
    oeffnen(link)
    assert.equal(ausfuehren('seite'),ansicht)
  }
  assert.equal(oeffnen('wissen/aufgaben/v123').at(-1)[0],'Historie')
})

test('Beim Projektwechsel bleiben die Menüeinträge samt Symbolen erhalten',()=>{
  const {oeffnen,ausfuehren,daten}=arbeitsbereich()
  const projekte=daten.projekte.sort((a,b)=>a.phase-b.phase)
  const links=projekte.map(projekt=>{
    const attribute=new Map([['href','/os/projekt/'+projekt.id]])
    return {
      title:projekt.titel,
      getAttribute:name=>attribute.get(name),
      setAttribute:(name,wert)=>attribute.set(name,wert),
      removeAttribute:name=>attribute.delete(name)
    }
  })
  const markiert=link=>link.getAttribute('aria-current')==='page'
  const navigation={querySelector:()=>links.find(markiert),querySelectorAll:()=>links}
  const liste={children:links,set innerHTML(_) {assert.fail('Die Projektliste wurde neu aufgebaut.')}}
  for (const [ziel,erwartet] of [
    ['projekt/werkstatt',['/os/projekt/werkstatt']],
    ['projekt/agenten',['/os/projekt/agenten']],
    ['aufgabe/a1?aus=projekt/agenten/arbeit',['/os/projekt/agenten']],
    ['projekt/zugang',['/os/projekt/zugang']],
    ['aufgabe/a1',[]]
  ]) {
    oeffnen(ziel)
    ausfuehren('listeAbgleichen')(liste,projekte,'projekt/',()=>assert.fail('Ein Symbol wurde neu erstellt.'))
    ausfuehren('markiereMenue')(navigation,ausfuehren('menueZiel()'))
    assert.deepEqual(links.filter(markiert).map(link=>link.getAttribute('href')),erwartet)
  }
})

test('Alte Lesezeichen wechseln zum Seitenpfad und behalten den Rückweg',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  assert.deepEqual(oeffnen('#aufgabe/a1?aus=projekt/agenten/arbeit')[0],['Modellvergleich','projekt/agenten/arbeit'])
  assert.equal(ausfuehren('location.pathname+location.search+location.hash'),'/os/aufgabe/a1?aus=projekt/agenten/arbeit')
  assert.deepEqual(oeffnen('fragen/'),[])
  assert.equal(ausfuehren('menueZiel()'),'fragen')
  assert.match(ausfuehren('diskussionen()'),/href="\/os\/frage\//)
  assert.doesNotMatch(ausfuehren('diskussionen()'),/href="#/)
})

test('Aufgabenlisten zeigen laufende vor offenen und erledigten Aufgaben, ohne die Daten umzusortieren',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  ausfuehren(`
    aufgaben.length=4
    aufgaben.forEach((a,i)=>{
      a.status=['offen','offen','fertig','arbeit'][i]
      a.fertig=a.status==='fertig'
      a.nummer=4-i
      a.person=profil().name
      a.projekt='agenten'
    })
  `)
  function nummern(ziel) {
    oeffnen(ziel)
    return ausfuehren('seiteBestimmen()()').match(/MIT-\d+/g)
  }
  const alle=['MIT-01','MIT-04','MIT-03','MIT-02']
  assert.deepEqual(nummern('aufgaben'),alle)
  assert.deepEqual(nummern('projekt/agenten/arbeit'),alle)
  assert.deepEqual(nummern('aufgaben/meine'),alle.slice(0,3))
  assert.deepEqual(nummern('aufgaben/offen'),['MIT-04','MIT-03'])
  assert.equal(ausfuehren('aufgaben.map(kuerzel).join()'),'MIT-04,MIT-03,MIT-02,MIT-01')
})

test('Meine Aufgaben zählt eigene unerledigte Aufgaben mit und ohne Projekt',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  oeffnen('aufgaben/meine')
  const liste=()=>ausfuehren('aufgabenSeite()')
  assert.doesNotMatch(liste(),/class="zahl aufgaben"/)
  ausfuehren(`
    aufgaben[0].person=profil().name
    aufgaben[0].status='arbeit'
    aufgaben[1].person=profil().name
    aufgaben[1].projekt=''
    aufgaben[1].status='offen'
    aufgaben[2].person=profil().name
    aufgaben[2].status='fertig'
  `)
  assert.match(liste(),/class="zahl aufgaben">2</)
  assert.match(liste(),/MIT-01/)
  assert.match(liste(),/MIT-02/)
  assert.doesNotMatch(liste(),/MIT-03|\/aufgaben\/frei/)
  ausfuehren("aufgaben[0].status='fertig'")
  assert.match(liste(),/class="zahl aufgaben">1</)
  ausfuehren("aufgaben[1].person=''")
  assert.doesNotMatch(liste(),/class="zahl aufgaben"/)
  oeffnen('aufgaben/frei')
  assert.equal(ausfuehren('location.pathname'),'/os/aufgaben')
  assert.match(liste(),/MIT-02/)
})

test('Die Befehlspalette findet Aktionen, Bereiche und Inhalte ohne Seitenwechsel',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  oeffnen('projekt/agenten/fragen')
  const vorher=ausfuehren('location.href')
  const suche=ausfuehren('palettenEintraege')
  assert.equal(suche('Neue Aufgabe')[0].ziel,'aufgabe/neu')
  assert.equal(suche('Einladen')[0].ziel,'mitglieder/einladen')
  assert.equal(suche('Einladungslink')[0].ziel,'mitglieder/einladen')
  assert.equal(suche(' meine AUFGABEN ')[0].ziel,'aufgaben/meine')
  assert.equal(suche('Diskussionen')[0].ziel,'fragen')
  assert.equal(suche('mit-01')[0].ziel,'aufgabe/a1')
  assert.equal(suche('Modellvergleich')[0].ziel,'projekt/agenten')
  assert.ok(suche('Lea Wagner').some(e=>e.ziel.startsWith('nachrichten/')))
  assert.ok(suche('Status').some(e=>e.ziel.startsWith('wissen/')))
  assert.equal(suche('OhneTreffer123456').length,0)
  assert.equal(ausfuehren('location.href'),vorher)
})

test('Lange eingefügte Wörter bleiben ohne übergroßes Suchmuster auffindbar',()=>{
  const {ausfuehren}=arbeitsbereich()
  const suche=ausfuehren('palettenEintraege')
  assert.equal(suche('a'.repeat(100000)).length,0)
  ausfuehren("aufgaben[0].inhalt='a'.repeat(120)")
  const treffer=suche('a'.repeat(120))[0]
  assert.equal(treffer.ziel,'aufgabe/a1')
  assert.ok(ausfuehren('fundstelle')(treffer).includes('a'.repeat(120)))
})

test('Die Suche findet Wörter in beliebiger Reihenfolge und Umlaute in jeder Schreibweise',()=>{
  const {ausfuehren}=arbeitsbereich()
  const suche=ausfuehren('palettenEintraege')
  const ziele=wert=>suche(wert).map(e=>e.ziel)
  for (const wert of ['finanzieren','mitte finanzieren','  Jahr   FINANZIEREN ']) assert.equal(ziele(wert)[0],'frage/kosten',wert)
  // Jedes Wort muss vorkommen.
  assert.equal(ziele('finanzieren OhneTreffer123456').length,0)
  for (const wert of ['Sara König','sara koenig','KOENIG sara','Sara Ko\u0308nig']) {
    assert.equal(suche(wert)[0].titel,'Sara König',wert)
  }
  ausfuehren("aufgaben[0].titel='Straße für René prüfen'")
  for (const wert of ['strasse','pruefen straße','rene']) assert.ok(ziele(wert).includes('aufgabe/a1'),wert)
  // Titel stehen vor Text und zusammenhängende Wörter vor verstreuten oder getrennten Feldern.
  ausfuehren(`Object.assign(aufgaben[0],{titel:'Apfel',inhalt:'Birne',kommentare:[]})
    Object.assign(aufgaben[1],{titel:'Zweite',inhalt:'Apfel Birne',kommentare:[]})
    Object.assign(aufgaben[2],{titel:'Birne mit Apfel',inhalt:'',kommentare:[]})
    Object.assign(aufgaben[3],{titel:'Vierte',inhalt:'Birne und später Apfel',kommentare:[]})`)
  assert.deepEqual([...ziele('Apfel Birne')],['aufgabe/a3','aufgabe/a2','aufgabe/a1','aufgabe/a4'])
})

test('Suchtreffer zeigen die Textstelle nur, wenn der Titel sie nicht erklärt',()=>{
  const {ausfuehren}=arbeitsbereich()
  const stelle=wert=>ausfuehren(`fundstelle(palettenEintraege(${JSON.stringify(wert)}).find(e=>e.ziel==='aufgabe/a1'))`)
  ausfuehren(`Object.assign(aufgaben[0],{titel:'Bericht',inhalt:'Eine lange Einleitung steht vor dem **Müllerweg** & <img src=x onerror=alert(1)>',
    kommentare:[{inhalt:'![Plan](bild:0123456789abcdef) Siehe [Kalender](https://example.org/geheim)'}]})`)
  assert.equal(stelle('bericht'),'')
  assert.equal(stelle('mit-01'),'')
  // Der Text erscheint ohne Markdown und kann kein HTML einschleusen.
  assert.equal(stelle('bericht muellerweg'),'… <span class="vorlauf">steht vor dem </span><mark>Müllerweg</mark> &amp; &lt;img src=x onerror=alert(1)&gt;')
  assert.match(stelle('kalender'),/Siehe <\/span><mark>Kalender<\/mark>$/)
  // Eine Linkadresse wird gefunden, verdeckt aber keine sichtbare Textstelle in einem Kommentar.
  assert.equal(stelle('geheim'),'')
  assert.equal(stelle('bild'),'')
  // Bilder und Videos entfallen im Auszug. Der Name eines PDFs erklärt den Treffer.
  ausfuehren(`Object.assign(aufgaben[0],{inhalt:'',kommentare:[{inhalt:'Anbei ![Satzung Entwurf.pdf](pdf:0123456789abcdef) und ![Clip](video:0123456789abcdef)'}]})`)
  assert.equal(stelle('satzung'),'<span class="vorlauf">Anbei </span><mark>Satzung</mark> Entwurf.pdf und')
  assert.equal(stelle('video'),'')
  assert.equal(ausfuehren('beitraege.kurz(aufgaben[0].kommentare[0].inhalt)'),'Anbei Satzung Entwurf.pdf und Video')
  ausfuehren(`Object.assign(aufgaben[0],{inhalt:'Siehe [Plan](https://example.org/kosten)',kommentare:[{inhalt:'Die Kosten sind noch offen.'}]})`)
  assert.equal(stelle('kosten'),'<span class="vorlauf">Die </span><mark>Kosten</mark> sind noch offen.')
  assert.equal(ausfuehren("fundstelle(palettenEintraege('Einladungslink')[0])"),'')
})

test('Einzelne Kombinationszeichen verschieben die Markierung der Suche nicht',()=>{
  const {ausfuehren}=arbeitsbereich()
  for (const inhalt of ['Schritt 1 \uFE0F Prüfbegriff lesen','Prüfbegriff und \u0301 weiter']) {
    ausfuehren(`aufgaben[0].inhalt=${JSON.stringify(inhalt)}`)
    const treffer=ausfuehren('palettenEintraege("pruefbegriff")[0]')
    assert.equal(treffer.ziel,'aufgabe/a1')
    assert.match(ausfuehren('fundstelle')(treffer),/<mark>Prüfbegriff<\/mark>/)
  }
})

test('Die sichtbare Wortfolge bestimmt Reihenfolge und Ausschnitt',()=>{
  const {ausfuehren}=arbeitsbereich()
  ausfuehren(`
    aufgaben[0].inhalt='Apfel mit Birne'
    aufgaben[1].inhalt='Apfel '+ 'später '.repeat(30)+'**Apfel** Birne'
    aufgaben[2].inhalt='Apfel  Birne'
    aufgaben[3].inhalt='Apfel und Birne'
    aufgaben[3].kommentare=[{inhalt:'[Apfel](https://example.org) Birne'}]
  `)
  const liste=ausfuehren('palettenEintraege("Apfel Birne")')
  assert.deepEqual([...liste.map(e=>e.ziel)],['aufgabe/a2','aufgabe/a3','aufgabe/a4','aufgabe/a1'])
  for (const eintrag of liste.slice(0,3)) {
    assert.match(ausfuehren('fundstelle')(eintrag),/<mark>Apfel<\/mark> <mark>Birne<\/mark>/)
  }
})

test('Die Suche erkennt deutsche Wortformen, Umlautwechsel und Bindestriche nachrangig zu direkten Treffern',()=>{
  const {ausfuehren}=arbeitsbereich()
  const suche=ausfuehren('palettenEintraege')
  const ziele=wert=>suche(wert).map(e=>e.ziel)
  // Direkte Treffer bleiben vor gebeugten Formen.
  const finanz=ziele('Finanzierung')
  assert.equal(finanz[0],'projekt/finanzen')
  assert.ok(finanz.includes('frage/kosten'))
  assert.equal(ausfuehren("fundstelle(palettenEintraege('Finanzierung').find(e=>e.ziel==='frage/kosten'))"),'')
  assert.ok(ziele('finanziert').includes('frage/kosten'))
  assert.ok(ziele('Passwort').includes('frage/passwoerter'))
  assert.ok(ziele('Aufgaben').includes('aufgabe/neu'))
  // Bindestriche und Schrägstriche trennen Wörter wie Leerzeichen.
  assert.equal(ziele('MIT 01')[0],'aufgabe/a1')
  assert.ok(ziele('KI Modelle').includes('frage/modelle'))
  assert.ok(ziele('E Mail').includes('mitglieder/einladen'))
  // Umlautwechsel, gebeugte Wörter und Auszüge mit Bindestrichen davor.
  ausfuehren(`
    Object.assign(aufgaben[0],{titel:'Rückblick',inhalt:'Wir testen KI-Modelle und besprechen den Vorschlag zum Passwort.',kommentare:[{inhalt:'Die Änderungen betreffen zwei Entwürfe.'}]})
    Object.assign(aufgaben[1],{titel:'Zugang',inhalt:'Prüfungen und Abstimmungen werden dokumentiert.',kommentare:[]})
  `)
  for (const [wert,ziel,mark] of [
    ['Vorschläge','aufgabe/a1',/<mark>Vorschlag<\/mark>/],
    ['Passwoerter','aufgabe/a1',/<mark>Passwort\.<\/mark>/],
    ['ändern entwurf','aufgabe/a1',/<mark>Änderungen<\/mark>/],
    ['KI Modelle','aufgabe/a1',/<mark>KI-Modelle<\/mark>/],
    ['prüfen abstimmen','aufgabe/a2',/<mark>Prüfungen<\/mark>/]
  ]) {
    const eintrag=suche(wert).find(e=>e.ziel===ziel)
    assert.ok(eintrag,wert)
    assert.match(ausfuehren('fundstelle')(eintrag),mark,wert)
  }
  assert.ok(ziele('Zugänge').includes('aufgabe/a2'))
  // Kurze Wörter und feste Substantive dürfen keine fremden Wörter treffen.
  ausfuehren(`
    Object.assign(aufgaben[0],{titel:'Notiz',inhalt:'Das zeigt sich öffentlich beim Rechnen mit neun starken Punkten.',kommentare:[]})
  `)
  for (const falsch of ['sichern','Licht','Recht','Start','neuen']) {
    assert.ok(!ziele(falsch).includes('aufgabe/a1'),falsch)
  }
  assert.ok(suche('---').some(e=>e.gruppe==='Erstellen'))
})

test('Wortformen gelten für ganze Wörter und treffen keine fremden Wörter',()=>{
  const {ausfuehren}=arbeitsbereich()
  const treffer=(wert,inhalt)=>{
    ausfuehren(`Object.assign(aufgaben[0],{titel:'Zzz',inhalt:${JSON.stringify(inhalt)},kommentare:[]})`)
    return ausfuehren('palettenEintraege')(wert).some(e=>e.ziel==='aufgabe/a1')
  }
  for (const [wert,inhalt] of [
    ['Meinung','allgemein und gemeinsam meine ich'],['Meinung','für meinen Vorschlag'],['Haltung','Inhalt anhalten enthalten'],
    ['Zeitung','zu allen Zeiten viel Zeit'],['Richtung','Nachrichten und Berichte'],['Bildung','ein Bild und mehrere Bilder'],
    ['Runde','Entscheidungen begründen'],['zählen','bezahlen und zahlen'],['schön','das ist schon fertig'],['schöne','schon'],
    ['Seite','seit gestern'],['ändern','mit anderen und andere'],['ändern','alle Länder'],['fördern','fordern'],['Internet','nur intern'],['Vereine','wir vereinbaren']
  ]) assert.equal(treffer(wert,inhalt),false,wert+' trifft '+inhalt)
  for (const [wert,inhalt] of [
    ['Meinungen','eine Meinung'],['Haltung','wir halten das so'],['Prüfung','bitte prüfen'],['Übung','wir üben'],['Änderung','etwas ändern'],
    ['Ämter','das Amt'],['Räte','der Rat'],['Länder','ein Land'],['Ländern','ein Land'],['Themen','ein Thema'],['Rückschläge','ein Rückschlag'],
    ['Sitzungen','die Teamsitzung'],['Modelle','ein Sprachmodell'],['Passwörter','kein Passwort.'],['finanziert','die Finanzierung'],
    ['Email','per E-Mail'],['E-Mail','per Email'],['E-Mail','per E Mail'],['Email','E-Mail-Adresse'],['KI-Modelle','ein KI-Modell']
  ]) assert.equal(treffer(wert,inhalt),true,wert+' findet '+inhalt)
})

test('Begriffe mit Bindestrich bleiben zusammen und heben nur sich selbst hervor',()=>{
  const {ausfuehren}=arbeitsbereich()
  const markiert=(wert,inhalt)=>{
    ausfuehren(`Object.assign(aufgaben[0],{titel:'Zzz',inhalt:${JSON.stringify(inhalt)},kommentare:[]})`)
    const eintrag=ausfuehren('palettenEintraege')(wert).find(e=>e.ziel==='aufgabe/a1')
    return eintrag && [...ausfuehren('fundstelle')(eintrag).matchAll(/<mark>(.*?)<\/mark>/g)].map(m=>m[1]).join('|')
  }
  const satz='Bitte sende eine kurze E-Mail an alle Mitglieder der Gruppe, wenn der Termin steht.'
  for (const wert of ['E-Mail','e-mail','E Mail','Email']) assert.equal(markiert(wert,satz),'E-Mail',wert)
  assert.equal(markiert('E-Mail','Schreib per E Mail an eine Person'),'E|Mail')
  assert.equal(markiert('MIT-02','Siehe MIT-02 und sprich mit Lea über die Mitte'),'MIT-02')
  assert.equal(markiert('KI-Modelle','Die Kirche prüft ein KI-Modell'),'KI-Modell')
  // Verstreute Bestandteile und Wortenden sind kein Treffer.
  assert.equal(markiert('MIT-02','Treffen mit Lea am 2026-02-15'),undefined)
  assert.equal(markiert('E-Mail','eine Mail'),undefined)
  assert.equal(ausfuehren('palettenEintraege')('MIT-01').length,1)
})

test('Aufgabenkürzel unterscheiden ganze Nummern von Beträgen, Datumsangaben und längeren Nummern',()=>{
  const {ausfuehren}=arbeitsbereich()
  const suche=ausfuehren('palettenEintraege')
  const ziele=q=>[...suche(q).map(e=>e.ziel)]
  assert.deepEqual(ziele('MIT 100'),[])
  ausfuehren(`
    Object.assign(aufgaben[0],{nummer:1000,inhalt:'Treffen mit 01.01.2027 und mit 100 Euro'})
    Object.assign(aufgaben[1],{nummer:100,status:'abgelehnt',titel:'Budget'})
    aufgaben[2].inhalt='Siehe **MIT**-100.'
  `)
  for (const q of ['MIT-100','mit 100','MIT100','MIT‑100']) {
    assert.deepEqual(ziele(q),['aufgabe/a2','aufgabe/a3'],q)
    assert.match(ausfuehren('fundstelle')(suche(q)[1]),/<mark>MIT-100\.<\/mark>/)
  }
  assert.deepEqual(ziele('budget MIT 100'),['aufgabe/a2'])
  assert.deepEqual(ziele('MIT-01'),[])
  assert.deepEqual(ziele('MIT-10'),ziele('MIT 10'))
  assert.equal(ziele('MIT-10').length,1)
})

test('Kurze Stämme verdrängen keine direkten Treffer im Text',()=>{
  const {ausfuehren}=arbeitsbereich()
  const suche=ausfuehren('palettenEintraege')
  ausfuehren(`Object.assign(aufgaben[0],{titel:'Müll entsorgen',inhalt:'Frau Müller organisiert die Abholung.'})
    Object.assign(aufgaben[1],{titel:'Notiz',inhalt:'Müll, Burg und Reis.'})`)
  for (const q of ['Müller','Bürger','Reise','Reisen']) {
    assert.ok(!suche(q).some(e=>e.ziel==='aufgabe/a2'),q)
  }
  assert.match(ausfuehren('fundstelle')(suche('Mueller')[0]),/<mark>Müller<\/mark>/)
  ausfuehren("aufgaben[0].inhalt='Das Passwort bleibt privat.';aufgaben[0].titel='Passwörter'")
  assert.match(ausfuehren('fundstelle')(suche('Passwort').find(e=>e.ziel==='aufgabe/a1')),/<mark>Passwort<\/mark>/)
})

test('Auch bei Wortformen führt die vollständige Wortfolge in der Liste und im Auszug',()=>{
  const {ausfuehren}=arbeitsbereich()
  ausfuehren(`
    aufgaben[0].inhalt='Prüfung gemeinsam planen'
    aufgaben[1].inhalt='Heute planen wir. '+'später '.repeat(30)+'Prüfung planen'
    aufgaben[2].inhalt='Prüfungen gemeinsam planen'
    aufgaben[3].titel='Prüfung gemeinsam planen'
    aufgaben[4].titel='Prüfung planen'
  `)
  const liste=ausfuehren('palettenEintraege("Prüfungen planen")')
  assert.deepEqual([...liste.map(e=>e.titel)].slice(1,3),['Prüfung planen','Prüfung gemeinsam planen'])
  assert.deepEqual([...liste.map(e=>e.ziel)].filter(z=>['aufgabe/a1','aufgabe/a2','aufgabe/a3'].includes(z)),['aufgabe/a3','aufgabe/a2','aufgabe/a1'])
  assert.match(ausfuehren('fundstelle')(liste.find(e=>e.ziel==='aufgabe/a2')),/<mark>Prüfung<\/mark> <mark>planen<\/mark>/)
})

test('Die Suche liest sichtbare Begriffe über Formatierung und geschützte Bindestriche hinweg',()=>{
  const {ausfuehren}=arbeitsbereich()
  ausfuehren(`Object.assign(aufgaben[0],{titel:'Hinweise',inhalt:'**KI**-Modelle per E-**Mail**'})
    aufgaben[1].inhalt='KI‑Modelle per E‑Mail'`)
  for (const q of ['KI-Modelle','Email','E Mail','E-Mail','E‑Mail']) {
    const liste=ausfuehren('palettenEintraege')(q)
    for (const ziel of ['aufgabe/a1','aufgabe/a2']) {
      const e=liste.find(e=>e.ziel===ziel)
      assert.ok(e,q+' in '+ziel)
      assert.match(ausfuehren('fundstelle')(e),q.startsWith('KI')?/<mark>KI[-‑]Modelle<\/mark>/:/<mark>E[-‑]Mail<\/mark>/)
    }
  }
})

test('Diskussionslisten zeigen nur die Punkte des Ausgangsbeitrags neben der Antwortzahl',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  oeffnen('projekt/agenten/fragen')
  const zeile=()=>ausfuehren("fragenliste([findeFrage('modelle')])")
  const gewaehlt=()=>zeile().match(/aria-pressed="\w+"/g).join()
  ausfuehren("findeFrage('modelle').beitraege=[{anzahl:4,zustimmung:['Kim Beispiel']}]")
  assert.match(zeile(),/^<div class="liste"><div class="fragenzeile"><a data-leseziel="frage-modelle"/)
  // Knöpfe stehen neben dem Link und nie darin.
  assert.match(zeile(),/<\/a>\s*<div class="fragenleiste"><span class="stimmen pille" role="group" aria-label="Bewertung des Ausgangsbeitrags">/)
  assert.doesNotMatch(zeile().slice(0,zeile().indexOf('</a>')),/<button/)
  assert.match(zeile(),/data-aktion="zustimmen" data-wert="" data-frage="modelle".*aria-label="0 Punkte">0<.*data-aktion="dagegen" data-wert="" data-frage="modelle".*<a class="pille" href="\/os\/frage\/modelle[^"]*" aria-label="1 Antwort">/s)
  ausfuehren("findeFrage('modelle').zustimmung=['Kai']")
  assert.match(zeile(),/aria-label="1 Punkt">1</)
  assert.equal(gewaehlt(),'aria-pressed="false",aria-pressed="false"')
  ausfuehren("findeFrage('modelle').zustimmung.push('Kim Beispiel')")
  assert.match(zeile(),/aria-label="2 Punkte">2</)
  assert.equal(gewaehlt(),'aria-pressed="true",aria-pressed="false"')
  // Stimmen dagegen ziehen Punkte ab.
  ausfuehren("findeFrage('modelle').ablehnung=['Lea','Mira']")
  assert.match(zeile(),/aria-label="0 Punkte">0</)
  ausfuehren("Object.assign(findeFrage('modelle'),{zustimmung:[],ablehnung:['Lea','Kim Beispiel']})")
  assert.match(zeile(),/aria-label="−2 Punkte">−2</)
  assert.equal(gewaehlt(),'aria-pressed="false",aria-pressed="true"')
  ausfuehren("findeFrage('modelle').verlauf.push({zeit:1,person:'Kai',abgeschlossen:true})")
  assert.equal(zeile().match(/ disabled>/g).length,2)
})

test('Kompakte Diskussionszeilen zeigen den Titel und die letzte Aktivität ohne Textauszug',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  oeffnen('fragen')
  const zeile=()=>ausfuehren("fragenliste([findeFrage('modelle')])")
  ausfuehren("Object.assign(findeFrage('modelle'),{grund:'Der **Anfang** <b>',beitraege:[]})")
  assert.doesNotMatch(zeile(),/Der Anfang|class="vorschau"/)
  ausfuehren("findeFrage('modelle').beitraege=[{person:'Kai',inhalt:'Alt',zeit:1,anzahl:0,zustimmung:[]},{person:'Lea',inhalt:'Neu '+'x'.repeat(400),zeit:2,anzahl:0,zustimmung:[]}]")
  assert.match(zeile(),/class="fragentitel".*class="frageninfo".*Antwort von Lea/s)
  assert.doesNotMatch(zeile(),/Neu x|class="vorschau"/)
})

test('Karma zählt die Punkte auf eigenen Beiträgen ohne die eigene Stimme',()=>{
  const {ausfuehren}=arbeitsbereich()
  ausfuehren(`fragen.length=0
    fragen.push({id:'a',person:'Kai',zustimmung:['Kai','Lea'],ablehnung:['Mira'],beitraege:[
      {person:'Lea',anzahl:3,zustimmung:['Kai'],ablehnung:[]},
      {person:'Kai',anzahl:0,zustimmung:[],ablehnung:['Lea','Mira']},
      {person:'Mira',anzahl:0,zustimmung:['Mira']}]})`)
  assert.equal(ausfuehren("karma('Kai')"),-2)
  assert.equal(ausfuehren("karma('Lea')"),4)
  assert.equal(ausfuehren("karma('Mira')"),0)
  assert.equal(ausfuehren("karma('Unbekannt')"),0)
})

test('Ausgangsbeitrag und Antworten einer Diskussion haben dieselben Knöpfe für Stimmen dafür und dagegen',()=>{
  const {oeffnen,ausfuehren,daten}=arbeitsbereich()
  const {id,beitraege}=daten.fragen.find(f=>!f.verlauf.length && f.beitraege.length)
  const knoepfe=()=>{
    oeffnen('frage/'+id)
    return ausfuehren('gespraech()').match(/<span class="stimmen".*?<\/button>\s*<\/span>/gs)
  }
  // Die Beispiele haben wie ältere Diskussionen noch keine Zustimmung zum Ausgangsbeitrag.
  const vorher=knoepfe()
  assert.equal(vorher.length,1+beitraege.length)
  const gewaehlt=k=>k.match(/aria-pressed="\w+"/g).join()
  assert.match(vorher[0],/data-aktion="zustimmen" data-wert="" aria-label="Dafür stimmen".*aria-label="0 Punkte">0<.*data-aktion="dagegen" data-wert="" aria-label="Dagegen stimmen"/s)
  assert.equal(gewaehlt(vorher[0]),'aria-pressed="false",aria-pressed="false"')
  ausfuehren(`fragen.find(f=>f.id==='${id}').zustimmung=['Kim Beispiel','Kai']`)
  assert.match(knoepfe()[0],/aria-label="2 Punkte">2</)
  assert.equal(gewaehlt(knoepfe()[0]),'aria-pressed="true",aria-pressed="false"')
  ausfuehren(`Object.assign(fragen.find(f=>f.id==='${id}'),{zustimmung:[],ablehnung:['Kim Beispiel']})`)
  assert.match(knoepfe()[0],/aria-label="−1 Punkt">−1</)
  assert.equal(gewaehlt(knoepfe()[0]),'aria-pressed="false",aria-pressed="true"')
  ausfuehren(`fragen.find(f=>f.id==='${id}').verlauf.push({zeit:1,person:'Kai',abgeschlossen:true})`)
  assert.ok(knoepfe().every(k=>k.match(/ disabled>/g).length===2))
})

test('Bewerbungen erscheinen nur für die Verwaltung im Staging-Dienst',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  const pruefen=(werte,sichtbar,seite)=>{
    ausfuehren('Object.assign(profil(),'+JSON.stringify(werte)+')')
    oeffnen('mitglieder')
    assert.equal(ausfuehren('gemeinsam.mitglieder()').includes('href="/os/mitglieder/bewerbungen"'),sichtbar)
    assert.equal(ausfuehren("palettenEintraege('Bewerbung eintragen')").some(e=>e.ziel==='mitglieder/bewerbungen/neu'),sichtbar)
    oeffnen('mitglieder/bewerbungen')
    assert.match(ausfuehren('gemeinsam.mitglieder()'),seite)
  }
  pruefen({},false,/In der lokalen Version gibt es keine Bewerbungen/)
  pruefen({staging:true},true,/Wird geladen/)
  pruefen({testbetrieb:true},false,/Die Testversion zeigt keine Bewerbungen/)
  pruefen({testbetrieb:false,verwaltung:false},false,/Nur die Verwaltung kann Bewerbungen sehen/)
})

test('Lesestellen gelten für alle Bereiche, Seitenpfade und gleichwertige Adressen',()=>{
  const {ausfuehren}=arbeitsbereich()
  ausfuehren(`
    hauptteil.getBoundingClientRect=()=>({top:0,bottom:800})
    document.querySelectorAll=()=>[]
    history.pushState=(state,titel,ziel)=>{ history.state=state; location.href=location.origin+ziel }
    history.replaceState=(state,titel,ziel)=>{ history.state=state; if (ziel) location.href=location.origin+ziel }
    wechselSeite=(zurueck=false)=>{
      const stelle=lesestelleWechseln(zurueck)
      seiteBestimmen()
      hauptteil.scrollTop=stelle?stelle.oben:0
    }
  `)
  // Startseite über /os/ laden, scrollen, Aufgabe öffnen und über den Seitenpfad /os/start zurückkehren.
  ausfuehren(`location.href=location.origin+'/os/'; wechselSeite()`)
  ausfuehren(`hauptteil.scrollTop=420; navigieren('aufgabe/a1?aus=start')`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),0)
  ausfuehren(`navigieren('start',0,true)`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),420)
  // Projektseite ohne /arbeit-Suffix speichert dieselbe Lesestelle wie der Rückweg /arbeit.
  ausfuehren(`navigieren('projekt/agenten')`)
  ausfuehren(`hauptteil.scrollTop=310; navigieren('aufgabe/a1?aus=projekt/agenten/arbeit')`)
  ausfuehren(`navigieren('projekt/agenten/arbeit',0,true)`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),310)
  // Auch der Klick in der Seitenleiste auf den Ursprungsbereich stellt die Lesestelle wieder her.
  ausfuehren(`navigieren('aufgabe/a1?aus=projekt/agenten/arbeit')`)
  ausfuehren(`navigieren('projekt/agenten')`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),310)
  // Aufgaben und /aufgaben/alle teilen sich eine Lesestelle; erneuter Klick auf den eigenen Bereich springt nach oben.
  ausfuehren(`navigieren('aufgaben')`)
  ausfuehren(`hauptteil.scrollTop=540; navigieren('aufgabe/a1')`)
  ausfuehren(`navigieren('aufgaben/alle',0,true)`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),540)
  ausfuehren(`navigieren('aufgaben')`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),0)
  // Abbrechen im Editor stellt die Position der Ursprungsseite wieder her.
  ausfuehren(`navigieren('wissen')`)
  ausfuehren(`hauptteil.scrollTop=260; navigieren('wissen/neu')`)
  ausfuehren(`ersetzeSeite('wissen',true)`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),260)
  // Termine-Detail behält die Position der Terminliste beim Rückweg.
  ausfuehren(`navigieren('termine')`)
  ausfuehren(`hauptteil.scrollTop=380; navigieren('termine/t1')`)
  ausfuehren(`navigieren('termine')`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),380)
  // Ein Zitatsprung in einer Diskussion behält eine getrennte Lesestelle.
  ausfuehren(`navigieren('frage/modelle?aus=fragen')`)
  ausfuehren(`hauptteil.scrollTop=900; navigieren('frage/modelle?aus=fragen&kommentar=1',12)`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),0)
  ausfuehren(`history.state=null; location.href=location.origin+'/os/frage/modelle?aus=fragen'; wechselSeite(true)`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),900)
  // Auch gewöhnliche Quellenlinks (?kommentar=N ohne data-antwort) behalten eigene Lesestellen.
  ausfuehren(`hauptteil.scrollTop=760; navigieren('frage/modelle?kommentar=2')`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),0)
  ausfuehren(`hauptteil.scrollTop=120; history.state=null; location.href=location.origin+'/os/frage/modelle?aus=fragen'; wechselSeite(true)`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),760)
  // Selbst bei gleicher Kommentarnummer trennt ein neuer Sprung die Ausgangsposition.
  ausfuehren(`navigieren('frage/modelle?aus=fragen&kommentar=2')`)
  ausfuehren(`hauptteil.scrollTop=840; navigieren('frage/modelle?kommentar=2')`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),0)
  ausfuehren(`hauptteil.scrollTop=110; history.state=null; location.href=location.origin+'/os/frage/modelle?aus=fragen&kommentar=2'; wechselSeite(true)`)
  assert.equal(ausfuehren('hauptteil.scrollTop'),840)
})

test('Termindetails aktualisieren den Listencache ohne die Archivreihenfolge zu verschieben',async()=>{
  const {ausfuehren}=arbeitsbereich()
  const reihenfolge=await ausfuehren(`(async()=>{
    profil().konferenz=true
    const alt=Date.now()-3600000
    const eintraege=[
      {id:'t1',titel:'Erster',von:1,kreis:[1],zeit:alt-2000,dauer:30,ort:{art:'adresse',wert:'A'},version:1,antworten:{},teilnahmen:{}},
      {id:'t2',titel:'Zweiter',von:1,kreis:[1],zeit:alt-1000,dauer:30,ort:{art:'adresse',wert:'B'},version:1,antworten:{},teilnahmen:{}},
      {id:'t3',titel:'Dritter',von:1,kreis:[1],zeit:alt,dauer:30,ort:{art:'adresse',wert:'C'},version:1,antworten:{},teilnahmen:{}}
    ]
    const feld={
      dataset:{termine:'liste'},isConnected:true,hidden:false,innerHTML:'',
      querySelector:()=>null,querySelectorAll:()=>[]
    }
    document.querySelectorAll=s=>s==='[data-termine]'?[feld]:[]
    document.querySelector=()=>null
    const setTimeout=()=>1, clearTimeout=()=>{}
    globalThis.setTimeout=setTimeout; globalThis.clearTimeout=clearTimeout
    globalThis.fetch=async pfad=>{
      const daten=pfad==='/api/termine/t2'?{...eintraege[1],titel:'Zweiter (aktuell)',version:2}:eintraege
      return {ok:true,json:async()=>daten}
    }
    seite='termine'; id='archiv'
    await termine.anzeigen()
    const vorher=[...feld.innerHTML.matchAll(/href="\\/os\\/termine\\/(t\\d)"/g)].map(m=>m[1])
    id='t2'
    await termine.anzeigen()
    // Beim Zurückkehren zählt zuerst der synchrone Cache, noch bevor der nächste Abruf eintrifft.
    id='archiv'
    globalThis.fetch=()=>new Promise(()=>{})
    termine.anzeigen()
    const danach=[...feld.innerHTML.matchAll(/href="\\/os\\/termine\\/(t\\d)"/g)].map(m=>m[1])
    return {vorher,danach,html:feld.innerHTML}
  })()`)
  assert.deepEqual([...reihenfolge.vorher],['t3','t2','t1'])
  assert.deepEqual([...reihenfolge.danach],['t3','t2','t1'])
  assert.match(reihenfolge.html,/Zweiter \(aktuell\)/)
})
