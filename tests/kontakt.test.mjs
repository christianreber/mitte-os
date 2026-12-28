import test from 'node:test'
import assert from 'node:assert/strict'
import { kontaktAenderung } from '../apps/api/kontakt.mjs'
import { arbeitsbereich } from './arbeitsbereich.mjs'

const pruefen=(feld,wert)=>kontaktAenderung({[feld]:wert,['bisher-'+feld]:''})
const gespeichert=(feld,wert)=>pruefen(feld,wert).neu?.[feld]

test('Namen und Links zu Netzwerken werden zu einer einheitlichen Adresse',()=>{
  for (const [feld,ziel,...eingaben] of [
    ['instagram','https://www.instagram.com/kim.b','@kim.b','kim.b','instagram.com/kim.b/','http://m.instagram.com/kim.b?igsh=1#a'],
    ['x','https://x.com/kim_b','@kim_b','https://twitter.com/kim_b','x.com/@kim_b','https://mobile.twitter.com/kim_b?s=20'],
    ['linkedin','https://www.linkedin.com/in/kim-b','kim-b','https://de.linkedin.com/in/kim-b/'],
    ['linkedin','https://www.linkedin.com/company/mitte','https://www.linkedin.com/company/mitte'],
    ['linkedin','https://www.linkedin.com/in/j%C3%B6rg','https://www.linkedin.com/in/j%C3%B6rg','linkedin.com/in/jörg'],
    ['crunchbase','https://www.crunchbase.com/person/kim-b','kim-b','crunchbase.com/person/kim-b'],
    ['crunchbase','https://www.crunchbase.com/organization/mitte','https://www.crunchbase.com/organization/mitte'],
    ['github','https://github.com/kim-b','@kim-b','https://github.com/kim-b/']
  ]) for (const eingabe of eingaben) assert.equal(gespeichert(feld,` ${eingabe} `),ziel,feld+': '+eingabe)
})

test('Auch längere kodierte Profiladressen lassen sich unverändert wieder speichern',()=>{
  for (const feld of ['linkedin','crunchbase']) {
    const ziel=gespeichert(feld,'δοκιμαστικό-όνομα-δοκιμαστικό-όνομα')
    assert.ok(ziel.length>200)
    assert.equal(gespeichert(feld,ziel),ziel)
    assert.ok(pruefen(feld,'a'.repeat(101)).fehler)
  }
})

test('Fremde Adressen, andere Schemata und Unterseiten werden mit einem Hinweis abgewiesen',()=>{
  for (const [feld,...eingaben] of [
    ['instagram','https://example.org/kim','https://instagram.com@example.org/kim','https://instagram.com.example.org/kim',
      'javascript:alert(1)//instagram.com/kim','https://www.instagram.com/p/abc','instagram.com','https://instagram.com:8443/kim','..','a'.repeat(31)],
    ['x','https://github.com/kim','https://x.com/kim/status/1','https://notx.com/kim','kim b'],
    ['linkedin','https://www.linkedin.com/feed','https://www.linkedin.com/kim','https://linkedin.com/in/kim%2F..%2Fx','https://linkedin.com/in/%E0%A4%A'],
    ['github','https://github.com/kim/projekt','https://gist.github.com/kim','"><script>'],
    ['webseite1','javascript:alert(1)','data:text/html,x','ftp://example.org','https://kim:geheim@example.org','localhost','http://127.0.0.1/','https://example.org/'+'a'.repeat(200)],
    ['telefon','123','anrufen','+49 30 1234567;ext=1','1'.repeat(16),'+49+30 12345'],
    ['kontaktmail','kim','kim@example','kim@example.org?bcc=b@example.org','a@b@example.org','Kim <kim@example.org>','a b@example.org']
  ]) for (const eingabe of eingaben) assert.ok(pruefen(feld,eingabe).fehler,feld+': '+eingabe)
  assert.match(pruefen('github','https://example.org/kim').fehler,/GitHub/)
})

test('Websites, Telefon und E-Mail bleiben lesbar, leere Felder werden entfernt',()=>{
  assert.equal(gespeichert('webseite1','example.org/über?a=1#b'),'https://example.org/%C3%BCber?a=1#b')
  assert.equal(gespeichert('webseite2','http://example.org'),'http://example.org/')
  assert.equal(gespeichert('telefon',' +49 (0)30 / 123-45.67 '),'+49 (0)30 / 123-45.67')
  assert.equal(gespeichert('kontaktmail','kim+os@example.org'),'kim+os@example.org')
  assert.equal(gespeichert('github','  '),'')
  assert.deepEqual(kontaktAenderung({ort:'Köln'}),{})
  assert.ok(kontaktAenderung({github:'kim'}).fehler)
})

test('Das Mitgliedsprofil zeigt nur ausgefüllte Angaben und gibt sie sicher aus',()=>{
  const {ausfuehren,oeffnen}=arbeitsbereich()
  ausfuehren(`daten.konten.push({konto:2,name:'Kai <b>',status:'aktiv',verwaltung:false,ort:'Köln',kontakt:{
    telefon:'+49 (0)30 1234567',kontaktmail:'kai+a@example.org',github:'https://github.com/kai',webseite1:'javascript:alert(1)',webseite2:'https://example.org/"><script>'}})
    kontenLaden(daten,{id:1,name:'Kim Beispiel',verwaltung:true,mail:'anmeldung@example.org'},daten.konten)`)
  assert.deepEqual(oeffnen('mitglieder/2'),[['Mitglieder','mitglieder'],['Kai <b>']])
  const seite=ausfuehren('gemeinsam.mitglieder()')
  assert.match(seite,/href="tel:\+49301234567"/)
  assert.match(seite,/href="mailto:kai%2Ba@example\.org"/)
  assert.match(seite,/href="https:\/\/github\.com\/kai" rel="noreferrer">github\.com\/kai</)
  assert.match(seite,/Nachricht schreiben/)
  assert.doesNotMatch(seite,/data-aktion="anrufen"/)
  // Erst mit eingerichtetem Videodienst gibt es den Knopf, nie für das eigene Profil.
  ausfuehren("profil().konferenz='cloud'")
  assert.match(ausfuehren('gemeinsam.mitglieder()'),/data-aktion="anrufen" data-wert="2"\s+aria-label="Kai &lt;b&gt; anrufen"/)
  assert.doesNotMatch(seite,/href="javascript|<script>|Kai <b>|Instagram|LinkedIn|Profil bearbeiten/)

  oeffnen('mitglieder/1')
  const eigenes=ausfuehren('gemeinsam.mitglieder()')
  assert.match(eigenes,/href="\/os\/konto\/profil\?aus=mitglieder"/)
  assert.doesNotMatch(eigenes,/Kontakt und Links|anmeldung@example/)
  for (const pfad of ['konto/profil','konto/sicherheit']) {
    assert.deepEqual(oeffnen(pfad+'?aus=mitglieder'),[['Mitglieder','mitglieder'],['Mein Profil']])
  }
  const formular=ausfuehren("kontoSeite('profil')")
  assert.doesNotMatch(formular,/Angemeldete Geräte|Kontozugang|Passkeys/)
  assert.doesNotMatch(ausfuehren("kontoSeite('sicherheit')"),/profilbild|Kontakt und Links|MCP-Verbindungen/)
  assert.match(formular,/name="kontaktmail"[^>]*value=""/)
  oeffnen('mitglieder')
  const liste=ausfuehren('gemeinsam.mitglieder()')
  assert.equal(liste.match(/aria-label="Mein Profil bearbeiten"/g).length,1)
  assert.match(liste,/href="\/os\/mitglieder\/2"/)
})
