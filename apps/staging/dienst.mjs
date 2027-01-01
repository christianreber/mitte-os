import { agentendienst, Auftragsfehler } from '../api/agenten.mjs'
import { auftragsablage } from './agenten.mjs'
import { readFile } from 'node:fs/promises'
import { fassung, wortlaut, teilnahmeAendern } from './teilnahme.mjs'
import { meldungBearbeiten, meldungenLesen, pruefdatei } from './meldungen.mjs'
import { terminverwaltung } from './termine.mjs'
import { aufnahmen } from './aufnahme.mjs'
import { kalenderpost, kalenderweg, terminpost } from './terminpost.mjs'
import { kalender, terminVorschau } from '../api/termine.mjs'
import { anrufe, anrufpfad } from '../api/anrufe.mjs'
import { konferenzKopf, raumseite, einlass, wartebereich } from '../api/konferenz.mjs'
import { besucher, protokoll } from './anfrageschutz.mjs'
import { appDownloads } from '../api/app-download.mjs'
import { mcpZugang, maschinenwege } from './mcp-zugang.mjs'
import { mcpAnfrage } from './mcp.mjs'
import { istAppPfad, mobilRouter } from './mobil.mjs'
import { morgenueberblick } from './rueckblick.mjs'
import { einladung } from '../api/einladung.mjs'
import { oeffentlicheUpdates } from '../web/neuerungen.js'
import { beitragsbilder } from './beitragsbilder.mjs'
import { sicherheitskopf, mailvorschau, videoseite } from '../api/sicherheitskopf.mjs'
import { profilAenderung, profilFormular } from '../api/profil.mjs'
import { anwesenheit } from '../api/anwesenheit.mjs'
import { medienart, mediumSenden } from '../api/medien.mjs'
import { Prueffehler } from './virenpruefung.mjs'
import { createServer } from 'node:http'
import { ZodError } from 'zod'
import { dateiLesen, integrieren, stagingseite } from '../api/website.mjs'
import { umfrageOrt } from '../api/umfragen.mjs'
import { sitzungPruefen, umfrageErgebnis, abgleichErstellen, anrufVermerken, bildLesen, laden, persoenlichSpeichern, profilSpeichern, speichern, vorschauSpeichern } from './daten.mjs'
import { bewerbungspost } from './bewerbungspost.mjs'
import { bewerbungsseite } from './bewerbungsseite.mjs'
import { bewerbungen } from './bewerbungen.mjs'
import { postausgang } from './postausgang.mjs'
import { pruefe } from './regeln.mjs'
import { seite, zugang } from './zugang.mjs'
import { kontoloeschung } from './kontoloeschung.mjs'
import { eigenerLink } from './einladungslink.mjs'
import { abmeldepfad, passkeypfad, sitzungsdauer } from '../api/sitzung.mjs'
import { oberflaeche, oberflaechenVersion, statischeDatei } from './dateien.mjs'

async function lesen(req,grenze) {
  const stuecke=[]
  let groesse=0
  for await (const teil of req) {
    groesse+=teil.length
    pruefe(groesse<=grenze,413)
    stuecke.push(teil)
  }
  return Buffer.concat(stuecke).toString('utf8')
}

// Ältere Clients können noch ein Feld für eine einzelne Aktion schicken.
// Es hat keinen Einfluss auf die persönliche Zugangsentscheidung.
function alteAuswahlEntfernen(daten) {
  if (daten?.ohneMeinung===true) delete daten.ohneMeinung
}
const eigeneWege=new Set(['/api/teilnahme','/api/sitzungen','/api/sicherheit','/api/passkeys'])
const unterseiten=new Set(['/bibliothek','/updates','/datenschutz','/impressum','/teilnahme','/statistik'])
const meldungen={
  400:'Bitte überprüfe deine Angaben.',401:'Die Anmeldung oder der Code ist ungültig oder abgelaufen.',
  403:'Der Zugriff wurde verweigert.',404:'Die Seite wurde nicht gefunden.',
  405:'Diese Anfrage wird hier nicht unterstützt.',
  409:'Der Name oder die Adresse ist schon vergeben. Bitte prüfe deine Angaben.',
  412:'Bitte prüfe deine Auswahl zu politischen Meinungen direkt in MITTE OS.',
  413:'Der Inhalt ist zu groß.',415:'Dieses Bildformat wird nicht unterstützt.',422:'Diese Adresse ist für den Versandtest nicht freigegeben.',
  423:'Bitte beende zuerst deine laufende Aufnahme und warte, bis sie verarbeitet ist.',
  428:'Bitte bestätige das Löschen der Aufnahmen, die nur du löschen kannst.',
  429:'Zu viele Versuche. Bitte warte zehn Minuten.'
}

// Beide Dienste teilen sich die Daten. Eine ältere Hauptseite kennt gesperrte Medien noch nicht.
export async function meldeschutzBereit(abruf=fetch) {
  try {
    const r=await abruf('https://mitte.de/gesundheit',{
      method:'HEAD',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3000)
    })
    return r.status===200 && r.headers.get('X-Mitte-Meldeschutz')==='aktiv'
  } catch { return false }
}

