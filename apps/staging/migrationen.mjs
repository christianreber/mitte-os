import { readFile,readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { transaktion } from './daten.mjs'

// Nur in Prüfungen und bei einer ausdrücklich freigegebenen Wartung aufrufen.
// Der reguläre Anwendungsdienst erhält keine Rechte für Schemaänderungen.
export async function migrationen(pool,{anwenden=false,erwartet}={}) {
  const ordner=new URL('migrationen/',import.meta.url)
  const dateien=(await readdir(ordner)).filter(n=>n.endsWith('.sql')).sort()
  return transaktion(pool,async db=>{
    if (!anwenden) await db.query('SET TRANSACTION READ ONLY')
    await db.query("SET LOCAL lock_timeout='5s'")
    await db.query('SELECT pg_advisory_xact_lock(8746554)')
    const vorhanden=(await db.query("SELECT to_regclass('mitte.migration') AS t")).rows[0].t
    const liste=vorhanden?(await db.query('SELECT datei,pruefsumme FROM mitte.migration ORDER BY datei')).rows:[]
    if (liste.length>dateien.length) throw new Error('Unbekannter Datenbankstand.')
    if (erwartet && erwartet.join()!==dateien.slice(liste.length).join()) throw new Error("Freigabe und Datenbankstand weichen ab.")
    if (anwenden && !vorhanden) {
      await db.query(`CREATE TABLE mitte.migration (datei text PRIMARY KEY,pruefsumme text NOT NULL,
        zeit timestamptz NOT NULL DEFAULT now());
        ALTER TABLE mitte.migration ENABLE ROW LEVEL SECURITY`)
    }
    for (const [i,datei] of dateien.entries()) {
      if (!datei.startsWith(String(i+1).padStart(3,'0')+'_')) throw new Error('Lücke in den Migrationen.')
      const sql=(await readFile(new URL(datei,ordner),'utf8')).replaceAll('\r\n','\n')
      const summe=createHash('sha256').update(sql).digest('hex')
      if (liste[i]) {
        if (liste[i].datei!==datei || liste[i].pruefsumme!==summe) throw new Error('Angewandte Migration verändert.')
      } else if (anwenden) {
        await db.query(sql)
        await db.query('INSERT INTO mitte.migration(datei,pruefsumme) VALUES ($1,$2)',[datei,summe])
      }
    }
    return dateien.slice(liste.length)
  })
}
