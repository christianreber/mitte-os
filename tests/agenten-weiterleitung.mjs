// Die echten Weiterleitungen laufen lokal. Nur erfundene Anmeldungen, kein externer Verkehr.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import staging from '../apps/staging/weiterleitung.mjs'
import { beiAnmeldung, fassung } from '../apps/staging/teilnahme.mjs'
import { pruefdienst } from './pruefumgebung.mjs'
import { boatProbe, fertig } from './boat-probe.mjs'

const datei=resolve(process.env.MITTE_WEBSITE||'quellen/mitte.de/website','worker.mjs')
const {default:website}=await import(pathToFileURL(datei))

for (const testbetrieb of [false,true]) {
  const host=testbetrieb?'https://staging.mitte.de':'https://mitte.de'
  const worker=testbetrieb?staging:website
  test('Persönliche Boat-Freigabe, Aufgabe und Widerruf auf '+host,async t=>{
    const weiterleitung=randomUUID()
    const probe=boatProbe({blockieren:async({pfad},signal)=>{
      if (probe.starts().length===2 && pfad.startsWith('/prompts/')) {
        signal.throwIfAborted()
        await once(signal,'abort')
      }
    }})
    const oauth=[]
    let scope
    const boat={client:'erfunden',geheimnis:'fiktiv',pause:probe.optionen.pause,
      async abrufen(url,optionen) {
        if (!url.startsWith('https://boat.dev/api/boat/oauth2/')) return probe.optionen.abrufen(url,optionen)
        oauth.push(url)
        if (url.endsWith('revoke')) return Response.json({ok:true})
        assert.equal(optionen.body.get('redirect_uri'),host+'/api/agenten/rueckkehr')
        return Response.json({access_token:'pruefung',refresh_token:'beenden',scope,expires_in:3600})
      }}
    const u=await pruefdienst(t,{testbetrieb,weiterleitung,boat})
    const lokal=globalThis.fetch
    t.mock.method(globalThis,'fetch',(ziel,{method,headers,body,redirect})=>{
      const url=new URL(ziel)
      if (headers.has('origin')) headers.set('origin',u.ursprung)
      if (headers.has('cookie')) headers.set('cookie',headers.get('cookie').replaceAll('__Host-',''))
      return lokal(u.ort+url.pathname+url.search,{method,headers,body,redirect,duplex:'half'})
    })
    async function person(name,id) {
      const uid=randomUUID(),mail=name.toLowerCase()+'@example.invalid',passwort=randomUUID()
      u.konten.set(uid,passwort)
      u.faktoren.add(uid)
      await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,$2,$3,$4)',[mail,name,uid,beiAnmeldung({meinungen:fassung})])
      const cookies=new Map()
      async function anfrage(weg,method='GET',daten) {
        const headers={Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')}
        if (method!=='GET') headers.Origin=host
        if (weg.startsWith('/api/')) headers['X-Mitte-Profil']=String(id)
        if (method==='PUT') headers['Content-Type']='application/json'
        const r=await worker.fetch(new Request(host+weg,{method,headers,
          body:daten && (method==='PUT'?JSON.stringify(daten):new URLSearchParams(daten))}),{MITTE_WEITERLEITUNG:weiterleitung})
        for (const keks of r.headers.getSetCookie()) {
          const [k,v]=keks.split(';')[0].split('=')
          cookies.set('__Host-'+k,v)
        }
        assert.match(r.headers.get('cache-control'),/no-store/)
        return r
      }
      assert.equal((await anfrage('/anmelden','POST',{mail,passwort})).status,303)
      assert.equal((await anfrage('/zweiter-faktor','POST',{code:'123456'})).status,303)
      return anfrage
    }
    const kim=await person('Kim',1),lea=await person('Lea',2)
    const zustand=async (wer=kim,zusatz='')=>(await wer('/api/agenten'+zusatz)).json()
    const start=await zustand()
    assert.equal(start.verbunden,false)
    const link=new URL(start.anmeldung)
    assert.equal(link.origin,'https://boat.dev')
    assert.equal(link.searchParams.get('redirect_uri'),host+'/api/agenten/rueckkehr')
    scope=link.searchParams.get('scope')
    const rueckkehr='/api/agenten/rueckkehr?'+new URLSearchParams({code:'einmal',state:link.searchParams.get('state'),iss:'https://boat.dev'})
    assert.match(await (await lea(rueckkehr)).text(),/nicht verbunden/)
    assert.equal(oauth.length,0)
    assert.match(await (await kim(rueckkehr)).text(),/Boat ist verbunden/)
    assert.match(await (await kim(rueckkehr)).text(),/nicht verbunden/)
    assert.equal((await zustand()).verbunden,true)
    assert.equal((await zustand(lea)).verbunden,false)
    const id=randomUUID(),kennung=randomUUID()
    const wert={id,nummer:1,titel:'@mitte Überprüfe die Tastatur',inhalt:'Suche öffnen',erstelltVon:'Kim',kommentare:[],status:'offen',fertig:false,prioritaet:'normal',person:'',projekt:''}
    const auftrag={aufgabe:id,kennung,agent:'pi'}
    const paket={auftrag,aenderungen:[{bereich:'aufgaben',wert,fassung:0}],bilder:[]}
    const r=await kim('/api/stand','PUT',paket)
    assert.equal(r.status,200)
    assert.equal((await r.json()).auftrag.kennung,kennung)
    const ziel='?aufgabe='+id+'&kennung='+kennung
    const a=await fertig(async()=>(await zustand(kim,ziel)).auftraege[0])
    assert.equal(a.stand,'pruefen')
    assert.equal(a.patch,probe.patch)
    assert.equal((await kim('/api/stand','PUT',paket)).status,409)
    assert.equal(probe.starts().length,1)
    assert.deepEqual((await zustand(lea,ziel)).auftraege,[])
    const zweite=randomUUID(),lauf=randomUUID()
    const neu={...wert,id:zweite,titel:'@mitte Zweite Aufgabe'}
    const arbeiten=await kim('/api/stand','PUT',{auftrag:{...auftrag,aufgabe:zweite,kennung:lauf},
      aenderungen:[{bereich:'aufgaben',wert:neu,fassung:0}],bilder:[]})
    assert.equal(arbeiten.status,200)
    const zweitesZiel='?aufgabe='+zweite+'&kennung='+lauf
    await fertig(async()=>{
      const s=(await zustand(kim,zweitesZiel)).auftraege[0]
      if (s?.stand==='arbeitet') return {aktiv:false}
    })
    const abbruch='/api/agenten/abbrechen?kennung='+lauf
    assert.equal((await lea(abbruch,'POST')).status,404)
    assert.equal((await kim(abbruch,'POST')).status,200)
    const ende=await fertig(async()=>(await zustand(kim,zweitesZiel)).auftraege[0])
    assert.equal(ende.stand,'abgebrochen')
    assert.equal(ende.loeschung,'geloescht')
    assert.equal((await kim('/api/agenten/trennen','POST')).status,200)
    assert.equal((await zustand()).verbunden,false)
    assert.equal(oauth.length,2)
    assert.ok(oauth.at(-1).endsWith('/revoke'))
    assert.deepEqual(probe.fehlerliste,[])
  })
}
