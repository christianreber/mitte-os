import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { frames, replyLimit, requestLimit, requireFrame, send } from './transport.mjs'
import { setTimeout as sleep } from 'node:timers/promises'
import { OpenCode } from '@opencode/client'
import { startBridge } from './bridge.mjs'

// Executed only in the worker's private network and temporary filesystem.
const directory = '/tmp/project'
const file = directory + '/apps/expo/src/domain/development-commit.ts'
const config = {
  update: 'disable', share: 'disabled', automations: false,
  permissions: [
    { action: '*', resource: '*', effect: 'deny' },
    { action: 'read', resource: '*', effect: 'allow' },
    { action: 'edit', resource: '*', effect: 'allow' }
  ],
  model: 'rehearsal/fixture',
  providers: {
    rehearsal: {
      name: 'Test', package: '@ai-sdk/openai-compatible',
      settings: { baseURL: 'http://127.0.0.1:3456/v1', apiKey: 'rehearsal' },
      models: { fixture: { name: 'Fixture', capabilities: { tools: true }, limit: { context: 64000, output: 8000 } } }
    }
  }
}

async function run() {
  const commands = frames(process.stdin, replyLimit, 4)
  const { value: job } = await commands.next()
  requireFrame(job?.type === 'start' && typeof job.channel === 'string')
  const { channel, source, prompt, baseCommit } = job
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, source)
  await writeFile('/tmp/opencode.json', JSON.stringify(config))
  const bridge = await startBridge(channel, commands)
  const password = randomUUID()
  const child = spawn('/worker/node_modules/@opencode/cli-linux-x64/bin/opencode', [
    'serve', '--hostname', '127.0.0.1', '--port', '4567', '--log-level', 'none'
  ], {
    cwd: directory, stdio: 'ignore',
    env: { HOME: '/tmp', PATH: process.env.PATH, OPENCODE_CONFIG: '/tmp/opencode.json', OPENCODE_PASSWORD: password }
  })
  const client = OpenCode.make({
    baseUrl: 'http://127.0.0.1:4567',
    headers: { Authorization: 'Basic ' + Buffer.from('opencode:' + password).toString('base64') }
  })
  try {
    let info
    while (!info && child.exitCode === null) {
      info = await client.server.info().catch(() => sleep(150))
    }
    if (info?.version !== '2.7.0') throw new Error('OpenCode unavailable')
    await send(process.stdout, { channel, type: 'ready' }, requestLimit)
    const { id } = await client.session.create({
      title: 'MITTE OS', location: { directory }, model: { id: 'fixture', providerID: 'rehearsal' }
    })
    const session = { sessionID: id }
    await client.session.prompt({ ...session, text: prompt })
    await client.experimental.session.wait(session)
    const messages = await client.session.context(session)
    if (messages.at(-1)?.outcome !== 'succeeded') throw new Error('OpenCode job failed')
  } finally {
    bridge.close()
    process.stdin.destroy()
    if (child.exitCode === null && child.kill('SIGKILL')) await once(child, 'exit')
  }

  await send(process.stdout, { channel, type: 'verify' }, requestLimit)
  const content = await readFile(file, 'utf8')
  const preview = execFileSync(process.execPath, [
    '--permission', '--allow-fs-read=/worker/verify.mjs', '--allow-fs-read=' + file,
    '/worker/verify.mjs', baseCommit, job.variant ?? 'original'
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, maxBuffer: 1024 })
  await send(process.stdout, { channel, type: 'result', content, preview }, requestLimit)
}

run().catch(() => process.exit(1))
