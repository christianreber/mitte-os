// Datenbank und MCP-Server für das Bundesrecht, geprüft wie von Codex oder Claude Code: als eigener Prozess über stdio.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { fundstelleZerlegen } from '../apps/gesetze/abfragen.mjs'
import { schreiben, standLesen } from '../apps/gesetze/bestand.mjs'
import { bereitstellen } from '../apps/gesetze/datenbank.mjs'
import { gesetzeDienst } from '../apps/gesetze/dienst.mjs'
import { bestand, ordner } from './gesetzprobe.mjs'

const start = fileURLToPath(new URL('../apps/gesetze/start.mjs', import.meta.url))

async function verbinden(t, transport) {
  const client = new Client({ name: 'pruefung', version: '1.0.0' })
  await client.connect(transport)
  t.after(() => client.close())
  const roh = async (name, eingabe) => { const a = await client.callTool({ name, arguments: eingabe }); return { fehler: a.isError === true, text: a.content[0].text } }
  return {
    client,
    rufen: async (name, eingabe) => { const a = await roh(name, eingabe); assert.ok(!a.fehler, `${name}: ${a.text}`); return JSON.parse(a.text) },
    scheitert: async (name, eingabe, muster) => { const a = await roh(name, eingabe); assert.ok(a.fehler, `${name} hätte scheitern müssen: ${a.text}`); assert.match(a.text, muster) },
  }
}
async function server(t) {
  const umgebung = { PATH: process.env.PATH, HOME: ordner(t), GESETZE_ORDNER: await bestand(t), GESETZE_SPEICHER: ordner(t) }
  return { umgebung, ...await verbinden(t, new StdioClientTransport({ command: process.execPath, args: [start], env: umgebung })) }
}

