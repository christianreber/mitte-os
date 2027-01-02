import test from 'node:test'
import assert from 'node:assert/strict'
import { notifications } from '../apps/api/notifications.mjs'
import { excerpt } from '../apps/api/mail-content.mjs'
import { noticeMail } from '../apps/api/notice-mail.mjs'
import { recapMail } from '../apps/api/recap-mail.mjs'
import { sesDelivery } from '../apps/api/delivery.mjs'

const base='https://mitte.de'
const me={id:1,name:'Kim',verwaltung:true}
const all=['Kim','Kai','Ida','Lea','Jan'].map((name,i)=>({name,konto:i+1}))
const project={id:'p',titel:'MITTE & OS',person:'Jan',team:'t',phase:4}
const task={id:'a',nummer:7,titel:'Links prüfen',status:'offen',prioritaet:'normal',person:'Kai',
  projekt:'p',erstelltVon:'Lea',kommentare:[],inhalt:'Einstieg'}
const state={nachrichten:[],fragen:[],projekte:[project],teams:[{id:'t',name:'Produkt',mitglieder:['Ida','Kai','Jan']}],
  aufgaben:[task],dokumente:[],feedback:[]}
const events=change=>notifications(state,{...state,...change},me,all)
function mail(h) {
  return noticeMail(base,{...h,zeit:new Date(0),empfaenger:all[h.konto-1].name},{...h.kontext,name:me.name})
}

test('The same comment shows the same text and the matching action to everyone involved',()=>{
  const comment={person:me.name,inhalt:'**Bitte** prüfen, @Kai. <script>Test</script> & mehr.'}
  const notices=events({aufgaben:[{...task,kommentare:[comment]}]})
  assert.equal(notices.length,4)
  assert.deepEqual(notices.map(h=>h.art).sort(),['antwort','erwaehnung','projekt','projekt'])
  for (const h of notices) {
    const {html,titel: title,text}=mail(h)
    assert.match(html,/href="https:\/\/mitte.de\/os\/projekt\/p"/)
    assert.match(html,/href="https:\/\/mitte.de\/os\/aufgabe\/a\?kommentar=1"/)
    assert.match(html,/MITTE &amp; OS/)
    assert.match(html,/&lt;script&gt;/)
    assert.doesNotMatch(html,/<script>|\*\*|undefined/)
    assert.match(text,/Bitte prüfen, @Kai/)
    assert.match(title,/Links prüfen/)
    if (h.konto===2) {
      assert.match(html,/>@Kai<\/strong>/)
      assert.match(html,/Zur Erwähnung/)
    } else assert.match(html,/Zum Kommentar/)
  }
})

test('Status, priority and project lead show the previous and new value',()=>{
  const [a]=events({aufgaben:[{...task,status:'arbeit',prioritaet:'hoch'}]})
  const letter=mail(a)
  assert.match(letter.text,/Status · Offen → In Arbeit/)
  assert.match(letter.text,/Priorität · Normal → Hoch/)
  assert.match(letter.titel,/MIT-07 · In Arbeit/)
  const [p]=events({projekte:[{...project,person:'Ida',phase:0}]})
  assert.match(mail(p).text,/Projektleitung · Jan → Ida/)
  assert.match(mail(p).text,/Status · Geplant → In Arbeit/)
})

