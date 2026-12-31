import test from 'node:test'
import assert from 'node:assert/strict'
import { workspace } from './workspace.mjs'

test('Direct links stay independent of the project assignment',()=>{
  const {oeffnen: openEntry,run}=workspace()
  assert.deepEqual(openEntry('aufgabe/a1').map(t=>t[0]),['Aufgaben','MIT-01'])
  run('tasks[0].projekt=""')
  assert.deepEqual(openEntry('aufgabe/a1')[0],['Aufgaben','aufgaben'])
  assert.deepEqual(openEntry('aufgabe/a1?aus=projekt/fremd/arbeit')[0],['Aufgaben','aufgaben'])
  assert.deepEqual(openEntry('aufgabe/a1?aus=//fremd')[0],['Aufgaben','aufgaben'])
})

test('From Start, the list and the entry stay reachable in the breadcrumb',()=>{
  const {oeffnen: openEntry,run}=workspace()
  const start=['Start','start'],tasks=['Aufgaben','aufgaben'],discussions=['Diskussionen','fragen']
  openEntry('start')
  const link=run("fromList('aufgabe/a1')")
  assert.deepEqual(openEntry(link),[start,tasks,['MIT-01',link]])
  assert.deepEqual(openEntry('aufgabe/a1/bearbeiten?aus=start'),[start,tasks,['MIT-01',link],['Bearbeiten']])
  const title=run("findQuestion('modelle').titel")
  assert.deepEqual(openEntry('frage/modelle?kommentar=2&aus=start'),[start,discussions,[title]])
  assert.deepEqual(openEntry('frage/neu?aus=start'),[start,discussions,['Neue Frage']])
  run("findQuestion('modelle').umfrage={zentral:true}")
  assert.deepEqual(openEntry('frage/modelle?aus=start'),[start,['Abstimmungen','abstimmungen'],[title]])
})

test('The roadmap does not count rejected tasks and keeps the selected project view',()=>{
  const {oeffnen: openEntry,run}=workspace()
  openEntry('roadmap')
  assert.equal(run('location.pathname'),'/os/aufgaben/roadmap')
  run(`
    projects[0].releases=[{id:'beispiel',titel:'Plan',version:'v0.4',status:'geplant',ziel:''}]
    tasks[0].release='beispiel'
    Object.assign(tasks[1],{release:'beispiel',projekt:projects[0].id,status:'abgelehnt',person:profile().name,hilfe:{}})
  `)
  const list='aufgaben/roadmap/agenten'
  openEntry(list)
  assert.match(run('taskListPage()'),/1 von 1 erledigt/)
  assert.deepEqual(openEntry(run("fromList('aufgabe/a1')"))[0],['Roadmap',list])
  for (const target of ['aufgaben','aufgaben/meine','aufgaben/mithelfen']) {
    openEntry(target)
    assert.doesNotMatch(run('taskListPage()'),/MIT-02/)
  }
  openEntry('aufgaben/abgelehnt')
  assert.match(run('taskListPage()'),/MIT-02/)
})

test('Filters are preserved when opening, editing and saving',()=>{
  const {oeffnen: openEntry,run}=workspace()
  for (const [filter,name] of Object.entries({meine:'Meine Aufgaben',arbeit:'In Arbeit',fertig:'Erledigt',offen:'Offen',abgelehnt:'Abgelehnt',roadmap:'Roadmap',alle:'Aufgaben'})) {
    const list='aufgaben/'+filter
    openEntry(list)
    const link=run("fromList('aufgabe/a2')")
    assert.deepEqual(openEntry(link)[0],[name,list])
    const edit=run("withOnboarding('aufgabe/a2/bearbeiten')")
    assert.deepEqual(openEntry(edit),[[name,list],['MIT-02',link],['Bearbeiten']])
    assert.equal(run("saveTask(tasks[1])"),link)
  }
})

test('The project overview appears only after entering via the list',()=>{
  const {oeffnen: openEntry,run}=workspace()
  assert.deepEqual(openEntry('projekt/agenten?aus=projekte')[0],['Projekte','projekte'])
  assert.deepEqual(openEntry('projekt/agenten'),[])
  const link=run("fromList('aufgabe/a1')")
  assert.deepEqual(openEntry(link)[0],['Modellvergleich','projekt/agenten/arbeit'])
  run("tasks[0].projekt='finanzen'")
  assert.deepEqual(openEntry(link)[0],['Modellvergleich','projekt/agenten/arbeit'])
  assert.equal(openEntry('aufgabe/a1?aus=suche')[0][1],'aufgaben')
})

