const id = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
const recording = new RegExp(`^/api/termine/${id}/aufnahme/${id}\\.mp4$`)
const attachment = /^\/api\/bilder\/[a-f0-9]{16}$/

/** Only local media endpoints can use the native session. No query credentials or alternate hosts. */
export function isPlaybackPath(path: string) {
  return attachment.test(path) || recording.test(path)
}
