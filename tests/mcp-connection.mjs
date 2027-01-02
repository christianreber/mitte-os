import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const start=fileURLToPath(new URL('../apps/mcp/start.mjs',import.meta.url))
export const imagePath=fileURLToPath(new URL('../apps/web/media/favicon.png',import.meta.url))

export async function folder(t) {
  const path=await mkdtemp(join(tmpdir(),'mitte-mcp-'))
  t.after(()=>rm(path,{recursive:true,force:true}))
  return path
}
// Starts the server like Codex or Claude Code: as a separate process over stdio.
export async function mcp(t,origin,configuration,environment={}) {
  const client=new Client({name:'pruefung',version:'1.0.0'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:[start],
    env:{PATH:process.env.PATH,HOME:configuration,XDG_CONFIG_HOME:configuration,MITTE_ADRESSE:origin,...environment}}))
  t.after(()=>client.close())
  const raw=(name,input={})=>client.callTool({name,arguments:input})
  const call=async(name,input)=>{
    const reply=await raw(name,input)
    assert.ok(!reply.isError,name+': '+reply.content[0].text)
    return JSON.parse(reply.content[0].text)
  }
  const fails=async(name,input,pattern)=>{
    const reply=await raw(name,input)
    assert.equal(reply.isError,true,name+' hätte scheitern müssen: '+reply.content[0].text?.slice(0,200))
    assert.match(reply.content[0].text,pattern)
  }
  return {client,roh: raw,call,fails}
}
