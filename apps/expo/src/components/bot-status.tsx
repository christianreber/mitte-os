import { StyleSheet, View } from 'react-native'

import { useWorkspace } from '@/data/workspace'
import { botStatusNames, isRunning, sessionLinks } from '@/domain/bots'
import type { BotLink } from '@/domain/bots'
import type { BotSession } from '@/domain/types'
import { colors, isWeb, radius, spacing } from '@/theme/tokens'

import { BotBadge } from './bot-badge'
import { TypingDots } from './chat/typing'
import { openLink } from './open-link'
import { T } from './text'

function SessionLink({ link }: { link: BotLink }) {
  // The types of React Native do not know links of the web.
  const target = isWeb
    ? { href: link.url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object
    : { onPress: () => { void openLink(link.url) } }
  return <T variant="small" color={colors.accent} accessibilityRole="link" {...target}>{link.label}</T>
}

/** Shows above the text field what a bot is doing here and that it still reads along. */
export function BotStatus({ sessions, kind }: { sessions: BotSession[]; kind: 'Nachrichten' | 'Beiträge' }) {
  const { data } = useWorkspace()
  return sessions.map(session => {
    const bot = data.konten.find(member => member.konto === session.bot)
    if (!bot) return null
    const attention = session.status === 'fehler' || session.status === 'rueckfrage'
    return (
      <View key={session.bot} role="status" testID={`bot-status-${session.status}`} style={styles.bar}>
        <View style={styles.line}>
          <T variant="label">{bot.name}</T>
          <BotBadge />
          {isRunning(session) && <TypingDots />}
          <T variant="small" color={attention ? colors.warning : colors.textMuted}>{botStatusNames[session.status]}</T>
          <View style={styles.links}>{sessionLinks(session).map(link => <SessionLink key={link.label} link={link} />)}</View>
        </View>
        {session.aktiv && <T variant="small" muted>Neue {kind} hier gehen auch an Devin. „@{bot.name} stopp“ beendet das.</T>}
      </View>
    )
  })
}

/** Stays mounted while empty, so screen readers announce a new text. */
export function TransferNotice({ text }: { text: string }) {
  return (
    <View role="status" aria-live="polite" testID="transfer-notice">
      {!!text && <T variant="small" color={colors.warning} style={styles.notice}>{text}</T>}
    </View>
  )
}
const styles = StyleSheet.create({
  bar: {
    gap: 2, marginBottom: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card
  },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, marginLeft: 'auto' },
  notice: { paddingHorizontal: spacing.xs, paddingBottom: spacing.sm }
})
