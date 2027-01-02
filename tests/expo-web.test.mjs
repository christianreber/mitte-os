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
  await writeFile(join(folder,'index.html'),'<body><div id="root"></div></body>')
  await writeFile(join(folder,'metadata.json'),'{}')
  await writeFile(join(folder,'_expo','js','[id]-abc.js'),'1')
  const web=expoWeb({MITTE_WEB:'expo'},folder)
  assert.equal(web.file('/os/_expo/js/%5Bid%5D-abc.js').content.toString(),'1')
  assert.equal(web.file('/os/_expo/js/[id]-abc.js').format,'text/javascript; charset=utf-8')
  for (const path of ['/os/_expo/../index.html','/os/_expo/%2e%2e/index.html','/os/_expo/%','/os/index.html','/os/metadata.json','/os/mitte.js']) {
    assert.equal(web.file(path),null,path)
  }
  assert.match(web.document,/root/)
  assert.match(web.document,/<svg id="workspace-icons" width="0" height="0" aria-hidden="true"/)
  assert.ok(web.document.indexOf('workspace-icon-code')<web.document.indexOf('id="root"'))
  assert.match(web.document,/<symbol id="workspace-icon-code"/)
})

const id='04abcde0-1234-41bc-beef-001122334456'
const addresses={
  posteingang:'inbox','posteingang/ungelesen':'inbox/unread',suche:'search',
  'konto/profil':'account/profile','konto/sicherheit':'account/security','konto/benachrichtigungen':'account/notifications',
  'konto/verwaltung':'account/admin','konto/mitglieder':'account/members','konto/pruefen/2':'account/review/2','konto/freigabe/2':'account/approval/2',
  'mitglieder/einladen':'members/invite','mitglieder/bewerbungen':'applications','mitglieder/bewerbungen/neu':'applications/new',
  'mitglieder/bewerbungen/1':'applications/1',termine:'events','termine/archiv':'events/archive',['termine/'+id]:'events/'+id,
  teams:'team','teams/neu':'team/new',['teams/'+id]:'team/'+id,['teams/'+id+'/bearbeiten']:'team/'+id+'/edit',
  'aufgaben/arbeit':'tasks/in-progress','aufgaben/fertig':'tasks/done','aufgaben/abgelehnt':'tasks/rejected',
  'aufgaben/erstellt/1':'tasks/created/1','aufgaben/roadmap':'tasks/roadmap',['aufgaben/roadmap/'+id]:'tasks/roadmap/'+id,
  ['aufgabe/neu/'+id]:'task/new/'+id,['aufgabe/neu/aus-'+id]:'task/new/from-'+id,
  ['aufgabe/'+id+'/bearbeiten']:'task/'+id+'/edit',
  ['projekt/neu/'+id]:'project/new/'+id,['projekt/'+id+'/arbeit']:'project/'+id+'/tasks',
  ['projekt/'+id+'/fragen']:'project/'+id+'/questions',['projekt/'+id+'/entscheidungen']:'project/'+id+'/decisions',
  ['fragen/'+id]:'questions/'+id,'fragen/allgemein':'questions/general','fragen/erstellt/1':'questions/created/1',
  ['abgeschlossen/'+id]:'closed/'+id,gespeichert:'saved','gespeichert/allgemein':'saved/general',
  'frage/neu/vorstellungen':'question/new/introductions',['frage/neu/'+id]:'question/new/'+id,
  ['frage/'+id+'/bearbeiten']:'question/'+id+'/edit',['frage/1/'+id]:'question/1/'+id,
  abstimmungen:'polls','abstimmungen/beendet':'polls/ended','frage/neu?abstimmung=1&aus=abstimmungen':'question/new?poll=1&aus=abstimmungen',
  entscheidungen:'decisions',['entscheidungen/'+id]:'decisions/'+id,['entscheidung/'+id]:'decision/'+id,['beschluss/'+id]:'resolution/'+id,
  wissen:'library','wissen/neu':'library/new','wissen/4':'library/4','wissen/4/kommentare':'library/4/comments',
  'wissen/4/bearbeiten':'library/4/edit','wissen/4/historie':'library/4/history','wissen/4/v1':'library/4/v1',
  feedback:'support','feedback/neu':'support/new','feedback/1':'support/1','feedback/erledigt':'support/closed',
  neuigkeiten:'updates',info:'about',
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
  assert.deepEqual(decide('messages',desktop+' MitteExpo/1'),{ported:true})
  assert.deepEqual(decide('messages',desktop+' MitteExpo/10'),{redirect:'/os/nachrichten'})
  assert.deepEqual(decide('messages',desktop+' MitteExpo/1',false),{redirect:'/os/nachrichten'})
  for (const [previous,current] of Object.entries(addresses)) for (const [agent,enabled] of [[desktop,true],[chrome,false]]) {
    assert.deepEqual(decide(current,agent,enabled),{redirect:'/os/'+previous},current)
    assert.deepEqual(decide(previous,agent,enabled),{},previous)
  }
})

