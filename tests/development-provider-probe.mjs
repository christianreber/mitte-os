// Piped to Node inside a clean, offline container by development-worker.mjs.
// Discover supported methods only. Never begin a login or read a credential.
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {writeFile} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import {OpenCode} from '@opencode/client'

const directory='/tmp'
const config='/tmp/opencode.json'
const password=randomUUID()
await writeFile(config,JSON.stringify({update:'disable',share:'disabled',automations:false}))
const server=spawn('/worker/node_modules/@opencode/cli-linux-x64/bin/opencode',[
  'serve','--hostname','127.0.0.1','--port','4567','--log-level','none'
],{cwd:directory,stdio:'ignore',env:{
  HOME:directory,PATH:process.env.PATH,OPENCODE_CONFIG:config,OPENCODE_PASSWORD:password
}})
try {
  const client=OpenCode.make({
    baseUrl:'http://127.0.0.1:4567',
    headers:{Authorization:'Basic '+Buffer.from('opencode:'+password).toString('base64')}
  })
  let info
  while (!info && server.exitCode===null) info=await client.server.info().catch(()=>delay(150))
  if (info?.version!=='2.7.0') throw new Error('Unexpected OpenCode version')
  // Server readiness can precede integration discovery.
  const location={directory}
  await client.provider.list({location})
  for (let attempt=0;attempt<80;attempt++) {
    const {data}=await client.integration.list({location})
    const openai=data.find(item=>item.id==='openai')
    if (openai?.methods.some(item=>item.id==='chatgpt-headless' && item.type==='oauth')) {
      console.log('chatgpt-headless')
      break
    }
    await delay(150)
  }
} finally {
  server.kill('SIGKILL')
}
