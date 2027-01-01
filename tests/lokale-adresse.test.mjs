import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { lokalerDienst } from '../apps/api/dienst.mjs'

test('localhost führt zur geprüften Adresse. Fremde Hosts, Daten und Schreibzugriffe bleiben gesperrt.',async t=>{
  const dienst=lokalerDienst(':memory:')
  t.after(()=>new Promise(fertig=>dienst.close(fertig)))
  dienst.listen(0,'127.0.0.1')
  await once(dienst,'listening')
  const {port}=dienst.address()
  const anfragen=async(host,path,method='GET',headers={})=>{
    const a=request({host:'127.0.0.1',port,path,method,headers:{host,...headers}}).end()
    const [r]=await once(a,'response')
    r.resume()
    await once(r,'end')
    return [r.statusCode,r.headers.location]
  }
  const lokal='localhost:'+port,ziel='http://127.0.0.1:'+port
  assert.deepEqual(await anfragen(lokal,'/os/aufgabe/a1?x=1'),[303,ziel+'/os/aufgabe/a1?x=1'])
  assert.deepEqual(await anfragen(lokal,'//fremd.example/'),[303,ziel+'//fremd.example/'])
  assert.deepEqual(await anfragen(lokal,'/api/stand'),[403,undefined])
  assert.deepEqual(await anfragen(lokal,'/anmelden','POST',{origin:'http://'+lokal}),[403,undefined])
  assert.deepEqual(await anfragen(lokal,'/os/','GET',{origin:'http://fremd.example'}),[403,undefined])
  assert.deepEqual(await anfragen('fremd.example:'+port,'/os/'),[403,undefined])
  assert.deepEqual(await anfragen('localhost:1','/os/'),[403,undefined])
})
