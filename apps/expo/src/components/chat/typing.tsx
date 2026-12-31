import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated'

import { Avatar } from '@/components/avatar'
import { T } from '@/components/text'
import { typingText } from '@/domain/chat'
import { colors, spacing } from '@/theme/tokens'

function Dot({ index }: { index: number }) {
  const still = useReducedMotion()
  const opacity = useSharedValue(0.4)
  useEffect(() => {
    if (still) return
    opacity.set(withDelay(index * 160, withRepeat(withSequence(withTiming(1, { duration: 300 }), withTiming(0.4, { duration: 600 })), -1)))
  }, [index, opacity, still])
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }))
  return <Animated.View style={[styles.dot, style]} />
}

export const TypingDots = () => <View style={styles.dots}>{[0, 1, 2].map(index => <Dot key={index} index={index} />)}</View>

export function Typing({ names }: { names: string[] }) {
  return (
    <View accessible accessibilityLiveRegion="polite" accessibilityLabel={typingText(names)} style={styles.line}>
      {names.slice(0, 3).map(name => <Avatar key={name} name={name} size={22} />)}
      <TypingDots />
      <T variant="small" muted>{typingText(names)}</T>
    </View>
  )
}
const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingTop: spacing.sm },
  dots: { flexDirection: 'row', gap: 3, marginHorizontal: spacing.xs },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.textMuted }
})
