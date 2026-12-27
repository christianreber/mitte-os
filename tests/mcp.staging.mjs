import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { abmelden, anmelden } from '../apps/mcp/anmeldung.mjs'
import { ablage } from '../apps/mcp/sitzung.mjs'
import { bildpfad as pfad, mcp, ordner } from './mcpverbindung.mjs'
import { pruefumgebung } from './pruefumgebung.mjs'

const passwort=randomUUID()

// Der Dienst vergleicht Origin mit seiner Adresse. Sie muss deshalb vor dem Start feststehen.
async function freierPort() {
  const server=createServer().listen(0,'127.0.0.1')
  await once(server,'listening')
  const {port}=server.address()
  await new Promise(resolve=>server.close(resolve))
  return port
}
async function starten(t,weitere=[]) {
  const u=await pruefumgebung(t,await freierPort())
  await u.pool.query("INSERT INTO mitte.konto(mail,verwaltung) VALUES('kim@example.org',true),('kai@example.org',false)")
  for (const [,mail] of weitere) await u.pool.query('INSERT INTO mitte.konto(mail) VALUES($1)',[mail])
  // Wie beim echten Anbieter gibt es den Schlüssel nur bis zur Einrichtung des zweiten Faktors.
  const pruefen=u.anbieter.anmelden, eingerichtet=new Set()
  u.anbieter.anmelden=async(k,pw)=>{
    const {uri,bestaetigen}=await pruefen(k,pw)
    return {uri:eingerichtet.has(k.uid)?undefined:uri,async bestaetigen(code) {
      const ok=await bestaetigen(code)
      if (ok) eingerichtet.add(k.uid)
      return ok
    }}
  }
  const personen={}
  for (const [name,mail] of [['Kim','kim@example.org'],['Kai','kai@example.org'],...weitere]) {
    const b=u.browser()
    await b('/einladung',{mail})
    await b('/einladung',{mail,code:u.post.at(-1).text.match(/\d{6}/)[0]})
    await b('/einladung/abschliessen',{mail,name,passwort})
    const konfiguration=await ordner(t), sitzung=ablage(u.ort,{XDG_CONFIG_HOME:konfiguration}), meldungen=[]
    let antworten=[mail,passwort]
    await assert.rejects(anmelden(u.ort,sitzung,async()=>antworten.shift()),/zuerst im Browser/)
    assert.equal((await b('/zweiter-faktor',{code:'123456'})).status,303)
    antworten=[mail,passwort,'000000','123 456']
    await anmelden(u.ort,sitzung,async()=>antworten.shift(),m=>meldungen.push(m))
    assert.equal(meldungen.length,1)
    personen[name]={...await mcp(t,u.ort,konfiguration,{MITTE_SCHREIBEN:'1'}),sitzung}
  }
  u.post.length=0
  return {...u,...personen}
}

