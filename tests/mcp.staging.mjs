import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { signOut, signIn } from '../apps/mcp/sign-in.mjs'
import { store } from '../apps/mcp/session.mjs'
import { imagePath as path, mcp, folder } from './mcp-connection.mjs'
import { testEnvironment } from './test-environment.mjs'
import { revision } from '../apps/staging/participation.mjs'

const password=randomUUID()

// The service compares Origin with its address. The address must therefore be fixed before
// startup.
async function freePort() {
  const server=createServer().listen(0,'127.0.0.1')
  await once(server,'listening')
  const {port}=server.address()
  await new Promise(resolve=>server.close(resolve))
  return port
}
async function launch(t,further=[]) {
  const u=await testEnvironment(t,await freePort())
  await u.pool.query("INSERT INTO mitte.konto(mail,verwaltung) VALUES('kim@example.org',true),('kai@example.org',false)")
  for (const [,mail] of further) await u.pool.query('INSERT INTO mitte.konto(mail) VALUES($1)',[mail])
  // As with the real provider, the key is only available until the second factor is set up.
  const check=u.anbieter.anmelden, configured=new Set()
  u.anbieter.anmelden=async(k,pw)=>{
    const {uri,bestaetigen: confirm}=await check(k,pw)
    return {uri:configured.has(k.uid)?undefined:uri,async bestaetigen(code) {
      const ok=await confirm(code)
      if (ok) configured.add(k.uid)
      return ok
    }}
  }
  const people={}
  for (const [name,mail] of [['Kim','kim@example.org'],['Kai','kai@example.org'],...further]) {
    const b=u.browser()
    await b('/einladung',{mail})
    await b('/einladung',{mail,code:u.post.at(-1).text.match(/\d{6}/)[0]})
    await b('/einladung/abschliessen',{mail,name,passwort: password,meinungen:revision})
    const configuration=await folder(t), session=store(u.ort,{XDG_CONFIG_HOME:configuration}), reports=[]
    let replies=[mail,password]
    await assert.rejects(signIn(u.ort,session,async()=>replies.shift()),/zuerst im Browser/)
    assert.equal((await b('/zweiter-faktor',{code:'123456'})).status,303)
    replies=[mail,password,'000000','123 456']
    await signIn(u.ort,session,async()=>replies.shift(),m=>reports.push(m))
    assert.equal(reports.length,1)
    people[name]={...await mcp(t,u.ort,configuration,{MITTE_SCHREIBEN:'1'}),sitzung: session,konfiguration: configuration}
  }
  u.post.length=0
  return {...u,...people}
}

