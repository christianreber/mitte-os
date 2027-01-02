import type { ComponentRef, RefObject } from 'react'
import type { ScrollView } from 'react-native'

/** The native stack keeps earlier screens mounted, including their scroll position. */
export function usePlace(_scroll: RefObject<ComponentRef<typeof ScrollView> | null> | null): (() => void) | undefined { return undefined }
