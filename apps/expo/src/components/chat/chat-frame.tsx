import { Stack } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ConversationAvatar } from '@/components/conversation-row'
import { T } from '@/components/text'
import { useMorning } from '@/theme/morning'
import { PageHeader } from '@/components/page'
import { colors, spacing } from '@/theme/tokens'

import { ConversationList } from './conversation-list'
import type { ChatFrameProps } from './types'

// The edge effect of iOS 26 blurs the whole inverted list instead of its top.
const solidHeader = {
  headerTransparent: false, headerStyle: { backgroundColor: colors.background },
  scrollEdgeEffects: { top: 'hidden', bottom: 'hidden', left: 'hidden', right: 'hidden' }
} as const

/**
 * The list shrinks with the keyboard, so the newest message stays visible. The frame always ends at
 * the bottom of the screen. KeyboardAvoidingView measures it before the header takes its space on
 * Android and then leaves the composer behind the keyboard.
 */
export function ChatFrame({ title, members, list, composer }: ChatFrameProps) {
  const { split } = useMorning()
  const { bottom } = useSafeAreaInsets()
  const { height } = useReanimatedKeyboardAnimation()
  const rest = Math.max(bottom, spacing.sm)
  const aboveKeyboard = useAnimatedStyle(() => ({ paddingBottom: Math.max(rest, spacing.sm - height.value) }))
  return (
    <View style={styles.panes}>
      {members.length > 0 && <ConversationList split hidden={!split} />}
      <View style={styles.frame}>
        <PageHeader title={title} />
        <Stack.Screen options={{ ...solidHeader, headerTitle: () => (
          <View style={styles.title}>
            {members.length > 0 && <ConversationAvatar members={members} size={30} />}
            <T numberOfLines={1} variant="heading" style={styles.name}>{title}</T>
          </View>
        ) }} />
        {list}
        <Animated.View style={[styles.composer, aboveKeyboard]}>{composer}</Animated.View>
      </View>
    </View>
  )
}
const styles = StyleSheet.create({
  panes: { flex: 1, flexDirection: 'row' },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flexShrink: 1 },
  frame: { flex: 1, backgroundColor: colors.background },
  composer: { paddingHorizontal: spacing.md, paddingTop: spacing.xs }
})
