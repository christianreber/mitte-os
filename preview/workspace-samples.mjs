// Fictional collaboration data, only for the persistent, local Dev database.
import { randomUUID } from 'node:crypto'
import { transaction } from '../apps/staging/data.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'

const topics=[
  ['Wie kann KI bei Diskussionen helfen bei MITTE?', 'Lange Diskussionen sind schwer nachzulesen. Welche Orientierung fehlt euch am meisten?',32],
  ['Sollte MITTE OS technologisch EU-souverän sein?', 'Was bedeutet Unabhängigkeit für Hosting und Betrieb?',10],
  ['Wie können wir MITTE OS gemeinsam mit KI-Agenten entwickeln?', 'Wo brauchen wir menschliche Kontrolle?',4],
  ['Produktentwicklung und Freigabe: Was muss klar sein, bevor wir etwas bauen und veröffentlichen?', 'Was gehört auf eine kurze Checkliste?',2],
  ['Wie halten wir die Architektur von MITTE OS einfach?', 'Sammelt Beispiele für schwierige Schnittstellen.',0],
  ['Deutschland 2050: Brauchen wir ein neues Betriebssystem?', 'Welche Prozesse würdet ihr zuerst vereinfachen?',6],
  ['Kooperationen mit bestehenden Anbietern', 'Welche Schnittstellen fehlen euch?',1],
  ['Ein Plädoyer für verständliche Sprache', 'Welche Begriffe brauchen eine bessere Erklärung?',5],
  ['Welche Ziele setzen wir uns für die nächsten sechs Wochen?', 'Bitte nennt pro Vorschlag einen überprüfbaren Meilenstein.',7],
  ['Wann ist ein Beschluss reif für eine Abstimmung?', 'Wie viel Zeit sollten wir für Rückfragen einplanen?',3]
]
const projects=[
  ['Mitgliedertreffen','ort','Eine offene Runde in der Nachbarschaft organisieren.'],
  ['Bürgerdialog','diskussion','Rückmeldungen aus verschiedenen Regionen sammeln.'],
  ['Barrierefreiheit','zugang','Den Arbeitsbereich für alle zugänglich machen.'],
  ['Transparenz','daten','Entscheidungen und ihre Grundlagen nachvollziehbar machen.'],
  ['Redaktion','buch','Komplexe Themen verständlich erklären.']
]
const people=['Mila','Sami','Noa','Alex','Jona','Clara','Leni','Mika','Malik','Finn','Liv','Toni']
const tasks=[
  'Einwilligung und sichere Aktualisierung der Desktop-Apps prüfen',
  'Wartungszugang für GitHub erneuern',
  'Windows-Signierung im Testlauf prüfen',
  'Schwankenden Tonversatz in Aufnahmen eingrenzen und korrigieren',
  'Datenschutzerklärung überarbeiten',
  'Fotos beim Hochladen verkleinern',
  'Verwandte Diskussionen in der Suche testen'
]
const chats=[
  ['Hast du kurz Zeit für den Wochenrückblick?', 'Mir fehlt noch der Abschnitt zu den offenen Fragen.', 'Ich habe jetzt einen Entwurf in die Runde gegeben.'],
  ['Die nächste Projektrunde findet im kleinen Saal statt.', 'Kannst du die Tagesordnung noch einmal prüfen?'],
  ['Beim Aufklappen bleibt der Entwurf jetzt erhalten. Wie sieht es bei dir aus?'],
  ['Die Mitschrift ist fertig.', 'Die wichtigsten Punkte stehen gleich am Anfang.'],
  ['Willkommen im Testbereich! Hier kannst du die Nachrichten ausprobieren.']
]

