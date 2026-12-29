import {createHash} from 'node:crypto'
import {z} from 'zod'
import chatregeln from '../web/chatregeln.js'

export const chatpfad=/^\/api\/chat(?:\/(reaktion|schreibt))?$/

const nachricht=z.uuid()
const reaktion=z.strictObject({nachricht,zeichen:z.enum(Object.keys(chatregeln.reaktionen)),aktiv:z.boolean()})
const schreiben=z.strictObject({nachricht,aktiv:z.boolean()})

function pruefe(ok,status) {
  if (!ok) throw Object.assign(new Error('Gespräch nicht verfügbar.'),{status})
}

// Hält je offenem Gespräch eine Anfrage zurück, bis sich etwas ändert. Wer gerade schreibt,
// steht nur im Arbeitsspeicher und verfällt von selbst. Reaktionen liegen in der Datenbank.
// Nach spätestens 25 Sekunden wird neu gelesen. So erscheinen auch Änderungen, die über
// den zweiten Dienst an derselben Datenbank eingegangen sind.
export function chat({kreis,lesen,setzen},{wartezeit=25000,schreibfrist=6000}={}) {
  const raeume=new Map(),anfragen=new Map()
  let geschlossen=false
  const schluessel=konten=>[...new Set(konten)].sort((a,b)=>a-b).join(',')

  function raum(konten) {
    const key=schluessel(konten)
    if (!raeume.has(key)) raeume.set(key,{key,stand:0,nutzer:0,wartende:new Set(),schreibende:new Map()})
    return raeume.get(key)
  }
  function aufraeumen(r) {
    if (!r.nutzer && !r.schreibende.size && raeume.get(r.key)===r) raeume.delete(r.key)
  }
  function wecken(r) {
    r.stand++
    for (const fertig of [...r.wartende]) fertig()
  }
  function schreibtNicht(r,konto) {
    if (!r.schreibende.has(konto)) return
    clearTimeout(r.schreibende.get(konto))
    r.schreibende.delete(konto)
    wecken(r)
    aufraeumen(r)
  }
  async function sicht(r,konten,ich) {
    const {verlauf,reaktionen}=await lesen(konten)
    const inhalt={verlauf,reaktionen,schreiben:[...r.schreibende.keys()].filter(k=>k!==ich)}
    return {stand:createHash('sha256').update(JSON.stringify(inhalt)).digest('hex').slice(0,16),...inhalt}
  }
  function warten(r,vorher,dauer,abbruch) {
    if (r.stand!==vorher || abbruch.aborted || geschlossen) return
    return new Promise(resolve=>{
      const fertig=()=>{
        clearTimeout(uhr)
        r.wartende.delete(fertig)
        abbruch.removeEventListener('abort',fertig)
        resolve()
      }
      const uhr=setTimeout(fertig,dauer)
      r.wartende.add(fertig)
      abbruch.addEventListener('abort',fertig,{once:true})
    })
  }

  // Die Zugehörigkeit ergibt sich immer aus der Nachricht in der Datenbank, nie aus der Anfrage.
  async function verfolgen(profil,id,bekannt,abbruch) {
    pruefe(!profil.freigabe,403)
    const konten=await kreis(profil,nachricht.parse(id))
    pruefe((anfragen.get(profil.id)??0)<12,429)
    anfragen.set(profil.id,(anfragen.get(profil.id)??0)+1)
    const r=raum(konten),ende=Date.now()+wartezeit
    r.nutzer++
    try {
      while (true) {
        const vorher=r.stand
        const jetzt=await sicht(r,konten,profil.id)
        const rest=ende-Date.now()
        if (jetzt.stand!==bekannt || rest<=0 || abbruch.aborted || geschlossen) return jetzt
        await warten(r,vorher,rest,abbruch)
      }
    } finally {
      r.nutzer--
      aufraeumen(r)
      const offen=anfragen.get(profil.id)-1
      if (offen) anfragen.set(profil.id,offen)
      else anfragen.delete(profil.id)
    }
  }

  async function reagieren(profil,befehl) {
    pruefe(!profil.freigabe,403)
    const b=reaktion.parse(befehl)
    const konten=await kreis(profil,b.nachricht)
    await setzen(profil,b)
    const r=raum(konten)
    wecken(r)
    try { return await sicht(r,konten,profil.id) } finally { aufraeumen(r) }
  }

  async function schreibt(profil,befehl) {
    pruefe(!profil.freigabe,403)
    const b=schreiben.parse(befehl)
    const r=raum(await kreis(profil,b.nachricht))
    if (!b.aktiv || geschlossen) {
      schreibtNicht(r,profil.id)
      return aufraeumen(r)
    }
    const neu=!r.schreibende.has(profil.id)
    clearTimeout(r.schreibende.get(profil.id))
    r.schreibende.set(profil.id,setTimeout(()=>schreibtNicht(r,profil.id),schreibfrist).unref())
    if (neu) wecken(r)
  }

  // Nach dem Senden oder Lesen erfahren alle Beteiligten sofort davon.
  function geaendert(konten,von) {
    const r=raeume.get(schluessel(konten))
    if (!r) return
    schreibtNicht(r,von)
    wecken(r)
  }
  function stoppen() {
    geschlossen=true
    for (const r of raeume.values()) {
      for (const uhr of r.schreibende.values()) clearTimeout(uhr)
      r.schreibende.clear()
      wecken(r)
    }
  }
  return {verfolgen,reagieren,schreibt,geaendert,stoppen,raeume:()=>raeume.size}
}
