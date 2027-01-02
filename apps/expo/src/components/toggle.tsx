import { Switch, type SwitchProps } from 'react-native'

import { morning } from '@/theme/morning'
import { isWeb } from '@/theme/tokens'

// React Native Web paints the active thumb teal unless this web-only property is set.
const webThumb = isWeb ? { activeThumbColor: morning.white } : {}

export function Toggle(props: Omit<SwitchProps, 'trackColor' | 'thumbColor'>) {
  return <Switch trackColor={{ true: morning.text, false: morning.toggle }} thumbColor={morning.white} {...webThumb} {...props} />
}
