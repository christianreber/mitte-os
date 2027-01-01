import { resolveLink } from '../apps/expo/src/domain/links.ts'
import { allowEmptyStyle, expoWeb, isDesktopApp, route } from '../apps/staging/expo-web.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const chrome='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

test('The Expo web app stays off until it is switched on',()=>{
  assert.equal(expoWeb({}),null)
  assert.equal(expoWeb({MITTE_WEB:'alt'}),null)
})

test('A missing export stops the start with a clear message',()=>{
  assert.throws(()=>expoWeb({MITTE_WEB:'expo'},join(tmpdir(),'mitte-no-export')),/export:web/)
})

test('Only exported files are delivered',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'mitte-expo-'))
  t.after(()=>rm(folder,{recursive:true}))
  await mkdir(join(folder,'_expo','js'),{recursive:true})
  await writeFile(join(folder,'index.html'),'<div id="root"></div>')
  await writeFile(join(folder,'metadata.json'),'{}')
  await writeFile(join(folder,'_expo','js','[id]-abc.js'),'1')
  const web=expoWeb({MITTE_WEB:'expo'},folder)
  assert.equal(web.file('/os/_expo/js/%5Bid%5D-abc.js').content.toString(),'1')
  assert.equal(web.file('/os/_expo/js/[id]-abc.js').format,'text/javascript; charset=utf-8')
  for (const path of ['/os/_expo/../index.html','/os/_expo/%2e%2e/index.html','/os/_expo/%','/os/index.html','/os/metadata.json','/os/mitte.js']) {
    assert.equal(web.file(path),null,path)
  }
  assert.match(web.document,/root/)
})

const id='04abcde0-1234-41bc-beef-001122334456'
const addresses={
  'projekt/neu':'project/new','projekt/neu?aus=projekte':'project/new?aus=projekte',
  ['projekt/'+id+'/bearbeiten']:'project/'+id+'/edit',
  projekte:'projects',['projekt/'+id]:'project/'+id,['projekt/'+id+'?aus=projekte']:'project/'+id+'?aus=projekte',
  start:'home',konto:'account',abgeschlossen:'closed',aufgaben:'tasks','aufgaben/meine':'tasks/mine','aufgaben/mithelfen':'tasks/help',
  'aufgaben/offen':'tasks/open','aufgaben/alle':'tasks/all','aufgabe/neu':'task/new',['aufgabe/'+id]:'task/'+id,
  fragen:'questions','fragen/vorstellungen':'questions/introductions','frage/neu':'question/new',['frage/'+id]:'question/'+id,
  ['frage/'+id+'?kommentar=2']:'question/'+id+'?comment=2',nachrichten:'messages','nachrichten/neu':'messages/new',
  'nachrichten?nachricht=7':'messages?message=7','nachrichten/mitglied-Kim%20Beispiel':'messages/member-Kim%20Beispiel',
  ['nachrichten/gruppe-'+id]:'messages/group-'+id,'nachrichten/runde-2-3':'messages/circle-2-3',mitglieder:'members','mitglieder/3':'members/3'
}
const decide=(path,agent=chrome,enabled=true)=>{ const url=new URL('/os/'+path,'https://mitte.de'); return route(url.pathname,url.search,agent,enabled) }

test('Previous addresses lead to the English ones, which show the new app',()=>{
  for (const [previous,current] of Object.entries(addresses)) {
    assert.deepEqual(decide(previous),{redirect:'/os/'+current},previous)
    assert.deepEqual(decide(current),{ported:true},current)
    for (const path of [previous,current]) assert.deepEqual(resolveLink('/os/'+path),{kind:'app',path:'/'+current},path)
  }
})

test('Desktop apps and a switched-off Expo app get back to the previous addresses',()=>{
  const desktop=chrome.replace('Chrome/140','Electron/40.0.0 Chrome/140')
  for (const [previous,current] of Object.entries(addresses)) for (const [agent,enabled] of [[desktop,true],[chrome,false]]) {
    assert.deepEqual(decide(current,agent,enabled),{redirect:'/os/'+previous},current)
    assert.deepEqual(decide(previous,agent,enabled),{},previous)
  }
})

test('Pages that are not ported keep the previous interface and address',()=>{
  assert.deepEqual(decide(''),{ported:true})
  assert.deepEqual(decide('',chrome,false),{})
  for (const path of ['termine','termine/'+id,'konferenz/'+id,'aufgaben/roadmap','aufgaben/erstellt/1','fragen/'+id,'konto/sicherheit','konto/profil',
    'mitglieder/bewerbungen','mitglieder/bewerbungen/1','wissen','projekt','projekt/neu/'+id,'projekt/neu?classic=1&aus=projekte',
    'projekt/'+id+'/bearbeiten?classic=1','projekt/'+id+'/arbeit','projekt/'+id+'/fragen','projekt/'+id+'/entscheidungen',
    'projekt/agenten/entwuerfe','projekt/werkstatt/ansicht','projekte/import','teams','abstimmungen','entscheidungen','frage/neu?abstimmung=1',
    'aufgabe','frage/new','question/neu','constructor','start/constructor','mitglieder/x']) {
    assert.deepEqual(decide(path),{},path)
    assert.deepEqual(decide(path,chrome,false),{},path)
    assert.equal(resolveLink('/os/'+path).kind,'web',path)
  }
})

test('iPhone web views without a Safari suffix open the same Expo routes as Safari',()=>{
  const mobile='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
  assert.deepEqual(decide('',mobile),{ported:true})
  assert.deepEqual(decide('projekte',mobile),{redirect:'/os/projects'})
  assert.deepEqual(decide('projects',mobile),{ported:true})
  assert.deepEqual(decide('projects',mobile,false),{redirect:'/os/projekte'})
})

test('Desktop apps keep the interface with their system integration',()=>{
  assert.equal(isDesktopApp(chrome),false)
  assert.equal(isDesktopApp(chrome.replace('Chrome/140','Electron/40.0.0 Chrome/140')),true)
  assert.equal(isDesktopApp('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'),true)
  assert.equal(isDesktopApp('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'),false)
  assert.equal(isDesktopApp('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0'),false)
  assert.equal(isDesktopApp(undefined),false)
})

test('The content security policy only gains the empty style element',()=>{
  const policy=allowEmptyStyle("default-src 'self'; style-src 'self'")
  assert.equal(policy,"default-src 'self'; style-src 'self' 'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='")
  assert.doesNotMatch(policy,/unsafe-inline/)
})
