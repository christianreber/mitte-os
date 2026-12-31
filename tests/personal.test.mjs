import test from 'node:test'
import assert from 'node:assert/strict'
import { workspace } from './workspace.mjs'
import { adjust, personalCommand } from '../apps/api/personal.mjs'
import { validate } from '../apps/staging/rules.mjs'
import { randomUUID } from 'node:crypto'

test('Picture and name lead to the profile only for active members with an account',()=>{
  const {run}=workspace()
  run("data.konten.push({name:'Sam & Jo',status:'aktiv',konto:22,foto:'1234567890abcdef'})")
  const reference=()=>run("profileReference('Sam & Jo')")
  assert.match(reference(),/<a [^>]*href="\/os\/mitglieder\/22"[^>]*>.*<img .*Sam &amp; Jo.*<\/a>/)
  run("memberAccount('Sam & Jo').status='gesperrt'")
  assert.doesNotMatch(reference(),/<a |<img /)
  assert.match(reference(),/Sam &amp; Jo/)
  assert.doesNotMatch(run("profileReference('Unbekannt')"),/<a /)
})

test('The assigned contribution account takes precedence over a profile with the same name, even after renaming',()=>{
  const {run}=workspace()
  run(`contributors.beispiel={name:'Kim Beispiel'}
    data.konten.push({name:'Neuer Name',status:'aktiv',beitragskonto:'beispiel',foto:'aaaaaaaaaaaaaaaa'})`)
  assert.match(run("postImage('beispiel')"),/\/api\/bilder\/aaaaaaaaaaaaaaaa/)
})

test('In the changelog, the name stays visible even without a matching member photo',()=>{
  const {run}=workspace()
  const entry=()=>run("postImage('shayansal')")
  assert.match(entry(),/Schayan Salehi/)
  assert.doesNotMatch(entry(),/<img/)
  run(`data.konten.push({
    name:'Schayan Salehi',status:'aktiv',konto:22,foto:'1234567890abcdef',
    kontakt:{github:'https://github.com/shayansal/'}
  })`)
  assert.ok(entry().includes('/api/bilder/1234567890abcdef'))
  run("memberAccount('Schayan Salehi').kontakt.github='https://github.com/andere-person'")
  assert.doesNotMatch(entry(),/<img/)
  assert.ok(entry().includes('href="https://github.com/shayansal"'))
})

test('The changelog uses the assigned MITTE profile for shayansal\'s contributions in v0.2 and v0.3',()=>{
  const {run}=workspace()
  const entry=()=>run("postImage('shayansal')")
  run(`data.konten.push(
    {name:'Shayan Saleh',status:'aktiv',foto:'aaaaaaaaaaaaaaaa'},
    {name:'Andere Person',status:'aktiv',foto:'bbbbbbbbbbbbbbbb',kontakt:{github:'https://github.com/shayansal'}}
  )`)
  assert.doesNotMatch(entry(),/<img/)
  run(`data.konten.push({name:'Shayan Salehi',status:'aktiv',foto:'cccccccccccccccc'})`)
  const lines=run('news()').split('<li>').filter(z=>z.includes('href="https://github.com/shayansal"'))
  assert.equal(lines.length,7)
  for (const line of lines) {
    assert.ok(line.includes('src="/api/bilder/cccccccccccccccc"'))
    assert.ok(line.includes('<span>Shayan Salehi</span>'))
  }
  run("memberAccount('Shayan Salehi').kontakt={github:'https://github.com/andere-person'}")
  assert.doesNotMatch(entry(),/<img/)
  run("Object.assign(memberAccount('Shayan Salehi'),{kontakt:{},status:'gesperrt'})")
  assert.doesNotMatch(entry(),/<img/)
})

