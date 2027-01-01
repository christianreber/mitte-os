import { setTimeout as warten } from 'node:timers/promises'
import { medienPruefen } from '../apps/api/agentenmedien.mjs'
import { vorbereiten, einrichten, einspielen, fortsetzen, zugaengePruefen } from '../apps/api/boat.mjs'
import { aufnehmen, tor, vorschauStarten } from '../apps/api/boat-vorschau.mjs'

// Die Antworten sind erfunden. Der Test hat keinen Zugriff auf ein Boat-Konto.
export function boatProbe({umgebung,blockieren,fehler,loeschung='completed',antwort='Die Suche lässt sich jetzt mit der Tastatur öffnen. Der Test ist erfolgreich.'}={}) {
  const aufrufe=[],fehlerliste=[]
  const id='bx_23456789',promptId='abf8a280-066b-46c2-9fb5-83daecfc2eee',conversationId='gespraech-123'
  const operation={id:'bdop_'+'1'.repeat(32),status:loeschung,targetId:id}
  const patch='diff --git a/suche.js b/suche.js\n--- a/suche.js\n+++ b/suche.js\n@@ -1 +1 @@\n-const offen=false\n+const offen=true\n'
  const abrufen=async(ziel,{method,headers,body,signal})=>{
    const url=new URL(ziel),pfad=url.pathname.replace('/api/v1','').replace('/sandboxes/'+id,'')
    const daten=body && JSON.parse(body)
    const anfrage={method,pfad,url,daten,headers}
    aufrufe.push(anfrage)
    if (url.origin!=='https://boat.dev' || headers.Authorization!=='Bearer pruefung') fehlerliste.push('Unbekannter Empfänger')
    const sonderfall=await fehler?.(anfrage)
    if (sonderfall) return sonderfall
    if (blockieren) await blockieren(anfrage,signal)
    const ok=werte=>Response.json({ok:true,...werte})
    if (pfad==='/limits') return ok({canStart:true,nextStartDollars:0,subscriptionRemainingSeconds:10000,
      features:['networkControls','aiProxy'].map(key=>({key,available:true}))})
    if (pfad==='/environments') return ok({environments:[{name:'mitte',latestVersionNumber:2,safeForThirdParties:true,proxyAiCredentials:true,
      effective:{passSecrets:false,passGithub:false,passSandboxCredentials:false},...umgebung}]})
    if (pfad==='/sandboxes' && method==='POST') return ok({sandbox:{id,state:'provisioning'}})
    if (!pfad && method==='GET') return ok({sandbox:{id,state:'idle',environment:'mitte',environmentVersion:2}})
    if (pfad==='/commands' && method==='POST') {
      const stdout=[vorbereiten,fortsetzen('f'.repeat(40))].includes(daten.command)?'f'.repeat(40)+'\n':[einrichten,einspielen,medienPruefen,zugaengePruefen,vorschauStarten('f'.repeat(40))].includes(daten.command)?'':
        daten.command===aufnehmen?JSON.stringify({start:'/os/aufgaben/roadmap',vorher:'unvollstaendig',nachher:'vollstaendig'}):patch
      return ok({exitCode:0,success:true,timedOut:false,stdout})
    }
    if (pfad==='/network') return ok({network:{mode:'deny',inbound:'boat-only',status:'enforced',apiBound:true}})
    if (pfad==='/host') return ok({url:`https://box-probe-${tor}.on.boat.dev?_token=geheimer-link&_generation=1`,isProtected:true})
    if (pfad==='/prompt') return ok({promptId,conversationId,provider:daten.provider})
    if (pfad==='/prompts/'+promptId) return ok({promptRun:{status:'finished',done:true,promptId,sandboxId:id}})
    if (pfad==='/events') return ok({events:[
      {type:'response',taskId:'prompt_456',data:{content:'Fremdes Ergebnis'}},
      {type:'response',taskId:promptId,data:{content:'Noch unvollständig',is_streaming:true}},
      {type:'response',taskId:promptId,conversationId,data:{content:antwort,tools:[]}}
    ]})
    if (!pfad && method==='DELETE') return ok({operation})
    if (pfad==='/deletion-operations/'+operation.id) return ok({operation:{...operation,status:'completed'}})
    fehlerliste.push(pfad)
    throw new Error('Unbekannter Boat-Pfad')
  }
  return {optionen:{abrufen,pause:async()=>{},lokal:{konto:1,token:'pruefung'}},aufrufe,fehlerliste,patch,antwort,
    starts:()=>aufrufe.filter(a=>a.pfad==='/sandboxes'),aufgaben:()=>aufrufe.filter(a=>a.pfad==='/prompt').map(a=>a.daten)}
}

export async function fertig(lesen) {
  for (let i=0;i<80;i++) {
    const a=await lesen()
    if (a && !a.aktiv) return a
    await warten(20)
  }
  throw new Error('Der Testauftrag ist nicht fertig geworden.')
}
