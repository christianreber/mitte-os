import test from 'node:test'
import assert from 'node:assert/strict'
import {isAppPath,mobileConfiguration} from '../apps/staging/mobile.mjs'
import {iosTest} from './iphone.mjs'

test('TestFlight and live production accept only valid versions and their own Apple target',()=>{
  const live='https://mitte.de',test='https://isoliert.example.org'
  const ios=iosTest(),beta={...ios,updateUrl:'https://testflight.apple.com/join/TestTest'}
  assert.deepEqual(mobileConfiguration(ios,live),ios)
  assert.deepEqual(mobileConfiguration(beta,test),beta)
  for (const wrong of [{minimumBuild:0},{minimumBuild:3},{latestBuild:'3'},{latestBuild:3.1},{latestVersion:'1.x'},
    {updateUrl:'https://apps.apple.com.example.org/app/id123'},{updateUrl:'https://apps.apple.com@app.example.org/app/id123'},
    {updateUrl:'http://apps.apple.com/app/id123'},{kanal:'beta'},beta]) {
    assert.throws(()=>mobileConfiguration({...ios,...wrong},live))
  }
  assert.throws(()=>mobileConfiguration(ios,test))
  for (const place of ['https://staging.mitte.de','https://staging.mitte.de:443','https://mitte.de@beispiel.org',
    'https://staging.mitte.de/pfad','http://isoliert.example.org']) {
    assert.throws(()=>mobileConfiguration(beta,place))
  }
})

test('The API exception for devices affects neither web requests nor browser approval and the return path',()=>{
  for (const path of ['/api/v1/auth/token','/api/v1/tasks','/api/v1/app-config/ios']) assert.ok(isAppPath(path))
  for (const path of ['/api/stand','/mcp','/api/v1/auth/authorize','/api/v1/auth/callback','/os/iphone/abc']) {
    assert.equal(isAppPath(path),false)
  }
})
