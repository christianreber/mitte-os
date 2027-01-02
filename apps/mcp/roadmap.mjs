import { randomUUID, createHash } from 'node:crypto'
import { z } from 'zod'
import { releases, checkReleasePlanning } from '../api/release-planning.mjs'
import { code, find, link } from './presentation.mjs'
import { Notice } from './session.mjs'

const project=z.string().trim().min(1).describe('Projekttitel oder id')
const {version,titel: title,ziel: target,status,datum: date}=releases.element.shape
const route=(v,p)=>v.ursprung+'/os/aufgaben/roadmap/'+encodeURIComponent(p.id)
const state=r=>createHash('sha256').update(JSON.stringify([r.id,r.version,r.titel,r.ziel,r.status,r.datum])).digest('hex').slice(0,16)
const fields={version,titel: title,ziel: target,status,datum:date.describe('Zieltermin als JJJJ-MM-TT, leer zum Entfernen')}

export function schedule(tool,{v,planen: plan}) {
  tool('roadmap',{title:'Roadmap lesen',description:'Zeigt Releases eines Projekts mit Ziel, Termin, Fortschritt und bis zu fünf offenen Aufgaben je Release. Alle Aufgaben über auflisten mit projekt und release abrufen.',
    inputSchema:z.strictObject({projekt:project.default('MITTE OS'),version:version.optional()})},async w=>{
    const {daten: data}=await v.lesen()
    const p=find(data,'projekte',w.projekt)
    const plan=(p.releases??[]).filter(r=>!w.version || r.version===w.version)
      .sort((a,b)=>a.version.localeCompare(b.version,'de',{numeric:true}))
    if (!plan.length && w.version) throw new Notice('Dieses Release gibt es in diesem Projekt nicht.')
    const groups=new Map(plan.map(r=>[r.id,[]])), free=[]
    for (const a of data.aufgaben) {
      if (a.projekt!==p.id || a.status==='abgelehnt') continue
      if (!a.release && !a.fertig) free.push(a)
      else groups.get(a.release)?.push(a)
    }
    const tasks=list=>{
      const isOpen=list.filter(a=>!a.fertig)
      return {offen:isOpen.length,offene_aufgaben:isOpen.slice(0,5).map(a=>({
        code:code(a),titel:a.titel,status:a.status,person:a.person||undefined,link:link(v.ursprung,'aufgaben',a)
      }))}
    }
    return {projekt:p.titel,id:p.id,link:route(v,p),releases:plan.map(r=>{
      const list=groups.get(r.id)
      return {...r,stand:state(r),gesamt:list.length,erledigt:list.filter(a=>a.fertig).length,...tasks(list)}
    }),...!w.version && {ohne_release:tasks(free)}}
  })

  if (!plan) return
  async function save(w) {
    const {ergebnis:{p,r}}=await v.schreiben(everything=>{
      const p=find(everything.daten,'projekte',w.projekt)
      const list=[...(p.releases??[])]
      let r
      if (w.id) {
        const i=list.findIndex(r=>r.id===w.id)
        if (i<0) throw new Notice('Dieses Release gibt es in diesem Projekt nicht.')
        if (state(list[i])!==w.stand) throw new Notice('Das Release hat sich geändert. Bitte lies die Roadmap neu.')
        const {id,stand:before,projekt: project,...values}=w
        if (!Object.keys(values).length) throw new Notice('Gib mindestens eine Änderung an.')
        r={...list[i],...values}
        list[i]=r
      } else {
        const {projekt: project,...values}=w
        r={id:randomUUID(),ziel:'',status:'geplant',datum:'',...values}
        list.push(r)
      }
      const fresh={...p,releases:list}
      const reply=checkReleasePlanning(fresh,p,everything.profil)
      if (reply===403) throw new Notice('Nur Projektleitung und Verwaltung können Releases planen.')
      if (reply===409) throw new Notice('Diese Version gibt es im Projekt bereits. Bitte lies die Roadmap.')
      if (reply!==200) throw new Notice('Prüfe die Angaben. Ein Projekt kann bis zu 100 Releases haben.')
      p.releases=fresh.releases
      return {eintraege:[['projekte',p]],ergebnis:{p,r}}
    })
    return {gespeichert:true,release:{...r,stand:state(r)},link:route(v,p)}
  }
  const annotations={readOnlyHint:false,destructiveHint:false,idempotentHint:false}
  tool('release_erstellen',{title:'Release anlegen',description:'Legt eine Version für alle Mitglieder an. Nur für Projektleitung oder Verwaltung. Standardstatus ist geplant.',
    annotations,inputSchema:z.strictObject({projekt: project,...fields}).partial({ziel:true,status:true,datum:true})},save)
  tool('release_bearbeiten',{title:'Release bearbeiten',description:'Ändert die angegebenen Felder. Zuerst roadmap lesen und id und stand des Releases mitgeben. Aufgaben bleiben zugeordnet. Der Status löst keine Veröffentlichung der Software aus.',
    annotations:{...annotations,destructiveHint:true},inputSchema:z.strictObject(fields).partial().extend({projekt: project,id:z.uuid(),stand:z.string().min(1)})},save)
}
