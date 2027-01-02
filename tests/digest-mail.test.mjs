import test from 'node:test'
import assert from 'node:assert/strict'
import { selection, digestMail, collect } from '../apps/api/digest-mail.mjs'

const names=new Map([[1,'Kim'],[2,'Kai'],[3,'Ida <b>']])
const all=list=>list.reduce((previous,e)=>collect(previous,e),null)
const reply=(nr,author=1,text='Text '+nr,topic='frage/f')=>({art:'antwort',ziel:topic+'?kommentar='+nr,
  kontext:{autor: author,typ:'antwort',objekt:'Diskussion',titel:'Was testen wir?',text}})
const task=(change,author=1)=>({art:'aufgabe',ziel:'aufgabe/a',
  kontext:{autor: author,typ:'aufgabe',objekt:'Aufgabe MIT-07',titel:'Links prüfen',wechsel: change}})
const letter=(collection,personal,allowed=()=>true)=>digestMail('https://mitte.de',selection(collection,names,allowed,personal),names)

test('Multiple replies show the count, names, the latest excerpt and the way to the first new reply',()=>{
  const collection=all([reply(4),reply(5,2),reply(6,3,'Zuletzt <script>')])
  const {titel: title,text,html}=letter(collection)
  assert.equal(title,'3 neue Antworten · Was testen wir?')
  assert.match(text,/von Kim, Kai und Ida <b>/)
  assert.match(text,/schreibt „Zuletzt <script>“/)
  assert.match(text,/frage\/f\?kommentar=4/)
  assert.doesNotMatch(html,/<script>|Ida <b>|undefined/)
})

test('Changes to a task are merged, reverted ones are dropped',()=>{
  const {titel: title,text}=letter(all([
    task([['Status','Offen','In Arbeit'],['Priorität','Normal','Hoch']]),
    task([['Status','In Arbeit','Erledigt'],['Beschreibung aktualisiert']],2),
    task([['Priorität','Hoch','Normal'],['Beschreibung aktualisiert']]),
    {art:'aufgabe',ziel:'aufgabe/a?kommentar=1',kontext:{autor:2,typ:'kommentar',objekt:'Aufgabe MIT-07',titel:'Links prüfen',text:'Fertig'}}
  ]))
  assert.equal(title,'1 neuer Kommentar und 3 Änderungen · MIT-07 Links prüfen')
  assert.match(text,/Status · Offen → Erledigt/)
  assert.equal(text.match(/Beschreibung aktualisiert/g).length,1)
  assert.doesNotMatch(text,/Priorität|In Arbeit/)
  assert.match(text,/aufgabe\/a\?kommentar=1/)
})

test('Read items, unsubscribed items and blocked accounts do not appear',()=>{
  const collection=all([reply(4),reply(5),reply(1,9,'Gesperrt','frage/g'),task([['Status','Offen','Erledigt']])])
  const targets=(personal,allowed=()=>true)=>selection(collection,names,allowed,personal).ereignisse.map(e=>e.ziel)
  assert.deepEqual(targets(),['frage/f?kommentar=4','frage/f?kommentar=5','aufgabe/a'])
  assert.deepEqual(targets({gelesen:{f:4}}),['frage/f?kommentar=5','aufgabe/a'])
  assert.deepEqual(targets({gelesen:{f:5}}),['aufgabe/a'])
  assert.deepEqual(targets({stumm:['f']}),['aufgabe/a'])
  assert.deepEqual(targets({},kind=>kind!=='aufgabe'),['frage/f?kommentar=4','frage/f?kommentar=5'])
  const {titel: title,text}=letter(collection)
  assert.equal(title,'Neues zu 2 Themen')
  assert.doesNotMatch(text,/Gesperrt/)
})

test('In partially read discussions, only the remaining replies count',()=>{
  const completion={art:'antwort',ziel:'frage/f',kontext:{autor:3,typ:'geschlossen',objekt:'Diskussion',titel:'Was testen wir?'}}
  const {titel: title,text}=letter(all([reply(4),reply(5,2),completion]),{gelesen:{f:4}})
  assert.equal(title,'1 neue Antwort und 1 Änderung · Was testen wir?')
  assert.match(text,/von Kai und Ida <b>/)
  assert.match(text,/Kai schreibt „Text 5“/)
  assert.match(text,/frage\/f\?kommentar=5/)
  assert.doesNotMatch(text,/Kim|Text 4|kommentar=4/)
})

test('Very many topics and long posts stay capped',()=>{
  const topics=count=>all(Array.from({length:count},(_,i)=>reply(1,1,'🍏'.repeat(500),'frage/'+i)))
  const {text}=letter(topics(23))
  assert.equal(text.match(/schreibt/g).length,20)
  assert.ok(text.isWellFormed() && text.match(/🍏+…/gu).every(z=>Array.from(z).length<=200))
  assert.match(text,/3 weitere Neuigkeiten findest du/)
  assert.equal(topics(103).ereignisse.length,100)
  assert.match(letter(topics(103)).text,/83 weitere Neuigkeiten findest du/)
})
