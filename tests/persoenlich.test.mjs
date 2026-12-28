import test from 'node:test'
import assert from 'node:assert/strict'
import { arbeitsbereich } from './arbeitsbereich.mjs'
import { anpassen, persoenlicherBefehl } from '../apps/api/persoenlich.mjs'
import { validieren } from '../apps/staging/regeln.mjs'
import { randomUUID } from 'node:crypto'

test('Bild und Name führen nur bei aktiven Mitgliedern mit Konto zum Profil',()=>{
  const {ausfuehren}=arbeitsbereich()
  ausfuehren("daten.konten.push({name:'Sam & Jo',status:'aktiv',konto:22,foto:'1234567890abcdef'})")
  const verweis=()=>ausfuehren("profilverweis('Sam & Jo')")
  assert.match(verweis(),/<a [^>]*href="\/os\/mitglieder\/22"[^>]*>.*<img .*Sam &amp; Jo.*<\/a>/)
  ausfuehren("mitgliedskonto('Sam & Jo').status='gesperrt'")
  assert.doesNotMatch(verweis(),/<a |<img /)
  assert.match(verweis(),/Sam &amp; Jo/)
  assert.doesNotMatch(ausfuehren("profilverweis('Unbekannt')"),/<a /)
})

test('Das zugeordnete Beitragskonto hat auch nach Umbenennung Vorrang vor einem gleichnamigen Profil',()=>{
  const {ausfuehren}=arbeitsbereich()
  ausfuehren(`mitwirkende.beispiel={name:'Kim Beispiel'}
    daten.konten.push({name:'Neuer Name',status:'aktiv',beitragskonto:'beispiel',foto:'aaaaaaaaaaaaaaaa'})`)
  assert.match(ausfuehren("beitragsbild('beispiel')"),/\/api\/bilder\/aaaaaaaaaaaaaaaa/)
})

test('Im Changelog bleibt der Name auch ohne passendes Mitgliedsfoto sichtbar',()=>{
  const {ausfuehren}=arbeitsbereich()
  const eintrag=()=>ausfuehren("beitragsbild('shayansal')")
  assert.match(eintrag(),/Schayan Salehi/)
  assert.doesNotMatch(eintrag(),/<img/)
  ausfuehren(`daten.konten.push({
    name:'Schayan Salehi',status:'aktiv',konto:22,foto:'1234567890abcdef',
    kontakt:{github:'https://github.com/shayansal/'}
  })`)
  assert.ok(eintrag().includes('/api/bilder/1234567890abcdef'))
  ausfuehren("mitgliedskonto('Schayan Salehi').kontakt.github='https://github.com/andere-person'")
  assert.doesNotMatch(eintrag(),/<img/)
  assert.ok(eintrag().includes('href="https://github.com/shayansal"'))
})

test('Der Changelog verwendet für die Beiträge von shayansal in v0.2 und v0.3 das zugeordnete MITTE-Profil',()=>{
  const {ausfuehren}=arbeitsbereich()
  const eintrag=()=>ausfuehren("beitragsbild('shayansal')")
  ausfuehren(`daten.konten.push(
    {name:'Shayan Saleh',status:'aktiv',foto:'aaaaaaaaaaaaaaaa'},
    {name:'Andere Person',status:'aktiv',foto:'bbbbbbbbbbbbbbbb',kontakt:{github:'https://github.com/shayansal'}}
  )`)
  assert.doesNotMatch(eintrag(),/<img/)
  ausfuehren(`daten.konten.push({name:'Shayan Salehi',status:'aktiv',foto:'cccccccccccccccc'})`)
  const zeilen=ausfuehren('neuigkeiten()').split('<li>').filter(z=>z.includes('href="https://github.com/shayansal"'))
  assert.equal(zeilen.length,7)
  for (const zeile of zeilen) {
    assert.ok(zeile.includes('src="/api/bilder/cccccccccccccccc"'))
    assert.ok(zeile.includes('<span>Shayan Salehi</span>'))
  }
  ausfuehren("mitgliedskonto('Shayan Salehi').kontakt={github:'https://github.com/andere-person'}")
  assert.doesNotMatch(eintrag(),/<img/)
  ausfuehren("Object.assign(mitgliedskonto('Shayan Salehi'),{kontakt:{},status:'gesperrt'})")
  assert.doesNotMatch(eintrag(),/<img/)
})

