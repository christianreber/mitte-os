import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import PostalMime from 'postal-mime'
import { notifications, subject } from '../apps/api/notifications.mjs'
import { notificationMail, codeMail } from '../apps/api/account-mails.mjs'
import { invitation } from '../apps/api/invitation.mjs'
import { recapMail } from '../apps/api/recap-mail.mjs'
import { noticeMail } from '../apps/api/notice-mail.mjs'
import { sesDelivery } from '../apps/api/delivery.mjs'

const all=['Ada','Max','Max Muster','Lisa'].map((name,i)=>({name,konto:i+1}))
const me={name:'Ada',id:1,verwaltung:true}
const before={aufgaben:[],fragen:[],nachrichten:[],projekte:[{id:'p',team:'t',person:'Ada'}],teams:[{id:'t',mitglieder:['Ada','Max']}]}
const kinds=(now,old=before)=>notifications(old,{...old,...now},me,all).map(h=>[h.konto,h.art])

test('Assignment and mention in the same project result in exactly one email per person',()=>{
  const a={id:'a',person:'Max',projekt:'p',kommentare:[],inhalt:'@Max und @Max Muster, mit @Ada und ada@example.org'}
  assert.deepEqual(kinds({aufgaben:[a]}),[[2,'zuweisung'],[3,'erwaehnung']])
  const old={...before,aufgaben:[a]}
  assert.deepEqual(kinds({aufgaben:[{...a,status:'fertig'}]},old),[[2,'aufgabe']])
  assert.deepEqual(kinds({aufgaben:[a]},old),[])
  assert.deepEqual(kinds({projekte:[{...before.projekte[0],phase:1}]}),[[2,'projekt']])
})
test('Article comments reach the first author, the last editor and previous participants once each',()=>{
  const article={id:'d',fassungen:[{person:'Max'},{person:'Lisa'}],kommentare:[{person:'Max'},{person:'Max Muster'}]}
  const old={...before,dokumente:[article]}
  const fresh={...article,kommentare:[...article.kommentare,{person:'Ada',inhalt:'Danke @Max und @Ada'}]}
  assert.deepEqual(kinds({dokumente:[fresh]},old),[[2,'erwaehnung'],[4,'artikel'],[3,'artikel']])
  assert.deepEqual(kinds({dokumente:[article]},old),[])
})

