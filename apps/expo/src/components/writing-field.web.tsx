import { lazy, Suspense } from 'react'
import { View } from 'react-native'

import type { WritingProps } from './writing'

const Writing = lazy(() => import('./writing'))

export function WritingField(props: WritingProps) {
  return (
    <Suspense fallback={<View style={{ minHeight: props.composer ? 32 : 164 }} />}>
      <Writing {...props} />
    </Suspense>
  )
}
