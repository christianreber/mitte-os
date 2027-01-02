import { useState } from 'react'

import { AuthLayout } from '@/components/auth-layout'
import { Button } from '@/components/button'
import { errorFeedback, successFeedback } from '@/components/haptics'
import { T } from '@/components/text'
import { serverOrigin } from '@/data/config'
import { previewLogin } from '@/data/preview-login'
import { previewOrigin } from '@/domain/native-origin'
import { colors } from '@/theme/tokens'

import { SignInScreen as LocalSignIn } from './sign-in.tsx'

export function SignInScreen() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  if (serverOrigin !== previewOrigin) return <LocalSignIn />

  async function submit() {
    if (busy) return
    setBusy(true)
    setError(false)
    const result = await previewLogin()
    setBusy(false)
    if (result === 'error') {
      errorFeedback()
      setError(true)
    } else if (result === 'done') successFeedback()
  }
  return (
    <AuthLayout title="Willkommen zurück">
      <T muted>In der Testversion arbeitest du mit separaten Beispieldaten.</T>
      {error && <T color={colors.badge} role="alert">Die Anmeldung ist fehlgeschlagen. Bitte versuche es erneut.</T>}
      <Button label="Bei MITTE anmelden" busy={busy} onPress={submit} />
    </AuthLayout>
  )
}
