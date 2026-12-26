import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { sitzungsdauer } from '../api/sitzung.mjs'

export const laufzeit=sitzungsdauer*1000

// Eine Meldung, die ein Mensch oder ein Agent ohne Kenntnis des Codes versteht.
export class Hinweis extends Error {}

function privatSchreiben(datei,inhalt) {
  if (process.platform!=='win32') return writeFileSync(datei,inhalt,{mode:0o600,flag:'wx'})
  // Schon beim Erstellen eine eigene Zugriffsliste setzen. Ohne vererbbare Regeln
  // kann Windows sonst zusätzliche Standardrechte vergeben. Sitzung nur über stdin.
  const powershell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const schreiben=`
    $ErrorActionPreference='Stop'
    $konto=[System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl=[System.Security.AccessControl.FileSecurity]::new()
    $acl.SetAccessRuleProtection($true,$false)
    $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($konto,'FullControl','Allow'))
    $datei=[System.IO.FileStream]::new($env:MITTE_SITZUNGSDATEI,'CreateNew',
      [System.Security.AccessControl.FileSystemRights]::Write,'None',4096,'None',$acl)
    try { [Console]::OpenStandardInput().CopyTo($datei) } finally { $datei.Dispose() }
  `
  execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',schreiben],
    {env:{...process.env,MITTE_SITZUNGSDATEI:datei},input:inhalt,windowsHide:true,stdio:['pipe','ignore','pipe']})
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
      try {
        privatSchreiben(neu,JSON.stringify({ursprung,...sitzung})+'\n')
        renameSync(neu,datei)
      } catch (fehler) {
        rmSync(neu,{force:true})
        throw fehler
      }
    },
    loeschen() { rmSync(datei,{force:true}) }
  }
}
