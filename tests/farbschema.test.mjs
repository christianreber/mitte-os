import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createContext,runInContext} from 'node:vm'

const quelle=readFileSync(new URL('../apps/web/farbschema.js',import.meta.url),'utf8')

function browser({gespeichert,systemDunkel=false,gesperrt=false}={}) {
  const speicher=new Map(gespeichert===undefined?[]:[['mitte-farbschema',gespeichert]])
  const ereignisse={}
  const system={matches:systemDunkel,addEventListener:(_art,fn)=>{system.melden=fn}}
  const kopf={setAttribute:(_name,wert)=>{kopf.farbe=wert}}
  const dataset={}
  const zugriff=fn=>(...werte)=>{ if (gesperrt) throw new Error('gesperrt'); return fn(...werte) }
  const kontext=createContext({
    matchMedia:()=>system,
    addEventListener:(art,fn)=>{ereignisse[art]=fn},
    localStorage:{getItem:zugriff(k=>speicher.get(k)??null),setItem:zugriff((k,w)=>speicher.set(k,w))},
    document:{documentElement:{dataset},querySelector:s=>s.startsWith('meta')?kopf:null}
  })
  runInContext(quelle,kontext)
  return {dataset,kopf,system,speicher,ereignisse,waehlen:wert=>runInContext('farbschema',kontext).waehlen(wert),
    html:()=>runInContext('farbschema.auswahlHtml()',kontext)}
}

test('Ohne eigene Auswahl bleibt die Oberfläche hell, auch bei dunklem System',()=>{
  for (const gespeichert of [undefined,'','unbekannt','toString']) {
    const b=browser({gespeichert,systemDunkel:true})
    assert.equal(b.dataset.farbschema,'hell')
    assert.equal(b.dataset.farbwahl,'hell')
    assert.equal(b.kopf.farbe,'#faf7ef')
  }
})

test('Die Auswahl wirkt sofort und bleibt gespeichert',()=>{
  const b=browser()
  assert.equal(b.waehlen('dunkel'),true)
  assert.equal(b.dataset.farbschema,'dunkel')
  assert.equal(b.kopf.farbe,'#1b1a17')
  assert.equal(b.speicher.get('mitte-farbschema'),'dunkel')
  assert.match(b.html(),/value="dunkel" selected/)
  assert.equal(browser({gespeichert:'dunkel'}).dataset.farbschema,'dunkel')
})

test('„Wie das System“ folgt dem Gerät, eine feste Auswahl nicht',()=>{
  const b=browser({gespeichert:'system'})
  assert.equal(b.dataset.farbschema,'hell')
  b.system.matches=true
  b.system.melden()
  assert.equal(b.dataset.farbschema,'dunkel')
  assert.equal(b.dataset.farbwahl,'system')
  b.waehlen('hell')
  b.system.melden()
  assert.equal(b.dataset.farbschema,'hell')
})

test('Andere Tabs und zurückgeholte Seiten übernehmen die Auswahl',()=>{
  const b=browser()
  b.speicher.set('mitte-farbschema','dunkel')
  b.ereignisse.storage({key:'anderer'})
  assert.equal(b.dataset.farbschema,'hell')
  b.ereignisse.storage({key:'mitte-farbschema'})
  assert.equal(b.dataset.farbschema,'dunkel')
  b.speicher.clear()
  b.ereignisse.pageshow({persisted:false})
  assert.equal(b.dataset.farbschema,'dunkel')
  b.ereignisse.pageshow({persisted:true})
  assert.equal(b.dataset.farbschema,'hell')
})

test('Ein gesperrter Browserspeicher verhindert die Auswahl nicht und wird gemeldet',()=>{
  const b=browser({gesperrt:true})
  assert.equal(b.dataset.farbschema,'hell')
  assert.equal(b.waehlen('dunkel'),false)
  assert.equal(b.dataset.farbschema,'dunkel')
})

test('Jede Seite setzt die Farben vor dem ersten Zeichnen',()=>{
  for (const datei of ['web/index.html','web/konferenz.html','staging/zugang.mjs','api/app-download.mjs','api/website.mjs']) {
    const inhalt=readFileSync(new URL('../apps/'+datei,import.meta.url),'utf8')
    const skript=inhalt.indexOf('<script src="/os/farbschema.js"></script>')
    const stil=inhalt.indexOf('<link rel="stylesheet" href="/os/farbschema.css">')
    assert.ok(skript>0 && stil>skript,datei)
  }
})
