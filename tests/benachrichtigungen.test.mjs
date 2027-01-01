import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import PostalMime from 'postal-mime'
import { benachrichtigungen, betreff } from '../apps/api/benachrichtigungen.mjs'
import { benachrichtigungsmail, codemail } from '../apps/api/kontomails.mjs'
import { einladung } from '../apps/api/einladung.mjs'
import { rueckblickmail } from '../apps/api/rueckblickmail.mjs'
import { hinweismail } from '../apps/api/hinweismail.mjs'
import { sesVersand } from '../apps/api/versand.mjs'

const alle=['Ada','Max','Max Muster','Lisa'].map((name,i)=>({name,konto:i+1}))
const ich={name:'Ada',id:1,verwaltung:true}
const vorher={aufgaben:[],fragen:[],nachrichten:[],projekte:[{id:'p',team:'t',person:'Ada'}],teams:[{id:'t',mitglieder:['Ada','Max']}]}
const arten=(jetzt,alt=vorher)=>benachrichtigungen(alt,{...alt,...jetzt},ich,alle).map(h=>[h.konto,h.art])

test('Zuweisung und Erwähnung im selben Projekt ergeben genau eine E-Mail je Person',()=>{
  const a={id:'a',person:'Max',projekt:'p',kommentare:[],inhalt:'@Max und @Max Muster, mit @Ada und ada@example.org'}
  assert.deepEqual(arten({aufgaben:[a]}),[[2,'zuweisung'],[3,'erwaehnung']])
  const alt={...vorher,aufgaben:[a]}
  assert.deepEqual(arten({aufgaben:[{...a,status:'fertig'}]},alt),[[2,'aufgabe']])
  assert.deepEqual(arten({aufgaben:[a]},alt),[])
  assert.deepEqual(arten({projekte:[{...vorher.projekte[0],phase:1}]}),[[2,'projekt']])
})
test('Artikelkommentare erreichen Erstautor, letzte Bearbeitung und bisherige Beteiligte je einmal',()=>{
  const artikel={id:'d',fassungen:[{person:'Max'},{person:'Lisa'}],kommentare:[{person:'Max'},{person:'Max Muster'}]}
  const alt={...vorher,dokumente:[artikel]}
  const neu={...artikel,kommentare:[...artikel.kommentare,{person:'Ada',inhalt:'Danke @Max und @Ada'}]}
  assert.deepEqual(arten({dokumente:[neu]},alt),[[2,'erwaehnung'],[4,'artikel'],[3,'artikel']])
  assert.deepEqual(arten({dokumente:[artikel]},alt),[])
})

