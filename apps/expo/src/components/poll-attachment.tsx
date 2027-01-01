import { useState } from 'react'
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { pollProblem, startPoll, type PollDraft } from '@/domain/polls'
import { colors, radius, spacing } from '@/theme/tokens'

import { Button, IconButton } from './button'
import { PollEditor } from './poll-editor'
import { T } from './text'

export type PollAttachment = {
  value?: PollDraft
  onChange: (value: PollDraft | undefined) => void
  optionalText?: boolean
  recipient?: string
}

/** Edit a temporary copy. Closing the sheet keeps the previously attached poll intact. */
export function AttachPoll({ poll, disabled }: { poll: PollAttachment; disabled?: boolean }) {
  const [draft, setDraft] = useState<PollDraft>()
  const close = () => setDraft(undefined)
  return <>
    <IconButton icon="poll" label={poll.value ? 'Umfrage bearbeiten' : 'Umfrage hinzufügen'} selected={!!poll.value}
      disabled={disabled} onPress={() => setDraft(poll.value ?? startPoll())} />
    {draft && <Modal animationType="fade" transparent onRequestClose={close}>
      <SafeAreaView style={styles.overlay}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.spread}>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.sheet} contentContainerStyle={styles.content}>
            <View style={styles.header}>
              <T variant="heading" role="heading">Umfrage</T>
              <IconButton icon="close" label="Abbrechen" onPress={close} />
            </View>
            {!!poll.recipient && <T muted>Für {poll.recipient}</T>}
            <PollEditor value={draft} onChange={setDraft} removable={false} />
            <Button label={poll.value ? 'Änderungen übernehmen' : 'Umfrage anhängen'} disabled={disabled || !!pollProblem(draft)}
              onPress={() => { poll.onChange(draft); close() }} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>}
  </>
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay },
  spread: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  sheet: { flexGrow: 0, width: '100%', maxWidth: 520, backgroundColor: colors.card, borderRadius: radius.xl },
  content: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }
})
