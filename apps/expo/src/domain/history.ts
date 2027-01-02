/** Keep half of the previous window when paging, including its visible edge. */
export const historySize = 64
export const historyStep = historySize / 2

export function historyStart(total: number, anchor?: number) {
  const last = Math.max(0, total - historySize)
  return anchor === undefined || anchor < 0 ? last : Math.max(0, Math.min(last, anchor - historyStep))
}
