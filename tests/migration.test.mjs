import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {angaben, geprueft, lesen, vorschau} from '../.github/migration.mjs'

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
})
