import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {details, checked, read, preview} from '../.github/migration.mjs'
import {connection} from '../apps/staging/maintenance.mjs'

const state = 'a'.repeat(40)

test('Only a full commit and an ordered list of file names are allowed', () => {
  assert.deepEqual(details(state, '009_recordings.sql,010_neu.sql'), ['009_recordings.sql', '010_neu.sql'])
  for (const value of [undefined, '', 'main', 'a'.repeat(39), '--output=x']) assert.throws(() => details(value, '009_a.sql'), /commit SHA/)
  for (const value of [undefined, '', '../009_a.sql', '009_a.sql, 010_b.sql', '010_b.sql,009_a.sql', '009_a.sql,009_a.sql',
    '009_a.sql\n', '$(id).sql']) assert.throws(() => details(state, value), /filenames/)
})

test('The database check must succeed for the commit', () => {
  const run = {name: 'Programm, Datenbank und Browser', app: {slug: 'github-actions'}, status: 'completed', conclusion: 'success'}
  assert.equal(checked([run]), true)
  for (const deviation of [{name: 'Andere'}, {app: {slug: 'fremd'}}, {status: 'in_progress'}, {conclusion: 'failure'}]) {
    assert.equal(checked([{...run, ...deviation}]), false)
  }
  assert.equal(checked([]), false)
})

test('Missing files, links and invisible characters stop the preview', () => {
  const source = (kind, sql) => command => command === 'ls-tree' ? kind : sql
  assert.equal(read(state, '009_a.sql', source('100644 blob x', '-- Übergröße\nSELECT 1;\n')), '-- Übergröße\nSELECT 1;\n')
  for (const kind of ['', '120000 blob x', '040000 tree x']) {
    assert.throws(() => read(state, '009_a.sql', source(kind, 'SELECT 1')), /missing/)
  }
  for (const sign of ['\u202e', '\u200b', '\r', '\u001b']) {
    assert.throws(() => read(state, '009_a.sql', source('100644 blob x', 'SELECT ' + sign + '1')), /invisible/)
  }
  const page = preview(state, [{name: '009_a.sql', sql: "SELECT '</pre><b>' < 1 & 2;"}])
  assert.match(page, /<pre>SELECT '&lt;\/pre&gt;&lt;b&gt;' &lt; 1 &amp; 2;<\/pre>/)
})

test('Only the approved job gets database access', () => {
  const workflow = readFileSync(new URL('../.github/workflows/migration.yml', import.meta.url), 'utf8')
  const [before, apply] = workflow.split('\n  apply:\n')
  assert.doesNotMatch(before, /secrets\./)
  assert.match(before, /github\.ref == 'refs\/heads\/main'/)
  assert.match(apply, /needs: preview\n[\s\S]*environment: datenbank\n/)
  assert.doesNotMatch(apply.split('- name: Verify the backup')[0], /secrets\./)
  // Inputs reach the commands only as environment values.
  assert.doesNotMatch(workflow, /run:[^\n]*\$\{\{/)
  assert.doesNotMatch(workflow, /pull_request|push:|schedule/)
  assert.match(before, /if: inputs.stand != '' \|\| inputs.migrationen != ''/)
  assert.match(apply, /secrets\.MITTE_WARTUNG_TOKEN/)
  assert.doesNotMatch(workflow, /MITTE_WARTUNG_DATENBANK/)
  assert.match(apply, /if \[\[ -z "\$MITTE_FREIGABE" \]\]; then\s+node apps\/staging\/maintenance\.mjs --pruefen\s+else\s+node apps\/staging\/maintenance\.mjs --anwenden/)
})

const project = 'a'.repeat(20)
const host = 'aws-0-eu-central-1.pooler.supabase.com'
const env = {MITTE_STAGING_PROJEKT:project, MITTE_WARTUNG_TOKEN:'beispiel', MITTE_WARTUNG_POOLER:host}
const signIn = {role:'cli_login_postgres',password:'kurzzeitig@/+#',ttl_seconds:300}

test('Only the Supabase API sees the key, PostgreSQL gets its own short-lived password', async () => {
  const config = await connection(env, async (url, request) => {
    assert.equal(url, 'https://api.supabase.com/v1/projects/'+project+'/cli/login-role')
    assert.equal(request.redirect, 'error')
    assert.equal(request.method, 'POST')
    assert.equal(request.headers.Authorization, 'Bearer beispiel')
    assert.deepEqual(JSON.parse(request.body), {read_only:false})
    return Response.json(signIn, {status:201})
  })
  assert.equal(config.password, signIn.password)
  assert.equal(config.user, 'cli_login_postgres.'+project)
  assert.equal(config.host, host)
  assert.equal(config.port, 5432)
  assert.equal(config.ssl.rejectUnauthorized, true)
  assert.equal(JSON.stringify(config).includes(env.MITTE_WARTUNG_TOKEN), false)
  assert.equal(await config.onConnect({query: sql => sql}), 'SET ROLE postgres')
})

test('Wrong targets and ambiguous access stop before the request, local maintenance remains possible',async () => {
  const local = 'postgresql://postgres.'+project+':test@'+host+':5432/postgres'
  let calls = 0
  const retrieve = async () => { calls++ }
  for (const wrong of [{MITTE_STAGING_PROJEKT:'../projekt'}, {MITTE_WARTUNG_POOLER:host+'.example.org'},
    {MITTE_WARTUNG_POOLER:''}, {MITTE_WARTUNG_TOKEN:''}, {MITTE_WARTUNG_DATENBANK:local}]) {
    await assert.rejects(connection({...env, ...wrong}, retrieve))
  }
  assert.equal((await connection({MITTE_STAGING_PROJEKT:project, MITTE_WARTUNG_DATENBANK:local}, retrieve)).connectionString, local)
  assert.equal(calls, 0)
})

test('Expired keys, missing permissions and invalid responses do not lead to a fallback login', async () => {
  for (const status of [401,403,429,500]) {
    await assert.rejects(connection(env, async () => new Response('vertraulich',{status})), /Rechte und Ablaufdatum/)
  }
  for (const invalid of [{role:'postgres'},{password:''},{ttl_seconds:0}]) {
    await assert.rejects(connection(env, async () => Response.json({...signIn, ...invalid})), /Wartungsrolle/)
  }
  await assert.rejects(connection(env, async () => {throw new Error('Verbindung unterbrochen')}), /unterbrochen/)
})
