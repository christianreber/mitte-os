// Vom Anwendungsstart getrennt. Die Vorschau listet nur noch ausstehende Änderungen.
import pg from 'pg'
import {migrationen} from './migrationen.mjs'

const env=process.env
if (!URL.canParse(env.MITTE_WARTUNG_DATENBANK)) throw new Error('Zieldatenbank fehlt.')
const adresse=new URL(env.MITTE_WARTUNG_DATENBANK)
const projekt=env.MITTE_STAGING_PROJEKT
if (!/^[a-z0-9]{20}$/.test(projekt) || !['postgresql:','postgres:'].includes(adresse.protocol) ||
    adresse.search || adresse.hash || adresse.pathname!=='/postgres' ||
    !(adresse.hostname==='db.'+projekt+'.supabase.co' ||
      (adresse.hostname.endsWith('.pooler.supabase.com') && adresse.username.endsWith('.'+projekt)))) {
  throw new Error('Zieldatenbank prüfen.')
}
const pool=new pg.Pool({connectionString:adresse.href,max:1,connectionTimeoutMillis:10000,
  ssl:{rejectUnauthorized:true,...(env.MITTE_STAGING_CA?{ca:env.MITTE_STAGING_CA.replaceAll('\\n','\n')}:{})}})
try {
  const offen=await migrationen(pool)
  console.log('Ausstehende Migrationen',offen)
  if (process.argv[2]==='--anwenden' && offen.length) {
    const {rowCount}=await pool.query("SELECT 1 FROM mitte.sicherung WHERE tag=$1 AND abgeschlossen>now()-interval '36 hours'",[env.MITTE_SICHERUNG_TAG])
    if (!rowCount || env.MITTE_FREIGABE!==offen.join(',')) throw new Error('Sicherung oder Freigabe fehlt.')
    await migrationen(pool,{anwenden:true,erwartet:offen})
    console.log('Verbleibende Migrationen',await migrationen(pool))
  }
} catch {
  console.error('Wartung abgebrochen. Freigabe, Datenbankstand und Sicherung prüfen.')
  process.exitCode=1
} finally { await pool.end() }
