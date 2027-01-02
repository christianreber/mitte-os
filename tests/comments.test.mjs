import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { validate } from '../apps/staging/rules.mjs'
import { localCommentsValid } from '../apps/api/comments.mjs'
import { notifications } from '../apps/api/notifications.mjs'
import { detailed, search, line } from '../apps/mcp/presentation.mjs'
import deletions from '../apps/web/deleted.js'

const members=['Kai','Lea','Kim'].map((name,i)=>({name,konto:i+1}))
const me={name:'Kai',id:1}
const admin={name:'Kim',id:3,verwaltung:true}
const base={teams:[],projekte:[],aufgaben:[],fragen:[],nachrichten:[],dokumente:[],feedback:[],konten:members}
const entry={id:randomUUID(),titel:'Eine Frage',person:'Lea'}
const cases={
  aufgaben:{...entry,nummer:1,erstelltVon:'Lea',inhalt:'Aufgabe',status:'offen',fertig:false,prioritaet:'normal',projekt:''},
  fragen:{...entry,zeit:1,grund:'Frage',projekt:'',entwurf:'',verlauf:[]},
  dokumente:{id:randomUUID(),fassungen:[{...entry,zeit:1,inhalt:'Artikel'}]},
  feedback:{...entry,zeit:1,inhalt:'Feedback',art:'fehler',erledigt:false}
}

test('Quotes only point to earlier posts of the same discussion and are preserved through corrections',()=>{
  const first={person:'Kim',zeit:2,inhalt:'Eine Idee',anzahl:0,zustimmung:[]}
  const old={...cases.fragen,beitraege:[first]}
  const fresh={...first,zeit:3,inhalt:'Gute Idee!',person:'Kai',antwortAuf:1}
  const withParts=post=>({...old,beitraege:[first,post]})
  const local=(before,afterwards)=>localCommentsValid({fragen:[before]},{fragen:[afterwards]},me.name)
  assert.deepEqual(validate('fragen',withParts(fresh),old,base,me),withParts(fresh))
  assert.ok(local(old,withParts(fresh)))
  for (const replyTo of [0,-1,1.5,'1',null,2,3]) {
    const wrong=withParts({...fresh,antwortAuf: replyTo})
    assert.throws(()=>validate('fragen',wrong,old,base,me))
    assert.equal(local(old,wrong),false)
  }
  const without={...fresh,inhalt:'Geändert',bearbeitet:true}
  delete without.antwortAuf
  assert.throws(()=>validate('fragen',withParts(without),withParts(fresh),base,me),{status:403})
  assert.equal(local(withParts(fresh),withParts(without)),false)
})

for (const [area,object] of Object.entries(cases)) {
  const field=area==='fragen'?'beitraege':'kommentare'
  const post={person:'Kai',zeit:2,inhalt:'**Hallo** @Lea! ![Bild](bild:0123456789abcdef)'}
  if (area==='fragen') Object.assign(post,{anzahl:0,zustimmung:['Lea']})
  const old={...object,[field]:[post]}
  const state=e=>({...base,[area]:[e]})
  const correction=(content,values)=>({...object,[field]:[{...post,bearbeitet:true,inhalt: content,...values}]})
  const fresh=correction(post.inhalt+' Noch ein Hinweis.')
  test(area+' · Only your own comments may be corrected afterwards',()=>{
    assert.deepEqual(validate(area,fresh,old,base,me),fresh)
    assert.equal(localCommentsValid(state(old),state(fresh),me.name),true)
    assert.throws(()=>validate(area,fresh,old,base,admin),{status:403})
    assert.equal(localCommentsValid(state(old),state(fresh),admin.name),false)
    for (const route of [correction('   '),correction('Neu',{person:'Kim'}),correction('Neu',{zeit:3}),{...object,[field]:[]}]) {
      assert.throws(()=>validate(area,route,old,base,me),{status:403})
      assert.equal(localCommentsValid(state(old),state(route),me.name),false)
    }
    assert.throws(()=>validate(area,old,fresh,base,me),{status:403})
    if (area==='fragen') {
      assert.throws(()=>validate(area,correction('Neu',{zustimmung:[]}),old,base,me),{status:403})
      assert.throws(()=>validate(area,{...fresh,zeit:3},old,base,me),{status:403})
      const history=[{person:'Lea',zeit:3,abgeschlossen:true}]
      assert.throws(()=>validate(area,{...fresh,verlauf: history},{...old,verlauf: history},base,me),{status:403})
    }
  })
  test(area+' · A correction only notifies newly mentioned people',()=>{
    const notices=e=>notifications(state(old),state(e),me,members)
    assert.deepEqual(notices(fresh),[])
    const message=notices(correction('[@Lea](/os/mitglieder/2) und @Kim, [@Kim](/os/mitglieder/3)'))
    assert.equal(message.length,1)
    assert.equal(message[0].konto,3)
    assert.equal(message[0].art,'erwaehnung')
    assert.match(message[0].ziel,/\?kommentar=1$/)
  })
}

