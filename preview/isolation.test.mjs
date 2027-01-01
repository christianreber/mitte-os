import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
function checkRefusal(settings,reason) {
  const result=spawnSync('bash',['preview/start.sh'],{
    cwd:root,env:{PATH:process.env.PATH,...settings},encoding:'utf8',timeout:3000
  })
  assert.equal(result.status,1)
  assert.match(result.stderr,reason)
}
test('The disposable database cannot start on pre-production or production',()=>{
  for (const branch of ['main','staging','other']) {
    checkRefusal({RENDER_GIT_BRANCH:branch},/only on dev/)
  }
})
test('Development refuses external database, storage, backup and delivery credentials',()=>{
  for (const key of ['MITTE_SES_ID','MITTE_TESTVERSAND','MITTE_SUPABASE_SECRET','MITTE_SICHERUNG_ID','MITTE_STAGING_DATENBANK','PGHOST','DATABASE_URL']) {
    checkRefusal({RENDER_GIT_BRANCH:'dev',[key]:'example'},/external data/)
  }
  checkRefusal({RENDER_GIT_BRANCH:'dev'},/Missing access code hash/)
})
