// Vom Anwendungsstart getrennt. Nur --anwenden darf die Datenbank ändern.
import pg from 'pg'
import {migrationen} from './migrationen.mjs'

export async function verbindung(env, abrufen = fetch) {
  const {MITTE_STAGING_PROJEKT: projekt, MITTE_WARTUNG_TOKEN: token,
    MITTE_WARTUNG_POOLER: host, MITTE_WARTUNG_DATENBANK: lokal} = env
  if (!/^[a-z0-9]{20}$/.test(projekt) || (token && lokal)) throw new Error('Zieldatenbank prüfen.')
  const ssl = {rejectUnauthorized:true, ...(env.MITTE_STAGING_CA ? {ca:env.MITTE_STAGING_CA.replaceAll('\\n','\n')} : {})}
  const basis = {max:1, connectionTimeoutMillis:10000, ssl}
  if (!token) {
    if (!URL.canParse(lokal)) throw new Error('Wartungszugang fehlt.')
    const adresse = new URL(lokal)
    if (!['postgresql:','postgres:'].includes(adresse.protocol) ||
        adresse.search || adresse.hash || adresse.pathname!=='/postgres' ||
        !(adresse.hostname==='db.'+projekt+'.supabase.co' ||
          (adresse.hostname.endsWith('.pooler.supabase.com') && adresse.username.endsWith('.'+projekt)))) {
      throw new Error('Zieldatenbank prüfen.')
    }
    return {...basis, connectionString:adresse.href}
  }

  // Supabase stellt wie bei der CLI ein kurzlebiges Passwort für eine eigene Rolle aus.
  // Nur der fest vorgegebene API-Endpunkt erhält den Projektschlüssel.
  if (!/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)) throw new Error('Session Pooler prüfen.')
  const antwort = await abrufen('https://api.supabase.com/v1/projects/'+projekt+'/cli/login-role', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({read_only:false})
  })
  if (!antwort.ok) throw new Error('Supabase verweigert den Wartungszugang. Rechte und Ablaufdatum prüfen.')
  const {role,password,ttl_seconds} = await antwort.json()
  if (role!=='cli_login_postgres' || typeof password!=='string' || !password ||
      !Number.isSafeInteger(ttl_seconds) || ttl_seconds<=0) throw new Error('Unerwartete Wartungsrolle.')
  return {...basis, host, port:5432, database:'postgres', user:role+'.'+projekt, password,
    // Neue Objekte müssen wie bisher dem Eigentümer des Schemas gehören.
    onConnect: client => client.query('SET ROLE postgres')}
}

export async function wartung(pool, env, anwenden) {
  const offen = await migrationen(pool)
  console.log('Ausstehende Migrationen',offen)
  if (anwenden && offen.length) {
    const {rowCount} = await pool.query("SELECT 1 FROM mitte.sicherung WHERE tag=$1 AND abgeschlossen>now()-interval '36 hours'",[env.MITTE_SICHERUNG_TAG])
    if (!rowCount || env.MITTE_FREIGABE!==offen.join(',')) throw new Error('Sicherung oder Freigabe fehlt.')
    await migrationen(pool,{anwenden:true,erwartet:offen})
    console.log('Verbleibende Migrationen',await migrationen(pool))
  }
}

if (import.meta.main) {
  let pool
  try {
    pool = new pg.Pool(await verbindung(process.env))
    await wartung(pool, process.env, process.argv[2]==='--anwenden')
  } catch {
    // Weder fremde Fehlertexte noch Verbindungsdaten ins Protokoll schreiben.
    console.error('Wartung abgebrochen. Zugang, Ablaufdatum, Freigabe, Datenbankstand und Sicherung prüfen.')
    process.exitCode = 1
  } finally { await pool?.end() }
}
