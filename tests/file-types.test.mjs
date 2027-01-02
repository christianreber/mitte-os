import test from 'node:test'
import assert from 'node:assert/strict'
import { formatMatches, markdownLimit, mediaKind, mediaFormats } from '../apps/api/media.mjs'
import { excerpt } from '../apps/api/mail-content.mjs'
import { workspace } from './workspace.mjs'

test('Browser and server know the same file types and limits',()=>{
  const {run}=workspace()
  const kinds=JSON.parse(run('JSON.stringify(fileTypes.arten)'))
  const inBrowser=Object.entries(kinds).flatMap(([kind,{formate: formats}])=>formats.map(f=>[f,kind])).sort()
  assert.deepEqual(inBrowser,mediaFormats.map(f=>[f,mediaKind(f)]).sort())
  assert.equal(kinds.md.grenze,markdownLimit)
  assert.equal(mediaKind('text/html'),undefined)
  assert.equal(mediaKind('constructor'),undefined)
})

test('Only fully readable text up to 1 MB counts as Markdown',async()=>{
  const matches=content=>formatMatches('text/markdown',Buffer.from(content))
  assert.equal(await matches('# Größe\n\nEin Plan'),true)
  // This beginning would be an image as a file signature.
  assert.equal(await matches('BM steht hier für Bundesministerium.'),true)
  for (const wrong of ['',' \n','Text\0',Buffer.from([0xff,0xfe,0x41,0]),Buffer.alloc(markdownLimit+1,'a')]) assert.equal(await matches(wrong),false)
  assert.equal(await formatMatches('text/html',Buffer.from('<p>Text</p>')),false)
})

test('The email names attached Markdown files',()=>{
  assert.equal(excerpt('Text ![Plan.md](md:1234567890abcdef)').anhang,'1 Markdown-Datei')
})

test('A Markdown file shows neither HTML nor images nor foreign attachments',()=>{
  const {run}=workspace()
  const show=content=>run('posts.readFile('+JSON.stringify(content)+')')
  const html=show('---\ntitle: Plan\n---\n# Titel\n<img src=x onerror=alert(1)>\n![Fremd](https://example.org/a.png) ![Privat](bild:1234567890abcdef) ![B](md:1234567890abcdef) [x](javascript:alert(1))')
  assert.doesNotMatch(html,/<img|<button|data-bild|data-dokument|href="javascript/)
  assert.match(html,/<h1>Titel<\/h1>/)
  assert.match(html,/<pre>.*title: Plan/)
  assert.match(run(`posts.lesen('![Plan.md](md:1234567890abcdef)')`),/data-art="md"/)
  assert.equal(run(`posts.kurz('![Plan.md](md:1234567890abcdef)')`),'Plan.md')
})

test('An old project goal and a logged reason stay visible as plain text',()=>{
  const {run}=workspace()
  const text='[Konzept]: https://example.org/plan'
  const html=run('posts.beschreibung('+JSON.stringify(text)+')')
  assert.match(html,/\[Konzept\]: <a .*href="https:\/\/example.org\/plan"/)
  assert.match(run("posts.beschreibung('**Ergebnis**')"),/<strong>Ergebnis<\/strong>/)
})

test('Attachments with Markdown titles and angle brackets survive draft saving',async()=>{
  const {run}=workspace()
  const load=run(`(async (text,files,environment)=>{
    Object.assign(globalThis,environment)
    const form={isConnected:true,entwurfsbilder:new Set()}
    const reason=await posts.loadDraft(text,files,'',form)
    const images=await Promise.all(posts.imagePackage(JSON.stringify({grund:reason})))
    return {reason,images,html:posts.lesen(reason)}
  })`)
  class FileReader {
    async readAsDataURL(file) {
      this.result='data:'+file.type+';base64,'+Buffer.from(await file.arrayBuffer()).toString('base64')
      this.onload()
    }
  }
  const id='1234567890abcdef',file={id,format:'text/markdown',inhalt:Buffer.from('# Plan').toString('base64')}
  for (const target of ['md:'+id,'md:'+id+' "Titel"','<md:'+id+'>','<md:'+id+'> "Titel"']) {
    const text='![Plan.md]('+target+')'
    const {reason,images,html}=await load(text,[file],{FileReader,atob,Blob,TextDecoder})
    assert.equal(images.length,1)
    assert.equal(images[0].inhalt,file.inhalt)
    assert.notEqual(images[0].id,id)
    assert.equal(reason,text.replace(id,images[0].id))
    assert.ok(html.includes('data-dokument="'+images[0].id+'"'))
  }
})
