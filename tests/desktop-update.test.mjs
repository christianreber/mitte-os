import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {workspace} from './workspace.mjs'

function discussion() {
  const {run,oeffnen: openEntry}=workspace()
  run(readFileSync(new URL('../apps/web/storage.js',import.meta.url),'utf8'))
  openEntry('frage/kosten?kommentar=2')
  run(`
    const navigator={userAgent:'Electron/40'}, stored=new Map()
    const sessionStorage={getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)}
    const setTimeout=()=>1, clearTimeout=()=>{}
    let reloads=0, visible='', postTop=-40
    location.reload=()=>reloads++
    history.state={antwort:3}
    history.replaceState=state=>history.state=state
    window.getSelection=()=>({isCollapsed:true})
    document.documentElement={dataset:{oberflaeche:'alt'}}
    document.activeElement=mainPart
    Object.assign(mainPart,{scrollTop:570,matches:()=>false,closest:()=>null,
      getBoundingClientRect:()=>({top:60,bottom:640})})
    document.querySelectorAll=()=>[{dataset:{leseziel:'beitrag-4'},getBoundingClientRect:()=>({top:postTop,bottom:230})}]
    document.querySelector=s=>s==='#speicherhinweis'||s==='#seite .austausch'||(visible&&s.includes(visible))?{}:null
    const fetch=async()=>({ok:true,status:204,headers:{get:()=>'b'.repeat(20)}})
    lastAction=0
  `)
  return run
}

test('Desktop applies the reading place exactly once, also when entering via a comment link',async()=>{
  const check=discussion()
  await check('refresh()')
  assert.equal(check('reloads'),0)
  await check('refresh()')
  assert.equal(check('reloads'),1)
  // After reloading, the same post is further down because of a new row.
  check('mainPart.scrollTop=0; postTop=622; continueReading(switchReadingPlace(false))')
  assert.equal(check('mainPart.scrollTop'),662)
  assert.equal(check('history.state.antwort'),3)
  assert.equal(check('switchReadingPlace(false)'),false)
  await check('refresh()')
  assert.equal(check('reloads'),1)
})

test('Desktop waits for saving and the end of editing',async()=>{
  const check=discussion()
  await check('refresh()')
  for (const reason of ['[data-anruf]','[data-umfrage]',':popover-open','video','dialog[open]']) {
    await check(`visible='${reason}'; refresh()`)
    assert.equal(check('reloads'),0,reason)
  }
  await check("visible=''; isOpen=true; refresh()")
  await check("isOpen=false; notes.set('anderes Thema',{wert:'Entwurf'}); refresh()")
  await check("notes.clear(); document.activeElement={matches:()=>false,closest:()=>null}; refresh()")
  assert.equal(check('reloads'),0)
  await check('document.activeElement=mainPart; refresh()')
  assert.equal(check('reloads'),1)
})

test('Installed desktop apps still find the former names inside the page',()=>{
  const read=name=>readFileSync(new URL('../apps/web/'+name+'.js',import.meta.url),'utf8')
  assert.match(read('system-notices'),/^const systemhinweise = systemNotices, gemeinsam = shared, navigieren = navigate, profil = profile, weg = route$/m)
  assert.match(read('shared'),/\blesestand\b/)
  assert.match(read('system-notices'),/\boeffnen\b/)
})