test('Diskussionen erreichen das Projekt, Antworten die Beteiligten und Entscheidungen alle anderen Mitglieder',()=>{
  const f={id:'f',person:'Ada',projekt:'p',beitraege:[],verlauf:[]}
  assert.deepEqual(arten({fragen:[f]}),[[2,'diskussion']])
  const alt={...vorher,fragen:[{...f,person:'Lisa'}]}
  const b={person:'Ada',inhalt:'Hallo @Max Muster.'}
  assert.deepEqual(arten({fragen:[{...f,person:'Lisa',beitraege:[b]}]},alt),[[4,'antwort'],[3,'erwaehnung']])
  const entschieden=arten({fragen:[{...f,verlauf:[{ergebnis:'Ja'}]}]},alt)
  assert.deepEqual(entschieden.sort(([a],[b])=>a-b),[[2,'entscheidung'],[3,'entscheidung'],[4,'entscheidung']])
})
test('Die Agentenanrede benachrichtigt kein gleichnamiges Mitglied. Direkte Verweise bleiben erhalten.',()=>{
  const mitglieder=[...alle,{name:'Mitte',konto:5}]
  const a={id:'a',titel:'@mitte Erstelle einen Plan',person:'',inhalt:'@mitte',kommentare:[{person:'Ada',inhalt:'@mitte hilf @Lisa'}]}
  const hinweise=()=>benachrichtigungen(vorher,{...vorher,aufgaben:[a]},ich,mitglieder).map(h=>h.konto)
  assert.deepEqual(hinweise(),[4])
  a.kommentare[0].inhalt='[@Mitte](/os/mitglieder/5), lies bitte mit.'
  assert.deepEqual(hinweise(),[5])
})
test('Verweise zählen nach Kontonummer, Seitenverweise lösen nichts aus',()=>{
  const erwaehnt=inhalt=>arten({aufgaben:[{id:'a',person:'',kommentare:[],inhalt}]})
  // Der Linktext kann einen früheren Namen enthalten. Er darf auch keine zweite Person treffen.
  assert.deepEqual(erwaehnt('[@Lisa](/os/mitglieder/3) und [@Max](/os/mitglieder/2)'),[[3,'erwaehnung'],[2,'erwaehnung']])
  assert.deepEqual(erwaehnt('[@Max](/os/mitglieder/2), @Max und nochmal [@Max](/os/mitglieder/2)'),[[2,'erwaehnung']])
  assert.deepEqual(erwaehnt('[@Max \\[neu\\]](/os/mitglieder/2)'),[[2,'erwaehnung']])
  for (const seite of ['wissen/d','projekt/p','aufgabe/x','teams/t']) assert.deepEqual(erwaehnt(`[@Lisa](/os/${seite})`),[])
  assert.deepEqual(erwaehnt('[@Ada](/os/mitglieder/1) [@Lisa](/os/mitglieder/99)'),[])
  const alt={...vorher,aufgaben:[{id:'a',person:'',kommentare:[],inhalt:'@Lisa'}]}
  assert.deepEqual(arten({aufgaben:[{...alt.aufgaben[0],inhalt:'[@Lisa](/os/mitglieder/4)'}]},alt),[])
})
test('Nur echte Erwähnungen zählen, auch bei formatiertem Text',()=>{
  const hinweise=inhalt=>arten({aufgaben:[{id:'a',person:'',titel:'Anleitung',kommentare:[],inhalt}]})
  const link='[@Lisa](/os/mitglieder/4)'
  for (const inhalt of ['`'+link+'`','`@Lisa`','~~~\n'+link+'\n~~~','Beispiel\n\n    @Lisa',
    '[Handbuch](https://example.org/@Lisa)','[@Lisa](/os/wissen/d)','lisa@example.org']) {
    assert.deepEqual(hinweise(inhalt),[],inhalt)
  }
  assert.deepEqual(hinweise('**@Max** und `@Lisa`'),[[2,'erwaehnung']])
  assert.deepEqual(hinweise('**'+link+'** und @Lisa'),[[4,'erwaehnung']])
})
test('Zitierte Namen lösen keine erneute Erwähnung aus, eigene Erwähnungen unter dem Zitat schon',()=>{
  const f={id:'f',person:'Ada',projekt:'',beitraege:[],verlauf:[]}
  const alt={...vorher,fragen:[f]}
  const antwort=inhalt=>arten({fragen:[{...f,beitraege:[{person:'Ada',inhalt}]}]},alt)
  const zitat='> [Ada](/os/frage/f?kommentar=1)\n> Danke @Lisa!\n> > Auch an [@Max Muster](/os/mitglieder/3).'
  assert.deepEqual(antwort(zitat),[])
  assert.deepEqual(antwort(zitat+'\n\nWas meinst du, @Max?'),[[2,'erwaehnung']])
})
test('Private Erwähnungen gehen nur an die Zielperson, Lesebestätigungen lösen nichts aus',()=>{
  const m={von:'Ada',an:'Max',inhalt:'@Lisa'}
  assert.deepEqual(arten({nachrichten:[{...m,inhalt:'[@Lisa](/os/mitglieder/4)'}]}),[[2,'direkt']])
  assert.deepEqual(arten({nachrichten:[m,m]}),[[2,'direkt'],[2,'direkt']])
  assert.deepEqual(arten({nachrichten:[{...m,gelesen:['Max']}]},{...vorher,nachrichten:[m]}),[])
})
const ursprung='https://mitte.de'
test('Mailkopf und Vorschau zeigen dieselbe transparente Wortmarke, auch neben Profilbildern',async()=>{
  const post=[]
  const versand=sesVersand({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_SES_TESTADRESSEN:'ada@example.org'},
    ()=>({send:async cmd=>post.push(cmd.input.Content.Simple)}))
  const foto=Buffer.from('Beispielfoto')
  const gruppe={rubrik:'Vorstellungen',vorgestellt:1,beitritte:1,gesamt:2,
    links:[{konto:2,titel:'Max Beispiel',ziel:'frage/test/vorstellungen',foto}]}
  const woche=rueckblickmail(ursprung,true,'Ada',[gruppe])
  for (const brief of [woche,rueckblickmail(ursprung,false,'Ada',[]),einladung(ursprung,'Max'),
    codemail(ursprung,'registrieren','123456'),
    hinweismail(ursprung,{art:'direkt',zeit:new Date(0),ziel:'nachrichten'},{name:'Lea',text:'Hallo!'})]) {
    const {titel,text,html,fotos}=brief
    const quelle=html.match(/<img [^>]*src="data:image\/png;base64,([^"]+)"[^>]*alt="MITTE\."/)
    assert.ok(quelle,'Die Wortmarke ist in der Vorschau ohne Netz verfügbar.')
    await versand.senden('ada@example.org',titel,text,html,{fotos})
    const {Body,Attachments}=post.at(-1)
    assert.equal(Body.Text.Data,text)
    assert.doesNotMatch(Body.Html.Data,/favicon\.png|data:image/)
    const [logo,...profile]=Attachments
    assert.equal(Body.Html.Data.split('src="cid:'+logo.ContentId+'"').length,2)
    assert.equal(logo.ContentDisposition,'INLINE')
    assert.equal(logo.ContentType,'image/png')
    assert.deepEqual(logo.RawContent,Buffer.from(quelle[1],'base64'))
    assert.deepEqual(profile.map(p=>p.RawContent),brief===woche?[foto]:[])
  }
  const {data,info}=await sharp(post[0].Attachments[0].RawContent).raw().toBuffer({resolveWithObject:true})
  assert.equal(info.channels,4)
  assert.equal(data[3],255,'Der Anfang des M ist sichtbar.')
  assert.equal(data[data.length-1],255,'Der Punkt ist sichtbar.')
  assert.equal(data[info.width*4-1],0,'Der Hintergrund oberhalb des Punkts ist transparent.')
})

