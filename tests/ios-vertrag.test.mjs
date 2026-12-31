import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync, readdirSync} from 'node:fs'
import test from 'node:test'
import worker from '../apps/staging/weiterleitung.mjs'

const lesen=pfad=>readFileSync(new URL('../'+pfad,import.meta.url),'utf8')
const vertrag=JSON.parse(lesen('dokumentation/api/ios-v1.yaml'))
const id='11111111-2222-4333-8444-555555555555'
test('Der Swift-Client ist aus dem eingecheckten Vertrag reproduzierbar',()=>{
  execFileSync(process.execPath,['apps/ios/werkzeuge/client.mjs','--pruefen'],{cwd:new URL('../',import.meta.url)})
  const kennungen=new Set()
  for (const [weg,methoden] of Object.entries(vertrag.paths)) {
    for (const [methode,operation] of Object.entries(methoden)) {
      assert(!kennungen.has(operation.operationId))
      kennungen.add(operation.operationId)
      assert.equal(!!operation.requestBody,methode!=='get')
      assert.equal(operation.security?.length===0,['/app-config/ios','/auth/token','/auth/revoke'].includes(weg))
      const hat=name=>operation.parameters.some(p=>p.$ref==='#/components/parameters/'+name)
      assert.equal(hat('Build'),!['/app-config/ios','/auth/revoke'].includes(weg))
      assert.equal(hat('Vorgang'),methode!=='get' && /^\/(tasks|messages|discussions)/.test(weg))
      assert(operation.responses.default)
    }
  }
  for (const [ref] of JSON.stringify(vertrag).matchAll(/#\/components\/\w+\/\w+/g)) {
    assert(ref.split('/').slice(1).reduce((o,k)=>o[k],vertrag),ref)
  }
})

test('Alle iPhone-Operationen passieren den lokalen Worker ohne Browser-Cookies',async t=>{
  const aufrufe=[]
  t.mock.method(globalThis,'fetch',async (url,{headers,method})=>{
    aufrufe.push({pfad:new URL(url).pathname,method,headers})
    return new Response(null,{status:204,headers:{'Set-Cookie':'Test=1'}})
  })
  for (const [vorlage,methoden] of Object.entries(vertrag.paths)) {
    const pfad='/api/v1'+vorlage.replace('{id}',vorlage.startsWith('/media/')?'0123456789abcdef':id)
    const url='https://staging.mitte.de'+pfad
    for (const methode of Object.keys(methoden)) {
      const method=methode.toUpperCase()
      const headers={'X-Mitte-Build':'120',Authorization:'Bearer Test','Idempotency-Key':id,
        Cookie:'__Host-mitte-test-sitzung='+'a'.repeat(64),'X-Mitte-Profil':'Test'}
      const antwort=await worker.fetch(new Request(url,{method,headers}))
      assert.equal(antwort.status,204,method+' '+pfad)
      assert.equal(antwort.headers.get('Cache-Control'),'private, no-store')
      assert.equal(antwort.headers.get('Set-Cookie'),null)
      const weiter=aufrufe.pop()
      assert.equal(weiter.pfad,pfad)
      assert.equal(weiter.method,method)
      for (const key of ['Authorization','X-Mitte-Build','Idempotency-Key']) assert.equal(weiter.headers.get(key),headers[key])
      for (const key of ['Cookie','X-Mitte-Profil']) assert.equal(weiter.headers.get(key),null)
    }
    assert.equal((await worker.fetch(new Request(url,{method:'DELETE'}))).status,404)
    assert.equal(aufrufe.length,0)
  }
})

test('Bei geänderten iPhone-Paketen die Exportangabe für TestFlight erneut prüfen',()=>{
  const projekt=lesen('apps/ios/Mitte.xcodeproj/project.pbxproj')
  // LiveKit 2.21.0 bindet WebRTC und LiveKitFFI jeweils mit einer festen Version ein.
  const pakete=[...projekt.matchAll(/isa = (?:XCRemote|XCLocal)SwiftPackageReference;/g)]
  assert.equal(pakete.length,1,'Neue oder entfernte Pakete können die Exportangabe ändern.')
  assert.match(projekt,/repositoryURL = "https:\/\/github\.com\/livekit\/client-sdk-swift\.git";\s*requirement = \{\s*kind = exactVersion;\s*version = "?2\.21\.0"?;/)
})

test('Das iPhone-Archiv nutzt nur mitte.de und enthält keine lokalen Konten oder Demo-Dateien',()=>{
  const projekt=lesen('apps/ios/Mitte.xcodeproj/project.pbxproj')
  assert.equal(projekt.match(/MITTE_NETZ = NEIN;/g)?.length,1)
  assert.equal(projekt.match(/MITTE_NETZ = JA;/g)?.length,1)
  assert.equal(projekt.match(/MITTE_DIENST = "mitte.de";/g)?.length,2)
  assert(!projekt.includes('DEVELOPMENT_TEAM'))
  const dateien=readdirSync(new URL('../apps/ios/Mitte/',import.meta.url),{recursive:true})
  for (const datei of dateien) {
    assert.doesNotMatch(datei,/Testdaten|Testbereich|Teilhabe.imageset|Kim.imageset/)
    if (datei.endsWith('.swift')) assert.doesNotMatch(lesen('apps/ios/Mitte/'+datei),/demoStarten|istDemo|Beispieldaten|Testbereich|iphone-test\./)
  }
  assert.match(lesen('apps/ios/Info.plist'),/UIUserInterfaceStyle<\/key>\s*<string>Light<\/string>/)
})

test('Gipfel mit Schrift ist in Debug und Release das Standardsymbol, die vier übrigen Motive sind wählbar',()=>{
  const projekt=lesen('apps/ios/Mitte.xcodeproj/project.pbxproj')
  const standard='GipfelMitSchrift'
  const alternativen=['Abendrot','Aussicht','Gipfel','Lichtkante']
  const primaer=[...projekt.matchAll(/ASSETCATALOG_COMPILER_APPICON_NAME = (\w+);/g)]
  assert.deepEqual(primaer.map(treffer=>treffer[1]),[standard,standard])
  const auswahl=[...projekt.matchAll(/ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = \(([^)]+)\);/g)]
  assert.equal(auswahl.length,2)
  for(const [,werte] of auswahl) assert.deepEqual(werte.match(/\w+/g).sort(),alternativen)
  for(const name of [standard,...alternativen]) {
    const katalog='apps/ios/Mitte/Medien.xcassets/'+name+'.appiconset/'
    const eintrag=JSON.parse(lesen(katalog+'Contents.json')).images.find(b=>b.size==='1024x1024')
    const bild=readFileSync(new URL('../'+katalog+eintrag.filename,import.meta.url))
    assert.equal(bild.readUInt32BE(16),1024)
    assert.equal(bild.readUInt32BE(20),1024)
    assert.equal(bild[25],2,'RGB ohne Alphakanal')
    const vorschau='apps/ios/Mitte/Medien.xcassets/Symbol'+name+'.imageset/'
    const datei=JSON.parse(lesen(vorschau+'Contents.json')).images.find(b=>b.filename)
    assert.equal(datei.filename,'Symbol'+name+'.png')
    assert(readFileSync(new URL('../'+vorschau+datei.filename,import.meta.url)).length>0)
  }
})
