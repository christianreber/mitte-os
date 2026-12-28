import test from 'node:test'
import assert from 'node:assert/strict'
import { formatPasst, markdownGrenze, medienart, medienformate } from '../apps/api/medien.mjs'
import { auszug } from '../apps/api/mailinhalt.mjs'
import { arbeitsbereich } from './arbeitsbereich.mjs'

test('Browser und Server kennen dieselben Dateiarten und Grenzen',()=>{
  const {ausfuehren}=arbeitsbereich()
  const arten=JSON.parse(ausfuehren('JSON.stringify(dateiarten.arten)'))
  const imBrowser=Object.entries(arten).flatMap(([art,{formate}])=>formate.map(f=>[f,art])).sort()
  assert.deepEqual(imBrowser,medienformate.map(f=>[f,medienart(f)]).sort())
  assert.equal(arten.md.grenze,markdownGrenze)
  assert.equal(medienart('text/html'),undefined)
  assert.equal(medienart('constructor'),undefined)
})

test('Als Markdown gilt nur vollständig lesbarer Text bis 1 MB',async()=>{
  const passt=inhalt=>formatPasst('text/markdown',Buffer.from(inhalt))
  assert.equal(await passt('# Größe\n\nEin Plan'),true)
  // Dieser Anfang wäre als Dateikennung ein Bild.
  assert.equal(await passt('BM steht hier für Bundesministerium.'),true)
  for (const falsch of ['',' \n','Text\0',Buffer.from([0xff,0xfe,0x41,0]),Buffer.alloc(markdownGrenze+1,'a')]) assert.equal(await passt(falsch),false)
  assert.equal(await formatPasst('text/html',Buffer.from('<p>Text</p>')),false)
})

test('Die E-Mail nennt angehängte Markdown-Dateien',()=>{
  assert.equal(auszug('Text ![Plan.md](md:1234567890abcdef)').anhang,'1 Markdown-Datei')
})

test('Eine Markdown-Datei zeigt weder HTML noch Bilder oder fremde Anhänge',()=>{
  const {ausfuehren}=arbeitsbereich()
  const zeigen=inhalt=>ausfuehren('beitraege.dateiLesen('+JSON.stringify(inhalt)+')')
  const html=zeigen('---\ntitle: Plan\n---\n# Titel\n<img src=x onerror=alert(1)>\n![Fremd](https://example.org/a.png) ![Privat](bild:1234567890abcdef) ![B](md:1234567890abcdef) [x](javascript:alert(1))')
  assert.doesNotMatch(html,/<img|<button|data-bild|data-dokument|href="javascript/)
  assert.match(html,/<h1>Titel<\/h1>/)
  assert.match(html,/<pre>.*title: Plan/)
  assert.match(ausfuehren(`beitraege.lesen('![Plan.md](md:1234567890abcdef)')`),/data-art="md"/)
  assert.equal(ausfuehren(`beitraege.kurz('![Plan.md](md:1234567890abcdef)')`),'Plan.md')
})
