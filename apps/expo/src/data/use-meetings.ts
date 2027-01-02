import type { Meeting } from '@/domain/events'

import { request } from './http'
import { invalidateMeetings, readMeetings } from './meeting-list'
import { usePrivateResource, usePrivateWrite } from './private-resource'

const interval = 15_000

// The shared list owns its cancellation signal. Leaving one screen must not abort the others.
function readIndex(path: string, account: number, _signal: AbortSignal, fresh: boolean) {
  return readMeetings(account, signal => request(path, { account, signal }), fresh)
}

export function useMeetings(enabled: boolean) {
  return usePrivateResource<Meeting[]>(enabled ? '/api/termine' : null, interval, { read: readIndex })
}

export function useMeetingResource<T>(path: string | null) {
  return usePrivateResource<T>(path, interval, { onDenied: invalidateMeetings })
}

export function useMeetingWrite() {
  return usePrivateWrite(invalidateMeetings)
}
