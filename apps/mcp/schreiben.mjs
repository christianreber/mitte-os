import auftragswunsch from '../web/auftragswunsch.js'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { kontaktfelder } from '../api/kontakt.mjs'
import { projektstatusGueltig } from '../api/projektstatus.mjs'
import { aufgabenstatusGueltig } from '../api/aufgabenstatus.mjs'
import { Hinweis } from './sitzung.mjs'
import { abgeschlossen, abonniert, beschluss, code, dieselbe, eigeneNachrichten, finden, gegenueber, gemerkt, gespraeche, link, person, phasen, runde, schlicht, stand, ungelesen } from './darstellung.mjs'
import { anhaengen, datei } from './dateien.mjs'
import { anhang, umfrageFeld } from './umfragen.mjs'
import { zugaenge } from './lesen.mjs'

const id=z.string().min(1).describe('id oder genauer Titel')
const text=z.string().max(100000)
const titel=z.string().trim().min(1).max(160)
const dateien=z.array(z.string()).max(20).optional().describe('Vollständige Pfade zu Bildern. Im Text mit ![Beschreibung](datei:1) platzieren, sonst stehen sie am Ende')
const pruefstand=z.string().optional().describe('stand aus lesen. Nötig, wenn Titel oder Text geändert werden')
const symbol=z.enum(['projekte','maske','code','produkt','forschung','vergleich','daten','wolke','buch','diskussion','teams','zugang','finanzen','ort','post','einstellungen'])
const zustaendig=z.string().describe('Name oder „ich“, leer für niemanden')
const kontakthilfe={telefon:'Telefonnummer mit 5 bis 15 Ziffern',kontaktmail:'E-Mail-Adresse für den Kontakt, unabhängig von der Anmeldung',webseite1:'Link zu einer Website',webseite2:'Link zu einer weiteren Website'}
const neu={readOnlyHint:false,destructiveHint:false,idempotentHint:false}
const aendernd={readOnlyHint:false,destructiveHint:true,idempotentHint:false}
const sehen=' Erscheint sofort für alle Mitglieder unter dem Namen der angemeldeten Person.'
const sichtbar=' Ist sofort für alle Mitglieder sichtbar.'