test('Only your own open discussion may be corrected, with a marker',()=>{
  const old={...cases.fragen,person:'Kai',grund:'Hallo @Lea',zustimmung:['Lea'],beitraege:[
    {person:'Kim',zeit:2,inhalt:'Antwort',anzahl:0,zustimmung:[]}]}
  const fresh={...old,titel:'Korrektur',grund:'Hallo @Lea und @Kim',bearbeitet:true}
  const state=f=>({...base,fragen:[f]})
  const check=(before,afterwards,who,allowed)=>{
    const save=()=>validate('fragen',afterwards,before,{...base,projekte:[{id:afterwards.projekt}]},who)
    if (allowed) assert.deepEqual(save(),afterwards)
    else assert.throws(save,{status:403})
    assert.equal(localCommentsValid(state(before),state(afterwards),who.name),allowed)
  }
  check(old,fresh,me,true)
  check(fresh,{...fresh,titel:'Zweite Korrektur'},me,true)
  check(old,fresh,admin,false)
  check(old,{...old,grund:'Ohne Kennzeichnung'},me,false)
  check(old,{...old,bearbeitet:true},me,false)
  for (const extra of [{person:'Lea'},{zeit:5},{zustimmung:[]},{beitraege:[]},{projekt:randomUUID()}]) {
    check(old,{...fresh,...extra},me,false)
  }
  for (const end of [{abgeschlossen:true},{ergebnis:'Beschlossen',grund:'Grund'}]) {
    const history=[{person:'Kai',zeit:3,...end}]
    check({...old,verlauf: history},{...fresh,verlauf: history},me,false)
    check(old,{...fresh,verlauf: history},me,false)
  }
  const reports=notifications(state(old),state(fresh),me,members)
  assert.deepEqual(reports.map(h=>[h.konto,h.art,h.ziel]),[[3,'erwaehnung','frage/'+old.id]])
  const context={ich:me.name,profil:me,daten:state(fresh)}
  for (const read of [line,detailed]) {
    assert.equal(read(context,'https://example.org','diskussionen',old).bearbeitet,undefined)
    assert.equal(read(context,'https://example.org','diskussionen',fresh).bearbeitet,true)
  }
})

test('Subscribed discussions report each new reply once, corrections stay silent',()=>{
  const withSubscriptions=members.map(k=>({...k,abos:[entry.id]}))
  const state=posts=>({...base,fragen:[{...cases.fragen,beitraege: posts}]})
  const reply={person:'Kai',inhalt:'Hallo',zeit:2,anzahl:0,zustimmung:[]}
  const notices=notifications(state([]),state([reply]),me,withSubscriptions)
  assert.deepEqual(notices.map(h=>[h.konto,h.art]),[[2,'antwort'],[3,'antwort']])
  assert.deepEqual(notifications(state([reply]),state([{...reply,inhalt:'Hallo!',bearbeitet:true}]),me,withSubscriptions),[])
})