test('Der veröffentlichte Dienst nimmt alle Änderungen des MCP-Servers an',async t=>{
  const {Kim,Kai,pool,post,ausgang}=await starten(t)
  assert.equal((await Kim.rufen('morgenueberblick')).zeitzone,'Europe/Berlin')
  assert.ok((await Kai.rufen('automationen')).vorschlaege.some(v=>v.auftrag.includes('roadmap')))
  const team=await Kai.rufen('team_erstellen',{name:'Technik',mitglieder:['ich']})
  await Kai.rufen('team_bearbeiten',{id:team.id,name:'Technikteam',aufnehmen:['Kim']})
  const projekt=await Kai.rufen('projekt_erstellen',{titel:'Eigenes',ziel:'Ohne Team'})
  await Kai.rufen('projekt_bearbeiten',{id:projekt.id,team:'Technikteam',person:'ich',phase:'In Arbeit',symbol:'code'})
  await Kai.scheitert('projekt_bearbeiten',{id:projekt.id,team:''},/Verwaltung|Team/)

  await Kai.scheitert('aufgabe_erstellen',{titel:'Ohne Person',status:'arbeit'},/verantwortliche Person/)
  const aufgabe=await Kai.rufen('aufgabe_erstellen',{titel:'Mit Bild',inhalt:'Siehe',projekt:'Eigenes',person:'Kim',dateien:[pfad]})
  assert.equal(aufgabe.code,'MIT-01')
  const {stand}=await Kim.rufen('lesen',{bereich:'aufgaben',id:aufgabe.code})
  await Kim.rufen('aufgabe_bearbeiten',{id:aufgabe.code,titel:'Ohne Bild',inhalt:'Text',stand,status:'arbeit',prioritaet:'hoch'})
  await Kim.scheitert('aufgabe_bearbeiten',{id:aufgabe.code,person:''},/verantwortliche Person/)
  for (const p of [Kim,Kai]) await p.rufen('kommentieren',{bereich:'aufgaben',id:aufgabe.id,inhalt:'Gut'})
  await Kai.rufen('aufgabe_bearbeiten',{id:aufgabe.id,status:'fertig',person:''})

  const frage=await Kai.rufen('diskussion_starten',{titel:'Was nun?',projekt:'Eigenes'})
  await Kim.rufen('beitrag_schreiben',{id:frage.id,inhalt:'Weiter'})
  await Kai.rufen('stimme_setzen',{id:frage.id,beitrag:1,stimme:'dafuer'})
  await Kai.rufen('stimme_setzen',{id:frage.id,beitrag:1,stimme:'zuruecknehmen'})
  for (const p of [Kim,Kai]) await p.rufen('stimme_setzen',{id:frage.id,beitrag:0,stimme:'dafuer'})
  await Kai.rufen('stimme_setzen',{id:frage.id,beitrag:0,stimme:'zuruecknehmen'})
  assert.deepEqual((await Kai.rufen('lesen',{bereich:'diskussionen',id:frage.id})).zustimmung,['Kim'])
  const antwort=async()=> (await Kai.rufen('lesen',{bereich:'diskussionen',id:frage.id})).beitraege.eintraege[0]
  for (const [stimme,punkte] of [['dagegen',-1],['dagegen',-1],['dafuer',1],['dagegen',-1],['zuruecknehmen',0]]) {
    await Kai.rufen('stimme_setzen',{id:frage.id,beitrag:1,stimme})
    assert.equal((await antwort()).punkte,punkte)
    assert.equal((await Kai.rufen('lesen',{bereich:'mitglieder',id:'Kim'})).karma,punkte)
  }
  await Kim.rufen('stimme_setzen',{id:frage.id,beitrag:0,stimme:'dagegen'})
  const frageMitStimme=await Kim.rufen('lesen',{bereich:'diskussionen',id:frage.id})
  assert.equal(frageMitStimme.punkte,-1)
  assert.equal(frageMitStimme.eigene_stimme,'dagegen')
  // Eine laufende Abstimmung nennt den Grund, statt zum Wiederholen aufzufordern.
  await pool.query('INSERT INTO mitte.beschlussvorlage(id,inhalt) VALUES($1,$2)',[frage.id,{id:frage.id,fassungen:[],punkte:[],pruefungen:[],abstimmungen:[{frist:Date.now()+60000}]}])
  await Kai.scheitert('diskussion_umschalten',{id:frage.id,abgeschlossen:true},/läuft eine Abstimmung/)
  await pool.query('DELETE FROM mitte.beschlussvorlage')
  await Kai.rufen('diskussion_umschalten',{id:frage.id,abgeschlossen:true})
  await Kim.scheitert('stimme_setzen',{id:frage.id,beitrag:0,stimme:'dafuer'},/abgeschlossen/)
  await Kim.rufen('diskussion_umschalten',{id:frage.id,abgeschlossen:false})
  await Kai.scheitert('entscheidung_festhalten',{id:frage.id,ergebnis:'Ja',begruendung:'x'},/Verwaltung/)
  await Kim.rufen('entscheidung_festhalten',{id:frage.id,ergebnis:'Weiter',begruendung:'Passt'})
  await Kai.rufen('aufgabe_erstellen',{titel:'Folge',aus_entscheidung:frage.id})
  await Kai.rufen('projekt_erstellen',{titel:'Folgeprojekt',ziel:'x',aus_entscheidung:frage.id})
  await Kai.scheitert('entscheidung_aufheben',{id:frage.id},/Verwaltung/)
  await Kim.rufen('entscheidung_aufheben',{id:frage.id})

  const artikel=await Kai.rufen('artikel_erstellen',{titel:'Wissen',inhalt:'Alt'})
  const gelesen=await Kim.rufen('lesen',{bereich:'artikel',id:'Wissen'})
  await Kim.rufen('artikel_bearbeiten',{id:artikel.id,stand:gelesen.stand,ersetzungen:[{alt:'Alt',neu:'Neu ![Bild](datei:1)'}],dateien:[pfad]})
  assert.equal((await Kai.rufen('lesen',{bereich:'artikel',id:artikel.id,fassung:1})).inhalt,'Alt')

  const feedback=await Kai.rufen('feedback_erstellen',{art:'fehler',titel:'Kaputt',inhalt:'Bitte prüfen'})
  await Kim.rufen('kommentieren',{bereich:'feedback',id:feedback.id,inhalt:'Danke'})
  await Kim.rufen('feedback_abschliessen',{id:feedback.id,erledigt:true})

  await Kai.rufen('nachricht_senden',{an:'Kim',inhalt:'Hallo Kim'})
  assert.deepEqual((await Kim.rufen('ueberblick')).ungelesene_nachrichten,[{mit:'Kai',ungelesen:1}])
  assert.deepEqual(await Kim.rufen('nachrichten_gelesen',{von:'Kai'}),{markiert:1,weiterhin_ungelesen:0})
  await ausgang.warten()
  assert.ok(post.some(m=>m.mail==='kim@example.org'))
  assert.ok((await Kim.rufen('profil_ansehen')).hinweise.length)
})