test('The published service accepts all changes from the MCP server',async t=>{
  const {Kim,Kai,post: mails,ausgang: exit}=await launch(t)
  assert.equal((await Kim.call('morgenueberblick')).zeitzone,'Europe/Berlin')
  assert.ok((await Kai.call('automationen')).vorschlaege.some(v=>v.auftrag.includes('roadmap')))
  const team=await Kai.call('team_erstellen',{name:'Technik',mitglieder:['ich']})
  await Kai.call('team_bearbeiten',{id:team.id,name:'Technikteam',aufnehmen:['Kim']})
  const project=await Kai.call('projekt_erstellen',{titel:'Eigenes',ziel:'Ohne Team'})
  await Kai.call('projekt_bearbeiten',{id:project.id,team:'Technikteam',person:'ich',phase:'In Arbeit',symbol:'code'})
  await Kai.fails('projekt_bearbeiten',{id:project.id,team:''},/Verwaltung|Team/)

  await Kai.fails('aufgabe_erstellen',{titel:'Ohne Person',status:'arbeit'},/verantwortliche Person/)
  const task=await Kai.call('aufgabe_erstellen',{titel:'Mit Bild',inhalt:'Siehe',projekt:'Eigenes',person:'Kim',dateien:[path]})
  assert.equal(task.code,'MIT-01')
  const {stand: state}=await Kim.call('lesen',{bereich:'aufgaben',id:task.code})
  await Kim.call('aufgabe_bearbeiten',{id:task.code,titel:'Ohne Bild',inhalt:'Text',stand: state,status:'arbeit',prioritaet:'hoch'})
  await Kim.fails('aufgabe_bearbeiten',{id:task.code,person:''},/verantwortliche Person/)
  for (const p of [Kim,Kai]) await p.call('kommentieren',{bereich:'aufgaben',id:task.id,inhalt:'Gut'})
  await Kai.call('aufgabe_bearbeiten',{id:task.id,status:'fertig',person:''})

  const question=await Kai.call('diskussion_starten',{titel:'Was nun?',projekt:'Eigenes'})
  await Kim.call('beitrag_schreiben',{id:question.id,inhalt:'Weiter'})
  await Kai.call('stimme_setzen',{id:question.id,beitrag:1,stimme:'dafuer'})
  await Kai.call('stimme_setzen',{id:question.id,beitrag:1,stimme:'zuruecknehmen'})
  for (const p of [Kim,Kai]) await p.call('stimme_setzen',{id:question.id,beitrag:0,stimme:'dafuer'})
  await Kai.call('stimme_setzen',{id:question.id,beitrag:0,stimme:'zuruecknehmen'})
  assert.deepEqual((await Kai.call('lesen',{bereich:'diskussionen',id:question.id})).zustimmung,['Kim'])
  const reply=async()=> (await Kai.call('lesen',{bereich:'diskussionen',id:question.id})).beitraege.eintraege[0]
  for (const [vote,points] of [['dagegen',-1],['dagegen',-1],['dafuer',1],['dagegen',-1],['zuruecknehmen',0]]) {
    await Kai.call('stimme_setzen',{id:question.id,beitrag:1,stimme: vote})
    assert.equal((await reply()).punkte,points)
    assert.equal((await Kai.call('lesen',{bereich:'mitglieder',id:'Kim'})).karma,points)
  }
  await Kim.call('stimme_setzen',{id:question.id,beitrag:0,stimme:'dagegen'})
  const questionWithVote=await Kim.call('lesen',{bereich:'diskussionen',id:question.id})
  assert.equal(questionWithVote.punkte,-1)
  assert.equal(questionWithVote.eigene_stimme,'dagegen')
  await Kai.call('diskussion_umschalten',{id:question.id,abgeschlossen:true})
  await Kim.fails('stimme_setzen',{id:question.id,beitrag:0,stimme:'dafuer'},/abgeschlossen/)
  await Kim.call('diskussion_umschalten',{id:question.id,abgeschlossen:false})
  await Kai.fails('entscheidung_festhalten',{id:question.id,ergebnis:'Ja',begruendung:'x'},/Verwaltung/)
  await Kim.call('entscheidung_festhalten',{id:question.id,ergebnis:'Weiter',begruendung:'Passt'})
  await Kai.call('aufgabe_erstellen',{titel:'Folge',aus_entscheidung:question.id})
  await Kai.call('projekt_erstellen',{titel:'Folgeprojekt',ziel:'x',aus_entscheidung:question.id})
  await Kai.fails('entscheidung_aufheben',{id:question.id},/Verwaltung/)
  await Kim.call('entscheidung_aufheben',{id:question.id})

  const article=await Kai.call('artikel_erstellen',{titel:'Wissen',inhalt:'Alt'})
  const read=await Kim.call('lesen',{bereich:'artikel',id:'Wissen'})
  await Kim.call('artikel_bearbeiten',{id:article.id,stand:read.stand,ersetzungen:[{alt:'Alt',neu:'Neu ![Bild](datei:1)'}],dateien:[path]})
  assert.equal((await Kai.call('lesen',{bereich:'artikel',id:article.id,fassung:1})).inhalt,'Alt')

  const feedback=await Kai.call('feedback_erstellen',{art:'fehler',titel:'Kaputt',inhalt:'Bitte prüfen'})
  await Kim.call('kommentieren',{bereich:'feedback',id:feedback.id,inhalt:'Danke'})
  await Kim.call('feedback_abschliessen',{id:feedback.id,erledigt:true})

  await Kai.call('nachricht_senden',{an:'Kim',inhalt:'Hallo Kim'})
  assert.deepEqual((await Kim.call('ueberblick')).ungelesene_nachrichten,[{mit:'Kai',ungelesen:1}])
  assert.deepEqual(await Kim.call('nachrichten_gelesen',{von:'Kai'}),{markiert:1,weiterhin_ungelesen:0})
  await exit.warten()
  assert.ok(mails.some(m=>m.mail==='kim@example.org'))
  assert.ok((await Kim.call('profil_ansehen')).hinweise.length)
})

