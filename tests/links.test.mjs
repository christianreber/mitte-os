import test from 'node:test'
import assert from 'node:assert/strict'
import { workspace } from './workspace.mjs'

const {run,daten: data}=workspace()
const {lesen: read,withLinks,kurz: short}=run('posts')
const references=run('references')

test('Markdown tables keep their alignment without inline styles',()=>{
  const table=read('| A | B | C | D |\n| :-- | :-: | --: | --- |\n| w | x | y | z |')
  assert.doesNotMatch(table,/style=/)
  for (const className of ['links','mittig','rechts']) {
    assert.ok(table.includes('<th class="zelle-'+className+'">'))
    assert.ok(table.includes('<td class="zelle-'+className+'">'))
  }
  assert.ok(table.includes('<td>z</td>'))
})

test('Web addresses with and without a protocol keep their visible text and punctuation',()=>{
  for (const show of [read,withLinks]) {
    const html=show('Siehe staging.mitte.de, „www.beispiel.dev“ oder (http://beispiel.de/weg?a=1&b=2#ziel).')
    assert.match(html,/href="https:\/\/staging\.mitte\.de"[^>]*>staging\.mitte\.de<\/a>,/)
    assert.match(html,/href="https:\/\/www\.beispiel\.dev"[^>]*>www\.beispiel\.dev<\/a>“/)
    assert.ok(html.includes('href="http://beispiel.de/weg?a=1&amp;b=2#ziel"'))
    assert.ok(html.includes('</a>).'))
    assert.equal(html.match(/<a /g).length,3)
  }
})

test('Existing links, email addresses, code and short previews stay intact',()=>{
  const html=read('[mitte.de](https://beispiel.de) und `mitte.de` sowie test@example.org')
  assert.ok(html.includes('<a href="https://beispiel.de">mitte.de</a>'))
  assert.ok(html.includes('<code>mitte.de</code>'))
  assert.ok(html.includes('href="mailto:test@example.org"'))
  assert.equal(html.match(/<a /g).length,2)
  assert.equal(short('Siehe **mitte.de**'),'Siehe mitte.de')
})

test('Plain text fields keep blank lines and format characters. HTML stays text',()=>{
  const content='**Stand**\n\n<em>Text</em> & "Hinweis"\n'
  assert.equal(withLinks(content),'**Stand**\n\n&lt;em&gt;Text&lt;/em&gt; &amp; &quot;Hinweis&quot;\n')
  for (const show of [read,withLinks]) {
    assert.doesNotMatch(show('Version 1.2.3 <b>weiter</b> [Text](javascript:Test)'),/<b>|href=/)
    assert.ok(show('Mehr auf münchen.de').includes('href="https://xn--mnchen-3ya.de"'))
  }
})

test('References show the current name and title after a rename',()=>{
  const project=data.projekte[0]
  const content=`[@Früher](/os/mitglieder/1) zu [@Alter **Titel**](/os/projekt/${project.id})`
  assert.match(read(content),/<a href="\/os\/mitglieder\/1" class="seitenverweis">@Kim Beispiel<\/a>/)
  assert.equal(short(content),'@Kim Beispiel zu '+project.titel)
  run(`projects[0].titel='<b>Neu</b>'`)
  assert.match(read(content),/&lt;b&gt;Neu&lt;\/b&gt;<\/a>/)
  run(`projects[0].titel=${JSON.stringify(project.titel)}`)
})

test('Unknown targets keep their text, own links stay unchanged',()=>{
  assert.equal(short('[@Gelöscht](/os/wissen/fehlt) [@Weg](/os/mitglieder/99)'),'Gelöscht @Weg')
  assert.equal(short('[Mein Text](/os/mitglieder/1) [@Name](https://beispiel.de)'),'Mein Text @Name')
  assert.equal(short('[@Text](/os/constructor/1)'),'@Text')
})

test('A selection results in exactly one link, even with special characters',()=>{
  for (const title of ['A [b] *c* _d_ `e`','C:\\ <x> & ~y~','](/os/x)']) {
    const content=references.asMarkdown({ziel:'wissen/fehlt',titel: title})
    assert.equal(short(content),title)
    assert.equal(read(content).match(/<a /g).length,1)
  }
})

test('The search opens after @, but not in email addresses or finished references',()=>{
  const search=(value,place=value.length)=>references.eingabe({value,selectionStart:place,selectionEnd:place})?.suche
  assert.equal(search('@'),'')
  assert.equal(search('Hallo (@Kim B'),'Kim B')
  assert.equal(search('Zeile\n@Ki'),'Ki')
  for (const content of ['kim@','kim.b@example.org','a+b@ex','[@Kim','https://x.de/@kim','@ Kim','@Kim\nweiter']) {
    assert.equal(search(content),undefined,content)
  }
})

test('Results list members first and then pages with a matching title',()=>{
  const project=data.projekte[0]
  const match=value=>references.treffer(value)
  assert.equal(match('kim')[0].ziel,'mitglieder/1')
  assert.ok(match(project.titel).some(t=>t.ziel==='projekt/'+project.id && t.gruppe==='Seiten'))
  assert.equal(match('gibt es nicht').length,0)
  assert.ok(match('').length<=13)
})
