import test from 'node:test'
import assert from 'node:assert/strict'
import { contactChange } from '../apps/api/contact.mjs'
import { workspace } from './workspace.mjs'

const check=(field,value)=>contactChange({[field]:value,['bisher-'+field]:''})
const saved=(field,value)=>check(field,value).neu?.[field]

test('Names and links to networks become a uniform address',()=>{
  for (const [field,target,...inputs] of [
    ['instagram','https://www.instagram.com/kim.b','@kim.b','kim.b','instagram.com/kim.b/','http://m.instagram.com/kim.b?igsh=1#a'],
    ['x','https://x.com/kim_b','@kim_b','https://twitter.com/kim_b','x.com/@kim_b','https://mobile.twitter.com/kim_b?s=20'],
    ['linkedin','https://www.linkedin.com/in/kim-b','kim-b','https://de.linkedin.com/in/kim-b/'],
    ['linkedin','https://www.linkedin.com/company/mitte','https://www.linkedin.com/company/mitte'],
    ['linkedin','https://www.linkedin.com/in/j%C3%B6rg','https://www.linkedin.com/in/j%C3%B6rg','linkedin.com/in/jörg'],
    ['crunchbase','https://www.crunchbase.com/person/kim-b','kim-b','crunchbase.com/person/kim-b'],
    ['crunchbase','https://www.crunchbase.com/organization/mitte','https://www.crunchbase.com/organization/mitte'],
    ['github','https://github.com/kim-b','@kim-b','https://github.com/kim-b/']
  ]) for (const input of inputs) assert.equal(saved(field,` ${input} `),target,field+': '+input)
})

test('Longer encoded profile addresses can also be saved again unchanged',()=>{
  for (const field of ['linkedin','crunchbase']) {
    const target=saved(field,'δοκιμαστικό-όνομα-δοκιμαστικό-όνομα')
    assert.ok(target.length>200)
    assert.equal(saved(field,target),target)
    assert.ok(check(field,'a'.repeat(101)).fehler)
  }
})

test('Foreign addresses, other schemes and subpages are rejected with a notice',()=>{
  for (const [field,...inputs] of [
    ['instagram','https://example.org/kim','https://instagram.com@example.org/kim','https://instagram.com.example.org/kim',
      'javascript:alert(1)//instagram.com/kim','https://www.instagram.com/p/abc','instagram.com','https://instagram.com:8443/kim','..','a'.repeat(31)],
    ['x','https://github.com/kim','https://x.com/kim/status/1','https://notx.com/kim','kim b'],
    ['linkedin','https://www.linkedin.com/feed','https://www.linkedin.com/kim','https://linkedin.com/in/kim%2F..%2Fx','https://linkedin.com/in/%E0%A4%A'],
    ['github','https://github.com/kim/projekt','https://gist.github.com/kim','"><script>'],
    ['webseite1','javascript:alert(1)','data:text/html,x','ftp://example.org','https://kim:geheim@example.org','localhost','http://127.0.0.1/','https://example.org/'+'a'.repeat(200)],
    ['telefon','123','anrufen','+49 30 1234567;ext=1','1'.repeat(16),'+49+30 12345'],
    ['kontaktmail','kim','kim@example','kim@example.org?bcc=b@example.org','a@b@example.org','Kim <kim@example.org>','a b@example.org']
  ]) for (const input of inputs) assert.ok(check(field,input).fehler,field+': '+input)
  assert.match(check('github','https://example.org/kim').fehler,/GitHub/)
})

test('Websites, phone and email stay readable, empty fields are removed',()=>{
  assert.equal(saved('webseite1','example.org/über?a=1#b'),'https://example.org/%C3%BCber?a=1#b')
  assert.equal(saved('webseite2','http://example.org'),'http://example.org/')
  assert.equal(saved('telefon',' +49 (0)30 / 123-45.67 '),'+49 (0)30 / 123-45.67')
  assert.equal(saved('kontaktmail','kim+os@example.org'),'kim+os@example.org')
  assert.equal(saved('github','  '),'')
  assert.deepEqual(contactChange({ort:'Köln'}),{})
  assert.ok(contactChange({github:'kim'}).fehler)
})

test('The member profile only shows filled-in details and outputs them safely',()=>{
  const {run,oeffnen: openEntry}=workspace()
  run(`data.konten.push({konto:2,name:'Kai <b>',status:'aktiv',verwaltung:false,ort:'Köln',kontakt:{
    telefon:'+49 (0)30 1234567',kontaktmail:'kai+a@example.org',github:'https://github.com/kai',webseite1:'javascript:alert(1)',webseite2:'https://example.org/"><script>'}})
    loadAccounts(data,{id:1,name:'Kim Beispiel',verwaltung:true,mail:'anmeldung@example.org'},data.konten)`)
  assert.deepEqual(openEntry('mitglieder/2'),[['Mitglieder','mitglieder'],['Kai <b>']])
  const page=run('shared.mitglieder()')
  assert.match(page,/href="tel:\+49301234567"/)
  assert.match(page,/href="mailto:kai%2Ba@example\.org"/)
  assert.match(page,/href="https:\/\/github\.com\/kai" rel="noreferrer">github\.com\/kai</)
  assert.match(page,/Nachricht schreiben/)
  assert.doesNotMatch(page,/data-aktion="anrufen"/)
  // The button only exists once a video service is set up, never for your own
  // profile.
  run("profile().konferenz='cloud'")
  assert.match(run('shared.mitglieder()'),/data-aktion="anrufen" data-wert="2"\s+aria-label="Kai &lt;b&gt; anrufen"/)
  assert.doesNotMatch(page,/href="javascript|<script>|Kai <b>|Instagram|LinkedIn|Profil bearbeiten/)

  openEntry('mitglieder/1')
  const own=run('shared.mitglieder()')
  assert.match(own,/href="\/os\/konto\/profil\?aus=mitglieder"/)
  assert.doesNotMatch(own,/Kontakt und Links|anmeldung@example/)
  for (const path of ['konto/profil','konto/sicherheit']) {
    assert.deepEqual(openEntry(path+'?aus=mitglieder'),[['Mitglieder','mitglieder'],['Mein Profil']])
  }
  const form=run("accountPage('profil')")
  assert.doesNotMatch(form,/Angemeldete Geräte|Kontozugang|Passkeys/)
  assert.doesNotMatch(run("accountPage('sicherheit')"),/profilbild|Kontakt und Links|MCP-Verbindungen/)
  assert.match(form,/name="kontaktmail"[^>]*value=""/)
  openEntry('mitglieder')
  const list=run('shared.mitglieder()')
  assert.equal(list.match(/aria-label="Mein Profil bearbeiten"/g).length,1)
  assert.match(list,/href="\/os\/mitglieder\/2"/)
})
