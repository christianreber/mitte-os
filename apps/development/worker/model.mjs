import { createServer } from 'node:http'
import { once } from 'node:events'

// This loopback-only Chat Completions fixture can issue exactly two tool calls.
export async function startModel(path) {
  const calls = [
    ['read', { path }],
    ['edit', {
      path,
      oldString: 'return commit.slice(0, 7)',
      newString: 'return `Ausgangscommit ${commit.slice(0, 7)}`'
    }]
  ]
  let step = 0
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.url !== '/v1/chat/completions' || step > calls.length) {
      response.writeHead(400).end()
      return
    }
    for await (const _chunk of request) { /* discard all prompt content */ }
    const call = calls[step++]
    if (call) console.log(call[0])
    const delta = call ? {
      role: 'assistant',
      tool_calls: [{
        index: 0, id: 'call_' + step, type: 'function',
        function: { name: call[0], arguments: JSON.stringify(call[1]) }
      }]
    } : { role: 'assistant', content: 'Fertig.' }
    response.writeHead(200, { 'Content-Type': 'text/event-stream' })
    for (const [part, finish] of [[delta, null], [{}, call ? 'tool_calls' : 'stop']]) {
      const chunk = {
        id: 'chatcmpl-' + step, object: 'chat.completion.chunk', model: 'fixture',
        created: Math.floor(Date.now() / 1000),
        choices: [{ index: 0, delta: part, finish_reason: finish }]
      }
      response.write('data: ' + JSON.stringify(chunk) + '\n\n')
    }
    response.end('data: [DONE]\n\n')
  })
  server.listen(3456, '127.0.0.1')
  await once(server, 'listening')
  return server
}
