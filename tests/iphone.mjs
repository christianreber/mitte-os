import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'

// Like the iOS system sign-in, but exclusively against the test server on your own machine.
export const iosTest=()=>({minimumBuild:1,latestBuild:2,latestVersion:'1.0.1',updateUrl:'https://apps.apple.com/de/app/id12345678'})
export const client_id='mitte-ios'
export const checkValue=()=>randomBytes(32).toString('base64url')
export const proof=value=>createHash('sha256').update(value).digest('base64url')
export const target='https://mitte.de/api/v1/auth/callback'
export function request(place,path,body,method,headers={}) {
  assert.match(place,/^http:\/\/127\.0\.0\.1:\d+$/)
  return fetch(place+path,{method:method??(body===undefined?'GET':'POST'),redirect:'manual',
    headers:{'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)})
}

export function start(code_verifier,state,build=1,more={}) {
  return '/api/v1/auth/authorize?'+new URLSearchParams({client_id,redirect_uri:target,response_type:'code',
    code_challenge_method:'S256',code_challenge:proof(code_verifier),state,build,...more})
}
export async function approval({browser},{mail,passwort: password,build=1}) {
  const b=browser(), code_verifier=checkValue(),state=checkValue()
  const step=await b(start(code_verifier,state,build))
  assert.equal(step.status,303)
  const login=new URL(step.headers.get('location'),target)
  assert.equal(login.pathname,'/anmelden')
  assert.equal((await b(login.pathname+login.search)).status,200)
  const next=login.searchParams.get('weiter')
  assert.match(next,/^\/os\/iphone\/[\w-]{43}$/)
  assert.equal((await b('/anmelden',{mail,passwort: password,weiter: next})).status,303)
  const factor=await (await b('/zweiter-faktor')).text()
  const iphone=factor.match(/name="iphone" value="([a-f0-9]{64})"/)?.[1]
  assert.ok(iphone)
  const approval=await b('/zweiter-faktor',{code:'123456',iphone})
  assert.equal(approval.status,303)
  const jumpBack=new URL(approval.headers.get('location'),target)
  const parameter=jumpBack.searchParams
  assert.equal(jumpBack.origin+jumpBack.pathname,target)
  assert.equal(parameter.get('state'),state)
  assert.equal(parameter.get('iss'),new URL(target).origin)
  assert.equal(parameter.has('error'),false)
  return {b,token:{client_id,grant_type:'authorization_code',
    code_verifier,code:parameter.get('code'),redirect_uri:target}}
}
export async function iphone(u,options) {
  const {token,b}=await approval(u,options)
  const header={'X-Mitte-Build':String(options.build??1)}
  const r=await request(u.ort,'/api/v1/auth/token',token,'POST',header)
  assert.equal(r.status,200)
  const data=await r.json()
  const call=(path,body,method,further={})=>request(u.ort,path,body,method,
    {...header,Authorization:'Bearer '+data.access_token,...further})
  return {...data,aufruf: call,b}
}
