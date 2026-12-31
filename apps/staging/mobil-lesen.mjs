import {empfaenger} from '../api/nachrichten.mjs'
import Markdown from '../web/markdown-it/markdown-it.umd.min.js'
import dateiarten from '../web/dateiarten.js'
import lesestand from '../web/lesestand.js'
import loeschungen from '../web/geloescht.js'
import wortsuche from '../web/wortsuche.js'
import {laden} from './daten.mjs'
import {pruefe} from './regeln.mjs'

export function seite(parameter,liste,abbilden=e=>e,kennung=e=>String(e.id)) {
  const limit=parameter.get('limit')??'30'
  const cursor=parameter.get('cursor')
  pruefe(/^(?:[1-9]\d?|100)$/.test(limit))
  const start=cursor===null?0:liste.findIndex(e=>kennung(e)===cursor)+1
  pruefe(cursor===null || start>0)
  const ende=start+Number(limit)
  const eintraege=liste.slice(start,ende).map(abbilden)
  return ende<liste.length?{eintraege,cursor:kennung(liste[ende-1])}:{eintraege}
}

function vorgabe(u) {
  if (!u) return
  const {titel,optionen,mehrfach,ohneNamen,frist}=u
  return {titel,optionen,mehrfach,ohneNamen,frist}
}

function aufgabe({id,nummer,titel,inhalt,person,erstelltVon,projekt,release,prioritaet,status,hilfe,kommentare,umfrage},fassungen) {
  return {id,fassung:fassungen['aufgaben/'+id],nummer,titel,inhalt,person,erstelltVon,projekt,release,prioritaet,status,
    hilfe:hilfe && {kontakt:hilfe.kontakt,faehigkeiten:hilfe.faehigkeiten,aufwand:hilfe.aufwand,einstieg:hilfe.einstieg},
    umfrage:vorgabe(umfrage),kommentare:kommentare.map(({person,inhalt,zeit,geloescht,umfrage})=>
      ({person,inhalt,zeit,geloescht,umfrage:vorgabe(umfrage)}))}
}

const abgeschlossen=s=>!!(s?.abgeschlossen || s?.ergebnis)
const aktiveAufgabe=a=>a.status==='offen' || a.status==='arbeit'
function frage({id,titel,grund,person,zeit,projekt,vorstellung,verlauf,beitraege,umfrage,zustimmung,ablehnung},{profil,fassungen,daten}) {
  const p=profil.persoenlich
  const foto=vorstellung?daten.konten.find(k=>k.name===person)?.foto:undefined
  const abo=!p.stumm?.includes(id) && (p.abos?.includes(id) || person===profil.name || beitraege.some(b=>b.person===profil.name))
  const stimmen=({zustimmung=[],ablehnung=[]})=>({punkte:zustimmung.length-ablehnung.length,
    stimme:zustimmung.includes(profil.name)?1:ablehnung.includes(profil.name)?-1:0})
  return {id,fassung:fassungen['fragen/'+id],titel,inhalt:grund,person,zeit,projekt,vorstellung,
    foto:/^[a-f0-9]{16}$/.test(foto)?foto:undefined,
    gemerkt:!!p.gemerkt?.includes(id),abo,gelesen:p.gelesen?.[id]??0,abgeschlossen:abgeschlossen(verlauf.at(-1)),
    ...stimmen({zustimmung,ablehnung}),beitraege:beitraege.map(({person,inhalt,zeit,antwortAuf,geloescht,...rest})=>
      ({person,inhalt,zeit,antwortAuf,geloescht,...stimmen(rest),umfrage:vorgabe(rest.umfrage)})),
    umfrage:vorgabe(umfrage)}
}

export function termin({id,titel,von,kreis,zeit,zeiten,dauer,version,folge,ort,teilnahmen={},antworten={},abgesagt}) {
  return {id,titel,von,kreis,zeit,zeiten,dauer,version,folge,ort,antworten,abgesagt:!!abgesagt,
    teilnahmen:Object.fromEntries(Object.entries(teilnahmen).map(([k,t])=>[k,{wahl:t.wahl,zeit:t.stand}]))}
}

function ungelesen({profil,daten}) {
  const gespraeche=lesestand.gespraeche(profil,daten.nachrichten,daten.konten.map(k=>k.name))
  return new Set(gespraeche.flatMap(g=>g.neu.map(m=>m.id)))
}

function artikel(d) {
  const {titel,inhalt,person,zeit}=d.fassungen.at(-1)
  return {id:d.id,titel,inhalt,person,zeit}
}