test('Discussions reach the project, replies the participants and decisions all other members',()=>{
  const f={id:'f',person:'Ada',projekt:'p',beitraege:[],verlauf:[]}
  assert.deepEqual(kinds({fragen:[f]}),[[2,'diskussion']])
  const old={...before,fragen:[{...f,person:'Lisa'}]}
  const b={person:'Ada',inhalt:'Hallo @Max Muster.'}
  assert.deepEqual(kinds({fragen:[{...f,person:'Lisa',beitraege:[b]}]},old),[[4,'antwort'],[3,'erwaehnung']])
  const decided=kinds({fragen:[{...f,verlauf:[{ergebnis:'Ja'}]}]},old)
  assert.deepEqual(decided.sort(([a],[b])=>a-b),[[2,'entscheidung'],[3,'entscheidung'],[4,'entscheidung']])
})
test('References count by account number, page references trigger nothing',()=>{
  const mentioned=content=>kinds({aufgaben:[{id:'a',person:'',kommentare:[],inhalt: content}]})
  // The link text can contain an earlier name. It must also not match a second person.
  assert.deepEqual(mentioned('[@Lisa](/os/mitglieder/3) und [@Max](/os/mitglieder/2)'),[[3,'erwaehnung'],[2,'erwaehnung']])
  assert.deepEqual(mentioned('[@Max](/os/mitglieder/2), @Max und nochmal [@Max](/os/mitglieder/2)'),[[2,'erwaehnung']])
  assert.deepEqual(mentioned('[@Max \\[neu\\]](/os/mitglieder/2)'),[[2,'erwaehnung']])
  for (const page of ['wissen/d','projekt/p','aufgabe/x','teams/t']) assert.deepEqual(mentioned(`[@Lisa](/os/${page})`),[])
  assert.deepEqual(mentioned('[@Ada](/os/mitglieder/1) [@Lisa](/os/mitglieder/99)'),[])
  const old={...before,aufgaben:[{id:'a',person:'',kommentare:[],inhalt:'@Lisa'}]}
  assert.deepEqual(kinds({aufgaben:[{...old.aufgaben[0],inhalt:'[@Lisa](/os/mitglieder/4)'}]},old),[])
})
test('Only real mentions count, even in formatted text',()=>{
  const notices=content=>kinds({aufgaben:[{id:'a',person:'',titel:'Anleitung',kommentare:[],inhalt: content}]})
  const link='[@Lisa](/os/mitglieder/4)'
  for (const content of ['`'+link+'`','`@Lisa`','~~~\n'+link+'\n~~~','Beispiel\n\n    @Lisa',
    '[Handbuch](https://example.org/@Lisa)','[@Lisa](/os/wissen/d)','lisa@example.org']) {
    assert.deepEqual(notices(content),[],content)
  }
  assert.deepEqual(notices('**@Max** und `@Lisa`'),[[2,'erwaehnung']])
  assert.deepEqual(notices('**'+link+'** und @Lisa'),[[4,'erwaehnung']])
})
test('Quoted names do not trigger another mention, own mentions below the quote do',()=>{
  const f={id:'f',person:'Ada',projekt:'',beitraege:[],verlauf:[]}
  const old={...before,fragen:[f]}
  const reply=content=>kinds({fragen:[{...f,beitraege:[{person:'Ada',inhalt: content}]}]},old)
  const quote='> [Ada](/os/frage/f?kommentar=1)\n> Danke @Lisa!\n> > Auch an [@Max Muster](/os/mitglieder/3).'
  assert.deepEqual(reply(quote),[])
  assert.deepEqual(reply(quote+'\n\nWas meinst du, @Max?'),[[2,'erwaehnung']])
})
test('Private mentions only go to the target person, read receipts trigger nothing',()=>{
  const m={von:'Ada',an:'Max',inhalt:'@Lisa'}
  assert.deepEqual(kinds({nachrichten:[{...m,inhalt:'[@Lisa](/os/mitglieder/4)'}]}),[[2,'direkt']])
  assert.deepEqual(kinds({nachrichten:[m,m]}),[[2,'direkt'],[2,'direkt']])
  assert.deepEqual(kinds({nachrichten:[{...m,gelesen:['Max']}]},{...before,nachrichten:[m]}),[])
})
const origin='https://mitte.de'
test('Email header and preview show the same transparent wordmark, also next to profile pictures',async()=>{
  const mails=[]
  const delivery=sesDelivery({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_SES_TESTADRESSEN:'ada@example.org'},
    ()=>({send:async cmd=>mails.push(cmd.input.Content.Simple)}))
  const photo=Buffer.from('Beispielfoto')
  const group={rubrik:'Vorstellungen',vorgestellt:1,beitritte:1,gesamt:2,
    links:[{konto:2,titel:'Max Beispiel',ziel:'frage/test/vorstellungen',foto: photo}]}
  const week=recapMail(origin,true,'Ada',[group])
  for (const letter of [week,recapMail(origin,false,'Ada',[]),invitation(origin,'Max'),
    codeMail(origin,'registrieren','123456'),
    noticeMail(origin,{art:'direkt',zeit:new Date(0),ziel:'nachrichten'},{name:'Lea',text:'Hallo!'})]) {
    const {titel: title,text,html,fotos: photos}=letter
    const source=html.match(/<img [^>]*src="data:image\/png;base64,([^"]+)"[^>]*alt="MITTE\."/)
    assert.ok(source,'Die Wortmarke ist in der Vorschau ohne Netz verfügbar.')
    await delivery.senden('ada@example.org',title,text,html,{fotos: photos})
    const {Body,Attachments}=mails.at(-1)
    assert.equal(Body.Text.Data,text)
    assert.doesNotMatch(Body.Html.Data,/favicon\.png|data:image/)
    const [logo,...profiles]=Attachments
    assert.equal(Body.Html.Data.split('src="cid:'+logo.ContentId+'"').length,2)
    assert.equal(logo.ContentDisposition,'INLINE')
    assert.equal(logo.ContentType,'image/png')
    assert.deepEqual(logo.RawContent,Buffer.from(source[1],'base64'))
    assert.deepEqual(profiles.map(p=>p.RawContent),letter===week?[photo]:[])
  }
  const {data,info}=await sharp(mails[0].Attachments[0].RawContent).raw().toBuffer({resolveWithObject:true})
  assert.equal(info.channels,4)
  assert.equal(data[3],255,'Der Anfang des M ist sichtbar.')
  assert.equal(data[data.length-1],255,'Der Punkt ist sichtbar.')
  assert.equal(data[info.width*4-1],0,'Der Hintergrund oberhalb des Punkts ist transparent.')
})

