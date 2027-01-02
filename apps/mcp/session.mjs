import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { sessionDuration } from '../api/session.mjs'

export const runtime=sessionDuration*1000

// A message that a human or an agent understands without knowing the code.
export class Notice extends Error {}

function writePrivate(file,content) {
  if (process.platform!=='win32') return writeFileSync(file,content,{mode:0o600,flag:'wx'})
  // Set an own access list already on creation. Otherwise, without inheritable
  // rules, Windows may grant additional default permissions. Session only via
  // stdin.
  const powershell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const write=`
    $ErrorActionPreference='Stop'
    $konto=[System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl=[System.Security.AccessControl.FileSecurity]::new()
    $acl.SetAccessRuleProtection($true,$false)
    $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($konto,'FullControl','Allow'))
    $datei=[System.IO.FileStream]::new($env:MITTE_SITZUNGSDATEI,'CreateNew',
      [System.Security.AccessControl.FileSystemRights]::Write,'None',4096,'None',$acl)
    try { [Console]::OpenStandardInput().CopyTo($datei) } finally { $datei.Dispose() }
  `
  execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',write],
    {env:{...process.env,MITTE_SITZUNGSDATEI:file},input:content,windowsHide:true,stdio:['pipe','ignore','pipe']})
}

export function address(value='https://mitte.de') {
  const url=URL.canParse(value)?new URL(value):null
  const local=['127.0.0.1','localhost','[::1]'].includes(url?.hostname)
  // The session may only leave the device encrypted.
  if (!url || !(url.protocol==='https:' || (url.protocol==='http:' && local))) {
    throw new Notice('Die Adresse muss mit https:// beginnen. Nur für einen lokalen Dienst ist http://127.0.0.1 erlaubt.')
  }
  return url.origin
}

export function store(origin,environment=process.env) {
  const file=join(environment.XDG_CONFIG_HOME || join(homedir(),'.config'),
    'mitte-os',new URL(origin).host.replace(/[^a-z0-9.-]/gi,'_')+'.json')
  return {
    datei: file,
    // Read anew on every request: after a login, the MCP server does not need to restart.
    lesen() {
      try {
        const session=JSON.parse(readFileSync(file,'utf8'))
        return session.ursprung===origin && session.bis>Date.now() && typeof session.keks==='string'?session:null
      } catch { return null }
    },
    schreiben(session) {
      mkdirSync(dirname(file),{recursive:true,mode:0o700})
      const fresh=file+'.'+randomUUID()
      try {
        writePrivate(fresh,JSON.stringify({ursprung: origin,...session})+'\n')
        renameSync(fresh,file)
      } catch (error) {
        rmSync(fresh,{force:true})
        throw error
      }
    },
    loeschen() { rmSync(file,{force:true}) }
  }
}