async function entry(db,area,author,fields,recipient=null,extra=null) {
  const id=randomUUID()
  await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung,zusatz)
    VALUES($1,$2,$3,$4,$5,1,$6)`,[area,id,author.id,recipient?.id,{id,...fields},extra])
  return id
}

async function task(db,author,owner,project,title,active) {
  const {rows:[{number}]}=await db.query("SELECT nextval('mitte.aufgabennummer')::integer AS number")
  await entry(db,'aufgaben',author,{nummer:number,titel:title,inhalt:'',erstelltVon:author.name,
    person:owner.name,projekt:project,prioritaet:active?'hoch':'normal',status:active?'arbeit':'offen',fertig:false,kommentare:[]})
}

async function seed(db) {
  const now=Date.now()
  const authors=[]
  for (const [i,name] of people.entries()) {
    const uid=randomUUID()
    const insert=display=>db.query(`INSERT INTO mitte.konto(mail,name,uid,ort,teilnahme,verwaltung)
      VALUES($1,$2,$3,$4,$5,false) ON CONFLICT (lower(name)) DO NOTHING RETURNING id,name`,['sample-'+uid+'@example.org',display,uid,
      ['Hamburg','Berlin','Kiel','Köln','Leipzig','Dresden'][i%6],onSignIn({meinungen:revision})])
    // A real test member may already have chosen the fictional name. Never use that account.
    const person=(await insert(name+' Muster')).rows[0] ?? (await insert(name+' Muster '+uid.slice(0,8))).rows[0]
    authors.push(person)
  }
  const {rows:[base]}=await db.query("SELECT id FROM mitte.eintrag WHERE bereich='projekte' AND inhalt->>'titel'='MITTE OS' ORDER BY erstellt LIMIT 1")
  const questions=topics.map(([title,reason,count],i)=>({title,reason,count,project:i<5?base?.id:''}))
  for (const [i,[name,symbol,goal]] of projects.entries()) {
    const author=authors[i]
    const team=await entry(db,'teams',author,{name:'AG '+name,mitglieder:authors.slice(i,i+4).map(a=>a.name)})
    const project=await entry(db,'projekte',author,{titel:name,symbol,ziel:goal,phase:0,team,person:author.name,releases:[]})
    await entry(db,'dokumente',author,{fassungen:[{id:randomUUID(),titel:name+' · Leitfaden',person:author.name,
      zeit:now-(i+1)*86400000,inhalt:goal+'\n\n## Erste Schritte\n\n- Offene Fragen im Projekt lesen\n- Vorschläge im Team besprechen\n- Ergebnisse festhalten'}],kommentare:[]})
    for (const [j,topic] of ['Was wollen wir zuerst ausprobieren?', 'Wer übernimmt die nächste Moderation?', 'Was lernen wir aus der ersten Runde?', 'Wie messen wir den Erfolg?'].entries()) {
      questions.push({title:name+' · '+topic,reason:goal,count:(i+j)%5,project})
    }
    for (const [j,title] of ['Ansprechpersonen benennen','Termin für die Arbeitsgruppe finden','Checkliste erstellen',
      'Ersten Entwurf vorbereiten','Rückfragen aus dem Team sammeln','Beispiele für die Vorstellung suchen',
      'Nächste Schritte priorisieren','Zeitplan veröffentlichen','Einladung in einfacher Sprache formulieren',
      'Tagesordnung abstimmen','Rückmeldungen auswerten','Ergebnisse dokumentieren','Offene Punkte nachhalten'].entries()) {
      await task(db,author,authors[i+j%4],project,name+' · '+title,j%4===0)
    }
    await entry(db,'fragen',author,{titel:'Hallo, ich bin '+author.name,grund:'Mein Schwerpunkt ist '+name+'. '+goal,
      person:author.name,zeit:now-(i+1)*3600000,projekt:'',verlauf:[],entwurf:'',beitraege:[]},null,{vorstellung:true})
  }
  for (const [i,{title,reason,count,project}] of questions.entries()) {
    const author=authors[i%authors.length]
    const at=now-(i*87+count+1)*60000
    const replies=Array.from({length:count},(_,j)=>{
      const focus=['die Vorbereitung','die Pilotphase','den Start','die Auswertung'][Math.floor(j/8)]
      const note=['ein kurzes Beispiel aus der Praxis sammeln','eine offene Sprechstunde anbieten','die Ziele schriftlich festhalten',
        'einen Zeitrahmen vereinbaren','eine kleine Gruppe einladen','einen Vergleich vorbereiten',
        'kritische Stimmen anhören','ein kurzes Protokoll veröffentlichen'][(i+j)%8]
      return {person:authors[(i+j+1)%authors.length].name,zeit:at+(j+1)*60000,anzahl:0,zustimmung:[],
        inhalt:'Für '+focus+' würde ich '+note+'.'}
    })
    await entry(db,'fragen',author,{titel:title,grund:reason,projekt:project||'',person:author.name,zeit:at,
      zustimmung:authors.filter(a=>a!==author).slice(0,count%5).map(a=>a.name),verlauf:[],entwurf:'',beitraege:replies})
  }
  return authors.map(a=>a.id)
}

export async function workspaceSamples(pool) {
  if (pool.options.database!=='mitte_preview' || pool.options.user!=='preview' ||
    !/^\/tmp\/mitte-preview\.[A-Za-z0-9]{8}$/.test(pool.options.host)) throw new Error('Expected the dedicated local preview database')
  const ids=await transaction(pool,async db=>{
    await db.query('SELECT version FROM mitte.stand FOR UPDATE')
    await db.query('CREATE TABLE IF NOT EXISTS public.preview_samples (batch text PRIMARY KEY, authors integer[] NOT NULL)')
    await db.query('REVOKE ALL ON public.preview_samples FROM PUBLIC')
    const {rows:[existing]}=await db.query("SELECT authors FROM public.preview_samples WHERE batch='workspace-1'")
    if (existing) return existing.authors
    const ids=await seed(db)
    await db.query("INSERT INTO public.preview_samples VALUES('workspace-1',$1)",[ids])
    await db.query('UPDATE mitte.stand SET version=version+1')
    return ids
  })
  // Called in the same transaction as the first or returning SSO login.
  return async (db,member)=>{
    const claim=await db.query("INSERT INTO public.preview_samples VALUES($1,'{}') ON CONFLICT DO NOTHING",['member-1-'+member.id])
    if (!claim.rowCount) return
    await db.query('SELECT version FROM mitte.stand FOR UPDATE')
    const {rows:authors}=await db.query('SELECT id,name FROM mitte.konto WHERE id=ANY($1) AND aktiv AND uid IS NOT NULL ORDER BY id',[ids])
    if (!authors.length) {
      await db.query('UPDATE mitte.stand SET version=version+1')
      return
    }
    const {rows:[project]}=await db.query("SELECT id FROM mitte.eintrag WHERE bereich='projekte' AND inhalt->>'titel'='MITTE OS' ORDER BY erstellt LIMIT 1")
    for (const [i,title] of tasks.entries()) await task(db,authors[i%authors.length],member,project?.id||'',title,i%3===0)
    for (const [i,lines] of chats.slice(0,authors.length).entries()) {
      for (const [j,line] of lines.entries()) {
        await entry(db,'nachrichten',authors[i],{von:authors[i].name,an:member.name,inhalt:line,
          zeit:Date.now()-(i*111+lines.length-j)*60000,gelesen:i<2?[]:[member.name]},member)
      }
    }
    await db.query('UPDATE mitte.stand SET version=version+1')
  }
}
