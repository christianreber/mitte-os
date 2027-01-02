import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { getDraft, setDraft, useDraft } from '@/data/drafts'
import { pickEditorFiles } from '@/data/editor-files'
import { getWorkspace, useWorkspace } from '@/data/workspace'
import { base64Size, selectionProblem } from '@/domain/attachments'
import { isWeb, radius, spacing } from '@/theme/tokens'

import { Button, IconButton } from './button'
import { Icon } from './icon'
import { showError } from './notice'
import { Photo } from './photo'
import { T } from './text'

type Props = { draftKey: string; position?: () => number; disabled?: boolean; onPicking?: (busy: boolean) => void }

export function useEditorFiles(draftKey: string, onPicking?: Props['onPicking']) {
  const { images } = useDraft(draftKey)
  const { profile } = useWorkspace()
  const [picking, setPicking] = useState(false)
  async function attach(position?: number) {
    setPicking(true)
    onPicking?.(true)
    try {
      const result = await pickEditorFiles()
      const current = getWorkspace()
      if (current.phase !== 'ready' || current.profile.id !== profile.id || getDraft(draftKey).images !== images) return
      const next = [...images, ...result.images.map(file => ({ ...file, position }))]
      const error = selectionProblem(next.map(file => ({ size: base64Size(file.inhalt) })))
      if (result.error || error) showError(result.error ?? error!)
      if (!error && result.images.length) setDraft(draftKey, { images: next })
    } catch {
      showError('Die Auswahl konnte nicht geöffnet werden. Bitte versuche es erneut.')
    } finally {
      setPicking(false)
      onPicking?.(false)
    }
  }
  return { images, picking, attach }
}

export function EditorImages({ draftKey, disabled, onPicking, position }: Props) {
  const { images, picking, attach } = useEditorFiles(draftKey, onPicking)
  return (
    <View style={styles.list}>
      {images.map(file => (
        <View key={file.id} style={styles.row}>
          {file.preview ? <Photo source={file.preview} style={styles.preview} /> : <Icon name={file.format.startsWith('video/') ? 'video' : 'document'} />}
          <T numberOfLines={1} style={styles.name}>{file.name}</T>
          <IconButton icon="close" label={file.name + ' entfernen'} disabled={disabled || picking}
            onPress={() => setDraft(draftKey, { images: images.filter(entry => entry.id !== file.id) })} />
        </View>
      ))}
      <View style={styles.row}>
        <Button label={isWeb ? 'Datei hinzufügen' : 'Bild hinzufügen'} icon="image" variant="plain" busy={picking} disabled={disabled}
          onPress={() => { void attach(position?.()) }} />
      </View>
    </View>
  )
}
const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  preview: { width: 44, height: 44, borderRadius: radius.sm },
  name: { flex: 1 }
})
