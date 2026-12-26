import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const start=fileURLToPath(new URL('../apps/mcp/start.mjs',import.meta.url))
export const bildpfad=fileURLToPath(new URL('../apps/web/medien/favicon.png',import.meta.url))

export async function ordner(t) {
  const pfad=await mkdtemp(join(tmpdir(),'mitte-mcp-'))
  t.after(()=>rm(pfad,{recursive:true,force:true}))
  return pfad
}
// Startet den Server wie Codex oder Claude Code: als eigenen Prozess über stdio.
export async function mcp(t,ursprung,konfiguration,umgebung={}) {
  const client=new Client({name:'pruefung',version:'1.0.0'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:[start],
    env:{PATH:process.env.PATH,HOME:konfiguration,XDG_CONFIG_HOME:konfiguration,MITTE_ADRESSE:ursprung,...umgebung}}))
  t.after(()=>client.close())
  const roh=(name,eingabe={})=>client.callTool({name,arguments:eingabe})
  const rufen=async(name,eingabe)=>{
    const antwort=await roh(name,eingabe)
    assert.ok(!antwort.isError,name+': '+antwort.content[0].text)
    return JSON.parse(antwort.content[0].text)
  }
  const scheitert=async(name,eingabe,muster)=>{
    const antwort=await roh(name,eingabe)
    assert.equal(antwort.isError,true,name+' hätte scheitern müssen: '+antwort.content[0].text?.slice(0,200))
    assert.match(antwort.content[0].text,muster)
  }
  return {client,roh,rufen,scheitert}
}