test('A question has a different way back depending on the entry point',()=>{
  const {oeffnen: openEntry,run}=workspace()
  assert.equal(openEntry('frage/modelle').length,2)
  for (const list of ['fragen/agenten','projekt/agenten/fragen','entwurf/0/2','abgeschlossen/agenten']) {
    openEntry(list)
    const link=run("fromList('frage/modelle')")
    assert.equal(openEntry(link).at(-2)[1],list)
  }
  assert.equal(openEntry('aufgabe/a2?aus=entscheidung/freigabe').at(-2)[1],'entscheidung/freigabe')
})

test('Team and document history have reachable intermediate destinations',()=>{
  const {oeffnen: openEntry}=workspace()
  assert.deepEqual(openEntry('teams/technik'),[])
  assert.equal(openEntry('projekt/agenten?aus=teams/technik')[0][1],'teams/technik')
  assert.equal(openEntry('wissen/aufgaben/v1?aus=suche').at(-2)[1],'wissen/aufgaben/historie')
})

test('Editing a project returns to the previous tab',()=>{
  const {oeffnen: openEntry,run}=workspace()
  const source='projekt/agenten/fragen'
  openEntry(source)
  const target=run("fromList('projekt/agenten/bearbeiten')")
  assert.deepEqual(openEntry(target).map(t=>t[0]),['Modellvergleich','Fragen','Bearbeiten'])
  assert.equal(run("projectReturnPath('agenten')"),source)
})

test('Unknown or outdated links lead to a valid view',()=>{
  const {oeffnen: openEntry,run}=workspace()
  for (const [link,view] of [
    ['aufgabe/fehlend','aufgaben'],['aufgaben/unbekannt','aufgaben'],['projekt/weg','projekte'],
    ['entscheidung/weg','fragen'],['entscheidung/modelle','frage'],['entwurf/7/8','projekte']
  ]) {
    openEntry(link)
    assert.equal(run('page'),view)
  }
  assert.equal(openEntry('wissen/aufgaben/v123').at(-1)[0],'Historie')
})

test('Menu entries and their icons are preserved when switching projects',()=>{
  const {oeffnen: openEntry,run,daten: data}=workspace()
  const projects=data.projekte.sort((a,b)=>a.phase-b.phase)
  const links=projects.map(project=>{
    const attribute=new Map([['href','/os/projekt/'+project.id]])
    return {
      title:project.titel,
      getAttribute:name=>attribute.get(name),
      setAttribute:(name,value)=>attribute.set(name,value),
      removeAttribute:name=>attribute.delete(name)
    }
  })
  const marked=link=>link.getAttribute('aria-current')==='page'
  const navigation={querySelector:()=>links.find(marked),querySelectorAll:()=>links}
  const list={children:links,set innerHTML(_) {assert.fail('Die Projektliste wurde neu aufgebaut.')}}
  for (const [target,expected] of [
    ['projekt/werkstatt',['/os/projekt/werkstatt']],
    ['projekt/agenten',['/os/projekt/agenten']],
    ['aufgabe/a1?aus=projekt/agenten/arbeit',['/os/projekt/agenten']],
    ['projekt/zugang',['/os/projekt/zugang']],
    ['aufgabe/a1',[]]
  ]) {
    openEntry(target)
    run('syncList')(list,projects,'projekt/',()=>assert.fail('Ein Symbol wurde neu erstellt.'))
    run('markMenu')(navigation,run('menuTarget()'))
    assert.deepEqual(links.filter(marked).map(link=>link.getAttribute('href')),expected)
  }
})

