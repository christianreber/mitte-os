import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server'
import { mcpDienst } from '../mcp/dienst.mjs'
import { Hinweis } from '../mcp/sitzung.mjs'
import { umfrageOrt } from '../api/umfragen.mjs'
import { Auftragsfehler } from '../api/agenten.mjs'
import { sitzungPruefen, umfrageErgebnis, laden, speichern, persoenlichSpeichern, bildLesen } from './daten.mjs'
import { morgenueberblick } from './rueckblick.mjs'
import { pruefe } from './regeln.mjs'

// Nur ausdrücklich freigegebene Werkzeuge. Neue lokale Funktionen, Dateipfade,
// Einladungen und die Kontoverwaltung werden niemals automatisch veröffentlicht.
const lesenErlaubt=['roadmap','ueberblick','auflisten','lesen','suchen','medium_lesen','bibliothek_suchen',
  'quelle_vorschlagen','aufrufe_lesen','automationen','morgenueberblick']
const schreibenErlaubt=['aufgabe_erstellen','aufgabe_bearbeiten','projekt_erstellen','projekt_bearbeiten',
  'diskussion_starten','beitrag_schreiben','stimme_setzen','diskussion_verfolgen','diskussion_umschalten',
  'artikel_erstellen','artikel_bearbeiten','kommentieren','beitrag_korrigieren','team_erstellen','team_bearbeiten',
  'feedback_erstellen','feedback_abschliessen']

function arbeitsbereich({pool,profil,bewerbung,versand,speicher,senden,ursprung,agenten}) {
  const schreiben=profil.rechte.includes('mitte.schreiben')
  const auftraege=schreiben && profil.rechte.includes('mitte.agenten')
  const privat=profil.rechte.includes('mitte.nachrichten')
  const umfragen=profil.rechte.includes('mitte.umfragen')
  const releases=profil.rechte.includes('mitte.releases')
  const erlaubt=new Set(lesenErlaubt)
  const bewerbungen=bewerbung && profil.verwaltung && profil.rechte.includes('mitte.bewerbungen')
    ? (id,daten)=>bewerbung.mcp(profil,id,daten) : null
  if (bewerbungen) {
    erlaubt.add('bewerbungen_auflisten')
    erlaubt.add('bewerbung_lesen')
    if (schreiben) erlaubt.add('bewerbung_vorbereiten')
  }
  if (umfragen) {
    erlaubt.add('umfragen_auflisten')
    erlaubt.add('umfrage_lesen')
  }
  if (schreiben) {
    for (const name of schreibenErlaubt) erlaubt.add(name)
    if (releases) for (const name of ['release_erstellen','release_bearbeiten']) erlaubt.add(name)
    if (privat) for (const name of ['nachricht_senden','nachrichten_gelesen']) erlaubt.add(name)
  }
  async function stand() {
    const alles=await laden(pool,profil,null,versand)
    if (!privat) {
      alles.daten.nachrichten=[]
      alles.profil.hinweise=alles.profil.hinweise.filter(h=>h.art!=='direkt')
    }
    return {...alles,ich:profil.name}
  }
  const v={
    ursprung,lesen:stand,vergessen(){},
    async holen(pfad,{method='GET',body}={}) {
      if (auftraege && method==='GET' && pfad.startsWith('/api/agenten?')) {
        const p=new URL(pfad,ursprung).searchParams
        await sitzungPruefen(pool,profil,true)
        return Response.json({auftraege:await agenten.lesen(profil,p.get('aufgabe'),p.get('kennung'))})
      }
      const ort=umfragen && method==='GET' && umfrageOrt(pfad)
      if (ort) return Response.json(await umfrageErgebnis(pool,profil,ort.id,undefined,ort.bereich,ort.nr))
      if (pfad==='/api/morgen' && method==='GET') return Response.json(await morgenueberblick(pool))
      if (method==='GET' && /^\/api\/bilder\/[a-f0-9]{16}$/.test(pfad)) {
        const bild=await bildLesen(pool,profil,pfad.split('/').at(-1),speicher,privat)
        return new Response(bild.inhalt,{headers:{'Content-Type':bild.format}})
      }
      if (schreiben && pfad==='/api/persoenlich' && method==='PUT') {
        const befehl=JSON.parse(body)
        pruefe(['abos','gemerkt'].includes(befehl.art) || (privat && befehl.art==='gruppe'),403)
        return Response.json(await persoenlichSpeichern(pool,profil,befehl))
      }
      throw new Hinweis('Dafür fehlt die Freigabe.')
    },
    async schreiben(aendern,bilder=[]) {
      pruefe(schreiben && !bilder.length,403)
      const alles=await stand()
      const {eintraege,ergebnis,auftrag}=aendern(alles)
      pruefe(!auftrag || auftraege,403)
      const aenderungen=eintraege.map(([bereich,wert])=>{
        pruefe(privat || bereich!=='nachrichten',403)
        if (!alles.daten[bereich].includes(wert)) alles.daten[bereich].push(wert)
        return {bereich,wert,fassung:alles.fassungen[bereich+'/'+wert.id]||0}
      })
      try {
        const r=aenderungen.length?await speichern(pool,profil,{aenderungen,bilder:[],auftrag},speicher,versand,undefined,agenten):{}
        if (aenderungen.length) void senden?.()
        return {...alles,ergebnis,nummern:r.nummern||{},auftrag:r.auftrag}
      } catch (fehler) {
        if (fehler instanceof Auftragsfehler) throw new Hinweis(fehler.message)
        throw fehler
      }
    }
  }
  return {v,bewerbungen,auftraege,nurLesen:!schreiben,erlaubt,privat,umfragen,releases,privateUmfragen:privat}
}

export async function mcpAnfrage(req,res,body,kontext) {
  const headers=new Headers()
  for (const name of ['accept','content-type','mcp-protocol-version','mcp-method','mcp-name']) {
    if (req.headers[name]) headers.set(name,req.headers[name])
  }
  const anfrage=new Request(kontext.ursprung+'/mcp',{method:'POST',headers,body})
  // Pro Aufruf ein eigener Server ohne globale Benutzer- oder Sitzungsdaten.
  const server=mcpDienst(arbeitsbereich(kontext))()
  const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
  try {
    await server.connect(transport)
    const result=await transport.handleRequest(anfrage)
    res.writeHead(result.status,Object.fromEntries(result.headers))
    res.end(Buffer.from(await result.arrayBuffer()))
  } finally { await server.close() }
}
