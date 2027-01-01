import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, mkdir, rm, symlink, writeFile} from 'node:fs/promises'
import {inspectDisk,previewStorage} from './storage.mjs'

test('A persistent preview refuses production, missing mounts and unrecognized directories',async t=>{
  const dir=await mkdtemp('/tmp/mitte-storage-')
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const local={PREVIEW_DATA_DIR:dir}
  assert.equal(await inspectDisk(local),'new')
  for (const branch of ['main','staging','dev']) {
    await assert.rejects(inspectDisk({...local,RENDER_GIT_BRANCH:branch}),/dedicated dev disk/)
  }
  await assert.rejects(inspectDisk({PREVIEW_DATA_DIR:'/var/data/mitte-dev'}),/private temporary/)
  await assert.rejects(inspectDisk({PREVIEW_DATA_DIR:dir+'/missing'}))
  await symlink(dir,dir+'/alias')
  await assert.rejects(inspectDisk({PREVIEW_DATA_DIR:dir+'/alias'}),/private directory/)
  await assert.rejects(inspectDisk(local))
  await mkdir(dir+'/db')
  await writeFile(dir+'/db/PG_VERSION','17\n')
  await assert.rejects(inspectDisk(local))
  await writeFile(dir+'/.mitte-preview-v1','123')
  assert.equal(await inspectDisk(local),'existing')
  await writeFile(dir+'/db/PG_VERSION','16\n')
  await assert.rejects(inspectDisk(local),/incompatible/)
})

test('An existing preview fails closed if the cluster identity or connection changes',async t=>{
  const dir=await mkdtemp('/tmp/mitte-storage-')
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const preview=previewStorage(dir,'existing')
  const db={current_user:'preview',path:dir+'/db',listen:'',cluster:'123'}
  await writeFile(dir+'/.mitte-preview-v1',db.cluster)
  const connect=changes=>preview.connect({query:async sql=>{
    assert.match(sql,/^SELECT /)
    return {rows:[{...db,...changes}]}
  }})
  await connect({})
  for (const changes of [{cluster:'456'},{path:'/tmp/other'},{listen:'*'},{current_user:'postgres'}]) {
    await assert.rejects(connect(changes),/identity changed|embedded preview cluster/)
  }
})