export function dienst({pool,weiterleitung,postschluessel,terminschluessel,anbieter,speicher,versand,anschrift,ursprung,links=ursprung,testbetrieb=false,testversand=false,video,lokaleVorschau=false,liveTermine=false,aufnahme,
  ios,boat,passkeys={ursprung,domain:new URL(ursprung).hostname}}) {
  // Gemeinsame Hinweise verschickt nur der Hauptdienst. Termine haben einen eigenen Ausgang.
  const vorschau=lokaleVorschau && !testbetrieb && /^http:\/\/127\.0\.0\.1:\d+$/.test(ursprung)
  const lokalpost=vorschau && testversand && typeof versand?.testpost==='function'
  const testpost=testbetrieb && testversand || lokalpost
  if (testbetrieb && !testpost) versand={erlaubt:()=>false}
  const live=liveTermine && !testbetrieb && !vorschau && passkeys.ursprung==='https://mitte.de'
  const termine=testbetrieb || vorschau || live?terminverwaltung(pool,live):null
  const terminSenden=testpost || live?terminpost(pool,versand,passkeys.ursprung,terminschluessel):null
  const testaufnahme=video?.testprojekt && aufnahme?.dienst && aufnahme.speicher
  const videozugang=vorschau && (video?.lokal || testaufnahme)?video:(testbetrieb || live) && video && !video.lokal
    ?{...video,raumPraefix:live?'':'staging-'}:null
  // Alte Eintrittskarten ohne Bestätigung gelten nur in Räumen ohne Aufnahmefunktion.
  const konferenz=videozugang && aufnahme?.dienst && aufnahme.speicher
    ?{...videozugang,raumPraefix:(videozugang.raumPraefix??'')+'aufnahme-'}:videozugang
  const empfang=termine && wartebereich(konferenz,termine.raum)
  const aufzeichnung=aufnahmen({pool,zugang:konferenz,termine,live,...aufnahme})
  const direkt=anrufe(konferenz,async nr=>(await pool.query(
    'SELECT name FROM mitte.konto WHERE id=$1 AND aktiv AND uid IS NOT NULL',[nr])).rows[0],undefined,(von,an,zeit)=>anrufVermerken(pool,von,an,zeit))
  const konto=zugang(pool,anbieter,versand,links,speicher,testbetrieb,passkeys)
  const agenten=agentendienst(auftragsablage(pool,testbetrieb),boat)
  const mcpRoute=mcpZugang({pool,konto,testbetrieb,ursprung:passkeys.ursprung})
  const {loeschen}=kontoloeschung(pool,anbieter,speicher)
  const online=anwesenheit()
  const abgleichen=abgleichErstellen()
  const beitragsbild=beitragsbilder(pool,speicher)
  const post=bewerbungspost(pool,versand,links,postschluessel,konto.begrenzen)
  const bewerbung=bewerbungen(pool,konto.einladen,post)
  const senden=testbetrieb?null:postausgang(pool,versand,links,speicher)
  const mobil=mobilRouter({ios,live,konto,pool,versand,senden,speicher,ursprung:passkeys.ursprung,
    testbetrieb,termine,terminSenden,konferenz,aufzeichnung,direkt,empfang,online})
  const sicher=ursprung.startsWith('https://')
  const praefix=(sicher?'__Host-mitte-':'mitte-')+(testbetrieb?'test-':'')
  const cookie=(name,token,dauer)=>`${praefix}${name}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token?dauer:0}${sicher?'; Secure':''}`
  const download=appDownloads()
  const server=createServer(async(req,res)=>{
    const antwort=(status,inhalt,format='text/plain; charset=utf-8')=>{
      res.writeHead(status,{'Content-Type':format})
      res.end(inhalt)
    }
    const html=(inhalt,status=200)=>antwort(status,inhalt,'text/html; charset=utf-8')
    const json=wert=>antwort(200,JSON.stringify(wert),'application/json; charset=utf-8')
    const weiter=ziel=>{
      res.writeHead(303,{Location:ziel})
      res.end()
    }
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    sicherheitskopf(res,req.url.split('?')[0],sicher)
    try {
      const url=new URL(req.url,ursprung)
      const pfad=url.pathname
      const {method,headers}=req
      const lesenAnfrage=method==='GET' || method==='HEAD'
      pruefe(url.origin===ursprung,403)
      // Nur die lesende Betriebsprüfung des Hosts bleibt ohne Weiterleitung erreichbar.
      const ip=pfad==='/gesundheit' && lesenAnfrage?undefined:besucher(req,weiterleitung)
      const maschine=maschinenwege.has(pfad)
      if (maschine || istAppPfad(pfad)) pruefe(headers.origin===undefined || headers.origin===ursprung,403)
      else pruefe(lesenAnfrage || (['POST','PUT'].includes(method) && headers.origin===ursprung),403)
      if (pfad==='/gesundheit/letzte-sicherung' && lesenAnfrage) {
        pruefe(!testbetrieb,404)
        const {rowCount}=await pool.query("SELECT 1 FROM mitte.sicherung WHERE abgeschlossen>now()-interval '36 hours' LIMIT 1")
        return rowCount?antwort(200,'Gesichert'):antwort(503,'Ausstehend')
      }
      if (pfad==='/gesundheit/sicherung' && lesenAnfrage) {
        pruefe(!testbetrieb,404)
        const {rowCount}=await pool.query("SELECT 1 FROM mitte.sicherung WHERE tag=(now() AT TIME ZONE 'Europe/Berlin')::date")
        return rowCount?antwort(200,'Gesichert'):antwort(503,'Ausstehend')
      }
      if (pfad==='/gesundheit' && lesenAnfrage) {
        await pool.query('SELECT version FROM mitte.stand')
        if (!testbetrieb && anbieter) res.setHeader('X-Mitte-Meldeschutz','aktiv')
        return antwort(200,anbieter?'Bereit':'Einrichtung läuft')
      }
      if (testbetrieb && pfad==='/gesundheit/versand' && lesenAnfrage) {
        return testpost && versand.produktiv()?antwort(200,'Bereit'):antwort(503,'Inaktiv')
      }
      if (testbetrieb && pfad==='/gesundheit/version' && lesenAnfrage) {
        return antwort(200,process.env.RENDER_GIT_COMMIT || 'lokal')
      }
      if (sicher) pruefe(headers.host===new URL(ursprung).host,403)
      // Dieser Einstieg bleibt auch mit installierter App im Browser. Der Raum prüft den Zugang.
      if (lesenAnfrage && /^\/os\/im-browser\/konferenz\/[a-f0-9-]{36}$/.test(pfad)) {
        return weiter('/os/konferenz/'+pfad.split('/').at(-1))
      }
      if (pfad.startsWith('/os/download/')) return download(pfad,method,res)
      if (pfad==='/updates/stand.json') {
        pruefe(lesenAnfrage,405)
        return json(oeffentlicheUpdates())
      }
      if (pfad.startsWith('/updates/mitwirkende/')) {
        pruefe(lesenAnfrage,405)
        const treffer=/^\/updates\/mitwirkende\/([a-z0-9-]{1,39})\.webp$/.exec(pfad)
        const bild=treffer && anbieter && await beitragsbild(treffer[1])
        if (!bild) return antwort(404,'')
        res.setHeader('Cache-Control','public, max-age=300')
        return antwort(200,bild,'image/webp')
      }
      if (testbetrieb && /^\/(?:passwort|einladung|verwaltung)(?:\/|$)/.test(pfad)) {
        pruefe(lesenAnfrage,403)
        return html(seite('Testversion','<p>Konten, Einladungen und Passwörter verwaltest du auf <a href="https://mitte.de/anmelden">mitte.de</a>.</p>'))
      }
      const wert=name=>headers.cookie?.split(/;\s*/).find(k=>k.startsWith(praefix+name+'='))?.split('=')[1]||''
      const keks=wert('sitzung'),vorstufe=wert('anmeldung')
      if (pfad==='/anmelden' && url.searchParams.get('weiter')?.startsWith('/os/iphone/')) {
        res.setHeader('Referrer-Policy','strict-origin')
      }
      if (pfad.startsWith('/api/v1/') || pfad.startsWith('/os/iphone/')) {
        pruefe(mobil && anbieter,404)
        const anmeldungMerken=konto.webAnmeldungLaeuft(vorstufe)?null:kennung=>res.setHeader('Set-Cookie',cookie('anmeldung',kennung,600))
        return await mobil({req,res,url,pfad,method,headers,lesen,keks,ip,weiter,html,json,antwort,anmeldungMerken})
      }
      if (maschine || pfad.startsWith('/oauth/') || pfad.startsWith('/os/verbinden/') || pfad==='/os/verbindungen') {
        pruefe(anbieter,403)
        const profil=maschine?null:await konto.sitzung(keks)
        return await mcpRoute({req,res,url,profil,lesen,weiter,html,mcp:(profil,ursprung,inhalt)=>
          mcpAnfrage(req,res,inhalt,{profil,ursprung,pool,agenten,versand,senden,speicher,bewerbung:!testbetrieb && bewerbung})})
      }
      if (lesenAnfrage && pfad==='/robots.txt') return antwort(200,'User-agent: *\nDisallow: /\n')
      if (lesenAnfrage && pfad==='/os/livekit.js') {
        pruefe(konferenz,404)
        const skript=new URL('../../node_modules/livekit-client/dist/livekit-client.umd.js',import.meta.url)
        return antwort(200,await readFile(skript),'text/javascript; charset=utf-8')
      }
      if (lesenAnfrage && (pfad==='/konto.css' || pfad==='/konto.js' || /^\/os\/[\w./-]+\.(js|css|woff2|webp|jpg|svg|ico|png)$/.test(pfad))) {
        const datei=await statischeDatei(url,res)
        pruefe(datei,404)
        return antwort(200,datei.inhalt,datei.format)
      }
      // Die öffentliche Bewerbung hat keinen Zugang zur Kontoerstellung.
      if (['/registrieren','/registrieren.html','/registrieren/'].includes(pfad) || pfad.startsWith('/registrieren/')) {
        pruefe(lesenAnfrage && !pfad.startsWith('/registrieren/abschliessen'),403)
        if (pfad!=='/registrieren') return weiter('/registrieren')
        const datei=await dateiLesen('/registrieren.html',stagingseite)
        const inhalt=testbetrieb?datei.inhalt.toString().replace('href="/api/bewerben">Jetzt bewerben','href="https://mitte.de/registrieren">Auf mitte.de bewerben'):datei.inhalt
        return antwort(200,inhalt,datei.format)
      }
      if (!anbieter) {
        res.setHeader('Retry-After','300')
        return html(seite('Geschlossene Beta','<p>Wir richten den Zugang gerade ein. Bitte versuche es später erneut.</p>'),503)
      }
      // Nur Dateien aus dem öffentlichen Website-Ordner ausliefern. Medien brauchen keine Sitzung.
      if (lesenAnfrage && unterseiten.has(pfad)) return weiter(pfad+'/'+url.search)
      if (lesenAnfrage && !pfad.startsWith('/os/') && !pfad.startsWith('/api/') &&
          (pfad.endsWith('/') || pfad.includes('.'))) {
        const [datei,kontoWeb]=await Promise.all([
          dateiLesen(pfad,stagingseite),pfad.endsWith('/') || pfad.endsWith('.html')?konto.sitzung(keks):null
        ])
        pruefe(datei,404)
        if (!datei.oeffentlich) return antwort(200,datei.inhalt,datei.format)
        let seiteWeb=integrieren(datei.inhalt.toString(),kontoWeb,true,anschrift,pfad==='/')
        if (pfad.startsWith('/statistik/')) {
          seiteWeb=seiteWeb.replace('<script defer src="/statistik/aktualisieren.js"></script>','')
            .replace('Stand vom ', 'Staging · Fester Stand vom ')
        }
        return html(seiteWeb)
      }
      if (pfad==='/api/sitzung' && method==='PUT') {
        pruefe(await konto.verlaengern(keks,headers['x-mitte-profil'],headers['user-agent']),401)
        res.setHeader('Set-Cookie',cookie('sitzung',keks,sitzungsdauer))
        return antwort(204)
      }
      if (pfad==='/api/passkeys/anmelden') {
        pruefe(method==='PUT')
        // Automatische Passkey-Vorschläge senden kein Ziel. Nur der Knopf
        // für dieses iPhone fordert eine dafür gebundene Abfrage an.
        let iphone
        if (mobil && vorstufe && headers['content-type']?.split(';')[0]==='application/json') {
          const inhalt=await lesen(req,1024)
          if (inhalt) {
            let daten
            try { daten=JSON.parse(inhalt) } catch { pruefe(false) }
            if (daten?.iphone) iphone=await mobil.anmeldeziel(daten.iphone,vorstufe)
          }
        }
        const {optionen,vorstufe:abfrage}=await konto.passkeyBeginnen(ip,iphone,vorstufe)
        // Passkey-Vorschläge dürfen einen bereits angeforderten App-Code nicht verdrängen.
        res.setHeader('Set-Cookie',cookie('passkey',abfrage,300))
        return json(optionen)
      }
      if (pfad==='/api/termine/kalenderantwort') {
        pruefe(terminSenden && terminschluessel?.length>=32,404)
        pruefe(method==='POST' && headers['content-type']?.split(';')[0]==='application/json',400)
        let post
        try { post=JSON.parse(await lesen(req,4096)) } catch { pruefe(false) }
        await kalenderpost(pool,post,terminschluessel,passkeys.ursprung)
        return antwort(204)
      }
      const profil=await konto.sitzung(keks)
      if (pfad==='/api/sitzung' && lesenAnfrage) return json({id:profil?.id||0})
      if (pfad==='/api/bewerben' || pfad.startsWith('/api/bewerben/')) {
        pruefe(!testbetrieb,403)
        if (lesenAnfrage && ['/api/bewerben','/api/bewerben/antwort'].includes(pfad)) {
          res.setHeader('Referrer-Policy','no-referrer')
          return html(bewerbungsseite(pfad.endsWith('/antwort')))
        }
        pruefe(method==='POST')
        if (pfad==='/api/bewerben/einreichen') {
          pruefe(headers['content-type']?.startsWith('multipart/form-data'))
          const beleg=headers['x-mitte-bewerbung']
          post.freigabe(beleg)
          await post.einreichen(Object.fromEntries(await profilFormular(req)),beleg)
        } else {
          pruefe(headers['content-type']?.split(';')[0]==='application/json')
          let f
          try { f=JSON.parse(await lesen(req,pfad==='/api/bewerben/post'?192*1024:pfad==='/api/bewerben/antwort'?128*1024:2048)) } catch { pruefe(false) }
          if (pfad==='/api/bewerben/code') await post.codeSenden(f?.mail,ip)
          else if (pfad==='/api/bewerben/pruefen') return json({beleg:post.bestaetigen(f)})
          else if (pfad==='/api/bewerben/antwort') await post.antwort(f)
          else if (pfad==='/api/bewerben/post') await post.empfangen(f)
          else pruefe(false,404)
        }
        return antwort(204)
      }
      if (pfad.startsWith('/api/')) {
        pruefe(profil,401)
        if (headers['x-mitte-profil'] || method==='PUT') pruefe(headers['x-mitte-profil']===String(profil.id),401)
        if (!profil.eingewilligt && !eigeneWege.has(pfad) && !abmeldepfad.test(pfad) && !passkeypfad.test(pfad)) {
          // Keine Beiträge, Postfachdaten oder Mitgliederliste vor dem persönlichen Ja.
          if (pfad==='/api/stand' && lesenAnfrage) {
            res.setHeader('X-Mitte-Oberflaeche',oberflaechenVersion)
            return antwort(412,JSON.stringify({nurKonto:{id:profil.id,mail:profil.mail,verwaltung:profil.verwaltung,testbetrieb}}),'application/json; charset=utf-8')
          }
          pruefe(false,412)
        }
        if (pfad==='/api/agenten' || pfad.startsWith('/api/agenten/')) {
          if (method==='POST') konto.begrenzen('agenten:'+profil.id,20)
          const extern=new URL(pfad+url.search,passkeys.ursprung)
          return await agenten.anfrage({profil,req,url:extern,pruefen:()=>sitzungPruefen(pool,profil,true),json,html,senden:antwort})
        }
        if (pfad==='/api/teilnahme') {
          pruefe(headers['x-mitte-profil']===String(profil.id),401)
          if (method==='GET') {
            const {rows:[k]}=await pool.query('SELECT teilnahme FROM mitte.konto WHERE id=$1',[profil.id])
            return json({fassung,wortlaut,stand:k.teilnahme?.meinungen?.at(-1)??null})
          }
          pruefe(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          konto.begrenzen('teilnahme'+profil.id,10)
          let f
          try { f=JSON.parse(await lesen(req,1024)) } catch { pruefe(false) }
          const entscheidung=await teilnahmeAendern(pool,profil,f)
          if (entscheidung.aktiv===false) {
            online.entfernen(profil.id)
            void agenten.trennen(profil)
          }
          return json(entscheidung)
        }
        const anhang=/^\/api\/meldungen\/([a-f0-9-]{36})\/(aufnahme|[a-f0-9]{16})$/.exec(pfad)
        if (anhang && lesenAnfrage) {
          const datei=await pruefdatei(pool,profil,anhang[1],anhang[2],live)
          res.setHeader('Cache-Control','private, no-store')
          if (datei.aufnahme) {
            pruefe(aufzeichnung,404)
            return await aufzeichnung.pruefen(datei.aufnahme,req,res)
          }
          return mediumSenden(req,res,datei.format,await speicher.lesen(datei.pfad))
        }
        if (pfad==='/api/meldungen') {
          pruefe(headers['x-mitte-profil']===String(profil.id),401)
          if (method==='GET') return json(await meldungenLesen(pool,profil,live,url.searchParams.get('fall')))
          pruefe(method==='PUT',405)
          pruefe(headers['content-type']?.split(';')[0]==='application/json')
          konto.begrenzen('meldungen'+profil.id,30)
          let f
          try { f=JSON.parse(await lesen(req,4096)) } catch { pruefe(false) }
          if (testbetrieb && sicher && f?.aktion==='melden' && !await meldeschutzBereit()) {
            return antwort(503,'Der Schutz auf mitte.de ist noch nicht bestätigt.')
          }
          return json(await meldungBearbeiten(pool,profil,f,live))
        }
        if (pfad==='/api/anwesenheit') {
          pruefe(headers['x-mitte-profil']===String(profil.id),401)
          pruefe(method==='GET' || method==='PUT',405)
          if (method==='PUT') online.melden(profil.id)
          return json(online.liste())
        }
        if (pfad==='/api/morgen' && lesenAnfrage) return json(await morgenueberblick(pool))
        if (pfad==='/api/sitzungen' && lesenAnfrage) return json(await konto.sitzungen(profil))
        const beenden=abmeldepfad.exec(pfad)
        if (beenden && method==='PUT') {
          await konto.beenden(profil,beenden[1])
          return antwort(204)
        }
        if (pfad==='/api/sicherheit') {
          pruefe(!testbetrieb,403)
          if (lesenAnfrage) return json(await konto.hilfsdienst.stand(profil.eingewilligt?profil:{...profil,verwaltung:false}))
          pruefe(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let f
          try { f=JSON.parse(await lesen(req,32768)) } catch { pruefe(false) }
          if (!profil.eingewilligt) pruefe(['loeschen','wechsel','codes'].includes(f?.aktion),412)
          if (f?.aktion==='loeschen') {
            pruefe(!profil.verwaltung && f.geprueft===true,403)
            konto.begrenzen('sicherheit'+profil.id,12)
            await konto.passkeys.bestaetigen(profil,f,false)
            const geaendert=await loeschen(profil,f.aufnahmenLoeschen)
            void agenten.trennen(profil)
            online.entfernen(profil.id)
            if (empfang) await Promise.all(geaendert.filter(([t])=>!!t.live===live)
              .map(([alt,neu])=>empfang.abgleichen(alt,neu).catch(()=>console.warn('Videoraum nach Kontolöschung noch nicht abgeglichen.'))))
            void terminSenden?.()
            await konto.hilfsdienst.melden(profil.mail,'Dein MITTE-Konto wurde gelöscht',
              'Dein Profil und deine Zugänge sind entfernt. Deine Beiträge bleiben ohne deinen Namen erhalten. In Sicherungen können deine Angaben noch rund 31 Tage stehen.',false,true)
            res.setHeader('Set-Cookie',cookie('sitzung','',0))
            return json({ziel:'/anmelden?geloescht=1'})
          }
          if (f?.aktion==='wechsel') {
            const v=await konto.hilfsdienst.geraet(profil,f)
            res.setHeader('Set-Cookie',cookie('anmeldung',konto.tauschMerken(v),300))
            return json({ziel:'/zweiter-faktor'})
          }
          return json(await konto.hilfsdienst.verwalten(profil,f))
        }
        if (pfad==='/api/passkeys' && lesenAnfrage) return json(await konto.passkeys.liste(profil))
        const passkey=passkeypfad.exec(pfad)
        if (passkey) {
          pruefe(!testbetrieb,403)
          pruefe(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let felder
          try { felder=JSON.parse(await lesen(req,32768)) } catch { pruefe(false) }
          const [,nummer,aenderung,schritt]=passkey
          if (schritt==='pruefung' || schritt==='vorbereiten') return json(await konto.passkeys[schritt](profil))
          if (schritt==='einrichten') {
            const neu=await konto.passkeys.einrichten(profil,felder)
            await konto.hilfsdienst.melden(profil.mail,'Neuer Passkey für MITTE','Ein neuer Passkey wurde für dein Konto eingerichtet. Du kannst ihn unter „Sicherheit“ verwalten.')
            return json(neu)
          }
          if (schritt==='bestaetigen') await konto.passkeys.bestaetigen(profil,felder)
          else if (aenderung==='benennen') await konto.passkeys.benennen(profil,nummer,felder?.name)
          else {
            await konto.passkeys.entfernen(profil,nummer)
            await konto.hilfsdienst.melden(profil.mail,'Passkey entfernt','Ein Passkey wurde aus deinem Konto entfernt. Prüfe bei einem Geräteverlust auch deine angemeldeten Geräte.')
          }
          return antwort(204)
        }
        const mitschnitt=/^\/api\/termine\/([a-f0-9-]{36})\/aufnahme(?:\/([a-f0-9-]{36})\.mp4)?$/.exec(pfad)
        if (mitschnitt) {
          pruefe(aufzeichnung,404)
          const t=await termine.raum(mitschnitt[1])
          pruefe(t,404)
          if (mitschnitt[2]) {
            pruefe(lesenAnfrage,405)
            return await aufzeichnung.senden(t,profil,mitschnitt[2],req,res,url.searchParams.get('download')==='1')
          }
          const gast=empfang.zugelassen(t,profil.id)
          if (lesenAnfrage) return json(await aufzeichnung.zeigen(t,profil.id,gast))
          pruefe(method==='POST',405)
          pruefe(headers['x-mitte-profil']===String(profil.id),401)
          pruefe(headers['content-type']?.split(';')[0]==='application/json',415)
          let befehl
          try { befehl=JSON.parse(await lesen(req,512)) } catch { pruefe(false) }
          if (befehl?.aktion==='starten') konto.begrenzen('aufnahme:'+profil.id,12)
          return json(await aufzeichnung.bearbeiten(t,profil,befehl,gast))
        }
        if (lokalpost && pfad==='/api/termine/testpost') {
          pruefe(lesenAnfrage || method==='POST',405)
          mailvorschau(res)
          await terminSenden.warten()
          return await versand.testpost({profil,url,html,antwort,weiter,res,formular:lesenAnfrage?null:new URLSearchParams(await lesen(req,512))})
        }
        const anruf=anrufpfad.exec(pfad)
        if (anruf) {
          pruefe(direkt,404)
          pruefe(headers['x-mitte-profil']===String(profil.id),401)
          const [,id,teil]=anruf
          if (method==='POST') {
            if (teil==='einlass') return json(await direkt.einlass(id,profil))
            if (teil==='beenden') return json(direkt.beenden(id,profil.id))
            pruefe(!id,405)
            pruefe(headers['content-type']?.split(';')[0]==='application/json',415)
            let befehl
            try { befehl=JSON.parse(await lesen(req,128)) } catch { pruefe(false) }
            konto.begrenzen('anruf:'+profil.id,30)
            return json(await direkt.starten(profil,befehl?.an))
          }
          pruefe(!teil && lesenAnfrage,405)
          if (id) return json(direkt.stand(id,profil.id))
          const abbruch=new AbortController()
          res.once('close',()=>abbruch.abort())
          const stand=await direkt.eingehend(profil.id,url.searchParams.get('kennt'),abbruch.signal)
          if (abbruch.signal.aborted) return
          // Während des Wartens kann die Sitzung beendet oder das Konto gesperrt worden sein.
          const aktuell=await konto.sitzung(keks)
          pruefe(aktuell?.id===profil.id,401)
          pruefe(aktuell.eingewilligt,412)
          return json(stand)
        }
        const termin=/^\/api\/termine(?:\/([a-f0-9-]{36})(?:\/(einlass|wartebereich|vorschau|kalender\.ics))?)?$/.exec(pfad)
        if (termin && termine) {
          const [,id,teil]=termin
          if (lesenAnfrage) {
            if (!id) return json(await termine.liste(profil.id))
            const t=await termine.holen(id,profil.id)
            if (teil==='vorschau') {
              const {rows:[person]}=await pool.query('SELECT name FROM mitte.konto WHERE id=$1 AND aktiv',[t.von])
              mailvorschau(res)
              return html(terminVorschau(t,passkeys.ursprung,person?.name??'Ein Mitglied',profil.id))
            }
            const {rows}=await pool.query('SELECT id,name,mail FROM mitte.konto WHERE id=ANY($1::int[]) AND aktiv AND uid IS NOT NULL',[t.kreis])
            if (teil==='kalender.ics') {
              const eintrag=t.von===profil.id && !t.abgesagt && url.searchParams.get('eintrag')==='1'
              res.setHeader('Content-Disposition','attachment; filename="mitte.ics"')
              const rueckweg=kalenderweg(t,profil.id,profil.mail,terminschluessel,passkeys.ursprung)
              return antwort(200,kalender(t,passkeys.ursprung,profil.mail,profil.id,rueckweg,eintrag,rows),'text/calendar; charset=utf-8'+(eintrag?'':'; method='+(t.abgesagt?'CANCEL':'REQUEST')))
            }
            pruefe(!teil,405)
            return json({...t,teilnehmerMails:Object.fromEntries(rows.map(p=>[p.id,p.mail]))})
          }
          pruefe(headers['x-mitte-profil']===String(profil.id),401)
          if (teil==='wartebereich' && method==='POST') {
            pruefe(empfang,404)
            pruefe(headers['content-type']?.split(';')[0]==='application/json',415)
            let befehl
            try { befehl=JSON.parse(await lesen(req,512)) } catch { pruefe(false) }
            if (befehl?.aktion==='anfragen') konto.begrenzen('einlass:'+profil.id,12)
            if (befehl?.aktion==='beitreten') await aufzeichnung?.einlassPruefen(id,url.searchParams.get('aufnahme')==='zugestimmt')
            return json(await empfang.bearbeiten(id,profil,befehl))
          }
          if (teil==='einlass' && method==='POST') {
            const t=await termine.holen(id,profil.id)
            await aufzeichnung?.einlassPruefen(id,url.searchParams.get('aufnahme')==='zugestimmt')
            return json(await einlass(t,profil,konferenz))
          }
          pruefe(!teil && method===(id?'PUT':'POST'),405)
          pruefe(headers['content-type']?.split(';')[0]==='application/json',415)
          const inhalt=await lesen(req,16384)
          let befehl
          try { befehl=JSON.parse(inhalt) } catch { pruefe(false) }
          pruefe(konferenz || befehl?.ort?.art!=='livekit',409)
          const benachrichtigen=befehl?.perMail===true && !['antwort','teilnahme','ausblenden'].includes(befehl.aktion)
          if (benachrichtigen) {
            pruefe(terminSenden && versand.produktiv(),409)
            konto.begrenzen('terminmail:'+profil.id,20)
            delete befehl.perMail
          }
          const vorher=id && empfang && (befehl?.gaeste || ['festlegen','absagen'].includes(befehl?.aktion))?await termine.holen(id,profil.id):null
          const gespeichert=await termine.schreiben(id,befehl,profil,benachrichtigen)
          if (vorher) await empfang.abgleichen(vorher,gespeichert)
          if (benachrichtigen) void terminSenden()
          return json(gespeichert)
        }
        const umfrage=umfrageOrt(pfad)
        if (umfrage) {
          let befehl
          if (!lesenAnfrage) {
            pruefe(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
            try { befehl=JSON.parse(await lesen(req,2048)) } catch { pruefe(false) }
          }
          alteAuswahlEntfernen(befehl)
          return json(await umfrageErgebnis(pool,profil,umfrage.id,befehl,umfrage.bereich,umfrage.nr))
        }
        if (pfad==='/api/persoenlich') {
          pruefe(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let felder
          try { felder=JSON.parse(await lesen(req,4096)) } catch { pruefe(false) }
          pruefe(!testbetrieb || testpost || felder?.art!=='mail',403)
          return json(await persoenlichSpeichern(pool,profil,felder))
        }
        if (pfad==='/api/mailvorschau') {
          pruefe(!testbetrieb || testpost,403)
          pruefe(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let felder
          try { felder=JSON.parse(await lesen(req,128)) } catch { pruefe(false) }
          return json(await vorschauSpeichern(pool,profil,felder?.aktiv))
        }
        if (pfad==='/api/profil') {
          pruefe(method==='PUT' && headers['content-type']?.startsWith('multipart/form-data;'))
          const aenderung=await profilAenderung(req)
          if (aenderung.fehler) return antwort(400,aenderung.fehler)
          return json(await profilSpeichern(pool,profil,aenderung,speicher))
        }
        if (pfad==='/api/einladungslink') {
          pruefe(!testbetrieb || testpost,403)
          pruefe(method==='POST' && headers['x-mitte-profil']===String(profil.id),403)
          pruefe(headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded')
          const felder=new URLSearchParams(await lesen(req,256))
          return json(await eigenerLink(pool,profil,links,felder.get('ersetzen')))
        }
        if (pfad==='/api/einladung') {
          if (lesenAnfrage) {
            mailvorschau(res)
            return html(einladung(links,profil.name).html)
          }
          pruefe(!testbetrieb || testpost,403)
          pruefe(method==='POST' && headers['x-mitte-profil']===String(profil.id),403)
          pruefe(headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded')
          await konto.einladen(profil,new URLSearchParams(await lesen(req,2048)).get('mail'))
          return antwort(204)
        }
        if (pfad==='/api/bewerbungen/vorschau') {
          pruefe(!testbetrieb && method==='POST',403)
          const f=new URLSearchParams(await lesen(req,256*1024))
          pruefe(f.get('profil')===String(profil.id),403)
          let daten
          try { daten=JSON.parse(f.get('inhalt')) } catch { pruefe(false) }
          const vorschau=await post.senden(profil,daten,true)
          mailvorschau(res)
          return html(vorschau)
        }
        if (pfad==='/api/bewerbungen/mcp') {
          pruefe(!testbetrieb && headers['x-mitte-profil']===String(profil.id),403)
          let daten
          if (!lesenAnfrage) {
            pruefe(method==='PUT' && headers['content-type']==='application/json')
            try { daten=JSON.parse(await lesen(req,128*1024)) } catch (fehler) { pruefe(false,fehler.status||400) }
          }
          return json(await bewerbung.mcp(profil,url.searchParams.get('id'),daten,url.searchParams.get('app')))
        }
        if (pfad==='/api/bewerbungen') {
          pruefe(!testbetrieb,403)
          if (lesenAnfrage) {
            const id=url.searchParams.get('id')
            return json(id===null?await bewerbung.liste(profil):await bewerbung.einzeln(profil,id))
          }
          pruefe(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          let felder
          try { felder=JSON.parse(await lesen(req,192*1024)) } catch (fehler) { pruefe(false,fehler.status||400) }
          return json(await bewerbung.ausfuehren(profil,felder))
        }
        if (pfad==='/api/stand') {
          if (lesenAnfrage) {
            res.setHeader('X-Mitte-Oberflaeche',oberflaechenVersion)
            const seit=url.searchParams.get('seit')
            const privat=url.searchParams.get('privat')
            const geaendert=privat!==null && profil.privat!==privat
            const nurPost=url.searchParams.get('posteingang')==='1'
            const stand=await laden(pool,profil,geaendert?null:seit,versand,nurPost,live)
            if (nurPost) return stand?json(stand):antwort(204)
            if (stand && url.searchParams.get('abgleich')==='1') abgleichen(stand,seit)
            if (stand?.profil && speicher?.pruefen) stand.profil.virenpruefung=vorschau?'lokal':'aktiv'
            if (stand && vorschau) {
              stand.profil.konferenz=konferenz?(konferenz.lokal?'lokal':'cloud'):'fehlt'
              if (lokalpost) Object.assign(stand.profil,{terminversand:true,terminTestpost:true})
            }
            if (stand && testbetrieb) stand.profil.testbetrieb=true
            if (stand && aufzeichnung) stand.profil.aufnahmen=true
            if (stand && (testbetrieb || live)) Object.assign(stand.profil,{terminversand:!!terminSenden && versand.produktiv(),konferenz:konferenz?'cloud':'fehlt'})
            return stand?json(stand):antwort(204)
          }
          pruefe(method==='PUT' && headers['content-type']?.split(';')[0]==='application/json')
          const inhalt=await lesen(req,40*1024*1024)
          let paket
          try { paket=JSON.parse(inhalt) } catch { pruefe(false) }
          if (Array.isArray(paket?.bilder) && paket.bilder.some(b=>['pdf','video','md'].includes(medienart(b?.format)))) {
            konto.begrenzen('dateipruefung:'+profil.id,60)
          }
          alteAuswahlEntfernen(paket)
          const stand=await speichern(pool,profil,paket,speicher,versand,undefined,agenten)
          void senden?.()
          return json(stand)
        }
        if (lesenAnfrage && /^\/api\/bilder\/[a-f0-9]{16}$/.test(pfad)) {
          const bild=await bildLesen(pool,profil,pfad.split('/').at(-1),speicher)
          return mediumSenden(req,res,bild.format,bild.inhalt)
        }
        pruefe(false,404)
      }
      if (pfad==='/os' || pfad.startsWith('/os/')) {
        pruefe(lesenAnfrage)
        if (pfad==='/os') return weiter('/os/')
        if (!profil) return weiter('/anmelden?weiter='+encodeURIComponent(pfad+url.search))
        const raum=/^\/os\/konferenz\/([a-f0-9-]{36})$/.exec(pfad)
        if (raum && !profil.eingewilligt) return html(oberflaeche)
        if (raum) {
          pruefe(konferenz,404)
          const datei=await dateiLesen('/os/konferenz.html',stagingseite)
          const profile=async kreis=>(await pool.query(`SELECT k.id AS konto,k.name,p.inhalt->>'foto' AS foto
            FROM mitte.konto k LEFT JOIN mitte.eintrag p ON p.bereich='profil' AND p.autor=k.id
            WHERE k.id=ANY($1::int[]) AND k.aktiv AND k.uid IS NOT NULL`,[kreis])).rows
          const personen=direkt.personen(raum[1],profil.id)
          const t=personen?null:await termine.raum(raum[1])
          konferenzKopf(res,konferenz)
          const modus=aufzeichnung?'aufnahme':'termin'
          if (personen) return html(raumseite(datei.inhalt,profil.id,await profile(personen),'anruf'))
          if (!t?.kreis.includes(profil.id)) return html(raumseite(datei.inhalt,profil.id,[],modus))
          pruefe(t.zeit && !t.abgesagt && t.ort.art==='livekit',404)
          return html(raumseite(datei.inhalt,profil.id,await profile(t.kreis),modus))
        }
        videoseite(res)
        return html(oberflaeche)
      }
      if (pfad==='/verwaltung' && profil && !profil.eingewilligt) {
        if (lesenAnfrage) return weiter('/os/')
        pruefe(false,412)
      }
      pruefe(lesenAnfrage || method==='POST')
      const mitBild=pfad==='/einladung/abschliessen' && headers['content-type']?.startsWith('multipart/form-data')
      if (mitBild && !lesenAnfrage) pruefe(wert('bestaetigung'),401)
      const eingabe=lesenAnfrage?null:mitBild?await profilFormular(req):new URLSearchParams(await lesen(req,8192))
      const felder=eingabe?Object.fromEntries(eingabe):null
      if (felder?.iphone!==undefined) {
        pruefe(pfad==='/zweiter-faktor' && headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded')
        pruefe(eingabe.size===Object.keys(felder).length && (felder.passkey!==undefined
          ?eingabe.size===3 && felder.weiter!==undefined:eingabe.size===2 && felder.code!==undefined))
      }
      if (felder && pfad==='/verwaltung') pruefe((await konto.sitzung(keks))?.verwaltung,403)
      const ergebnis=await konto.bearbeiten({url,profil,felder,keks,vorstufe,passkeyAbfrage:wert('passkey'),nachweis:wert('bestaetigung'),
        ip,browser:headers['user-agent'],mobil})
      if (profil && pfad==='/abmelden' && method==='POST') online.entfernen(profil.id)
      if (typeof ergebnis==='string') return html(ergebnis)
      const cookies=[]
      for (const [feld,name,dauer] of [['keks','sitzung',sitzungsdauer],['vorstufe','anmeldung',300],['nachweis','bestaetigung',600]]) {
        const token=ergebnis[feld]
        if (token!==undefined) cookies.push(cookie(name,token,dauer))
      }
      if (wert('passkey') && (ergebnis.keks!==undefined || ergebnis.passkeyErledigt)) cookies.push(cookie('passkey','',0))
      if (cookies.length) res.setHeader('Set-Cookie',cookies)
      if (ergebnis.html) return html(ergebnis.html,ergebnis.status)
      return weiter(ergebnis.ziel)
    } catch (e) {
      const app=istAppPfad(req.url.split('?')[0])
      if (e instanceof Prueffehler) {
        res.setHeader('X-Mitte-Dateipruefung',e.grund)
        if (app) {
          const abgelehnt=['fund','format'].includes(e.grund)
          return antwort(abgelehnt?422:503,JSON.stringify({code:abgelehnt?'INVALID_INPUT':'UNAVAILABLE'}),'application/json; charset=utf-8')
        }
        if (e.grund==='fund') return antwort(422,'Eine Datei wurde als möglicherweise schädlich erkannt.')
        if (e.grund==='format') return antwort(422,'Eine Datei kann nicht vollständig geprüft werden.')
        return antwort(503,'Die Virenprüfung ist derzeit nicht verfügbar.')
      }
      if (e instanceof Auftragsfehler) return antwort(422,e.message)
      const status=e instanceof ZodError || (app && e instanceof SyntaxError)?400:e.code==='ENOENT'?404:e.code==='23505'?409:meldungen[e.status]?e.status:503
      const referenz=status===503?protokoll(req,e,testbetrieb):null
      if (referenz) res.setHeader('X-Mitte-Referenz',referenz)
      const meldung=meldungen[status]||'Der Dienst ist vorübergehend nicht erreichbar. Referenz '+referenz
      if (app) {
        const code=({400:'INVALID_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'NOT_FOUND',405:'METHOD_NOT_ALLOWED',
          409:'CONFLICT',412:'CONSENT_REQUIRED',413:'TOO_LARGE',415:'UNSUPPORTED_MEDIA_TYPE',422:'INVALID_INPUT',429:'RATE_LIMITED'})[status]||'UNAVAILABLE'
        return antwort(status,JSON.stringify({code}),'application/json; charset=utf-8')
      }
      if (req.url.startsWith('/api/')) return antwort(status,meldung)
      return html(seite('Bitte prüfen',`<p role="alert">${meldung}</p><p><a href="/">Zur Startseite</a></p>`),status)
    }
  })
  const ausgaenge=[senden,terminSenden].filter(Boolean)
  const zustellen=()=>Promise.all(ausgaenge.map(s=>s()))
  zustellen.warten=()=>Promise.all(ausgaenge.map(s=>s.warten()))
  server.postausgang=zustellen
  server.aufnahmen=aufzeichnung
  server.on('listening',()=>{
    if (!anbieter || !aufzeichnung) return
    const uhr=setInterval(aufzeichnung.takt,5000).unref()
    server.once('close',()=>clearInterval(uhr))
  })
  const schliessen=server.close.bind(server)
  server.close=fertig=>{
    direkt?.stoppen()
    return schliessen(async fehler=>{ await agenten.schliessen(); fertig?.(fehler) })
  }
  server.on('listening',()=>{
    if (!anbieter || !ausgaenge.length) return
    void zustellen()
    const takt=setInterval(zustellen,30000)
    takt.unref()
    server.once('close',()=>clearInterval(takt))
  })
  return server
}
