import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server'
import { mcpService } from '../mcp/service.mjs'
import { Notice } from '../mcp/session.mjs'
import { pollPlace } from '../api/polls.mjs'
import { pollResult, load, save, savePersonal, readImage } from './data.mjs'
import { morningOverview } from './recap.mjs'
import { assertThat } from './rules.mjs'

// Only explicitly approved tools. New local functions, file paths, invitations,
// and account management are never published automatically.
const readAllowed=['roadmap','ueberblick','auflisten','lesen','suchen','medium_lesen','bibliothek_suchen',
  'quelle_vorschlagen','aufrufe_lesen','automationen','morgenueberblick']
const writeAllowed=['aufgabe_erstellen','aufgabe_bearbeiten','projekt_erstellen','projekt_bearbeiten',
  'diskussion_starten','beitrag_schreiben','stimme_setzen','diskussion_verfolgen','diskussion_umschalten',
  'artikel_erstellen','artikel_bearbeiten','kommentieren','beitrag_korrigieren','team_erstellen','team_bearbeiten',
  'feedback_erstellen','feedback_abschliessen']

function workspace({pool,profil: profile,bewerbung: application,versand: delivery,speicher: storage,senden: send,ursprung: origin}) {
  const write=profile.rechte.includes('mitte.schreiben')
  const isPrivate=profile.rechte.includes('mitte.nachrichten')
  const polls=profile.rechte.includes('mitte.umfragen')
  const releases=profile.rechte.includes('mitte.releases')
  const allowed=new Set(readAllowed)
  const applications=application && profile.verwaltung && profile.rechte.includes('mitte.bewerbungen')
    ? (id,data)=>application.mcp(profile,id,data) : null
  if (applications) {
    allowed.add('bewerbungen_auflisten')
    allowed.add('bewerbung_lesen')
    if (write) allowed.add('bewerbung_vorbereiten')
  }
  if (polls) {
    allowed.add('umfragen_auflisten')
    allowed.add('umfrage_lesen')
  }
  if (write) {
    for (const name of writeAllowed) allowed.add(name)
    if (releases) for (const name of ['release_erstellen','release_bearbeiten']) allowed.add(name)
    if (isPrivate) for (const name of ['nachricht_senden','nachrichten_gelesen']) allowed.add(name)
  }
  async function state() {
    const everything=await load(pool,profile,null,delivery)
    if (!isPrivate) {
      everything.daten.nachrichten=[]
      everything.profil.hinweise=everything.profil.hinweise.filter(h=>h.art!=='direkt')
    }
    return {...everything,ich:profile.name}
  }
  const v={
    ursprung: origin,lesen:state,forget(){},
    async holen(path,{method='GET',body}={}) {
      const place=polls && method==='GET' && pollPlace(path)
      if (place) return Response.json(await pollResult(pool,profile,place.id,undefined,place.bereich,place.nr))
      if (path==='/api/morgen' && method==='GET') return Response.json(await morningOverview(pool))
      if (method==='GET' && /^\/api\/bilder\/[a-f0-9]{16}$/.test(path)) {
        const image=await readImage(pool,profile,path.split('/').at(-1),storage,isPrivate)
        return new Response(image.inhalt,{headers:{'Content-Type':image.format}})
      }
      if (write && path==='/api/persoenlich' && method==='PUT') {
        const command=JSON.parse(body)
        assertThat(['abos','gemerkt'].includes(command.art) || (isPrivate && command.art==='gruppe'),403)
        return Response.json(await savePersonal(pool,profile,command))
      }
      throw new Notice('Dafür fehlt die Freigabe.')
    },
    async schreiben(change,images=[]) {
      assertThat(write && !images.length,403)
      const everything=await state()
      const {eintraege: entries,ergebnis: result}=change(everything)
      const changes=entries.map(([area,value])=>{
        assertThat(isPrivate || area!=='nachrichten',403)
        if (!everything.daten[area].includes(value)) everything.daten[area].push(value)
        return {bereich: area,wert: value,fassung:everything.fassungen[area+'/'+value.id]||0}
      })
      const {nummern: numbers}=changes.length?await save(pool,profile,{aenderungen: changes,bilder:[]},storage,delivery):{}
      if (changes.length) void send?.()
      return {...everything,ergebnis: result,nummern:numbers||{}}
    }
  }
  return {v,bewerbungen: applications,nurLesen:!write,erlaubt: allowed,privat: isPrivate,umfragen: polls,releases,privateUmfragen:isPrivate}
}

export async function mcpRequest(req,res,body,context) {
  const headers=new Headers()
  for (const name of ['accept','content-type','mcp-protocol-version','mcp-method','mcp-name']) {
    if (req.headers[name]) headers.set(name,req.headers[name])
  }
  const request=new Request(context.ursprung+'/mcp',{method:'POST',headers,body})
  // A separate server per call without global user or session data.
  const server=mcpService(workspace(context))()
  const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
  try {
    await server.connect(transport)
    const result=await transport.handleRequest(request)
    res.writeHead(result.status,Object.fromEntries(result.headers))
    res.end(Buffer.from(await result.arrayBuffer()))
  } finally { await server.close() }
}