test('Groups, corrections and subscriptions take effect in the published service',async t=>{
  const {Kim,Kai,Lea,pool}=await launch(t,[['Lea','lea@example.org']])
  const first=await Kai.call('nachricht_senden',{an:'Kim, Lea',inhalt:'Hallo ihr'})
  await Kai.call('nachricht_senden',{an:'Lea, Kim',inhalt:'Noch etwas'})
  const reply=await Lea.call('nachricht_senden',{an:'Kai, Kim',inhalt:'Hallo zurück'})
  assert.deepEqual([first.an,reply.an,reply.link],[['Kim','Lea'],['Kai','Kim'],first.link])
  await Kai.call('nachricht_senden',{an:'Kim',inhalt:'Nur für dich'})
  const unread=async p=>(await p.call('ueberblick')).ungelesene_nachrichten
  const group={mit:['Kai','Lea'],ungelesen:3}, direct={mit:'Kai',ungelesen:1}
  assert.deepEqual((await unread(Kim)).sort((a,b)=>b.ungelesen-a.ungelesen),[group,direct])
  // Direct messages and groups are counted separately.
  assert.deepEqual(await Kim.call('nachrichten_gelesen',{von:'Lea, Kai'}),{markiert:3,weiterhin_ungelesen:0})
  assert.deepEqual(await unread(Kim),[direct])
  assert.deepEqual(await unread(Lea),[{mit:['Kai','Kim'],ungelesen:2}])
  await Lea.call('nachricht_senden',{an:'Kai, Kim',inhalt:'Eins noch'})
  assert.equal((await Kim.call('lesen',{bereich:'gespraeche',id:'Kai, Lea'})).ungelesen,1)
  await Lea.fails('nachrichten_gelesen',{von:'Kai, Kim, Unbekannt'},/Unbekannt/)

  const {id}=await Kai.call('diskussion_starten',{titel:'Was nun?'})
  await Kim.call('beitrag_schreiben',{id,inhalt:'Weitr'})
  await Kai.call('beitrag_schreiben',{id,inhalt:'Warum?',antwort_auf:1})
  const posts=async p=>(await p.call('lesen',{bereich:'diskussionen',id})).beitraege.eintraege
  const [from_kim,from_kai]=await posts(Kim)
  assert.deepEqual([from_kai.antwort_auf,from_kai.stand],[1,undefined])
  await Kai.fails('beitrag_korrigieren',{bereich:'diskussionen',id,beitrag:1,stand:from_kim.stand,inhalt:'Halt'},/nur eigene/)
  await Kim.call('beitrag_korrigieren',{bereich:'diskussionen',id,beitrag:1,stand:from_kim.stand,inhalt:'Weiter'})
  assert.deepEqual((await posts(Kai)).map(b=>[b.inhalt,b.bearbeitet]),[['Weiter',true],['Warum?',undefined]])

  assert.equal((await Lea.call('lesen',{bereich:'diskussionen',id})).abonniert,false)
  await Lea.call('diskussion_verfolgen',{id,gemerkt:true,abonniert:true})
  assert.deepEqual((await Lea.call('auflisten',{bereich:'diskussionen',gemerkt:true})).eintraege.map(f=>f.id),[id])
  assert.equal((await Kim.call('auflisten',{bereich:'diskussionen',gemerkt:true})).gesamt,0)
  // Whatever Lea changes in the browser in the meantime, the agent
  // sees immediately too.
  await pool.query("UPDATE mitte.konto SET persoenlich=persoenlich-'gemerkt' WHERE mail='lea@example.org'")
  assert.equal((await Lea.call('auflisten',{bereich:'diskussionen',gemerkt:true})).gesamt,0)

  await Kim.call('zugang_aendern',{mail:'lea@example.org',aktion:'sperren'})
  await Kai.fails('nachricht_senden',{an:'Kim, Lea',inhalt:'Noch da?'},/aktive Mitglieder.*Lea/)
  // Existing conversations with blocked members remain readable.
  assert.equal((await Kai.call('lesen',{bereich:'gespraeche',id:'Kim, Lea'})).nachrichten.eintraege.length,4)
  assert.deepEqual(await Kai.call('nachrichten_gelesen',{von:'Kim, Lea'}),{markiert:2,weiterhin_ungelesen:0})
})

