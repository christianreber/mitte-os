import { Button } from './button'
import { openLink } from './open-link'

export type PdfPreviewProps = { source: string; label: string; data?: string }

/** Native document links use the system browser and its own session. */
export function PdfPreview({ source, label }: PdfPreviewProps) {
  return <Button label={label} icon="document" variant="plain" onPress={() => { void openLink(source) }} />
}
