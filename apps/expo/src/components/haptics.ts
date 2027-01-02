import * as Haptics from 'expo-haptics'

import { isWeb } from '@/theme/tokens'

export const tapFeedback = () => { if (!isWeb) void Haptics.selectionAsync() }
export const longPressFeedback = () => { if (!isWeb) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) }
export const successFeedback = () => { if (!isWeb) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) }
export const errorFeedback = () => { if (!isWeb) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error) }
