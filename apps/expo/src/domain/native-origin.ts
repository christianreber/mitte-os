export const previewOrigin = 'https://dev.mitte.de'

/** Only local fixtures accept passwords in the app. A bad setting must not select a live account. */
export function nativeOrigin(configured = previewOrigin): string {
  const origin = configured.replace(/\/$/, '')
  if (origin === previewOrigin) return origin
  const local = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})$/.exec(origin)
  if (!local || Number(local[1]) > 65535) throw new Error('Expected the MITTE preview or a local test service.')
  return origin
}