export function schreibwerkzeuge(werkzeug,{v,umfragen,chatUmfragen,auftraege}) {
  const agentenhilfe=auftraege?' Nur auf ausdrücklichen Wunsch. Bei Aufgaben startet @mitte am Anfang von Titel, Beschreibung oder neuem Kommentar eine kostenpflichtige Boat-VM (nach der Inklusivzeit bis zu 5 Cent Boat-Guthaben pro Auftrag, dazu die Modellnutzung). @mitte codex, @mitte claude oder @mitte pi wählt den Agenten, sonst Claude Code. Ein weiterer Kommentar baut auf dem letzten eigenen Ergebnis auf, neu_beginnen verhindert das. Dann gehen auch letzte Antwort, Dateiänderungen und frühere Anweisungen mit. Vorher Titel, Beschreibung und Anweisung zur Weitergabe an Boat und Modellanbieter zeigen. Ergebnis mit lesen prüfen. Die Person schließt selbst ab.':''
  const mitUmfrage=umfrageFeld(umfragen)
  // Zeigt den gespeicherten Eintrag so kurz wie möglich.
  const speichern=async(bereich,aendern,bilder,art,altId,neu)=>{
    const kennung=randomUUID()
    const {ergebnis:e,nummern,auftrag}=await v.schreiben(alles=>{
      const alt=altId && {...finden(alles.daten,bereich,altId)}
      const e=aendern(alles)
      let wunsch
      if (bereich==='aufgaben' && art==='kommentar') wunsch=auftragswunsch.anrede(e.kommentare.at(-1).inhalt)
      if (art==='aufgabe') wunsch=auftragswunsch.aufgabe(e,alt)
      if (wunsch && !auftraege) throw new Hinweis('Für @mitte fehlt die gesonderte Freigabe für Agentenaufträge. Es wurde nichts gespeichert.')
      const auftrag=wunsch?{kennung,aufgabe:e.id,agent:wunsch.agent||auftragswunsch.standard,...neu && {vorgaenger:null}}:undefined
      return {eintraege:[[sammlung[bereich],e]],ergebnis:e,auftrag}
    },bilder)
    return {gespeichert:true,...auftrag && {auftrag},...bereich==='aufgaben' && {code:code({nummer:nummern[e.id]??e.nummer})},id:e.id,link:link(v.ursprung,bereich,e)}
  }
  const bezug=(alles,bereich,wert)=>wert?finden(alles.daten,bereich,wert).id:''
  const wer=(alles,wert)=>wert?person(alles,wert):''
  const entscheidung=(alles,wert)=>{
    const f=finden(alles.daten,'diskussionen',wert)
    if (!beschluss(f)) throw new Hinweis('Zu dieser Diskussion gibt es noch keine Entscheidung.')
    return f.id
  }
  const persoenlich=async(profil,befehl)=>{
    try { return await (await v.holen('/api/persoenlich',{method:'PUT',profil,body:JSON.stringify(befehl),headers:{'Content-Type':'application/json'}})).json() }
    finally { v.vergessen() }
  }
  const nurLinkdienst=async()=>{
    const {profil}=await v.lesen()
    if (!profil.staging) throw new Hinweis('Der lokale Prototyp kann das nicht.')
    return profil
  }

  const release=z.string().optional().describe('Version aus dem Projekt, z. B. v0.4, leer für keine Zuordnung. Beim Projektwechsel entfällt die bisherige Zuordnung.')
  const releaseId=(alles,projekt,wert)=>{
    if (!wert) return ''
    const r=alles.daten.projekte.find(p=>p.id===projekt)?.releases?.find(r=>r.version===wert || r.id===wert)
    if (!r) throw new Hinweis('Dieses Release gibt es in diesem Projekt nicht. Lies zuerst die Releases des Projekts.')
    return r.id
  }
  const aufgabenstatus=z.enum(['offen','arbeit','fertig','abgelehnt']).describe('Für „arbeit“ muss eine aktive Person zugewiesen sein. Status und Person lassen sich gemeinsam ändern.')
  const aufgabePruefen=(alles,a,alt)=>{
    if (!aufgabenstatusGueltig(a,alt,alles.daten)) throw new Hinweis('„In Arbeit“ braucht eine verantwortliche Person. Gib person an oder ändere den Status auf „offen“ oder „fertig“.')
    return a
  }
  werkzeug('aufgabe_erstellen',{title:'Aufgabe erstellen',description:'Legt eine Aufgabe an.'+sehen+agentenhilfe,annotations:neu,inputSchema:z.object({
    titel,inhalt:text.default(''),projekt:z.string().optional().describe('Titel oder id'),person:zustaendig.optional(),prioritaet:z.enum(['hoch','normal','niedrig']).default('normal'),
    release,status:aufgabenstatus.default('offen'),aus_entscheidung:z.string().optional().describe('Entschiedene Diskussion, aus der die Aufgabe folgt'),dateien,...mitUmfrage}).strict()},async w=>{
    const {text:inhalt,bilder}=await anhaengen(w.inhalt,w.dateien), eigene=randomUUID()
    return speichern('aufgaben',alles=>{
      const projekt=bezug(alles,'projekte',w.projekt)
      return aufgabePruefen(alles,{id:eigene,nummer:Math.max(0,...alles.daten.aufgaben.map(a=>a.nummer))+1,titel:w.titel,inhalt,person:wer(alles,w.person),erstelltVon:alles.ich,...anhang(w),
        projekt,release:releaseId(alles,projekt,w.release),prioritaet:w.prioritaet,status:w.status,fertig:w.status==='fertig',...w.aus_entscheidung && {frage:entscheidung(alles,w.aus_entscheidung)},kommentare:[]})
    },bilder,'aufgabe')
  })
  werkzeug('aufgabe_bearbeiten',{title:'Aufgabe bearbeiten',description:'Ändert nur die angegebenen Felder einer Aufgabe. Für neuen Titel, Inhalt oder eine neue Umfrage vorher lesen und stand mitgeben.'+sichtbar+agentenhilfe,annotations:aendernd,inputSchema:z.object({
    id:z.string().min(1).describe('„MIT-12“, id oder genauer Titel'),titel:titel.optional(),inhalt:text.optional(),projekt:z.string().optional().describe('Titel oder id, leer für kein Projekt'),person:zustaendig.optional(),
    release,prioritaet:z.enum(['hoch','normal','niedrig']).optional(),status:aufgabenstatus.optional(),stand:pruefstand,dateien,...mitUmfrage}).strict()},async w=>{
    felder(w,['titel','inhalt','projekt','release','person','prioritaet','status','umfrage'])
    if (w.dateien?.length && w.inhalt===undefined) throw new Hinweis('Dateien gehören zum Inhalt. Bitte gib inhalt mit an oder nutze kommentieren.')
    const {text:inhalt,bilder}=await anhaengen(w.inhalt??'',w.dateien)
    return speichern('aufgaben',alles=>{
      const a=finden(alles.daten,'aufgaben',w.id)
      if (w.umfrage && a.umfrage) throw new Hinweis('Diese Aufgabe hat bereits eine Umfrage.')
      unveraendert(a,w,!!w.umfrage)
      const neu=ohneLeere({...anhang(w),titel:w.titel,inhalt:w.inhalt===undefined?undefined:inhalt,prioritaet:w.prioritaet,status:w.status,
        projekt:w.projekt===undefined?undefined:bezug(alles,'projekte',w.projekt),person:w.person===undefined?undefined:wer(alles,w.person),fertig:w.status && w.status==='fertig'})
      if (w.release!==undefined || (neu.projekt!==undefined && neu.projekt!==a.projekt)) {
        neu.release=releaseId(alles,neu.projekt??a.projekt,w.release)
      }
      aufgabePruefen(alles,{...a,...neu},a)
      return Object.assign(a,neu)
    },bilder,'aufgabe',w.id)
  })

  const projekt={ziel:text,symbol,phase:z.enum(phasen).describe('Alles außer „Geplant“ braucht ein Team und eine aktive verantwortliche Person'),
    team:z.string().describe('Name oder id, leer für kein Team'),person:zustaendig}
  const phasePruefen=(alles,p,alt)=>{
    if (!projektstatusGueltig(p,alt,alles.daten)) throw new Hinweis('Dieser Status braucht ein Team und eine aktive verantwortliche Person. Fehlt eines davon, bleibt das Projekt „Geplant“.')
    if (p.team && p.team!==alt?.team && !alles.profil.verwaltung && !alles.daten.teams.find(t=>t.id===p.team).mitglieder.includes(alles.ich)) throw new Hinweis('Du kannst ein Projekt nur einem Team zuordnen, in dem du Mitglied bist.')
    return p
  }
  werkzeug('projekt_erstellen',{title:'Projekt erstellen',description:'Legt ein Projekt an.'+sichtbar,annotations:neu,inputSchema:z.object({titel:titel.max(60),...projekt,ziel:projekt.ziel.describe('Was soll erreicht werden?'),
    symbol:symbol.default('projekte'),phase:projekt.phase.default('Geplant'),team:projekt.team.optional(),person:projekt.person.optional(),aus_entscheidung:z.string().optional().describe('Entschiedene Diskussion, aus der das Projekt folgt')})},async w=>{
    const eigene=randomUUID()
    return speichern('projekte',alles=>phasePruefen(alles,{id:eigene,...w.aus_entscheidung && {frage:entscheidung(alles,w.aus_entscheidung)},titel:w.titel,ziel:w.ziel,symbol:w.symbol,
      phase:phasen.indexOf(w.phase),person:wer(alles,w.person),team:bezug(alles,'teams',w.team)}))
  })
  werkzeug('projekt_bearbeiten',{title:'Projekt bearbeiten',description:'Ändert nur die angegebenen Felder eines Projekts. Für neuen Titel oder neues Ziel vorher lesen und stand mitgeben.'+sichtbar,annotations:aendernd,
    inputSchema:z.object({id,titel:titel.max(60).optional(),...Object.fromEntries(Object.entries(projekt).map(([k,s])=>[k,s.optional()])),stand:pruefstand})},async w=>{
    felder(w,['titel',...Object.keys(projekt)])
    return speichern('projekte',alles=>{
      const p=finden(alles.daten,'projekte',w.id), alt={...p}, {profil,ich,daten}=alles
      const darf=profil.verwaltung || (p.team?daten.teams.find(t=>t.id===p.team)?.mitglieder.includes(ich):!profil.staging || profil.eigeneProjekte?.includes(p.id))
      if (!darf) throw new Hinweis('Dieses Projekt können nur sein Team und die Verwaltung ändern. Ohne Team darf das auch die Person, die es angelegt hat.')
      unveraendert(p,w)
      Object.assign(p,ohneLeere({titel:w.titel,ziel:w.ziel,symbol:w.symbol,phase:w.phase && phasen.indexOf(w.phase),
        person:w.person===undefined?undefined:wer(alles,w.person),team:w.team===undefined?undefined:bezug(alles,'teams',w.team)}))
      if (alt.team && p.team!==alt.team && !profil.verwaltung) throw new Hinweis('Das Team eines Projekts kann nur die Verwaltung wechseln.')
      return phasePruefen(alles,p,alt)
    })
  })

  werkzeug('diskussion_starten',{title:'Diskussion starten',description:'Stellt eine Frage zur Diskussion. Benachrichtigt andere aktive Mitglieder, bei einem Projekt dessen Team und Leitung, je nach Einstellung auch sofort per E-Mail.'+sehen,annotations:neu,
    inputSchema:z.object({titel:titel.describe('Die Frage'),hintergrund:text.default(''),projekt:z.string().optional().describe('Titel oder id'),dateien,...umfrageFeld(umfragen,true)}).strict()},async w=>{
    const {text:grund,bilder}=await anhaengen(w.hintergrund,w.dateien), eigene=randomUUID(), zeit=Date.now()
    return speichern('diskussionen',alles=>({id:eigene,titel:w.titel,grund,...anhang(w),projekt:bezug(alles,'projekte',w.projekt),entwurf:'',person:alles.ich,zeit,beitraege:[],verlauf:[]}),bilder)
  })
  const offene=(alles,wert)=>{
    const f=finden(alles.daten,'diskussionen',wert)
    if (abgeschlossen(f)) throw new Hinweis('Diese Diskussion ist abgeschlossen. Sie muss zuerst wieder geöffnet werden.')
    return f
  }
  werkzeug('beitrag_schreiben',{title:'Beitrag schreiben',description:'Schreibt einen Beitrag in eine offene Diskussion. Löschen geht nur in der Oberfläche, korrigieren mit beitrag_korrigieren.'+sehen,annotations:neu,
    inputSchema:z.object({id,inhalt:text.default(''),antwort_auf:z.number().int().positive().optional().describe('Nummer des Beitrags aus lesen, auf den diese Antwort sich bezieht. Ohne Angabe antwortet sie auf den Ausgangsbeitrag'),dateien,...mitUmfrage}).strict()},async w=>{
    const {text:inhalt,bilder}=await anhaengen(w.inhalt || w.umfrage?.titel || '',w.dateien), zeit=Date.now()
    gefuellt(inhalt)
    return speichern('diskussionen',alles=>{
      const f=offene(alles,w.id)
      if (w.umfrage && f.vorstellung) throw new Hinweis('In Vorstellungen gibt es keine Umfragen.')
      if (w.antwort_auf) nummeriert(f.beitraege,w.antwort_auf)
      f.beitraege.push({person:alles.ich,inhalt,zeit,anzahl:0,zustimmung:[],...anhang(w),...w.antwort_auf && {antwortAuf:w.antwort_auf}})
      f.zeit=zeit
      return f
    },bilder)
  })
  werkzeug('stimme_setzen',{title:'Beitrag bewerten',description:'Bewertet auf ausdrücklichen Wunsch einen Beitrag positiv oder negativ oder entfernt die Bewertung. Keine Teilnahme an Umfragen.',annotations:{...neu,idempotentHint:true},
    inputSchema:z.object({id,beitrag:z.number().int().nonnegative().describe('Nummer der Antwort oder 0 für den Ausgangsbeitrag'),stimme:z.enum(['dafuer','dagegen','zuruecknehmen'])}).strict()},w=>speichern('diskussionen',alles=>{
    const f=offene(alles,w.id), b=w.beitrag?nummeriert(f.beitraege,w.beitrag):f
    for (const [feld,wahl] of [['zustimmung','dafuer'],['ablehnung','dagegen']]) {
      if (w.stimme===wahl) {
        b[feld]??=[]
        if (!b[feld].includes(alles.ich)) b[feld].push(alles.ich)
      } else if (b[feld]?.includes(alles.ich)) {
        // Das leere Feld unterscheidet eine Rücknahme von einem älteren Client.
        b[feld]=b[feld].filter(n=>n!==alles.ich)
      }
    }
    return f
  }))
  werkzeug('diskussion_verfolgen',{title:'Diskussion merken oder abonnieren',description:'Speichert eine Diskussion für später oder abonniert sie. Zu neuen Antworten in abonnierten Diskussionen kommen Hinweise. Eigene Diskussionen und solche mit eigenen Beiträgen sind schon abonniert. Beides sieht nur die angemeldete Person.',annotations:{...neu,idempotentHint:true},
    inputSchema:z.object({id,gemerkt:z.boolean().optional().describe('Im Browser „Speichern“'),abonniert:z.boolean().optional().describe('Im Browser „Abonnieren“')})},async w=>{
    felder(w,['gemerkt','abonniert'])
    const alles=await v.lesen(true), {profil}=alles, f=finden(alles.daten,'diskussionen',w.id)
    for (const [art,aktiv] of [['gemerkt',w.gemerkt],['abos',w.abonniert]]) if (aktiv!==undefined) profil.persoenlich=await persoenlich(profil,{art,id:f.id,aktiv})
    return {id:f.id,gemerkt:gemerkt(alles,f),abonniert:abonniert(alles,f),link:link(v.ursprung,'diskussionen',f)}
  })
  werkzeug('diskussion_umschalten',{title:'Diskussion abschließen oder wieder öffnen',description:'Schließt eine Diskussion ohne Entscheidung ab oder öffnet sie wieder. Das dürfen die fragende Person und die Verwaltung.',annotations:{...aendernd,idempotentHint:true},
    inputSchema:z.object({id,abgeschlossen:z.boolean()})},w=>speichern('diskussionen',alles=>{
    const f=finden(alles.daten,'diskussionen',w.id), {ich,profil}=alles
    if (beschluss(f)) throw new Hinweis('Hier gibt es schon eine Entscheidung. Nutze entscheidung_aufheben, um neu zu diskutieren.')
    if (f.person!==ich && !profil.verwaltung) throw new Hinweis('Das können nur die fragende Person und die Verwaltung.')
    if (abgeschlossen(f)===w.abgeschlossen) throw new Hinweis(`Die Diskussion ist schon ${w.abgeschlossen?'abgeschlossen':'offen'}.`)
    f.zeit=Date.now()
    f.verlauf.push({person:ich,zeit:f.zeit,abgeschlossen:w.abgeschlossen})
    return f
  }))
  werkzeug('entscheidung_festhalten',{title:'Entscheidung festhalten',description:'Hält eine von Menschen getroffene Entscheidung fest und schließt die Diskussion. Nur Verwaltung. Ergebnis und Begründung stammen von der Person, nie aus eigener Abwägung des Agenten.'+sehen,annotations:aendernd,
    inputSchema:z.object({id,ergebnis:z.string().trim().min(1).max(500),begruendung:text.trim().min(1)})},w=>speichern('diskussionen',alles=>{
    const f=finden(alles.daten,'diskussionen',w.id)
    if (!alles.profil.verwaltung) throw new Hinweis('Entscheidungen kann nur die Verwaltung festhalten.')
    if (beschluss(f)) throw new Hinweis('Hier gibt es schon eine Entscheidung: '+beschluss(f).ergebnis)
    f.zeit=Date.now()
    f.verlauf.push({person:alles.ich,zeit:f.zeit,ergebnis:w.ergebnis,grund:w.begruendung})
    return f
  }))
  werkzeug('entscheidung_aufheben',{title:'Entscheidung neu diskutieren',description:'Öffnet eine entschiedene Diskussion wieder. Die frühere Entscheidung bleibt im Verlauf. Nur Verwaltung und nur auf ausdrücklichen Wunsch.',annotations:aendernd,
    inputSchema:z.object({id})},w=>speichern('diskussionen',alles=>{
    const f=finden(alles.daten,'diskussionen',w.id)
    if (!alles.profil.verwaltung) throw new Hinweis('Das kann nur die Verwaltung.')
    if (!beschluss(f)) throw new Hinweis('Zu dieser Diskussion gibt es keine Entscheidung.')
    f.zeit=Date.now()
    f.verlauf.push({person:alles.ich,zeit:f.zeit})
    return f
  }))

  werkzeug('artikel_erstellen',{title:'Artikel erstellen',description:'Legt einen Artikel in der Dokumentation an. Der Text ist Markdown.'+sehen,annotations:neu,inputSchema:z.object({titel,inhalt:text,dateien})},async w=>{
    const {text:inhalt,bilder}=await anhaengen(w.inhalt,w.dateien), eigene=randomUUID(), fassung=randomUUID(), zeit=Date.now()
    gefuellt(inhalt)
    return speichern('artikel',alles=>({id:eigene,fassungen:[{id:fassung,titel:w.titel,inhalt,person:alles.ich,zeit}],kommentare:[]}),bilder)
  })
  werkzeug('artikel_bearbeiten',{title:'Artikel bearbeiten',description:'Speichert eine neue Fassung eines Artikels. Ältere Fassungen bleiben erhalten. Vorher lesen und stand mitgeben. Für kleine Änderungen ersetzungen statt inhalt nutzen.'+sehen,annotations:aendernd,
    inputSchema:z.object({id,stand:z.string().describe('stand aus lesen'),titel:titel.optional(),inhalt:text.optional().describe('Vollständiger neuer Text'),
      ersetzungen:z.array(z.object({alt:z.string().min(1),neu:z.string()})).min(1).max(50).optional().describe('alt muss genau einmal vorkommen'),dateien})},async w=>{
    felder(w,['titel','inhalt','ersetzungen'])
    if (w.inhalt!==undefined && w.ersetzungen) throw new Hinweis('Bitte nur inhalt oder ersetzungen angeben.')
    const {bilder,text:ergaenzt}=await anhaengen(w.inhalt??w.ersetzungen?.map(e=>e.neu).join('\u0000')??'',w.dateien), fassung=randomUUID(), zeit=Date.now()
    const neue=w.ersetzungen && ergaenzt.split('\u0000')
    if (w.dateien?.length && w.inhalt===undefined && !w.ersetzungen) throw new Hinweis('Dateien gehören zum Text. Bitte gib inhalt oder ersetzungen mit an.')
    return speichern('artikel',alles=>{
      const d=finden(alles.daten,'artikel',w.id), bisher=d.fassungen.at(-1)
      unveraendert(d,w,true)
      const inhalt=w.ersetzungen?w.ersetzungen.reduce((t,{alt},i)=>{
        if (t.split(alt).length!==2) throw new Hinweis(`„${alt.slice(0,80)}“ kommt ${t.split(alt).length-1}-mal vor, muss aber genau einmal vorkommen.`)
        return t.replace(alt,()=>neue[i])
      },bisher.inhalt):w.inhalt===undefined?bisher.inhalt:ergaenzt
      gefuellt(inhalt)
      if (inhalt===bisher.inhalt && (w.titel??bisher.titel)===bisher.titel) throw new Hinweis('Der Artikel hat bereits diesen Inhalt.')
      d.fassungen.push({id:fassung,titel:w.titel??bisher.titel,inhalt,person:alles.ich,zeit})
      return d
    },bilder)
  })

  werkzeug('kommentieren',{title:'Kommentieren',description:'Kommentiert eine Aufgabe, einen Artikel oder Feedback. Für Diskussionen beitrag_schreiben nutzen. Videos sind nur bei Feedback möglich. Löschen lässt sich ein Kommentar nicht, korrigieren mit beitrag_korrigieren.'+sehen+agentenhilfe,annotations:neu,
    inputSchema:z.object({bereich:z.enum(['aufgaben','artikel','feedback']),id,inhalt:text.default(''),dateien,...mitUmfrage,
      ...auftraege && {neu_beginnen:z.boolean().optional().describe('Nur mit @mitte: das letzte Ergebnis nicht fortsetzen')}}).strict()},async w=>{
    if (w.umfrage && w.bereich!=='aufgaben') throw new Hinweis('Nur Aufgabenkommentare können eine Umfrage enthalten.')
    const {text:inhalt,bilder}=await anhaengen(w.inhalt || w.umfrage?.titel || '',w.dateien,w.bereich==='feedback'), zeit=Date.now()
    gefuellt(inhalt)
    return speichern(w.bereich,alles=>{
      const e=finden(alles.daten,w.bereich,w.id)
      ;(e.kommentare??=[]).push({person:alles.ich,inhalt,zeit,...anhang(w)})
      return e
    },bilder,w.inhalt.trim()?'kommentar':undefined,undefined,w.neu_beginnen)
  })

  werkzeug('beitrag_korrigieren',{title:'Beitrag oder Kommentar korrigieren',description:'Ersetzt den ganzen Text eines eigenen Beitrags oder Kommentars. Vorher lesen und den stand des Beitrags mitgeben. Der Beitrag zeigt danach, dass er bearbeitet wurde. In Diskussionen geht das nur, solange sie offen sind. Ihr Ausgangsbeitrag bleibt unverändert.'+sehen,annotations:aendernd,
    inputSchema:z.object({bereich:z.enum(['diskussionen','aufgaben','artikel','feedback']),id,beitrag:z.number().int().positive().describe('Nummer des Beitrags oder Kommentars aus lesen'),
      stand:z.string().describe('stand dieses Beitrags aus lesen'),inhalt:text.describe('Der vollständige neue Text'),dateien})},async w=>{
    const {text:inhalt,bilder}=await anhaengen(w.inhalt,w.dateien,w.bereich==='feedback'), diskussion=w.bereich==='diskussionen'
    gefuellt(inhalt)
    return speichern(w.bereich,alles=>{
      const e=diskussion?offene(alles,w.id):finden(alles.daten,w.bereich,w.id), b=nummeriert(diskussion?e.beitraege:e.kommentare||[],w.beitrag)
      if (b.person!==alles.ich) throw new Hinweis('Du kannst nur eigene Beiträge und Kommentare korrigieren.')
      unveraendert(b,w,true)
      if (inhalt===b.inhalt) throw new Hinweis('Der Beitrag hat bereits diesen Inhalt.')
      Object.assign(b,{inhalt,bearbeitet:true})
      return e
    },bilder)
  })

  const teamname=titel.max(48)
  const mitglieder=(alles,namen)=>[...new Set(namen.map(n=>person(alles,n)))]
  const freierName=(alles,name,eigene)=>{
    if (alles.daten.teams.some(t=>t.id!==eigene && schlicht(t.name)===schlicht(name))) throw new Hinweis('Ein Team mit diesem Namen gibt es schon.')
  }
  werkzeug('team_erstellen',{title:'Team erstellen',description:'Legt ein Team an. Die angemeldete Person muss unter mitglieder stehen, außer die Verwaltung legt das Team für andere an.'+sichtbar,annotations:neu,
    inputSchema:z.object({name:teamname,mitglieder:z.array(z.string()).min(1).describe('Namen, „ich“ für die eigene Person')})},w=>{
    const eigene=randomUUID()
    return speichern('teams',alles=>{
      freierName(alles,w.name,eigene)
      const namen=mitglieder(alles,w.mitglieder)
      if (!namen.includes(alles.ich) && !alles.profil.verwaltung) throw new Hinweis('Du musst selbst zum Team gehören. Ergänze „ich“.')
      return {id:eigene,name:w.name,mitglieder:namen}
    })
  })
  werkzeug('team_bearbeiten',{title:'Team bearbeiten',description:'Benennt ein Team um, nimmt Mitglieder auf oder entfernt sie. Das dürfen Mitglieder des Teams und die Verwaltung.'+sichtbar,annotations:aendernd,
    inputSchema:z.object({id,name:teamname.optional(),aufnehmen:z.array(z.string()).optional(),entfernen:z.array(z.string()).optional()})},w=>{
    felder(w,['name','aufnehmen','entfernen'])
    return speichern('teams',alles=>{
      const t=finden(alles.daten,'teams',w.id)
      if (!alles.profil.verwaltung && !t.mitglieder.includes(alles.ich)) throw new Hinweis('Dieses Team können nur seine Mitglieder und die Verwaltung ändern.')
      if (w.name) freierName(alles,w.name,t.id)
      const weg=mitglieder(alles,w.entfernen||[])
      const namen=[...new Set([...t.mitglieder,...mitglieder(alles,w.aufnehmen||[])])].filter(n=>!weg.includes(n))
      if (!namen.length) throw new Hinweis('Ein Team braucht mindestens ein Mitglied.')
      return Object.assign(t,{name:w.name??t.name,mitglieder:namen})
    })
  })

  werkzeug('feedback_erstellen',{title:'Feedback geben',description:'Meldet einen Fehler in MITTE OS oder schlägt eine Verbesserung vor. Bilder und Videos sind möglich.'+sehen,annotations:neu,
    inputSchema:z.object({art:z.enum(['fehler','wunsch']),titel,inhalt:text,dateien})},async w=>{
    const {text:inhalt,bilder}=await anhaengen(w.inhalt,w.dateien,true), eigene=randomUUID(), zeit=Date.now()
    gefuellt(inhalt)
    return speichern('feedback',alles=>({id:eigene,titel:w.titel,person:alles.ich,zeit,art:w.art,inhalt,erledigt:false,kommentare:[]}),bilder)
  })
  werkzeug('feedback_abschliessen',{title:'Feedback abschließen oder wieder öffnen',description:'Markiert Feedback als erledigt oder wieder als offen. Das dürfen die meldende Person und die Verwaltung.',annotations:{...aendernd,idempotentHint:true},
    inputSchema:z.object({id,erledigt:z.boolean()})},w=>speichern('feedback',alles=>{
    const f=finden(alles.daten,'feedback',w.id)
    if (f.person!==alles.ich && !alles.profil.verwaltung) throw new Hinweis('Das können nur die meldende Person und die Verwaltung.')
    return Object.assign(f,{erledigt:w.erledigt})
  }))

  werkzeug('nachricht_senden',{title:'Nachricht senden',description:'Sendet eine private Nachricht an ein Mitglied oder eine Gruppe im Namen der angemeldeten Person. Sie lässt sich nicht zurückholen. Eine Gruppe besteht aus genau den genannten Personen. Andere Namen beginnen ein neues Gespräch.',annotations:neu,
    inputSchema:z.object({an:z.string().min(1).describe('Name des Mitglieds, bei Gruppen alle anderen Namen, getrennt durch Kommas'),inhalt:text.default(''),dateien,...umfrageFeld(chatUmfragen)}).strict()},async w=>{
    const {text:inhalt,bilder}=await anhaengen(w.inhalt || w.umfrage?.titel || '',w.dateien), eigene=randomUUID(), zeit=Date.now()
    gefuellt(inhalt)
    const {ergebnis:an,...danach}=await v.schreiben(alles=>{
      const an=gegenueber(alles,w.an), gesperrt=[an].flat().filter(name=>!alles.daten.konten.some(k=>k.name===name && k.status==='aktiv'))
      if (an===alles.ich) throw new Hinweis('Du kannst dir nicht selbst schreiben.')
      if (gesperrt.length) throw new Hinweis('Nachrichten gehen nur an aktive Mitglieder. Nicht aktiv: '+gesperrt.join(', ')+'.')
      return {eintraege:[['nachrichten',{id:eigene,von:alles.ich,an,inhalt,zeit,gelesen:[],...anhang(w)}]],ergebnis:an}
    },bilder)
    return {gesendet:true,an,link:gespraeche(danach,v.ursprung).find(g=>dieselbe(g.mit,an)).link}
  })
  werkzeug('nachrichten_gelesen',{title:'Nachrichten als gelesen markieren',description:'Markiert die Nachrichten aus einem Gespräch als gelesen. Nur auf Wunsch der Person.',annotations:{...neu,idempotentHint:true},
    inputSchema:z.object({von:z.string().min(1).describe('Name des Mitglieds, bei Gruppen alle anderen Namen, getrennt durch Kommas')})},async w=>{
    const alles=await v.lesen(true), mit=gegenueber(alles,w.von)
    if (Array.isArray(mit)) {
      const gruppe=eigeneNachrichten(alles).filter(n=>dieselbe(runde(n,alles.ich),mit)), offen=gespraeche(alles,v.ursprung).find(g=>dieselbe(g.mit,mit))?.ungelesen
      if (!gruppe.length) throw new Hinweis('Mit genau diesen Mitgliedern gibt es kein Gruppengespräch. auflisten zeigt alle Gespräche.')
      // MITTE OS zählt je Gruppe die eingegangenen Nachrichten. Die erste Nachricht kennzeichnet die Gruppe.
      if (offen) await persoenlich(alles.profil,{art:'gruppe',start:gruppe[0].id,anzahl:gruppe.filter(n=>n.von!==alles.ich).length})
      return {markiert:offen,weiterhin_ungelesen:0}
    }
    const {ergebnis}=await v.schreiben(alles=>{
      const alle=ungelesen(alles).filter(n=>n.von===mit), jetzt=alle.slice(0,100)
      for (const n of jetzt) n.gelesen=[alles.ich]
      return {eintraege:jetzt.map(n=>['nachrichten',n]),ergebnis:{markiert:jetzt.length,weiterhin_ungelesen:alle.length-jetzt.length}}
    })
    return ergebnis
  })

  werkzeug('profil_bearbeiten',{title:'Eigenes Profil bearbeiten',description:'Ändert Ort, Beitrag, Foto oder Kontaktangaben im eigenen Profil. Ein leerer Text entfernt eine Kontaktangabe. Alle Mitglieder sehen diese Angaben. Kontaktangaben nur eintragen, wenn die Person sie selbst genannt hat.',annotations:{...aendernd,idempotentHint:true},
    inputSchema:z.object({ort:z.string().trim().min(1).max(60).optional(),beitrag:z.string().max(300).optional().describe('Wo möchte die Person unterstützen?'),foto:z.string().optional().describe('Vollständiger Pfad zu JPEG, PNG oder WebP'),
      ...Object.fromEntries(kontaktfelder.map(feld=>[feld,z.string().max(2048).optional().describe(kontakthilfe[feld] || 'Profilname oder Link zum Profil')]))})},async w=>{
    felder(w,['ort','beitrag','foto',...kontaktfelder])
    const {daten,profil,ich}=await v.lesen(true), k=daten.konten.find(k=>k.name===ich)||{}, formular=new FormData()
    // Der Dienst vergleicht die alten Werte und schützt so Änderungen aus einem anderen Fenster.
    if (w.ort!==undefined) { formular.set('ort',w.ort); formular.set('alterOrt',k.ort||'') }
    if (w.beitrag!==undefined) { formular.set('beitrag',w.beitrag); formular.set('alterBeitrag',k.beitrag||'') }
    for (const feld of kontaktfelder) if (w[feld]!==undefined) {
      formular.set(feld,w[feld])
      formular.set('bisher-'+feld,k.kontakt?.[feld]||'')
    }
    if (w.foto) {
      const {format,inhalt}=await datei(w.foto,['image/jpeg','image/png','image/webp'])
      formular.set('foto',new Blob([inhalt],{type:format}),'profilbild')
      formular.set('altesFoto',k.foto||'')
    }
    const {ort,beitrag,kontakt}=await (await v.holen('/api/profil',{method:'PUT',profil,body:formular})).json()
    v.vergessen()
    return {gespeichert:true,ort,beitrag,kontakt,foto_geaendert:!!w.foto}
  })
  werkzeug('mailvorschau_setzen',{title:'Vorschau in E-Mails einstellen',description:'Legt fest, ob Hinweise per E-Mail einen Auszug des Inhalts zeigen.',annotations:{...aendernd,idempotentHint:true},inputSchema:z.object({aktiv:z.boolean()})},async({aktiv})=>{
    const profil=await nurLinkdienst()
    await v.holen('/api/mailvorschau',{method:'PUT',profil,body:JSON.stringify({aktiv}),headers:{'Content-Type':'application/json'}})
    v.vergessen()
    return {mailvorschau:aktiv}
  })

  const mail=z.email().max(254)
  werkzeug('einladung_senden',{title:'Per E-Mail einladen',description:'Sendet sofort eine Einladung per E-Mail im Namen der angemeldeten Person. Nur an eine Adresse, die die Person selbst genannt hat.',annotations:{...aendernd,openWorldHint:true},inputSchema:z.object({mail})},async w=>{
    const profil=await nurLinkdienst()
    await v.holen('/api/einladung',{method:'POST',profil,body:new URLSearchParams({mail:w.mail})})
    return {angenommen:true,mail:w.mail,hinweis:'Aus Datenschutzgründen verrät MITTE OS nicht, ob die Adresse schon bekannt war.'}
  })
  werkzeug('einladungslink_abrufen',{title:'Einladungslink abrufen',description:'Zeigt den persönlichen Einladungslink und die Personen, die darüber beigetreten sind. Beim ersten Abruf entsteht der Link. Wer ihn kennt, kann sich registrieren. Deshalb nicht veröffentlichen.',annotations:{...neu,idempotentHint:true},inputSchema:z.object({})},async()=>
    (await v.holen('/api/einladungslink',{method:'POST',profil:await nurLinkdienst(),body:new URLSearchParams()})).json())
  werkzeug('einladungslink_ersetzen',{title:'Einladungslink ersetzen',description:'Ersetzt den persönlichen Einladungslink. Der alte Link und darüber begonnene Registrierungen werden sofort ungültig.',annotations:aendernd,
    inputSchema:z.object({link:z.string().regex(/#[\w-]{32}$/).describe('Der bisherige Link aus einladungslink_abrufen')})},async w=>
    (await v.holen('/api/einladungslink',{method:'POST',profil:await nurLinkdienst(),body:new URLSearchParams({ersetzen:w.link.split('#')[1]})})).json())
  werkzeug('zugang_aendern',{title:'Zugang ändern',description:'Nur Verwaltung: gibt eine E-Mail-Adresse frei (ohne eine E-Mail zu senden), sperrt ein Konto oder aktiviert es wieder. Sperren beendet den Zugang sofort.',annotations:aendernd,
    inputSchema:z.object({mail,aktion:z.enum(['freigeben','sperren','aktivieren'])})},async w=>{
    const passend=async()=>(await zugaenge(v)).filter(k=>schlicht(k.mail)===schlicht(w.mail)), [konto,...weitere]=await passend()
    if (weitere.length) throw new Hinweis('Diese Adresse lässt sich nicht eindeutig zuordnen. Bitte nutze die Verwaltung im Browser: '+v.ursprung+'/verwaltung')
    if (w.aktion==='freigeben') {
      if (konto) throw new Hinweis('Diese Adresse ist schon freigegeben.')
    } else {
      if (!konto) throw new Hinweis('Diese Adresse hat keinen Zugang.')
      if (!konto.id) throw new Hinweis('Den eigenen Zugang kannst du nicht ändern.')
      if (konto.gesperrt===(w.aktion==='sperren')) throw new Hinweis(`Der Zugang ist schon ${konto.gesperrt?'gesperrt':'aktiv'}.`)
    }
    await v.holen('/verwaltung',{method:'POST',body:new URLSearchParams(w.aktion==='freigeben'?{aktion:'einladen',mail:w.mail}:{aktion:w.aktion,id:konto.id})})
    v.vergessen()
    const [danach]=await passend()
    if (!danach || danach.gesperrt!==(w.aktion==='sperren')) throw new Hinweis('MITTE OS hat die Änderung nicht übernommen. Bitte prüfe die Verwaltung im Browser.')
    return {zugang:danach}
  })
}

const sammlung={aufgaben:'aufgaben',projekte:'projekte',diskussionen:'fragen',artikel:'dokumente',teams:'teams',feedback:'feedback'}
const ohneLeere=o=>Object.fromEntries(Object.entries(o).filter(([,w])=>w!==undefined))
function felder(w,namen) {
  if (namen.every(n=>w[n]===undefined)) throw new Hinweis(`Bitte gib mindestens ein Feld an: ${namen.join(', ')}.`)
}
function gefuellt(inhalt) {
  if (!inhalt.trim()) throw new Hinweis('Der Text ist leer.')
}
function nummeriert(liste,nummer) {
  if (!liste[nummer-1]) throw new Hinweis(`Beitrag ${nummer} gibt es nicht. Anzahl der Beiträge: ${liste.length}.`)
  if (liste[nummer-1].geloescht) throw new Hinweis(`Beitrag ${nummer} wurde gelöscht.`)
  return liste[nummer-1]
}
// Niemand soll einen Text überschreiben, den die Person oder der Agent nicht gesehen hat.
function unveraendert(e,w,immer=false) {
  if (!immer && w.titel===undefined && w.inhalt===undefined && w.ziel===undefined) return
  if (!w.stand) throw new Hinweis('Bitte lies den Eintrag zuerst und gib seinen stand mit.')
  if (w.stand!==stand(e)) throw new Hinweis('Titel oder Text wurden inzwischen geändert. Bitte lies den Eintrag neu und übernimm deine Änderung in die aktuelle Fassung.')
}
