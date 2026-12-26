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
