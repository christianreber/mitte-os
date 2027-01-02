// Separate from application startup. Only --anwenden may change the
// database.
import pg from 'pg'
import {migrations} from './migrations.mjs'

export async function connection(env, retrieve = fetch) {
  const {MITTE_STAGING_PROJEKT: project, MITTE_WARTUNG_TOKEN: token,
    MITTE_WARTUNG_POOLER: host, MITTE_WARTUNG_DATENBANK: local} = env
  if (!/^[a-z0-9]{20}$/.test(project) || (token && local)) throw new Error('Zieldatenbank prüfen.')
  const ssl = {rejectUnauthorized:true, ...(env.MITTE_STAGING_CA ? {ca:env.MITTE_STAGING_CA.replaceAll('\\n','\n')} : {})}
  const base = {max:1, connectionTimeoutMillis:10000, ssl}
  if (!token) {
    if (!URL.canParse(local)) throw new Error('Wartungszugang fehlt.')
    const address = new URL(local)
    if (!['postgresql:','postgres:'].includes(address.protocol) ||
        address.search || address.hash || address.pathname!=='/postgres' ||
        !(address.hostname==='db.'+project+'.supabase.co' ||
          (address.hostname.endsWith('.pooler.supabase.com') && address.username.endsWith('.'+project)))) {
      throw new Error('Zieldatenbank prüfen.')
    }
    return {...base, connectionString:address.href}
  }

  // As with the CLI, Supabase issues a short-lived password for a dedicated role. Only
  // the fixed API endpoint receives the project key.
  if (!/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)) throw new Error('Session Pooler prüfen.')
  const reply = await retrieve('https://api.supabase.com/v1/projects/'+project+'/cli/login-role', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({read_only:false})
  })
  if (!reply.ok) throw new Error('Supabase verweigert den Wartungszugang. Rechte und Ablaufdatum prüfen.')
  const {role,password,ttl_seconds} = await reply.json()
  if (role!=='cli_login_postgres' || typeof password!=='string' || !password ||
      !Number.isSafeInteger(ttl_seconds) || ttl_seconds<=0) throw new Error('Unerwartete Wartungsrolle.')
  return {...base, host, port:5432, database:'postgres', user:role+'.'+project, password,
    // As before, new objects must belong to the owner of the schema.
    onConnect: client => client.query('SET ROLE postgres')}
}

export async function maintenance(pool, env, apply) {
  const isOpen = await migrations(pool)
  console.log('Ausstehende Migrationen',isOpen)
  if (apply && isOpen.length) {
    const {rowCount} = await pool.query("SELECT 1 FROM mitte.sicherung WHERE tag=$1 AND abgeschlossen>now()-interval '36 hours'",[env.MITTE_SICHERUNG_TAG])
    if (!rowCount || env.MITTE_FREIGABE!==isOpen.join(',')) throw new Error('Sicherung oder Freigabe fehlt.')
    await migrations(pool,{anwenden:true,erwartet:isOpen})
    console.log('Verbleibende Migrationen',await migrations(pool))
  }
}

if (import.meta.main) {
  let pool
  try {
    pool = new pg.Pool(await connection(process.env))
    await maintenance(pool, process.env, process.argv[2]==='--anwenden')
  } catch {
    // Write neither external error texts nor connection data to the log.
    console.error('Wartung abgebrochen. Zugang, Ablaufdatum, Freigabe, Datenbankstand und Sicherung prüfen.')
    process.exitCode = 1
  } finally { await pool?.end() }
}
