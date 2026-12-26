import { randomUUID, createHash } from 'node:crypto'
import { z } from 'zod'
import { releases, releaseplanungPruefen } from '../api/releaseplanung.mjs'
import { code, finden, link } from './darstellung.mjs'
import { Hinweis } from './sitzung.mjs'

const projekt=z.string().trim().min(1).describe('Projekttitel oder id')
const {version,titel,ziel,status,datum}=releases.element.shape
const weg=(v,p)=>v.ursprung+'/os/aufgaben/roadmap/'+encodeURIComponent(p.id)
const stand=r=>createHash('sha256').update(JSON.stringify([r.id,r.version,r.titel,r.ziel,r.status,r.datum])).digest('hex').slice(0,16)
const felder={version,titel,ziel,status,datum:datum.describe('Zieltermin als JJJJ-MM-TT, leer zum Entfernen')}

export function fahrplan(werkzeug,{v,planen}) {
  werkzeug('roadmap',{title:'Roadmap lesen',description:'Zeigt Releases eines Projekts mit Ziel, Termin, Fortschritt und bis zu fünf offenen Aufgaben je Release. Alle Aufgaben über auflisten mit projekt und release abrufen.',
    inputSchema:z.strictObject({projekt:projekt.default('MITTE OS'),version:version.optional()})},async w=>{
    const {daten}=await v.lesen()
    const p=finden(daten,'projekte',w.projekt)
    const plan=(p.releases??[]).filter(r=>!w.version || r.version===w.version)
      .sort((a,b)=>a.version.localeCompare(b.version,'de',{numeric:true}))
    if (!plan.length && w.version) throw new Hinweis('Dieses Release gibt es in diesem Projekt nicht.')
    const gruppen=new Map(plan.map(r=>[r.id,[]])), frei=[]
    for (const a of daten.aufgaben) {
      if (a.projekt!==p.id || a.status==='abgelehnt') continue
      if (!a.release && !a.fertig) frei.push(a)
      else gruppen.get(a.release)?.push(a)
    }
    const aufgaben=liste=>{
      const offen=liste.filter(a=>!a.fertig)
      return {offen:offen.length,offene_aufgaben:offen.slice(0,5).map(a=>({
        code:code(a),titel:a.titel,status:a.status,person:a.person||undefined,link:link(v.ursprung,'aufgaben',a)
      }))}
    }
    return {projekt:p.titel,id:p.id,link:weg(v,p),releases:plan.map(r=>{
      const liste=gruppen.get(r.id)
      return {...r,stand:stand(r),gesamt:liste.length,erledigt:liste.filter(a=>a.fertig).length,...aufgaben(liste)}
    }),...!w.version && {ohne_release:aufgaben(frei)}}
  })

  if (!planen) return
  async function speichern(w) {
    const {ergebnis:{p,r}}=await v.schreiben(alles=>{
      const p=finden(alles.daten,'projekte',w.projekt)
      const liste=[...(p.releases??[])]
      let r
      if (w.id) {
        const i=liste.findIndex(r=>r.id===w.id)
        if (i<0) throw new Hinweis('Dieses Release gibt es in diesem Projekt nicht.')
        if (stand(liste[i])!==w.stand) throw new Hinweis('Das Release hat sich geändert. Bitte lies die Roadmap neu.')
        const {id,stand:vorher,projekt,...werte}=w
        if (!Object.keys(werte).length) throw new Hinweis('Gib mindestens eine Änderung an.')
        r={...liste[i],...werte}
        liste[i]=r
      } else {
        const {projekt,...werte}=w
        r={id:randomUUID(),ziel:'',status:'geplant',datum:'',...werte}
        liste.push(r)
      }
      const neu={...p,releases:liste}
      const antwort=releaseplanungPruefen(neu,p,alles.profil)
      if (antwort===403) throw new Hinweis('Nur Projektleitung und Verwaltung können Releases planen.')
      if (antwort===409) throw new Hinweis('Diese Version gibt es im Projekt bereits. Bitte lies die Roadmap.')
      if (antwort!==200) throw new Hinweis('Prüfe die Angaben. Ein Projekt kann bis zu 100 Releases haben.')
      p.releases=neu.releases
      return {eintraege:[['projekte',p]],ergebnis:{p,r}}
    })
    return {gespeichert:true,release:{...r,stand:stand(r)},link:weg(v,p)}
  }
  const annotations={readOnlyHint:false,destructiveHint:false,idempotentHint:false}
  werkzeug('release_erstellen',{title:'Release anlegen',description:'Legt eine Version für alle Mitglieder an. Nur für Projektleitung oder Verwaltung. Standardstatus ist geplant.',
    annotations,inputSchema:z.strictObject({projekt,...felder}).partial({ziel:true,status:true,datum:true})},speichern)
  werkzeug('release_bearbeiten',{title:'Release bearbeiten',description:'Ändert die angegebenen Felder. Zuerst roadmap lesen und id und stand des Releases mitgeben. Aufgaben bleiben zugeordnet. Der Status löst keine Veröffentlichung der Software aus.',
    annotations:{...annotations,destructiveHint:true},inputSchema:z.strictObject(felder).partial().extend({projekt,id:z.uuid(),stand:z.string().min(1)})},speichern)
}
