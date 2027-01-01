import { createServer } from 'node:http'
import { once } from 'node:events'
import { replyLimit, requestLimit, requireFrame, send } from './transport.mjs'

// The guest sees only its own stdin/stdout pipes and a loopback endpoint.
// Never forward headers, credentials, URLs or the OpenCode server password.
export async function startBridge(channel, commands) {
  let sequence = 0
  let busy = false
  const server = createServer(async (request, response) => {
    try {
      requireFrame(!busy && request.method === 'POST' && request.url === '/v1/chat/completions')
      busy = true
      const id = ++sequence
      requireFrame(id <= 3 && request.headers['content-type']?.split(';')[0] === 'application/json')
      const chunks = []
      let size = 0
      for await (const part of request) {
        size += part.length
        requireFrame(size <= requestLimit)
        chunks.push(part)
      }
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      await send(process.stdout, { channel, type: 'request', id, payload }, requestLimit)
      const { value: reply } = await commands.next()
      requireFrame(reply?.channel === channel && reply.type === 'reply' && reply.id === id)
      requireFrame(typeof reply.body === 'string' && Buffer.byteLength(reply.body) <= replyLimit)
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      response.end(reply.body)
      busy = false
    } catch {
      // A malformed, concurrent or extra request ends this isolated job.
      process.exit(1)
    }
  })
  server.listen(3456, '127.0.0.1')
  await once(server, 'listening')
  return server
}
