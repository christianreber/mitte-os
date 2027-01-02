import { Platform } from 'react-native'

import { nativeOrigin } from '@/domain/native-origin'

/** The web export always talks to the server that delivered it. */
export const serverOrigin = Platform.OS === 'web'
  ? (typeof window === 'undefined' ? '' : window.location.origin)
  : nativeOrigin(process.env.EXPO_PUBLIC_MITTE_SERVER)

export const attachmentUrl = (id: string) => `${serverOrigin}/api/bilder/${id}`
export const webUrl = (path: string) => `${serverOrigin}${path}`