test('Profile, invitations and access follow the service\'s rules',async t=>{
  const {Kim,Kai,post: mails,pool,ort: place}=await launch(t)
  assert.equal((await Kai.call('profil_bearbeiten',{ort:'Halle',beitrag:'Technik',foto:path})).ort,'Halle')
  await Kai.call('profil_bearbeiten',{linkedin:'kai-beispiel',webseite1:'https://example.org'})
  assert.deepEqual((await Kai.call('profil_bearbeiten',{webseite1:''})).kontakt,(await Kim.call('lesen',{bereich:'mitglieder',id:'Kai'})).kontakt)
  assert.match((await Kai.call('profil_ansehen')).kontakt.linkedin,/linkedin\.com\/in\/kai-beispiel/)

  // The service and the device remember the same new deadline.
  const {keks: cookie,bis: until}=Kai.sitzung.lesen(), hour=3600000
  await pool.query("UPDATE mitte.sitzung SET bis=now()+interval '1 hour' WHERE konto=(SELECT id FROM mitte.konto WHERE mail='kai@example.org')")
  Kai.sitzung.schreiben({keks: cookie,bis:Date.now()+hour})
  await Kai.call('ueberblick')
  assert.ok(Kai.sitzung.lesen().bis>=until)
  const deadlines=(await pool.query("SELECT s.bis,s.geraet FROM mitte.sitzung s JOIN mitte.konto k ON k.id=s.konto WHERE k.mail='kai@example.org' ORDER BY s.bis")).rows
  assert.ok(deadlines.at(-1).bis>Date.now()+30*24*hour)
  assert.equal(deadlines.at(-1).geraet,'Unbekanntes Gerät')
  await Kai.call('mailvorschau_setzen',{aktiv:false})
  const profile=await Kai.call('profil_ansehen')
  assert.deepEqual([profile.ort,profile.beitrag,profile.mailvorschau],['Halle','Technik',false])
  await Kai.call('mailvorschau_setzen',{aktiv:true})
  assert.equal((await Kai.call('profil_ansehen')).mailvorschau,true)

  assert.match((await Kai.call('einladung_ansehen')).text,/MITTE/)
  const {link}=await Kai.call('einladungslink_abrufen')
  assert.equal((await Kai.call('einladungslink_abrufen')).link,link)
  const fresh=await Kai.call('einladungslink_ersetzen',{link})
  assert.notEqual(fresh.link,link)
  await Kai.fails('einladungslink_ersetzen',{link},/./)

  await Kai.call('einladung_senden',{mail:'lea@example.org'})
  assert.equal(mails.filter(m=>m.mail==='lea@example.org').length,1)
  await Kai.fails('zugaenge_auflisten',{},/Verwaltung/)
  await Kai.fails('zugang_aendern',{mail:'kim@example.org',aktion:'sperren'},/Verwaltung/)
  // A name must not fake someone else's address in administration.
  await pool.query("UPDATE mitte.konto SET name='Kai · kim@example.org' WHERE mail='kai@example.org'")
  const {zugaenge: accesses}=await Kim.call('zugaenge_auflisten')
  assert.deepEqual(accesses.map(z=>z.mail).sort(),['kai@example.org','kim@example.org','lea@example.org'])
  assert.equal(accesses.find(z=>z.mail==='lea@example.org').eingeladen_von,'Kai · kim@example.org')
  await Kim.call('zugang_aendern',{mail:'mia@example.org',aktion:'freigeben'})
  await Kim.fails('zugang_aendern',{mail:'kim@example.org',aktion:'sperren'},/eigenen/)
  assert.equal((await Kim.call('zugang_aendern',{mail:'kai@example.org',aktion:'sperren'})).zugang.gesperrt,true)
  await Kai.fails('ueberblick',{},/./)
  // Blocked members are no longer in the directory. An ambiguous line then stays unclear.
  await pool.query("UPDATE mitte.konto SET name='Kai · kim@example.org · Eingeladen von' WHERE mail='kai@example.org'")
  assert.ok((await Kim.call('zugaenge_auflisten')).zugaenge.some(z=>z.unklar?.includes('kai@example.org')))
  await Kim.fails('zugang_aendern',{mail:'kai@example.org',aktion:'aktivieren'},/keinen Zugang/)
  await pool.query("UPDATE mitte.konto SET name='Kai' WHERE mail='kai@example.org'")
  assert.equal((await Kim.call('zugang_aendern',{mail:'kai@example.org',aktion:'aktivieren'})).zugang.gesperrt,false)

  const before=(await pool.query('SELECT count(*)::int AS n FROM mitte.sitzung')).rows[0].n
  assert.equal(await signOut(place,Kim.sitzung),true)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM mitte.sitzung')).rows[0].n,before-1)
  await Kim.fails('ueberblick',{},/anmelden/)
})

