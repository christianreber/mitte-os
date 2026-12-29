import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {angaben, geprueft, lesen, vorschau} from '../.github/migration.mjs'
import {verbindung} from '../apps/staging/wartung.mjs'

const stand = 'a'.repeat(40)

test('Nur ein vollständiger Commit und eine geordnete Liste von Dateinamen sind zulässig', () => {
  assert.deepEqual(angaben(stand, '009_aufnahmen.sql,010_neu.sql'), ['009_aufnahmen.sql', '010_neu.sql'])
  for (const wert of [undefined, '', 'main', 'a'.repeat(39), '--output=x']) assert.throws(() => angaben(wert, '009_a.sql'), /Commit/)
  for (const wert of [undefined, '', '../009_a.sql', '009_a.sql, 010_b.sql', '010_b.sql,009_a.sql', '009_a.sql,009_a.sql',
    '009_a.sql\n', '$(id).sql']) assert.throws(() => angaben(stand, wert), /Dateinamen/)
})

test('Die Datenbankprüfung muss für den Commit erfolgreich sein', () => {
  const lauf = {name: 'Programm, Datenbank und Browser', app: {slug: 'github-actions'}, status: 'completed', conclusion: 'success'}
  assert.equal(geprueft([lauf]), true)
  for (const abweichung of [{name: 'Andere'}, {app: {slug: 'fremd'}}, {status: 'in_progress'}, {conclusion: 'failure'}]) {
    assert.equal(geprueft([{...lauf, ...abweichung}]), false)
  }
  assert.equal(geprueft([]), false)
})

test('Fehlende Dateien, Verknüpfungen und unsichtbare Zeichen stoppen die Vorschau', () => {
  const quelle = (art, sql) => befehl => befehl === 'ls-tree' ? art : sql
  assert.equal(lesen(stand, '009_a.sql', quelle('100644 blob x', '-- Übergröße\nSELECT 1;\n')), '-- Übergröße\nSELECT 1;\n')
  for (const art of ['', '120000 blob x', '040000 tree x']) {
    assert.throws(() => lesen(stand, '009_a.sql', quelle(art, 'SELECT 1')), /fehlt/)
  }
  for (const zeichen of ['\u202e', '\u200b', '\r', '\u001b']) {
    assert.throws(() => lesen(stand, '009_a.sql', quelle('100644 blob x', 'SELECT ' + zeichen + '1')), /unsichtbare/)
  }
  const seite = vorschau(stand, [{name: '009_a.sql', sql: "SELECT '</pre><b>' < 1 & 2;"}])
  assert.match(seite, /<pre>SELECT '&lt;\/pre&gt;&lt;b&gt;' &lt; 1 &amp; 2;<\/pre>/)
})

test('Nur der freigegebene Auftrag erhält den Datenbankzugang', () => {
  const ablauf = readFileSync(new URL('../.github/workflows/migration.yml', import.meta.url), 'utf8')
  const [vorher, anwenden] = ablauf.split('\n  anwenden:\n')
  assert.doesNotMatch(vorher, /secrets\./)
  assert.match(vorher, /github\.ref == 'refs\/heads\/main'/)
  assert.match(anwenden, /needs: vorschau\n[\s\S]*environment: datenbank\n/)
  assert.doesNotMatch(anwenden.split('- name: Sicherung prüfen')[0], /secrets\./)
  // Eingaben gelangen nur als Umgebungswert in die Befehle.
  assert.doesNotMatch(ablauf, /run:[^\n]*\$\{\{/)
  assert.doesNotMatch(ablauf, /pull_request|push:|schedule/)
  assert.match(vorher, /if: inputs.stand != '' \|\| inputs.migrationen != ''/)
  assert.match(anwenden, /secrets\.MITTE_WARTUNG_TOKEN/)
  assert.doesNotMatch(ablauf, /MITTE_WARTUNG_DATENBANK/)
  assert.match(anwenden, /if \[\[ -z "\$MITTE_FREIGABE" \]\]; then\s+node apps\/staging\/wartung.mjs --pruefen\s+else\s+node apps\/staging\/wartung.mjs --anwenden/)
})

const projekt = 'a'.repeat(20)
const host = 'aws-0-eu-central-1.pooler.supabase.com'
const env = {MITTE_STAGING_PROJEKT:projekt, MITTE_WARTUNG_TOKEN:'beispiel', MITTE_WARTUNG_POOLER:host}
const anmeldung = {role:'cli_login_postgres',password:'kurzzeitig@/+#',ttl_seconds:300}

test('Nur die Supabase-API sieht den Schlüssel, PostgreSQL erhält ein eigenes Kurzzeitpasswort', async () => {
  const config = await verbindung(env, async (url, anfrage) => {
    assert.equal(url, 'https://api.supabase.com/v1/projects/'+projekt+'/cli/login-role')
    assert.equal(anfrage.redirect, 'error')
    assert.equal(anfrage.method, 'POST')
    assert.equal(anfrage.headers.Authorization, 'Bearer beispiel')
    assert.deepEqual(JSON.parse(anfrage.body), {read_only:false})
    return Response.json(anmeldung, {status:201})
  })
  assert.equal(config.password, anmeldung.password)
  assert.equal(config.user, 'cli_login_postgres.'+projekt)
  assert.equal(config.host, host)
  assert.equal(config.port, 5432)
  assert.equal(config.ssl.rejectUnauthorized, true)
  assert.equal(JSON.stringify(config).includes(env.MITTE_WARTUNG_TOKEN), false)
  assert.equal(await config.onConnect({query: sql => sql}), 'SET ROLE postgres')
})

test('Falsche Ziele und mehrdeutige Zugänge stoppen vor der Anfrage, lokale Wartung bleibt möglich',async () => {
  const lokal = 'postgresql://postgres.'+projekt+':test@'+host+':5432/postgres'
  let aufrufe = 0
  const abrufen = async () => { aufrufe++ }
  for (const falsch of [{MITTE_STAGING_PROJEKT:'../projekt'}, {MITTE_WARTUNG_POOLER:host+'.example.org'},
    {MITTE_WARTUNG_POOLER:''}, {MITTE_WARTUNG_TOKEN:''}, {MITTE_WARTUNG_DATENBANK:lokal}]) {
    await assert.rejects(verbindung({...env, ...falsch}, abrufen))
  }
  assert.equal((await verbindung({MITTE_STAGING_PROJEKT:projekt, MITTE_WARTUNG_DATENBANK:lokal}, abrufen)).connectionString, lokal)
  assert.equal(aufrufe, 0)
})

test('Abgelaufene Schlüssel, fehlende Rechte und ungültige Antworten führen zu keinem Ersatzlogin', async () => {
  for (const status of [401,403,429,500]) {
    await assert.rejects(verbindung(env, async () => new Response('vertraulich',{status})), /Rechte und Ablaufdatum/)
  }
  for (const ungueltig of [{role:'postgres'},{password:''},{ttl_seconds:0}]) {
    await assert.rejects(verbindung(env, async () => Response.json({...anmeldung, ...ungueltig})), /Wartungsrolle/)
  }
  await assert.rejects(verbindung(env, async () => {throw new Error('Verbindung unterbrochen')}), /unterbrochen/)
})
