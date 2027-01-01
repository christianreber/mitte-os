import { randomUUID } from 'node:crypto'
import { frames, replyLimit, requestLimit, requireFrame, send } from './transport.mjs'

// Trusted host only. The test provider can request exactly these two tools
// followed by a final text completion. It has no upstream or billing fallback.
const path = '/tmp/project/apps/expo/src/domain/development-commit.ts'
const toolsFor = variant => [
  ['read', { path }],
  ['edit', {
    path,
    oldString: 'return commit.slice(0, 7)',
    newString: variant === 'basis' ? 'return `Basis ${commit.slice(0, 10)}`' : 'return `Ausgangscommit ${commit.slice(0, 7)}`'
  }]
]

function completion(request, id, call) {
  const delta = call ? {
    role: 'assistant',
    tool_calls: [{
      index: 0, id: 'call_' + id, type: 'function',
      function: { name: call[0], arguments: JSON.stringify(call[1]) }
    }]
  } : { role: 'assistant', content: 'Fertig.' }
  let body = ''
  for (const [part, finish] of [[delta, null], [{}, call ? 'tool_calls' : 'stop']]) {
    const chunk = {
      id: 'chatcmpl-' + id, object: 'chat.completion.chunk', model: request.model,
      created: Math.floor(Date.now() / 1000),
      choices: [{ index: 0, delta: part, finish_reason: finish }]
    }
    body += 'data: ' + JSON.stringify(chunk) + '\n\n'
  }
  return body + 'data: [DONE]\n\n'
}

function validate(request, id, call) {
  requireFrame(request?.model === 'fixture' && request.stream === true)
  const { messages, tools } = request
  requireFrame(Array.isArray(messages) && messages.length <= 32)
  requireFrame(messages.filter(m => m?.role === 'user').length === 1)
  const results = messages.filter(m => m?.role === 'tool')
  requireFrame(results.length === id - 1 && results.every((m, i) => m.tool_call_id === 'call_' + (i + 1)))
  requireFrame(id === 1 ? messages.at(-1)?.role === 'user' : messages.at(-1)?.role === 'tool')
  if (call) requireFrame(Array.isArray(tools) && tools.some(t => t?.function?.name === call[0]))
}

// Each job owns both pipes, the channel nonce, message cursor and authorization
// callback. No global current session or provider identity exists.
export async function exchange({ stdin, stdout }, input, { signal, authorizeModel, progress }) {
  const calls = toolsFor(input.variant)
  const channel = randomUUID()
  await send(stdin, { channel, type: 'start', ...input }, replyLimit)
  const sequence = ['ready', 'request', 'request', 'request', 'verify', 'result']
  let cursor = 0
  let result
  for await (const frame of frames(stdout, requestLimit, sequence.length)) {
    signal.throwIfAborted()
    requireFrame(frame?.channel === channel && frame.type === sequence[cursor])
    if (frame.type === 'request') {
      const id = cursor
      requireFrame(frame.id === id)
      const call = calls[id - 1]
      validate(frame.payload, id, call)
      await authorizeModel({ signal })
      signal.throwIfAborted()
      const body = completion(frame.payload, id, call)
      await send(stdin, { channel, type: 'reply', id, body }, replyLimit)
      signal.throwIfAborted()
      if (id === 3) stdin.end()
      if (call) await progress(call[0])
    } else if (frame.type === 'result') {
      result = { content: frame.content, preview: frame.preview }
    } else {
      await progress(frame.type)
    }
    cursor++
  }
  return result
}
