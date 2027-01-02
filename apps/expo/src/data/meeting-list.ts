import type { Meeting } from '../domain/events.ts'

type Result = { value: Meeting[] } | { error: Response }
type Read = (signal: AbortSignal) => Promise<Response>
type Flight = { account: number; controller: AbortController; result: Promise<Result | undefined>; expires: number }

// Only the private meeting index can be shared across screens. Never retain a
// refusal, an invitation, a message body or the details of an individual event.
let flight: Flight | undefined
export function invalidateMeetings() {
  flight?.controller.abort()
  flight = undefined
}

export function readMeetings(account: number, read: Read, fresh = false): Flight['result'] {
  if (flight && flight.account === account &&
    (flight.expires === Infinity || (!fresh && Date.now() < flight.expires))) return flight.result
  invalidateMeetings()
  const controller = new AbortController()
  const result = read(controller.signal).then(async response => {
    const value = response.ok ? await response.json() as Meeting[] : undefined
    if (controller.signal.aborted || !flight) return undefined
    if (!value) {
      flight = undefined
      return { error: response }
    }
    flight.expires = Date.now() + 2000
    return { value }
  }).catch((error: unknown) => {
    if (controller.signal.aborted) return undefined
    flight = undefined
    throw error
  })
  flight = { account, controller, result, expires: Infinity }
  return result
}
