import { useEffect } from 'react'

/** Browsers use the sign-in page of the service, which also offers passkeys. */
export function SignInScreen() {
  useEffect(() => {
    const { pathname, search } = window.location
    window.location.replace(`/anmelden?weiter=${encodeURIComponent(pathname + search)}`)
  }, [])
  return null
}