test('PR #10 zeigt das Foto aus dem Kurzprofil und weiterhin den vollständigen Namen',()=>{
  const {ausfuehren}=arbeitsbereich()
  const eintrag=()=>ausfuehren('neuigkeiten()').split('<li>').find(z=>z.includes('href="https://github.com/peerrich"')).split('</li>')[0]
  ausfuehren(`daten.konten.push({name:'Peer Beispiel',status:'aktiv',foto:'aaaaaaaaaaaaaaaa'})`)
  assert.doesNotMatch(eintrag(),/<img/)
  ausfuehren(`daten.konten.push({name:'Peer',status:'aktiv',foto:'bbbbbbbbbbbbbbbb'})`)
  assert.match(eintrag(),/src="\/api\/bilder\/bbbbbbbbbbbbbbbb"/)
  assert.match(eintrag(),/<span>Peer Richelsen<\/span>/)
  assert.match(eintrag(),/pull\/10"/)
  ausfuehren("mitgliedskonto('Peer').kontakt={github:'https://github.com/andere-person'}")
  assert.doesNotMatch(eintrag(),/<img/)
  ausfuehren("Object.assign(mitgliedskonto('Peer'),{kontakt:{},status:'gesperrt'})")
  assert.doesNotMatch(eintrag(),/<img/)
  assert.match(eintrag(),/Peer Richelsen/)
})

test('v0.3 ist veröffentlicht und nennt die Beiträge zu beiden Desktop-Apps',()=>{
  const {ausfuehren}=arbeitsbereich()
  const [aktuell,vorschau]=ausfuehren('neuigkeiten()').split('</section>')
  assert.equal(ausfuehren('aktuelleVersion'),'0.4')
  assert.match(aktuell,/MITTE Video/)
  assert.ok(aktuell.includes('src="https://www.youtube-nocookie.com/embed/1PHm21A-qi4?'))
  assert.match(vorschau,/<h2>v0\.3/)
  assert.doesNotMatch(vorschau,/In Entwicklung/)
  assert.match(vorschau,/signierte Installationsprogramm für Windows[\s\S]*pull\/49"[\s\S]*commit\/ddc5ab4/)
  assert.match(vorschau,/Peer Richelsen[\s\S]*pull\/10"/)
  const mac=vorschau.split('<li>').filter(zeile=>zeile.includes('Mac-App'))
  assert.equal(mac.length,1)
  assert.match(mac[0],/Christian Reber[\s\S]*Mac-App zeigt ungelesene Nachrichten[\s\S]*commit\/3b52dd0[\s\S]*commit\/498b495/)
  assert.match(vorschau,/https:\/\/mitte\.de\/mcp</)
  assert.match(vorschau,/Schayan Salehi[\s\S]*lokal per MCP[\s\S]*pull\/2"/)
  assert.ok(vorschau.includes('href="/os/verbindungen" target="_self"'))
  assert.ok(vorschau.includes('href="/os/konto/benachrichtigungen">Morgenüberblick'))
  assert.ok(vorschau.includes('src="https://www.youtube-nocookie.com/embed/Vm3iKtfdOWU?'))
})

test('Die ersten neun Änderungen von v0.2 zeigen jeweils Profilfoto, Namen und den gemeinsamen Commit',()=>{
  const {ausfuehren}=arbeitsbereich()
  ausfuehren(`daten.konten.push({
    name:'Christian Reber',status:'aktiv',konto:23,foto:'1234567890abcdef',
    kontakt:{github:'https://github.com/christianreber'}
  })`)
  const vorschau=ausfuehren('neuigkeiten()').split('</section>').find(teil=>teil.includes('<h2>v0.2'))
  const beitraege=vorschau.split('<li>').slice(1).filter(zeile=>zeile.includes('/commit/e99b409'))
  assert.equal(beitraege.length,9)
  for (const zeile of beitraege) {
    assert.ok(zeile.includes('href="https://github.com/christianreber"'))
    assert.ok(zeile.includes('src="/api/bilder/1234567890abcdef"'))
    assert.ok(zeile.includes('<span>Christian Reber</span>'))
  }
})

test('Vorstellungen gehören zur eigenen Rubrik und lassen sich auch als Verwaltung nicht zur Entscheidung erklären',()=>{
  const f={id:randomUUID(),titel:'Hallo',vorstellung:true,projekt:'',grund:'Ich möchte mithelfen.',
    person:'Kim',zeit:1,entwurf:'',verlauf:[],beitraege:[]}
  const profil={name:'Kim',verwaltung:true},daten={teams:[]}
  assert.deepEqual(validieren('fragen',f,null,daten,profil),f)
  assert.throws(()=>validieren('fragen',{...f,verlauf:[{zeit:2,person:'Kim',ergebnis:'Ja',grund:'Test'}]},f,daten,profil),{status:403})
  const {oeffnen,ausfuehren}=arbeitsbereich()
  ausfuehren('fragen=['+JSON.stringify(f)+']')
  oeffnen('fragen')
  assert.doesNotMatch(ausfuehren('diskussionen()'),/Hallo/)
  oeffnen('fragen/vorstellungen')
  assert.match(ausfuehren('diskussionen()'),/Hallo/)
  oeffnen('beschluss/'+f.id)
  assert.equal(ausfuehren('seite'),'frage')
  assert.doesNotMatch(ausfuehren('gespraech()'),/Entscheidung festhalten|Abschließen/)
})

test('Vorstellungen behalten auf der Startseite und in der Liste das Profilfoto der vorgestellten Person',()=>{
  const {oeffnen,ausfuehren}=arbeitsbereich()
  ausfuehren(`
    daten.konten.push(
      {name:'Sam',status:'aktiv',foto:'aaaaaaaaaaaaaaaa'},
      {name:'Jule',status:'aktiv',foto:'bbbbbbbbbbbbbbbb'}
    )
    fragen=[{id:'beispiel',titel:'Hallo, ich bin Sam',vorstellung:true,person:'Sam',zeit:1,
      verlauf:[],beitraege:[{person:'Jule',zeit:2,inhalt:'Willkommen!'}]}]
  `)
  oeffnen('start')
  const start=ausfuehren('startseite()').split('Neu bei MITTE').at(-1)
  oeffnen('fragen/vorstellungen')
  for (const liste of [start,ausfuehren('diskussionen()')]) {
    assert.ok(liste.includes('src="/api/bilder/aaaaaaaaaaaaaaaa"'))
    assert.ok(liste.includes('Antwort von Jule'))
  }
  ausfuehren('fragen[0].vorstellung=false')
  oeffnen('fragen')
  assert.ok(ausfuehren('diskussionen()').includes('src="/api/bilder/bbbbbbbbbbbbbbbb"'))
})

test('Mithelfen bevorzugt passende Kenntnisse und blendet abgeschlossene Aufgaben aus',()=>{
  const {ausfuehren}=arbeitsbereich()
  ausfuehren(`
    mitgliedskonto(profil().name).beitrag='Text und Design'
    aufgaben=['Recherche','Design','Text','Sonstiges'].map((faehigkeiten,i)=>({
      fertig:i===2,hilfe:{faehigkeiten,einstieg:i===0,zeit:i}
    }))
  `)
  assert.equal(ausfuehren("mitmachen().map(a=>a.hilfe.faehigkeiten).join()"),'Design,Recherche,Sonstiges')
})

test('Auf der Startseite erscheint jede Diskussion nur einmal. Im Posteingang bleiben alle Hinweise erhalten',()=>{
  const {ausfuehren,oeffnen}=arbeitsbereich()
  oeffnen('start')
  ausfuehren(`
    fragen=[{id:'frage-a',titel:'Welche Idee?',person:'Kim Beispiel',zeit:1,verlauf:[],beitraege:[]}]
    profil().hinweise=['antwort','erwaehnung','diskussion','direkt'].map((art,i)=>({
      art,id:String(4-i),zeit:1,ziel:'frage/frage-a?kommentar='+(i+1),betreff:art
    }))
  `)
  assert.equal((ausfuehren('startseite()').match(/Welche Idee/g)||[]).length,1)
  assert.equal(ausfuehren('neuePost().length'),3)
  ausfuehren("profil().persoenlich={gelesen:{'frage-a':1}}")
  assert.equal(ausfuehren("neuePost().map(h=>h.art).join()"),'erwaehnung')
  assert.equal(ausfuehren('abonniert(fragen[0])'),true)
  ausfuehren("profil().persoenlich={stumm:['frage-a']}")
  assert.equal(ausfuehren('abonniert(fragen[0])'),false)
})

test('Nur einzelne persönliche Einstellungen und höchstens die 100 letzten Hinweisnummern werden übernommen',()=>{
  assert.equal(persoenlicherBefehl.safeParse({art:'mail',schalter:'tag',aktiv:true,konto:2}).success,false)
  const nummern=Array.from({length:100},(_,i)=>String(100+i))
  const p=anpassen({post:['3','4','199']},{art:'post',nummern})
  assert.equal(p.post.length,100)
  assert.equal(p.post.at(-1),'100')
  assert.equal(p.post[0],'199')
})

test('Lesefortschritt im geöffneten Gespräch quittiert keine nachträgliche Post und holt alte Hinweise nicht zurück',()=>{
  const {ausfuehren}=arbeitsbereich()
  const frage={id:'a',beitraege:[{},{},{}]}
  let stand={gelesen:{a:1}}
  for (const anzahl of [2,3]) stand=anpassen(stand,{art:'gelesen',id:'a',anzahl},frage)
  ausfuehren(`
    profil().persoenlich=${JSON.stringify(stand)}
    profil().hinweise=['1','2','3'].map(id=>({id,art:'antwort',ziel:'frage/a?kommentar='+id}))
  `)
  assert.equal(ausfuehren('neuePost().map(h=>h.id).join()'),'2,3')
})

test('Der Posteingang zeigt zehn Themen nach letzter Aktivität und erweitert sich in Zehnerschritten',()=>{
  const {ausfuehren,oeffnen}=arbeitsbereich()
  for (const weg of ['posteingang','posteingang/ungelesen']) {
    oeffnen(weg)
    assert.equal(ausfuehren('location.pathname'),'/os/start')
  }
  assert.equal(ausfuehren('palettenEintraege().some(e=>e.ziel==="posteingang")'),false)
  assert.doesNotMatch(ausfuehren('startseite()'),/Posteingang/)
  ausfuehren(`
    profil().hinweise=Array.from({length:22},(_,i)=>({
      id:String(i+1),art:i===21?'direkt':'projekt',ziel:'projekt/p'+i,zeit:i+1,betreff:'Hinweis'
    }))
  `)
  const start=ausfuehren('startseite()')
  assert.match(start,/10 weitere Themen anzeigen/)
  const ziele=html=>[...html.matchAll(/href="\/os\/projekt\/p(\d+)\?aus=start"/g)].map(t=>Number(t[1]))
  assert.deepEqual(ziele(start),[20,19,18,17,16,15,14,13,12,11])
  assert.match(ausfuehren('postGrenze+=10; startseite()'),/Ein weiteres Thema anzeigen/)
  assert.equal(ziele(ausfuehren('postGrenze+=10; startseite()')).length,21)
  assert.doesNotMatch(ausfuehren('startseite()'),/post-mehr/)
  ausfuehren("profil().persoenlich={post:neuePost().map(h=>h.id)}")
  assert.doesNotMatch(ausfuehren('startseite()'),/Posteingang|post-lesen/)
})

test('Antworten zählen einmal. Die Zeile führt zum ersten ungelesenen Beitrag, das @ zur ersten Erwähnung',()=>{
  const {ausfuehren,oeffnen}=arbeitsbereich()
  oeffnen('start')
  const html=ausfuehren(`
    fragen=[{id:'frage-a',titel:'Welche Idee?',person:'Kim Beispiel',zeit:1,verlauf:[],
      beitraege:['Kim Beispiel','Mira','Kim Beispiel','Mira','Mira'].map(person=>({person,zeit:1}))}]
    profil().hinweise=[5,4,4,2].map((n,i)=>({
      art:i<2?'erwaehnung':'antwort',id:String(4-i),zeit:4-i,ziel:'frage/frage-a?kommentar='+n
    }))
    startseite()
  `)
  assert.doesNotMatch(html,/<details|weiterer Hinweis/)
  assert.match(html,/3 neue Antworten/)
  assert.match(html,/@ 2 Erwähnungen/)
  assert.match(html,/href="\/os\/frage\/frage-a\?kommentar=2&amp;aus=start"/)
  assert.match(html,/href="\/os\/frage\/frage-a\?kommentar=4&amp;aus=start"/)
  assert.equal((html.match(/class="postthema"/g)||[]).length,1)
  ausfuehren("profil().persoenlich={gelesen:{'frage-a':5}}")
  assert.doesNotMatch(ausfuehren('startseite()'),/neue Antworten/)
  assert.match(ausfuehren('startseite()'),/@ 2 Erwähnungen/)
})

test('Aufgaben, Artikel und Projekte bündeln Änderungen und behalten getrennte Sprungziele',()=>{
  const {ausfuehren,oeffnen}=arbeitsbereich()
  oeffnen('start')
  const html=ausfuehren(`
    profil().hinweise=[
      ['projekt','projekt/abc'],['projekt','projekt/abc'],
      ['zuweisung','aufgabe/abc'],['projekt','aufgabe/abc?kommentar=2'],['erwaehnung','aufgabe/abc?kommentar=2'],
      ['artikel','wissen/abc/kommentare?kommentar=1'],['erwaehnung','wissen/abc']
    ].map(([art,ziel],i)=>({id:String(i+1),art,ziel,zeit:i+1,betreff:'Beispiel'}))
    startseite()
  `)
  assert.equal((html.match(/class="postthema"/g)||[]).length,3)
  assert.match(html,/2 Änderungen/)
  assert.match(html,/Dir zugewiesen · 1 neuer Kommentar/)
  assert.match(html,/href="\/os\/wissen\/abc\/kommentare\?kommentar=1&amp;aus=start"/)
  assert.match(html,/href="\/os\/wissen\/abc\?aus=start"/)
  assert.equal((html.match(/@ 1 Erwähnung/g)||[]).length,2)
})

test('Die Mailauswahl aktiviert nur fehlende Einstellungen und beachtet gespeicherte Abmeldungen',()=>{
  const {ausfuehren}=arbeitsbereich()
  for (const feld of ['tag','woche','diskussion']) {
    const aktiv=new RegExp('data-mail="'+feld+'" checked')
    for (const wert of [{}, {mail:{}}, {mail:{[feld]:true}}]) {
      ausfuehren('profil().persoenlich='+JSON.stringify(wert))
      assert.match(ausfuehren('mailauswahl()'),aktiv)
    }
    for (const mail of [null, [], { [feld]:false }, { [feld]:null }, { [feld]:'false' }]) {
      ausfuehren('profil().persoenlich='+JSON.stringify({mail}))
      assert.doesNotMatch(ausfuehren('mailauswahl()'),aktiv)
    }
  }
})

test('Der Changelog bleibt auffindbar und verweist nur bei bekanntem Stand auf den Versionsvergleich',()=>{
  const {ausfuehren}=arbeitsbereich()
  assert.equal(ausfuehren('palettenEintraege("Changelog")[0].ziel'),'neuigkeiten')
  const seite=ausfuehren('neuigkeiten()')
  assert.match(seite,/github\.com\/christianreber\/mitte-os\/commit\/[a-f0-9]{40}"/)
  assert.doesNotMatch(seite,/\/compare\//)
  ausfuehren('document.documentElement={dataset:{stand:"ungültig"}}')
  assert.doesNotMatch(ausfuehren('neuigkeiten()'),/\/compare\//)
  ausfuehren('document.documentElement.dataset.stand="a".repeat(40)')
  assert.match(ausfuehren('neuigkeiten()'),/\/compare\/7520f1e327423f20dd0b17d61369b1d07040e9ce\.\.\.a{40}"/)
})

test('Öffnen bestätigt alle bisherigen Hinweise des sichtbaren Themas und lässt spätere Hinweise stehen',()=>{
  const {ausfuehren,oeffnen}=arbeitsbereich()
  ausfuehren(`
    const meldungen=[]
    persoenlichSpeichern=b=>meldungen.push(b)
    document.hidden=true
  `)
  oeffnen('neuigkeiten')
  assert.equal(ausfuehren('zielGelesen(); meldungen.length'),0)
  assert.equal(ausfuehren('document.hidden=false; zielGelesen(); meldungen.pop().art'),'neuigkeiten')
  ausfuehren(`
    daten.feedback=[{id:'hilfe',titel:'Hilfe'}]
    profil().hinweise=['1','2'].map(id=>({id,art:'antwort',ziel:'feedback/hilfe?kommentar='+id}))
    profil().hinweise.push({id:'3',art:'erwaehnung',ziel:'feedback/hilfe'},{id:'4',art:'projekt',ziel:'projekt/hilfe'})
    document.querySelectorAll=()=>[{},{}]
  `)
  assert.deepEqual(oeffnen('feedback/hilfe?kommentar=2&aus=start')[0],['Start','start'])
  assert.equal(ausfuehren('zielGelesen(); meldungen.pop().nummern.sort().join()'),'1,2,3')
  oeffnen('feedback/hilfe?kommentar=3')
  assert.equal(ausfuehren('zielGelesen(); meldungen.length'),0)
  oeffnen('feedback/hilfe')
  assert.equal(ausfuehren('document.hidden=true; zielGelesen(); meldungen.length'),0)
  assert.equal(ausfuehren(`
    profil().hinweise.push({id:'5',art:'erwaehnung',ziel:'feedback/hilfe?kommentar=2'})
    document.hidden=false
    sichtbarePostMelden()
    sichtbarePostMelden()
    meldungen.map(m=>m.nummern.sort().join()).join('|')
  `),'1,2,3')
  assert.equal(ausfuehren('zielGelesen(); meldungen.pop().nummern.sort().join()'),'1,2,3,5')
})