for (const [area,object] of Object.entries(cases)) {
  const field=area==='fragen'?'beitraege':'kommentare'
  const withVotes=area==='fragen'?{anzahl:0,zustimmung:['Lea'],ablehnung:['Kim']}:{}
  const own={person:'Kai',zeit:2,inhalt:'Hallo @Lea',bearbeitet:true,...withVotes}
  const reply={person:'Lea',zeit:3,inhalt:'Hallo Kai',...area==='fragen'?{anzahl:0,zustimmung:[],antwortAuf:1}:{}}
  const old={...object,[field]:[own,reply]}
  const withParts=list=>({...old,[field]:list})
  const empty=deletions.leeren(own)
  const state=e=>({...base,[area]:[e]})
  const check=(before,afterwards,who,allowed)=>{
    const save=()=>validate(area,structuredClone(afterwards),before,base,who)
    if (allowed) assert.deepEqual(save(),afterwards)
    else assert.throws(save,{status:403})
    assert.equal(localCommentsValid(state(before),state(afterwards),who.name,!!who.verwaltung),allowed)
  }
  test(area+' · Every member deletes their own comments, only admins delete others\'',()=>{
    const fresh=withParts([empty,reply])
    check(old,fresh,me,true)
    check(old,fresh,admin,true)
    check(old,fresh,{name:'Lea',id:2},false)
    check(old,withParts([own,deletions.leeren(reply)]),me,false)
    check(old,withParts([empty,deletions.leeren(reply)]),admin,true)
    // AI apps with web approval get no permission to delete.
    assert.throws(()=>validate(area,structuredClone(fresh),old,base,{...admin,freigabe:'App'}),{status:403})
    // The position stays taken. Neither leftovers nor other people's details are
    // possible.
    check(old,withParts([reply]),admin,false)
    for (const extra of [{person:'Kim'},{zeit:9},{bearbeitet:true},{inhalt:'Von Kim entfernt'}]) {
      check(old,withParts([{...empty,...extra},reply]),admin,false)
    }
    // After that, the comment can neither be restored nor edited or rated.
    check(fresh,old,me,false)
    check(fresh,withParts([{...empty,inhalt:'Doch wieder da',bearbeitet:true},reply]),me,false)
    check(fresh,withParts([empty,reply,empty]),me,false)
    if (area==='fragen') check(fresh,withParts([{...empty,zustimmung:['Kai']},reply]),me,false)
    assert.deepEqual(notifications(state(old),state(fresh),me,members),[])
  })
}

test('After a discussion is closed, only admins can still delete',()=>{
  const post={person:'Kai',zeit:2,inhalt:'Mein Beitrag',anzahl:0,zustimmung:['Lea']}
  for (const end of [{abgeschlossen:true},{ergebnis:'Beschlossen',grund:'Grund'}]) {
    const old={...cases.fragen,beitraege:[post],verlauf:[{person:'Kim',zeit:3,...end}]}
    const fresh={...old,beitraege:[deletions.leeren(post)]}
    const state=f=>({...base,fragen:[f]})
    assert.throws(()=>validate('fragen',structuredClone(fresh),old,base,me),{status:403})
    assert.deepEqual(validate('fragen',structuredClone(fresh),old,base,admin),fresh)
    assert.equal(localCommentsValid(state(old),state(fresh),me.name),false)
    assert.equal(localCommentsValid(state(old),state(fresh),admin.name,true),true)
    // Everything else stays unchanged even for admins.
    for (const extra of [{zeit:9},{zustimmung:['Kim']},{beitraege:[...fresh.beitraege,{...post,person:'Kim',zustimmung:[]}]}]) {
      assert.throws(()=>validate('fragen',structuredClone({...fresh,...extra}),old,base,admin),{status:403})
    }
  }
})

test('Deleted comments do not count for AI apps and cannot be found',()=>{
  const post={person:'Kai',zeit:2,inhalt:'Geheimnis',anzahl:0,zustimmung:[]}
  const f={...cases.fragen,beitraege:[deletions.leeren(post),{...post,inhalt:'Sichtbar'}]}
  const context={ich:me.name,profil:me,daten:{...base,fragen:[f]}}
  assert.equal(line(context,'https://example.org','diskussionen',f).beitraege,1)
  const {beitraege: posts}=detailed(context,'https://example.org','diskussionen',f)
  assert.deepEqual(posts.eintraege[0],{nummer:1,geloescht:true})
  assert.equal(posts.eintraege[1].nummer,2)
  assert.deepEqual(search(context,'https://example.org','gelöscht'),[])
})
