// Run explicitly with node preview/storage-restart.mjs after installing the
// embedded Linux PostgreSQL package. Neither browser nor remote accounts are used.
import {execFileSync} from 'node:child_process'
import {mkdtemp, rm} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {inspectDisk} from './storage.mjs'
import {testAccounts} from './accounts.mjs'

async function verifySample() {
  const {preview}=await import('../tests/collaboration-preview.mjs')
  try {
    assert.equal(preview.konten.size,4)
    assert.equal(preview.faktoren.size,4)
    const login=preview.browser()
    assert.equal((await login('/anmelden',{mail:'kim@example.org',passwort:'Mitte-Roadmap-2026!'})).status,303)
    assert.equal((await login('/zweiter-faktor',{code:'123456'})).status,303)
    assert.equal((await preview.pool.query('SELECT count(*) FROM mitte.bewerbung')).rows[0].count,'3')
    const account=await testAccounts(preview)
    const subject='a'.repeat(43)
    await assert.rejects(account('kim@example.org'),/Invalid dev subject/)
    const [first,second]=await Promise.all([account(subject),account(subject)])
    assert.deepEqual(first,second)
    const {mail,password}=first
    assert.match(mail,/^dev-[a-f0-9-]+@example\.org$/)
    const {rows:[owner]}=await preview.pool.query('SELECT id,verwaltung FROM mitte.konto WHERE mail=$1',[mail])
    assert.equal(owner.verwaltung,false)
    const test=preview.browser()
    assert.equal((await test('/anmelden',{mail,passwort:password})).status,303)
    assert.equal((await test('/zweiter-faktor',{code:'123456'})).status,303)
    assert.equal((await (await test('/api/sitzung')).json()).id,owner.id)
    assert.equal((await test('/api/stand?abgleich=1')).status,412)
    assert.equal((await preview.pool.query('SELECT COUNT(*) FROM public.preview_identity')).rows[0].count,'1')
    const content=Buffer.from('isolated test')
    if (process.env.PREVIEW_DB_MODE==='new') {
      await preview.pool.query("UPDATE mitte.konto SET ort='Test City' WHERE id=$1",[owner.id])
      await preview.speicher.schreiben({pfad:'sample',puffer:content})
    } else {
      assert.equal((await preview.pool.query('SELECT ort FROM mitte.konto WHERE id=$1',[owner.id])).rows[0].ort,'Test City')
      const other=await account('b'.repeat(43))
      assert.notEqual(other.mail,mail)
      await preview.pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[owner.id])
      await assert.rejects(account(subject),/Inactive development account/)
      assert.deepEqual(await preview.speicher.lesen('sample'),content)
      await preview.speicher.entfernen('sample')
      assert.equal(await preview.speicher.lesen('sample'),undefined)
    }
  } finally {process.emit('SIGTERM')}
}

async function restart() {
  const pg=fileURLToPath(new URL('./node_modules/@embedded-postgres/linux-x64/native',import.meta.url))
  const dir=await mkdtemp('/tmp/mitte-storage-')
  try {
    for (const mode of ['new','existing']) {
      const socket=execFileSync('mktemp',['-d','/tmp/mitte-preview.XXXXXXXX'],{encoding:'utf8'}).trim()
      const env={PATH:process.env.PATH,USER:'preview',LD_LIBRARY_PATH:pg+'/lib',
        PGDATA:dir+'/db',PREVIEW_DATA_DIR:dir,PREVIEW_DB_MODE:mode,MITTE_TEST_SOCKET:socket,MITTE_TEST_PORT:'55892'}
      const run=(tool,...args)=>execFileSync(pg+'/bin/'+tool,args,{env,stdio:'inherit'})
      try {
        assert.equal(await inspectDisk(env),mode)
        if (mode==='new') run('initdb','-L',pg+'/share/postgresql','-U','preview','-A','trust','--encoding=UTF8','--locale=C')
        run('pg_ctl','-l',socket+'/server.log','-o',"-h '' -k "+socket+' -p 55892','start')
        try {
          execFileSync(process.execPath,[import.meta.filename,'4467'],{env,stdio:'inherit',timeout:45000})
        } finally {run('pg_ctl','-m','fast','stop')}
      } finally {await rm(socket,{recursive:true,force:true})}
    }
  } finally {await rm(dir,{recursive:true,force:true})}
  console.log('Persistent preview restart passed.')
}

if (process.argv[2]==='4467') await verifySample()
else await restart()