test('Gruppen, Korrekturen und Abonnements gelten im veröffentlichten Dienst',async t=>{
  const {Kim,Kai,Lea,pool}=await starten(t,[['Lea','lea@example.org']])
  const erste=await Kai.rufen('nachricht_senden',{an:'Kim, Lea',inhalt:'Hallo ihr'})
  await Kai.rufen('nachricht_senden',{an:'Lea, Kim',inhalt:'Noch etwas'})
  const antwort=await Lea.rufen('nachricht_senden',{an:'Kai, Kim',inhalt:'Hallo zurück'})
  assert.deepEqual([erste.an,antwort.an,antwort.link],[['Kim','Lea'],['Kai','Kim'],erste.link])
  await Kai.rufen('nachricht_senden',{an:'Kim',inhalt:'Nur für dich'})
  const ungelesen=async p=>(await p.rufen('ueberblick')).ungelesene_nachrichten
  const gruppe={mit:['Kai','Lea'],ungelesen:3}, direkt={mit:'Kai',ungelesen:1}
  assert.deepEqual((await ungelesen(Kim)).sort((a,b)=>b.ungelesen-a.ungelesen),[gruppe,direkt])
  // Direktnachrichten und Gruppen zählen getrennt.
  assert.deepEqual(await Kim.rufen('nachrichten_gelesen',{von:'Lea, Kai'}),{markiert:3,weiterhin_ungelesen:0})
  assert.deepEqual(await ungelesen(Kim),[direkt])
  assert.deepEqual(await ungelesen(Lea),[{mit:['Kai','Kim'],ungelesen:2}])
  await Lea.rufen('nachricht_senden',{an:'Kai, Kim',inhalt:'Eins noch'})
  assert.equal((await Kim.rufen('lesen',{bereich:'gespraeche',id:'Kai, Lea'})).ungelesen,1)
  await Lea.scheitert('nachrichten_gelesen',{von:'Kai, Kim, Unbekannt'},/Unbekannt/)

  const {id}=await Kai.rufen('diskussion_starten',{titel:'Was nun?'})
  await Kim.rufen('beitrag_schreiben',{id,inhalt:'Weitr'})
  await Kai.rufen('beitrag_schreiben',{id,inhalt:'Warum?',antwort_auf:1})
  const beitraege=async p=>(await p.rufen('lesen',{bereich:'diskussionen',id})).beitraege.eintraege
  const [von_kim,von_kai]=await beitraege(Kim)
  assert.deepEqual([von_kai.antwort_auf,von_kai.stand],[1,undefined])
  await Kai.scheitert('beitrag_korrigieren',{bereich:'diskussionen',id,beitrag:1,stand:von_kim.stand,inhalt:'Halt'},/nur eigene/)
  await Kim.rufen('beitrag_korrigieren',{bereich:'diskussionen',id,beitrag:1,stand:von_kim.stand,inhalt:'Weiter'})
  assert.deepEqual((await beitraege(Kai)).map(b=>[b.inhalt,b.bearbeitet]),[['Weiter',true],['Warum?',undefined]])

  assert.equal((await Lea.rufen('lesen',{bereich:'diskussionen',id})).abonniert,false)
  await Lea.rufen('diskussion_verfolgen',{id,gemerkt:true,abonniert:true})
  assert.deepEqual((await Lea.rufen('auflisten',{bereich:'diskussionen',gemerkt:true})).eintraege.map(f=>f.id),[id])
  assert.equal((await Kim.rufen('auflisten',{bereich:'diskussionen',gemerkt:true})).gesamt,0)
  // Was Lea inzwischen im Browser ändert, sieht auch der Agent sofort.
  await pool.query("UPDATE mitte.konto SET persoenlich=persoenlich-'gemerkt' WHERE mail='lea@example.org'")
  assert.equal((await Lea.rufen('auflisten',{bereich:'diskussionen',gemerkt:true})).gesamt,0)

  await Kim.rufen('zugang_aendern',{mail:'lea@example.org',aktion:'sperren'})
  await Kai.scheitert('nachricht_senden',{an:'Kim, Lea',inhalt:'Noch da?'},/aktive Mitglieder.*Lea/)
  // Bestehende Gespräche mit gesperrten Mitgliedern bleiben lesbar.
  assert.equal((await Kai.rufen('lesen',{bereich:'gespraeche',id:'Kim, Lea'})).nachrichten.eintraege.length,4)
  assert.deepEqual(await Kai.rufen('nachrichten_gelesen',{von:'Kim, Lea'}),{markiert:2,weiterhin_ungelesen:0})
})

