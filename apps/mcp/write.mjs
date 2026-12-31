import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { mentionedAccounts } from '../api/notifications.mjs'
import { contactFields } from '../api/contact.mjs'
import { projectStatusValid } from '../api/project-status.mjs'
import { taskStatusValid } from '../api/task-status.mjs'
import { Notice } from './session.mjs'
import { completed, subscribed, resolution, code, same, ownMessages, find, counterpart, remembered, conversations, link, person, phases, round, plain, state, unread } from './presentation.mjs'
import { append, file } from './files.mjs'
import { attachment, pollField } from './polls.mjs'
import { accesses } from './read.mjs'

const id=z.string().min(1).describe('id oder genauer Titel')
const text=z.string().max(100000)
const title=z.string().trim().min(1).max(160)
const files=z.array(z.string()).max(20).optional().describe('Vollständige Pfade zu Bildern. Im Text mit ![Beschreibung](datei:1) platzieren, sonst stehen sie am Ende')
const testState=z.string().optional().describe('stand aus lesen. Nötig, wenn Titel oder Text geändert werden')
const icon=z.enum(['projekte','maske','code','produkt','forschung','vergleich','daten','wolke','buch','diskussion','teams','zugang','finanzen','ort','post','einstellungen'])
const responsible=z.string().describe('Name oder „ich“, leer für niemanden')
const contactHelp={telefon:'Telefonnummer mit 5 bis 15 Ziffern',kontaktmail:'E-Mail-Adresse für den Kontakt, unabhängig von der Anmeldung',webseite1:'Link zu einer Website',webseite2:'Link zu einer weiteren Website'}
const fresh={readOnlyHint:false,destructiveHint:false,idempotentHint:false}
const changing={readOnlyHint:false,destructiveHint:true,idempotentHint:false}
const see=' Erscheint sofort für alle Mitglieder unter dem Namen der angemeldeten Person.'
const visible=' Ist sofort für alle Mitglieder sichtbar.'