const markdown=Markdown({html:false,breaks:true,linkify:true})
function suchen(parameter,daten) {
  const q=parameter.get('q')
  pruefe(q && q.length<=160)
  const {suche,bewerten}=wortsuche.suchanfrage(q,new Map(),t=>dateiarten.kurz(markdown,t,' '))
  pruefe(suche)
  const liste=[]
  function aufnehmen(art,id,titel,texte,kuerzel) {
    const treffer=bewerten(titel,[titel,...texte],kuerzel)
    if (treffer) liste.push({id:String(id),art,titel,...treffer})
  }
  const inhalte=liste=>loeschungen.vorhandene(liste).map(e=>e.inhalt)
  for (const a of daten.aufgaben) {
    const nr='MIT-'+String(a.nummer).padStart(2,'0')
    aufnehmen('tasks',a.id,a.titel,[nr,a.person,a.inhalt,...inhalte(a.kommentare)],nr)
  }
  for (const f of daten.fragen) {
    const verlauf=f.verlauf.flatMap(s=>[s.ergebnis,s.grund])
    aufnehmen('discussions',f.id,f.titel,[f.grund,f.person,...inhalte(f.beitraege),...verlauf])
  }
  for (const p of daten.projekte) aufnehmen('projects',p.id,p.titel,[p.person,p.ziel])
  for (const t of daten.teams) aufnehmen('teams',t.id,t.name,t.mitglieder)
  for (const k of daten.konten) aufnehmen('members',k.konto,k.name,[k.ort,k.beitrag])
  for (const d of daten.dokumente) {
    const {id,titel,inhalt}=artikel(d)
    aufnehmen('documents',id,titel,[inhalt,...inhalte(d.kommentare)])
  }
  for (const m of daten.nachrichten) aufnehmen('messages',m.id,m.von,[m.inhalt,...empfaenger(m)])
  return seite(parameter,liste.sort(wortsuche.suchrang),t=>({id:t.id,art:t.art,titel:t.titel,inhalt:wortsuche.fundstelle(t,true)}),
    t=>t.art+'/'+t.id)
}

// Dieselbe sichtbare Fassung wie im Arbeitsbereich. Keine Texte aus früheren
// Mailvorschauen und kein zusätzlicher Abruf der Diskussionen für den Posteingang.
function posteingang({profil,daten}) {
  const liste=[]
  const themen=new Map()
  for (const h of profil.hinweise) {
    if (!lesestand.istNeuHinweis(profil,h)) continue
    const thema=lesestand.postThema(h.ziel)
    if (!themen.has(thema)) {
      const [art,id]=thema.split('/')
      let titel,neueAntworten,vorstellung,kommentare
      if (art==='aufgabe') {
        const a=daten.aufgaben.find(a=>a.id===id)
        if (a) {
          titel='MIT-'+String(a.nummer).padStart(2,'0')+' · '+a.titel
          kommentare=a.kommentare
        }
      } else if (art==='frage' || art==='entscheidung') {
        const f=daten.fragen.find(f=>f.id===id)
        if (f && art==='frage') {
          titel=f.titel
          vorstellung=!!f.vorstellung
          kommentare=f.beitraege
          const ab=profil.persoenlich.gelesen?.[id]??0
          neueAntworten=kommentare.filter((b,i)=>i>=ab && !b.geloescht && b.person!==profil.name).length
        } else if (f) titel=f.verlauf.at(-1)?.ergebnis
      }
      themen.set(thema,{titel,neueAntworten,vorstellung,kommentare})
    }
    const {titel,neueAntworten,vorstellung,kommentare}=themen.get(thema)
    if (kommentare?.[lesestand.kommentarNummer(h)-1]?.geloescht) continue
    liste.push({id:String(h.id),art:h.art,ziel:h.ziel,betreff:h.betreff,zeit:h.zeit,titel,neueAntworten,vorstellung})
    if (liste.length===10) break
  }
  return liste
}

async function start(stand,termine) {
  const {daten,profil,fassungen}=stand
  const jetzt=Date.now()
  const plan=termine?await termine.liste(profil.id):[]
  const demnaechst=plan.filter(t=>!t.abgesagt && t.zeit+t.dauer*60000>jetzt).sort((a,b)=>a.zeit-b.zeit)
  const offen=daten.aufgaben.filter(a=>a.person===profil.name && aktiveAufgabe(a))
  const aktiv=daten.fragen.filter(f=>f.umfrage && !abgeschlossen(f.verlauf.at(-1)) && (!f.umfrage.frist || f.umfrage.frist>jetzt))
  return {aufgaben:offen.slice(0,10).map(a=>aufgabe(a,fassungen)),termine:demnaechst.slice(0,1).map(termin),
    abstimmungen:aktiv.slice(0,5).map(f=>frage(f,stand)),ungelesen:ungelesen(stand).size,
    direkte:profil.hinweise.filter(h=>h.art==='direkt' && daten.nachrichten.some(m=>h.ziel==='nachrichten?nachricht='+m.id))
      .map(h=>({id:String(h.id),ziel:h.ziel})),
    hinweise:posteingang(stand)}
}