test('A local AI app needs its own approval and admins, and write permission for preparing',async t=>{
  const {Kim,Kai,ort: place,pool,post: mails}=await launch(t)
  const names=async app=>(await app.client.listTools()).tools.map(w=>w.name).filter(n=>n.startsWith('bewerbung'))
  assert.deepEqual(await names(Kim),[])
  const access={MITTE_BEWERBUNGEN:'1'}
  const read=await mcp(t,place,Kim.konfiguration,access)
  assert.deepEqual(await names(read),['bewerbungen_auflisten','bewerbung_lesen'])
  const foreign=await mcp(t,place,Kai.konfiguration,access)
  await foreign.fails('bewerbungen_auflisten',{},/Berechtigung|verboten|Zugriff/i)
  const app=await mcp(t,place,Kim.konfiguration,{...access,MITTE_SCHREIBEN:'1'})
  await pool.query("INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang,zustand) VALUES ('Nora','nora@example.org','Hallo',now(),'pruefung')")
  const [b]=await read.call('bewerbungen_auflisten')
  const {stand: state}=await read.call('bewerbung_lesen',{id:b.id})
  await app.call('bewerbung_vorbereiten',{id:b.id,stand: state,art:'absage',nachricht:'Danke fürs Mitmachen.'})
  assert.equal((await pool.query('SELECT app FROM mitte.bewerbungsentwurf')).rows[0].app,'Lokal · pruefung')
  assert.equal(mails.length,0)
  await signOut(place,Kim.sitzung)
  assert.equal((await pool.query('SELECT * FROM mitte.bewerbungsentwurf')).rowCount,0)
})

test('A reply names the number of its message and no internal id',async t=>{
  const {Kim,Kai,pool}=await launch(t)
  await Kai.call('nachricht_senden',{an:'Kim',inhalt:'Passt Donnerstag?'})
  await Kim.call('nachricht_senden',{an:'Kai',inhalt:'Ja, gern'})
  // Only the app can reply to a certain message, so set the reference as its service does.
  const {rows}=await pool.query("SELECT id FROM mitte.eintrag WHERE bereich='nachrichten' ORDER BY erstellt")
  await pool.query('UPDATE mitte.eintrag SET antwort_auf=$2 WHERE id=$1',[rows[1].id,rows[0].id])
  const {nachrichten:{eintraege: list}}=await Kai.call('lesen',{bereich:'gespraeche',id:'Kim'})
  assert.deepEqual(list.map(n=>[n.inhalt,n.antwort_auf]),[['Passt Donnerstag?',undefined],['Ja, gern',1]])
  assert.ok(!JSON.stringify(list).includes(rows[0].id))
})
