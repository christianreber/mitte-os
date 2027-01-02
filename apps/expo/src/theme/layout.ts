// A touch list, a divider and a readable detail fit side by side before the
// detail is wide enough for a table or an additional row of actions.
const touchSplitAt = 292 + 1 + 340
const wideRowsAt = 820
const touchDesktopAt = 1100
const fullAt = 960
export const railAt = 640
export const wideAt = 1200
export const pointerSteps = [wideAt, fullAt, wideRowsAt, railAt]
export const touchSteps = [touchDesktopAt, wideRowsAt, touchSplitAt]

export function nativeLayoutStep(width: number, insets: { left: number; right: number }, fontScale: number) {
  const available = (width - insets.left - insets.right) / Math.max(1, fontScale)
  return touchSteps.find(step => available >= step) ?? 0
}

export function paneLayout(width: number, compact: boolean) {
  // Size describes the working column. A narrow split still uses phone typography and stacked rows.
  const wideRows = width >= wideRowsAt
  const split = compact ? wideRows : width >= touchSplitAt
  const size = compact
    ? width < railAt ? 'phone' : width < fullAt ? 'duo' : 'desktop'
    : !wideRows ? 'phone' : width < touchDesktopAt ? 'duo' : 'desktop'
  return { size, split, wideRows } as const
}