test('A new discussion, a decision and the reason are understandable without a project',()=>{
  const question={id:'f',titel:'Wie starten wir?',grund:'Was testen wir?',person:'Kim',projekt:'',beitraege:[],verlauf:[]}
  const [fresh]=events({fragen:[question]})
  assert.match(mail(fresh).text,/Was testen wir\?/)
  assert.doesNotMatch(mail(fresh).html,/\/os\/projekt\//)
  const resolved={...question,verlauf:[{ergebnis:'Erst mobil testen',grund:'Viele nutzen ein Smartphone.'}]}
  const [h]=notifications({...state,fragen:[question]},{...state,fragen:[resolved]},me,all)
  const {text,html}=mail(h)
  assert.match(text,/Erst mobil testen/)
  assert.match(text,/Viele nutzen ein Smartphone/)
  assert.match(html,/\/os\/entscheidung\/f/)
})

test('Previews keep late mentions, strip Markdown and only point to attachments',()=>{
  const content='[Anleitung](https://example.org) **testen** ![Bild](bild:1234567812345678) ![Film](video:1234567812345679) ![Vertraulich.pdf](pdf:1234567812345680)'
  assert.deepEqual(excerpt(content),{text:'Anleitung testen',anhang:'1 Bild · 1 Video · 1 PDF'})
  assert.equal(excerpt('[@Ida](/os/mitglieder/2) siehe [@Handbuch \\[neu\\]](/os/wissen/d)').text,'@Ida siehe Handbuch [neu]')
  const long=excerpt('🍏'.repeat(910)+' @Ida bitte prüfen '+' Ende'.repeat(200),'Ida')
  assert.ok(Array.from(long.text).length<=500)
  assert.match(long.text,/@Ida bitte prüfen/)
  assert.ok(long.text.isWellFormed())
  assert.equal(excerpt('a'.repeat(500)).text.length,500)
})

const imageReferences=html=>Array.from(html.matchAll(/src="cid:([^"]+)"/g),match=>match[1])

test('Replies in the same discussion use separate IDs for profile photo and wordmark per email',async()=>{
  const mails=[]
  const v=sesDelivery({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_SES_TESTADRESSEN:'ida@example.org'},
    ()=>({send:async cmd=>mails.push(cmd.input)}))
  const identifiers=new Set()
  for (const name of ['Kai','Lea']) {
    const photo=Buffer.from('Foto von '+name)
    const letter=noticeMail(base,{art:'antwort',zeit:new Date(0),ziel:'frage/test'},
      {typ:'antwort',objekt:'Diskussion',titel:'Beispiel',name,foto: photo,text:'Verweis im Text bleibt cid:profil@mitte.de'})
    await v.senden('ida@example.org',letter.titel,letter.text,letter.html,{hinweis:true,foto: photo})
    const {Body,Attachments}=mails.at(-1).Content.Simple
    const [logo,image]=Attachments
    assert.equal(Attachments.length,2)
    assert.equal(logo.ContentType,'image/png')
    assert.equal(image.ContentDisposition,'INLINE')
    assert.deepEqual(image.RawContent,photo)
    assert.ok(Body.Html.Data.includes('Verweis im Text bleibt cid:profil@mitte.de'))
    assert.deepEqual(imageReferences(Body.Html.Data),[logo.ContentId,image.ContentId])
    for (const attachment of Attachments) identifiers.add(attachment.ContentId)
  }
  assert.equal(identifiers.size,4)
  assert.deepEqual(mails[0].ReplyToAddresses,['nicht-antworten@mitte.de'])
  await v.senden('ida@example.org','Einladung','Beispiel')
  assert.equal(mails.at(-1).Content.Simple.Attachments,undefined)
  assert.notDeepEqual(mails[0].ReplyToAddresses,mails.at(-1).ReplyToAddresses)
})

test('The weekly letter assigns multiple profile pictures to the right names',async()=>{
  const mails=[]
  const v=sesDelivery({MITTE_SES_ID:'test',MITTE_SES_SCHLUESSEL:'test',MITTE_SES_TESTADRESSEN:'ida@example.org'},
    ()=>({send:async cmd=>mails.push(cmd.input)}))
  const links=['Kai','Kim'].map((title,i)=>({konto:i+1,titel: title,ziel:'frage/'+i,foto:Buffer.from(title)}))
  const letter=recapMail(base,true,'Ida',[{rubrik:'Vorstellungen',vorgestellt:2,gesamt:3,links}])
  await v.senden('ida@example.org',letter.titel,letter.text,letter.html,{hinweis:true,fotos:letter.fotos})
  const {Body,Attachments}=mails[0].Content.Simple
  const images=Attachments.filter(b=>b.ContentType==='image/jpeg')
  assert.deepEqual(images.map(b=>b.RawContent),links.map(l=>l.foto))
  assert.notEqual(images[0].ContentId,images[1].ContentId)
  assert.deepEqual(imageReferences(Body.Html.Data),Attachments.map(b=>b.ContentId))
  assert.ok(images.every(b=>b.ContentDisposition==='INLINE'))
  assert.deepEqual(mails[0].Destination,{ToAddresses:['ida@example.org']})
})