test('Profil, Einladungen und Zugänge folgen den Regeln des Dienstes',async t=>{
  const {Kim,Kai,post,pool,ort}=await starten(t)
  assert.equal((await Kai.rufen('profil_bearbeiten',{ort:'Halle',beitrag:'Technik',foto:pfad})).ort,'Halle')
  await Kai.rufen('profil_bearbeiten',{linkedin:'kai-beispiel',webseite1:'https://example.org'})
  assert.deepEqual((await Kai.rufen('profil_bearbeiten',{webseite1:''})).kontakt,(await Kim.rufen('lesen',{bereich:'mitglieder',id:'Kai'})).kontakt)
  assert.match((await Kai.rufen('profil_ansehen')).kontakt.linkedin,/linkedin\.com\/in\/kai-beispiel/)

  // Der Dienst und das Gerät merken sich dieselbe neue Frist.
  const {keks,bis}=Kai.sitzung.lesen(), stunde=3600000
  await pool.query("UPDATE mitte.sitzung SET bis=now()+interval '1 hour' WHERE konto=(SELECT id FROM mitte.konto WHERE mail='kai@example.org')")
  Kai.sitzung.schreiben({keks,bis:Date.now()+stunde})
  await Kai.rufen('ueberblick')
  assert.ok(Kai.sitzung.lesen().bis>=bis)
  const fristen=(await pool.query("SELECT s.bis,s.geraet FROM mitte.sitzung s JOIN mitte.konto k ON k.id=s.konto WHERE k.mail='kai@example.org' ORDER BY s.bis")).rows
  assert.ok(fristen.at(-1).bis>Date.now()+30*24*stunde)
  assert.equal(fristen.at(-1).geraet,'Unbekanntes Gerät')
  await Kai.rufen('mailvorschau_setzen',{aktiv:false})
  const profil=await Kai.rufen('profil_ansehen')
  assert.deepEqual([profil.ort,profil.beitrag,profil.mailvorschau],['Halle','Technik',false])
  await Kai.rufen('mailvorschau_setzen',{aktiv:true})
  assert.equal((await Kai.rufen('profil_ansehen')).mailvorschau,true)

  assert.match((await Kai.rufen('einladung_ansehen')).text,/MITTE/)
  const {link}=await Kai.rufen('einladungslink_abrufen')
  assert.equal((await Kai.rufen('einladungslink_abrufen')).link,link)
  const neu=await Kai.rufen('einladungslink_ersetzen',{link})
  assert.notEqual(neu.link,link)
  await Kai.scheitert('einladungslink_ersetzen',{link},/./)

  await Kai.rufen('einladung_senden',{mail:'lea@example.org'})
  assert.equal(post.filter(m=>m.mail==='lea@example.org').length,1)
  await Kai.scheitert('zugaenge_auflisten',{},/Verwaltung/)
  await Kai.scheitert('zugang_aendern',{mail:'kim@example.org',aktion:'sperren'},/Verwaltung/)
  // Ein Name darf in der Verwaltung keine fremde Adresse vortäuschen.
  await pool.query("UPDATE mitte.konto SET name='Kai · kim@example.org' WHERE mail='kai@example.org'")
  const {zugaenge}=await Kim.rufen('zugaenge_auflisten')
  assert.deepEqual(zugaenge.map(z=>z.mail).sort(),['kai@example.org','kim@example.org','lea@example.org'])
  assert.equal(zugaenge.find(z=>z.mail==='lea@example.org').eingeladen_von,'Kai · kim@example.org')
  await Kim.rufen('zugang_aendern',{mail:'mia@example.org',aktion:'freigeben'})
  await Kim.scheitert('zugang_aendern',{mail:'kim@example.org',aktion:'sperren'},/eigenen/)
  assert.equal((await Kim.rufen('zugang_aendern',{mail:'kai@example.org',aktion:'sperren'})).zugang.gesperrt,true)
  await Kai.scheitert('ueberblick',{},/./)
  // Gesperrte stehen nicht mehr im Verzeichnis. Eine mehrdeutige Zeile bleibt dann unklar.
  await pool.query("UPDATE mitte.konto SET name='Kai · kim@example.org · Eingeladen von' WHERE mail='kai@example.org'")
  assert.ok((await Kim.rufen('zugaenge_auflisten')).zugaenge.some(z=>z.unklar?.includes('kai@example.org')))
  await Kim.scheitert('zugang_aendern',{mail:'kai@example.org',aktion:'aktivieren'},/keinen Zugang/)
  await pool.query("UPDATE mitte.konto SET name='Kai' WHERE mail='kai@example.org'")
  assert.equal((await Kim.rufen('zugang_aendern',{mail:'kai@example.org',aktion:'aktivieren'})).zugang.gesperrt,false)

  const vorher=(await pool.query('SELECT count(*)::int AS n FROM mitte.sitzung')).rows[0].n
  assert.equal(await abmelden(ort,Kim.sitzung),true)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM mitte.sitzung')).rows[0].n,vorher-1)
  await Kim.scheitert('ueberblick',{},/anmelden/)
})
