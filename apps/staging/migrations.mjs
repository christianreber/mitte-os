import { readFile,readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { transaction } from './data.mjs'

// The database records every applied migration under its file name. These files were
// renamed later, so the recorded name stays the original one. Old and new versions of
// the service can therefore check the same database. Never add new files here.
const recordedNames={
  '001_account_references.sql':'001_kontobezuege.sql',
  '002_delivery.sql':'002_versand.sql',
  '003_name_change.sql':'003_namenswechsel.sql',
  '004_polls.sql':'004_umfragen.sql',
  '005_events.sql':'005_termine.sql',
  '006_application_draft.sql':'006_bewerbungsentwurf.sql',
  '007_deleted_comments.sql':'007_geloeschte_kommentare.sql',
  '008_mcp_account.sql':'008_mcp_konto.sql',
  '009_recordings.sql':'009_aufnahmen.sql',
  '010_reports.sql':'010_meldungen.sql',
  '011_mobile.sql':'011_mobil.sql',
  '012_mobile_operations.sql':'012_mobil_vorgaenge.sql'
}
export const recordedName=file=>recordedNames[file] ?? file

// Call only in tests and during explicitly approved maintenance. The regular
// application service gets no rights for schema changes.
export async function migrations(pool,{anwenden: apply=false,erwartet: expected}={}) {
  const folder=new URL('migrations/',import.meta.url)
  const files=(await readdir(folder)).filter(n=>n.endsWith('.sql')).sort()
  return transaction(pool,async db=>{
    if (!apply) await db.query('SET TRANSACTION READ ONLY')
    await db.query("SET LOCAL lock_timeout='5s'")
    await db.query('SELECT pg_advisory_xact_lock(8746554)')
    const existing=(await db.query("SELECT to_regclass('mitte.migration') AS t")).rows[0].t
    const list=existing?(await db.query('SELECT datei,pruefsumme FROM mitte.migration ORDER BY datei')).rows:[]
    if (list.length>files.length) throw new Error('Unbekannter Datenbankstand.')
    if (expected && expected.join()!==files.slice(list.length).join()) throw new Error("Freigabe und Datenbankstand weichen ab.")
    if (apply && !existing) {
      await db.query(`CREATE TABLE mitte.migration (datei text PRIMARY KEY,pruefsumme text NOT NULL,
        zeit timestamptz NOT NULL DEFAULT now());
        ALTER TABLE mitte.migration ENABLE ROW LEVEL SECURITY`)
    }
    for (const [i,file] of files.entries()) {
      if (!file.startsWith(String(i+1).padStart(3,'0')+'_')) throw new Error('Lücke in den Migrationen.')
      const sql=(await readFile(new URL(file,folder),'utf8')).replaceAll('\r\n','\n')
      const sum=createHash('sha256').update(sql).digest('hex')
      if (list[i]) {
        if (list[i].datei!==recordedName(file) || list[i].pruefsumme!==sum) throw new Error('Angewandte Migration verändert.')
      } else if (apply) {
        await db.query(sql)
        await db.query('INSERT INTO mitte.migration(datei,pruefsumme) VALUES ($1,$2)',[recordedName(file),sum])
      }
    }
    return files.slice(list.length)
  })
}