test('Pages that are not ported keep the previous interface and address',()=>{
  assert.deepEqual(decide(''),{ported:true})
  assert.deepEqual(decide('',chrome,false),{})
  for (const path of ['konferenz/'+id,'verbindungen','verbinden/'+id,'download/mac','konto/sicherheit?classic=1',
    'info?classic=1','projekt/neu?classic=1&aus=projekte','projekt/'+id+'/bearbeiten?classic=1',
    'projekt/agenten/entwuerfe','projekt/werkstatt/ansicht','projekte/import','entwurf/1/2','architektur']) {
    assert.deepEqual(decide(path),{},path)
    assert.deepEqual(decide(path,chrome,false),{},path)
    assert.equal(resolveLink('/os/'+path).kind,'web',path)
  }
})

test('Unrecognized workspace links reach Expo Router without changing clients or redirecting',()=>{
  assert.deepEqual(route('/gibtesnicht'),{})
  for (const path of ['gibtesnicht','gibtesnicht?weiter=1','projekt','mitglieder/bewerbungen/invalid',
    'aufgabe','frage/new','question/neu','constructor','start/constructor','mitglieder/x']) {
    assert.deepEqual(decide(path),{ported:true},path)
    assert.deepEqual(decide(path,chrome,false),{},path)
    assert.deepEqual(decide(path,'Electron/40'),{},path)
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

test('Old shortcuts reach the canonical screen and the fallback still recognizes classic pages',()=>{
  for (const [path,target] of Object.entries({roadmap:'tasks/roadmap','konto/ort':'account/profile',agenten:'tasks','aufgaben/frei':'tasks'})) {
    assert.deepEqual(decide(path),{redirect:'/os/'+target})
    assert.deepEqual(decide(path,chrome,false),{})
    assert.deepEqual(resolveLink('/os/'+path),{kind:'app',path:'/'+target})
  }
})

test('After using a classic tool on Dev, a normal link returns control to the browser',async()=>{
  const {runInNewContext}=await import('node:vm')
  const {readFile}=await import('node:fs/promises')
  const source=await readFile(new URL('../apps/web/navigation.js',import.meta.url),'utf8')
  function open(hostname,userAgent) {
    const link={pathname:'/os/projekte',search:'',dataset:{},hasAttribute:()=>false}
    let prevented=false,rendered=false
    const app={
      location:{hostname,pathname:'/os/konto/sicherheit',search:'?classic=1',hash:''},
      history:{pushState(){}},window:{addEventListener(){}},navigator:{userAgent},
      page:'konto',changePage(){ rendered=true }
    }
    runInNewContext(source,app)
    app.internalLink({button:0,target:{closest:()=>link},preventDefault(){ prevented=true }})
    return {prevented,rendered}
  }
  assert.deepEqual(open('dev.mitte.de',chrome),{prevented:false,rendered:false})
  for (const [hostname,agent] of [['mitte.de',chrome],['staging.mitte.de',chrome],['dev.mitte.de','Electron/40'],['dev.mitte.de','AppleWebKit/605.1.15']]) {
    assert.deepEqual(open(hostname,agent),{prevented:true,rendered:true})
  }
})
