// Both directions are framed JSON. A frame cannot consume unlimited memory
// even if a subprocess sends no newline. Do not include rejected data in errors.
export const requestLimit = 128 * 1024
export const replyLimit = 16 * 1024

export function requireFrame(ok) {
  if (!ok) throw new Error('Invalid worker protocol')
}

export async function* frames(input, limit, count) {
  const pending = Buffer.alloc(limit)
  let length = 0
  for await (const chunk of input) {
    let start = 0
    while (start < chunk.length) {
      const newline = chunk.indexOf(10, start)
      const end = newline < 0 ? chunk.length : newline
      requireFrame(count > 0 && length + end - start <= limit)
      length += chunk.copy(pending, length, start, end)
      if (newline < 0) break
      let frame
      try {
        frame = JSON.parse(pending.toString('utf8', 0, length))
      } catch {
        throw new Error('Invalid worker protocol')
      }
      length = 0
      count--
      start = end + 1
      yield frame
    }
  }
  requireFrame(!length && !count)
}

export async function send(output, frame, limit) {
  const line = JSON.stringify(frame)
  requireFrame(Buffer.byteLength(line) <= limit)
  await new Promise((resolve, reject) => {
    output.write(line + '\n', error => error ? reject(new Error('Worker disconnected')) : resolve())
  })
}
