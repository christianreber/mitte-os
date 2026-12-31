import { useEffect, useRef, useState } from 'react'

/** Marks the original of a reply for a moment after jumping to it. */
export function useHighlight() {
  const [highlighted, setHighlighted] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  function highlight(id: string) {
    clearTimeout(timer.current)
    setHighlighted(id)
    timer.current = setTimeout(() => setHighlighted(null), 2000)
  }
  return { highlighted, highlight }
}
