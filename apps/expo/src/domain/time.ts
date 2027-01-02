const pad = (value: number) => String(value).padStart(2, '0')

export function dayKey(time: number): string {
  const date = new Date(time)
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
}

export function dayLabel(time: number, now = Date.now()): string {
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (dayKey(time) === dayKey(now)) return 'Heute'
  if (dayKey(time) === dayKey(yesterday.getTime())) return 'Gestern'
  const date = new Date(time)
  return date.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' })
  })
}

export const clock = (time: number) =>
  new Date(time).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })

export const fullDate = (time: number) =>
  new Date(time).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' })

export const dateTime = (time: number) =>
  new Date(time).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })

export function relativeTime(time: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - time) / 60000))
  if (minutes < 1) return 'Gerade eben'
  if (minutes < 60) return `Vor ${minutes} Min.`
  if (minutes < 1440) return `Vor ${Math.floor(minutes / 60)} Std.`
  if (minutes < 2880) return 'Gestern'
  if (minutes < 10080) return `Vor ${Math.floor(minutes / 1440)} Tagen`
  return fullDate(time)
}
