export type CallButtonProps = {
  name: string
  recipient?: number
  labelled?: boolean
  onError?: (message?: string) => void
}

// The conference room requires the browser's authenticated session.
export function CallButton(_props: CallButtonProps) {
  return null
}