const bereiche={
  home:['aufgaben','fragen','nachrichten'],tasks:['aufgaben'],discussions:['fragen'],messages:['nachrichten'],
  polls:['fragen'],decisions:['fragen'],projects:['projekte'],teams:['teams'],documents:['dokumente'],members:[],
  search:['aufgaben','fragen','nachrichten','projekte','teams','dokumente']
}

export async function lesenStand({url,live,pool,profil,versand,termine,online},route,id) {
  pruefe(!id || ['tasks','discussions'].includes(route),404)
  const parameter=url.searchParams
  const filter=name=>parameter.get(name)==='1'
  const stand=await laden(pool,profil,null,versand,false,live,{bereiche:bereiche[route],id})
  const {daten,fassungen}=stand
  const {persoenlich}=stand.profil
  if (id) {
    const e=(route==='tasks'?daten.aufgaben:daten.fragen).find(e=>e.id===id)
    pruefe(e,404)
    return route==='tasks'?aufgabe(e,fassungen):frage(e,stand)
  }
  if (route==='tasks') {
    const meine=filter('mine'),hilfe=filter('hilfe')
    const liste=meine || hilfe?daten.aufgaben.filter(a=>aktiveAufgabe(a) &&
      (!meine || a.person===profil.name) && (!hilfe || a.hilfe)):daten.aufgaben
    return seite(parameter,liste,a=>aufgabe(a,fassungen))
  }
  if (route==='search') return suchen(parameter,daten)
  if (route==='members') {
    const aktiv=new Set(online.liste())
    return seite(parameter,daten.konten,({konto,name,ort,beitrag,foto})=>({id:konto,name,ort:ort??'',beitrag:beitrag??'',
      online:aktiv.has(konto),foto:/^[a-f0-9]{16}$/.test(foto)?foto:undefined}))
  }
  if (route==='teams') return seite(parameter,daten.teams,({id,name,mitglieder})=>({id,name,mitglieder}))
  if (route==='projects') return seite(parameter,daten.projekte,({id,titel,ziel,person,releases})=>({id,titel,ziel,person,releases:releases??[]}))
  if (route==='documents') return seite(parameter,daten.dokumente,artikel)
  if (route==='messages') {
    const neu=ungelesen(stand)
    return seite(parameter,daten.nachrichten.reverse(),m=>({id:m.id,fassung:fassungen['nachrichten/'+m.id],
      von:m.von,an:empfaenger(m),inhalt:m.inhalt,zeit:m.zeit,gelesen:!neu.has(m.id),umfrage:vorgabe(m.umfrage)}))
  }

  daten.fragen.sort((a,b)=>b.zeit-a.zeit || a.id.localeCompare(b.id))
  if (route==='home') {
    const inhalt=await start(stand,termine)
    // Auch nach weiteren Nachrichten muss eine ältere Mitteilung noch ihr
    // Ziel öffnen. Die Nummer selbst gibt weder Leserechte noch Text frei.
    if (url.pathname==='/api/v1/me' && parameter.has('hinweis')) {
      const nr=parameter.get('hinweis')
      pruefe(/^[1-9]\d{0,18}$/.test(nr) && BigInt(nr)<=9223372036854775807n)
      const {rows:[h]}=await pool.query(`SELECT id::text,art,ziel FROM mitte.hinweis
        WHERE konto=$1 AND id=$2 AND status<>'gesperrt' AND art NOT IN ('tagesrueckblick','wochenrueckblick')`,
        [profil.id,nr])
      if (h && (h.art!=='direkt' || daten.nachrichten.some(m=>h.ziel==='nachrichten?nachricht='+m.id))) {
        inhalt.pushHinweis=h
      }
    }
    return inhalt
  }
  if (route==='decisions') {
    const liste=daten.fragen.filter(f=>f.verlauf.at(-1)?.ergebnis)
    return seite(parameter,liste,({id,verlauf})=>{
      const {ergebnis,grund,person,zeit}=verlauf.at(-1)
      return {id,titel:ergebnis,inhalt:grund,person,zeit}
    })
  }
  const zustand=parameter.get('abgeschlossen')
  pruefe([null,'0','1'].includes(zustand))
  const vorstellung=parameter.get('vorstellung')
  pruefe(vorstellung===null || (route==='discussions' && parameter.getAll('vorstellung').length===1 && ['0','1'].includes(vorstellung)))
  const liste=daten.fragen.filter(f=>(route!=='polls' || f.umfrage) && (!filter('gemerkt') || persoenlich.gemerkt?.includes(f.id))
    && (vorstellung===null || !!f.vorstellung===(vorstellung==='1'))
    && (zustand===null || abgeschlossen(f.verlauf.at(-1))===(zustand==='1')))
  return seite(parameter,liste,f=>frage(f,stand))
}
