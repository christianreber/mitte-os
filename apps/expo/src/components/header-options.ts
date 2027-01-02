import { colors } from '@/theme/tokens'

/** iOS keeps the system material of the header, Android gets the page color. */
export const headerOptions = {
  headerTintColor: colors.accent, headerTitleStyle: { color: colors.text }, headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.background },
  ...(process.env.EXPO_OS === 'android' && { headerStyle: { backgroundColor: colors.background } })
}