const einstellungen=ursprung+'/os/konto/benachrichtigungen'
function fusszeilePruefen({html,text}) {
  for (const fassung of [html,text]) {
    assert.equal(fassung.split(einstellungen).length,2)
    assert.match(fassung,/Benachrichtigungen verwalten/)
  }
  assert.ok(html.includes('href="'+einstellungen+'"'))
  assert.ok(text.endsWith(einstellungen))
}

test('Jede Benachrichtigung behält ihr Ziel und verlinkt einmal die Einstellungen',()=>{
  for (const [art,titel] of Object.entries(betreff)) {
    const pfad=art==='direkt'?'nachrichten':'wissen/abc/kommentare'
    const ziel=ursprung+'/os/'+pfad
    const brief=benachrichtigungsmail(ursprung,art,pfad)
    assert.equal(brief.titel,titel)
    assert.ok(brief.text.startsWith(titel+'.\n\nIn MITTE öffnen\n'+ziel+'\n\n'))
    assert.deepEqual([...brief.html.matchAll(/href="([^"]+)"/g)].map(t=>t[1]),[ziel,einstellungen])
    fusszeilePruefen(brief)
    assert.match(brief.html,/Mitdenken\. Mitreden\. Mitgestalten\./)
    assert.doesNotMatch(brief.html,/mitte-os\.png|undefined/)
  }
})

test('Die Fußzeile einer Aktivitätsmail enthält keine Kennung aus dem Direktlink',()=>{
  const ziel='nachrichten?nachricht=privat'
  const brief=hinweismail(ursprung,{art:'direkt',zeit:new Date(0),ziel},{name:'Lea',text:'Hallo!'})
  fusszeilePruefen(brief)
  assert.deepEqual([...brief.html.matchAll(/href="([^"]+)"/g)].map(t=>t[1]),[ursprung+'/os/'+ziel,einstellungen])
})

test('Einladungen erklären, wann die Einstellungen verfügbar sind',()=>{
  const brief=einladung(ursprung,'Lea')
  fusszeilePruefen(brief)
  for (const fassung of [brief.html,brief.text]) {
    assert.match(fassung,/Nach der Anmeldung Benachrichtigungen verwalten/)
  }
})

test('Beide Rückblicke verlinken die Einstellungen einmal und nur der Wochenbrief zeigt den Changelog',()=>{
  for (const woche of [false,true]) {
    const brief=rueckblickmail(ursprung,woche,'Lea',[{rubrik:'Fragen',links:[{titel:'Was fehlt?',ziel:'frage/test'}]}])
    fusszeilePruefen(brief)
    for (const fassung of [brief.html,brief.text]) {
      assert.match(fassung,/jederzeit abbestellen/)
      assert.doesNotMatch(fassung,/aktiviert/)
      assert.equal(fassung.includes('Changelog'),woche)
      assert.equal(fassung.includes(ursprung+'/os/neuigkeiten'),woche)
    }
  }
})

test('Der Wochenbrief endet mit dem Gruß und verlinkt weiterhin direkt zur Vorstellung',()=>{
  const gruppe={rubrik:'Lernt euch kennen',vorgestellt:1,beitritte:1,gesamt:2,
    links:[{konto:2,titel:'Max Beispiel',ziel:'frage/test/vorstellungen',ohneAntwort:true}]}
  const gruss='Für die Zukunft moderner Demokratien 🖖'
  for (const abschnitte of [[gruppe],[{rubrik:'Hier kannst du mithelfen',links:[]}],[{rubrik:'Neue Projekte',links:[]}]]) {
    const brief=rueckblickmail(ursprung,true,'Kim',abschnitte)
    for (const fassung of [brief.html,brief.text]) {
      assert.doesNotMatch(fassung,/willkommen heißen|Mitdiskutieren|Eine Aufgabe finden|class="aktion"/i)
      assert.ok(fassung.indexOf(gruss)>fassung.indexOf('Changelog'))
      assert.ok(fassung.indexOf(gruss)<fassung.indexOf(einstellungen))
      if (abschnitte[0]===gruppe) assert.match(fassung,/frage\/test\/vorstellungen/)
    }
    fusszeilePruefen(brief)
  }
  const tag=rueckblickmail(ursprung,false,'Kim',[{rubrik:'Neue Projekte',links:[]}])
  for (const fassung of [tag.html,tag.text]) {
    assert.match(fassung,/MITTE OS öffnen/)
    assert.ok(!fassung.includes(gruss))
  }
})

test('Beide Kontomails zeigen den gleichen kopierbaren Code in HTML und Text',()=>{
  for (const zweck of ['registrieren','passwort']) {
    const {titel,text,html}=codemail('https://mitte.de',zweck,'234567')
    assert.doesNotMatch(titel+html.split('<table')[0],/234567/)
    assert.doesNotMatch(html,/href=|mitte-os\.png/)
    for (const fassung of [html,text]) {
      assert.deepEqual(fassung.match(/234567/g),['234567'])
      assert.match(fassung,/zehn Minuten/)
      assert.match(fassung,/unabhängig von deinen Benachrichtigungseinstellungen/)
      assert.doesNotMatch(fassung,/\/os\/konto\/benachrichtigungen/)
      assert.match(fassung,zweck==='registrieren'?/Registrierung/:/Passwort zurücksetzen/)
    }
  }
})

test('Namen und Linkziele bleiben in der gemeinsamen Vorlage reiner Text',()=>{
  const ursprung='https://mitte.de'
  const {html}=einladung(ursprung,'Max & <Eva>')
  assert.match(html,/Max &amp; &lt;Eva&gt; lädt dich ein/)
  assert.doesNotMatch(html,/<Eva>/)
  const mail=benachrichtigungsmail(ursprung,'antwort','frage/a" title="b&c')
  assert.ok(mail.html.includes('href="https://mitte.de/os/frage/a&quot; title=&quot;b&amp;c"'))
})

test('SES lässt nur freigegebene Einzeladressen zu und verwendet Frankfurt',async()=>{
  const auftraege=[]
  assert.throws(()=>sesVersand({}))
  const v=sesVersand({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_SES_TESTADRESSEN:'Ada@example.org'},optionen=>{
    assert.equal(optionen.region,'eu-central-1')
    return {send:async befehl=>auftraege.push(befehl.input)}
  })
  await assert.rejects(v.senden('max@example.org','Test','Test'))
  await v.senden('ada@example.org','Test','Inhalt')
  assert.deepEqual(auftraege[0].Destination,{ToAddresses:['ada@example.org']})
  assert.equal(auftraege.length,1)
  await v.senden('ada@example.org','Einladung','Textfassung','<p>Einladung</p>')
  assert.equal(auftraege[1].Content.Simple.Body.Html.Data,'<p>Einladung</p>')
  assert.equal(auftraege[1].Content.Simple.Body.Text.Data,'Textfassung')
})

test('SES wechselt nur bei aktiver Freigabe und beiden Sperrlisten in den Produktivversand',async()=>{
  const konto={ProductionAccessEnabled:false,SendingEnabled:true,SuppressionAttributes:{SuppressedReasons:['BOUNCE']}}
  const post=[]
  const v=sesVersand({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_SES_TESTADRESSEN:'ada@example.org',
    MITTE_SES_MODUS:'automatisch'},()=>({send:async cmd=>cmd.input.Content?post.push(cmd.input):konto}))
  const mail='kai@example.org'
  await v.pruefen()
  await assert.rejects(v.senden(mail,'Hallo','Text'))
  konto.ProductionAccessEnabled=true
  await v.pruefen()
  assert.equal(v.erlaubt(mail),false)
  konto.SuppressionAttributes.SuppressedReasons.push('COMPLAINT')
  await v.pruefen()
  await v.senden(mail,'Hallo','Text')
  assert.equal(post[0].Content.Simple.Subject.Data,'Hallo')
  assert.equal(v.erlaubt('kai@example.org,ada@example.org'),false)
  konto.SendingEnabled=false
  await v.pruefen()
  assert.equal(v.erlaubt(mail),false)
})

test('Staging kennzeichnet die Einladung und versendet die persönliche Kalenderdatei',async()=>{
  const post=[]
  const v=sesVersand({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_TESTVERSAND:'aktiv',
    MITTE_SES_TESTADRESSEN:'ada@example.org'},()=>({send:async cmd=>post.push(cmd.input)}))
  for (const art of ['REQUEST','CANCEL']) {
    const kalender='BEGIN:VCALENDAR\r\nMETHOD:'+art+'\r\nEND:VCALENDAR\r\n'
    await v.senden('ada@example.org','Treffen','Termin','<p>Termin</p>',{kalender})
    const roh=post.at(-1).Content.Raw.Data
    const mail=await PostalMime.parse(roh)
    assert.match(mail.subject,/^\[MITTE Staging\]/)
    assert.match(roh.toString(),/multipart\/alternative/i)
    assert.equal(mail.to[0].address,'ada@example.org')
    assert.equal(mail.attachments.find(a=>a.mimeType==='application/ics').filename,'mitte.ics')
    const anhang=mail.attachments.find(a=>a.mimeType==='text/calendar')
    assert.equal(anhang.method,art)
    assert.equal(Buffer.from(anhang.content).toString().trim().replaceAll('\r',''),kalender.trim().replaceAll('\r',''))
  }
})