test('PR #10 shows the photo from the short profile and still the full name',()=>{
  const {run}=workspace()
  const entry=()=>run('news()').split('<li>').find(z=>z.includes('href="https://github.com/peerrich"')).split('</li>')[0]
  run(`data.konten.push({name:'Peer Beispiel',status:'aktiv',foto:'aaaaaaaaaaaaaaaa'})`)
  assert.doesNotMatch(entry(),/<img/)
  run(`data.konten.push({name:'Peer',status:'aktiv',foto:'bbbbbbbbbbbbbbbb'})`)
  assert.match(entry(),/src="\/api\/bilder\/bbbbbbbbbbbbbbbb"/)
  assert.match(entry(),/<span>Peer Richelsen<\/span>/)
  assert.match(entry(),/pull\/10"/)
  run("memberAccount('Peer').kontakt={github:'https://github.com/andere-person'}")
  assert.doesNotMatch(entry(),/<img/)
  run("Object.assign(memberAccount('Peer'),{kontakt:{},status:'gesperrt'})")
  assert.doesNotMatch(entry(),/<img/)
  assert.match(entry(),/Peer Richelsen/)
})

test('v0.3 is released and lists the contributions to both desktop apps',()=>{
  const {run}=workspace()
  const [current,preview]=run('news()').split('</section>')
  assert.equal(run('currentVersion'),'0.4')
  assert.match(current,/MITTE Video/)
  assert.ok(current.includes('src="https://www.youtube-nocookie.com/embed/1PHm21A-qi4?'))
  assert.match(preview,/<h2>v0\.3/)
  assert.doesNotMatch(preview,/In Entwicklung/)
  assert.match(preview,/signierte Installationsprogramm für Windows[\s\S]*pull\/49"[\s\S]*commit\/ddc5ab4/)
  assert.match(preview,/Peer Richelsen[\s\S]*pull\/10"/)
  const mac=preview.split('<li>').filter(line=>line.includes('Mac-App'))
  assert.equal(mac.length,1)
  assert.match(mac[0],/Christian Reber[\s\S]*Mac-App zeigt ungelesene Nachrichten[\s\S]*commit\/3b52dd0[\s\S]*commit\/498b495/)
  assert.match(preview,/https:\/\/mitte\.de\/mcp</)
  assert.match(preview,/Schayan Salehi[\s\S]*lokal per MCP[\s\S]*pull\/2"/)
  assert.ok(preview.includes('href="/os/verbindungen" target="_self"'))
  assert.ok(preview.includes('href="/os/konto/benachrichtigungen">Morgenüberblick'))
  assert.ok(preview.includes('src="https://www.youtube-nocookie.com/embed/Vm3iKtfdOWU?'))
})

test('The first nine changes of v0.2 each show the profile photo, name and shared commit',()=>{
  const {run}=workspace()
  run(`data.konten.push({
    name:'Christian Reber',status:'aktiv',konto:23,foto:'1234567890abcdef',
    kontakt:{github:'https://github.com/christianreber'}
  })`)
  const preview=run('news()').split('</section>').find(part=>part.includes('<h2>v0.2'))
  const posts=preview.split('<li>').slice(1).filter(line=>line.includes('/commit/e99b409'))
  assert.equal(posts.length,9)
  for (const line of posts) {
    assert.ok(line.includes('href="https://github.com/christianreber"'))
    assert.ok(line.includes('src="/api/bilder/1234567890abcdef"'))
    assert.ok(line.includes('<span>Christian Reber</span>'))
  }
})

test('Introductions belong to their own category and cannot be declared a decision, even by admins',()=>{
  const f={id:randomUUID(),titel:'Hallo',vorstellung:true,projekt:'',grund:'Ich möchte mithelfen.',
    person:'Kim',zeit:1,entwurf:'',verlauf:[],beitraege:[]}
  const profile={name:'Kim',verwaltung:true},data={teams:[]}
  assert.deepEqual(validate('fragen',f,null,data,profile),f)
  assert.throws(()=>validate('fragen',{...f,verlauf:[{zeit:2,person:'Kim',ergebnis:'Ja',grund:'Test'}]},f,data,profile),{status:403})
  const {oeffnen: openEntry,run}=workspace()
  run('questions=['+JSON.stringify(f)+']')
  openEntry('fragen')
  assert.doesNotMatch(run('discussions()'),/Hallo/)
  openEntry('fragen/vorstellungen')
  assert.match(run('discussions()'),/Hallo/)
  openEntry('beschluss/'+f.id)
  assert.equal(run('page'),'frage')
  assert.doesNotMatch(run('conversation()'),/Entscheidung festhalten|Abschließen/)
})

test('Introductions keep the introduced person\'s profile photo on the home page and in the list',()=>{
  const {oeffnen: openEntry,run}=workspace()
  run(`
    data.konten.push(
      {name:'Sam',status:'aktiv',foto:'aaaaaaaaaaaaaaaa'},
      {name:'Jule',status:'aktiv',foto:'bbbbbbbbbbbbbbbb'}
    )
    questions=[{id:'beispiel',titel:'Hallo, ich bin Sam',vorstellung:true,person:'Sam',zeit:1,
      verlauf:[],beitraege:[{person:'Jule',zeit:2,inhalt:'Willkommen!'}]}]
  `)
  openEntry('start')
  const start=run('homePage()').split('Neu bei MITTE').at(-1)
  openEntry('fragen/vorstellungen')
  for (const list of [start,run('discussions()')]) {
    assert.ok(list.includes('src="/api/bilder/aaaaaaaaaaaaaaaa"'))
    assert.ok(list.includes('Antwort von Jule'))
  }
  run('questions[0].vorstellung=false')
  openEntry('fragen')
  assert.ok(run('discussions()').includes('src="/api/bilder/bbbbbbbbbbbbbbbb"'))
})

test('Mithelfen favors matching skills and hides completed tasks',()=>{
  const {run}=workspace()
  run(`
    memberAccount(profile().name).beitrag='Text und Design'
    tasks=['Recherche','Design','Text','Sonstiges'].map((skills,i)=>({
      fertig:i===2,hilfe:{faehigkeiten:skills,einstieg:i===0,zeit:i}
    }))
  `)
  assert.equal(run("joinIn().map(a=>a.hilfe.faehigkeiten).join()"),'Design,Recherche,Sonstiges')
})

test('Each discussion appears only once on the home page. All notices remain in the inbox',()=>{
  const {run,oeffnen: openEntry}=workspace()
  openEntry('start')
  run(`
    questions=[{id:'frage-a',titel:'Welche Idee?',person:'Kim Beispiel',zeit:1,verlauf:[],beitraege:[]}]
    profile().hinweise=['antwort','erwaehnung','diskussion','direkt'].map((art,i)=>({
      art,id:String(4-i),zeit:1,ziel:'frage/frage-a?kommentar='+(i+1),betreff:art
    }))
  `)
  assert.equal((run('homePage()').match(/Welche Idee/g)||[]).length,1)
  assert.equal(run('newMail().length'),3)
  run("profile().persoenlich={gelesen:{'frage-a':1}}")
  assert.equal(run("newMail().map(h=>h.art).join()"),'erwaehnung')
  assert.equal(run('subscribed(questions[0])'),true)
  run("profile().persoenlich={stumm:['frage-a']}")
  assert.equal(run('subscribed(questions[0])'),false)
})

test('Only individual personal settings and at most the last 100 notice numbers are carried over',()=>{
  assert.equal(personalCommand.safeParse({art:'mail',schalter:'tag',aktiv:true,konto:2}).success,false)
  const numbers=Array.from({length:100},(_,i)=>String(100+i))
  const p=adjust({post:['3','4','199']},{art:'post',nummern: numbers})
  assert.equal(p.post.length,100)
  assert.equal(p.post.at(-1),'100')
  assert.equal(p.post[0],'199')
})

test('Reading progress in the open conversation does not acknowledge later mail and does not bring back old notices',()=>{
  const {run}=workspace()
  const question={id:'a',beitraege:[{},{},{}]}
  let state={gelesen:{a:1}}
  for (const count of [2,3]) state=adjust(state,{art:'gelesen',id:'a',anzahl: count},question)
  run(`
    profile().persoenlich=${JSON.stringify(state)}
    profile().hinweise=['1','2','3'].map(id=>({id,art:'antwort',ziel:'frage/a?kommentar='+id}))
  `)
  assert.equal(run('newMail().map(h=>h.id).join()'),'2,3')
})

test('The inbox shows ten topics by last activity and expands in steps of ten',()=>{
  const {run,oeffnen: openEntry}=workspace()
  for (const route of ['posteingang','posteingang/ungelesen']) {
    openEntry(route)
    assert.equal(run('location.pathname'),'/os/start')
  }
  assert.equal(run('paletteEntries().some(e=>e.ziel==="posteingang")'),false)
  assert.doesNotMatch(run('homePage()'),/Posteingang/)
  run(`
    profile().hinweise=Array.from({length:22},(_,i)=>({
      id:String(i+1),art:i===21?'direkt':'projekt',ziel:'projekt/p'+i,zeit:i+1,betreff:'Hinweis'
    }))
  `)
  const start=run('homePage()')
  assert.match(start,/10 weitere Themen anzeigen/)
  const targets=html=>[...html.matchAll(/href="\/os\/projekt\/p(\d+)\?aus=start"/g)].map(t=>Number(t[1]))
  assert.deepEqual(targets(start),[20,19,18,17,16,15,14,13,12,11])
  assert.match(run('inboxLimit+=10; homePage()'),/Ein weiteres Thema anzeigen/)
  assert.equal(targets(run('inboxLimit+=10; homePage()')).length,21)
  assert.doesNotMatch(run('homePage()'),/post-mehr/)
  run("profile().persoenlich={post:newMail().map(h=>h.id)}")
  assert.doesNotMatch(run('homePage()'),/Posteingang|post-lesen/)
})

test('Replies count once. The row leads to the first unread post, the @ to the first mention',()=>{
  const {run,oeffnen: openEntry}=workspace()
  openEntry('start')
  const html=run(`
    questions=[{id:'frage-a',titel:'Welche Idee?',person:'Kim Beispiel',zeit:1,verlauf:[],
      beitraege:['Kim Beispiel','Mira','Kim Beispiel','Mira','Mira'].map(person=>({person,zeit:1}))}]
    profile().hinweise=[5,4,4,2].map((n,i)=>({
      art:i<2?'erwaehnung':'antwort',id:String(4-i),zeit:4-i,ziel:'frage/frage-a?kommentar='+n
    }))
    homePage()
  `)
  assert.doesNotMatch(html,/<details|weiterer Hinweis/)
  assert.match(html,/3 neue Antworten/)
  assert.match(html,/@ 2 Erwähnungen/)
  assert.match(html,/href="\/os\/frage\/frage-a\?kommentar=2&amp;aus=start"/)
  assert.match(html,/href="\/os\/frage\/frage-a\?kommentar=4&amp;aus=start"/)
  assert.equal((html.match(/class="postthema"/g)||[]).length,1)
  run("profile().persoenlich={gelesen:{'frage-a':5}}")
  assert.doesNotMatch(run('homePage()'),/neue Antworten/)
  assert.match(run('homePage()'),/@ 2 Erwähnungen/)
})

test('Tasks, articles and projects bundle changes and keep separate jump targets',()=>{
  const {run,oeffnen: openEntry}=workspace()
  openEntry('start')
  const html=run(`
    profile().hinweise=[
      ['projekt','projekt/abc'],['projekt','projekt/abc'],
      ['zuweisung','aufgabe/abc'],['projekt','aufgabe/abc?kommentar=2'],['erwaehnung','aufgabe/abc?kommentar=2'],
      ['artikel','wissen/abc/kommentare?kommentar=1'],['erwaehnung','wissen/abc']
    ].map(([kind,target],i)=>({id:String(i+1),art:kind,ziel:target,zeit:i+1,betreff:'Beispiel'}))
    homePage()
  `)
  assert.equal((html.match(/class="postthema"/g)||[]).length,3)
  assert.match(html,/2 Änderungen/)
  assert.match(html,/Dir zugewiesen · 1 neuer Kommentar/)
  assert.match(html,/href="\/os\/wissen\/abc\/kommentare\?kommentar=1&amp;aus=start"/)
  assert.match(html,/href="\/os\/wissen\/abc\?aus=start"/)
  assert.equal((html.match(/@ 1 Erwähnung/g)||[]).length,2)
})

test('The mail selection enables only missing settings and respects saved unsubscribes',()=>{
  const {run}=workspace()
  for (const field of ['tag','woche','diskussion']) {
    const active=new RegExp('data-mail="'+field+'" checked')
    for (const value of [{}, {mail:{}}, {mail:{[field]:true}}]) {
      run('profile().persoenlich='+JSON.stringify(value))
      assert.match(run('mailSelection()'),active)
    }
    for (const mail of [null, [], { [field]:false }, { [field]:null }, { [field]:'false' }]) {
      run('profile().persoenlich='+JSON.stringify({mail}))
      assert.doesNotMatch(run('mailSelection()'),active)
    }
  }
})

test('The changelog stays findable and links to the version comparison only when the state is known',()=>{
  const {run}=workspace()
  assert.equal(run('paletteEntries("Changelog")[0].ziel'),'neuigkeiten')
  const page=run('news()')
  assert.match(page,/github\.com\/christianreber\/mitte-os\/commit\/[a-f0-9]{40}"/)
  assert.doesNotMatch(page,/\/compare\//)
  run('document.documentElement={dataset:{stand:"ungültig"}}')
  assert.doesNotMatch(run('news()'),/\/compare\//)
  run('document.documentElement.dataset.stand="a".repeat(40)')
  assert.match(run('news()'),/\/compare\/7520f1e327423f20dd0b17d61369b1d07040e9ce\.\.\.a{40}"/)
})

test('Opening acknowledges all previous notices of the visible topic and leaves later notices',()=>{
  const {run,oeffnen: openEntry}=workspace()
  run(`
    const sentReports=[]
    savePersonal=b=>sentReports.push(b)
    document.hidden=true
  `)
  openEntry('neuigkeiten')
  assert.equal(run('targetRead(); sentReports.length'),0)
  assert.equal(run('document.hidden=false; targetRead(); sentReports.pop().art'),'neuigkeiten')
  run(`
    data.feedback=[{id:'hilfe',titel:'Hilfe'}]
    profile().hinweise=['1','2'].map(id=>({id,art:'antwort',ziel:'feedback/hilfe?kommentar='+id}))
    profile().hinweise.push({id:'3',art:'erwaehnung',ziel:'feedback/hilfe'},{id:'4',art:'projekt',ziel:'projekt/hilfe'})
    document.querySelectorAll=()=>[{},{}]
  `)
  assert.deepEqual(openEntry('feedback/hilfe?kommentar=2&aus=start')[0],['Start','start'])
  assert.equal(run('targetRead(); sentReports.pop().nummern.sort().join()'),'1,2,3')
  openEntry('feedback/hilfe?kommentar=3')
  assert.equal(run('targetRead(); sentReports.length'),0)
  openEntry('feedback/hilfe')
  assert.equal(run('document.hidden=true; targetRead(); sentReports.length'),0)
  assert.equal(run(`
    profile().hinweise.push({id:'5',art:'erwaehnung',ziel:'feedback/hilfe?kommentar=2'})
    document.hidden=false
    reportVisibleMail()
    reportVisibleMail()
    sentReports.map(m=>m.nummern.sort().join()).join('|')
  `),'1,2,3')
  assert.equal(run('targetRead(); sentReports.pop().nummern.sort().join()'),'1,2,3,5')
})
