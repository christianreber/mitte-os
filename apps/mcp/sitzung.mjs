import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { sitzungsdauer } from '../api/sitzung.mjs'

export const laufzeit=sitzungsdauer*1000

// Eine Meldung, die ein Mensch oder ein Agent ohne Kenntnis des Codes versteht.
export class Hinweis extends Error {}

function windowsZugriff(datei) {
  const system=join(process.env.SystemRoot,'System32')
  const konto=execFileSync(join(system,'whoami.exe'),['/user','/fo','csv','/nh'],
    {encoding:'utf8',windowsHide:true}).match(/"(S-1-[0-9-]+)"\s*$/)?.[1]
  if (!konto) throw new Hinweis('Das Windows-Konto für die Sitzung konnte nicht ermittelt werden.')
  execFileSync(join(system,'icacls.exe'),[datei,'/inheritance:r','/grant:r','*'+konto+':(F)'],
    {stdio:'ignore',windowsHide:true})
}

export function adresse(wert='https://mitte.de') {
  const url=URL.canParse(wert)?new URL(wert):null
  const lokal=['127.0.0.1','localhost','[::1]'].includes(url?.hostname)
  // Die Sitzung darf das Gerät nur verschlüsselt verlassen.
  if (!url || !(url.protocol==='https:' || (url.protocol==='http:' && lokal))) {
    throw new Hinweis('Die Adresse muss mit https:// beginnen. Nur für einen lokalen Dienst ist http://127.0.0.1 erlaubt.')
  }
  return url.origin
}

export function ablage(ursprung,umgebung=process.env) {
  const datei=join(umgebung.XDG_CONFIG_HOME || join(homedir(),'.config'),
    'mitte-os',new URL(ursprung).host.replace(/[^a-z0-9.-]/gi,'_')+'.json')
  return {
    datei,
    // Bei jeder Anfrage neu lesen: Nach einer Anmeldung muss der MCP-Server nicht neu starten.
    lesen() {
      try {
        const sitzung=JSON.parse(readFileSync(datei,'utf8'))
        return sitzung.ursprung===ursprung && sitzung.bis>Date.now() && typeof sitzung.keks==='string'?sitzung:null
      } catch { return null }
    },
    schreiben(sitzung) {
      mkdirSync(dirname(datei),{recursive:true,mode:0o700})
      const neu=datei+'.'+randomUUID()
      const griff=openSync(neu,'wx',0o600)
      try {
        try {
          // Unter Windows vor dem ersten Schreiben die geerbten Rechte ersetzen.
          if (process.platform==='win32') windowsZugriff(neu)
          writeFileSync(griff,JSON.stringify({ursprung,...sitzung})+'\n')
        } finally { closeSync(griff) }
        renameSync(neu,datei)
      } catch (fehler) {
        rmSync(neu,{force:true})
        throw fehler
      }
    },
    loeschen() { rmSync(datei,{force:true}) }
  }
}