test('Fundstellen werden in üblichen Schreibweisen verstanden', () => {
  for (const [text, vorschrift, absatz, gesetz] of [
    ['§ 433 Abs. 1 BGB', '433', '1', 'BGB'],
    ['§ 433 I BGB', '433', '1', 'BGB'],
    ['BGB § 312g Absatz 2 Satz 1', '312g', '2', 'BGB'],
    ['Art. 20 Abs. 3 GG', '20', '3', 'GG'],
  ]) {
    const f = fundstelleZerlegen(text)
    assert.deepEqual([f.vorschrift, f.absatz, f.gesetz], [vorschrift, absatz, gesetz], text)
  }
})
test('Alle Werkzeuge sind beschrieben und nur lesend', async (t) => {
  const { client } = await server(t), { tools } = await client.listTools()
  assert.deepEqual(tools.map((w) => w.name), ['suchen', 'gesetz_ansehen', 'lesen', 'verweise', 'weg_finden'])
  for (const w of tools) assert.ok(w.annotations.readOnlyHint && w.description, w.name)
})
test('Suchen, ansehen und lesen führen zur Vorschrift', async (t) => {
  const { rufen, scheitert } = await server(t)
  assert.equal((await rufen('suchen', { text: 'Anstrich Leuchttürme' })).vorschriften[0].kennung, 'probeg/2')
  assert.equal((await rufen('suchen', { text: 'Leuchtturmgesetz' })).direkt.kennung, 'probeg')
  assert.deepEqual((await rufen('gesetz_ansehen', { gesetz: 'ProbeG' })).inhalt.map((e) => e.bezeichnung), ['Abschnitt 1', 'Abschnitt 2'])
  const absatz = await rufen('lesen', { fundstelle: '§ 1 Abs. 2a ProbeG' })
  assert.equal(absatz.kennung, 'probeg/1/2a')
  assert.match(absatz.text, /Zusätzlich gilt § 2/)
  assert.equal(absatz.link, 'https://www.gesetze-im-internet.de/probeg/__1.html')
  assert.match((await rufen('lesen', { fundstelle: 'Art. 2 § 1 ProbeGEG' })).text, /Rot[\s\S]*Nebel/)
  await scheitert('lesen', { fundstelle: '§ 77 ProbeG' }, /enthält keine Vorschrift/)
  await scheitert('lesen', { fundstelle: '§ 1 ErfundenG' }, /ErfundenG/)
})
test('Fehlen Treffer mit allen Wörtern, folgen Teiltreffer mit Hinweis', async (t) => {
  const { rufen } = await server(t)
  const einer = await rufen('suchen', { text: 'Leuchttürme streichen Nebel' })
  assert.match(einer.hinweis, /^Keine Vorschrift enthält alle Wörter/)
  assert.deepEqual(einer.vorschriften.map((v) => v.kennung).sort(), ['probeg/2', 'probegeg/2§1'])
  assert.match((await rufen('suchen', { text: 'Farbe Nebel' })).hinweis ?? '', /^$/)
})
test('Verweise lassen sich in beide Richtungen verfolgen', async (t) => {
  const { rufen } = await server(t)
  const aus = await rufen('verweise', { fundstelle: '§ 2 ProbeG' })
  assert.equal(aus.verweise[0].kennung, 'probegeg/2§1/1')
  assert.match(JSON.stringify(aus.verweise[1]), /99/)
  const ein = await rufen('verweise', { fundstelle: 'Art. 2 § 1 ProbeGEG', richtung: 'eingehend' })
  assert.ok(ein.verweise.some((v) => v.kennung === 'probeg/2'))
  const weg = await rufen('weg_finden', { von: '§ 1 ProbeG', nach: 'Art. 2 § 1 ProbeGEG' })
  assert.deepEqual(weg.weg.map((s) => s.nach.kennung), ['probeg/2', 'probegeg/2§1'])
  assert.equal((await rufen('weg_finden', { von: 'Art. 1 ProbeGEG', nach: 'ProbeG' })).schritte, 1)
  assert.equal((await rufen('weg_finden', { von: 'Art. 3 ProbeGEG', nach: 'ProbeG' })).weg, null)
})
test('Während des Aufbaus nennen die Werkzeuge den Fortschritt', async (t) => {
  const [hier, dort] = InMemoryTransport.createLinkedPair()
  await gesetzeDienst({ bereit: new Promise(() => {}), stand: () => 0.43, warten: 5 })().connect(dort)
  const { scheitert } = await verbinden(t, hier)
  await scheitert('lesen', { fundstelle: '§ 1 ProbeG' }, /43 %/)
})
test('Neue Gesetze ergeben eine neue Datenbank, die alte wird entfernt', async (t) => {
  const pfad = await bestand(t), speicher = ordner(t)
  const erste = await bereitstellen({ ordner: pfad, speicher })
  assert.equal(await bereitstellen({ ordner: pfad, speicher, melden: () => assert.fail('nicht noch einmal bauen') }), erste)
  writeFileSync(join(speicher, 'fremd.txt'), 'bleibt')
  schreiben(join(pfad, 'stand.json'), JSON.stringify({ ...standLesen(pfad), pruefsumme: 'neu' }))
  const zweite = await bereitstellen({ ordner: pfad, speicher })
  assert.notEqual(zweite, erste)
  assert.deepEqual(readdirSync(speicher).map((n) => join(speicher, n)).sort(), [join(speicher, 'fremd.txt'), zweite].sort())
})
test('Einrichten baut die Datenbank vorab, unbekannte Aufträge werden erklärt', async (t) => {
  const { umgebung } = await server(t)
  assert.match(execFileSync(process.execPath, [start, 'einrichten'], { env: umgebung, encoding: 'utf8' }), /Bereit: 2 Gesetze/)
  const falsch = spawnSync(process.execPath, [start, 'loeschen'], { env: umgebung, encoding: 'utf8' })
  assert.equal(falsch.status, 1)
  assert.match(falsch.stderr, /Möglich ist: einrichten/)
})
