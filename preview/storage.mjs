import {lstat, mkdir, readFile, readdir, realpath, writeFile} from 'node:fs/promises'

const marker='.mitte-preview-v1'
const mountedPath='/var/data/mitte-dev'

// Inspect the mount before creating anything. An empty replacement disk must not
// silently become a new database if a service is redeployed without its data.
export async function inspectDisk(env) {
  const dir=env.PREVIEW_DATA_DIR
  const hosted=env.RENDER || env.RENDER_GIT_BRANCH || env.RENDER_SERVICE_ID || env.RENDER_EXTERNAL_HOSTNAME
  if (hosted) {
    if (env.RENDER_GIT_BRANCH!=='dev' || dir!==mountedPath) throw new Error('Persistent hosting requires the dedicated dev disk.')
    const mounts=await readFile('/proc/self/mountinfo','utf8')
    if (!mounts.split('\n').some(line=>line.split(' ')[4]==='/var/data')) throw new Error('The preview disk is not mounted.')
    if (await realpath('/var/data')!=='/var/data') throw new Error('Invalid preview mount.')
    if (env.PREVIEW_INITIALIZE==='1') await mkdir(dir,{recursive:true,mode:0o700})
  } else if (!dir?.startsWith('/tmp/')) throw new Error('Use a private temporary directory for local preview storage.')
  const info=await lstat(dir)
  if (dir!==await realpath(dir) || !info.isDirectory() || info.uid!==process.getuid() || (info.mode & 0o077)) {
    throw new Error('Preview storage must be a private directory owned by the service.')
  }
  if (!(await readdir(dir)).length) {
    if (hosted && env.PREVIEW_INITIALIZE!=='1') throw new Error('Explicit initialization required for a new preview disk.')
    return 'new'
  }
  const database=dir+'/db'
  if (!(await lstat(database)).isDirectory() || !(await lstat(dir+'/'+marker)).isFile() ||
      (await readFile(database+'/PG_VERSION','utf8')).trim()!=='17') {
    throw new Error('Incomplete or incompatible preview database.')
  }
  return 'existing'
}

if (import.meta.main) console.log(await inspectDisk(process.env))

// Only the embedded server on the private socket can supply this database.
// File payloads live in the same cluster and are never interpreted as paths.
export function previewStorage(dir,mode) {
  const existing=mode==='existing'
  if (!dir || (!existing && mode!=='new')) throw new Error('Start the persistent preview through preview/start.sh.')
  let cluster
  return {
    existing,
    name:'mitte_preview',
    async connect(instance) {
      const {rows:[db]}=await instance.query(`SELECT current_user, current_setting('data_directory') AS path,
        current_setting('listen_addresses') AS listen, system_identifier::text AS cluster FROM pg_control_system()`)
      if (db.current_user!=='preview' || db.path!==dir+'/db' || db.listen!=='') throw new Error('Expected the embedded preview cluster.')
      cluster=db.cluster
      if (existing) {
        if (await readFile(dir+'/'+marker,'utf8')!==cluster) throw new Error('Preview database identity changed.')
      } else await instance.query('CREATE DATABASE mitte_preview')
    },
    async files(pool) {
      if (!existing) await pool.query('CREATE TABLE preview_files (path text PRIMARY KEY, content bytea NOT NULL)')
      else await pool.query('SELECT path,content FROM preview_files LIMIT 0')
      return {
        async schreiben(file) {
          await pool.query(`INSERT INTO preview_files(path,content) VALUES ($1,$2)
            ON CONFLICT (path) DO UPDATE SET content=excluded.content`,[file.pfad,file.puffer])
        },
        async groesse(path) {
          return (await pool.query('SELECT octet_length(content) AS size FROM preview_files WHERE path=$1',[path])).rows[0]?.size
        },
        async lesen(path) {
          return (await pool.query('SELECT content FROM preview_files WHERE path=$1',[path])).rows[0]?.content
        },
        async entfernen(path) {await pool.query('DELETE FROM preview_files WHERE path=$1',[path])}
      }
    },
    async markSeeded() {
      await writeFile(dir+'/'+marker,cluster,{flag:'wx',mode:0o600})
    }
  }
}