export function writeTools(tool,{v,umfragen: polls,chatUmfragen: chatPolls}) {
  const withPoll=pollField(polls)
  // Shows the stored entry as briefly as possible.
  const save=async(area,change,images)=>{
    const {ergebnis:e,nummern: numbers}=await v.schreiben(everything=>{
      const e=change(everything)
      return {eintraege:[[collection[area],e]],ergebnis:e}
    },images)
    return {gespeichert:true,...area==='aufgaben' && {code:code({nummer:numbers[e.id]??e.nummer})},id:e.id,link:link(v.ursprung,area,e)}
  }
  const reference=(everything,area,value)=>value?find(everything.daten,area,value).id:''
  // A request passes on the whole history. The person decides that in the interface.
  const withoutBots=(everything,content,receivers=[])=>{
    const meant=mentionedAccounts(content,everything.daten.konten)
    if (everything.daten.konten.some(k=>k.bot && (receivers.includes(k.name) || meant.has(k.konto)))) throw new Notice('Bots beauftragt die Person selbst in MITTE OS. Es wurde nichts gesendet.')
  }
  const who=(everything,value)=>value?person(everything,value):''
  const decision=(everything,value)=>{
    const f=find(everything.daten,'diskussionen',value)
    if (!resolution(f)) throw new Notice('Zu dieser Diskussion gibt es noch keine Entscheidung.')
    return f.id
  }
  const personal=async(profile,command)=>{
    try { return await (await v.holen('/api/persoenlich',{method:'PUT',profil: profile,body:JSON.stringify(command),headers:{'Content-Type':'application/json'}})).json() }
    finally { v.forget() }
  }
  const onlyLinkService=async()=>{
    const {profil: profile}=await v.lesen()
    if (!profile.staging) throw new Notice('Der lokale Prototyp kann das nicht.')
    return profile
  }

  const release=z.string().optional().describe('Version aus dem Projekt, z. B. v0.4, leer für keine Zuordnung. Beim Projektwechsel entfällt die bisherige Zuordnung.')
  const releaseId=(everything,project,value)=>{
    if (!value) return ''
    const r=everything.daten.projekte.find(p=>p.id===project)?.releases?.find(r=>r.version===value || r.id===value)
    if (!r) throw new Notice('Dieses Release gibt es in diesem Projekt nicht. Lies zuerst die Releases des Projekts.')
    return r.id
  }
  const taskStatus=z.enum(['offen','arbeit','fertig','abgelehnt']).describe('Für „arbeit“ muss eine aktive Person zugewiesen sein. Status und Person lassen sich gemeinsam ändern.')
  const checkTask=(everything,a,old)=>{
    if (!taskStatusValid(a,old,everything.daten)) throw new Notice('„In Arbeit“ braucht eine verantwortliche Person. Gib person an oder ändere den Status auf „offen“ oder „fertig“.')
    return a
  }
  tool('aufgabe_erstellen',{title:'Aufgabe erstellen',description:'Legt eine Aufgabe an.'+see,annotations:fresh,inputSchema:z.object({
    titel: title,inhalt:text.default(''),projekt:z.string().optional().describe('Titel oder id'),person:responsible.optional(),prioritaet:z.enum(['hoch','normal','niedrig']).default('normal'),
    release,status:taskStatus.default('offen'),aus_entscheidung:z.string().optional().describe('Entschiedene Diskussion, aus der die Aufgabe folgt'),dateien: files,...withPoll}).strict()},async w=>{
    const {text:content,bilder: images}=await append(w.inhalt,w.dateien), own=randomUUID()
    return save('aufgaben',everything=>{
      const project=reference(everything,'projekte',w.projekt)
      return checkTask(everything,{id:own,nummer:Math.max(0,...everything.daten.aufgaben.map(a=>a.nummer))+1,titel:w.titel,inhalt: content,person:who(everything,w.person),erstelltVon:everything.ich,...attachment(w),
        projekt: project,release:releaseId(everything,project,w.release),prioritaet:w.prioritaet,status:w.status,fertig:w.status==='fertig',...w.aus_entscheidung && {frage:decision(everything,w.aus_entscheidung)},kommentare:[]})
    },images)
  })
  tool('aufgabe_bearbeiten',{title:'Aufgabe bearbeiten',description:'Ändert nur die angegebenen Felder einer Aufgabe. Für neuen Titel, Inhalt oder eine neue Umfrage vorher lesen und stand mitgeben.'+visible,annotations:changing,inputSchema:z.object({
    id:z.string().min(1).describe('„MIT-12“, id oder genauer Titel'),titel:title.optional(),inhalt:text.optional(),projekt:z.string().optional().describe('Titel oder id, leer für kein Projekt'),person:responsible.optional(),
    release,prioritaet:z.enum(['hoch','normal','niedrig']).optional(),status:taskStatus.optional(),stand:testState,dateien: files,...withPoll}).strict()},async w=>{
    fields(w,['titel','inhalt','projekt','release','person','prioritaet','status','umfrage'])
    if (w.dateien?.length && w.inhalt===undefined) throw new Notice('Dateien gehören zum Inhalt. Bitte gib inhalt mit an oder nutze kommentieren.')
    const {text:content,bilder: images}=await append(w.inhalt??'',w.dateien)
    return save('aufgaben',everything=>{
      const a=find(everything.daten,'aufgaben',w.id)
      if (w.umfrage && a.umfrage) throw new Notice('Diese Aufgabe hat bereits eine Umfrage.')
      unchanged(a,w,!!w.umfrage)
      const fresh=withoutEmpty({...attachment(w),titel:w.titel,inhalt:w.inhalt===undefined?undefined:content,prioritaet:w.prioritaet,status:w.status,
        projekt:w.projekt===undefined?undefined:reference(everything,'projekte',w.projekt),person:w.person===undefined?undefined:who(everything,w.person),fertig:w.status && w.status==='fertig'})
      if (w.release!==undefined || (fresh.projekt!==undefined && fresh.projekt!==a.projekt)) {
        fresh.release=releaseId(everything,fresh.projekt??a.projekt,w.release)
      }
      checkTask(everything,{...a,...fresh},a)
      return Object.assign(a,fresh)
    },images)
  })

  const project={ziel:text,symbol: icon,phase:z.enum(phases).describe('Alles außer „Geplant“ braucht ein Team und eine aktive verantwortliche Person'),
    team:z.string().describe('Name oder id, leer für kein Team'),person:responsible}
  const checkPhase=(everything,p,old)=>{
    if (!projectStatusValid(p,old,everything.daten)) throw new Notice('Dieser Status braucht ein Team und eine aktive verantwortliche Person. Fehlt eines davon, bleibt das Projekt „Geplant“.')
    if (p.team && p.team!==old?.team && !everything.profil.verwaltung && !everything.daten.teams.find(t=>t.id===p.team).mitglieder.includes(everything.ich)) throw new Notice('Du kannst ein Projekt nur einem Team zuordnen, in dem du Mitglied bist.')
    return p
  }
  tool('projekt_erstellen',{title:'Projekt erstellen',description:'Legt ein Projekt an.'+visible,annotations:fresh,inputSchema:z.object({titel:title.max(60),...project,ziel:project.ziel.describe('Was soll erreicht werden?'),
    symbol:icon.default('projekte'),phase:project.phase.default('Geplant'),team:project.team.optional(),person:project.person.optional(),aus_entscheidung:z.string().optional().describe('Entschiedene Diskussion, aus der das Projekt folgt')})},async w=>{
    const own=randomUUID()
    return save('projekte',everything=>checkPhase(everything,{id:own,...w.aus_entscheidung && {frage:decision(everything,w.aus_entscheidung)},titel:w.titel,ziel:w.ziel,symbol:w.symbol,
      phase:phases.indexOf(w.phase),person:who(everything,w.person),team:reference(everything,'teams',w.team)}))
  })
  tool('projekt_bearbeiten',{title:'Projekt bearbeiten',description:'Ändert nur die angegebenen Felder eines Projekts. Für neuen Titel oder neues Ziel vorher lesen und stand mitgeben.'+visible,annotations:changing,
    inputSchema:z.object({id,titel:title.max(60).optional(),...Object.fromEntries(Object.entries(project).map(([k,s])=>[k,s.optional()])),stand:testState})},async w=>{
    fields(w,['titel',...Object.keys(project)])
    return save('projekte',everything=>{
      const p=find(everything.daten,'projekte',w.id), old={...p}, {profil: profile,ich: me,daten: data}=everything
      const may=profile.verwaltung || (p.team?data.teams.find(t=>t.id===p.team)?.mitglieder.includes(me):!profile.staging || profile.eigeneProjekte?.includes(p.id))
      if (!may) throw new Notice('Dieses Projekt können nur sein Team und die Verwaltung ändern. Ohne Team darf das auch die Person, die es angelegt hat.')
      unchanged(p,w)
      Object.assign(p,withoutEmpty({titel:w.titel,ziel:w.ziel,symbol:w.symbol,phase:w.phase && phases.indexOf(w.phase),
        person:w.person===undefined?undefined:who(everything,w.person),team:w.team===undefined?undefined:reference(everything,'teams',w.team)}))
      if (old.team && p.team!==old.team && !profile.verwaltung) throw new Notice('Das Team eines Projekts kann nur die Verwaltung wechseln.')
      return checkPhase(everything,p,old)
    })
  })

  tool('diskussion_starten',{title:'Diskussion starten',description:'Stellt eine Frage zur Diskussion. Benachrichtigt andere aktive Mitglieder, bei einem Projekt dessen Team und Leitung, je nach Einstellung auch sofort per E-Mail.'+see,annotations:fresh,
    inputSchema:z.object({titel:title.describe('Die Frage'),hintergrund:text.default(''),projekt:z.string().optional().describe('Titel oder id'),dateien: files,...pollField(polls,true)}).strict()},async w=>{
    const {text:reason,bilder: images}=await append(w.hintergrund,w.dateien), own=randomUUID(), time=Date.now()
    return save('diskussionen',everything=>{
      withoutBots(everything,w.titel+'\n'+reason)
      return {id:own,titel:w.titel,grund: reason,...attachment(w),projekt:reference(everything,'projekte',w.projekt),entwurf:'',person:everything.ich,zeit: time,beitraege:[],verlauf:[]}
    },images)
  })
  const openItems=(everything,value)=>{
    const f=find(everything.daten,'diskussionen',value)
    if (completed(f)) throw new Notice('Diese Diskussion ist abgeschlossen. Sie muss zuerst wieder geöffnet werden.')
    return f
  }
  tool('beitrag_schreiben',{title:'Beitrag schreiben',description:'Schreibt einen Beitrag in eine offene Diskussion. Löschen geht nur in der Oberfläche, korrigieren mit beitrag_korrigieren. Bots lassen sich hier nicht beauftragen. Liest ein Bot in der Diskussion mit, kann auch dieser Beitrag an seinen Dienst gehen.'+see,annotations:fresh,
    inputSchema:z.object({id,inhalt:text.default(''),antwort_auf:z.number().int().positive().optional().describe('Nummer des Beitrags aus lesen, auf den diese Antwort sich bezieht. Ohne Angabe antwortet sie auf den Ausgangsbeitrag'),dateien: files,...withPoll}).strict()},async w=>{
    const {text:content,bilder: images}=await append(w.inhalt || w.umfrage?.titel || '',w.dateien), time=Date.now()
    filled(content)
    return save('diskussionen',everything=>{
      const f=openItems(everything,w.id)
      withoutBots(everything,content)
      if (w.umfrage && f.vorstellung) throw new Notice('In Vorstellungen gibt es keine Umfragen.')
      if (w.antwort_auf) numbered(f.beitraege,w.antwort_auf)
      f.beitraege.push({person:everything.ich,inhalt: content,zeit: time,anzahl:0,zustimmung:[],...attachment(w),...w.antwort_auf && {antwortAuf:w.antwort_auf}})
      f.zeit=time
      return f
    },images)
  })
  tool('stimme_setzen',{title:'Beitrag bewerten',description:'Bewertet auf ausdrücklichen Wunsch einen Beitrag positiv oder negativ oder entfernt die Bewertung. Keine Teilnahme an Umfragen.',annotations:{...fresh,idempotentHint:true},
    inputSchema:z.object({id,beitrag:z.number().int().nonnegative().describe('Nummer der Antwort oder 0 für den Ausgangsbeitrag'),stimme:z.enum(['dafuer','dagegen','zuruecknehmen'])}).strict()},w=>save('diskussionen',everything=>{
    const f=openItems(everything,w.id), b=w.beitrag?numbered(f.beitraege,w.beitrag):f
    for (const [field,choice] of [['zustimmung','dafuer'],['ablehnung','dagegen']]) {
      if (w.stimme===choice) {
        b[field]??=[]
        if (!b[field].includes(everything.ich)) b[field].push(everything.ich)
      } else if (b[field]?.includes(everything.ich)) {
        // The empty field distinguishes a withdrawal from an older client.
        b[field]=b[field].filter(n=>n!==everything.ich)
      }
    }
    return f
  }))
  tool('diskussion_verfolgen',{title:'Diskussion merken oder abonnieren',description:'Speichert eine Diskussion für später oder abonniert sie. Zu neuen Antworten in abonnierten Diskussionen kommen Hinweise. Eigene Diskussionen und solche mit eigenen Beiträgen sind schon abonniert. Beides sieht nur die angemeldete Person.',annotations:{...fresh,idempotentHint:true},
    inputSchema:z.object({id,gemerkt:z.boolean().optional().describe('Im Browser „Speichern“'),abonniert:z.boolean().optional().describe('Im Browser „Abonnieren“')})},async w=>{
    fields(w,['gemerkt','abonniert'])
    const everything=await v.lesen(true), {profil: profile}=everything, f=find(everything.daten,'diskussionen',w.id)
    for (const [kind,active] of [['gemerkt',w.gemerkt],['abos',w.abonniert]]) if (active!==undefined) profile.persoenlich=await personal(profile,{art: kind,id:f.id,aktiv: active})
    return {id:f.id,gemerkt:remembered(everything,f),abonniert:subscribed(everything,f),link:link(v.ursprung,'diskussionen',f)}
  })
  tool('diskussion_umschalten',{title:'Diskussion abschließen oder wieder öffnen',description:'Schließt eine Diskussion ohne Entscheidung ab oder öffnet sie wieder. Das dürfen die fragende Person und die Verwaltung.',annotations:{...changing,idempotentHint:true},
    inputSchema:z.object({id,abgeschlossen:z.boolean()})},w=>save('diskussionen',everything=>{
    const f=find(everything.daten,'diskussionen',w.id), {ich: me,profil: profile}=everything
    if (resolution(f)) throw new Notice('Hier gibt es schon eine Entscheidung. Nutze entscheidung_aufheben, um neu zu diskutieren.')
    if (f.person!==me && !profile.verwaltung) throw new Notice('Das können nur die fragende Person und die Verwaltung.')
    if (completed(f)===w.abgeschlossen) throw new Notice(`Die Diskussion ist schon ${w.abgeschlossen?'abgeschlossen':'offen'}.`)
    f.zeit=Date.now()
    f.verlauf.push({person:me,zeit:f.zeit,abgeschlossen:w.abgeschlossen})
    return f
  }))
  tool('entscheidung_festhalten',{title:'Entscheidung festhalten',description:'Hält eine von Menschen getroffene Entscheidung fest und schließt die Diskussion. Nur Verwaltung. Ergebnis und Begründung stammen von der Person, nie aus eigener Abwägung des Agenten.'+see,annotations:changing,
    inputSchema:z.object({id,ergebnis:z.string().trim().min(1).max(500),begruendung:text.trim().min(1)})},w=>save('diskussionen',everything=>{
    const f=find(everything.daten,'diskussionen',w.id)
    if (!everything.profil.verwaltung) throw new Notice('Entscheidungen kann nur die Verwaltung festhalten.')
    if (resolution(f)) throw new Notice('Hier gibt es schon eine Entscheidung: '+resolution(f).ergebnis)
    f.zeit=Date.now()
    f.verlauf.push({person:everything.ich,zeit:f.zeit,ergebnis:w.ergebnis,grund:w.begruendung})
    return f
  }))
  tool('entscheidung_aufheben',{title:'Entscheidung neu diskutieren',description:'Öffnet eine entschiedene Diskussion wieder. Die frühere Entscheidung bleibt im Verlauf. Nur Verwaltung und nur auf ausdrücklichen Wunsch.',annotations:changing,
    inputSchema:z.object({id})},w=>save('diskussionen',everything=>{
    const f=find(everything.daten,'diskussionen',w.id)
    if (!everything.profil.verwaltung) throw new Notice('Das kann nur die Verwaltung.')
    if (!resolution(f)) throw new Notice('Zu dieser Diskussion gibt es keine Entscheidung.')
    f.zeit=Date.now()
    f.verlauf.push({person:everything.ich,zeit:f.zeit})
    return f
  }))

  tool('artikel_erstellen',{title:'Artikel erstellen',description:'Legt einen Artikel in der Dokumentation an. Der Text ist Markdown.'+see,annotations:fresh,inputSchema:z.object({titel: title,inhalt:text,dateien: files})},async w=>{
    const {text:content,bilder: images}=await append(w.inhalt,w.dateien), own=randomUUID(), revision=randomUUID(), time=Date.now()
    filled(content)
    return save('artikel',everything=>({id:own,fassungen:[{id:revision,titel:w.titel,inhalt: content,person:everything.ich,zeit: time}],kommentare:[]}),images)
  })
  tool('artikel_bearbeiten',{title:'Artikel bearbeiten',description:'Speichert eine neue Fassung eines Artikels. Ältere Fassungen bleiben erhalten. Vorher lesen und stand mitgeben. Für kleine Änderungen ersetzungen statt inhalt nutzen.'+see,annotations:changing,
    inputSchema:z.object({id,stand:z.string().describe('stand aus lesen'),titel:title.optional(),inhalt:text.optional().describe('Vollständiger neuer Text'),
      ersetzungen:z.array(z.object({alt:z.string().min(1),neu:z.string()})).min(1).max(50).optional().describe('alt muss genau einmal vorkommen'),dateien: files})},async w=>{
    fields(w,['titel','inhalt','ersetzungen'])
    if (w.inhalt!==undefined && w.ersetzungen) throw new Notice('Bitte nur inhalt oder ersetzungen angeben.')
    const {bilder: images,text:supplemented}=await append(w.inhalt??w.ersetzungen?.map(e=>e.neu).join('\u0000')??'',w.dateien), revision=randomUUID(), time=Date.now()
    const fresh=w.ersetzungen && supplemented.split('\u0000')
    if (w.dateien?.length && w.inhalt===undefined && !w.ersetzungen) throw new Notice('Dateien gehören zum Text. Bitte gib inhalt oder ersetzungen mit an.')
    return save('artikel',everything=>{
      const d=find(everything.daten,'artikel',w.id), previous=d.fassungen.at(-1)
      unchanged(d,w,true)
      const content=w.ersetzungen?w.ersetzungen.reduce((t,{alt: old},i)=>{
        if (t.split(old).length!==2) throw new Notice(`„${old.slice(0,80)}“ kommt ${t.split(old).length-1}-mal vor, muss aber genau einmal vorkommen.`)
        return t.replace(old,()=>fresh[i])
      },previous.inhalt):w.inhalt===undefined?previous.inhalt:supplemented
      filled(content)
      if (content===previous.inhalt && (w.titel??previous.titel)===previous.titel) throw new Notice('Der Artikel hat bereits diesen Inhalt.')
      d.fassungen.push({id:revision,titel:w.titel??previous.titel,inhalt: content,person:everything.ich,zeit: time})
      return d
    },images)
  })

  tool('kommentieren',{title:'Kommentieren',description:'Kommentiert eine Aufgabe, einen Artikel oder Feedback. Für Diskussionen beitrag_schreiben nutzen. Videos sind nur bei Feedback möglich. Löschen lässt sich ein Kommentar nicht, korrigieren mit beitrag_korrigieren.'+see,annotations:fresh,
    inputSchema:z.object({bereich:z.enum(['aufgaben','artikel','feedback']),id,inhalt:text.default(''),dateien: files,...withPoll}).strict()},async w=>{
    if (w.umfrage && w.bereich!=='aufgaben') throw new Notice('Nur Aufgabenkommentare können eine Umfrage enthalten.')
    const {text:content,bilder: images}=await append(w.inhalt || w.umfrage?.titel || '',w.dateien,w.bereich==='feedback'), time=Date.now()
    filled(content)
    return save(w.bereich,everything=>{
      const e=find(everything.daten,w.bereich,w.id)
      ;(e.kommentare??=[]).push({person:everything.ich,inhalt: content,zeit: time,...attachment(w)})
      return e
    },images)
  })

  tool('beitrag_korrigieren',{title:'Beitrag oder Kommentar korrigieren',description:'Ersetzt den ganzen Text eines eigenen Beitrags oder Kommentars. Vorher lesen und den stand des Beitrags mitgeben. Der Beitrag zeigt danach, dass er bearbeitet wurde. In Diskussionen geht das nur, solange sie offen sind. Ihr Ausgangsbeitrag bleibt unverändert.'+see,annotations:changing,
    inputSchema:z.object({bereich:z.enum(['diskussionen','aufgaben','artikel','feedback']),id,beitrag:z.number().int().positive().describe('Nummer des Beitrags oder Kommentars aus lesen'),
      stand:z.string().describe('stand dieses Beitrags aus lesen'),inhalt:text.describe('Der vollständige neue Text'),dateien: files})},async w=>{
    const {text:content,bilder: images}=await append(w.inhalt,w.dateien,w.bereich==='feedback'), discussion=w.bereich==='diskussionen'
    filled(content)
    return save(w.bereich,everything=>{
      const e=discussion?openItems(everything,w.id):find(everything.daten,w.bereich,w.id), b=numbered(discussion?e.beitraege:e.kommentare||[],w.beitrag)
      if (b.person!==everything.ich) throw new Notice('Du kannst nur eigene Beiträge und Kommentare korrigieren.')
      unchanged(b,w,true)
      if (content===b.inhalt) throw new Notice('Der Beitrag hat bereits diesen Inhalt.')
      Object.assign(b,{inhalt: content,bearbeitet:true})
      return e
    },images)
  })

  const teamname=title.max(48)
  const members=(everything,names)=>[...new Set(names.map(n=>person(everything,n)))]
  const freeName=(everything,name,own)=>{
    if (everything.daten.teams.some(t=>t.id!==own && plain(t.name)===plain(name))) throw new Notice('Ein Team mit diesem Namen gibt es schon.')
  }
  tool('team_erstellen',{title:'Team erstellen',description:'Legt ein Team an. Die angemeldete Person muss unter mitglieder stehen, außer die Verwaltung legt das Team für andere an.'+visible,annotations:fresh,
    inputSchema:z.object({name:teamname,mitglieder:z.array(z.string()).min(1).describe('Namen, „ich“ für die eigene Person')})},w=>{
    const own=randomUUID()
    return save('teams',everything=>{
      freeName(everything,w.name,own)
      const names=members(everything,w.mitglieder)
      if (!names.includes(everything.ich) && !everything.profil.verwaltung) throw new Notice('Du musst selbst zum Team gehören. Ergänze „ich“.')
      return {id:own,name:w.name,mitglieder:names}
    })
  })
  tool('team_bearbeiten',{title:'Team bearbeiten',description:'Benennt ein Team um, nimmt Mitglieder auf oder entfernt sie. Das dürfen Mitglieder des Teams und die Verwaltung.'+visible,annotations:changing,
    inputSchema:z.object({id,name:teamname.optional(),aufnehmen:z.array(z.string()).optional(),entfernen:z.array(z.string()).optional()})},w=>{
    fields(w,['name','aufnehmen','entfernen'])
    return save('teams',everything=>{
      const t=find(everything.daten,'teams',w.id)
      if (!everything.profil.verwaltung && !t.mitglieder.includes(everything.ich)) throw new Notice('Dieses Team können nur seine Mitglieder und die Verwaltung ändern.')
      if (w.name) freeName(everything,w.name,t.id)
      const route=members(everything,w.entfernen||[])
      const names=[...new Set([...t.mitglieder,...members(everything,w.aufnehmen||[])])].filter(n=>!route.includes(n))
      if (!names.length) throw new Notice('Ein Team braucht mindestens ein Mitglied.')
      return Object.assign(t,{name:w.name??t.name,mitglieder:names})
    })
  })

  tool('feedback_erstellen',{title:'Feedback geben',description:'Meldet einen Fehler in MITTE OS oder schlägt eine Verbesserung vor. Bilder und Videos sind möglich.'+see,annotations:fresh,
    inputSchema:z.object({art:z.enum(['fehler','wunsch']),titel: title,inhalt:text,dateien: files})},async w=>{
    const {text:content,bilder: images}=await append(w.inhalt,w.dateien,true), own=randomUUID(), time=Date.now()
    filled(content)
    return save('feedback',everything=>({id:own,titel:w.titel,person:everything.ich,zeit: time,art:w.art,inhalt: content,erledigt:false,kommentare:[]}),images)
  })
  tool('feedback_abschliessen',{title:'Feedback abschließen oder wieder öffnen',description:'Markiert Feedback als erledigt oder wieder als offen. Das dürfen die meldende Person und die Verwaltung.',annotations:{...changing,idempotentHint:true},
    inputSchema:z.object({id,erledigt:z.boolean()})},w=>save('feedback',everything=>{
    const f=find(everything.daten,'feedback',w.id)
    if (f.person!==everything.ich && !everything.profil.verwaltung) throw new Notice('Das können nur die meldende Person und die Verwaltung.')
    return Object.assign(f,{erledigt:w.erledigt})
  }))

  tool('nachricht_senden',{title:'Nachricht senden',description:'Sendet eine private Nachricht an ein Mitglied oder eine Gruppe im Namen der angemeldeten Person. Sie lässt sich nicht zurückholen. Eine Gruppe besteht aus genau den genannten Personen. Andere Namen beginnen ein neues Gespräch. Bots lassen sich hier nicht beauftragen. Liest ein Bot im Gespräch mit, kann auch diese Nachricht an seinen Dienst gehen.',annotations:fresh,
    inputSchema:z.object({an:z.string().min(1).describe('Name des Mitglieds, bei Gruppen alle anderen Namen, getrennt durch Kommas'),inhalt:text.default(''),dateien: files,...pollField(chatPolls)}).strict()},async w=>{
    const {text:content,bilder: images}=await append(w.inhalt || w.umfrage?.titel || '',w.dateien), own=randomUUID(), time=Date.now()
    filled(content)
    const {ergebnis:to,...after}=await v.schreiben(everything=>{
      const to=counterpart(everything,w.an), locked=[to].flat().filter(name=>!everything.daten.konten.some(k=>k.name===name && k.status==='aktiv'))
      if (to===everything.ich) throw new Notice('Du kannst dir nicht selbst schreiben.')
      withoutBots(everything,content,[to].flat())
      if (locked.length) throw new Notice('Nachrichten gehen nur an aktive Mitglieder. Nicht aktiv: '+locked.join(', ')+'.')
      return {eintraege:[['nachrichten',{id:own,von:everything.ich,an: to,inhalt: content,zeit: time,gelesen:[],...attachment(w)}]],ergebnis:to}
    },images)
    return {gesendet:true,an: to,link:conversations(after,v.ursprung).find(g=>same(g.mit,to)).link}
  })
  tool('nachrichten_gelesen',{title:'Nachrichten als gelesen markieren',description:'Markiert die Nachrichten aus einem Gespräch als gelesen. Nur auf Wunsch der Person.',annotations:{...fresh,idempotentHint:true},
    inputSchema:z.object({von:z.string().min(1).describe('Name des Mitglieds, bei Gruppen alle anderen Namen, getrennt durch Kommas')})},async w=>{
    const everything=await v.lesen(true), withParts=counterpart(everything,w.von)
    if (Array.isArray(withParts)) {
      const group=ownMessages(everything).filter(n=>same(round(n,everything.ich),withParts)), isOpen=conversations(everything,v.ursprung).find(g=>same(g.mit,withParts))?.ungelesen
      if (!group.length) throw new Notice('Mit genau diesen Mitgliedern gibt es kein Gruppengespräch. auflisten zeigt alle Gespräche.')
      // MITTE OS counts the incoming messages per group. The first message identifies the group.
      if (isOpen) await personal(everything.profil,{art:'gruppe',start:group[0].id,anzahl:group.filter(n=>n.von!==everything.ich).length})
      return {markiert:isOpen,weiterhin_ungelesen:0}
    }
    const {ergebnis: result}=await v.schreiben(everything=>{
      const all=unread(everything).filter(n=>n.von===withParts), now=all.slice(0,100)
      for (const n of now) n.gelesen=[everything.ich]
      return {eintraege:now.map(n=>['nachrichten',n]),ergebnis:{markiert:now.length,weiterhin_ungelesen:all.length-now.length}}
    })
    return result
  })

  tool('profil_bearbeiten',{title:'Eigenes Profil bearbeiten',description:'Ändert Ort, Beitrag, Foto oder Kontaktangaben im eigenen Profil. Ein leerer Text entfernt eine Kontaktangabe. Alle Mitglieder sehen diese Angaben. Kontaktangaben nur eintragen, wenn die Person sie selbst genannt hat.',annotations:{...changing,idempotentHint:true},
    inputSchema:z.object({ort:z.string().trim().min(1).max(60).optional(),beitrag:z.string().max(300).optional().describe('Wo möchte die Person unterstützen?'),foto:z.string().optional().describe('Vollständiger Pfad zu JPEG, PNG oder WebP'),
      ...Object.fromEntries(contactFields.map(field=>[field,z.string().max(2048).optional().describe(contactHelp[field] || 'Profilname oder Link zum Profil')]))})},async w=>{
    fields(w,['ort','beitrag','foto',...contactFields])
    const {daten: data,profil: profile,ich: me}=await v.lesen(true), k=data.konten.find(k=>k.name===me)||{}, form=new FormData()
    // The service compares the old values and thereby protects changes from another window.
    if (w.ort!==undefined) { form.set('ort',w.ort); form.set('alterOrt',k.ort||'') }
    if (w.beitrag!==undefined) { form.set('beitrag',w.beitrag); form.set('alterBeitrag',k.beitrag||'') }
    for (const field of contactFields) if (w[field]!==undefined) {
      form.set(field,w[field])
      form.set('bisher-'+field,k.kontakt?.[field]||'')
    }
    if (w.foto) {
      const {format,inhalt: content}=await file(w.foto,['image/jpeg','image/png','image/webp'])
      form.set('foto',new Blob([content],{type:format}),'profilbild')
      form.set('altesFoto',k.foto||'')
    }
    const {ort: place,beitrag: post,kontakt: contact}=await (await v.holen('/api/profil',{method:'PUT',profil: profile,body:form})).json()
    v.forget()
    return {gespeichert:true,ort: place,beitrag: post,kontakt: contact,foto_geaendert:!!w.foto}
  })
  tool('mailvorschau_setzen',{title:'Vorschau in E-Mails einstellen',description:'Legt fest, ob Hinweise per E-Mail einen Auszug des Inhalts zeigen.',annotations:{...changing,idempotentHint:true},inputSchema:z.object({aktiv:z.boolean()})},async({aktiv: active})=>{
    const profile=await onlyLinkService()
    await v.holen('/api/mailvorschau',{method:'PUT',profil: profile,body:JSON.stringify({aktiv: active}),headers:{'Content-Type':'application/json'}})
    v.forget()
    return {mailvorschau:active}
  })

  const mail=z.email().max(254)
  tool('einladung_senden',{title:'Per E-Mail einladen',description:'Sendet sofort eine Einladung per E-Mail im Namen der angemeldeten Person. Nur an eine Adresse, die die Person selbst genannt hat.',annotations:{...changing,openWorldHint:true},inputSchema:z.object({mail})},async w=>{
    const profile=await onlyLinkService()
    await v.holen('/api/einladung',{method:'POST',profil: profile,body:new URLSearchParams({mail:w.mail})})
    return {angenommen:true,mail:w.mail,hinweis:'Aus Datenschutzgründen verrät MITTE OS nicht, ob die Adresse schon bekannt war.'}
  })
  tool('einladungslink_abrufen',{title:'Einladungslink abrufen',description:'Zeigt den persönlichen Einladungslink und die Personen, die darüber beigetreten sind. Beim ersten Abruf entsteht der Link. Wer ihn kennt, kann sich registrieren. Deshalb nicht veröffentlichen.',annotations:{...fresh,idempotentHint:true},inputSchema:z.object({})},async()=>
    (await v.holen('/api/einladungslink',{method:'POST',profil:await onlyLinkService(),body:new URLSearchParams()})).json())
  tool('einladungslink_ersetzen',{title:'Einladungslink ersetzen',description:'Ersetzt den persönlichen Einladungslink. Der alte Link und darüber begonnene Registrierungen werden sofort ungültig.',annotations:changing,
    inputSchema:z.object({link:z.string().regex(/#[\w-]{32}$/).describe('Der bisherige Link aus einladungslink_abrufen')})},async w=>
    (await v.holen('/api/einladungslink',{method:'POST',profil:await onlyLinkService(),body:new URLSearchParams({ersetzen:w.link.split('#')[1]})})).json())
  tool('zugang_aendern',{title:'Zugang ändern',description:'Nur Verwaltung: gibt eine E-Mail-Adresse frei (ohne eine E-Mail zu senden), sperrt ein Konto oder aktiviert es wieder. Sperren beendet den Zugang sofort.',annotations:changing,
    inputSchema:z.object({mail,aktion:z.enum(['freigeben','sperren','aktivieren'])})},async w=>{
    const matching=async()=>(await accesses(v)).filter(k=>plain(k.mail)===plain(w.mail)), [account,...further]=await matching()
    if (further.length) throw new Notice('Diese Adresse lässt sich nicht eindeutig zuordnen. Bitte nutze die Verwaltung im Browser: '+v.ursprung+'/verwaltung')
    if (w.aktion==='freigeben') {
      if (account) throw new Notice('Diese Adresse ist schon freigegeben.')
    } else {
      if (!account) throw new Notice('Diese Adresse hat keinen Zugang.')
      if (!account.id) throw new Notice('Den eigenen Zugang kannst du nicht ändern.')
      if (account.gesperrt===(w.aktion==='sperren')) throw new Notice(`Der Zugang ist schon ${account.gesperrt?'gesperrt':'aktiv'}.`)
    }
    await v.holen('/verwaltung',{method:'POST',body:new URLSearchParams(w.aktion==='freigeben'?{aktion:'einladen',mail:w.mail}:{aktion:w.aktion,id:account.id})})
    v.forget()
    const [after]=await matching()
    if (!after || after.gesperrt!==(w.aktion==='sperren')) throw new Notice('MITTE OS hat die Änderung nicht übernommen. Bitte prüfe die Verwaltung im Browser.')
    return {zugang:after}
  })
}

const collection={aufgaben:'aufgaben',projekte:'projekte',diskussionen:'fragen',artikel:'dokumente',teams:'teams',feedback:'feedback'}
const withoutEmpty=o=>Object.fromEntries(Object.entries(o).filter(([,w])=>w!==undefined))
function fields(w,names) {
  if (names.every(n=>w[n]===undefined)) throw new Notice(`Bitte gib mindestens ein Feld an: ${names.join(', ')}.`)
}
function filled(content) {
  if (!content.trim()) throw new Notice('Der Text ist leer.')
}
function numbered(list,number) {
  if (!list[number-1]) throw new Notice(`Beitrag ${number} gibt es nicht. Anzahl der Beiträge: ${list.length}.`)
  if (list[number-1].geloescht) throw new Notice(`Beitrag ${number} wurde gelöscht.`)
  return list[number-1]
}
// Nobody should overwrite a text that the person or the agent has not seen.
function unchanged(e,w,always=false) {
  if (!always && w.titel===undefined && w.inhalt===undefined && w.ziel===undefined) return
  if (!w.stand) throw new Notice('Bitte lies den Eintrag zuerst und gib seinen stand mit.')
  if (w.stand!==state(e)) throw new Notice('Titel oder Text wurden inzwischen geändert. Bitte lies den Eintrag neu und übernimm deine Änderung in die aktuelle Fassung.')
}