test('Old bookmarks switch to the page path and keep the way back',()=>{
  const {oeffnen: openEntry,run}=workspace()
  assert.deepEqual(openEntry('#aufgabe/a1?aus=projekt/agenten/arbeit')[0],['Modellvergleich','projekt/agenten/arbeit'])
  assert.equal(run('location.pathname+location.search+location.hash'),'/os/aufgabe/a1?aus=projekt/agenten/arbeit')
  assert.deepEqual(openEntry('fragen/'),[])
  assert.equal(run('menuTarget()'),'fragen')
  assert.match(run('discussions()'),/href="\/os\/frage\//)
  assert.doesNotMatch(run('discussions()'),/href="#/)
})

test('Task lists show in-progress tasks before open and completed ones without reordering the data',()=>{
  const {oeffnen: openEntry,run}=workspace()
  run(`
    tasks.length=4
    tasks.forEach((a,i)=>{
      a.status=['offen','offen','fertig','arbeit'][i]
      a.fertig=a.status==='fertig'
      a.nummer=4-i
      a.person=profile().name
      a.projekt='agenten'
    })
  `)
  function numbers(target) {
    openEntry(target)
    return run('determinePage()()').match(/MIT-\d+/g)
  }
  const all=['MIT-01','MIT-04','MIT-03','MIT-02']
  assert.deepEqual(numbers('aufgaben'),all)
  assert.deepEqual(numbers('projekt/agenten/arbeit'),all)
  assert.deepEqual(numbers('aufgaben/meine'),all.slice(0,3))
  assert.deepEqual(numbers('aufgaben/offen'),['MIT-04','MIT-03'])
  assert.equal(run('tasks.map(shortcut).join()'),'MIT-04,MIT-03,MIT-02,MIT-01')
})

test('Meine Aufgaben counts your own unfinished tasks with and without a project',()=>{
  const {oeffnen: openEntry,run}=workspace()
  openEntry('aufgaben/meine')
  const list=()=>run('taskListPage()')
  assert.doesNotMatch(list(),/class="zahl aufgaben"/)
  run(`
    tasks[0].person=profile().name
    tasks[0].status='arbeit'
    tasks[1].person=profile().name
    tasks[1].projekt=''
    tasks[1].status='offen'
    tasks[2].person=profile().name
    tasks[2].status='fertig'
  `)
  assert.match(list(),/class="zahl aufgaben">2</)
  assert.match(list(),/MIT-01/)
  assert.match(list(),/MIT-02/)
  assert.doesNotMatch(list(),/MIT-03|\/aufgaben\/frei/)
  run("tasks[0].status='fertig'")
  assert.match(list(),/class="zahl aufgaben">1</)
  run("tasks[1].person=''")
  assert.doesNotMatch(list(),/class="zahl aufgaben"/)
  openEntry('aufgaben/frei')
  assert.equal(run('location.pathname'),'/os/aufgaben')
  assert.match(list(),/MIT-02/)
})

test('The command palette finds actions, areas and content without changing pages',()=>{
  const {oeffnen: openEntry,run}=workspace()
  openEntry('projekt/agenten/fragen')
  const before=run('location.href')
  const search=run('paletteEntries')
  assert.equal(search('Neue Aufgabe')[0].ziel,'aufgabe/neu')
  assert.equal(search('Einladen')[0].ziel,'mitglieder/einladen')
  assert.equal(search('Einladungslink')[0].ziel,'mitglieder/einladen')
  assert.equal(search(' meine AUFGABEN ')[0].ziel,'aufgaben/meine')
  assert.equal(search('Diskussionen')[0].ziel,'fragen')
  assert.equal(search('mit-01')[0].ziel,'aufgabe/a1')
  assert.equal(search('Modellvergleich')[0].ziel,'projekt/agenten')
  assert.ok(search('Lea Wagner').some(e=>e.ziel.startsWith('nachrichten/')))
  assert.ok(search('Status').some(e=>e.ziel.startsWith('wissen/')))
  assert.equal(search('OhneTreffer123456').length,0)
  assert.equal(run('location.href'),before)
})

test('Long pasted words remain findable without an oversized search pattern',()=>{
  const {run}=workspace()
  const search=run('paletteEntries')
  assert.equal(search('a'.repeat(100000)).length,0)
  run("tasks[0].inhalt='a'.repeat(120)")
  const match=search('a'.repeat(120))[0]
  assert.equal(match.ziel,'aufgabe/a1')
  assert.ok(run('matchPosition')(match).includes('a'.repeat(120)))
})

test('Search finds words in any order and umlauts in any spelling',()=>{
  const {run}=workspace()
  const search=run('paletteEntries')
  const targets=value=>search(value).map(e=>e.ziel)
  for (const value of ['finanzieren','mitte finanzieren','  Jahr   FINANZIEREN ']) assert.equal(targets(value)[0],'frage/kosten',value)
  // Every word must occur.
  assert.equal(targets('finanzieren OhneTreffer123456').length,0)
  for (const value of ['Sara König','sara koenig','KOENIG sara','Sara Ko\u0308nig']) {
    assert.equal(search(value)[0].titel,'Sara König',value)
  }
  run("tasks[0].titel='Straße für René prüfen'")
  for (const value of ['strasse','pruefen straße','rene']) assert.ok(targets(value).includes('aufgabe/a1'),value)
  // Titles rank before text, and contiguous words before scattered ones or separate fields.
  run(`Object.assign(tasks[0],{titel:'Apfel',inhalt:'Birne',kommentare:[]})
    Object.assign(tasks[1],{titel:'Zweite',inhalt:'Apfel Birne',kommentare:[]})
    Object.assign(tasks[2],{titel:'Birne mit Apfel',inhalt:'',kommentare:[]})
    Object.assign(tasks[3],{titel:'Vierte',inhalt:'Birne und später Apfel',kommentare:[]})`)
  assert.deepEqual([...targets('Apfel Birne')],['aufgabe/a3','aufgabe/a2','aufgabe/a1','aufgabe/a4'])
})

test('Search results show the text passage only if the title does not explain it',()=>{
  const {run}=workspace()
  const place=value=>run(`matchPosition(paletteEntries(${JSON.stringify(value)}).find(e=>e.ziel==='aufgabe/a1'))`)
  run(`Object.assign(tasks[0],{titel:'Bericht',inhalt:'Eine lange Einleitung steht vor dem **Müllerweg** & <img src=x onerror=alert(1)>',
    kommentare:[{inhalt:'![Plan](bild:0123456789abcdef) Siehe [Kalender](https://example.org/geheim)'}]})`)
  assert.equal(place('bericht'),'')
  assert.equal(place('mit-01'),'')
  // The text appears without Markdown and cannot inject HTML.
  assert.equal(place('bericht muellerweg'),'… <span class="vorlauf">steht vor dem </span><mark>Müllerweg</mark> &amp; &lt;img src=x onerror=alert(1)&gt;')
  assert.match(place('kalender'),/Siehe <\/span><mark>Kalender<\/mark>$/)
  // A link address is found but does not obscure a visible text passage in a comment.
  assert.equal(place('geheim'),'')
  assert.equal(place('bild'),'')
  // Images and videos are omitted from the excerpt. The name of a PDF explains the
  // match.
  run(`Object.assign(tasks[0],{inhalt:'',kommentare:[{inhalt:'Anbei ![Satzung Entwurf.pdf](pdf:0123456789abcdef) und ![Clip](video:0123456789abcdef)'}]})`)
  assert.equal(place('satzung'),'<span class="vorlauf">Anbei </span><mark>Satzung</mark> Entwurf.pdf und')
  assert.equal(place('video'),'')
  assert.equal(run('posts.kurz(tasks[0].kommentare[0].inhalt)'),'Anbei Satzung Entwurf.pdf und Video')
  run(`Object.assign(tasks[0],{inhalt:'Siehe [Plan](https://example.org/kosten)',kommentare:[{inhalt:'Die Kosten sind noch offen.'}]})`)
  assert.equal(place('kosten'),'<span class="vorlauf">Die </span><mark>Kosten</mark> sind noch offen.')
  assert.equal(run("matchPosition(paletteEntries('Einladungslink')[0])"),'')
})

test('Individual combining characters do not shift the search highlight',()=>{
  const {run}=workspace()
  for (const content of ['Schritt 1 \uFE0F Prüfbegriff lesen','Prüfbegriff und \u0301 weiter']) {
    run(`tasks[0].inhalt=${JSON.stringify(content)}`)
    const match=run('paletteEntries("pruefbegriff")[0]')
    assert.equal(match.ziel,'aufgabe/a1')
    assert.match(run('matchPosition')(match),/<mark>Prüfbegriff<\/mark>/)
  }
})

test('The visible word sequence determines ranking and excerpt',()=>{
  const {run}=workspace()
  run(`
    tasks[0].inhalt='Apfel mit Birne'
    tasks[1].inhalt='Apfel '+ 'später '.repeat(30)+'**Apfel** Birne'
    tasks[2].inhalt='Apfel  Birne'
    tasks[3].inhalt='Apfel und Birne'
    tasks[3].kommentare=[{inhalt:'[Apfel](https://example.org) Birne'}]
  `)
  const list=run('paletteEntries("Apfel Birne")')
  assert.deepEqual([...list.map(e=>e.ziel)],['aufgabe/a2','aufgabe/a3','aufgabe/a4','aufgabe/a1'])
  for (const entry of list.slice(0,3)) {
    assert.match(run('matchPosition')(entry),/<mark>Apfel<\/mark> <mark>Birne<\/mark>/)
  }
})

test('Search recognizes German word forms, umlaut changes and hyphens with lower priority than direct matches',()=>{
  const {run}=workspace()
  const search=run('paletteEntries')
  const targets=value=>search(value).map(e=>e.ziel)
  // Direct matches stay ahead of inflected forms.
  const finance=targets('Finanzierung')
  assert.equal(finance[0],'projekt/finanzen')
  assert.ok(finance.includes('frage/kosten'))
  assert.equal(run("matchPosition(paletteEntries('Finanzierung').find(e=>e.ziel==='frage/kosten'))"),'')
  assert.ok(targets('finanziert').includes('frage/kosten'))
  assert.ok(targets('Passwort').includes('frage/passwoerter'))
  assert.ok(targets('Aufgaben').includes('aufgabe/neu'))
  // Hyphens and slashes separate words like spaces.
  assert.equal(targets('MIT 01')[0],'aufgabe/a1')
  assert.ok(targets('KI Modelle').includes('frage/modelle'))
  assert.ok(targets('E Mail').includes('mitglieder/einladen'))
  // Umlaut changes, inflected words and excerpts with hyphens before
  // them.
  run(`
    Object.assign(tasks[0],{titel:'Rückblick',inhalt:'Wir testen KI-Modelle und besprechen den Vorschlag zum Passwort.',kommentare:[{inhalt:'Die Änderungen betreffen zwei Entwürfe.'}]})
    Object.assign(tasks[1],{titel:'Zugang',inhalt:'Prüfungen und Abstimmungen werden dokumentiert.',kommentare:[]})
  `)
  for (const [value,target,mark] of [
    ['Vorschläge','aufgabe/a1',/<mark>Vorschlag<\/mark>/],
    ['Passwoerter','aufgabe/a1',/<mark>Passwort\.<\/mark>/],
    ['ändern entwurf','aufgabe/a1',/<mark>Änderungen<\/mark>/],
    ['KI Modelle','aufgabe/a1',/<mark>KI-Modelle<\/mark>/],
    ['prüfen abstimmen','aufgabe/a2',/<mark>Prüfungen<\/mark>/]
  ]) {
    const entry=search(value).find(e=>e.ziel===target)
    assert.ok(entry,value)
    assert.match(run('matchPosition')(entry),mark,value)
  }
  assert.ok(targets('Zugänge').includes('aufgabe/a2'))
  // Short words and fixed nouns must not match unrelated words.
  run(`
    Object.assign(tasks[0],{titel:'Notiz',inhalt:'Das zeigt sich öffentlich beim Rechnen mit neun starken Punkten.',kommentare:[]})
  `)
  for (const wrong of ['sichern','Licht','Recht','Start','neuen']) {
    assert.ok(!targets(wrong).includes('aufgabe/a1'),wrong)
  }
  assert.ok(search('---').some(e=>e.gruppe==='Erstellen'))
})

test('Word forms apply to whole words and do not match unrelated words',()=>{
  const {run}=workspace()
  const match=(value,content)=>{
    run(`Object.assign(tasks[0],{titel:'Zzz',inhalt:${JSON.stringify(content)},kommentare:[]})`)
    return run('paletteEntries')(value).some(e=>e.ziel==='aufgabe/a1')
  }
  for (const [value,content] of [
    ['Meinung','allgemein und gemeinsam meine ich'],['Meinung','für meinen Vorschlag'],['Haltung','Inhalt anhalten enthalten'],
    ['Zeitung','zu allen Zeiten viel Zeit'],['Richtung','Nachrichten und Berichte'],['Bildung','ein Bild und mehrere Bilder'],
    ['Runde','Entscheidungen begründen'],['zählen','bezahlen und zahlen'],['schön','das ist schon fertig'],['schöne','schon'],
    ['Seite','seit gestern'],['ändern','mit anderen und andere'],['ändern','alle Länder'],['fördern','fordern'],['Internet','nur intern'],['Vereine','wir vereinbaren']
  ]) assert.equal(match(value,content),false,value+' trifft '+content)
  for (const [value,content] of [
    ['Meinungen','eine Meinung'],['Haltung','wir halten das so'],['Prüfung','bitte prüfen'],['Übung','wir üben'],['Änderung','etwas ändern'],
    ['Ämter','das Amt'],['Räte','der Rat'],['Länder','ein Land'],['Ländern','ein Land'],['Themen','ein Thema'],['Rückschläge','ein Rückschlag'],
    ['Sitzungen','die Teamsitzung'],['Modelle','ein Sprachmodell'],['Passwörter','kein Passwort.'],['finanziert','die Finanzierung'],
    ['Email','per E-Mail'],['E-Mail','per Email'],['E-Mail','per E Mail'],['Email','E-Mail-Adresse'],['KI-Modelle','ein KI-Modell']
  ]) assert.equal(match(value,content),true,value+' findet '+content)
})

test('Hyphenated terms stay together and highlight only themselves',()=>{
  const {run}=workspace()
  const marked=(value,content)=>{
    run(`Object.assign(tasks[0],{titel:'Zzz',inhalt:${JSON.stringify(content)},kommentare:[]})`)
    const entry=run('paletteEntries')(value).find(e=>e.ziel==='aufgabe/a1')
    return entry && [...run('matchPosition')(entry).matchAll(/<mark>(.*?)<\/mark>/g)].map(m=>m[1]).join('|')
  }
  const sentence='Bitte sende eine kurze E-Mail an alle Mitglieder der Gruppe, wenn der Termin steht.'
  for (const value of ['E-Mail','e-mail','E Mail','Email']) assert.equal(marked(value,sentence),'E-Mail',value)
  assert.equal(marked('E-Mail','Schreib per E Mail an eine Person'),'E|Mail')
  assert.equal(marked('MIT-02','Siehe MIT-02 und sprich mit Lea über die Mitte'),'MIT-02')
  assert.equal(marked('KI-Modelle','Die Kirche prüft ein KI-Modell'),'KI-Modell')
  // Scattered parts and word endings are not a match.
  assert.equal(marked('MIT-02','Treffen mit Lea am 2026-02-15'),undefined)
  assert.equal(marked('E-Mail','eine Mail'),undefined)
  assert.equal(run('paletteEntries')('MIT-01').length,1)
})

test('Task codes distinguish whole numbers from amounts, dates and longer numbers',()=>{
  const {run}=workspace()
  const search=run('paletteEntries')
  const targets=q=>[...search(q).map(e=>e.ziel)]
  assert.deepEqual(targets('MIT 100'),[])
  run(`
    Object.assign(tasks[0],{nummer:1000,inhalt:'Treffen mit 01.01.2027 und mit 100 Euro'})
    Object.assign(tasks[1],{nummer:100,status:'abgelehnt',titel:'Budget'})
    tasks[2].inhalt='Siehe **MIT**-100.'
  `)
  for (const q of ['MIT-100','mit 100','MIT100','MIT‑100']) {
    assert.deepEqual(targets(q),['aufgabe/a2','aufgabe/a3'],q)
    assert.match(run('matchPosition')(search(q)[1]),/<mark>MIT-100\.<\/mark>/)
  }
  assert.deepEqual(targets('budget MIT 100'),['aufgabe/a2'])
  assert.deepEqual(targets('MIT-01'),[])
  assert.deepEqual(targets('MIT-10'),targets('MIT 10'))
  assert.equal(targets('MIT-10').length,1)
})

test('Short stems do not displace direct matches in the text',()=>{
  const {run}=workspace()
  const search=run('paletteEntries')
  run(`Object.assign(tasks[0],{titel:'Müll entsorgen',inhalt:'Frau Müller organisiert die Abholung.'})
    Object.assign(tasks[1],{titel:'Notiz',inhalt:'Müll, Burg und Reis.'})`)
  for (const q of ['Müller','Bürger','Reise','Reisen']) {
    assert.ok(!search(q).some(e=>e.ziel==='aufgabe/a2'),q)
  }
  assert.match(run('matchPosition')(search('Mueller')[0]),/<mark>Müller<\/mark>/)
  run("tasks[0].inhalt='Das Passwort bleibt privat.';tasks[0].titel='Passwörter'")
  assert.match(run('matchPosition')(search('Passwort').find(e=>e.ziel==='aufgabe/a1')),/<mark>Passwort<\/mark>/)
})

test('With word forms too, the complete word sequence leads in the list and in the excerpt',()=>{
  const {run}=workspace()
  run(`
    tasks[0].inhalt='Prüfung gemeinsam planen'
    tasks[1].inhalt='Heute planen wir. '+'später '.repeat(30)+'Prüfung planen'
    tasks[2].inhalt='Prüfungen gemeinsam planen'
    tasks[3].titel='Prüfung gemeinsam planen'
    tasks[4].titel='Prüfung planen'
  `)
  const list=run('paletteEntries("Prüfungen planen")')
  assert.deepEqual([...list.map(e=>e.titel)].slice(1,3),['Prüfung planen','Prüfung gemeinsam planen'])
  assert.deepEqual([...list.map(e=>e.ziel)].filter(z=>['aufgabe/a1','aufgabe/a2','aufgabe/a3'].includes(z)),['aufgabe/a3','aufgabe/a2','aufgabe/a1'])
  assert.match(run('matchPosition')(list.find(e=>e.ziel==='aufgabe/a2')),/<mark>Prüfung<\/mark> <mark>planen<\/mark>/)
})

test('Search reads visible terms across formatting and non-breaking hyphens',()=>{
  const {run}=workspace()
  run(`Object.assign(tasks[0],{titel:'Hinweise',inhalt:'**KI**-Modelle per E-**Mail**'})
    tasks[1].inhalt='KI‑Modelle per E‑Mail'`)
  for (const q of ['KI-Modelle','Email','E Mail','E-Mail','E‑Mail']) {
    const list=run('paletteEntries')(q)
    for (const target of ['aufgabe/a1','aufgabe/a2']) {
      const e=list.find(e=>e.ziel===target)
      assert.ok(e,q+' in '+target)
      assert.match(run('matchPosition')(e),q.startsWith('KI')?/<mark>KI[-‑]Modelle<\/mark>/:/<mark>E[-‑]Mail<\/mark>/)
    }
  }
})

test('Discussion lists show only the opening post\'s points next to the reply count',()=>{
  const {oeffnen: openEntry,run}=workspace()
  openEntry('projekt/agenten/fragen')
  const line=()=>run("questionList([findQuestion('modelle')])")
  const chosen=()=>line().match(/aria-pressed="\w+"/g).join()
  run("findQuestion('modelle').beitraege=[{anzahl:4,zustimmung:['Kim Beispiel']}]")
  assert.match(line(),/^<div class="liste"><div class="fragenzeile"><a data-leseziel="frage-modelle"/)
  // Buttons sit next to the link and never inside it.
  assert.match(line(),/<\/a>\s*<div class="fragenleiste"><span class="stimmen pille" role="group" aria-label="Bewertung des Ausgangsbeitrags">/)
  assert.doesNotMatch(line().slice(0,line().indexOf('</a>')),/<button/)
  assert.match(line(),/data-aktion="zustimmen" data-wert="" data-frage="modelle".*aria-label="0 Punkte">0<.*data-aktion="dagegen" data-wert="" data-frage="modelle".*<a class="pille" href="\/os\/frage\/modelle[^"]*" aria-label="1 Antwort">/s)
  run("findQuestion('modelle').zustimmung=['Kai']")
  assert.match(line(),/aria-label="1 Punkt">1</)
  assert.equal(chosen(),'aria-pressed="false",aria-pressed="false"')
  run("findQuestion('modelle').zustimmung.push('Kim Beispiel')")
  assert.match(line(),/aria-label="2 Punkte">2</)
  assert.equal(chosen(),'aria-pressed="true",aria-pressed="false"')
  // Votes against subtract points.
  run("findQuestion('modelle').ablehnung=['Lea','Mira']")
  assert.match(line(),/aria-label="0 Punkte">0</)
  run("Object.assign(findQuestion('modelle'),{zustimmung:[],ablehnung:['Lea','Kim Beispiel']})")
  assert.match(line(),/aria-label="−2 Punkte">−2</)
  assert.equal(chosen(),'aria-pressed="false",aria-pressed="true"')
  run("findQuestion('modelle').verlauf.push({zeit:1,person:'Kai',abgeschlossen:true})")
  assert.equal(line().match(/ disabled>/g).length,2)
})

test('Compact discussion rows show the title and last activity without a text excerpt',()=>{
  const {oeffnen: openEntry,run}=workspace()
  openEntry('fragen')
  const line=()=>run("questionList([findQuestion('modelle')])")
  run("Object.assign(findQuestion('modelle'),{grund:'Der **Anfang** <b>',beitraege:[]})")
  assert.doesNotMatch(line(),/Der Anfang|class="vorschau"/)
  run("findQuestion('modelle').beitraege=[{person:'Kai',inhalt:'Alt',zeit:1,anzahl:0,zustimmung:[]},{person:'Lea',inhalt:'Neu '+'x'.repeat(400),zeit:2,anzahl:0,zustimmung:[]}]")
  assert.match(line(),/class="fragentitel".*class="frageninfo".*Antwort von Lea/s)
  assert.doesNotMatch(line(),/Neu x|class="vorschau"/)
})

test('Karma counts the points on your own posts without your own vote',()=>{
  const {run}=workspace()
  run(`questions.length=0
    questions.push({id:'a',person:'Kai',zustimmung:['Kai','Lea'],ablehnung:['Mira'],beitraege:[
      {person:'Lea',anzahl:3,zustimmung:['Kai'],ablehnung:[]},
      {person:'Kai',anzahl:0,zustimmung:[],ablehnung:['Lea','Mira']},
      {person:'Mira',anzahl:0,zustimmung:['Mira']}]})`)
  assert.equal(run("karma('Kai')"),-2)
  assert.equal(run("karma('Lea')"),4)
  assert.equal(run("karma('Mira')"),0)
  // Merged pull requests are added, even without a post of one's own.
  run("data.konten=[{name:'Kai',prKarma:{punkte:14,anzahl:1}},{name:'Noa',prKarma:{punkte:10,anzahl:1}},{name:'Lea'}]")
  assert.deepEqual(['Kai','Noa','Lea'].map(name=>run(`karma('${name}')`)),[12,10,4])
  assert.equal(run("karma('Unbekannt')"),0)
})

test('The opening post and replies of a discussion have the same buttons for votes for and against',()=>{
  const {oeffnen: openEntry,run,daten: data}=workspace()
  const {id,beitraege: posts}=data.fragen.find(f=>!f.verlauf.length && f.beitraege.length)
  const buttons=()=>{
    openEntry('frage/'+id)
    return run('conversation()').match(/<span class="stimmen".*?<\/button>\s*<\/span>/gs)
  }
  // Like older discussions, the examples have no approval of the opening post yet.
  const before=buttons()
  assert.equal(before.length,1+posts.length)
  const chosen=k=>k.match(/aria-pressed="\w+"/g).join()
  assert.match(before[0],/data-aktion="zustimmen" data-wert="" aria-label="Dafür stimmen".*aria-label="0 Punkte">0<.*data-aktion="dagegen" data-wert="" aria-label="Dagegen stimmen"/s)
  assert.equal(chosen(before[0]),'aria-pressed="false",aria-pressed="false"')
  run(`questions.find(f=>f.id==='${id}').zustimmung=['Kim Beispiel','Kai']`)
  assert.match(buttons()[0],/aria-label="2 Punkte">2</)
  assert.equal(chosen(buttons()[0]),'aria-pressed="true",aria-pressed="false"')
  run(`Object.assign(questions.find(f=>f.id==='${id}'),{zustimmung:[],ablehnung:['Kim Beispiel']})`)
  assert.match(buttons()[0],/aria-label="−1 Punkt">−1</)
  assert.equal(chosen(buttons()[0]),'aria-pressed="false",aria-pressed="true"')
  run(`questions.find(f=>f.id==='${id}').verlauf.push({zeit:1,person:'Kai',abgeschlossen:true})`)
  assert.ok(buttons().every(k=>k.match(/ disabled>/g).length===2))
})

test('Applications appear only for admins in the staging service',()=>{
  const {oeffnen: openEntry,run}=workspace()
  const check=(values,visible,page)=>{
    run('Object.assign(profile(),'+JSON.stringify(values)+')')
    openEntry('mitglieder')
    assert.equal(run('shared.mitglieder()').includes('href="/os/mitglieder/bewerbungen"'),visible)
    assert.equal(run("paletteEntries('Bewerbung eintragen')").some(e=>e.ziel==='mitglieder/bewerbungen/neu'),visible)
    openEntry('mitglieder/bewerbungen')
    assert.match(run('shared.mitglieder()'),page)
  }
  check({},false,/In der lokalen Version gibt es keine Bewerbungen/)
  check({staging:true},true,/Wird geladen/)
  check({testbetrieb:true},false,/Die Testversion zeigt keine Bewerbungen/)
  check({testbetrieb:false,verwaltung:false},false,/Nur die Verwaltung kann Bewerbungen sehen/)
})