const settings=origin+'/os/konto/benachrichtigungen'
function checkFooter({html,text}) {
  for (const revision of [html,text]) {
    assert.equal(revision.split(settings).length,2)
    assert.match(revision,/Benachrichtigungen verwalten/)
  }
  assert.ok(html.includes('href="'+settings+'"'))
  assert.ok(text.endsWith(settings))
}

test('Every notification keeps its target and links to the settings once',()=>{
  for (const [kind,title] of Object.entries(subject)) {
    const path=kind==='direkt'?'nachrichten':'wissen/abc/kommentare'
    const target=origin+'/os/'+path
    const letter=notificationMail(origin,kind,path)
    assert.equal(letter.titel,title)
    assert.ok(letter.text.startsWith(title+'.\n\nIn MITTE öffnen\n'+target+'\n\n'))
    assert.deepEqual([...letter.html.matchAll(/href="([^"]+)"/g)].map(t=>t[1]),[target,settings])
    checkFooter(letter)
    assert.match(letter.html,/Mitdenken\. Mitreden\. Mitgestalten\./)
    assert.doesNotMatch(letter.html,/mitte-os\.png|undefined/)
  }
})

test('The footer of an activity email contains no ID from the direct link',()=>{
  const target='nachrichten?nachricht=privat'
  const letter=noticeMail(origin,{art:'direkt',zeit:new Date(0),ziel: target},{name:'Lea',text:'Hallo!'})
  checkFooter(letter)
  assert.deepEqual([...letter.html.matchAll(/href="([^"]+)"/g)].map(t=>t[1]),[origin+'/os/'+target,settings])
})

test('Invitations explain when the settings are available',()=>{
  const letter=invitation(origin,'Lea')
  checkFooter(letter)
  for (const revision of [letter.html,letter.text]) {
    assert.match(revision,/Nach der Anmeldung Benachrichtigungen verwalten/)
  }
})

test('Both recaps link to the settings once and only the weekly letter shows the changelog',()=>{
  for (const week of [false,true]) {
    const letter=recapMail(origin,week,'Lea',[{rubrik:'Fragen',links:[{titel:'Was fehlt?',ziel:'frage/test'}]}])
    checkFooter(letter)
    for (const revision of [letter.html,letter.text]) {
      assert.match(revision,/jederzeit abbestellen/)
      assert.doesNotMatch(revision,/aktiviert/)
      assert.equal(revision.includes('Changelog'),week)
      assert.equal(revision.includes(origin+'/os/neuigkeiten'),week)
    }
  }
})

test('The weekly letter ends with the greeting and still links directly to the introduction',()=>{
  const group={rubrik:'Lernt euch kennen',vorgestellt:1,beitritte:1,gesamt:2,
    links:[{konto:2,titel:'Max Beispiel',ziel:'frage/test/vorstellungen',ohneAntwort:true}]}
  const greeting='Für die Zukunft moderner Demokratien 🖖'
  for (const sections of [[group],[{rubrik:'Hier kannst du mithelfen',links:[]}],[{rubrik:'Neue Projekte',links:[]}]]) {
    const letter=recapMail(origin,true,'Kim',sections)
    for (const revision of [letter.html,letter.text]) {
      assert.doesNotMatch(revision,/willkommen heißen|Mitdiskutieren|Eine Aufgabe finden|class="aktion"/i)
      assert.ok(revision.indexOf(greeting)>revision.indexOf('Changelog'))
      assert.ok(revision.indexOf(greeting)<revision.indexOf(settings))
      if (sections[0]===group) assert.match(revision,/frage\/test\/vorstellungen/)
    }
    checkFooter(letter)
  }
  const day=recapMail(origin,false,'Kim',[{rubrik:'Neue Projekte',links:[]}])
  for (const revision of [day.html,day.text]) {
    assert.match(revision,/MITTE OS öffnen/)
    assert.ok(!revision.includes(greeting))
  }
})

test('Both account emails show the same copyable code in HTML and text',()=>{
  for (const purpose of ['registrieren','passwort']) {
    const {titel: title,text,html}=codeMail('https://mitte.de',purpose,'234567')
    assert.doesNotMatch(title+html.split('<table')[0],/234567/)
    assert.doesNotMatch(html,/href=|mitte-os\.png/)
    for (const revision of [html,text]) {
      assert.deepEqual(revision.match(/234567/g),['234567'])
      assert.match(revision,/zehn Minuten/)
      assert.match(revision,/unabhängig von deinen Benachrichtigungseinstellungen/)
      assert.doesNotMatch(revision,/\/os\/konto\/benachrichtigungen/)
      assert.match(revision,purpose==='registrieren'?/Registrierung/:/Passwort zurücksetzen/)
    }
  }
})

test('Names and link targets stay plain text in the shared template',()=>{
  const origin='https://mitte.de'
  const {html}=invitation(origin,'Max & <Eva>')
  assert.match(html,/Max &amp; &lt;Eva&gt; lädt dich ein/)
  assert.doesNotMatch(html,/<Eva>/)
  const mail=notificationMail(origin,'antwort','frage/a" title="b&c')
  assert.ok(mail.html.includes('href="https://mitte.de/os/frage/a&quot; title=&quot;b&amp;c"'))
})

test('SES only allows approved individual addresses and uses Frankfurt',async()=>{
  const jobs=[]
  assert.throws(()=>sesDelivery({}))
  const v=sesDelivery({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_SES_TESTADRESSEN:'Ada@example.org'},options=>{
    assert.equal(options.region,'eu-central-1')
    return {send:async command=>jobs.push(command.input)}
  })
  await assert.rejects(v.senden('max@example.org','Test','Test'))
  await v.senden('ada@example.org','Test','Inhalt')
  assert.deepEqual(jobs[0].Destination,{ToAddresses:['ada@example.org']})
  assert.equal(jobs.length,1)
  await v.senden('ada@example.org','Einladung','Textfassung','<p>Einladung</p>')
  assert.equal(jobs[1].Content.Simple.Body.Html.Data,'<p>Einladung</p>')
  assert.equal(jobs[1].Content.Simple.Body.Text.Data,'Textfassung')
})

test('SES only switches to production sending with active approval and both suppression lists',async()=>{
  const account={ProductionAccessEnabled:false,SendingEnabled:true,SuppressionAttributes:{SuppressedReasons:['BOUNCE']}}
  const mails=[]
  const v=sesDelivery({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_SES_TESTADRESSEN:'ada@example.org',
    MITTE_SES_MODUS:'automatisch'},()=>({send:async cmd=>cmd.input.Content?mails.push(cmd.input):account}))
  const mail='kai@example.org'
  await v.pruefen()
  await assert.rejects(v.senden(mail,'Hallo','Text'))
  account.ProductionAccessEnabled=true
  await v.pruefen()
  assert.equal(v.erlaubt(mail),false)
  account.SuppressionAttributes.SuppressedReasons.push('COMPLAINT')
  await v.pruefen()
  await v.senden(mail,'Hallo','Text')
  assert.equal(mails[0].Content.Simple.Subject.Data,'Hallo')
  assert.equal(v.erlaubt('kai@example.org,ada@example.org'),false)
  account.SendingEnabled=false
  await v.pruefen()
  assert.equal(v.erlaubt(mail),false)
})

test('Staging labels the invitation and sends the personal calendar file',async()=>{
  const mails=[]
  const v=sesDelivery({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_TESTVERSAND:'aktiv',
    MITTE_SES_TESTADRESSEN:'ada@example.org'},()=>({send:async cmd=>mails.push(cmd.input)}))
  for (const kind of ['REQUEST','CANCEL']) {
    const calendar='BEGIN:VCALENDAR\r\nMETHOD:'+kind+'\r\nEND:VCALENDAR\r\n'
    await v.senden('ada@example.org','Treffen','Termin','<p>Termin</p>',{kalender: calendar})
    const raw=mails.at(-1).Content.Raw.Data
    const mail=await PostalMime.parse(raw)
    assert.match(mail.subject,/^\[MITTE Staging\]/)
    assert.match(raw.toString(),/multipart\/alternative/i)
    assert.equal(mail.to[0].address,'ada@example.org')
    assert.equal(mail.attachments.find(a=>a.mimeType==='application/ics').filename,'mitte.ics')
    const attachment=mail.attachments.find(a=>a.mimeType==='text/calendar')
    assert.equal(attachment.method,kind)
    assert.equal(Buffer.from(attachment.content).toString().trim().replaceAll('\r',''),calendar.trim().replaceAll('\r',''))
  }
})
